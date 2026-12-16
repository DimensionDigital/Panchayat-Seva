import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hashPassword } from "../common/crypto";
import { faqCategories, faqEntries } from "../demo/faq-data";
import {
  applications,
  authorities,
  benefits,
  blocks,
  citizens,
  districts,
  facilities,
  gramPanchayats,
  schemes,
  villages,
} from "../demo/synthetic-data";
import { parseRecipients } from "../config/env";
import type { Db } from "./db";
import { syncWorkflowDefinitions } from "./sync-workflows";
import { repoRoot } from "./repo-root";

const ADMINS = [
  { username: "demo.admin", role: "demo_admin" as const, displayName: "Administrator" },
  { username: "grievance.officer", role: "grievance_officer" as const, displayName: "Grievance officer" },
  { username: "board.viewer", role: "board_viewer" as const, displayName: "Board viewer" },
];

function password(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return [...randomBytes(20)].map((byte) => alphabet[byte % alphabet.length]).join("");
}

export async function seedDemo(db: Db, recipientValue: string): Promise<void> {
  if (process.env.APP_MODE !== "demo") throw new Error("Seed refused unless APP_MODE=demo.");
  for (const district of districts) {
    await db.district.upsert({
      where: { id: district.id },
      create: district,
      update: district,
    });
  }
  for (const block of blocks) {
    await db.block.upsert({ where: { id: block.id }, create: block, update: block });
  }
  for (const gp of gramPanchayats) {
    await db.gramPanchayat.upsert({ where: { id: gp.id }, create: gp, update: gp });
  }
  for (const village of villages) {
    await db.village.upsert({ where: { id: village.id }, create: village, update: village });
  }
  for (const citizen of citizens) {
    await db.demoCitizen.upsert({
      where: { code: citizen.code },
      create: {
        code: citizen.code,
        fullNameEn: citizen.fullNameEn,
        fullNameOr: citizen.fullNameOr,
        careOfEn: citizen.careOfEn,
        careOfOr: citizen.careOfOr,
        villageId: citizen.villageId,
        registeredMobile: citizen.registeredMobile ?? null,
      },
      update: {
        fullNameEn: citizen.fullNameEn,
        fullNameOr: citizen.fullNameOr,
        careOfEn: citizen.careOfEn,
        careOfOr: citizen.careOfOr,
        villageId: citizen.villageId,
        registeredMobile: citizen.registeredMobile ?? null,
      },
    });
  }
  for (const scheme of schemes) {
    await db.scheme.upsert({
      where: { id: scheme.id },
      create: {
        ...scheme,
        questions: JSON.parse(JSON.stringify(scheme.questions)),
        rules: JSON.parse(JSON.stringify(scheme.rules)),
      },
      update: {
        code: scheme.code,
        nameEn: scheme.nameEn,
        nameOr: scheme.nameOr,
        listTitleEn: scheme.listTitleEn,
        listTitleOr: scheme.listTitleOr,
        descriptionEn: scheme.descriptionEn,
        descriptionOr: scheme.descriptionOr,
        version: scheme.version,
        questions: JSON.parse(JSON.stringify(scheme.questions)),
        rules: JSON.parse(JSON.stringify(scheme.rules)),
        active: true,
      },
    });
  }
  for (const facility of facilities) {
    await db.facility.upsert({ where: { code: facility.code }, create: facility, update: facility });
  }
  for (const authority of authorities) {
    await db.authority.upsert({ where: { id: authority.id }, create: authority, update: authority });
  }
  for (const application of applications) {
    const citizen = await db.demoCitizen.findUniqueOrThrow({ where: { code: application.citizenCode } });
    await db.applicationRecord.upsert({
      where: { reference: application.reference },
      create: {
        reference: application.reference,
        citizenId: citizen.id,
        schemeId: application.schemeId,
        status: application.status,
        remarksEn: application.remarksEn,
        remarksOr: application.remarksOr,
        submittedAt: new Date(application.submittedAt),
        updatedAt: new Date(application.updatedAt),
      },
      update: {
        status: application.status,
        remarksEn: application.remarksEn,
        remarksOr: application.remarksOr,
        updatedAt: new Date(application.updatedAt),
      },
    });
  }
  for (const benefit of benefits) {
    const citizen = await db.demoCitizen.findUniqueOrThrow({ where: { code: benefit.citizenCode } });
    await db.beneficiaryRecord.upsert({
      where: { citizenId_facilityCode: { citizenId: citizen.id, facilityCode: benefit.facilityCode } },
      create: {
        citizenId: citizen.id,
        facilityCode: benefit.facilityCode,
        reference: benefit.reference,
        deliveryStatus: benefit.deliveryStatus,
        deliveredOn: new Date(`${benefit.deliveredOn}T00:00:00.000Z`),
        notesEn: benefit.notesEn,
        notesOr: benefit.notesOr,
      },
      update: {
        reference: benefit.reference,
        deliveryStatus: benefit.deliveryStatus,
        deliveredOn: new Date(`${benefit.deliveredOn}T00:00:00.000Z`),
        notesEn: benefit.notesEn,
        notesOr: benefit.notesOr,
      },
    });
  }

  const recipients = parseRecipients(recipientValue);
  if (recipients.length === 0) {
    console.log("AUTHORIZED_TEST_RECIPIENTS is empty. Existing tester mappings were left unchanged.");
  }
  for (const recipient of recipients) {
    let citizenId: string | null = null;
    if (recipient.citizenCode) {
      const citizen = await db.demoCitizen.findUnique({ where: { code: recipient.citizenCode } });
      if (!citizen) throw new Error(`No demonstration citizen for ${recipient.citizenCode}`);
      citizenId = citizen.id;
    }
    await db.authorizedTester.upsert({
      where: { waId: recipient.waId },
      create: { waId: recipient.waId, label: recipient.label, citizenId, enabled: true },
      update: { label: recipient.label, citizenId, enabled: true },
    });
  }

  await seedFaqKnowledge(db);
  await syncWorkflowDefinitions(db);
  const created = await ensureAdmins(db);
  console.log(
    created.length === 0
      ? "Administrator accounts already exist. Passwords were not changed."
      : "New demonstration administrator passwords were written to secrets/demo-admin-credentials.txt",
  );
}

