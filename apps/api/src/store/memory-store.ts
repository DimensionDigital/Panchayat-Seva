import { referenceCode } from "../common/crypto";
import { isDemoChannelId, isWhatsAppWaId } from "../demo/channel-id";
import { faqCategories, faqEntries } from "../demo/faq-data";
import { NOTICE_VERSION } from "../demo/synthetic-data";
import {
  applications,
  authorities,
  authorityForCategory,
  benefits,
  blocks,
  citizens,
  districts,
  facilities,
  gramPanchayats,
  schemes,
  villages,
} from "../demo/synthetic-data";
import { matchFaqEntries } from "../faq/match";
import type { Language } from "../localization/i18n";
import type {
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
} from "./types";

const ACTIVE_STATUSES = new Set(["submitted", "assigned", "in_progress"]);
const HISTORY_STATUSES = new Set(["resolved", "closed"]);

interface MutableCitizen {
  id: string;
  code: string;
  fullName: LocalizedText;
  careOf: LocalizedText;
  villageId: string;
  registeredWaId: string | null;
  language: Language | null;
  notificationsOptIn: boolean;
}

interface MemoryGrievance extends GrievanceView {
  mode: "registered" | "anonymous";
  citizenId: string | null;
  senderWaId: string | null;
  idempotencyKey: string;
  description: string;
  internalRemarks: string;
  authorityId: string | null;
}

interface MemoryEvidence {
  id: string;
  citizenId: string | null;
  status: "pending" | "attached" | "deleted";
}

const pair = (en: string, or: string): LocalizedText => ({ en, or });

export class MemoryStore implements PilotStore {
  readonly audits: { action: string; entityId: string }[] = [];
  readonly consents: { waId: string; decision: string }[] = [];
  departmentDown = false;
  failGrievance = false;
  private readonly citizens: MutableCitizen[];
  private readonly allowedWa = new Set<string>();
  private readonly grievances: MemoryGrievance[] = [];
  private readonly evidence = new Map<string, MemoryEvidence>();
  private evidenceCounter = 0;
  private readonly challenges = new Map<
    string,
    {
      id: string;
      waId: string;
      citizenId: string;
      status: string;
      attempts: number;
      maxAttempts: number;
      expiresAt: number;
      resumeWorkflow?: string;
    }
  >();
  private readonly applicantSessions = new Map<
    string,
    { id: string; waId: string; citizenId: string; generation: number; provider: string; idleUntil: number; absoluteUntil: number; status: string }
  >();
  private challengeSeq = 0;
  private sessionSeq = 0;
  private readonly nowFn: () => number = () => Date.now();
  private readonly otpCode = "1111";
  private pilotOtp = true;

  constructor(allowed: string[] | Record<string, string> = ["919800000001", "919800000002"]) {
    this.citizens = citizens.map((citizen, index) => ({
      id: `citizen-${index + 1}`,
      code: citizen.code,
      fullName: pair(citizen.fullNameEn, citizen.fullNameOr),
      careOf: pair(citizen.careOfEn, citizen.careOfOr),
      villageId: citizen.villageId,
      registeredWaId: null,
      language: null,
      notificationsOptIn: true,
    }));
    if (Array.isArray(allowed)) {
      for (const waId of allowed) this.allowedWa.add(waId);
    } else {
      for (const waId of Object.keys(allowed)) this.allowedWa.add(waId);
    }
  }

  async getTesterBinding(waId: string): Promise<{ allowed: true; defaultCitizenCode?: string } | null> {
    if (this.allowedWa.has(waId) || isDemoChannelId(waId)) return { allowed: true };
    return null;
  }

  async getCitizenByCode(code: string): Promise<CitizenView | "unavailable" | null> {
    if (this.departmentDown || code === "DEMO-0000") return "unavailable";
    const citizen = this.citizens.find((item) => item.code === code);
    return citizen ? this.view(citizen) : null;
  }

