import { formatDay, formatWhen } from "../common/dates";
import { isDemoChannelId } from "../demo/channel-id";
import { blocks, districts, gramPanchayats, grievanceCategories, villages, type SchemeQuestion } from "../demo/synthetic-data";
import { evaluateEligibility, formatEligibility } from "../eligibility/evaluate";
import {
  cleanPlaceName,
  firstTemplateProblem,
  parseComplaintTemplate,
  resolvePlace,
  type TemplateField,
} from "../grievance/complaint-template";
import { translate, type Language } from "../localization/i18n";
import type { LocalizedText, Place } from "../store/types";
import type { ActionContext, ActionResult, RenderResult, SubmitAction, RenderAction } from "./engine";
import type { FlowContext } from "./types";

function clip(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function pick(value: LocalizedText, language: Language): string {
  return value[language];
}

function actionId(ctx: ActionContext): string {
  return ctx.input?.kind === "action" ? ctx.input.actionId : "";
}

const categoryKey: Record<string, string> = {
  drinking_water: "grievance.cat_water",
  rural_infrastructure: "grievance.cat_infra",
  scheme_complaint: "grievance.cat_scheme",
  sanitation: "grievance.cat_sanitation",
  other: "grievance.cat_other",
};

function categoryLabel(category: string, language: Language): string {
  return translate(language, categoryKey[category] ?? "grievance.cat_other");
}

async function setLanguage(ctx: ActionContext): Promise<ActionResult> {
  const language: Language | null = actionId(ctx) === "lang.or" ? "or" : actionId(ctx) === "lang.en" ? "en" : null;
  if (!language) return { outcome: "invalid" };
  const patch: Partial<FlowContext> = {};
  if (ctx.citizenId) {
    await ctx.store.setLanguage(ctx.citizenId, language);
    const citizen = await ctx.store.getCitizenById(ctx.citizenId);
    if (citizen) patch.profileName = citizen.fullName[language];
  }
  return { outcome: "next", language, contextPatch: patch };
}

async function authToAuth(): Promise<ActionResult> {
  return { outcome: "next" };
}

async function authResolveCitizen(ctx: ActionContext): Promise<ActionResult> {
  const code = (ctx.context.citizenCode ?? "").trim().toUpperCase();
  if (!/^DEMO-\d{4}$/.test(code)) return { outcome: "missing" };
  const citizen = await ctx.store.getCitizenByCode(code);
  if (citizen === "unavailable") return { outcome: "unavailable" };
  if (!citizen) return { outcome: "missing" };
  return {
    outcome: "found",
    contextPatch: { pendingCitizenId: citizen.id, citizenCode: citizen.code },
  };
}

async function authBeginChallenge(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.context.pendingCitizenId) return { outcome: "error" };
  const started = await ctx.store.beginAuthChallenge({
    waId: ctx.waId,
    citizenId: ctx.context.pendingCitizenId,
    purpose: ctx.context.resumeWorkflow ? "service" : "login",
    resumeWorkflow: ctx.context.resumeWorkflow,
  });
  if ("error" in started) return { outcome: "error" };
  return { outcome: "ok" };
}

async function authVerifyOtp(ctx: ActionContext): Promise<ActionResult> {
  const code = (ctx.context.otpCode ?? "").trim();
  const result = await ctx.store.verifyAuthChallenge({ waId: ctx.waId, code });
  if (result.outcome !== "ok") {
    return { outcome: result.outcome, contextPatch: { otpCode: undefined } };
  }
  const citizen = await ctx.store.getCitizenById(result.session.citizenId);
  if (citizen) {
    await ctx.store.registerCitizen({ waId: ctx.waId, code: citizen.code, language: ctx.language });
  }
  return {
    outcome: "ok",
    citizenId: result.session.citizenId,
    contextPatch: {
      otpCode: undefined,
      pendingCitizenId: undefined,
      authSessionId: result.session.id,
      authGeneration: result.session.generation,
      resumeWorkflow: result.resumeWorkflow ?? ctx.context.resumeWorkflow,
      profileName: citizen?.fullName[ctx.language],
      citizenCode: citizen?.code,
      profileCareOf: citizen?.careOf[ctx.language],
      profileVillage: citizen?.village[ctx.language],
      profileGp: citizen?.gp[ctx.language],
      profileBlock: citizen?.block[ctx.language],
      profileBlockNote: citizen?.blockNote[ctx.language],
    },
  };
}

async function authCancelVerify(ctx: ActionContext): Promise<ActionResult> {
  await ctx.store.revokeApplicantAuth(ctx.waId, "auth_cancelled");
  return {
    outcome: "next",
    citizenId: null,
    contextPatch: {
      authSessionId: undefined,
      authGeneration: undefined,
      citizenCode: undefined,
      profileName: undefined,
      pendingCitizenId: undefined,
      resumeWorkflow: undefined,
    },
  };
}

async function authBeginAddProfile(ctx: ActionContext): Promise<ActionResult> {
  await ctx.store.revokeApplicantAuth(ctx.waId, "add_profile");
  return {
    outcome: "next",
    citizenId: null,
    contextPatch: {
      authSessionId: undefined,
      authGeneration: undefined,
      citizenCode: undefined,
      profileName: undefined,
      pendingCitizenId: undefined,
      resumeWorkflow: undefined,
    },
  };
}

async function authResumeTarget(ctx: ActionContext): Promise<ActionResult> {
  return { outcome: ctx.context.resumeWorkflow ? "service" : "menu" };
}

async function authJumpResume(ctx: ActionContext): Promise<ActionResult> {
  const target = ctx.context.resumeWorkflow ?? "menu";
  return { outcome: target, contextPatch: { resumeWorkflow: undefined } };
}

async function authSwitchChoice(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "switch_yes") return { outcome: "switch" };
  if (choice === "switch_cancel" || choice === "cancel") return { outcome: "cancel" };
  return { outcome: "invalid" };
}

async function authBeginSwitch(ctx: ActionContext): Promise<ActionResult> {
  await ctx.store.revokeApplicantAuth(ctx.waId, "switch_applicant");
  for (const id of ctx.context.evidenceIds ?? []) await ctx.store.deleteEvidence(id);
  return {
    outcome: "next",
    citizenId: null,
    contextPatch: {
      category: undefined,
      districtId: undefined,
      blockId: undefined,
      gpId: undefined,
      villageId: undefined,
      description: undefined,
      evidenceIds: [],
      evidenceLabel: undefined,
      idempotencyKey: undefined,
      editing: false,
      resultText: undefined,
      trackRef: undefined,
      trackOffset: undefined,
      similarRef: undefined,
      applicationRef: undefined,
      facilityCode: undefined,
      schemeId: undefined,
      questionIndex: undefined,
      answers: {},
      authSessionId: undefined,
      authGeneration: undefined,
      pendingCitizenId: undefined,
      citizenCode: undefined,
      profileName: undefined,
      resumeWorkflow: undefined,
    },
  };
}

async function answerConsent(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice !== "agree" && choice !== "decline") return { outcome: "invalid" };
  await ctx.store.recordConsent({
    waId: ctx.waId,
    citizenId: ctx.citizenId ?? undefined,
    decision: choice === "agree" ? "granted" : "declined",
    language: ctx.language,
  });
  if (choice === "decline") return { outcome: "decline" };
  return { outcome: "agree", contextPatch: { consentGranted: true } };
}

