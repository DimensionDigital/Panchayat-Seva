export type OtpProviderName = "mock" | "none";

export interface OtpDispatchResult {
  ok: true;
  provider: OtpProviderName;
  pilotNotice: boolean;
}

export interface OtpVerifyInput {
  provider: OtpProviderName;
  submittedCode: string;
  challengeActive: boolean;
}

export interface OtpProvider {
  readonly name: OtpProviderName;
  dispatch(): Promise<OtpDispatchResult>;
  verify(input: OtpVerifyInput): Promise<boolean>;
}

export class NoneOtpProvider implements OtpProvider {
  readonly name = "none" as const;
  async dispatch(): Promise<OtpDispatchResult> {
    throw new Error("otp_provider_disabled");
  }
  async verify(): Promise<boolean> {
    return false;
  }
}

/** Isolated pilot provider — validates fixed code only against an active challenge. */
export class MockOtpProvider implements OtpProvider {
  readonly name = "mock" as const;
  constructor(private readonly code: string) {}

  async dispatch(): Promise<OtpDispatchResult> {
    return { ok: true, provider: "mock", pilotNotice: true };
  }

  async verify(input: OtpVerifyInput): Promise<boolean> {
    if (!input.challengeActive) return false;
    if (input.provider !== "mock") return false;
    return input.submittedCode === this.code;
  }
}