  async getCitizenById(id: string): Promise<CitizenView | null> {
    const citizen = this.citizens.find((item) => item.id === id);
    return citizen ? this.view(citizen) : null;
  }

  async getCitizenByWa(waId: string): Promise<CitizenView | null> {
    const session = await this.getActiveApplicantSession(waId);
    if (session) return this.getCitizenById(session.citizenId);
    const citizen = this.citizens.find((item) => item.registeredWaId === waId);
    return citizen ? this.view(citizen) : null;
  }

  async getActiveApplicantSession(waId: string) {
    const now = this.nowFn();
    for (const row of this.applicantSessions.values()) {
      if (row.waId !== waId || row.status !== "active") continue;
      if (row.idleUntil <= now || row.absoluteUntil <= now) {
        row.status = "expired";
        continue;
      }
      return { id: row.id, waId: row.waId, citizenId: row.citizenId, generation: row.generation, provider: row.provider };
    }
    return null;
  }

  async beginAuthChallenge(input: {
    waId: string;
    citizenId: string;
    purpose: string;
    resumeWorkflow?: string;
  }) {
    if (!this.pilotOtp) return { error: "provider_disabled" as const };
    for (const row of this.challenges.values()) {
      if (row.waId === input.waId && (row.status === "pending" || row.status === "created")) row.status = "revoked";
    }
    this.challengeSeq += 1;
    const id = `chal-${this.challengeSeq}`;
    this.challenges.set(id, {
      id,
      waId: input.waId,
      citizenId: input.citizenId,
      status: "pending",
      attempts: 0,
      maxAttempts: 5,
      expiresAt: this.nowFn() + 300_000,
      resumeWorkflow: input.resumeWorkflow,
    });
    return { challengeId: id, pilotNotice: true };
  }

  async verifyAuthChallenge(input: { waId: string; code: string }) {
    const challenge = [...this.challenges.values()]
      .filter((row) => row.waId === input.waId && row.status === "pending")
      .sort((a, b) => b.expiresAt - a.expiresAt)[0];
    if (!challenge) return { outcome: "missing" as const };
    if (challenge.expiresAt <= this.nowFn()) {
      challenge.status = "expired";
      return { outcome: "expired" as const };
    }
    if (input.code.trim() !== this.otpCode) {
      challenge.attempts += 1;
      if (challenge.attempts >= challenge.maxAttempts) {
        challenge.status = "locked";
        return { outcome: "locked" as const };
      }
      return { outcome: "invalid" as const };
    }
    challenge.status = "consumed";
    for (const row of this.applicantSessions.values()) {
      if (row.waId === input.waId && row.status === "active") row.status = "revoked";
    }
    this.sessionSeq += 1;
    const id = `asess-${this.sessionSeq}`;
    const now = this.nowFn();
    const session = {
      id,
      waId: input.waId,
      citizenId: challenge.citizenId,
      generation: 1,
      provider: "mock",
      idleUntil: now + 900_000,
      absoluteUntil: now + 3_600_000,
      status: "active",
    };
    this.applicantSessions.set(id, session);
    await this.audit({
      actorType: "citizen",
      actorId: challenge.citizenId,
      action: "auth.verify_ok",
      entityType: "applicant_session",
      entityId: id,
      metadata: { provider: "mock" },
    });
    return {
      outcome: "ok" as const,
      session: {
        id: session.id,
        waId: session.waId,
        citizenId: session.citizenId,
        generation: session.generation,
        provider: session.provider,
      },
      resumeWorkflow: challenge.resumeWorkflow,
    };
  }

  async revokeApplicantAuth(waId: string, _reason: string): Promise<void> {
    for (const row of this.applicantSessions.values()) {
      if (row.waId === waId && row.status === "active") row.status = "revoked";
    }
    for (const row of this.challenges.values()) {
      if (row.waId === waId && (row.status === "pending" || row.status === "created")) row.status = "revoked";
    }
  }

