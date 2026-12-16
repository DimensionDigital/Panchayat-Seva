import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { canTransition } from "../../../packages/contracts/src/index";
import { redact } from "./common/redact";
import { containsSensitiveIdentifier } from "./common/sensitive";
import { catalogKeys } from "./localization/i18n";
import { evaluateEligibility } from "./eligibility/evaluate";
import { schemes } from "./demo/synthetic-data";
import { notificationDisposition } from "./notifications/window";
import { loadConfig } from "./config/env";
import { verifyMetaSignature } from "./whatsapp/signature";
import { decideWebhookPost } from "./whatsapp/webhook-policy";
import {
  classifyMetaAccess,
  classifyServiceHealth,
  isPermanentMetaFailure,
  permanentMetaErrorKey,
} from "./whatsapp/graph-status";

describe("webhook signature", () => {
  const secret = "test-app-secret-value";
  const body = Buffer.from('{"object":"whatsapp_business_account"}');

  it("accepts an authentic signature", () => {
    const digest = createHmac("sha256", secret).update(body).digest("hex");
    assert.equal(verifyMetaSignature(secret, body, `sha256=${digest}`), true);
  });

  it("rejects a forged signature and a missing header", () => {
    assert.equal(verifyMetaSignature(secret, body, "sha256=deadbeef"), false);
    assert.equal(verifyMetaSignature(secret, body, undefined), false);
    const digest = createHmac("sha256", "other-secret").update(body).digest("hex");
    assert.equal(verifyMetaSignature(secret, body, `sha256=${digest}`), false);
  });
});

describe("webhook admission", () => {
  const body = Buffer.from('{"object":"whatsapp_business_account"}');
  const secret = "test-app-secret-value";
  const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const complete = {
    appSecret: secret,
    phoneNumberId: "1234567890",
    wabaId: "9876543210",
    accessToken: "temporary-access-token",
    appId: "1122334455",
    rawBody: body,
  };

  it("fails closed when WhatsApp is enabled with incomplete credentials", () => {
    const decision = decideWebhookPost({
      ...complete,
      whatsappEnabled: true,
      accessToken: "   ",
      signatureHeader: signature,
    });
    assert.deepEqual(decision, { kind: "closed", status: 503, reason: "whatsapp_credentials_incomplete" });
    assert.throws(() =>
      loadConfig({
        APP_MODE: "demo",
        DATABASE_URL: "postgresql://panchayat:example@127.0.0.1:5432/panchayat_seva",
        ADMIN_SESSION_SECRET: "a".repeat(43),
        WEBHOOK_VERIFY_TOKEN: "b".repeat(43),
        WHATSAPP_ENABLED: "true",
        WHATSAPP_ACCESS_TOKEN: " ",
        WHATSAPP_PHONE_NUMBER_ID: "1234567890",
        WHATSAPP_BUSINESS_ACCOUNT_ID: "9876543210",
        META_APP_ID: "1122334455",
        META_APP_SECRET: secret,
        GRAPH_API_VERSION: "v27.0",
      }),
    );
  });

  it("rejects a bad signature before a message can be accepted", () => {
    const forged = decideWebhookPost({ ...complete, whatsappEnabled: true, signatureHeader: "sha256=deadbeef" });
    const missing = decideWebhookPost({ ...complete, whatsappEnabled: true, signatureHeader: undefined });
    const accepted = decideWebhookPost({ ...complete, whatsappEnabled: true, signatureHeader: signature });
    assert.equal(forged.kind, "reject");
    assert.equal(missing.kind, "reject");
    assert.equal(accepted.kind, "continue");
  });

  it("still checks a configured secret while WhatsApp remains disabled", () => {
    const forged = decideWebhookPost({ ...complete, whatsappEnabled: false, signatureHeader: "sha256=deadbeef" });
    const unsigned = decideWebhookPost({
      ...complete,
      whatsappEnabled: false,
      appSecret: "",
      signatureHeader: "sha256=deadbeef",
    });
    assert.equal(forged.kind, "reject");
    assert.deepEqual(unsigned, { kind: "disabled", status: 200, reason: "whatsapp_disabled" });
  });
});

