import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemorySessionRepository } from "../session/session-repository";
import { MemoryStore } from "../store/memory-store";
import { validateOutbound, type OutboundDraft } from "../whatsapp/limits";
import { renderRegistry, submitRegistry } from "./actions";
import { ConversationService } from "./conversation";
import { validateWorkflows, workflowDefinitions } from "./definitions";
import { WorkflowEngine } from "./engine";
import type { UserInput } from "./types";

const WA_A = "919800000001";
const WA_B = "919800000002";

function press(messages: OutboundDraft[], idSuffix: string): UserInput {
  for (const message of messages) {
    const controls =
      message.kind === "buttons"
        ? (message.buttons ?? [])
        : message.kind === "list"
          ? (message.sections ?? []).flatMap((section) => section.rows)
          : [];
    const match = controls.find((item) => item.id.endsWith(`~${idSuffix}`));
    if (match) return { kind: "action", actionId: match.id };
  }
  throw new Error(`Missing control ${idSuffix}. Bodies: ${messages.map((item) => item.body).join(" | ")}`);
}

function bodies(messages: OutboundDraft[]): string {
  return messages.map((item) => item.body).join("\n");
}

function assertValid(messages: OutboundDraft[]): void {
  for (const message of messages) {
    const problem = validateOutbound(message);
    assert.equal(problem, null, `${problem}: ${message.body.slice(0, 80)}`);
  }
}

function service(store = new MemoryStore(), now = () => new Date("2026-12-12T10:00:00.000Z")) {
  const sessions = new MemorySessionRepository();
  const engine = new WorkflowEngine(workflowDefinitions, submitRegistry, renderRegistry);
  return { store, sessions, chat: new ConversationService(store, sessions, engine, 30, now) };
}

async function openMenu(chat: ConversationService, waId = WA_A) {
  let messages = await chat.handle({ waId, input: { kind: "text", text: "Hi" } });
  messages = await chat.handle({ waId, input: press(messages, "lang.en") });
  messages = await chat.handle({ waId, input: press(messages, "agree") });
  return messages;
}

async function verifyApplicant(
  chat: ConversationService,
  messages: OutboundDraft[],
  code: string,
  waId = WA_A,
) {
  assert.match(bodies(messages), /Unique ID|ଅନନ୍ୟ ID|DEMO-/i);
  messages = await chat.handle({ waId, input: { kind: "text", text: code } });
  assert.match(bodies(messages), /Pilot verification is active|ପାଇଲଟ ଯାଞ୍ଚ/i);
  messages = await chat.handle({ waId, input: { kind: "text", text: "1111" } });
  assert.match(bodies(messages), /Verification successful|ଯାଞ୍ଚ ସଫଳ/i);
  messages = await chat.handle({ waId, input: press(messages, "confirm") });
  return messages;
}

async function authenticatedMenu(chat: ConversationService, code = "DEMO-1001", waId = WA_A) {
  let messages = await openMenu(chat, waId);
  messages = await chat.handle({ waId, input: press(messages, "register") });
  messages = await verifyApplicant(chat, messages, code, waId);
  return messages;
}

describe("workflow catalogue", () => {
  it("accepts only registered actions", () => {
    const errors = validateWorkflows(workflowDefinitions, new Set(Object.keys(submitRegistry)), new Set(Object.keys(renderRegistry)));
    assert.deepEqual(errors, []);
  });

  it("rejects an action name that is not in the registry", () => {
    const bad = structuredClone(workflowDefinitions);
    bad.auth!.nodes.resolve!.autoAction = "eval";
    const errors = validateWorkflows(bad, new Set(Object.keys(submitRegistry)), new Set(Object.keys(renderRegistry)));
    assert.ok(errors.some((error) => error.includes("eval")));
  });
});