async function lookupIdentity(ctx: ActionContext): Promise<ActionResult> {
  const code = ctx.context.citizenCode ?? "";
  const binding = await ctx.store.getTesterBinding(ctx.waId);
  if (!binding) return { outcome: "wrong" };
  const citizen = await ctx.store.getCitizenByCode(code);
  if (citizen === "unavailable") return { outcome: "unavailable" };
  if (!citizen) return { outcome: "unknown" };
  const profile: Partial<FlowContext> = {
    citizenCode: citizen.code,
    profileName: citizen.fullName[ctx.language],
    profileCareOf: citizen.careOf[ctx.language],
    profileVillage: citizen.village[ctx.language],
    profileGp: citizen.gp[ctx.language],
    profileBlock: citizen.block[ctx.language],
    profileBlockNote: citizen.blockNote[ctx.language],
    pendingCitizenId: citizen.id,
  };
  if (citizen.registeredWaId === ctx.waId) return { outcome: "already_self", citizenId: citizen.id, contextPatch: profile };
  if (citizen.registeredWaId && citizen.registeredWaId !== ctx.waId && !isDemoChannelId(ctx.waId)) {
    return { outcome: "already_other", contextPatch: profile };
  }
  return { outcome: "found", contextPatch: profile };
}

async function commitIdentity(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.context.consentGranted || !ctx.context.citizenCode) return { outcome: "error" };
  const result = await ctx.store.registerCitizen({
    waId: ctx.waId,
    code: ctx.context.citizenCode,
    language: ctx.language,
  });
  if (result !== "ok" && result !== "already_self") return { outcome: "error" };
  const citizen = await ctx.store.getCitizenByWa(ctx.waId);
  if (!citizen) return { outcome: "error" };
  return {
    outcome: "ok",
    citizenId: citizen.id,
    contextPatch: { profileName: citizen.fullName[ctx.language], citizenCode: citizen.code },
  };
}

async function listSchemes(ctx: ActionContext): Promise<RenderResult> {
  const schemes = await ctx.store.listSchemes();
  return {
    rows: schemes.map((scheme) => ({
      id: `scheme.${scheme.id}`,
      title: pick(scheme.listTitle, ctx.language),
      description: clip(pick(scheme.description, ctx.language), 72),
      sectionTitle: translate(ctx.language, "menu.section_services"),
    })),
  };
}

async function selectScheme(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (!id.startsWith("scheme.")) return { outcome: "invalid" };
  const scheme = await ctx.store.getScheme(id.slice("scheme.".length));
  if (!scheme) return { outcome: "empty" };
  return {
    outcome: "next",
    contextPatch: { schemeId: scheme.id, questionIndex: 0, answers: {}, resultText: undefined },
  };
}

async function presentQuestion(ctx: ActionContext): Promise<RenderResult> {
  const scheme = ctx.context.schemeId ? await ctx.store.getScheme(ctx.context.schemeId) : null;
  const index = ctx.context.questionIndex ?? 0;
  const question = scheme?.questions[index];
  if (!scheme || !question) return { text: translate(ctx.language, "common.error"), buttons: [] };
  return {
    text: question.prompt[ctx.language],
    buttons: question.options.map((option) => ({ id: `opt.${option.id}`, title: option.label[ctx.language] })),
  };
}

async function answerQuestion(ctx: ActionContext): Promise<ActionResult> {
  const scheme = ctx.context.schemeId ? await ctx.store.getScheme(ctx.context.schemeId) : null;
  const index = ctx.context.questionIndex ?? 0;
  const question: SchemeQuestion | undefined = scheme?.questions[index];
  const selected = actionId(ctx).startsWith("opt.") ? actionId(ctx).slice(4) : "";
  if (!scheme || !question || !question.options.some((option) => option.id === selected)) return { outcome: "invalid" };
  const answers = { ...(ctx.context.answers ?? {}), [question.id]: selected };
  const more = index + 1 < scheme.questions.length;
  return {
    outcome: more ? "more" : "done",
    contextPatch: { answers, questionIndex: index + 1 },
  };
}

async function evaluateScheme(ctx: ActionContext): Promise<ActionResult> {
  const scheme = ctx.context.schemeId ? await ctx.store.getScheme(ctx.context.schemeId) : null;
  if (!scheme) return { outcome: "error" };
  const result = evaluateEligibility(scheme.questions, scheme.rules, ctx.context.answers ?? {}, ctx.language);
  return {
    outcome: result.outcome,
    contextPatch: {
      resultText: formatEligibility({
        schemeName: scheme.name[ctx.language],
        result,
        language: ctx.language,
      }),
    },
  };
}

async function listApplications(ctx: ActionContext): Promise<RenderResult> {
  if (!ctx.citizenId) return { rows: [] };
  const applications = await ctx.store.listApplications(ctx.citizenId);
  const sectionTitle = translate(ctx.language, "application.section");
  return {
    rows: [
      ...applications.map((item) => ({
        id: `app.${item.reference}`,
        title: item.reference,
        description: clip(`${pick(item.schemeName, ctx.language)} · ${translate(ctx.language, `status.${item.status}`)}`, 72),
        sectionTitle,
      })),
      {
        id: "app.enter",
        title: translate(ctx.language, "application.enter_row"),
        description: translate(ctx.language, "application.enter_desc"),
        sectionTitle,
      },
    ],
  };
}

async function selectApplication(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (id === "app.enter") return { outcome: "enter" };
  if (!id.startsWith("app.")) return { outcome: "invalid" };
  return { outcome: "selected", contextPatch: { applicationRef: id.slice(4).toUpperCase() } };
}

async function lookupApplication(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.citizenId || !ctx.context.applicationRef) return { outcome: "missing" };
  const application = await ctx.store.findOwnedApplication(ctx.citizenId, ctx.context.applicationRef);
  if (!application) return { outcome: "missing", contextPatch: { resultText: undefined } };
  const resultText = translate(ctx.language, "application.result", {
    reference: application.reference,
    scheme: pick(application.schemeName, ctx.language),
    status: translate(ctx.language, `status.${application.status}`),
    updated: formatWhen(application.updatedAt, ctx.language),
    remarks: pick(application.remarks, ctx.language),
  });
  return { outcome: "found", contextPatch: { resultText } };
}

async function listFacilities(ctx: ActionContext): Promise<RenderResult> {
  const facilities = await ctx.store.listFacilities();
  return {
    rows: facilities.map((facility) => ({
      id: `facility.${facility.code}`,
      title: clip(pick(facility.name, ctx.language), 24),
      description: clip(pick(facility.description, ctx.language), 72),
      sectionTitle: translate(ctx.language, "benefit.section"),
    })),
  };
}

async function selectFacility(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (!id.startsWith("facility.")) return { outcome: "invalid" };
  return { outcome: "next", contextPatch: { facilityCode: id.slice("facility.".length) } };
}

