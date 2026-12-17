import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { randomToken, sha256 } from "../common/crypto";
import { log } from "../common/logger";
import type { AppConfig } from "../config/env";
import { translate } from "../localization/i18n";
import type { Db } from "../persistence/db";
import { isUniqueViolation } from "../persistence/db";
import type { PrismaPilotStore } from "../persistence/prisma-store";
import { admitCitizen, consumeRate } from "../queue/rate-limit";
import type { ConversationService } from "../workflow/conversation";
import type { UserInput } from "../workflow/types";
import type { OutboundDraft } from "../whatsapp/limits";
import { isDemoChannelId, newDemoChannelId } from "./channel-id";

const SESSION_MS = 12 * 60 * 60 * 1000;
const TURN_LOCKS = new Map<string, Promise<unknown>>();

export const demoTurnSchema = z.object({
  clientMessageId: z.string().uuid(),
  kind: z.enum(["text", "action", "image"]),
  text: z.string().max(2000).optional(),
  actionId: z.string().max(256).optional(),
  evidenceId: z.string().uuid().optional(),
  caption: z.string().max(300).optional(),
});

export type DemoTurnInput = z.infer<typeof demoTurnSchema>;

export interface DemoChatMessage {
  id: string;
  role: "citizen" | "service";
  createdAt: string;
  kind: "text" | "buttons" | "list" | "image";
  body: string;
  footer?: string;
  buttons?: { id: string; title: string }[];
  listButton?: string;
  sections?: { title: string; rows: { id: string; title: string; description?: string }[] }[];
}

export class DemoChannelService {
  constructor(
    private readonly db: Db,
    private readonly store: PrismaPilotStore,
    private readonly conversation: ConversationService,
    private readonly config: AppConfig,
  ) {}

  async status(): Promise<{ ok: boolean; database: boolean; channel: boolean; whatsappIndependent: true }> {
    let database = false;
    try {
      await this.db.$queryRaw`SELECT 1`;
      database = true;
    } catch {
      database = false;
    }
    return {
      ok: database,
      database,
      channel: this.config.demoChannelEnabled,
      whatsappIndependent: true,
    };
  }

  async open(ip: string): Promise<{ token: string; csrf: string } | { error: "disabled" | "rate" }> {
    if (!this.config.demoChannelEnabled) return { error: "disabled" };
    const allowed = await consumeRate(this.db, `demo-open:${ip}`, 20, 300);
    if (!allowed) return { error: "rate" };
    const token = randomToken(32);
    const csrf = randomToken(32);
    const now = new Date();
    await this.db.demoChannel.create({
      data: {
        waId: uniqueChannelId(randomToken(16)),
        tokenHash: sha256(token),
        csrfTokenHash: sha256(csrf),
        expiresAt: new Date(now.getTime() + SESSION_MS),
      },
    });
    await this.store.audit({
      actorType: "system",
      actorId: "",
      action: "demo.channel_opened",
      entityType: "demo_channel",
      entityId: "",
    });
    return { token, csrf };
  }

  async actor(token: string | undefined, csrfHeader: string, csrfCookie: string, mutate: boolean) {
    if (!token) return null;
    const channel = await this.db.demoChannel.findUnique({ where: { tokenHash: sha256(token) } });
    if (!channel || channel.status !== "active" || channel.expiresAt.getTime() <= Date.now()) return null;
    if (mutate) {
      const expected = Buffer.from(channel.csrfTokenHash, "utf8");
      const actual = Buffer.from(sha256(csrfHeader), "utf8");
      const sameHash = expected.length === actual.length && timingSafeEqual(expected, actual);
      if (!csrfHeader || csrfHeader !== csrfCookie || !sameHash) return "csrf" as const;
    }
    await this.db.demoChannel.update({ where: { id: channel.id }, data: { lastSeenAt: new Date() } });
    return channel;
  }

