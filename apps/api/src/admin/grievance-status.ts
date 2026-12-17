import { canTransition, type GrievanceStatus } from "@panchayat/contracts";
import type { AppConfig } from "../config/env";
import { translate } from "../localization/i18n";
import { notificationDisposition } from "../notifications/window";
import type { Db } from "../persistence/db";

export interface StatusChangeInput {
  grievanceId: string;
  actorId: string;
  status: GrievanceStatus;
  authorityId?: string;
  publicRemark?: string;
  internalRemark?: string;
}

export async function changeGrievanceStatus(
  db: Db,
  config: AppConfig,
  input: StatusChangeInput,
): Promise<{ ok: true; reference: string } | { ok: false; error: "not_found" | "invalid_transition" | "unknown_authority" }> {
  return db.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: input.grievanceId },
      include: { citizen: true, authority: true, channel: true },
    });
    if (!grievance) return { ok: false as const, error: "not_found" as const };
    if (!canTransition(grievance.status, input.status)) return { ok: false as const, error: "invalid_transition" as const };
    if (input.authorityId) {
      const authority = await tx.authority.findUnique({ where: { id: input.authorityId } });
      if (!authority) return { ok: false as const, error: "unknown_authority" as const };
    }
    const publicRemark = input.publicRemark?.trim() ?? "";
    const internalRemark = input.internalRemark?.trim() ?? "";
    await tx.grievance.update({
      where: { id: grievance.id },
      data: {
        status: input.status,
        authorityId: input.authorityId ?? grievance.authorityId,
        publicRemarks: publicRemark || grievance.publicRemarks,
        internalRemarks: internalRemark || grievance.internalRemarks,
      },
    });
    await tx.grievanceEvent.create({
      data: {
        grievanceId: grievance.id,
        fromStatus: grievance.status,
        toStatus: input.status,
        publicRemark,
        internalRemark,
        actorAdminId: input.actorId,
      },
    });
    await tx.auditEvent.create({
      data: {
        actorType: "admin",
        actorId: input.actorId,
        action: "grievance.status_changed",
        entityType: "grievance",
        entityId: grievance.reference,
        metadata: { from: grievance.status, to: input.status },
      },
    });

    const anonymous = grievance.mode === "anonymous";
    const language = grievance.citizen?.language ?? grievance.channel?.language ?? "en";
    const statusLabel = translate(language, `status.${input.status}`);
    const key = input.status === "resolved" || input.status === "closed" ? "notify.resolution" : input.status === "assigned" ? "notify.assignment" : "notify.status";
    const summary = translate(language, key, { reference: grievance.reference, status: statusLabel, remark: publicRemark });
    const browserDemo = grievance.dataOrigin === "browser_demonstration";
    const recipientWaId = browserDemo
      ? grievance.channel?.waId ?? null
      : anonymous
        ? grievance.channel?.waId ?? null
        : grievance.citizen?.registeredWaId ?? null;
    const window = recipientWaId ? await tx.channelWindow.findUnique({ where: { waId: recipientWaId } }) : null;
    const optedIn = anonymous ? true : !config.requireOptIn || Boolean(grievance.citizen?.notificationsOptIn);
    let disposition = notificationDisposition({
      optIn: optedIn,
      lastInboundAt: window?.lastInboundAt ?? null,
      now: new Date(),
      windowHours: config.CUSTOMER_WINDOW_HOURS,
      approvedTemplate: config.approvedTemplate,
    });
    if (disposition === "send" && !config.whatsappEnabled) disposition = "deferred_window";
    const demoRecipient = Boolean(recipientWaId && recipientWaId.startsWith("dch_"));
    const status = demoRecipient
      ? "sent"
      : disposition === "send"
        ? "queued"
        : disposition === "skipped_opt_out"
          ? "skipped"
          : "deferred";
    const notification = await tx.notification.create({
      data: {
        citizenId: anonymous ? null : grievance.citizenId,
        type: input.status === "assigned" ? "assignment" : input.status === "resolved" || input.status === "closed" ? "resolution" : "status",
        status,
        summary,
        windowOpen: demoRecipient || disposition === "send",
      },
    });
    if (demoRecipient && recipientWaId) {
      const channel = await tx.demoChannel.findUnique({ where: { waId: recipientWaId } });
      if (channel && channel.status === "active") {
        await tx.demoMessage.create({
          data: {
            channelId: channel.id,
            role: "service",
            kind: "text",
            body: summary,
            payload: { kind: "text", body: summary },
          },
        });
      }
    } else if (status === "queued" && recipientWaId) {
      await tx.outboundMessage.create({
        data: {
          waId: recipientWaId,
          kind: "text",
          payload: { kind: "text", body: summary },
          notificationId: notification.id,
        },
      });
    }
    return { ok: true as const, reference: grievance.reference };
  });
}