describe("English citizen journey", () => {
  it("registers, uses every service, and keeps grievance submission idempotent", async () => {
    const { store, chat } = service();
    let messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Hi" } });
    assertValid(messages);
    assert.match(bodies(messages), /Namaskar/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "lang.en") });
    assertValid(messages);
    assert.match(bodies(messages), /not an official government service/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "agree") });
    const accessButtons = messages.find((item) => item.kind === "buttons")?.buttons?.map((item) => item.title) ?? [];
    assert.deepEqual(accessButtons, ["Register", "Anonymous Complaint", "Track Grievance"]);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "register") });
    messages = await verifyApplicant(chat, messages, "DEMO-1001");
    assert.equal(store.audits.some((item) => item.action === "auth.verify_ok"), true);
    const menuList = messages.find((item) => item.kind === "list");
    const titles = (menuList?.sections ?? []).flatMap((section) => section.rows.map((row) => row.title));
    assert.deepEqual(titles, [
      "Scheme Eligibility",
      "Application Status",
      "Previous Benefits",
      "Register Grievance",
      "Track Grievance",
      "Anonymous Complaint",
      "More",
    ]);
    assert.doesNotMatch(bodies(messages), /active grievance/i);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "eligibility") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "scheme.sch-housing") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.no") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.below") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.rural") });
    assert.match(bodies(messages), /Potentially eligible/);
    assert.match(bodies(messages), /not an official eligibility determination/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "another") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "scheme.sch-housing") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.yes") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.below") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.rural") });
    assert.match(bodies(messages), /not satisfied/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "another") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "scheme.sch-water") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.unknown") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "opt.yes") });
    assert.match(bodies(messages), /not enough information/);
    assert.doesNotMatch(bodies(messages), /Potentially eligible/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "application") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "app.APP-1001-HSG") });
    assert.match(bodies(messages), /APP-1001-HSG/);
    assert.match(bodies(messages), /Approved/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "application") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "app.enter") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "APP-1003-HSG" } });
    assert.match(bodies(messages), /No application with that reference/);
    assert.doesNotMatch(bodies(messages), /Chhaya/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "benefit") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "facility.housing") });
    assert.match(bodies(messages), /BEN-HSG-1001/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "benefit") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "facility.employment") });
    assert.match(bodies(messages), /No matching benefit/);
    assert.match(bodies(messages), /not proof of eligibility/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "benefit") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "facility.legacy_pension") });
    assert.match(bodies(messages), /Verification is unavailable/);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Hi" } });
    assert.match(bodies(messages), /already registered/);
    assert.equal(await store.countGrievances(), 0);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "continue") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.drinking_water") });
    assert.match(bodies(messages), /Your registered address/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "use_address") });
    assert.match(bodies(messages), /describe your problem/i);
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "The demo handpump has been dry for three days." } });
    assert.match(bodies(messages), /Would you like to attach a photograph/);
    assert.doesNotMatch(bodies(messages), /Simple photo/);
    const evidence = await store.saveSampleEvidence("citizen-1");
    messages = await chat.handle({ waId: WA_A, input: { kind: "image", evidenceId: evidence.evidenceId } });
    assert.match(bodies(messages), /photograph has been attached/i);
    assert.match(bodies(messages), /Photographs attached: 1/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "continue") });
    assert.match(bodies(messages), /Nothing is saved until you confirm/);
    assert.match(bodies(messages), /Complaint type: Registered/);
    assert.match(bodies(messages), /1 photograph\(s\) attached/);
    const confirm = press(messages, "confirm");
    messages = await chat.handle({ waId: WA_A, input: confirm });
    assert.match(bodies(messages), /Complaint ID: GRV-/);
    assert.doesNotMatch(bodies(messages), /was not saved/);
    assert.equal(await store.countGrievances(), 1);
    const reference = bodies(messages).match(/GRV-\d{4}-[A-Z0-9]+/)?.[0];
    assert.ok(reference);

    messages = await chat.handle({ waId: WA_A, input: confirm });
    assert.match(bodies(messages), /no longer active/);
    assert.equal(await store.countGrievances(), 1);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "track") });
    assert.match(bodies(messages), /1 active grievance/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, `grv.${reference}`) });
    assert.match(bodies(messages), /Submitted/);
    assert.match(bodies(messages), /Block Development Office/);

    store.updateGrievance(reference!, "resolved", "Demonstration repair recorded.");
    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "track") });
    assert.match(bodies(messages), /No active grievances/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "history") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, `grv.${reference}`) });
    assert.match(bodies(messages), /Resolved/);
    assert.match(bodies(messages), /Demonstration repair recorded/);
  });
});

