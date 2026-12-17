import { Controller, Get, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import multer from "multer";
import { DemoChannelService, demoTurnSchema } from "../demo/channel-service";
import { PilotRuntime } from "../runtime";

const SESSION_MS = 12 * 60 * 60 * 1000;

@Controller("demo")
export class DemoController {
  private readonly channels: DemoChannelService;
  private readonly upload: { single: (name: string) => (req: Request, res: Response, next: (error?: unknown) => void) => void };

  constructor(private readonly runtime: PilotRuntime) {
    this.channels = new DemoChannelService(runtime.db, runtime.store, runtime.conversation, runtime.config);
    this.upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: runtime.config.MEDIA_MAX_BYTES, files: 1 },
    });
  }

  @Get("status")
  async status(@Res() res: Response): Promise<void> {
    res.status(200).json(await this.channels.status());
  }

  @Post("access")
  async access(@Req() req: Request, @Res() res: Response): Promise<void> {
    const ip = req.ip || req.socket.remoteAddress || "local";
    const opened = await this.channels.open(ip);
    if ("error" in opened) {
      const status = opened.error === "rate" ? 429 : 503;
      res.status(status).json({
        error: opened.error === "rate" ? "Please wait a moment and try again" : "The demonstration channel is not available",
      });
      return;
    }
    this.setCookies(res, opened.token, opened.csrf);
    res.status(200).json({ ok: true });
  }

  @Get("session")
  async session(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.require(req, res, false);
    if (!actor) return;
    res.status(200).json({
      messages: await this.channels.transcript(actor.id),
      service: await this.channels.status(),
    });
  }

  @Post("turns")
  async turns(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.require(req, res, true);
    if (!actor) return;
    const parsed = demoTurnSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid message" });
      return;
    }
    const result = await this.channels.turn(actor, parsed.data);
    if ("error" in result) {
      res.status(429).json({ error: "Please wait a moment and try again", retrySeconds: result.retrySeconds });
      return;
    }
    res.status(200).json(result);
  }

  @Post("evidence")
  async evidence(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.require(req, res, true);
    if (!actor) return;
    try {
      await this.readUpload(req, res);
    } catch {
      res.status(400).json({ error: "The photo could not be read" });
      return;
    }
    const file = (req as Request & { file?: { buffer: Buffer; originalname?: string } }).file;
    if (!file?.buffer) {
      res.status(400).json({ error: "Choose a JPEG, PNG, or WebP photo" });
      return;
    }
    const citizenId = await this.channels.citizenIdForUpload(actor.waId);
    const saved = await this.runtime.evidence.ingestUpload(citizenId, file.buffer, undefined, file.originalname);
    if ("rejected" in saved) {
      res.status(400).json({ error: "That photo was not accepted. Use a JPEG, PNG, or WebP image under 2 MB." });
      return;
    }
    res.status(200).json({ evidenceId: saved.evidenceId });
  }

  @Post("reset")
  async reset(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.require(req, res, true);
    if (!actor) return;
    await this.channels.reset(actor);
    res.status(200).json({ messages: [] });
  }

  @Post("logout")
  async logout(@Req() req: Request, @Res() res: Response): Promise<void> {
    const actor = await this.require(req, res, true);
    if (!actor) return;
    await this.channels.close(actor.id);
    this.clearCookies(res);
    res.status(204).send();
  }

  private async require(req: Request, res: Response, mutate: boolean) {
    if (!this.runtime.config.demoChannelEnabled) {
      res.status(503).json({ error: "The demonstration channel is not available" });
      return null;
    }
    const token = typeof req.cookies?.ps_demo === "string" ? req.cookies.ps_demo : "";
    const csrfHeader = req.header("x-csrf-token") ?? "";
    const csrfCookie = typeof req.cookies?.ps_demo_csrf === "string" ? req.cookies.ps_demo_csrf : "";
    const actor = await this.channels.actor(token, csrfHeader, csrfCookie, mutate);
    if (actor === "csrf") {
      res.status(403).json({ error: "csrf" });
      return null;
    }
    if (!actor) {
      res.status(401).json({ error: "Session required" });
      return null;
    }
    return actor;
  }

  private readUpload(req: Request, res: Response): Promise<void> {
    return new Promise((resolve, reject) => {
      this.upload.single("file")(req, res, (error: unknown) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  private setCookies(res: Response, token: string, csrf: string): void {
    const base = {
      sameSite: "lax" as const,
      secure: this.runtime.config.cookieSecure,
      path: "/",
      maxAge: SESSION_MS,
    };
    res.cookie("ps_demo", token, { ...base, httpOnly: true });
    res.cookie("ps_demo_csrf", csrf, { ...base, httpOnly: false });
  }

  private clearCookies(res: Response): void {
    res.clearCookie("ps_demo", { path: "/" });
    res.clearCookie("ps_demo_csrf", { path: "/" });
  }
}