async function verifyFacility(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.citizenId || !ctx.context.facilityCode) return { outcome: "error" };
  const result = await ctx.store.verifyBenefit(ctx.citizenId, ctx.context.facilityCode);
  if (result.kind === "unavailable") {
    return {
      outcome: "unavailable",
      contextPatch: {
        resultText: translate(ctx.language, "benefit.unavailable", { facility: pick(result.facilityName, ctx.language) }),
      },
    };
  }
  if (result.kind === "no_record") {
    return {
      outcome: "no_record",
      contextPatch: {
        resultText: translate(ctx.language, "benefit.no_record", { facility: pick(result.facilityName, ctx.language) }),
      },
    };
  }
  return {
    outcome: "received",
    contextPatch: {
      resultText: translate(ctx.language, "benefit.received", {
        facility: pick(result.facilityName, ctx.language),
        reference: result.reference,
        delivery: result.deliveryStatus,
        date: formatDay(result.deliveredOn, ctx.language),
        notes: pick(result.notes, ctx.language),
      }),
    },
  };
}

function placeRows(places: Place[], language: Language, sectionKey: string): RenderResult {
  return {
    rows: places.map((place) => ({
      id: `loc.${place.id}`,
      title: pick(place.title, language),
      description: place.description ? clip(pick(place.description, language), 72) : undefined,
      sectionTitle: translate(language, sectionKey),
    })),
  };
}

async function listDistricts(ctx: ActionContext): Promise<RenderResult> {
  return placeRows(await ctx.store.listDistricts(), ctx.language, "grievance.section");
}

async function listBlocks(ctx: ActionContext): Promise<RenderResult> {
  return placeRows(await ctx.store.listBlocks(ctx.context.districtId ?? ""), ctx.language, "grievance.section");
}

async function listGps(ctx: ActionContext): Promise<RenderResult> {
  return placeRows(await ctx.store.listGps(ctx.context.blockId ?? ""), ctx.language, "grievance.section");
}

async function listVillages(ctx: ActionContext): Promise<RenderResult> {
  return placeRows(await ctx.store.listVillages(ctx.context.gpId ?? ""), ctx.language, "grievance.section");
}

function locationId(ctx: ActionContext): string {
  const id = actionId(ctx);
  return id.startsWith("loc.") ? id.slice(4) : "";
}

async function setDistrict(ctx: ActionContext): Promise<ActionResult> {
  const districtId = locationId(ctx);
  if (!districtId) return { outcome: "invalid" };
  return {
    outcome: "next",
    contextPatch: {
      districtId,
      districtName: undefined,
      blockId: undefined,
      blockName: undefined,
      gpId: undefined,
      gpName: undefined,
      villageId: undefined,
      villageName: undefined,
      idempotencyKey: undefined,
    },
  };
}

async function setBlock(ctx: ActionContext): Promise<ActionResult> {
  const blockId = locationId(ctx);
  if (!blockId) return { outcome: "invalid" };
  return {
    outcome: "next",
    contextPatch: {
      blockId,
      blockName: undefined,
      gpId: undefined,
      gpName: undefined,
      villageId: undefined,
      villageName: undefined,
      idempotencyKey: undefined,
    },
  };
}

async function setGp(ctx: ActionContext): Promise<ActionResult> {
  const gpId = locationId(ctx);
  if (!gpId) return { outcome: "invalid" };
  const villages = await ctx.store.listVillages(gpId);
  if (villages.length === 0) {
    return {
      outcome: ctx.context.editing ? "review" : "describe",
      contextPatch: { gpId, gpName: undefined, villageId: undefined, villageName: undefined, idempotencyKey: undefined },
    };
  }
  return {
    outcome: "next",
    contextPatch: { gpId, gpName: undefined, villageId: undefined, villageName: undefined, idempotencyKey: undefined },
  };
}

async function acceptTypedLocation(ctx: ActionContext): Promise<ActionResult> {
  const text = ctx.input?.kind === "text" ? cleanPlaceName(ctx.input.text) : "";
  if (text.length < 2 || text.length > 80) {
    return { outcome: "invalid", text: translate(ctx.language, "grievance.location_invalid") };
  }
  const node = ctx.nodeId ?? "";
  if (node === "district") {
    const match = resolvePlace(text, districts);
    if (match.status !== "ok") return { outcome: "invalid", text: translate(ctx.language, "grievance.location_ambiguous") };
    return {
      outcome: "next",
      contextPatch: {
        districtId: match.id,
        districtName: text,
        blockId: undefined,
        blockName: undefined,
        gpId: undefined,
        gpName: undefined,
        villageId: undefined,
        villageName: undefined,
        idempotencyKey: undefined,
      },
    };
  }
  if (node === "block") {
    const pool = ctx.context.districtId ? blocks.filter((item) => item.districtId === ctx.context.districtId) : [];
    const match = resolvePlace(text, pool);
    if (match.status !== "ok") return { outcome: "invalid", text: translate(ctx.language, "grievance.location_ambiguous") };
    return {
      outcome: "next",
      contextPatch: {
        blockId: match.id,
        blockName: text,
        gpId: undefined,
        gpName: undefined,
        villageId: undefined,
        villageName: undefined,
        idempotencyKey: undefined,
      },
    };
  }
  if (node === "gp") {
    const pool = ctx.context.blockId ? gramPanchayats.filter((item) => item.blockId === ctx.context.blockId) : [];
    const match = resolvePlace(text, pool);
    if (match.status !== "ok") return { outcome: "invalid", text: translate(ctx.language, "grievance.location_ambiguous") };
    const catalogVillages = match.id ? await ctx.store.listVillages(match.id) : [];
    return {
      outcome: catalogVillages.length === 0 && !match.id ? "next" : catalogVillages.length === 0 ? (ctx.context.editing ? "review" : "describe") : "next",
      contextPatch: {
        gpId: match.id,
        gpName: text,
        villageId: undefined,
        villageName: undefined,
        idempotencyKey: undefined,
      },
    };
  }
  if (node === "village") {
    const pool = ctx.context.gpId ? villages.filter((item) => item.gramPanchayatId === ctx.context.gpId) : [];
    const match = resolvePlace(text, pool);
    if (match.status !== "ok") return { outcome: "invalid", text: translate(ctx.language, "grievance.location_ambiguous") };
    return {
      outcome: ctx.context.editing ? "review" : "next",
      contextPatch: { villageId: match.id, villageName: text, idempotencyKey: undefined },
    };
  }
  return { outcome: "invalid" };
}

async function setVillage(ctx: ActionContext): Promise<ActionResult> {
  const villageId = locationId(ctx);
  if (!villageId) return { outcome: "invalid" };
  return {
    outcome: ctx.context.editing ? "review" : "next",
    contextPatch: { villageId, villageName: undefined, idempotencyKey: undefined },
  };
}

async function setCategory(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx).startsWith("cat.") ? actionId(ctx).slice(4) : "";
  if (!(grievanceCategories as readonly string[]).includes(id)) return { outcome: "invalid" };
  return { outcome: ctx.context.editing ? "review" : "next", contextPatch: { category: id, idempotencyKey: undefined } };
}

async function chooseCollectMode(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "template") {
    return { outcome: "template", contextPatch: { collectMode: "template" } };
  }
  if (choice === "guided") {
    if (ctx.context.category) {
      return { outcome: "district", contextPatch: { collectMode: "guided" } };
    }
    return { outcome: "guided", contextPatch: { collectMode: "guided" } };
  }
  if (choice === "exit") return { outcome: "exit" };
  return { outcome: "invalid" };
}

