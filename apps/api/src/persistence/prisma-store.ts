import type { AuthService } from "../auth/auth-service";
import { referenceCode, senderKey, senderKeyMatches } from "../common/crypto";
import { isDemoChannelId, isWhatsAppWaId } from "../demo/channel-id";
import { NOTICE_VERSION, authorityForCategory } from "../demo/synthetic-data";
import type { SchemeQuestion, SchemeRule } from "../demo/synthetic-data";
import { matchFaqEntries } from "../faq/match";
import type { Language } from "../localization/i18n";
import { translate } from "../localization/i18n";
import type { EvidenceService } from "../media/evidence-service";
import type {
  ApplicantAuthSession,
  ApplicationView,
  BenefitView,
  CitizenView,
  CreateGrievanceInput,
  FaqCategoryView,
  FaqEntryView,
  GrievanceView,
  LocalizedText,
  PilotStore,
  Place,
} from "../store/types";
import type { Db } from "./db";
import { isUniqueViolation } from "./db";

const pair = (en: string, or: string): LocalizedText => ({ en, or });
const ACTIVE_STATUSES = ["submitted", "assigned", "in_progress"] as const;
const HISTORY_STATUSES = ["resolved", "closed"] as const;

const citizenInclude = {
  village: { include: { gramPanchayat: { include: { block: { include: { district: true } } } } } },
} as const;

type CitizenRow = {
  id: string;
  code: string;
  fullNameEn: string;
  fullNameOr: string;
  careOfEn: string;
  careOfOr: string;
  villageId: string;
  registeredWaId: string | null;
  language: Language | null;
  notificationsOptIn: boolean;
  village: {
    id: string;
    nameEn: string;
    nameOr: string;
    gramPanchayatId: string;
    gramPanchayat: {
      id: string;
      nameEn: string;
      nameOr: string;
      blockId: string;
      block: {
        id: string;
        nameEn: string;
        nameOr: string;
        noteEn: string;
        noteOr: string;
        districtId: string;
        district: { id: string; nameEn: string; nameOr: string };
      };
    };
  };
};

export class PrismaPilotStore implements PilotStore {
  constructor(
    private readonly db: Db,
    private readonly evidence: EvidenceService,
    private readonly departmentUnavailable: boolean,
    private readonly recordChatNotice: boolean,
    private readonly senderSecret: string,
    private readonly auth: AuthService,
  ) {}

  async getTesterBinding(waId: string): Promise<{ allowed: true; defaultCitizenCode?: string } | null> {
    const tester = await this.db.authorizedTester.findUnique({
      where: { waId },
      include: { citizen: true },
    });
    if (!tester?.enabled) {
      if (!isDemoChannelId(waId)) return null;
      const channel = await this.db.demoChannel.findUnique({ where: { waId } });
      if (!channel || channel.status !== "active" || channel.expiresAt.getTime() <= Date.now()) return null;
      return { allowed: true };
    }
    return { allowed: true, defaultCitizenCode: tester.citizen?.code };
  }

  async getCitizenByCode(code: string): Promise<CitizenView | "unavailable" | null> {
    if (this.departmentUnavailable || code === "DEMO-0000") return "unavailable";
    const citizen = await this.db.demoCitizen.findUnique({ where: { code }, include: citizenInclude });
    return citizen ? this.view(citizen) : null;
  }

  async getCitizenById(id: string): Promise<CitizenView | null> {
    const citizen = await this.db.demoCitizen.findUnique({ where: { id }, include: citizenInclude });
    return citizen ? this.view(citizen) : null;
  }

  async getCitizenByWa(waId: string): Promise<CitizenView | null> {
    const session = await this.auth.getActiveSession(waId);
    if (session) return this.getCitizenById(session.citizenId);
    const citizen = await this.db.demoCitizen.findFirst({
      where: { registeredWaId: waId },
      include: citizenInclude,
      orderBy: { registeredAt: "desc" },
    });
    return citizen ? this.view(citizen) : null;
  }

  async getActiveApplicantSession(waId: string): Promise<ApplicantAuthSession | null> {
    return this.auth.getActiveSession(waId);
  }

  async beginAuthChallenge(input: {
    waId: string;
    citizenId: string;
    purpose: string;
    resumeWorkflow?: string;
  }) {
    return this.auth.beginChallenge(input);
  }

