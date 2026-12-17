import { rm } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { Db } from "./db";

export async function resetDemoData(db: Db, mediaDirectory: string): Promise<void> {
  if (process.env.APP_MODE !== "demo") throw new Error("Reset refused unless APP_MODE=demo.");
  const files = await db.evidenceAttachment.findMany({ select: { storageName: true } });
  await db.$transaction([
    db.outboundMessage.deleteMany(),
    db.notification.deleteMany(),
    db.grievanceEvent.deleteMany(),
    db.evidenceAttachment.deleteMany(),
    db.grievance.deleteMany(),
    db.inboundEvent.deleteMany(),
    db.auditEvent.deleteMany(),
    db.supportRequest.deleteMany(),
    db.deliveryReceipt.deleteMany(),
    db.rateLimitBucket.deleteMany(),
    db.channelWindow.deleteMany(),
    db.conversationSession.deleteMany(),
    db.consentRecord.deleteMany(),
    db.demoMessage.deleteMany(),
    db.demoTurn.deleteMany(),
    db.demoChannel.deleteMany(),
    db.demoCitizen.updateMany({
      data: { registeredWaId: null, language: null, registeredAt: null, notificationsOptIn: true },
    }),
  ]);
  const root = resolve(mediaDirectory);
  for (const file of files) {
    if (!/^[A-Za-z0-9_-]+\.(jpg|png|webp)$/.test(file.storageName)) continue;
    const full = resolve(root, file.storageName);
    if (!full.startsWith(root + sep)) continue;
    await rm(full, { force: true });
  }
}
