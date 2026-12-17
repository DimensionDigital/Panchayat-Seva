import type { AppConfig } from "../config/env";
import { log } from "../common/logger";
import { translate } from "../localization/i18n";
import type { EvidenceService } from "../media/evidence-service";
import type { Db } from "../persistence/db";
import type { PrismaPilotStore } from "../persistence/prisma-store";
import type { ConversationService } from "../workflow/conversation";
import type { UserInput } from "../workflow/types";
import type { OutboundDraft } from "../whatsapp/limits";
import { GraphSendError, isPermanentMetaFailure, permanentMetaErrorKey } from "../whatsapp/graph-status";
import { MetaWhatsAppProvider } from "../whatsapp/meta-provider";
import type { ParsedWebhook } from "../whatsapp/parse-webhook";
import { isDemoChannelId, isWhatsAppWaId } from "../demo/channel-id";
import { admitCitizen } from "./rate-limit";

function unixDate(value: string): Date {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return new Date();
  return new Date(seconds * 1000);
}

function asDraft(payload: unknown): OutboundDraft | null {
  if (!payload || typeof payload !== "object") return null;
  const draft = payload as OutboundDraft;
  if ((draft.kind !== "text" && draft.kind !== "buttons" && draft.kind !== "list") || typeof draft.body !== "string") return null;
  return draft;
}

export class MessageProcessor {
  private running = false;

  constructor(
    private readonly db: Db,
    private readonly store: PrismaPilotStore,
    private readonly conversation: ConversationService,
    private readonly evidence: EvidenceService,
    private readonly provider: MetaWhatsAppProvider,
    private readonly config: AppConfig,
  ) {}