function templatePatch(parsed: ReturnType<typeof parseComplaintTemplate>): Partial<FlowContext> {
  return {
    category: parsed.category,
    districtId: parsed.districtId,
    blockId: parsed.blockId,
    gpId: parsed.gpId,
    villageId: parsed.villageId,
    districtName: parsed.districtName,
    blockName: parsed.blockName,
    gpName: parsed.gpName,
    villageName: parsed.villageName,
    description: parsed.description,
    idempotencyKey: undefined,
  };
}

function hasLocation(context: FlowContext): boolean {
  return Boolean(
    (context.districtId || context.districtName) &&
      (context.blockId || context.blockName) &&
      (context.gpId || context.gpName) &&
      (context.villageId || context.villageName),
  );
}

function templateOutcome(parsed: ReturnType<typeof parseComplaintTemplate>): ActionResult {
  const problem = firstTemplateProblem(parsed);
  if (!problem) {
    return { outcome: "ok", contextPatch: { ...templatePatch(parsed), templateMissingField: undefined } };
  }
  return {
    outcome: "fix",
    contextPatch: {
      ...templatePatch(parsed),
      templateMissingField: problem,
    },
  };
}

async function parseTemplate(ctx: ActionContext): Promise<ActionResult> {
  const text = String(ctx.context.complaintTemplate ?? "");
  if (/^\s*guided\s*$/i.test(text) || text.includes("ପଦକ୍ଷେପ")) {
    return { outcome: "guided", contextPatch: { collectMode: "guided" } };
  }
  return templateOutcome(parseComplaintTemplate(text));
}

async function templateFixRoute(ctx: ActionContext): Promise<ActionResult> {
  return { outcome: ctx.context.templateMissingField === "category" ? "choice" : "text" };
}

function templateFixChoices(ctx: ActionContext): { id: string; title: string; value: string }[] {
  const field = String(ctx.context.templateMissingField ?? "");
  const language = ctx.language;
  if (field === "category") {
    const keys: Record<string, string> = {
      drinking_water: "grievance.cat_water",
      rural_infrastructure: "grievance.cat_infra",
      scheme_complaint: "grievance.cat_scheme",
      sanitation: "grievance.cat_sanitation",
      other: "grievance.cat_other",
    };
    return (grievanceCategories as readonly string[]).map((id) => ({
      id: `fix.cat.${id}`,
      title: translate(language, keys[id] ?? "grievance.cat_other").slice(0, 24),
      value: translate("en", keys[id] ?? "grievance.cat_other"),
    }));
  }
  if (field === "district") {
    return districts.map((item) => ({
      id: `fix.${item.id}`,
      title: (language === "or" ? item.listTitleOr : item.listTitleEn).slice(0, 24),
      value: item.nameEn,
    }));
  }
  if (field === "block") {
    const pool = ctx.context.districtId ? blocks.filter((item) => item.districtId === ctx.context.districtId) : blocks;
    return pool.map((item) => ({
      id: `fix.${item.id}`,
      title: (language === "or" ? item.listTitleOr : item.listTitleEn).slice(0, 24),
      value: item.nameEn,
    }));
  }
  if (field === "gp") {
    const pool = ctx.context.blockId ? gramPanchayats.filter((item) => item.blockId === ctx.context.blockId) : gramPanchayats;
    return pool.map((item) => ({
      id: `fix.${item.id}`,
      title: (language === "or" ? item.listTitleOr : item.listTitleEn).slice(0, 24),
      value: item.nameEn,
    }));
  }
  if (field === "village") {
    const pool = ctx.context.gpId ? villages.filter((item) => item.gramPanchayatId === ctx.context.gpId) : villages;
    return pool.map((item) => ({
      id: `fix.${item.id}`,
      title: (language === "or" ? item.listTitleOr : item.listTitleEn).slice(0, 24),
      value: item.nameEn,
    }));
  }
  return [];
}

async function setTemplateFixChoice(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  const match = templateFixChoices(ctx).find((item) => item.id === id);
  if (!match) return { outcome: "invalid" };
  return { outcome: "next", contextPatch: { templateFix: match.value } };
}

async function applyTemplateFix(ctx: ActionContext): Promise<ActionResult> {
  const field = (ctx.context.templateMissingField ?? "description") as TemplateField;
  const fix = String(ctx.context.templateFix ?? "").trim();
  const labels: Record<TemplateField, string> = {
    category: "Category",
    district: "District",
    block: "Block",
    gp: "Gram Panchayat",
    village: "Village",
    description: "Description",
  };
  const prior = String(ctx.context.complaintTemplate ?? "");
  const label = labels[field];
  const line = `${label}: ${fix}`;
  const merged = new RegExp(`${label}\\s*:`, "i").test(prior)
    ? prior.replace(new RegExp(`${label}\\s*:.*`, "i"), line)
    : `${prior.trim()}\n${line}`;
  const result = templateOutcome(parseComplaintTemplate(merged));
  return {
    ...result,
    contextPatch: { ...result.contextPatch, complaintTemplate: merged, templateFix: undefined },
  };
}

async function templateFixPrompt(ctx: ActionContext): Promise<RenderResult> {
  const field = String(ctx.context.templateMissingField ?? "description");
  const keyMap: Record<string, string> = {
    category: "grievance.template_fix_category",
    district: "grievance.template_fix_district",
    block: "grievance.template_fix_block",
    gp: "grievance.template_fix_gp",
    village: "grievance.template_fix_village",
    description: "grievance.template_fix_description",
  };
  const parsed = parseComplaintTemplate(String(ctx.context.complaintTemplate ?? ""));
  const labeled = {
    category: "",
    district: "",
    block: "",
    gp: "",
    village: "",
    description: "",
  };
  const source = String(ctx.context.complaintTemplate ?? "");
  const districtLine = source.split(/\r?\n/).find((line) => /^district\s*:/i.test(line.trim()) || /^ଜିଲ୍ଲା\s*:/.test(line.trim()));
  const blockLine = source.split(/\r?\n/).find((line) => /^block\s*:/i.test(line.trim()) || /^ବ୍ଲକ\s*:/.test(line.trim()));
  const gpLine = source.split(/\r?\n/).find((line) => /^(gram panchayat|panchayat|gp)\s*:/i.test(line.trim()));
  const villageLine = source.split(/\r?\n/).find((line) => /^village\s*:/i.test(line.trim()) || /^ଗାଁ\s*:/.test(line.trim()));
  const categoryLine = source.split(/\r?\n/).find((line) => /^category\s*:/i.test(line.trim()));
  labeled.category = categoryLine?.replace(/^[^:：]+[:：]\s*/, "").trim() ?? "";
  labeled.district = districtLine?.replace(/^[^:：]+[:：]\s*/, "").trim() ?? "";
  labeled.block = blockLine?.replace(/^[^:：]+[:：]\s*/, "").trim() ?? "";
  labeled.gp = gpLine?.replace(/^[^:：]+[:：]\s*/, "").trim() ?? "";
  labeled.village = villageLine?.replace(/^[^:：]+[:：]\s*/, "").trim() ?? "";
  const choices = field === "category" ? templateFixChoices(ctx) : [];
  const accepted = choices.map((item) => item.value).join(", ");
  const text =
    field === "category" && accepted
      ? `${translate(ctx.language, "grievance.template_fix_category")}\n\n${translate(ctx.language, "grievance.template_fix_accepted", { accepted })}`
      : translate(ctx.language, keyMap[field] ?? "grievance.template_fix_prompt");
  void parsed;
  void labeled;
  return {
    text,
    rows: choices.map((item) => ({
      id: item.id,
      title: item.title,
      sectionTitle: translate(ctx.language, "grievance.section"),
    })),
    listButton: choices.length > 0 ? translate(ctx.language, "grievance.template_fix_choose") : undefined,
  };
}

