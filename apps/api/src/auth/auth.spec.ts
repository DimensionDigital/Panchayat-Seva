import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertOtpProviderAllowed, assertProductionAuthSafe } from "./auth-config";
import { MockOtpProvider } from "./otp-provider";

describe("pilot OTP isolation", () => {
  it("rejects mock OTP outside demo mode", () => {
    assert.throws(() =>
      assertOtpProviderAllowed({
        appMode: "demo",
        otpProvider: "mock",
        allowInsecurePilotOtp: false,
        pilotOtpCode: "1111",
        otpExpirySeconds: 300,
        otpMaxAttempts: 5,
        otpResendCooldownSeconds: 60,
        sessionIdleSeconds: 900,
        sessionMaxSeconds: 3600,
      }),
    );
  });

  it("rejects production-like activation of fixed OTP", () => {
    assert.throws(() => assertProductionAuthSafe({ APP_MODE: "production", OTP_PROVIDER: "mock" }), /production_rejects_mock_otp/);
    assert.throws(
      () => assertProductionAuthSafe({ APP_MODE: "production", ALLOW_INSECURE_PILOT_OTP: "true" }),
      /production_rejects_pilot_otp_flag/,
    );
    assert.throws(() => assertProductionAuthSafe({ APP_MODE: "demo", OTP_PROVIDER: "mock" }), /mock_otp_requires_explicit_allow/);
  });

  it("accepts 1111 only when a challenge is active", async () => {
    const provider = new MockOtpProvider("1111");
    assert.equal(await provider.verify({ provider: "mock", submittedCode: "1111", challengeActive: false }), false);
    assert.equal(await provider.verify({ provider: "mock", submittedCode: "1111", challengeActive: true }), true);
    assert.equal(await provider.verify({ provider: "mock", submittedCode: "0000", challengeActive: true }), false);
  });
});