describe("Odia citizen journey", () => {
  it("opens the menu and checks a scheme in Odia without forced authentication", async () => {
    const { chat } = service();
    let messages = await chat.handle({ waId: WA_B, input: { kind: "text", text: "ନମସ୍କାର" } });
    assertValid(messages);
    messages = await chat.handle({ waId: WA_B, input: press(messages, "lang.or") });
    assertValid(messages);
    assert.match(bodies(messages), /ସରକାରୀ ସେବା ନୁହେଁ/);
    assert.doesNotMatch(bodies(messages), /Demonstration notice/);
    messages = await chat.handle({ waId: WA_B, input: press(messages, "agree") });
    assertValid(messages);
    messages = await chat.handle({ waId: WA_B, input: press(messages, "register") });
    messages = await verifyApplicant(chat, messages, "DEMO-1002", WA_B);
    const titles = (messages.find((item) => item.kind === "list")?.sections ?? []).flatMap((section) => section.rows.map((row) => row.title));
    assert.ok(titles.includes("ଯୋଜନା ଯୋଗ୍ୟତା"));
    assert.ok(titles.includes("ପୂର୍ବ ଲାଭ"));
    messages = await chat.handle({ waId: WA_B, input: press(messages, "eligibility") });
    messages = await chat.handle({ waId: WA_B, input: press(messages, "scheme.sch-housing") });
    messages = await chat.handle({ waId: WA_B, input: press(messages, "opt.no") });
    messages = await chat.handle({ waId: WA_B, input: press(messages, "opt.below") });
    messages = await chat.handle({ waId: WA_B, input: press(messages, "opt.rural") });
    assert.match(bodies(messages), /ସମ୍ଭାବ୍ୟ ଯୋଗ୍ୟ/);
    assert.match(bodies(messages), /ଆଧିକାରିକ ଯୋଗ୍ୟତା ନିର୍ଣ୍ଣୟ ନୁହେଁ/);
  });
});

describe("session and failure behaviour", () => {
  it("remembers an authenticated applicant after a new conversation service starts", async () => {
    const store = new MemoryStore();
    const sessions = new MemorySessionRepository();
    const first = new ConversationService(store, sessions);
    await authenticatedMenu(first, "DEMO-1001", WA_A);

    const second = new ConversationService(store, sessions);
    const messages = await second.handle({ waId: WA_A, input: { kind: "text", text: "Hi" } });
    assert.match(bodies(messages), /already registered/);
    assert.doesNotMatch(bodies(messages), /Enter your Unique ID/i);
  });

  it("does not send a success message when persistence fails", async () => {
    const { store, chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.sanitation") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "another_location") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "guided") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.dist-khordha") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.block-bbsr") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.gp-niladri") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.vil-niladri") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "The demonstration drain is blocked." } });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    store.failGrievance = true;
    messages = await chat.handle({ waId: WA_A, input: press(messages, "confirm") });
    assert.match(bodies(messages), /was not saved/);
    assert.doesNotMatch(bodies(messages), /GRV-/);
    assert.equal(await store.countGrievances(), 0);
  });

  it("does not reply to an unauthorised recipient", async () => {
    const { store, chat } = service();
    const messages = await chat.handle({ waId: "919800000099", input: { kind: "text", text: "Hi" } });
    assert.deepEqual(messages, []);
    assert.equal(store.audits.some((item) => item.action === "webhook.unauthorized_recipient"), true);
  });

  it("reports the department service as unavailable", async () => {
    const { store, chat } = service();
    store.departmentDown = true;
    let messages = await openMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "register") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "DEMO-1001" } });
    assert.match(bodies(messages), /unavailable/);
    assert.equal(store.audits.some((item) => item.action === "auth.verify_ok"), false);
  });
});

describe("anonymous complaint", () => {
  it("accepts a complaint before registration and hides it from another sender", async () => {
    const { store, chat } = service();
    let messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Hi" } });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "lang.en") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "agree") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "anonymous") });
    assert.match(bodies(messages), /will not be shown|Fill Form Text|Step by Step/i);
    assert.doesNotMatch(bodies(messages), /Please enter your Unique ID/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "guided") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.sanitation") });
    assert.match(bodies(messages), /Where is the problem located/);
    assert.doesNotMatch(bodies(messages), /Your registered address/);
    assert.doesNotMatch(bodies(messages), /Use My Address/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.dist-khordha") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.block-bbsr") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.gp-haripur") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.vil-haripur") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "The village drain has been blocked for four days." } });
    assert.match(bodies(messages), /complete anonymity cannot be guaranteed|identifying information/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    assert.match(bodies(messages), /Complaint type: Anonymous/);
    assert.match(bodies(messages), /No photographs attached/);
    const confirm = press(messages, "confirm");
    messages = await chat.handle({ waId: WA_A, input: confirm });
    assert.match(bodies(messages), /Complaint ID: GRV-/);
    assert.match(bodies(messages), /will not be displayed/);
    const reference = bodies(messages).match(/GRV-\d{4}-[A-Z0-9]+/)?.[0];
    assert.ok(reference);
    assert.equal(await store.countGrievances(), 1);
    assert.equal(await store.countGrievances("citizen-1"), 0);
    messages = await chat.handle({ waId: WA_A, input: confirm });
    assert.equal(await store.countGrievances(), 1);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "register") });
    messages = await verifyApplicant(chat, messages, "DEMO-1001");
    messages = await chat.handle({ waId: WA_A, input: press(messages, "track") });
    assert.match(bodies(messages), /No active grievances/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });

    let other = await chat.handle({ waId: WA_B, input: { kind: "text", text: "Hi" } });
    other = await chat.handle({ waId: WA_B, input: press(other, "lang.en") });
    other = await chat.handle({ waId: WA_B, input: press(other, "agree") });
    const guestButtons = other.find((item) => item.kind === "buttons")?.buttons?.map((item) => item.title) ?? [];
    assert.deepEqual(guestButtons, ["Register", "Anonymous Complaint", "Track Grievance"]);
    other = await chat.handle({ waId: WA_B, input: press(other, "register") });
    other = await verifyApplicant(chat, other, "DEMO-1002", WA_B);
    other = await chat.handle({ waId: WA_B, input: press(other, "track") });
    assert.match(bodies(other), /No active grievances/i);
    assert.doesNotMatch(bodies(other), /village drain/);
  });
});