  async touchApplicantAuth(sessionId: string): Promise<void> {
    const row = this.applicantSessions.get(sessionId);
    if (row && row.status === "active") row.idleUntil = this.nowFn() + 900_000;
  }

  isPilotOtpEnabled(): boolean {
    return this.pilotOtp;
  }

  async registerCitizen(input: { waId: string; code: string; language: Language }) {
    if (this.departmentDown) return "unavailable" as const;
    if (!this.allowedWa.has(input.waId) && !isDemoChannelId(input.waId)) return "not_allowed" as const;
    const citizen = this.citizens.find((item) => item.code === input.code);
    if (!citizen) return "not_allowed" as const;
    if (citizen.registeredWaId === input.waId) return "already_self" as const;
    if (isDemoChannelId(input.waId) && citizen.registeredWaId && (isWhatsAppWaId(citizen.registeredWaId) || isDemoChannelId(citizen.registeredWaId))) {
      return "ok" as const;
    }
    citizen.registeredWaId = input.waId;
    citizen.language = input.language;
    await this.audit({
      actorType: "citizen",
      actorId: citizen.id,
      action: "citizen.registered",
      entityType: "demo_citizen",
      entityId: citizen.code,
    });
    return "ok" as const;
  }

  async setLanguage(citizenId: string, language: Language): Promise<void> {
    const citizen = this.citizens.find((item) => item.id === citizenId);
    if (citizen) citizen.language = language;
  }

  async setOptIn(citizenId: string, optIn: boolean): Promise<void> {
    const citizen = this.citizens.find((item) => item.id === citizenId);
    if (citizen) citizen.notificationsOptIn = optIn;
  }

  async recordConsent(input: { waId: string; citizenId?: string; decision: "granted" | "declined"; language: Language }) {
    this.consents.push({ waId: input.waId, decision: input.decision });
    await this.audit({
      actorType: "citizen",
      actorId: input.waId,
      action: input.decision === "granted" ? "consent.granted" : "consent.declined",
      entityType: "consent",
      entityId: NOTICE_VERSION,
    });
  }

  async listSchemes() {
    return schemes.map((scheme) => ({
      id: scheme.id,
      name: pair(scheme.nameEn, scheme.nameOr),
      listTitle: pair(scheme.listTitleEn, scheme.listTitleOr),
      description: pair(scheme.descriptionEn, scheme.descriptionOr),
    }));
  }

  async getScheme(id: string) {
    const scheme = schemes.find((item) => item.id === id);
    if (!scheme) return null;
    return {
      id: scheme.id,
      name: pair(scheme.nameEn, scheme.nameOr),
      questions: scheme.questions,
      rules: scheme.rules,
    };
  }

  async listApplications(citizenId: string): Promise<ApplicationView[]> {
    const citizen = this.citizens.find((item) => item.id === citizenId);
    if (!citizen) return [];
    return applications.filter((item) => item.citizenCode === citizen.code).map((item) => this.applicationView(item));
  }

  async findOwnedApplication(citizenId: string, reference: string): Promise<ApplicationView | null> {
    const owned = await this.listApplications(citizenId);
    return owned.find((item) => item.reference.toUpperCase() === reference.toUpperCase()) ?? null;
  }

  async listFacilities() {
    return facilities.map((facility) => ({
      code: facility.code,
      name: pair(facility.nameEn, facility.nameOr),
      description: pair(facility.descriptionEn, facility.descriptionOr),
      available: facility.available,
    }));
  }

