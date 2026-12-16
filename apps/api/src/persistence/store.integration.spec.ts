import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { config as loadEnv } from "dotenv";
import { changeGrievanceStatus } from "../admin/grievance-status";
import type { AppConfig } from "../config/env";
import { AuthService } from "../auth/auth-service";
import { EvidenceService } from "../media/evidence-service";
import { createPrisma } from "./db";
import { PrismaPilotStore } from "./prisma-store";

loadEnv({ path: resolve(process.cwd(), "../../.env") });
loadEnv({ path: resolve(process.cwd(), ".env") });

const databaseUrl = process.env.DATABASE_URL;

describe("database isolation", { skip: databaseUrl ? false : "DATABASE_URL is not set" }, () => {
  const db = createPrisma(databaseUrl ?? "postgresql://invalid");
  let directory = "";

  after(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
    await db.$disconnect();
  });

  it("keeps another citizen's application hidden and persists a grievance status change", async () => {
    const citizen = await db.demoCitizen.findUnique({ where: { code: "DEMO-1001" } });
    const other = await db.demoCitizen.findUnique({ where: { code: "DEMO-1003" } });
    if (!citizen || !other) {
      assert.fail("Seed the database before the database tests");
    }
    directory = await mkdtemp(join(tmpdir(), "panchayat-evidence-"));
    const evidence = new EvidenceService(db, directory, 2_097_152);
    const auth = new AuthService(db, {
      appMode: "demo",
      otpProvider: "none",
      allowInsecurePilotOtp: false,
      pilotOtpCode: "1111",
      otpExpirySeconds: 300,
      otpMaxAttempts: 5,
      otpResendCooldownSeconds: 60,
      sessionIdleSeconds: 900,
      sessionMaxSeconds: 3600,
    });
    const store = new PrismaPilotStore(db, evidence, false, false, "integration-sender-secret", auth);
    const hidden = await store.findOwnedApplication(citizen.id, "APP-1003-HSG");
    assert.equal(hidden, null);
    const owned = await store.findOwnedApplication(citizen.id, "APP-1001-HSG");
    assert.equal(owned?.status, "approved");
    const benefit = await store.verifyBenefit(citizen.id, "legacy_pension");
    assert.equal(benefit.kind, "unavailable");

    const created = await store.createGrievance({
      citizenId: citizen.id,
      waId: "919800000099",
      category: "drinking_water",
      districtId: "dist-khordha",
      blockId: "block-bbsr",
      gramPanchayatId: "gp-haripur",
      villageId: "vil-haripur",
      description: "Integration demonstration complaint about a sample tap.",
      idempotencyKey: `integration-${Date.now()}`,
      language: "en",
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const duplicate = await store.createGrievance({
      citizenId: citizen.id,
      waId: "919800000099",
      category: "drinking_water",
      districtId: "dist-khordha",
      blockId: "block-bbsr",
      gramPanchayatId: "gp-haripur",
      villageId: "vil-haripur",
      description: "Integration demonstration complaint about a sample tap.",
      idempotencyKey: created.reference,
      language: "en",
    });
    assert.equal(duplicate.ok, true);
    if (duplicate.ok) assert.notEqual(duplicate.reference, created.reference);

    const sameKey = await store.createGrievance({
      citizenId: citizen.id,
      waId: "919800000099",
      category: "drinking_water",
      districtId: "dist-khordha",
      blockId: "block-bbsr",
      gramPanchayatId: "gp-haripur",
      villageId: "vil-haripur",
      description: "Integration demonstration complaint about a sample tap.",
      idempotencyKey: `integration-fixed`,
      language: "en",
    });
    const again = await store.createGrievance({
      citizenId: citizen.id,
      waId: "919800000099",
      category: "drinking_water",
      districtId: "dist-khordha",
      blockId: "block-bbsr",
      gramPanchayatId: "gp-haripur",
      villageId: "vil-haripur",
      description: "Integration demonstration complaint about a sample tap.",
      idempotencyKey: "integration-fixed",
      language: "en",
    });
    assert.equal(sameKey.ok && again.ok && sameKey.reference === again.reference && again.created === false, true);

    const row = await db.grievance.findFirstOrThrow({ where: { reference: created.reference } });
    const admin = await db.adminUser.findFirstOrThrow({ where: { role: "grievance_officer" } });
    const config = {
      whatsappEnabled: false,
      requireOptIn: true,
      CUSTOMER_WINDOW_HOURS: 24,
      approvedTemplate: false,
    } as AppConfig;
    const assigned = await changeGrievanceStatus(db, config, {
      grievanceId: row.id,
      actorId: admin.id,
      status: "assigned",
      publicRemark: "Demonstration assignment recorded.",
    });
    assert.equal(assigned.ok, true);
    const skipped = await changeGrievanceStatus(db, config, {
      grievanceId: row.id,
      actorId: admin.id,
      status: "resolved",
    });
    assert.equal(skipped.ok, false);
    const tracked = await store.trackGrievance({ citizenId: citizen.id, waId: "919800000099", reference: created.reference });
    assert.equal(tracked?.status, "assigned");
    assert.match(tracked?.publicRemarks ?? "", /assignment recorded/);
    const foreign = await store.trackGrievance({ citizenId: other.id, waId: "919800000099", reference: created.reference });
    assert.equal(foreign, null);
    await db.grievanceEvent.deleteMany({ where: { grievanceId: row.id } });
    await db.notification.deleteMany({ where: { summary: { contains: created.reference } } });
    await db.auditEvent.deleteMany({ where: { entityId: created.reference } });
    await db.grievance.delete({ where: { id: row.id } });
    if (sameKey.ok) {
      const extra = await db.grievance.findUnique({ where: { reference: sameKey.reference } });
      if (extra) {
        await db.grievanceEvent.deleteMany({ where: { grievanceId: extra.id } });
        await db.notification.deleteMany({ where: { summary: { contains: extra.reference } } });
        await db.auditEvent.deleteMany({ where: { entityId: extra.reference } });
        await db.grievance.delete({ where: { id: extra.id } });
      }
    }
  });
});