describe("FAQ and track list", () => {
  it("serves a published FAQ from More after registration", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "more") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faq") });
    assert.match(bodies(messages), /FAQ category|Choose a FAQ/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faqcat.cat-grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faq.faq-21") });
    assert.match(bodies(messages), /Track Grievance/);
    assert.doesNotMatch(bodies(messages), /GRV-/);
  });

  it("matches a natural-language FAQ paraphrase", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "more") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faq") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faq.ask") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "How can I check my complaint?" } });
    assert.match(bodies(messages), /Track Grievance|track|No active grievances/i);
  });

  it("shows pending fallback for draft FAQ answers", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "more") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faq") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faqcat.cat-schemes") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "faq.faq-08") });
    assert.match(bodies(messages), /awaiting departmental approval/i);
  });

  it("does not show grievances on returning citizen greeting", async () => {
    const store = new MemoryStore();
    const sessions = new MemorySessionRepository();
    const first = new ConversationService(store, sessions);
    await authenticatedMenu(first);

    const second = new ConversationService(store, sessions);
    const messages = await second.handle({ waId: WA_A, input: { kind: "text", text: "Hi" } });
    assert.match(bodies(messages), /already registered/);
    assert.doesNotMatch(bodies(messages), /active grievance/i);
    assert.doesNotMatch(bodies(messages), /GRV-/);
  });
});

