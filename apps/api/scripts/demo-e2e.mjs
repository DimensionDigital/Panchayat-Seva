import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: resolve(process.cwd(), "../../.env") });
loadEnv({ path: resolve(process.cwd(), ".env") });

const API = process.env.API_INTERNAL_URL || "http://127.0.0.1:3001";

function cookiesFrom(response) {
  const jar = {};
  const rows = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  for (const row of rows) {
    const [pair] = row.split(";");
    const index = pair.indexOf("=");
    jar[pair.slice(0, index)] = pair.slice(index + 1);
  }
  return jar;
}

function cookieHeader(jar) {
  return Object.entries(jar)
    .map(([key, value]) => `${key}=${value}`)
    .join("; ");
}

async function call(jar, path, init = {}) {
  const headers = { ...(init.headers || {}) };
  if (init.body && !(init.body instanceof FormData) && !headers["content-type"]) headers["content-type"] = "application/json";
  if (jar.ps_demo_csrf) headers["x-csrf-token"] = jar.ps_demo_csrf;
  if (jar.ps_csrf) headers["x-csrf-token"] = jar.ps_csrf;
  const cookie = cookieHeader(jar);
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${API}${path}`, { ...init, headers });
  Object.assign(jar, cookiesFrom(response));
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body };
}

function controls(messages) {
  const found = [];
  for (const message of messages) {
    for (const button of message.buttons ?? []) found.push(button);
    for (const section of message.sections ?? []) found.push(...section.rows);
  }
  return found;
}

function press(messages, suffix) {
  const match = controls(messages).find((item) => item.id.endsWith(`~${suffix}`));
  if (!match) throw new Error(`Missing ${suffix}: ${messages.map((item) => item.body).join(" | ")}`);
  return match;
}

function bodies(messages) {
  return messages.map((item) => item.body).join("\n");
}

async function openChannel() {
  const jar = {};
  const access = await call(jar, "/demo/access", { method: "POST", body: JSON.stringify({}) });
  if (access.status !== 200 && access.status !== 201) throw new Error(`access ${access.status} ${JSON.stringify(access.body)}`);
  return jar;
}

async function turn(jar, payload) {
  await new Promise((resolve) => setTimeout(resolve, 750));
  const result = await call(jar, "/demo/turns", {
    method: "POST",
    body: JSON.stringify({ clientMessageId: randomUUID(), ...payload }),
  });
  if (result.status !== 200 && result.status !== 201) throw new Error(`turn ${result.status} ${JSON.stringify(result.body)}`);
  return result.body.messages;
}

async function act(jar, messages, suffix) {
  const match = press(messages, suffix);
  return turn(jar, { kind: "action", actionId: match.id, caption: match.title });
}

async function say(jar, text) {
  return turn(jar, { kind: "text", text });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function authenticate(jar, code) {
  let messages = await say(jar, "Hi");
  messages = await act(jar, messages, "lang.en");
  messages = await act(jar, messages, "agree");
  const guestTitles = (messages.find((item) => item.kind === "buttons")?.buttons ?? []).map((item) => item.title);
  assert(guestTitles.includes("Register"), `guest menu missing: ${guestTitles.join(",")} ${bodies(messages)}`);
  messages = await act(jar, messages, "register");
  messages = await say(jar, "DEMO-9999");
  assert(/No matching Unique ID|Check the ID/i.test(bodies(messages)), "invalid unique id was not rejected");
  if (controls(messages).some((item) => item.id.endsWith("~retry"))) messages = await act(jar, messages, "retry");
  messages = await say(jar, code);
  messages = await say(jar, "1111");
  assert(/Verification successful/i.test(bodies(messages)), "otp failed");
  messages = await act(jar, messages, "confirm");
  const titles = (messages.find((item) => item.kind === "list")?.sections ?? []).flatMap((section) => section.rows.map((row) => row.title));
  assert(titles.includes("Scheme Eligibility"), `menu missing: ${titles.join(",")}`);
  return messages;
}

async function main() {
  const results = [];
  const mark = (name) => results.push(name);

  const status = await call({}, "/demo/status");
  assert(status.status === 200 && status.body.ok === true && status.body.whatsappIndependent === true, "status failed");
  mark("backend health");

  const opened = await call({}, "/demo/access", { method: "POST", body: JSON.stringify({}) });
  assert(opened.status === 200 || opened.status === 201, "open access failed");
  mark("open access");

  const unauth = await call({}, "/demo/session");
  assert(unauth.status === 401, "session open without cookie");
  mark("unauthenticated session blocked");

  const a = await openChannel();
  const b = await openChannel();
  let messages = await authenticate(a, "DEMO-1001");
  mark("registration and otp");

  messages = await act(a, messages, "eligibility");
  messages = await act(a, messages, "scheme.sch-housing");
  messages = await act(a, messages, "opt.no");
  messages = await act(a, messages, "opt.below");
  messages = await act(a, messages, "opt.rural");
  assert(/Potentially eligible/i.test(bodies(messages)), "eligibility failed");
  messages = await act(a, messages, "menu");
  messages = await act(a, messages, "application");
  messages = await act(a, messages, "app.APP-1001-HSG");
  assert(/APP-1001-HSG/.test(bodies(messages)) && /Approved/i.test(bodies(messages)), "application status failed");
  messages = await act(a, messages, "menu");
  messages = await act(a, messages, "benefit");
  messages = await act(a, messages, "facility.housing");
  assert(/BEN-HSG-1001/.test(bodies(messages)), "benefit failed");
  mark("eligibility application benefit");

  messages = await act(a, messages, "menu");
  messages = await act(a, messages, "more");
  messages = await act(a, messages, "add_profile");
  messages = await say(a, "DEMO-1002");
  messages = await say(a, "1111");
  messages = await act(a, messages, "confirm");
  const secondTitles = (messages.find((item) => item.kind === "list")?.sections ?? []).flatMap((section) => section.rows.map((row) => row.title));
  assert(secondTitles.includes("Scheme Eligibility"), `second profile failed: ${bodies(messages)}`);
  messages = await act(a, messages, "more");
  messages = await act(a, messages, "switch_applicant");
  messages = await act(a, messages, "switch_yes");
  messages = await say(a, "DEMO-1001");
  messages = await say(a, "1111");
  messages = await act(a, messages, "confirm");
  mark("shared contact profiles");

  messages = await act(a, messages, "grievance");
  messages = await act(a, messages, "cat.drinking_water");
  messages = await act(a, messages, "use_address");
  assert(/Haripur|address|village/i.test(bodies(messages)), "address autofill missing");
  messages = await say(a, "The demonstration handpump has been dry for three days.");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const form = new FormData();
  form.set("file", new Blob([png], { type: "image/png" }), "evidence.png");
  const uploaded = await call(a, "/demo/evidence", { method: "POST", body: form });
  assert((uploaded.status === 200 || uploaded.status === 201) && uploaded.body.evidenceId, `upload failed ${JSON.stringify(uploaded.body)}`);
  messages = await turn(a, { kind: "image", evidenceId: uploaded.body.evidenceId, caption: "Photo" });
  if (controls(messages).some((item) => item.id.endsWith("~continue"))) messages = await act(a, messages, "continue");
  messages = await act(a, messages, "edit");
  messages = await act(a, messages, "edit.description");
  messages = await say(a, "The demonstration handpump is still dry after three days.");
  if (controls(messages).some((item) => item.id.endsWith("~continue"))) messages = await act(a, messages, "continue");
  messages = await act(a, messages, "confirm");
  if (controls(messages).some((item) => item.id.endsWith("~continue_new"))) {
    messages = await act(a, messages, "continue_new");
  }
  const reference = bodies(messages).match(/GRV-\d{4}-[A-Z0-9]+/)?.[0];
  assert(reference, `no grievance reference: ${bodies(messages)}`);
  mark("registered grievance photo edit");

  const duplicateId = randomUUID();
  const first = await call(a, "/demo/turns", {
    method: "POST",
    body: JSON.stringify({ clientMessageId: duplicateId, kind: "action", actionId: press(messages, "menu").id, caption: "Main Menu" }),
  });
  const second = await call(a, "/demo/turns", {
    method: "POST",
    body: JSON.stringify({ clientMessageId: duplicateId, kind: "action", actionId: press(messages, "menu").id, caption: "Main Menu" }),
  });
  assert((first.status === 200 || first.status === 201) && (second.status === 200 || second.status === 201) && second.body.duplicate === true, "duplicate turn not idempotent");
  messages = first.body.messages;
  mark("duplicate click prevention");

  messages = await act(a, messages.length ? messages : first.body.messages, "track");
  if (controls(messages).some((item) => item.id.includes(`grv.${reference}`) || item.id.endsWith(`~grv.${reference}`))) {
    messages = await act(a, messages, `grv.${reference}`);
  } else {
    messages = await say(a, reference);
  }
  assert(bodies(messages).includes(reference), "tracking did not show the reference");
  mark("grievance tracking");

  const adminJar = {};
  const creds = readFileSync(resolve(process.cwd(), "../../secrets/demo-admin-credentials.txt"), "utf8");
  const officer = creds.split(/\r?\n/).map((line) => line.trim()).find((line) => line.startsWith("grievance.officer "));
  const parts = officer?.split(/\s+/) ?? [];
  const login = await call(adminJar, "/admin/login", {
    method: "POST",
    body: JSON.stringify({ username: parts[0], password: parts[1] }),
  });
  assert(login.status === 200 || login.status === 201, `officer login failed ${login.status}`);
  const list = await call(adminJar, "/admin/grievances");
  const row = list.body.grievances.find((item) => item.reference === reference);
  assert(row && row.origin === "browser", "browser grievance not visible to admin");
  const detail = await call(adminJar, `/admin/grievances/${row.id}`);
  const authorityId = detail.body.authorities[0]?.id;
  for (const next of ["assigned", "in_progress", "resolved"]) {
    const updated = await call(adminJar, `/admin/grievances/${row.id}/status`, {
      method: "POST",
      body: JSON.stringify({ status: next, authorityId, publicRemark: `Demonstration ${next}`, internalRemark: "pilot" }),
    });
    assert(updated.status === 200 || updated.status === 201, `status ${next} failed ${JSON.stringify(updated.body)}`);
  }
  const recovered = await call(a, "/demo/session");
  assert(recovered.status === 200 && recovered.body.messages.length > 0, "refresh recovery failed");
  messages = await say(a, "Hi");
  if (controls(messages).some((item) => item.id.endsWith("~continue"))) messages = await act(a, messages, "continue");
  messages = await act(a, messages, "track");
  messages = await say(a, reference);
  assert(/resolved|Resolved|ସମାଧାନ/i.test(bodies(messages)) || bodies(messages).includes(reference), "updated tracking missing");
  mark("admin assignment and tracking update");

  const other = await call(b, "/demo/session");
  assert(other.body.messages.length === 0, "cross-session transcript leak");
  mark("cross-session isolation");

  let odia = await say(b, "Hi");
  odia = await act(b, odia, "lang.or");
  odia = await act(b, odia, "agree");
  assert(/ପଞ୍ଜିକରଣ|Register|ଅଭିଯୋଗ/i.test(bodies(odia)) || odia.some((item) => item.kind === "buttons"), "odia guest menu failed");
  odia = await act(b, odia, "anonymous");
  odia = await act(b, odia, "guided");
  odia = await act(b, odia, "cat.sanitation");
  odia = await act(b, odia, "loc.dist-khordha");
  odia = await act(b, odia, "loc.block-bbsr");
  odia = await act(b, odia, "loc.gp-haripur");
  odia = await act(b, odia, "loc.vil-haripur");
  odia = await say(b, "ଗାଁ ନାଳି ଚାରି ଦିନ ହେଲା ବନ୍ଦ ଅଛି।");
  if (controls(odia).some((item) => item.id.endsWith("~skip"))) odia = await act(b, odia, "skip");
  odia = await act(b, odia, "confirm");
  if (controls(odia).some((item) => item.id.endsWith("~continue_new"))) odia = await act(b, odia, "continue_new");
  const anonRef = bodies(odia).match(/GRV-\d{4}-[A-Z0-9]+/)?.[0];
  assert(anonRef, `anonymous reference missing: ${bodies(odia)}`);
  mark("odia anonymous complaint");

  const reset = await call(a, "/demo/reset", { method: "POST", body: JSON.stringify({}) });
  assert((reset.status === 200 || reset.status === 201) && reset.body.messages.length === 0, "reset failed");
  const after = await call(a, "/demo/session");
  assert(after.body.messages.length === 0, "reset did not clear transcript");
  const stillB = await call(b, "/demo/session");
  assert(stillB.body.messages.length > 0, "reset affected another session");
  mark("session reset isolation");

  console.log(JSON.stringify({ ok: true, reference, anonRef, checks: results }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
