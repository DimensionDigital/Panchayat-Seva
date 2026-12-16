import type { Db } from "../persistence/db";

export function normalizeWaId(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (!/^\d{8,15}$/.test(digits)) return null;
  return digits;
}

export function maskWaId(waId: string): string {
  return waId.length <= 4 ? "••••" : `••••${waId.slice(-4)}`;
}

export async function listRecipients(db: Db) {
  const rows = await db.authorizedTester.findMany({
    include: { citizen: true },
    orderBy: { createdAt: "asc" },
  });
  const result = [];
  for (const row of rows) {
    const [lastInbound, lastOutbound, lastReceipt] = await Promise.all([
      db.inboundEvent.findFirst({
        where: { waId: row.waId, kind: "message" },
        orderBy: { receivedAt: "desc" },
        select: { receivedAt: true, processing: true },
      }),
      db.outboundMessage.findFirst({
        where: { waId: row.waId },
        orderBy: { createdAt: "desc" },
        select: { status: true, lastError: true, createdAt: true },
      }),
      db.deliveryReceipt.findFirst({
        where: { recipientWaId: row.waId },
        orderBy: { statusAt: "desc" },
        select: { status: true, errorCode: true, statusAt: true },
      }),
    ]);
    const registered = Boolean(
      (await db.demoCitizen.findFirst({ where: { registeredWaId: row.waId }, select: { id: true } })) ||
        (await db.applicantSession.findFirst({ where: { waId: row.waId, status: "active" }, select: { id: true } })),
    );
    const lastError =
      sanitizeError(lastOutbound?.lastError) ??
      (lastReceipt?.errorCode ? `delivery_${lastReceipt.errorCode}` : null) ??
      (lastInbound?.processing === "ignored" ? "recipient_unauthorized_or_ignored" : null);
    const lastActivityAt = latestDate([
      lastInbound?.receivedAt ?? null,
      lastOutbound?.createdAt ?? null,
      lastReceipt?.statusAt ?? null,
      row.createdAt,
    ]);
    result.push({
      id: row.id,
      waId: row.waId,
      label: row.label,
      enabled: row.enabled,
      registrationStatus: registered ? "registered_or_session" : row.citizenId ? "default_linked" : "unregistered",
      defaultCitizenCode: row.citizen?.code ?? null,
      metaVerificationStatus: "not_synced",
      lastInboundAt: lastInbound?.receivedAt.toISOString() ?? null,
      lastInboundProcessing: lastInbound?.processing ?? null,
      lastOutboundStatus: lastOutbound?.status ?? null,
      lastOutboundAt: lastOutbound?.createdAt.toISOString() ?? null,
      lastDeliveryStatus: lastReceipt?.status ?? null,
      lastActivityAt: lastActivityAt?.toISOString() ?? null,
      lastConnectivityError: lastError,
      createdAt: row.createdAt.toISOString(),
    });
  }
  return result;
}

function latestDate(values: Array<Date | null>): Date | null {
  let best: Date | null = null;
  for (const value of values) {
    if (!value) continue;
    if (!best || value.getTime() > best.getTime()) best = value;
  }
  return best;
}

function sanitizeError(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim().slice(0, 160);
  if (/token|bearer|secret|password|otp/i.test(trimmed)) return "provider_error_redacted";
  return trimmed;
}

export async function upsertRecipient(
  db: Db,
  input: { waId: string; label: string; enabled?: boolean },
): Promise<{ ok: true; created: boolean } | { ok: false; error: string }> {
  const waId = normalizeWaId(input.waId);
  if (!waId) return { ok: false, error: "invalid_phone" };
  const label = input.label.trim().slice(0, 80) || `Tester ${waId.slice(-4)}`;
  const existing = await db.authorizedTester.findUnique({ where: { waId } });
  await db.authorizedTester.upsert({
    where: { waId },
    create: { waId, label, citizenId: null, enabled: input.enabled ?? true },
    update: { label, enabled: input.enabled ?? true },
  });
  return { ok: true, created: !existing };
}

export async function setRecipientEnabled(
  db: Db,
  waIdRaw: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const waId = normalizeWaId(waIdRaw);
  if (!waId) return { ok: false, error: "invalid_phone" };
  const row = await db.authorizedTester.findUnique({ where: { waId } });
  if (!row) return { ok: false, error: "not_found" };
  await db.authorizedTester.update({ where: { waId }, data: { enabled } });
  return { ok: true };
}