describe("address autofill, editable review, and exit", () => {
  it("autofills registered address and skips location lists", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.drinking_water") });
    assert.match(bodies(messages), /Haripur|Khordha|Bhubaneswar/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "use_address") });
    assert.match(bodies(messages), /describe your problem/i);
  });

  it("lets a registered citizen choose another location manually", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.sanitation") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "another_location") });
    assert.match(bodies(messages), /Fill Form Text|Step by Step/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "guided") });
    assert.match(bodies(messages), /district/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.dist-khordha") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.block-bbsr") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.gp-niladri") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.vil-niladri") });
    assert.match(bodies(messages), /describe your problem/i);
  });

  it("edits description and returns to review without restarting", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.drinking_water") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "use_address") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "The demo handpump has been dry for three days." } });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    assert.match(bodies(messages), /dry for three days/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "edit") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "edit.description") });
    messages = await chat.handle({
      waId: WA_A,
      input: { kind: "text", text: "The handpump needs repair after five dry days." },
    });
    assert.match(bodies(messages), /Review Your Complaint/);
    assert.match(bodies(messages), /five dry days/);
    assert.match(bodies(messages), /Drinking water|drinking/i);
  });

  it("asks before discarding an unfinished complaint on Exit", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.drinking_water") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Exit" } });
    assert.match(bodies(messages), /unfinished complaint/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "continue_complaint") });
    assert.match(bodies(messages), /Your registered address/);
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Exit" } });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "yes_exit") });
    assert.match(bodies(messages), /Thank you for using Panchayat Seva/);
  });

  it("accepts an anonymous complaint from a structured text template", async () => {
    const { store, chat } = service();
    let messages = await openMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "anonymous") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "template") });
    messages = await chat.handle({
      waId: WA_A,
      input: {
        kind: "text",
        text: `Category: Sanitation
District: Khordha
Block: Bhubaneswar Block
Gram Panchayat: Haripur
Village: Haripur
Description: The village drain has been blocked for four days near the school.`,
      },
    });
    assert.match(bodies(messages), /photograph|Skip/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    assert.match(bodies(messages), /Complaint type: Anonymous/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "confirm") });
    assert.match(bodies(messages), /Complaint ID: GRV-/);
    assert.equal(await store.countGrievances(), 1);
    assert.equal(await store.countGrievances("citizen-1"), 0);
  });

  it("accepts typed district, block, and village names outside the sample list", async () => {
    const { store, chat } = service();
    let messages = await openMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "anonymous") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "template") });
    messages = await chat.handle({
      waId: WA_A,
      input: {
        kind: "text",
        text: `Category:Other
District:bargarh
Block:barpali
Gram Panchayat:barpali
Village:barplai
Description:mla issue in the local problem`,
      },
    });
    assert.match(bodies(messages), /photograph|Skip/i);
    assert.doesNotMatch(bodies(messages), /not a demonstration/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    assert.match(bodies(messages), /District: bargarh/);
    assert.match(bodies(messages), /Block: barpali/);
    assert.match(bodies(messages), /Gram Panchayat: barpali/);
    assert.match(bodies(messages), /Village: barplai/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "confirm") });
    assert.match(bodies(messages), /Complaint ID: GRV-/);
    assert.equal(await store.countGrievances(), 1);
  });

  it("accepts typed places during step-by-step location questions", async () => {
    const { chat } = service();
    let messages = await openMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "anonymous") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "guided") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.other") });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Bargarh" } });
    assert.match(bodies(messages), /block/i);
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Barpali" } });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Barpali GP" } });
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "Barplai" } });
    assert.match(bodies(messages), /describe your problem/i);
    messages = await chat.handle({
      waId: WA_A,
      input: { kind: "text", text: "The local road near the school has been broken for a week." },
    });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    assert.match(bodies(messages), /District: Bargarh/);
    assert.match(bodies(messages), /Village: Barplai/);
  });

  it("keeps anonymous complaints manual for registered citizens", async () => {
    const { store, chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "anonymous_grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "guided") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.other") });
    assert.match(bodies(messages), /Where is the problem located/);
    assert.doesNotMatch(bodies(messages), /Your registered address/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.dist-khordha") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.block-bbsr") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.gp-haripur") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "loc.vil-haripur") });
    messages = await chat.handle({
      waId: WA_A,
      input: { kind: "text", text: "Anonymous report about a blocked community well near the school." },
    });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "confirm") });
    assert.match(bodies(messages), /Complaint ID: GRV-/);
    assert.equal(await store.countGrievances("citizen-1"), 0);
    assert.equal(await store.countGrievances(), 1);
  });
});

describe("real photo evidence", () => {
  it("accepts multiple real image uploads and reflects the count on review", async () => {
    const { store, chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.drinking_water") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "use_address") });
    messages = await chat.handle({
      waId: WA_A,
      input: { kind: "text", text: "Two demonstration photos for a dry community handpump." },
    });
    const first = await store.saveSampleEvidence("citizen-1");
    messages = await chat.handle({ waId: WA_A, input: { kind: "image", evidenceId: first.evidenceId } });
    assert.match(bodies(messages), /Photographs attached: 1/);
    const second = await store.saveSampleEvidence("citizen-1");
    messages = await chat.handle({ waId: WA_A, input: { kind: "image", evidenceId: second.evidenceId } });
    assert.match(bodies(messages), /Photographs attached: 2/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "continue") });
    assert.match(bodies(messages), /2 photograph\(s\) attached/);
    assert.doesNotMatch(bodies(messages), /Evidence: Attached/);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "confirm") });
    assert.match(bodies(messages), /Complaint ID: GRV-/);
    assert.equal(store.evidenceStatus(first.evidenceId), "attached");
    assert.equal(store.evidenceStatus(second.evidenceId), "attached");
  });

  it("rejects a failed image without marking evidence attached", async () => {
    const { chat } = service();
    let messages = await authenticatedMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "grievance") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "cat.sanitation") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "use_address") });
    messages = await chat.handle({
      waId: WA_A,
      input: { kind: "text", text: "Demonstration complaint without a usable photograph." },
    });
    messages = await chat.handle({ waId: WA_A, input: { kind: "image", rejected: true } });
    assert.match(bodies(messages), /rejected|JPEG|PNG|WebP/i);
    assert.doesNotMatch(bodies(messages), /photograph has been attached/i);
    messages = await chat.handle({ waId: WA_A, input: press(messages, "skip") });
    assert.match(bodies(messages), /No photographs attached/);
  });
});