  async verifyBenefit(citizenId: string, facilityCode: string): Promise<BenefitView> {
    const facility = facilities.find((item) => item.code === facilityCode);
    const facilityName = pair(facility?.nameEn ?? facilityCode, facility?.nameOr ?? facilityCode);
    if (!facility || !facility.available) return { kind: "unavailable", facilityName };
    const citizen = this.citizens.find((item) => item.id === citizenId);
    const record = benefits.find((item) => item.citizenCode === citizen?.code && item.facilityCode === facilityCode);
    if (!record) return { kind: "no_record", facilityName };
    return {
      kind: "received",
      reference: record.reference,
      deliveryStatus: record.deliveryStatus,
      deliveredOn: record.deliveredOn,
      notes: pair(record.notesEn, record.notesOr),
      facilityName,
    };
  }

  async listDistricts(): Promise<Place[]> {
    return districts.map((item) => ({
      id: item.id,
      title: pair(item.listTitleEn, item.listTitleOr),
      description: pair(item.nameEn, item.nameOr),
    }));
  }

  async listBlocks(districtId: string): Promise<Place[]> {
    return blocks
      .filter((item) => item.districtId === districtId)
      .map((item) => ({
        id: item.id,
        title: pair(item.listTitleEn, item.listTitleOr),
        description: pair(item.noteEn, item.noteOr),
      }));
  }

  async listGps(blockId: string): Promise<Place[]> {
    return gramPanchayats
      .filter((item) => item.blockId === blockId)
      .map((item) => ({ id: item.id, title: pair(item.listTitleEn, item.listTitleOr), description: pair(item.nameEn, item.nameOr) }));
  }

  async listVillages(gpId: string): Promise<Place[]> {
    return villages
      .filter((item) => item.gramPanchayatId === gpId)
      .map((item) => ({ id: item.id, title: pair(item.listTitleEn, item.listTitleOr) }));
  }