async function beginEdit(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (id === "edit.review") return { outcome: id, contextPatch: { editing: false } };
  if (!id.startsWith("edit.")) return { outcome: "invalid" };
  return { outcome: id, contextPatch: { editing: true, idempotencyKey: undefined } };
}

async function addressGate(ctx: ActionContext): Promise<ActionResult> {
  if (ctx.workflowKey !== "grievance" || !ctx.citizenId) return { outcome: "manual" };
  const citizen = await ctx.store.getCitizenByWa(ctx.waId);
  if (!citizen || citizen.id !== ctx.citizenId) return { outcome: "manual" };
  if (!citizen.districtId) return { outcome: "manual" };
  return { outcome: "offer" };
}

async function addressPrompt(ctx: ActionContext): Promise<RenderResult> {
  const citizen = ctx.citizenId ? await ctx.store.getCitizenByWa(ctx.waId) : null;
  if (!citizen || ctx.workflowKey !== "grievance") {
    return { text: translate(ctx.language, "grievance.district_prompt") };
  }
  return {
    text: translate(ctx.language, "grievance.address_prompt", {
      district: pick(citizen.district, ctx.language) || "—",
      block: pick(citizen.block, ctx.language) || "—",
      gram_panchayat: pick(citizen.gp, ctx.language) || "—",
      village: pick(citizen.village, ctx.language) || "—",
    }),
  };
}

async function chooseAddress(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "another_location") {
    return {
      outcome: "another",
      contextPatch: {
        districtId: undefined,
        blockId: undefined,
        gpId: undefined,
        villageId: undefined,
        idempotencyKey: undefined,
      },
    };
  }
  if (choice !== "use_address") return { outcome: "invalid" };
  if (ctx.workflowKey !== "grievance" || !ctx.citizenId) return { outcome: "another" };
  const citizen = await ctx.store.getCitizenByWa(ctx.waId);
  if (!citizen || citizen.id !== ctx.citizenId || !citizen.districtId) return { outcome: "another" };

  const districtId = citizen.districtId;
  const blocks = await ctx.store.listBlocks(districtId);
  const blockOk = Boolean(citizen.blockId && blocks.some((item) => item.id === citizen.blockId));
  if (!blockOk) {
    return { outcome: "need_block", contextPatch: { districtId, blockId: undefined, gpId: undefined, villageId: undefined } };
  }
  const blockId = citizen.blockId!;
  const gps = await ctx.store.listGps(blockId);
  const gpOk = Boolean(citizen.gpId && gps.some((item) => item.id === citizen.gpId));
  if (!gpOk) {
    return { outcome: "need_gp", contextPatch: { districtId, blockId, gpId: undefined, villageId: undefined } };
  }
  const gpId = citizen.gpId!;
  const villages = await ctx.store.listVillages(gpId);
  if (villages.length === 0) {
    return { outcome: "complete", contextPatch: { districtId, blockId, gpId, villageId: undefined } };
  }
  const villageOk = Boolean(citizen.villageId && villages.some((item) => item.id === citizen.villageId));
  if (!villageOk) {
    return { outcome: "need_village", contextPatch: { districtId, blockId, gpId, villageId: undefined } };
  }
  return {
    outcome: "complete",
    contextPatch: { districtId, blockId, gpId, villageId: citizen.villageId!, idempotencyKey: undefined },
  };
}

async function exitChoice(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "continue_complaint") {
    const resume = ctx.context.resumeNodeId && ctx.context.resumeNodeId !== "exit_confirm" ? ctx.context.resumeNodeId : "review";
    return { outcome: "continue", jumpTo: resume, contextPatch: { resumeNodeId: undefined } };
  }
  if (choice === "yes_exit") return { outcome: "discard" };
  return { outcome: "invalid" };
}

const MAX_ATTACHMENTS = (() => {
  const parsed = Number(process.env.MEDIA_MAX_ATTACHMENTS);
  if (!Number.isFinite(parsed) || parsed < 1) return 5;
  return Math.min(10, Math.floor(parsed));
})();

function evidenceIdsOf(ctx: ActionContext): string[] {
  return [...(ctx.context.evidenceIds ?? [])];
}

function evidenceLabelFor(language: Language, count: number): string {
  if (count <= 0) return translate(language, "grievance.evidence_none");
  return translate(language, "grievance.evidence_count", { count: String(count) });
}

async function deleteEvidenceList(store: ActionContext["store"], ids: string[]): Promise<void> {
  for (const id of ids) await store.deleteEvidence(id);
}

async function attachPrompt(ctx: ActionContext): Promise<RenderResult> {
  const count = evidenceIdsOf(ctx).length;
  const anonymous = ctx.workflowKey === "anonymous_grievance";
  if (count === 0) {
    return {
      text: translate(ctx.language, anonymous ? "grievance.attach_prompt_anonymous" : "grievance.attach_prompt"),
      buttons: [
        { id: "skip", title: translate(ctx.language, "buttons.skip") },
        { id: "cancel", title: translate(ctx.language, "buttons.cancel") },
      ],
    };
  }
  return {
    text: translate(ctx.language, "grievance.attach_ack", { count: String(count) }),
    buttons: [
      { id: "continue", title: translate(ctx.language, "buttons.continue") },
      { id: "remove_photo", title: translate(ctx.language, "buttons.remove_photo") },
      { id: "cancel", title: translate(ctx.language, "buttons.cancel") },
    ],
  };
}

async function attachEvidence(ctx: ActionContext): Promise<ActionResult> {
  const anonymous = ctx.workflowKey === "anonymous_grievance";
  if (!anonymous && !ctx.citizenId) return { outcome: "invalid" };
  const current = evidenceIdsOf(ctx);

  if (ctx.input?.kind === "unsupported") {
    return { outcome: "invalid", text: translate(ctx.language, "grievance.attach_rejected") };
  }
  if (ctx.input?.kind === "image" && ctx.input.rejected) {
    return { outcome: "invalid", text: translate(ctx.language, "grievance.attach_rejected") };
  }
  if (ctx.input?.kind === "text") {
    return { outcome: "invalid", text: translate(ctx.language, "grievance.attach_need_photo") };
  }
  if (ctx.input?.kind === "image" && ctx.input.evidenceId) {
    if (current.includes(ctx.input.evidenceId)) {
      return {
        outcome: "stay",
        contextPatch: { evidenceIds: current, evidenceLabel: evidenceLabelFor(ctx.language, current.length) },
      };
    }
    if (current.length >= MAX_ATTACHMENTS) {
      await ctx.store.deleteEvidence(ctx.input.evidenceId);
      return {
        outcome: "invalid",
        text: translate(ctx.language, "grievance.attach_limit", { max: String(MAX_ATTACHMENTS) }),
      };
    }
    const next = [...current, ctx.input.evidenceId];
    return {
      outcome: "stay",
      contextPatch: { evidenceIds: next, evidenceLabel: evidenceLabelFor(ctx.language, next.length) },
    };
  }

  const choice = actionId(ctx);
  if (choice === "skip") {
    if (current.length > 0) return { outcome: "invalid", text: translate(ctx.language, "common.invalid") };
    return {
      outcome: "next",
      contextPatch: { evidenceIds: [], evidenceLabel: evidenceLabelFor(ctx.language, 0) },
    };
  }
  if (choice === "continue") {
    if (current.length === 0) return { outcome: "invalid", text: translate(ctx.language, "common.invalid") };
    return {
      outcome: "next",
      contextPatch: { evidenceIds: current, evidenceLabel: evidenceLabelFor(ctx.language, current.length) },
    };
  }
  if (choice === "remove_photo") {
    if (current.length === 0) return { outcome: "invalid", text: translate(ctx.language, "common.invalid") };
    const removed = current[current.length - 1]!;
    await ctx.store.deleteEvidence(removed);
    const next = current.slice(0, -1);
    return {
      outcome: "stay",
      contextPatch: { evidenceIds: next, evidenceLabel: evidenceLabelFor(ctx.language, next.length) },
    };
  }
  if (choice === "cancel") {
    await deleteEvidenceList(ctx.store, current);
    return { outcome: "cancel", contextPatch: { evidenceIds: [], evidenceLabel: undefined } };
  }
  return { outcome: "invalid", text: translate(ctx.language, "grievance.attach_need_photo") };
}

