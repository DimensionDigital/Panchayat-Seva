CREATE TYPE "GrievanceMode" AS ENUM ('registered', 'anonymous');

ALTER TABLE "grievances" ADD COLUMN "mode" "GrievanceMode" NOT NULL DEFAULT 'registered';
ALTER TABLE "grievances" ADD COLUMN "dedupe_key" TEXT;
UPDATE "grievances" SET "dedupe_key" = 'registered:' || "citizen_id"::text || ':' || "idempotency_key";
ALTER TABLE "grievances" ALTER COLUMN "dedupe_key" SET NOT NULL;
DROP INDEX "grievances_citizen_id_idempotency_key_key";
CREATE UNIQUE INDEX "grievances_dedupe_key_key" ON "grievances"("dedupe_key");
ALTER TABLE "grievances" ALTER COLUMN "citizen_id" DROP NOT NULL;

CREATE TABLE "grievance_channels" (
    "grievance_id" UUID NOT NULL,
    "sender_key" TEXT NOT NULL,
    "wa_id" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    CONSTRAINT "grievance_channels_pkey" PRIMARY KEY ("grievance_id")
);
CREATE INDEX "grievance_channels_sender_key_idx" ON "grievance_channels"("sender_key");
ALTER TABLE "grievance_channels" ADD CONSTRAINT "grievance_channels_grievance_id_fkey" FOREIGN KEY ("grievance_id") REFERENCES "grievances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "evidence_attachments" ALTER COLUMN "citizen_id" DROP NOT NULL;
ALTER TABLE "notifications" ALTER COLUMN "citizen_id" DROP NOT NULL;

ALTER TABLE "rate_limit_buckets" ADD COLUMN "cooldown_until" TIMESTAMPTZ(6),
ADD COLUMN "strikes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "warned" BOOLEAN NOT NULL DEFAULT false;