  async locationLabel(
    ids: { districtId?: string; blockId?: string; gpId?: string; villageId?: string },
    language: Language,
  ): Promise<string> {
    const district = districts.find((item) => item.id === ids.districtId);
    const block = blocks.find((item) => item.id === ids.blockId);
    const gp = gramPanchayats.find((item) => item.id === ids.gpId);
    const village = villages.find((item) => item.id === ids.villageId);
    return [village, gp, block, district]
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => ("nameEn" in item ? (language === "or" ? item.nameOr : item.nameEn) : ""))
      .filter(Boolean)
      .join(", ");
  }

  async authorityName(category: string, language: Language): Promise<string> {
    const authority = authorities.find((item) => item.id === authorityForCategory(category));
    if (!authority) return "";
    return language === "or" ? authority.nameOr : authority.nameEn;
  }

  async createGrievance(input: CreateGrievanceInput) {
    const mode = input.mode ?? "registered";
    const existing = this.grievances.find((item) => {
      if (item.idempotencyKey !== input.idempotencyKey) return false;
      return mode === "anonymous" ? item.mode === "anonymous" && item.senderWaId === input.waId : item.citizenId === input.citizenId;
    });
    if (existing) {
      return { ok: true as const, reference: existing.reference, created: false, authorityName: existing.authorityName[input.language] };
    }
    if (this.failGrievance) return { ok: false as const };
    if (mode === "registered" && !input.citizenId) return { ok: false as const };
    const authorityId = authorityForCategory(input.category);
    const authority = authorities.find((item) => item.id === authorityId);
    const now = new Date().toISOString();
    const grievance: MemoryGrievance = {
      mode,
      citizenId: mode === "anonymous" ? null : input.citizenId,
      senderWaId: mode === "anonymous" ? input.waId : null,
      idempotencyKey: input.idempotencyKey,
      reference: referenceCode("GRV"),
      category: input.category,
      description: input.description,
      districtId: input.districtId ?? undefined,
      blockId: input.blockId ?? undefined,
      gramPanchayatId: input.gramPanchayatId ?? undefined,
      villageId: input.villageId ?? undefined,
      locationDistrict: input.locationDistrict || districts.find((item) => item.id === input.districtId)?.nameEn || "",
      locationBlock: input.locationBlock || blocks.find((item) => item.id === input.blockId)?.nameEn || "",
      locationGramPanchayat: input.locationGramPanchayat || gramPanchayats.find((item) => item.id === input.gramPanchayatId)?.nameEn || "",
      locationVillage: input.locationVillage || villages.find((item) => item.id === input.villageId)?.nameEn || "",
      submittedAt: now,
      status: "submitted",
      authorityId,
      authorityName: pair(authority?.nameEn ?? "", authority?.nameOr ?? ""),
      updatedAt: now,
      publicRemarks: "",
      internalRemarks: "",
    };
    this.grievances.push(grievance);
    for (const evidenceId of input.evidenceIds ?? []) {
      const file = this.evidence.get(evidenceId);
      const owned = file && file.status === "pending" && (mode === "anonymous" || file.citizenId === input.citizenId);
      if (owned && file) {
        file.status = "attached";
        if (mode === "anonymous") file.citizenId = null;
      }
    }
    await this.audit({
      actorType: "citizen",
      actorId: mode === "anonymous" ? "" : (input.citizenId ?? ""),
      action: "grievance.created",
      entityType: "grievance",
      entityId: grievance.reference,
    });
    return { ok: true as const, reference: grievance.reference, created: true, authorityName: grievance.authorityName[input.language] };
  }

  async trackGrievance(input: { citizenId: string | null; waId: string; reference: string }): Promise<GrievanceView | null> {
    const grievance = this.grievances.find((item) => item.reference.toUpperCase() === input.reference.toUpperCase());
    if (!grievance) return null;
    if (grievance.mode === "anonymous") return grievance.senderWaId === input.waId ? grievance : null;
    return grievance.citizenId && grievance.citizenId === input.citizenId ? grievance : null;
  }

  async listActiveGrievances(citizenId: string): Promise<GrievanceView[] | "unavailable"> {
    return this.grievances
      .filter((item) => item.citizenId === citizenId && item.mode === "registered" && ACTIVE_STATUSES.has(item.status))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async listGrievanceHistory(citizenId: string): Promise<GrievanceView[] | "unavailable"> {
    return this.grievances
      .filter((item) => item.citizenId === citizenId && item.mode === "registered" && HISTORY_STATUSES.has(item.status))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
    const same = (storedId: string | undefined, storedLabel: string | undefined, inputId: string | null | undefined, inputLabel: string | undefined) => {
      if (inputId && storedId) return storedId === inputId;
      return (storedLabel ?? "").trim().toLowerCase() === (inputLabel ?? "").trim().toLowerCase() && Boolean((inputLabel ?? "").trim());
    };
    return this.grievances.filter(
      (item) =>
        item.citizenId === citizenId &&
        item.mode === "registered" &&
        ACTIVE_STATUSES.has(item.status) &&
        item.category === input.category &&
        same(item.districtId, item.locationDistrict, input.districtId, input.locationDistrict) &&
        same(item.blockId, item.locationBlock, input.blockId, input.locationBlock) &&
        same(item.gramPanchayatId, item.locationGramPanchayat, input.gramPanchayatId, input.locationGramPanchayat) &&
        same(item.villageId, item.locationVillage, input.villageId, input.locationVillage),
    );
  }

  async listFaqCategories(): Promise<FaqCategoryView[]> {
    return faqCategories
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        id: item.id,
        title: pair(item.titleEn, item.titleOr),
        sortOrder: item.sortOrder,
      }));
  }

  async listFaqEntries(categoryId: string): Promise<FaqEntryView[]> {
    return faqEntries
      .filter((item) => item.categoryId === categoryId && item.status !== "archived")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => this.faqView(item));
  }

  async getFaqEntry(id: string): Promise<FaqEntryView | null> {
    const item = faqEntries.find((entry) => entry.id === id);
    return item ? this.faqView(item) : null;
  }

  async matchFaq(text: string, language: Language): Promise<FaqEntryView | null> {
    const entries = faqEntries.filter((item) => item.status !== "archived").map((item) => this.faqView(item));
    return matchFaqEntries(entries, text, language);
  }

  private faqView(item: (typeof faqEntries)[number]): FaqEntryView {
    const published = item.status === "published" && Boolean(item.answerEn && item.answerOr);
    return {
      id: item.id,
      categoryId: item.categoryId,
      question: pair(item.questionEn, item.questionOr),
      listTitle: pair(item.listTitleEn, item.listTitleOr),
      answer: published ? pair(item.answerEn!, item.answerOr!) : null,
      aliases: item.aliases,
      keywords: item.keywords,
      authRequired: item.authRequired,
      relatedWorkflow: item.relatedWorkflow,
      status: item.status,
      published,
    };
  }

  async saveSampleEvidence(citizenId: string | null): Promise<{ evidenceId: string }> {
    this.evidenceCounter += 1;
    const id = `sample-${this.evidenceCounter}`;
    this.evidence.set(id, { id, citizenId, status: "pending" });
    return { evidenceId: id };
  }

  async deleteEvidence(evidenceId: string): Promise<void> {
    const file = this.evidence.get(evidenceId);
    if (file && file.status === "pending") file.status = "deleted";
  }

  evidenceStatus(evidenceId: string): "pending" | "attached" | "deleted" | undefined {
    return this.evidence.get(evidenceId)?.status;
  }

  async createSupport(input: { waId: string; citizenId: string | null; language: Language }) {
    const reference = referenceCode("SUP");
    await this.audit({
      actorType: "citizen",
      actorId: input.citizenId ?? input.waId,
      action: "support.requested",
      entityType: "support_request",
      entityId: reference,
    });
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
    this.audits.push({ action: input.action, entityId: input.entityId });
  }

  async countGrievances(citizenId?: string): Promise<number> {
    return this.grievances.filter((item) => !citizenId || item.citizenId === citizenId).length;
  }

  /** Test helper: administrative status change is visible to the next tracking request. */
  updateGrievance(reference: string, status: GrievanceView["status"], publicRemarks: string): void {
    const grievance = this.grievances.find((item) => item.reference === reference);
    if (!grievance) throw new Error("missing grievance");
    grievance.status = status;
    grievance.publicRemarks = publicRemarks;
    grievance.updatedAt = new Date().toISOString();
  }

  private view(citizen: MutableCitizen): CitizenView {
    const village = villages.find((item) => item.id === citizen.villageId);
    const gp = gramPanchayats.find((item) => item.id === village?.gramPanchayatId);
    const block = blocks.find((item) => item.id === gp?.blockId);
    const district = districts.find((item) => item.id === block?.districtId);
    return {
      id: citizen.id,
      code: citizen.code,
      fullName: citizen.fullName,
      careOf: citizen.careOf,
      village: pair(village?.nameEn ?? "", village?.nameOr ?? ""),
      gp: pair(gp?.nameEn ?? "", gp?.nameOr ?? ""),
      block: pair(block?.nameEn ?? "", block?.nameOr ?? ""),
      blockNote: pair(block?.noteEn ?? "", block?.noteOr ?? ""),
      district: pair(district?.nameEn ?? "", district?.nameOr ?? ""),
      villageId: village?.id ?? null,
      gpId: gp?.id ?? null,
      blockId: block?.id ?? null,
      districtId: district?.id ?? null,
      registeredWaId: citizen.registeredWaId,
      language: citizen.language,
      notificationsOptIn: citizen.notificationsOptIn,
    };
  }

  private applicationView(item: (typeof applications)[number]): ApplicationView {
    const scheme = schemes.find((candidate) => candidate.id === item.schemeId);
    return {
      reference: item.reference,
      schemeName: pair(scheme?.nameEn ?? "", scheme?.nameOr ?? ""),
      status: item.status,
      remarks: pair(item.remarksEn, item.remarksOr),
      updatedAt: item.updatedAt,
    };
  }
}