  async transcript(channelId: string): Promise<DemoChatMessage[]> {
    const rows = await this.db.demoMessage.findMany({
      where: { channelId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => this.toChat(row));
  }

  async turn(channel: { id: string; waId: string }, input: DemoTurnInput): Promise<{ messages: DemoChatMessage[]; duplicate: boolean } | { error: "rate"; retrySeconds: number }> {
    return this.withLock(channel.id, async () => {
      const existing = await this.db.demoTurn.findUnique({
        where: { channelId_clientMessageId: { channelId: channel.id, clientMessageId: input.clientMessageId } },
        include: { messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
      });
      if (existing) {
        return { messages: existing.messages.map((row) => this.toChat(row)), duplicate: true };
      }
      const decision = await admitCitizen(this.db, channel.waId, {
        conversational: this.config.RATE_LIMIT_MESSAGES,
        conversationalSeconds: this.config.RATE_LIMIT_WINDOW_SECONDS,
        burst: this.config.RATE_LIMIT_BURST,
        burstSeconds: this.config.RATE_LIMIT_BURST_SECONDS,
        cooldownSeconds: this.config.RATE_LIMIT_COOLDOWN_SECONDS,
      });
      if (!decision.allow) return { error: "rate" as const, retrySeconds: decision.retrySeconds };

      await this.db.channelWindow.upsert({
        where: { waId: channel.waId },
        create: { waId: channel.waId, lastInboundAt: new Date() },
        update: { lastInboundAt: new Date() },
      });

      const userInput = this.toUserInput(input);
      const citizenBody = this.citizenBody(input);
      let drafts: OutboundDraft[] = [];
      try {
        drafts = await this.conversation.handle({ waId: channel.waId, input: userInput });
      } catch (error) {
        log("error", "demo.turn_failed", { name: error instanceof Error ? error.name : "error" });
        drafts = [{ kind: "text", body: translate("en", "common.error") }];
      }

      try {
        const stored = await this.db.$transaction(async (tx) => {
          const turn = await tx.demoTurn.create({
            data: { channelId: channel.id, clientMessageId: input.clientMessageId },
          });
          const created = [];
          created.push(
            await tx.demoMessage.create({
              data: {
                channelId: channel.id,
                turnId: turn.id,
                role: "citizen",
                kind: input.kind === "image" ? "image" : "text",
                body: citizenBody,
                payload: { kind: input.kind === "image" ? "image" : "text", body: citizenBody },
              },
            }),
          );
          for (const draft of drafts) {
            created.push(
              await tx.demoMessage.create({
                data: {
                  channelId: channel.id,
                  turnId: turn.id,
                  role: "service",
                  kind: draft.kind,
                  body: draft.body,
                  payload: JSON.parse(JSON.stringify(draft)),
                },
              }),
            );
          }
          return created;
        });
        return { messages: stored.map((row) => this.toChat(row)), duplicate: false };
      } catch (error) {
        if (isUniqueViolation(error)) {
          const replay = await this.db.demoTurn.findUnique({
            where: { channelId_clientMessageId: { channelId: channel.id, clientMessageId: input.clientMessageId } },
            include: { messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
          });
          if (replay) return { messages: replay.messages.map((row) => this.toChat(row)), duplicate: true };
        }
        throw error;
      }
    });
  }

  async reset(channel: { id: string; waId: string }): Promise<void> {
    await this.withLock(channel.id, async () => {
      await this.db.conversationSession.updateMany({
        where: { waId: channel.waId, status: "active" },
        data: { status: "closed" },
      });
      await this.store.revokeApplicantAuth(channel.waId, "demo_reset");
      await this.db.demoMessage.deleteMany({ where: { channelId: channel.id } });
      await this.db.demoTurn.deleteMany({ where: { channelId: channel.id } });
      await this.store.audit({
        actorType: "system",
        actorId: "",
        action: "demo.channel_reset",
        entityType: "demo_channel",
        entityId: channel.id,
      });
    });
  }

  async close(channelId: string): Promise<void> {
    await this.db.demoChannel.update({ where: { id: channelId }, data: { status: "closed" } });
  }

  async citizenIdForUpload(waId: string): Promise<string | null> {
    const session = await this.store.getActiveApplicantSession(waId);
    return session?.citizenId ?? null;
  }

  private toUserInput(input: DemoTurnInput): UserInput {
    if (input.kind === "action") {
      if (!input.actionId) return { kind: "unsupported" };
      return { kind: "action", actionId: input.actionId };
    }
    if (input.kind === "image") {
      return input.evidenceId ? { kind: "image", evidenceId: input.evidenceId } : { kind: "image", rejected: true };
    }
    const text = input.text?.trim() ?? "";
    if (!text) return { kind: "unsupported" };
    return { kind: "text", text };
  }

  private citizenBody(input: DemoTurnInput): string {
    if (input.kind === "action") return input.caption?.trim() || "Selected";
    if (input.kind === "image") return input.caption?.trim() || "Photo";
    return input.text?.trim() || "";
  }

  private toChat(row: { id: string; role: string; kind: string; body: string; payload: unknown; createdAt: Date }): DemoChatMessage {
    const payload = (row.payload && typeof row.payload === "object" ? row.payload : { kind: "text", body: row.body }) as OutboundDraft;
    const kind: DemoChatMessage["kind"] =
      row.kind === "image" ? "image" : payload.kind === "buttons" || payload.kind === "list" ? payload.kind : "text";
    return {
      id: row.id,
      role: row.role === "citizen" ? "citizen" : "service",
      createdAt: row.createdAt.toISOString(),
      kind,
      body: row.body,
      footer: payload.footer,
      buttons: payload.buttons,
      listButton: payload.listButton,
      sections: payload.sections,
    };
  }

  private async withLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = TURN_LOCKS.get(key) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    TURN_LOCKS.set(
      key,
      previous.then(() => current).catch(() => current),
    );
    await previous.catch(() => undefined);
    try {
      return await work();
    } finally {
      release();
      if (TURN_LOCKS.get(key) === current) TURN_LOCKS.delete(key);
    }
  }
}

function uniqueChannelId(seed: string): string {
  const hex = Buffer.from(sha256(seed + randomToken(8)), "hex").toString("hex").slice(0, 32);
  const id = newDemoChannelId(hex);
  if (!isDemoChannelId(id)) throw new Error("demo channel id");
  return id;
}