  async accept(parsed: ParsedWebhook): Promise<void> {
    for (const message of parsed.messages) {
      if (isDemoChannelId(message.waId) || !isWhatsAppWaId(message.waId)) {
        await this.insertInbound({
          wamid: message.wamid,
          waId: message.waId,
          phoneNumberId: parsed.phoneNumberId,
          kind: "message",
          messageType: message.messageType,
          processing: "ignored",
          error: "non_whatsapp_sender",
        });
        continue;
      }
      const binding = await this.store.getTesterBinding(message.waId);
      if (!binding) {
        await this.store.audit({
          actorType: "system",
          actorId: "",
          action: "webhook.unauthorized_recipient",
          entityType: "channel",
          entityId: message.waId.slice(-4),
          metadata: { reason: "not_allowlisted_or_disabled" },
        });
        await this.insertInbound({
          wamid: message.wamid,
          waId: message.waId,
          phoneNumberId: parsed.phoneNumberId,
          kind: "message",
          messageType: message.messageType,
          processing: "ignored",
          error: "unauthorized_recipient",
        });
        continue;
      }
      await this.insertInbound({
        wamid: message.wamid,
        waId: message.waId,
        phoneNumberId: parsed.phoneNumberId,
        kind: "message",
        messageType: message.messageType,
        textBody: message.textBody ?? message.caption ?? null,
        actionId: message.actionId ?? null,
        mediaId: message.mediaId ?? null,
        mediaMime: message.mediaMime ?? null,
        processing: "accepted",
      });
    }
    for (const status of parsed.statuses) {
      await this.insertInbound({
        wamid: status.wamid,
        waId: status.waId,
        phoneNumberId: parsed.phoneNumberId,
        kind: "status",
        statusValue: status.status,
        statusMessageId: status.messageId,
        processing: "accepted",
        receivedAt: unixDate(status.statusAt),
      });
    }
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.recover();
      await this.sendOutbound();
      await this.processInbound();
    } catch (error) {
      log("error", "processor.tick_failed", { name: error instanceof Error ? error.name : "error" });
    } finally {
      this.running = false;
    }
  }

  private async insertInbound(data: {
    wamid: string;
    waId: string;
    phoneNumberId: string;
    kind: string;
    messageType?: string;
    textBody?: string | null;
    actionId?: string | null;
    mediaId?: string | null;
    mediaMime?: string | null;
    statusValue?: string;
    statusMessageId?: string;
    processing: "accepted" | "ignored";
    receivedAt?: Date;
    error?: string | null;
  }): Promise<void> {
    try {
      await this.db.inboundEvent.create({ data });
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
      if (code !== "P2002") throw error;
    }
  }

  private async recover(): Promise<void> {
    const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
    await this.db.inboundEvent.updateMany({
      where: { processing: "processing", receivedAt: { lt: staleBefore }, attempts: { lt: 5 } },
      data: { processing: "accepted" },
    });
    await this.db.outboundMessage.updateMany({
      where: { status: "sending", createdAt: { lt: staleBefore }, attempts: { lt: 5 } },
      data: { status: "pending" },
    });
    if (!this.config.whatsappEnabled) return;
    const probe = await this.provider.probeAccess();
    if (!probe.ok) return;
    await this.db.outboundMessage.updateMany({
      where: {
        status: "failed",
        lastError: { in: ["meta_api_access_restricted", "meta_token_invalid"] },
        createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      data: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lastError: null },
    });
  }

  private async processInbound(): Promise<void> {
    const rows = await this.db.inboundEvent.findMany({
      where: { processing: "accepted" },
      orderBy: { receivedAt: "asc" },
      take: 20,
    });
    for (const row of rows) {
      const claimed = await this.db.inboundEvent.updateMany({
        where: { id: row.id, processing: "accepted" },
        data: { processing: "processing", attempts: { increment: 1 } },
      });
      if (claimed.count !== 1) continue;
      try {
        if (row.kind === "status") await this.applyStatus(row.statusMessageId ?? "", row.statusValue ?? "", row.waId, row.receivedAt);
        else await this.applyMessage(row);
        await this.db.inboundEvent.update({
          where: { id: row.id },
          data: { processing: "processed", processedAt: new Date(), textBody: null, error: null },
        });
      } catch (error) {
        const attempts = row.attempts + 1;
        log("warn", "inbound.process_failed", { attempts, name: error instanceof Error ? error.name : "error" });
        await this.db.inboundEvent.update({
          where: { id: row.id },
          data: {
            processing: attempts >= 5 ? "failed" : "accepted",
            error: "process_failed",
            textBody: attempts >= 5 ? null : row.textBody,
          },
        });
      }
    }
  }

  private async applyStatus(messageId: string, status: string, waId: string, statusAt: Date): Promise<void> {
    if (!messageId || !status) return;
    const existing = await this.db.deliveryReceipt.findUnique({ where: { providerMessageId: messageId } });
    if (!existing || statusAt.getTime() >= existing.statusAt.getTime()) {
      await this.db.deliveryReceipt.upsert({
        where: { providerMessageId: messageId },
        create: { providerMessageId: messageId, status, statusAt, recipientWaId: waId },
        update: { status, statusAt, recipientWaId: waId },
      });
    }
    if (status === "failed") {
      await this.db.outboundMessage.updateMany({
        where: { providerMessageId: messageId, status: { not: "failed" } },
        data: { status: "failed", lastError: "provider_failed" },
      });
    }
  }

  private async applyMessage(row: {
    waId: string;
    textBody: string | null;
    actionId: string | null;
    mediaId: string | null;
    mediaMime: string | null;
    messageType: string | null;
  }): Promise<void> {
    await this.db.channelWindow.upsert({
      where: { waId: row.waId },
      create: { waId: row.waId, lastInboundAt: new Date() },
      update: { lastInboundAt: new Date() },
    });
    const decision = await admitCitizen(this.db, row.waId, {
      conversational: this.config.RATE_LIMIT_MESSAGES,
      conversationalSeconds: this.config.RATE_LIMIT_WINDOW_SECONDS,
      burst: this.config.RATE_LIMIT_BURST,
      burstSeconds: this.config.RATE_LIMIT_BURST_SECONDS,
      cooldownSeconds: this.config.RATE_LIMIT_COOLDOWN_SECONDS,
    });
    if (!decision.allow) {
      if (decision.warn) {
        const citizen = await this.store.getCitizenByWa(row.waId);
        await this.enqueue(row.waId, [
          {
            kind: "text",
            body: translate(citizen?.language ?? "en", "common.rate_limit", { seconds: String(decision.retrySeconds) }),
          },
        ]);
      }
      return;
    }
    const input = await this.toInput(row);
    const drafts = await this.conversation.handle({ waId: row.waId, input });
    await this.enqueue(row.waId, drafts);
  }

  private async toInput(row: {
    waId: string;
    textBody: string | null;
    actionId: string | null;
    mediaId: string | null;
    mediaMime: string | null;
    messageType: string | null;
  }): Promise<UserInput> {
    if (row.actionId) return { kind: "action", actionId: row.actionId };
    if (row.mediaId) {
      if (!this.config.whatsappEnabled) return { kind: "image", rejected: true };
      const citizen = await this.store.getCitizenByWa(row.waId);
      const downloaded = await this.provider.downloadMedia(row.mediaId);
      if (!downloaded) return { kind: "image", rejected: true };
      const saved = await this.evidence.ingestUpload(citizen?.id ?? null, downloaded.bytes, row.textBody ?? undefined, undefined);
      return "evidenceId" in saved ? { kind: "image", evidenceId: saved.evidenceId } : { kind: "image", rejected: true };
    }
    if (row.messageType === "text" && row.textBody !== null) return { kind: "text", text: row.textBody };
    return { kind: "unsupported" };
  }

  private async enqueue(waId: string, drafts: OutboundDraft[]): Promise<void> {
    if (drafts.length === 0) return;
    await this.db.outboundMessage.createMany({
      data: drafts.map((draft) => ({
        waId,
        kind: draft.kind,
        payload: JSON.parse(JSON.stringify(draft)),
        status: this.config.whatsappEnabled ? "pending" : "deferred",
        lastError: this.config.whatsappEnabled ? null : "whatsapp_disabled",
      })),
    });
  }

  private async sendOutbound(): Promise<void> {
    if (!this.config.whatsappEnabled) return;
    const rows = await this.db.outboundMessage.findMany({
      where: { status: "pending", nextAttemptAt: { lte: new Date() }, attempts: { lt: 5 } },
      orderBy: { createdAt: "asc" },
      take: 10,
    });
    for (const row of rows) {
      const claimed = await this.db.outboundMessage.updateMany({
        where: { id: row.id, status: "pending" },
        data: { status: "sending" },
      });
      if (claimed.count !== 1) continue;
      const draft = asDraft(row.payload);
      try {
        if (!draft) throw new Error("outbound_invalid");
        if (!isWhatsAppWaId(row.waId)) {
          await this.db.outboundMessage.update({
            where: { id: row.id },
            data: { status: "deferred", lastError: "browser_demo_channel" },
          });
          continue;
        }
        const providerMessageId = await this.provider.send(draft, row.waId);
        await this.db.outboundMessage.update({
          where: { id: row.id },
          data: { status: "sent", providerMessageId, lastError: null },
        });
        if (row.notificationId) {
          await this.db.notification.update({ where: { id: row.notificationId }, data: { status: "sent", windowOpen: true } });
        }
      } catch (error) {
        const attempts = row.attempts + 1;
        const graph = error instanceof GraphSendError ? error : null;
        const permanent = graph ? isPermanentMetaFailure(graph) : false;
        const lastError = graph && permanent ? permanentMetaErrorKey(graph) : "send_failed";
        const delaySeconds = Math.min(300, 2 ** attempts);
        log("warn", "outbound.send_failed", {
          attempts,
          name: error instanceof Error ? error.name : "error",
          permanent,
          code: graph?.code ?? null,
          subcode: graph?.subcode ?? null,
        });
        const failed = permanent || attempts >= 5;
        await this.db.outboundMessage.update({
          where: { id: row.id },
          data: {
            status: failed ? "failed" : "pending",
            attempts,
            nextAttemptAt: new Date(Date.now() + delaySeconds * 1000),
            lastError,
          },
        });
        if (row.notificationId && failed) {
          await this.db.notification.update({ where: { id: row.notificationId }, data: { status: "failed" } });
        }
      }
    }
  }
}
