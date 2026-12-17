import type { SchemeQuestion, SchemeRule } from "../demo/synthetic-data";
import type { Language } from "../localization/i18n";

export interface LocalizedText {
  en: string;
  or: string;
}

export interface CitizenView {
  id: string;
  code: string;
  fullName: LocalizedText;
  careOf: LocalizedText;
  village: LocalizedText;
  gp: LocalizedText;
  block: LocalizedText;
  blockNote: LocalizedText;
  district: LocalizedText;
  villageId: string | null;
  gpId: string | null;
  blockId: string | null;
  districtId: string | null;
  registeredWaId: string | null;
  language: Language | null;
  notificationsOptIn: boolean;
}

export interface Place {
  id: string;
  title: LocalizedText;
  description?: LocalizedText;
}

export interface ApplicationView {
  reference: string;
  schemeName: LocalizedText;
  status: "submitted" | "under_verification" | "approved" | "rejected" | "completed";
  remarks: LocalizedText;
  updatedAt: string;
}

export type BenefitView =
  | {
      kind: "received";
      reference: string;
      deliveryStatus: string;
      deliveredOn: string;
      notes: LocalizedText;
      facilityName: LocalizedText;
    }
  | { kind: "no_record"; facilityName: LocalizedText }
  | { kind: "unavailable"; facilityName: LocalizedText };

export interface GrievanceView {
  reference: string;
  category: string;
  submittedAt: string;
  status: string;
  authorityName: LocalizedText;
  updatedAt: string;
  publicRemarks: string;
  districtId?: string;
  blockId?: string;
  gramPanchayatId?: string;
  villageId?: string;
  locationDistrict?: string;
  locationBlock?: string;
  locationGramPanchayat?: string;
  locationVillage?: string;
  description?: string;
}

export interface FaqCategoryView {
  id: string;
  title: LocalizedText;
  sortOrder: number;
}

export interface FaqEntryView {
  id: string;
  categoryId: string;
  question: LocalizedText;
  listTitle: LocalizedText;
  answer: LocalizedText | null;
  aliases: string[];
  keywords: string[];
  authRequired: boolean;
  relatedWorkflow: string | null;
  status: "draft" | "approved" | "published" | "archived";
  published: boolean;
}

export interface CreateGrievanceInput {
  mode?: "registered" | "anonymous";
  citizenId: string | null;
  waId: string;
  category: string;
  districtId?: string | null;
  blockId?: string | null;
  gramPanchayatId?: string | null;
  villageId?: string | null;
  locationDistrict?: string;
  locationBlock?: string;
  locationGramPanchayat?: string;
  locationVillage?: string;
  description: string;
  evidenceIds?: string[];
  idempotencyKey: string;
  language: Language;
}

export interface ApplicantAuthSession {
  id: string;
  waId: string;
  citizenId: string;
  generation: number;
  provider: string;
}

export interface PilotStore {
  /** Channel allowlist only — not proof of applicant identity. */
  getTesterBinding(waId: string): Promise<{ allowed: true; defaultCitizenCode?: string } | null>;
  getCitizenByCode(code: string): Promise<CitizenView | "unavailable" | null>;
  getCitizenById(id: string): Promise<CitizenView | null>;
  /** Prefer active applicant session; legacy WA metadata is not exclusive ownership. */
  getCitizenByWa(waId: string): Promise<CitizenView | null>;
  getActiveApplicantSession(waId: string): Promise<ApplicantAuthSession | null>;
  beginAuthChallenge(input: {
    waId: string;
    citizenId: string;
    purpose: string;
    resumeWorkflow?: string;
  }): Promise<{ challengeId: string; pilotNotice: boolean } | { error: "provider_disabled" }>;
  verifyAuthChallenge(input: {
    waId: string;
    code: string;
  }): Promise<
    | { outcome: "ok"; session: ApplicantAuthSession; resumeWorkflow?: string }
    | { outcome: "invalid" | "expired" | "locked" | "missing" | "provider_denied" }
  >;
  revokeApplicantAuth(waId: string, reason: string): Promise<void>;
  touchApplicantAuth(sessionId: string): Promise<void>;
  isPilotOtpEnabled(): boolean;
  registerCitizen(input: {
    waId: string;
    code: string;
    language: Language;
  }): Promise<"ok" | "already_other" | "already_self" | "not_allowed" | "unavailable">;
  setLanguage(citizenId: string, language: Language): Promise<void>;
  setOptIn(citizenId: string, optIn: boolean): Promise<void>;
  recordConsent(input: {
    waId: string;
    citizenId?: string;
    decision: "granted" | "declined";
    language: Language;
  }): Promise<void>;
  listSchemes(): Promise<{ id: string; name: LocalizedText; listTitle: LocalizedText; description: LocalizedText }[]>;
  getScheme(id: string): Promise<{
    id: string;
    name: LocalizedText;
    questions: SchemeQuestion[];
    rules: SchemeRule[];
  } | null>;
  listApplications(citizenId: string): Promise<ApplicationView[]>;
  findOwnedApplication(citizenId: string, reference: string): Promise<ApplicationView | null>;
  listFacilities(): Promise<{ code: string; name: LocalizedText; description: LocalizedText; available: boolean }[]>;
  verifyBenefit(citizenId: string, facilityCode: string): Promise<BenefitView>;
  listDistricts(): Promise<Place[]>;
  listBlocks(districtId: string): Promise<Place[]>;
  listGps(blockId: string): Promise<Place[]>;
  listVillages(gpId: string): Promise<Place[]>;
  locationLabel(
    ids: { districtId?: string; blockId?: string; gpId?: string; villageId?: string },
    language: Language,
  ): Promise<string>;
  authorityName(category: string, language: Language): Promise<string>;
  createGrievance(
    input: CreateGrievanceInput,
  ): Promise<{ ok: true; reference: string; created: boolean; authorityName: string } | { ok: false }>;
  trackGrievance(input: { citizenId: string | null; waId: string; reference: string }): Promise<GrievanceView | null>;
  listActiveGrievances(citizenId: string): Promise<GrievanceView[] | "unavailable">;
  listGrievanceHistory(citizenId: string): Promise<GrievanceView[] | "unavailable">;
  findSimilarOpenGrievances(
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
  ): Promise<GrievanceView[]>;
  listFaqCategories(): Promise<FaqCategoryView[]>;
  listFaqEntries(categoryId: string): Promise<FaqEntryView[]>;
  getFaqEntry(id: string): Promise<FaqEntryView | null>;
  matchFaq(text: string, language: Language): Promise<FaqEntryView | null>;
  saveSampleEvidence(citizenId: string | null): Promise<{ evidenceId: string }>;
  deleteEvidence(evidenceId: string): Promise<void>;
  createSupport(input: { waId: string; citizenId: string | null; language: Language }): Promise<{ reference: string }>;
  audit(input: {
    actorType: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<void>;
  countGrievances(citizenId?: string): Promise<number>;
}