describe("eligibility rules", () => {
  const housing = schemes[0]!;

  it("returns the three demonstration outcomes and never treats unknown as eligible", () => {
    const eligible = evaluateEligibility(housing.questions, housing.rules, { pucca_house: "no", income_band: "below", residence: "rural" }, "en");
    const failed = evaluateEligibility(housing.questions, housing.rules, { pucca_house: "yes", income_band: "below", residence: "rural" }, "en");
    const incomplete = evaluateEligibility(housing.questions, housing.rules, { pucca_house: "unknown", income_band: "below", residence: "rural" }, "en");
    const missing = evaluateEligibility(housing.questions, housing.rules, { income_band: "below", residence: "rural" }, "en");
    assert.equal(eligible.outcome, "eligible");
    assert.equal(failed.outcome, "not_satisfied");
    assert.equal(incomplete.outcome, "insufficient");
    assert.equal(missing.outcome, "insufficient");
  });
});

describe("status transitions", () => {
  it("allows only the configured forward path", () => {
    assert.equal(canTransition("submitted", "assigned"), true);
    assert.equal(canTransition("assigned", "in_progress"), true);
    assert.equal(canTransition("in_progress", "resolved"), true);
    assert.equal(canTransition("resolved", "closed"), true);
    assert.equal(canTransition("submitted", "resolved"), false);
    assert.equal(canTransition("closed", "submitted"), false);
    assert.equal(canTransition("resolved", "in_progress"), false);
  });
});

describe("notification window", () => {
  const now = new Date("2026-12-12T12:00:00.000Z");

  it("defers when the customer care window is closed and no template is approved", () => {
    assert.equal(
      notificationDisposition({
        optIn: true,
        lastInboundAt: new Date("2026-12-11T11:00:00.000Z"),
        now,
        windowHours: 24,
        approvedTemplate: false,
      }),
      "deferred_window",
    );
    assert.equal(
      notificationDisposition({
        optIn: true,
        lastInboundAt: new Date("2026-12-12T10:00:00.000Z"),
        now,
        windowHours: 24,
        approvedTemplate: false,
      }),
      "send",
    );
    assert.equal(
      notificationDisposition({
        optIn: false,
        lastInboundAt: now,
        now,
        windowHours: 24,
        approvedTemplate: false,
      }),
      "skipped_opt_out",
    );
  });
});

describe("meta connectivity classification", () => {
  it("treats 5258005 as a permanent Meta restriction", () => {
    const failure = { status: 400, code: 200, subcode: 5258005 };
    assert.equal(isPermanentMetaFailure(failure), true);
    assert.equal(permanentMetaErrorKey(failure), "meta_api_access_restricted");
    assert.equal(
      classifyMetaAccess({ whatsappEnabled: true, probeOk: false, code: 200, subcode: 5258005, reachable: true }),
      "meta_api_access_restricted",
    );
  });

  it("does not classify quiet periods as an outage", () => {
    const now = new Date("2026-12-16T04:42:00.000Z");
    const health = classifyServiceHealth({
      database: true,
      meta: "ok",
      pending: 0,
      failed: 0,
      lastInboundAt: new Date("2026-12-15T12:30:37.000Z"),
      now,
    });
    assert.equal(health.kind, "inactivity");
    assert.equal(health.reason, "no_recent_citizen_messages");
  });

  it("classifies a current Meta block as an outage even with no new messages", () => {
    const health = classifyServiceHealth({
      database: true,
      meta: "meta_api_access_restricted",
      pending: 0,
      failed: 0,
      lastInboundAt: new Date("2026-12-15T12:30:37.000Z"),
      now: new Date("2026-12-16T04:42:00.000Z"),
    });
    assert.equal(health.kind, "outage");
    assert.equal(health.reason, "meta_api_access_restricted");
  });
});

describe("privacy", () => {
  it("redacts secrets and does not keep a sensitive number in the rejection copy", () => {
    const output = JSON.stringify(redact({ accessToken: "abc", waId: "919812345678", nested: { password: "x" } }));
    assert.equal(output.includes("abc"), false);
    assert.equal(output.includes("919812345678"), false);
    assert.equal(output.includes("[redacted]"), true);
    assert.equal(containsSensitiveIdentifier("DEMO-1001"), false);
    assert.equal(containsSensitiveIdentifier("1234 1234 1234"), true);
  });

  it("keeps the same message keys in Odia and English", () => {
    assert.deepEqual(catalogKeys("or"), catalogKeys("en"));
  });
});