async function summariseGrievance(ctx: ActionContext): Promise<RenderResult> {
  const anonymous = ctx.workflowKey === "anonymous_grievance";
  const count = evidenceIdsOf(ctx).length;
  const [district, block, gp, village] = await Promise.all([
    namedPlace(ctx, "district"),
    namedPlace(ctx, "block"),
    namedPlace(ctx, "gp"),
    namedPlace(ctx, "village"),
  ]);
  return {
    text: translate(ctx.language, "grievance.summary", {
      type: translate(ctx.language, anonymous ? "grievance.type_anonymous" : "grievance.type_registered"),
      category: categoryLabel(ctx.context.category ?? "", ctx.language),
      district,
      block,
      gram_panchayat: gp,
      village,
      description: clip(ctx.context.description ?? "", 400),
      evidence: evidenceLabelFor(ctx.language, count),
    }),
  };
}

async function namedPlace(ctx: ActionContext, kind: "district" | "block" | "gp" | "village"): Promise<string> {
  if (kind === "district") {
    if (ctx.context.districtName) return ctx.context.districtName;
    const rows = await ctx.store.listDistricts();
    return rows.find((item) => item.id === ctx.context.districtId)?.title[ctx.language] ?? "—";
  }
  if (kind === "block") {
    if (ctx.context.blockName) return ctx.context.blockName;
    const rows = await ctx.store.listBlocks(ctx.context.districtId ?? "");
    return rows.find((item) => item.id === ctx.context.blockId)?.title[ctx.language] ?? "—";
  }
  if (kind === "gp") {
    if (ctx.context.gpName) return ctx.context.gpName;
    const rows = await ctx.store.listGps(ctx.context.blockId ?? "");
    return rows.find((item) => item.id === ctx.context.gpId)?.title[ctx.language] ?? "—";
  }
  if (ctx.context.villageName) return ctx.context.villageName;
  const rows = await ctx.store.listVillages(ctx.context.gpId ?? "");
  return rows.find((item) => item.id === ctx.context.villageId)?.title[ctx.language] ?? "—";
}

async function routeMenu(ctx: ActionContext): Promise<ActionResult> {
  return { outcome: ctx.citizenId ? "registered" : "guest" };
}

async function persistGrievance(ctx: ActionContext): Promise<ActionResult> {
  const anonymous = ctx.workflowKey === "anonymous_grievance";
  if (
    (!anonymous && !ctx.citizenId) ||
    !ctx.context.category ||
    !hasLocation(ctx.context) ||
    !ctx.context.description ||
    !ctx.context.idempotencyKey
  ) {
    return { outcome: "error" };
  }
  const [district, block, gp, village] = await Promise.all([
    namedPlace(ctx, "district"),
    namedPlace(ctx, "block"),
    namedPlace(ctx, "gp"),
    namedPlace(ctx, "village"),
  ]);
  const created = await ctx.store.createGrievance({
    mode: anonymous ? "anonymous" : "registered",
    citizenId: anonymous ? null : ctx.citizenId,
    waId: ctx.waId,
    category: ctx.context.category,
    districtId: ctx.context.districtId ?? null,
    blockId: ctx.context.blockId ?? null,
    gramPanchayatId: ctx.context.gpId ?? null,
    villageId: ctx.context.villageId ?? null,
    locationDistrict: district === "—" ? ctx.context.districtName : district,
    locationBlock: block === "—" ? ctx.context.blockName : block,
    locationGramPanchayat: gp === "—" ? ctx.context.gpName : gp,
    locationVillage: village === "—" ? ctx.context.villageName : village,
    description: ctx.context.description,
    evidenceIds: evidenceIdsOf(ctx),
    idempotencyKey: ctx.context.idempotencyKey,
    language: ctx.language,
  });
  if (!created.ok) return { outcome: "error" };
  return {
    outcome: "ok",
    contextPatch: {
      reference: created.reference,
      authorityName: created.authorityName,
      evidenceIds: [],
      evidenceLabel: undefined,
      resultText: undefined,
    },
  };
}

async function cancelGrievance(ctx: ActionContext): Promise<ActionResult> {
  await deleteEvidenceList(ctx.store, evidenceIdsOf(ctx));
  return { outcome: "ok", contextPatch: { evidenceIds: [], evidenceLabel: undefined, idempotencyKey: undefined } };
}

function grievanceResultText(
  language: Language,
  grievance: {
    reference: string;
    category: string;
    submittedAt: string;
    status: string;
    authorityName: { en: string; or: string };
    updatedAt: string;
    publicRemarks: string;
  },
): string {
  const remarks = grievance.publicRemarks.trim() || "—";
  return translate(language, "track.result", {
    reference: grievance.reference,
    category: categoryLabel(grievance.category, language),
    submitted: formatWhen(grievance.submittedAt, language),
    status: translate(language, `status.${grievance.status}`),
    authority: pick(grievance.authorityName, language),
    updated: formatWhen(grievance.updatedAt, language),
    remarks,
  });
}

async function trackEntry(ctx: ActionContext): Promise<ActionResult> {
  return { outcome: ctx.citizenId ? "registered" : "guest" };
}

async function loadActiveGrievances(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.citizenId) return { outcome: "guest" };
  const rows = await ctx.store.listActiveGrievances(ctx.citizenId);
  if (rows === "unavailable") return { outcome: "error" };
  if (rows.length === 0) return { outcome: "empty", contextPatch: { trackOffset: 0 } };
  return { outcome: "list", contextPatch: { trackOffset: 0, trackMode: "active" } };
}

async function loadHistoryGrievances(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.citizenId) return { outcome: "guest" };
  const rows = await ctx.store.listGrievanceHistory(ctx.citizenId);
  if (rows === "unavailable") return { outcome: "error" };
  if (rows.length === 0) return { outcome: "empty_history" };
  return { outcome: "list", contextPatch: { trackOffset: 0, trackMode: "history" } };
}