describe("shared mobile applicant isolation", () => {
  it("lets two household Unique IDs use one WhatsApp number without mixing grievances", async () => {
    const { store, chat } = service();
    const a = await store.createGrievance({
      mode: "registered",
      citizenId: "citizen-1",
      waId: WA_A,
      category: "drinking_water",
      districtId: "dist-khordha",
      blockId: "block-bbsr",
      gramPanchayatId: "gp-haripur",
      villageId: "vil-haripur",
      description: "Household applicant A handpump demonstration.",
      idempotencyKey: "shared-a-1",
      language: "en",
    });
    const b = await store.createGrievance({
      mode: "registered",
      citizenId: "citizen-2",
      waId: WA_A,
      category: "sanitation",
      districtId: "dist-khordha",
      blockId: "block-bbsr",
      gramPanchayatId: "gp-niladri",
      villageId: "vil-niladri",
      description: "Household applicant B drain demonstration.",
      idempotencyKey: "shared-b-1",
      language: "en",
    });
    assert.equal(a.ok && b.ok, true);
    if (!a.ok || !b.ok) return;

    const listTitles = (messages: OutboundDraft[]) =>
      (messages.find((item) => item.kind === "list")?.sections ?? []).flatMap((section) =>
        section.rows.map((row) => row.title),
      );

    let messages = await authenticatedMenu(chat, "DEMO-1001");
    messages = await chat.handle({ waId: WA_A, input: press(messages, "track") });
    assert.match(bodies(messages), /1 active grievance/);
    assert.ok(listTitles(messages).some((title) => title.includes(a.reference)));
    assert.equal(listTitles(messages).some((title) => title.includes(b.reference)), false);
    messages = await chat.handle({ waId: WA_A, input: press(messages, `grv.${a.reference}`) });
    assert.match(bodies(messages), new RegExp(a.reference));
    assert.match(bodies(messages), /Drinking water/i);
    assert.doesNotMatch(bodies(messages), new RegExp(b.reference));

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "more") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "switch_applicant") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "switch_yes") });
    messages = await verifyApplicant(chat, messages, "DEMO-1002");
    assert.match(bodies(messages), /Choose a service/i);

    messages = await chat.handle({ waId: WA_A, input: press(messages, "track") });
    assert.match(bodies(messages), /1 active grievance/);
    assert.ok(listTitles(messages).some((title) => title.includes(b.reference)));
    assert.equal(listTitles(messages).some((title) => title.includes(a.reference)), false);
    messages = await chat.handle({ waId: WA_A, input: press(messages, `grv.${b.reference}`) });
    assert.match(bodies(messages), new RegExp(b.reference));
    assert.match(bodies(messages), /Sanitation/i);
    assert.doesNotMatch(bodies(messages), new RegExp(a.reference));

    messages = await chat.handle({ waId: WA_A, input: press(messages, "menu") });
    messages = await chat.handle({ waId: WA_A, input: press(messages, "track") });
    assert.throws(() => press(messages, `grv.${a.reference}`));

    const emptyCitizen = await store.listActiveGrievances("citizen-4");
    assert.deepEqual(emptyCitizen, []);
  });

  it("does not treat 1111 as authentication without a pending challenge", async () => {
    const { chat } = service();
    let messages = await openMenu(chat);
    messages = await chat.handle({ waId: WA_A, input: { kind: "text", text: "1111" } });
    assert.doesNotMatch(bodies(messages), /Verification successful|already registered|active grievance/i);
  });
});

describe("engine rejects executable configuration", () => {
  it("throws instead of evaluating an unknown action", async () => {
    const engine = new WorkflowEngine(
      {
        bad: {
          key: "bad",
          version: 1,
          entryNodeId: "run",
          nodes: {
            run: { id: "run", type: "persist", auto: true, autoAction: "process.exit", transitions: { ok: "done" } },
            done: { id: "done", type: "exit", messageKey: "exit.body", transitions: {} },
          },
        },
      },
      submitRegistry,
      renderRegistry,
    );
    await assert.rejects(() =>
      engine.open(
        {
          id: "s",
          waId: WA_A,
          citizenId: null,
          language: "en",
          workflowKey: "bad",
          workflowVersion: 1,
          nodeId: "run",
          context: { generation: 0 },
          backStack: [],
          status: "active",
        },
        new MemoryStore(),
      ),
    );
  });
});
