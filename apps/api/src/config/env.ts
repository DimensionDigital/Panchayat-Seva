import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { z } from "zod";
import { assertOtpProviderAllowed, type AuthRuntimeConfig } from "../auth/auth-config";

loadEnv({ path: resolve(process.cwd(), ".env") });
loadEnv({ path: resolve(process.cwd(), "../../.env") });

const schema = z.object({
  APP_MODE: z.literal("demo"),
  DATABASE_URL: z.string().min(1),
  ADMIN_SESSION_SECRET: z.string().min(32),
  WEBHOOK_VERIFY_TOKEN: z.string().min(16),
  API_HOST: z.string().default("127.0.0.1"),
  API_PORT: z.coerce.number().int().positive().default(3001),
  ADMIN_ORIGIN: z.string().default("http://127.0.0.1:3000"),
  DEMO_ORIGIN: z.string().default("http://127.0.0.1:3002"),
  DEMO_CHANNEL_ENABLED: z.enum(["true", "false"]).default("true"),
  DEMO_CHANNEL_INVITE: z.string().default(""),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
  WHATSAPP_ENABLED: z.enum(["true", "false"]).default("false"),
  WHATSAPP_ACCESS_TOKEN: z.string().default(""),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(""),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().default(""),
  META_APP_ID: z.string().default(""),
  META_APP_SECRET: z.string().default(""),
  GRAPH_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v25.0"),
  AUTHORIZED_TEST_RECIPIENTS: z.string().default(""),
  SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  CUSTOMER_WINDOW_HOURS: z.coerce.number().int().positive().default(24),
  RATE_LIMIT_MESSAGES: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_BURST: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_BURST_SECONDS: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(30),
  MEDIA_STORAGE_PATH: z.string().default("storage/evidence"),
  MEDIA_MAX_BYTES: z.coerce.number().int().positive().default(2_097_152),
  MEDIA_MAX_ATTACHMENTS: z.coerce.number().int().positive().max(10).default(5),
  PILOT_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  NOTIFICATIONS_REQUIRE_OPT_IN: z.enum(["true", "false"]).default("true"),
  WHATSAPP_TEMPLATE_APPROVED: z.enum(["true", "false"]).default("false"),
  DEPARTMENT_FORCE_UNAVAILABLE: z.enum(["true", "false"]).default("false"),
  API_BIND_CONTAINER: z.enum(["true", "false"]).default("false"),
  OTP_PROVIDER: z.enum(["mock", "none"]).default("none"),
  ALLOW_INSECURE_PILOT_OTP: z.enum(["true", "false"]).default("false"),
  PILOT_OTP_CODE: z.string().default("1111"),
  OTP_EXPIRY_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),
  AUTH_SESSION_IDLE_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_SESSION_MAX_DURATION_SECONDS: z.coerce.number().int().positive().default(3600),
});

export type AppConfig = z.infer<typeof schema> & {
  whatsappEnabled: boolean;
  cookieSecure: boolean;
  departmentUnavailable: boolean;
  approvedTemplate: boolean;
  requireOptIn: boolean;
  recipients: { waId: string; citizenCode: string | null; label: string }[];
  auth: AuthRuntimeConfig;
  demoChannelEnabled: boolean;
};

const PLACEHOLDERS = new Set(["changeme", "change-me", "secret", "password", "replace-me", "demo"]);

function assertSecret(name: string, value: string): void {
  const lowered = value.toLowerCase();
  if (PLACEHOLDERS.has(lowered) || lowered.includes("replace-me") || lowered.includes("change-me")) {
    throw new Error(`${name} is still a placeholder. Run npm run secrets:generate.`);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (env.APP_MODE && env.APP_MODE !== "demo") {
    throw new Error("This build only starts when APP_MODE=demo. It is not a production service.");
  }
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid demonstration configuration: ${details}`);
  }
  const data = parsed.data;
  assertSecret("ADMIN_SESSION_SECRET", data.ADMIN_SESSION_SECRET);
  assertSecret("WEBHOOK_VERIFY_TOKEN", data.WEBHOOK_VERIFY_TOKEN);
  if (data.API_HOST !== "127.0.0.1" && data.API_HOST !== "localhost" && data.API_BIND_CONTAINER !== "true") {
    throw new Error("API_HOST must stay on loopback unless API_BIND_CONTAINER=true for the Docker port mapping.");
  }
  const whatsappEnabled = data.WHATSAPP_ENABLED === "true";
  if (whatsappEnabled) {
    for (const key of [
      "WHATSAPP_ACCESS_TOKEN",
      "WHATSAPP_PHONE_NUMBER_ID",
      "WHATSAPP_BUSINESS_ACCOUNT_ID",
      "META_APP_ID",
      "META_APP_SECRET",
    ] as const) {
      if (!data[key].trim()) throw new Error(`${key} is required when WHATSAPP_ENABLED=true`);
    }
  }
  const auth: AuthRuntimeConfig = {
    appMode: "demo",
    otpProvider: data.OTP_PROVIDER,
    allowInsecurePilotOtp: data.ALLOW_INSECURE_PILOT_OTP === "true",
    pilotOtpCode: data.PILOT_OTP_CODE,
    otpExpirySeconds: data.OTP_EXPIRY_SECONDS,
    otpMaxAttempts: data.OTP_MAX_ATTEMPTS,
    otpResendCooldownSeconds: data.OTP_RESEND_COOLDOWN_SECONDS,
    sessionIdleSeconds: data.AUTH_SESSION_IDLE_TIMEOUT_SECONDS,
    sessionMaxSeconds: data.AUTH_SESSION_MAX_DURATION_SECONDS,
  };
  assertOtpProviderAllowed(auth);
  return {
    ...data,
    whatsappEnabled,
    cookieSecure: data.COOKIE_SECURE === "true",
    departmentUnavailable: data.DEPARTMENT_FORCE_UNAVAILABLE === "true",
    approvedTemplate: data.WHATSAPP_TEMPLATE_APPROVED === "true",
    requireOptIn: data.NOTIFICATIONS_REQUIRE_OPT_IN === "true",
    recipients: parseRecipients(data.AUTHORIZED_TEST_RECIPIENTS),
    auth,
    demoChannelEnabled: data.DEMO_CHANNEL_ENABLED === "true",
  };
}

export function parseRecipients(value: string): { waId: string; citizenCode: string | null; label: string }[] {
  if (!value.trim()) return [];
  return value.split(",").map((part) => {
    const [waId, citizenCodeRaw, ...labelParts] = part.trim().split(":");
    const citizenCode = !citizenCodeRaw || citizenCodeRaw === "-" ? null : citizenCodeRaw;
    if (!waId || !/^\d{8,15}$/.test(waId) || (citizenCode !== null && !/^DEMO-\d{4}$/.test(citizenCode))) {
      throw new Error(
        "AUTHORIZED_TEST_RECIPIENTS must look like 9198XXXXXXXX:DEMO-1001:Board tester 1 or 9198XXXXXXXX:-:Unbound tester",
      );
    }
    return { waId, citizenCode, label: labelParts.join(":").trim() || citizenCode || waId };
  });
}