async function renderTrackList(ctx: ActionContext): Promise<RenderResult> {
  if (!ctx.citizenId) return { text: translate(ctx.language, "track.unavailable") };
  const mode = ctx.context.trackMode === "history" ? "history" : "active";
  const rows =
    mode === "history"
      ? await ctx.store.listGrievanceHistory(ctx.citizenId)
      : await ctx.store.listActiveGrievances(ctx.citizenId);
  if (rows === "unavailable") return { text: translate(ctx.language, "track.unavailable") };
  const offset = Math.max(0, Number(ctx.context.trackOffset ?? 0));
  const pageSize = 7;
  const page = rows.slice(offset, offset + pageSize);
  const listRows = page.map((item) => ({
    id: `grv.${item.reference}`,
    title: clip(item.reference, 24),
    description: clip(`${categoryLabel(item.category, ctx.language)} · ${translate(ctx.language, `status.${item.status}`)}`, 72),
    sectionTitle: translate(ctx.language, mode === "history" ? "track.section_history" : "track.section_active"),
  }));
  if (offset + pageSize < rows.length) {
    listRows.push({
      id: "page.more",
      title: clip(translate(ctx.language, "track.more"), 24),
      description: clip(translate(ctx.language, "track.more_desc"), 72),
      sectionTitle: translate(ctx.language, "track.section_active"),
    });
  }
  if (mode === "active") {
    listRows.push({
      id: "track.history",
      title: clip(translate(ctx.language, "track.history"), 24),
      description: clip(translate(ctx.language, "track.history_desc"), 72),
      sectionTitle: translate(ctx.language, "menu.section_more"),
    });
  }
  listRows.push({
    id: "track.by_ref",
    title: clip(translate(ctx.language, "track.by_ref"), 24),
    description: clip(translate(ctx.language, "track.by_ref_desc"), 72),
    sectionTitle: translate(ctx.language, "menu.section_more"),
  });
  const countKey = mode === "history" ? "track.history_prompt" : "track.active_prompt";
  return {
    text: translate(ctx.language, countKey, { count: String(rows.length) }),
    rows: listRows,
  };
}

async function chooseTrackedGrievance(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (id === "page.more") {
    const offset = Math.max(0, Number(ctx.context.trackOffset ?? 0)) + 7;
    return { outcome: "list", contextPatch: { trackOffset: offset } };
  }
  if (id === "track.history") return { outcome: "history" };
  if (id === "track.by_ref") return { outcome: "enter" };
  if (!id.startsWith("grv.")) return { outcome: "invalid" };
  const reference = id.slice(4).toUpperCase();
  const grievance = await ctx.store.trackGrievance({
    citizenId: ctx.citizenId,
    waId: ctx.waId,
    reference,
  });
  if (!grievance) return { outcome: "missing", contextPatch: { resultText: undefined } };
  return {
    outcome: "found",
    contextPatch: {
      trackRef: reference,
      reference,
      resultText: grievanceResultText(ctx.language, grievance),
    },
  };
}

async function trackGrievance(ctx: ActionContext): Promise<ActionResult> {
  if (!ctx.context.trackRef) return { outcome: "missing" };
  const grievance = await ctx.store.trackGrievance({
    citizenId: ctx.citizenId,
    waId: ctx.waId,
    reference: ctx.context.trackRef,
  });
  if (!grievance) return { outcome: "missing", contextPatch: { resultText: undefined } };
  return {
    outcome: "found",
    contextPatch: {
      reference: grievance.reference,
      resultText: grievanceResultText(ctx.language, grievance),
    },
  };
}

async function duplicateCheck(ctx: ActionContext): Promise<ActionResult> {
  if (ctx.workflowKey !== "grievance" || !ctx.citizenId) return { outcome: "none" };
  if (!ctx.context.category || !hasLocation(ctx.context)) {
    return { outcome: "none" };
  }
  const [district, block, gp, village] = await Promise.all([
    namedPlace(ctx, "district"),
    namedPlace(ctx, "block"),
    namedPlace(ctx, "gp"),
    namedPlace(ctx, "village"),
  ]);
  const similar = await ctx.store.findSimilarOpenGrievances(ctx.citizenId, {
    category: ctx.context.category,
    districtId: ctx.context.districtId ?? null,
    blockId: ctx.context.blockId ?? null,
    gramPanchayatId: ctx.context.gpId ?? null,
    villageId: ctx.context.villageId ?? null,
    locationDistrict: district,
    locationBlock: block,
    locationGramPanchayat: gp,
    locationVillage: village,
  });
  if (similar.length === 0) return { outcome: "none" };
  const first = similar[0]!;
  return {
    outcome: "found",
    contextPatch: {
      similarRef: first.reference,
      resultText: translate(ctx.language, "grievance.duplicate_prompt", {
        reference: first.reference,
        category: categoryLabel(first.category, ctx.language),
        status: translate(ctx.language, `status.${first.status}`),
      }),
    },
  };
}

async function duplicateChoice(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "continue_new") return { outcome: "continue" };
  if (choice === "cancel") return { outcome: "cancel" };
  if (choice === "view_existing") {
    const reference = String(ctx.context.similarRef ?? "").toUpperCase();
    if (!reference) return { outcome: "invalid" };
    return { outcome: "view", contextPatch: { trackRef: reference } };
  }
  return { outcome: "invalid" };
}

async function renderFaqCategories(ctx: ActionContext): Promise<RenderResult> {
  const categories = await ctx.store.listFaqCategories();
  return {
    text: translate(ctx.language, "faq.prompt"),
    rows: [
      ...categories.map((item) => ({
        id: `faqcat.${item.id}`,
        title: clip(pick(item.title, ctx.language), 24),
        description: clip(translate(ctx.language, "faq.category_desc"), 72),
        sectionTitle: translate(ctx.language, "faq.section"),
      })),
      {
        id: "faq.ask",
        title: clip(translate(ctx.language, "faq.ask_title"), 24),
        description: clip(translate(ctx.language, "faq.ask_desc"), 72),
        sectionTitle: translate(ctx.language, "faq.section"),
      },
    ],
  };
}

async function chooseFaqCategory(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (id === "faq.ask") return { outcome: "ask" };
  if (!id.startsWith("faqcat.")) return { outcome: "invalid" };
  return { outcome: "questions", contextPatch: { faqCategoryId: id.slice(7) } };
}

async function renderFaqQuestions(ctx: ActionContext): Promise<RenderResult> {
  const categoryId = String(ctx.context.faqCategoryId ?? "");
  const entries = await ctx.store.listFaqEntries(categoryId);
  return {
    text: translate(ctx.language, "faq.questions_prompt"),
    rows: entries.slice(0, 10).map((item) => ({
      id: `faq.${item.id}`,
      title: clip(pick(item.listTitle, ctx.language), 24),
      description: clip(pick(item.question, ctx.language), 72),
      sectionTitle: translate(ctx.language, "faq.section"),
    })),
  };
}

async function chooseFaqEntry(ctx: ActionContext): Promise<ActionResult> {
  const id = actionId(ctx);
  if (!id.startsWith("faq.")) return { outcome: "invalid" };
  const entry = await ctx.store.getFaqEntry(id.slice(4));
  if (!entry) return { outcome: "invalid" };
  if (entry.authRequired && !ctx.citizenId && entry.relatedWorkflow) {
    return { outcome: "auth", contextPatch: { faqId: entry.id, relatedWorkflow: entry.relatedWorkflow } };
  }
  const answer = entry.published && entry.answer ? pick(entry.answer, ctx.language) : translate(ctx.language, "faq.pending_answer");
  return {
    outcome: "answer",
    contextPatch: {
      faqId: entry.id,
      relatedWorkflow: entry.relatedWorkflow ?? undefined,
      resultText: `${pick(entry.question, ctx.language)}\n\n${answer}`,
    },
  };
}

