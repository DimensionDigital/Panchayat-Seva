-- Multi-applicant identity: shared mobile, OTP challenges, durable applicant sessions.

CREATE TYPE "AuthChallengeStatus" AS ENUM (
  'created',
  'pending',
  'verified',
  'consumed',
  'expired',
  'failed',
  'locked',
  'revoked'
);

CREATE TYPE "ApplicantSessionStatus" AS ENUM (
  'active',
  'expired',
  'revoked'
);

-- Mobile numbers are communication metadata, not unique applicant keys.
DROP INDEX IF EXISTS "demo_citizens_registered_wa_id_key";
ALTER TABLE "demo_citizens" ADD COLUMN IF NOT EXISTS "registered_mobile" TEXT;
CREATE INDEX IF NOT EXISTS "demo_citizens_registered_wa_id_idx" ON "demo_citizens"("registered_wa_id");
CREATE INDEX IF NOT EXISTS "demo_citizens_registered_mobile_idx" ON "demo_citizens"("registered_mobile");

-- Channel allowlist: one WhatsApp number may serve many applicants (citizen link optional).
ALTER TABLE "authorized_testers" DROP CONSTRAINT IF EXISTS "authorized_testers_citizen_id_key";
ALTER TABLE "authorized_testers" ALTER COLUMN "citizen_id" DROP NOT NULL;

CREATE TABLE "auth_challenges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wa_id" TEXT NOT NULL,
    "citizen_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" "AuthChallengeStatus" NOT NULL DEFAULT 'pending',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "resume_workflow" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    CONSTRAINT "auth_challenges_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "auth_challenges_wa_id_status_idx" ON "auth_challenges"("wa_id", "status");
CREATE INDEX "auth_challenges_citizen_id_idx" ON "auth_challenges"("citizen_id");
ALTER TABLE "auth_challenges" ADD CONSTRAINT "auth_challenges_citizen_id_fkey"
  FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "applicant_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wa_id" TEXT NOT NULL,
    "citizen_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "assurance" TEXT NOT NULL DEFAULT 'otp',
    "generation" INTEGER NOT NULL DEFAULT 1,
    "status" "ApplicantSessionStatus" NOT NULL DEFAULT 'active',
    "verified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idle_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    CONSTRAINT "applicant_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "applicant_sessions_wa_id_status_idx" ON "applicant_sessions"("wa_id", "status");
CREATE INDEX "applicant_sessions_citizen_id_idx" ON "applicant_sessions"("citizen_id");
ALTER TABLE "applicant_sessions" ADD CONSTRAINT "applicant_sessions_citizen_id_fkey"
  FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
