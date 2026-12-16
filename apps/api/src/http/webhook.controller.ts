import { Controller, Get, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { log } from "../common/logger";
import { PilotRuntime } from "../runtime";
import { decideWebhookPost } from "../whatsapp/webhook-policy";
import { parseWebhook } from "../whatsapp/parse-webhook";

function hub(query: Request["query"], name: "mode" | "verify_token" | "challenge"): string {
  const nested = query.hub;
  if (nested && typeof nested === "object" && name in nested) {
    const value = (nested as Record<string, unknown>)[name];
    if (typeof value === "string") return value;
  }
  const flat = query[`hub.${name}`];
  return typeof flat === "string" ? flat : "";
}

@Controller()
export class WebhookController {
  constructor(private readonly runtime: PilotRuntime) {}

  @Get("webhook/whatsapp")
  verify(@Req() req: Request, @Res() res: Response): void {
    const mode = hub(req.query, "mode");
    const token = hub(req.query, "verify_token");
    const challenge = hub(req.query, "challenge");
    if (mode === "subscribe" && token.length > 0 && token === this.runtime.config.WEBHOOK_VERIFY_TOKEN && challenge) {
      res.status(200).type("text/plain").send(challenge);
      return;
    }
    res.status(403).type("text/plain").send("forbidden");
  }

  @Post("webhook/whatsapp")
  async receive(@Req() req: Request, @Res() res: Response): Promise<void> {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const config = this.runtime.config;
    const decision = decideWebhookPost({
      whatsappEnabled: config.whatsappEnabled,
      appSecret: config.META_APP_SECRET,
      phoneNumberId: config.WHATSAPP_PHONE_NUMBER_ID,
      wabaId: config.WHATSAPP_BUSINESS_ACCOUNT_ID,
      accessToken: config.WHATSAPP_ACCESS_TOKEN,
      appId: config.META_APP_ID,
      rawBody: raw,
      signatureHeader: req.header("x-hub-signature-256"),
    });
    if (decision.kind === "reject") {
      log("warn", "webhook.signature_rejected", {});
      res.status(401).json({ error: decision.error });
      return;
    }
    if (decision.kind === "closed") {
      log("warn", "webhook.credentials_incomplete", {});
      res.status(503).json({ accepted: false, reason: decision.reason });
      return;
    }
    if (decision.kind === "disabled") {
      res.status(200).json({ accepted: false, reason: decision.reason });
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString("utf8")) as unknown;
    } catch {
      res.status(400).json({ error: "invalid json" });
      return;
    }
    const parsed = parseWebhook(payload);
    if (!parsed) {
      res.status(404).json({ error: "unexpected payload" });
      return;
    }
    if (
      parsed.phoneNumberId !== this.runtime.config.WHATSAPP_PHONE_NUMBER_ID ||
      parsed.wabaId !== this.runtime.config.WHATSAPP_BUSINESS_ACCOUNT_ID
    ) {
      await this.runtime.store.audit({
        actorType: "system",
        actorId: "",
        action: "webhook.account_mismatch",
        entityType: "channel",
        entityId: "",
      });
      res.status(200).json({ accepted: false, reason: "account_mismatch" });
      return;
    }
    await this.runtime.processor.accept(parsed);
    res.status(200).json({ accepted: true });
    void this.runtime.processor.tick();
  }
}
