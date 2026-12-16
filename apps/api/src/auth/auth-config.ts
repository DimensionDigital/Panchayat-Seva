import type { OtpProvider, OtpProviderName } from "./otp-provider";
import { MockOtpProvider, NoneOtpProvider } from "./otp-provider";

export interface AuthRuntimeConfig {
  appMode: "demo";
  otpProvider: OtpProviderName;
  allowInsecurePilotOtp: boolean;
  pilotOtpCode: string;
  otpExpirySeconds: number;
  otpMaxAttempts: number;
  otpResendCooldownSeconds: number;
  sessionIdleSeconds: number;
  sessionMaxSeconds: number;
}

export function resolveOtpProvider(config: AuthRuntimeConfig): OtpProvider {
  assertOtpProviderAllowed(config);
  if (config.otpProvider === "mock") return new MockOtpProvider(config.pilotOtpCode);
  return new NoneOtpProvider();
}

/** Fail closed: mock / fixed OTP only when demo + explicit allow. */
export function assertOtpProviderAllowed(config: AuthRuntimeConfig): void {
  if (config.otpProvider === "mock") {
    if (config.appMode !== "demo") {
      throw new Error("OTP_PROVIDER=mock is forbidden outside APP_MODE=demo");
    }
    if (!config.allowInsecurePilotOtp) {
      throw new Error("OTP_PROVIDER=mock requires ALLOW_INSECURE_PILOT_OTP=true");
    }
  }
  if (config.allowInsecurePilotOtp && config.appMode !== "demo") {
    throw new Error("ALLOW_INSECURE_PILOT_OTP is forbidden outside APP_MODE=demo");
  }
}

/** Used by tests to prove production-like configs cannot enable fixed OTP. */
export function assertProductionAuthSafe(env: {
  APP_MODE?: string;
  OTP_PROVIDER?: string;
  ALLOW_INSECURE_PILOT_OTP?: string;
}): void {
  const mode = env.APP_MODE ?? "demo";
  const provider = env.OTP_PROVIDER ?? "none";
  const allow = env.ALLOW_INSECURE_PILOT_OTP === "true";
  if (mode !== "demo") {
    if (provider === "mock") throw new Error("production_rejects_mock_otp");
    if (allow) throw new Error("production_rejects_pilot_otp_flag");
  }
  if (provider === "mock" && !allow) throw new Error("mock_otp_requires_explicit_allow");
}