  async verifyAuthChallenge(input: { waId: string; code: string }) {
    return this.auth.verifyChallenge(input);
  }

  async revokeApplicantAuth(waId: string, reason: string): Promise<void> {
    await this.auth.revokeSessions(waId, reason);
  }

  async touchApplicantAuth(sessionId: string): Promise<void> {
    await this.auth.touchSession(sessionId);
  }

  isPilotOtpEnabled(): boolean {
    return this.auth.isPilotMock;
  }

  async registerCitizen(input: { waId: string; code: string; language: Language }) {
    if (this.departmentUnavailable) return "unavailable" as const;
    const binding = await this.getTesterBinding(input.waId);
    if (!binding) return "not_allowed" as const;
    try {
      return await this.db.$transaction(async (tx) => {
        const citizen = await tx.demoCitizen.findUnique({ where: { code: input.code } });
        if (!citizen) return "not_allowed" as const;
        if (citizen.registeredWaId === input.waId) return "already_self" as const;
        if (isDemoChannelId(input.waId)) {
          // Browser demonstration sessions must not rewrite WhatsApp registration metadata.
          if (citizen.registeredWaId && isWhatsAppWaId(citizen.registeredWaId)) return "ok" as const;
          if (citizen.registeredWaId && isDemoChannelId(citizen.registeredWaId) && citizen.registeredWaId !== input.waId) {
            return "ok" as const;
          }
        }
        await tx.demoCitizen.update({
          where: { id: citizen.id },
          data: { registeredWaId: input.waId, language: input.language, registeredAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actorType: "citizen",
            actorId: citizen.id,
            action: "citizen.registered",
            entityType: "demo_citizen",
            entityId: citizen.code,
            metadata: {},
          },
        });
        await tx.notification.create({
          data: {
            citizenId: citizen.id,
            type: "registration",
            status: this.recordChatNotice ? "sent" : "deferred",
            summary: translate(input.language, "notify.registration", { code: citizen.code }),
            windowOpen: true,
          },
        });
        return "ok" as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return "already_other" as const;
      throw error;
    }
  }

  async setLanguage(citizenId: string, language: Language): Promise<void> {
    await this.db.demoCitizen.update({ where: { id: citizenId }, data: { language } });
  }

  async setOptIn(citizenId: string, optIn: boolean): Promise<void> {
    await this.db.demoCitizen.update({ where: { id: citizenId }, data: { notificationsOptIn: optIn } });
  }

  async recordConsent(input: { waId: string; citizenId?: string; decision: "granted" | "declined"; language: Language }) {
    await this.db.$transaction([
      this.db.consentRecord.create({
        data: {
          waId: input.waId,
          citizenId: input.citizenId,
          decision: input.decision,
          language: input.language,
          noticeVersion: NOTICE_VERSION,
        },
      }),
      this.db.auditEvent.create({
        data: {
          actorType: "citizen",
          actorId: input.waId,
          action: input.decision === "granted" ? "consent.granted" : "consent.declined",
          entityType: "consent",
          entityId: NOTICE_VERSION,
          metadata: {},
        },
      }),
    ]);
  }

  async listSchemes() {
    const schemes = await this.db.scheme.findMany({ where: { active: true }, orderBy: { code: "asc" } });
    return schemes.map((scheme) => ({
      id: scheme.id,
      name: pair(scheme.nameEn, scheme.nameOr),
      listTitle: pair(scheme.listTitleEn, scheme.listTitleOr),
      description: pair(scheme.descriptionEn, scheme.descriptionOr),
    }));
  }

  async getScheme(id: string) {
    const scheme = await this.db.scheme.findUnique({ where: { id } });
    if (!scheme) return null;
    return {
      id: scheme.id,
      name: pair(scheme.nameEn, scheme.nameOr),
      questions: scheme.questions as unknown as SchemeQuestion[],
      rules: scheme.rules as unknown as SchemeRule[],
    };
  }

  async listApplications(citizenId: string): Promise<ApplicationView[]> {
    const rows = await this.db.applicationRecord.findMany({
      where: { citizenId },
      include: { scheme: true },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => ({
      reference: row.reference,
      schemeName: pair(row.scheme.nameEn, row.scheme.nameOr),
      status: row.status,
      remarks: pair(row.remarksEn, row.remarksOr),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async findOwnedApplication(citizenId: string, reference: string): Promise<ApplicationView | null> {
    const row = await this.db.applicationRecord.findFirst({
      where: { citizenId, reference: { equals: reference, mode: "insensitive" } },
      include: { scheme: true },
    });
    if (!row) return null;
    return {
      reference: row.reference,
      schemeName: pair(row.scheme.nameEn, row.scheme.nameOr),
      status: row.status,
      remarks: pair(row.remarksEn, row.remarksOr),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listFacilities() {
    const facilities = await this.db.facility.findMany({ orderBy: { code: "asc" } });
    return facilities.map((facility) => ({
      code: facility.code,
      name: pair(facility.nameEn, facility.nameOr),
      description: pair(facility.descriptionEn, facility.descriptionOr),
      available: facility.available,
    }));
  }

  async verifyBenefit(citizenId: string, facilityCode: string): Promise<BenefitView> {
    const facility = await this.db.facility.findUnique({ where: { code: facilityCode } });
    const facilityName = pair(facility?.nameEn ?? facilityCode, facility?.nameOr ?? facilityCode);
    if (!facility || !facility.available) return { kind: "unavailable", facilityName };
    const record = await this.db.beneficiaryRecord.findUnique({
      where: { citizenId_facilityCode: { citizenId, facilityCode } },
    });
    if (!record) return { kind: "no_record", facilityName };
    return {
      kind: "received",
      reference: record.reference,
      deliveryStatus: record.deliveryStatus,
      deliveredOn: record.deliveredOn ? record.deliveredOn.toISOString().slice(0, 10) : "",
      notes: pair(record.notesEn, record.notesOr),
      facilityName,
    };
  }

  async listDistricts(): Promise<Place[]> {
    const rows = await this.db.district.findMany({ orderBy: { id: "asc" } });
    return rows.map((item) => ({
      id: item.id,
      title: pair(item.listTitleEn, item.listTitleOr),
      description: pair(item.nameEn, item.nameOr),
    }));
  }

  async listBlocks(districtId: string): Promise<Place[]> {
    const rows = await this.db.block.findMany({ where: { districtId }, orderBy: { id: "asc" } });
    return rows.map((item) => ({
      id: item.id,
      title: pair(item.listTitleEn, item.listTitleOr),
      description: pair(item.noteEn, item.noteOr),
    }));
  }

  async listGps(blockId: string): Promise<Place[]> {
    const rows = await this.db.gramPanchayat.findMany({ where: { blockId }, orderBy: { id: "asc" } });
    return rows.map((item) => ({
      id: item.id,
      title: pair(item.listTitleEn, item.listTitleOr),
      description: pair(item.nameEn, item.nameOr),
    }));
  }

  async listVillages(gpId: string): Promise<Place[]> {
    const rows = await this.db.village.findMany({ where: { gramPanchayatId: gpId }, orderBy: { id: "asc" } });
    return rows.map((item) => ({ id: item.id, title: pair(item.listTitleEn, item.listTitleOr) }));
  }

  async locationLabel(
    ids: { districtId?: string; blockId?: string; gpId?: string; villageId?: string },
    language: Language,
  ): Promise<string> {
    const [village, gp, block, district] = await Promise.all([
      ids.villageId ? this.db.village.findUnique({ where: { id: ids.villageId } }) : null,
      ids.gpId ? this.db.gramPanchayat.findUnique({ where: { id: ids.gpId } }) : null,
      ids.blockId ? this.db.block.findUnique({ where: { id: ids.blockId } }) : null,
      ids.districtId ? this.db.district.findUnique({ where: { id: ids.districtId } }) : null,
    ]);
    return [village, gp, block, district]
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => (language === "or" ? item.nameOr : item.nameEn))
      .join(", ");
  }

  async authorityName(category: string, language: Language): Promise<string> {
    const authority = await this.db.authority.findFirst({ where: { categories: { has: category } } });
    const fallback = authority ?? (await this.db.authority.findUnique({ where: { id: authorityForCategory(category) } }));
    if (!fallback) return "";
    return language === "or" ? fallback.nameOr : fallback.nameEn;
  }

  async createGrievance(input: CreateGrievanceInput) {
    const mode = input.mode ?? "registered";
    const anonymous = mode === "anonymous";
    if (!anonymous && !input.citizenId) return { ok: false as const };
    const key = anonymous ? senderKey(this.senderSecret, input.waId) : "";
    const dedupeKey = anonymous ? `anonymous:${key}:${input.idempotencyKey}` : `registered:${input.citizenId}:${input.idempotencyKey}`;
    try {
      return await this.db.$transaction(async (tx) => {
        const existing = await tx.grievance.findUnique({
          where: { dedupeKey },
          include: { authority: true },
        });
        if (existing) {
          const authorityName = existing.authority
            ? input.language === "or"
              ? existing.authority.nameOr
              : existing.authority.nameEn
            : "";
          return { ok: true as const, reference: existing.reference, created: false, authorityName };
        }
        const authorityId = authorityForCategory(input.category);
        const authority = await tx.authority.findUnique({ where: { id: authorityId } });
        const reference = referenceCode("GRV");
        const [district, block, gp, village] = await Promise.all([
          input.districtId ? tx.district.findUnique({ where: { id: input.districtId } }) : null,
          input.blockId ? tx.block.findUnique({ where: { id: input.blockId } }) : null,
          input.gramPanchayatId ? tx.gramPanchayat.findUnique({ where: { id: input.gramPanchayatId } }) : null,
          input.villageId ? tx.village.findUnique({ where: { id: input.villageId } }) : null,
        ]);
        const grievance = await tx.grievance.create({
          data: {
            reference,
            mode,
            dedupeKey,
            citizenId: anonymous ? null : input.citizenId,
            category: input.category,
            districtId: input.districtId || null,
            blockId: input.blockId || null,
            gramPanchayatId: input.gramPanchayatId || null,
            villageId: input.villageId || null,
            locationDistrict: input.locationDistrict?.trim() || district?.nameEn || "",
            locationBlock: input.locationBlock?.trim() || block?.nameEn || "",
            locationGramPanchayat: input.locationGramPanchayat?.trim() || gp?.nameEn || "",
            locationVillage: input.locationVillage?.trim() || village?.nameEn || "",
            description: input.description,
            status: "submitted",
            authorityId: authority?.id,
            idempotencyKey: input.idempotencyKey,
            dataOrigin: isDemoChannelId(input.waId) ? "browser_demonstration" : "synthetic_demonstration",
          },
        });
        await tx.grievanceEvent.create({
          data: { grievanceId: grievance.id, toStatus: "submitted", actorAdminId: null },
        });
        if (anonymous) {
          await tx.grievanceChannel.create({
            data: { grievanceId: grievance.id, senderKey: key, waId: input.waId, language: input.language },
          });
        } else if (isDemoChannelId(input.waId)) {
          await tx.grievanceChannel.create({
            data: {
              grievanceId: grievance.id,
              senderKey: senderKey(this.senderSecret, input.waId),
              waId: input.waId,
              language: input.language,
            },
          });
        }
        const evidenceIds = input.evidenceIds ?? [];
        if (evidenceIds.length > 0) {
          await tx.evidenceAttachment.updateMany({
            where: {
              id: { in: evidenceIds },
              status: "pending",
              ...(anonymous ? {} : { citizenId: input.citizenId }),
            },
            data: { grievanceId: grievance.id, status: "attached", ...(anonymous ? { citizenId: null } : {}) },
          });
        }
        await tx.auditEvent.create({
          data: {
            actorType: "citizen",
            actorId: anonymous ? "" : (input.citizenId ?? ""),
            action: "grievance.created",
            entityType: "grievance",
            entityId: reference,
            metadata: { category: input.category, mode },
          },
        });
        await tx.notification.create({
          data: {
            citizenId: anonymous ? null : input.citizenId,
            type: "grievance_ack",
            status: this.recordChatNotice ? "sent" : "deferred",
            summary: translate(input.language, "notify.grievance_ack", { reference }),
            windowOpen: true,
          },
        });
        const authorityName = authority ? (input.language === "or" ? authority.nameOr : authority.nameEn) : "";
        return { ok: true as const, reference, created: true, authorityName };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.db.grievance.findUnique({
          where: { dedupeKey },
          include: { authority: true },
        });
        if (existing) {
          const authorityName = existing.authority
            ? input.language === "or"
              ? existing.authority.nameOr
              : existing.authority.nameEn
            : "";
          return { ok: true as const, reference: existing.reference, created: false, authorityName };
        }
      }
      return { ok: false as const };
    }
  }

  async trackGrievance(input: { citizenId: string | null; waId: string; reference: string }): Promise<GrievanceView | null> {
    const grievance = await this.db.grievance.findFirst({
      where: { reference: { equals: input.reference, mode: "insensitive" } },
      include: { authority: true, channel: true },
    });
    if (!grievance) return null;
    if (grievance.mode === "anonymous") {
      if (!grievance.channel || !senderKeyMatches(this.senderSecret, input.waId, grievance.channel.senderKey)) return null;
    } else if (!input.citizenId || grievance.citizenId !== input.citizenId) {
      return null;
    }
    return this.grievanceView(grievance);
  }

  async listActiveGrievances(citizenId: string): Promise<GrievanceView[] | "unavailable"> {
    try {
      const rows = await this.db.grievance.findMany({
        where: { citizenId, mode: "registered", status: { in: [...ACTIVE_STATUSES] } },
        include: { authority: true },
        orderBy: { updatedAt: "desc" },
      });
      return rows.map((row) => this.grievanceView(row));
    } catch {
      return "unavailable";
    }
  }

  async listGrievanceHistory(citizenId: string): Promise<GrievanceView[] | "unavailable"> {
    try {
      const rows = await this.db.grievance.findMany({
        where: { citizenId, mode: "registered", status: { in: [...HISTORY_STATUSES] } },
        include: { authority: true },
        orderBy: { updatedAt: "desc" },
      });
      return rows.map((row) => this.grievanceView(row));
    } catch {
      return "unavailable";
    }
  }

  async findSimilarOpenGrievances(
    citizenId: string,
    input: {
      category: string;
      districtId?: string | null;
      blockId?: string | null;
      gramPanchayatId?: string | null;
      villageId?: string | null;
      locationDistrict?: string;
      locationBlock?: string;
      locationGramPanchayat?: string;
      locationVillage?: string;
    },
  ): Promise<GrievanceView[]> {
    const rows = await this.db.grievance.findMany({
      where: {
        citizenId,
        mode: "registered",
        status: { in: [...ACTIVE_STATUSES] },
        category: input.category,
        ...(input.villageId
          ? {
              districtId: input.districtId,
              blockId: input.blockId,
              gramPanchayatId: input.gramPanchayatId,
              villageId: input.villageId,
            }
          : {
              locationDistrict: { equals: input.locationDistrict ?? "", mode: "insensitive" },
              locationBlock: { equals: input.locationBlock ?? "", mode: "insensitive" },
              locationGramPanchayat: { equals: input.locationGramPanchayat ?? "", mode: "insensitive" },
              locationVillage: { equals: input.locationVillage ?? "", mode: "insensitive" },
            }),
      },
      include: { authority: true },
      orderBy: { updatedAt: "desc" },
      take: 5,
    });
    return rows.map((row) => this.grievanceView(row));
  }

  async listFaqCategories(): Promise<FaqCategoryView[]> {
    const rows = await this.db.faqCategory.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    return rows.map((row) => ({
      id: row.id,
      title: pair(row.titleEn, row.titleOr),
      sortOrder: row.sortOrder,
    }));
  }

  async listFaqEntries(categoryId: string): Promise<FaqEntryView[]> {
    const rows = await this.db.faqEntry.findMany({
      where: { categoryId, active: true, status: { not: "archived" } },
      orderBy: { sortOrder: "asc" },
    });
    return rows.map((row) => this.faqView(row));
  }

  async getFaqEntry(id: string): Promise<FaqEntryView | null> {
    const row = await this.db.faqEntry.findFirst({ where: { id, active: true, status: { not: "archived" } } });
    return row ? this.faqView(row) : null;
  }

  async matchFaq(text: string, language: Language): Promise<FaqEntryView | null> {
    const rows = await this.db.faqEntry.findMany({ where: { active: true, status: { not: "archived" } } });
    return matchFaqEntries(
      rows.map((row) => this.faqView(row)),
      text,
      language,
    );
  }

  private grievanceView(grievance: {
    reference: string;
    category: string;
    createdAt: Date;
    status: string;
    updatedAt: Date;
    publicRemarks: string;
    districtId?: string | null;
    blockId?: string | null;
    gramPanchayatId?: string | null;
    villageId?: string | null;
    locationDistrict?: string;
    locationBlock?: string;
    locationGramPanchayat?: string;
    locationVillage?: string;
    description?: string;
    authority?: { nameEn: string; nameOr: string } | null;
  }): GrievanceView {
    return {
      reference: grievance.reference,
      category: grievance.category,
      submittedAt: grievance.createdAt.toISOString(),
      status: grievance.status,
      authorityName: pair(grievance.authority?.nameEn ?? "", grievance.authority?.nameOr ?? ""),
      updatedAt: grievance.updatedAt.toISOString(),
      publicRemarks: grievance.publicRemarks,
      districtId: grievance.districtId ?? undefined,
      blockId: grievance.blockId ?? undefined,
      gramPanchayatId: grievance.gramPanchayatId ?? undefined,
      villageId: grievance.villageId ?? undefined,
      locationDistrict: grievance.locationDistrict,
      locationBlock: grievance.locationBlock,
      locationGramPanchayat: grievance.locationGramPanchayat,
      locationVillage: grievance.locationVillage,
      description: grievance.description,
    };
  }

  private faqView(row: {
    id: string;
    categoryId: string;
    questionEn: string;
    questionOr: string;
    listTitleEn: string;
    listTitleOr: string;
    answerEn: string | null;
    answerOr: string | null;
    aliases: unknown;
    keywords: unknown;
    authRequired: boolean;
    relatedWorkflow: string | null;
    status: "draft" | "approved" | "published" | "archived";
  }): FaqEntryView {
    const published = row.status === "published" && Boolean(row.answerEn && row.answerOr);
    return {
      id: row.id,
      categoryId: row.categoryId,
      question: pair(row.questionEn, row.questionOr),
      listTitle: pair(row.listTitleEn, row.listTitleOr),
      answer: published ? pair(row.answerEn!, row.answerOr!) : null,
      aliases: Array.isArray(row.aliases) ? (row.aliases as string[]) : [],
      keywords: Array.isArray(row.keywords) ? (row.keywords as string[]) : [],
      authRequired: row.authRequired,
      relatedWorkflow: row.relatedWorkflow,
      status: row.status,
      published,
    };
  }

  async saveSampleEvidence(citizenId: string | null): Promise<{ evidenceId: string }> {
    return this.evidence.saveSample(citizenId);
  }

  async deleteEvidence(evidenceId: string): Promise<void> {
    await this.evidence.deletePending(evidenceId);
  }

  async createSupport(input: { waId: string; citizenId: string | null; language: Language }) {
    const reference = referenceCode("SUP");
    await this.db.$transaction([
      this.db.supportRequest.create({
        data: {
          reference,
          waId: input.waId,
          citizenId: input.citizenId,
          language: input.language,
          summary: "Help request from WhatsApp",
        },
      }),
      this.db.auditEvent.create({
        data: {
          actorType: "citizen",
          actorId: input.citizenId ?? "",
          action: "support.requested",
          entityType: "support_request",
          entityId: reference,
          metadata: {},
        },
      }),
    ]);
    return { reference };
  }

  async audit(input: {
    actorType: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    await this.db.auditEvent.create({
      data: {
        actorType: input.actorType,
        actorId: input.actorId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: input.metadata ?? {},
      },
    });
  }

  async countGrievances(citizenId?: string): Promise<number> {
    return this.db.grievance.count({ where: citizenId ? { citizenId } : undefined });
  }

  private view(citizen: CitizenRow): CitizenView {
    const village = citizen.village;
    const gp = village.gramPanchayat;
    const block = gp.block;
    const district = block.district;
    return {
      id: citizen.id,
      code: citizen.code,
      fullName: pair(citizen.fullNameEn, citizen.fullNameOr),
      careOf: pair(citizen.careOfEn, citizen.careOfOr),
      village: pair(village.nameEn, village.nameOr),
      gp: pair(gp.nameEn, gp.nameOr),
      block: pair(block.nameEn, block.nameOr),
      blockNote: pair(block.noteEn, block.noteOr),
      district: pair(district.nameEn, district.nameOr),
      villageId: village.id,
      gpId: gp.id,
      blockId: block.id,
      districtId: district.id,
      registeredWaId: citizen.registeredWaId,
      language: citizen.language,
      notificationsOptIn: citizen.notificationsOptIn,
    };
  }
}