async function matchFaqText(ctx: ActionContext): Promise<ActionResult> {
  const text = ctx.input?.kind === "text" ? ctx.input.text : String(ctx.context.faqQuery ?? "");
  const entry = await ctx.store.matchFaq(text, ctx.language);
  if (!entry) return { outcome: "miss", contextPatch: { resultText: translate(ctx.language, "faq.no_match") } };
  if (entry.relatedWorkflow === "track" && /my (grievance|complaint)|ମୋର? ଅଭିଯୋଗ/i.test(text) && ctx.citizenId) {
    return { outcome: "track" };
  }
  if (entry.authRequired && !ctx.citizenId) {
    return { outcome: "auth", contextPatch: { faqId: entry.id, relatedWorkflow: entry.relatedWorkflow ?? undefined } };
  }
  const answer = entry.published && entry.answer ? pick(entry.answer, ctx.language) : translate(ctx.language, "faq.pending_answer");
  return {
    outcome: "answer",
    contextPatch: {
      faqId: entry.id,
      relatedWorkflow: entry.relatedWorkflow ?? undefined,
      resultText: `${pick(entry.question, ctx.language)}\n\n${answer}`,
    },
  };
}

async function faqNextAction(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "faq_back") return { outcome: "back" };
  if (choice === "menu") return { outcome: "menu" };
  if (choice === "open_related") {
    const related = String(ctx.context.relatedWorkflow ?? "");
    if (!related) return { outcome: "back" };
    if (related === "track") return { outcome: "track" };
    if (related === "grievance") return { outcome: "grievance" };
    if (related === "application") return { outcome: "application" };
    if (related === "eligibility") return { outcome: "eligibility" };
    if (related === "help") return { outcome: "help" };
    if (related === "register") return { outcome: "register" };
    if (related === "benefit") return { outcome: "benefit" };
    if (related === "language") return { outcome: "language" };
    return { outcome: "back" };
  }
  return { outcome: "invalid" };
}

async function presentSupport(ctx: ActionContext): Promise<RenderResult> {
  const citizen = ctx.citizenId ? await ctx.store.getCitizenById(ctx.citizenId) : null;
  const buttons = [
    { id: "menu", title: translate(ctx.language, "buttons.menu") },
    { id: "language", title: translate(ctx.language, "buttons.language") },
  ];
  if (citizen) {
    const optLabel = citizen.notificationsOptIn === false ? "buttons.opt_in" : "buttons.opt_out";
    const optId = citizen.notificationsOptIn === false ? "opt_in" : "opt_out";
    buttons.push({ id: optId, title: translate(ctx.language, optLabel) });
  } else {
    buttons.push({ id: "escalate", title: translate(ctx.language, "buttons.escalate") });
  }
  return { buttons };
}

async function chooseSupport(ctx: ActionContext): Promise<ActionResult> {
  const choice = actionId(ctx);
  if (choice === "language") return { outcome: "language" };
  if (choice === "opt_out" && ctx.citizenId) {
    await ctx.store.setOptIn(ctx.citizenId, false);
    return { outcome: "opt_out" };
  }
  if (choice === "opt_in" && ctx.citizenId) {
    await ctx.store.setOptIn(ctx.citizenId, true);
    return { outcome: "opt_in" };
  }
  if (choice === "escalate" || choice === "menu") return { outcome: choice };
  return { outcome: "invalid" };
}

async function createSupport(ctx: ActionContext): Promise<ActionResult> {
  const created = await ctx.store.createSupport({
    waId: ctx.waId,
    citizenId: ctx.citizenId,
    language: ctx.language,
  });
  return { outcome: "ok", contextPatch: { reference: created.reference, resultText: undefined } };
}

export const submitRegistry: Record<string, SubmitAction> = {
  "session.setLanguage": setLanguage,
  "session.routeMenu": routeMenu,
  "consent.answer": answerConsent,
  "identity.lookup": lookupIdentity,
  "identity.commit": commitIdentity,
  "auth.toAuth": authToAuth,
  "auth.resolveCitizen": authResolveCitizen,
  "auth.beginChallenge": authBeginChallenge,
  "auth.verifyOtp": authVerifyOtp,
  "auth.cancelVerify": authCancelVerify,
  "auth.beginAddProfile": authBeginAddProfile,
  "auth.resumeTarget": authResumeTarget,
  "auth.jumpResume": authJumpResume,
  "auth.switchChoice": authSwitchChoice,
  "auth.beginSwitch": authBeginSwitch,
  "schemes.select": selectScheme,
  "schemes.answer": answerQuestion,
  "schemes.evaluate": evaluateScheme,
  "applications.select": selectApplication,
  "applications.lookup": lookupApplication,
  "benefits.select": selectFacility,
  "benefits.verify": verifyFacility,
  "grievance.setCategory": setCategory,
  "grievance.setDistrict": setDistrict,
  "grievance.setBlock": setBlock,
  "grievance.setGp": setGp,
  "grievance.setVillage": setVillage,
  "grievance.acceptTypedLocation": acceptTypedLocation,
  "grievance.beginEdit": beginEdit,
  "grievance.addressGate": addressGate,
  "grievance.chooseAddress": chooseAddress,
  "grievance.chooseCollectMode": chooseCollectMode,
  "grievance.parseTemplate": parseTemplate,
  "grievance.templateFixRoute": templateFixRoute,
  "grievance.setTemplateFixChoice": setTemplateFixChoice,
  "grievance.applyTemplateFix": applyTemplateFix,
  "grievance.exitChoice": exitChoice,
  "grievance.attach": attachEvidence,
  "grievance.persist": persistGrievance,
  "grievance.cancel": cancelGrievance,
  "grievance.duplicateCheck": duplicateCheck,
  "grievance.duplicateChoice": duplicateChoice,
  "grievance.track": trackGrievance,
  "track.entry": trackEntry,
  "track.loadActive": loadActiveGrievances,
  "track.loadHistory": loadHistoryGrievances,
  "track.choose": chooseTrackedGrievance,
  "faq.chooseCategory": chooseFaqCategory,
  "faq.chooseEntry": chooseFaqEntry,
  "faq.matchText": matchFaqText,
  "faq.next": faqNextAction,
  "support.choice": chooseSupport,
  "support.create": createSupport,
};

export const renderRegistry: Record<string, RenderAction> = {
  "schemes.list": listSchemes,
  "schemes.presentQuestion": presentQuestion,
  "applications.list": listApplications,
  "benefits.list": listFacilities,
  "locations.districts": listDistricts,
  "locations.blocks": listBlocks,
  "locations.gps": listGps,
  "locations.villages": listVillages,
  "grievance.summary": summariseGrievance,
  "grievance.attachPrompt": attachPrompt,
  "grievance.addressPrompt": addressPrompt,
  "grievance.templateFixPrompt": templateFixPrompt,
  "track.list": renderTrackList,
  "faq.categories": renderFaqCategories,
  "faq.questions": renderFaqQuestions,
  "support.present": presentSupport,
};