async function seedFaqKnowledge(db: Db): Promise<void> {
  for (const category of faqCategories) {
    await db.faqCategory.upsert({
      where: { id: category.id },
      create: {
        id: category.id,
        sortOrder: category.sortOrder,
        titleEn: category.titleEn,
        titleOr: category.titleOr,
        active: true,
      },
      update: {
        sortOrder: category.sortOrder,
        titleEn: category.titleEn,
        titleOr: category.titleOr,
        active: true,
      },
    });
  }
  for (const item of faqEntries) {
    await db.faqEntry.upsert({
      where: { id: item.id },
      create: {
        id: item.id,
        categoryId: item.categoryId,
        sortOrder: item.sortOrder,
        questionEn: item.questionEn,
        questionOr: item.questionOr,
        listTitleEn: item.listTitleEn,
        listTitleOr: item.listTitleOr,
        answerEn: item.answerEn,
        answerOr: item.answerOr,
        aliases: item.aliases,
        keywords: item.keywords,
        authRequired: item.authRequired,
        relatedWorkflow: item.relatedWorkflow,
        status: item.status,
        version: 1,
        active: true,
      },
      update: {
        categoryId: item.categoryId,
        sortOrder: item.sortOrder,
        questionEn: item.questionEn,
        questionOr: item.questionOr,
        listTitleEn: item.listTitleEn,
        listTitleOr: item.listTitleOr,
        answerEn: item.answerEn,
        answerOr: item.answerOr,
        aliases: item.aliases,
        keywords: item.keywords,
        authRequired: item.authRequired,
        relatedWorkflow: item.relatedWorkflow,
        status: item.status,
        active: true,
      },
    });
  }
}

async function ensureAdmins(db: Db): Promise<string[]> {
  const created: string[] = [];
  const lines: string[] = [];
  for (const admin of ADMINS) {
    const existing = await db.adminUser.findUnique({ where: { username: admin.username } });
    if (existing) {
      if (existing.displayName !== admin.displayName) {
        await db.adminUser.update({ where: { id: existing.id }, data: { displayName: admin.displayName } });
      }
      continue;
    }
    const plain = password();
    await db.adminUser.create({
      data: { username: admin.username, passwordHash: await hashPassword(plain), role: admin.role, displayName: admin.displayName },
    });
    created.push(admin.username);
    lines.push(`${admin.username} ${plain}`);
  }
  if (lines.length === 0) return created;
  const directory = join(repoRoot(), "secrets");
  await mkdir(directory, { recursive: true });
  const file = join(directory, "demo-admin-credentials.txt");
  if (!existsSync(file)) {
    await writeFile(file, "# Local demonstration passwords. These are not production credentials.\n");
  }
  await appendFile(file, `${lines.join("\n")}\n`);
  return created;
}

export async function rotateAdminPasswords(db: Db): Promise<void> {
  if (process.env.APP_MODE !== "demo") throw new Error("Password rotation refused unless APP_MODE=demo.");
  const lines = ["# Local demonstration passwords. These are not production credentials."];
  for (const admin of ADMINS) {
    const plain = password();
    const passwordHash = await hashPassword(plain);
    await db.adminUser.upsert({
      where: { username: admin.username },
      create: { username: admin.username, passwordHash, role: admin.role, displayName: admin.displayName },
      update: { passwordHash, disabled: false },
    });
    await db.adminSession.deleteMany({ where: { user: { username: admin.username } } });
    lines.push(`${admin.username} ${plain}`);
  }
  const directory = join(repoRoot(), "secrets");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "demo-admin-credentials.txt"), `${lines.join("\n")}\n`);
}
