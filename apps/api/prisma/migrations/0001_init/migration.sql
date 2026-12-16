-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Language" AS ENUM ('en', 'or');

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('demo_admin', 'grievance_officer', 'board_viewer');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('submitted', 'under_verification', 'approved', 'rejected', 'completed');

-- CreateEnum
CREATE TYPE "GrievanceStatus" AS ENUM ('submitted', 'assigned', 'in_progress', 'resolved', 'closed');

-- CreateEnum
CREATE TYPE "EvidenceStatus" AS ENUM ('pending', 'attached', 'rejected', 'deleted');

-- CreateEnum
CREATE TYPE "ConsentDecision" AS ENUM ('granted', 'declined');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('active', 'expired', 'closed');

-- CreateEnum
CREATE TYPE "InboundStatus" AS ENUM ('accepted', 'processing', 'processed', 'ignored', 'failed');

-- CreateEnum
CREATE TYPE "OutboundStatus" AS ENUM ('pending', 'sending', 'sent', 'failed', 'deferred', 'cancelled');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('queued', 'sent', 'deferred', 'failed', 'skipped');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('open', 'acknowledged');

-- CreateTable
CREATE TABLE "demo_citizens" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "full_name_en" TEXT NOT NULL,
    "full_name_or" TEXT NOT NULL,
    "care_of_en" TEXT NOT NULL,
    "care_of_or" TEXT NOT NULL,
    "village_id" TEXT NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',
    "registered_wa_id" TEXT,
    "language" "Language",
    "notifications_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "registered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demo_citizens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorized_testers" (
    "id" UUID NOT NULL,
    "wa_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "citizen_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "authorized_testers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" UUID NOT NULL,
    "wa_id" TEXT NOT NULL,
    "citizen_id" UUID,
    "decision" "ConsentDecision" NOT NULL,
    "language" "Language" NOT NULL,
    "notice_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_sessions" (
    "id" TEXT NOT NULL,
    "wa_id" TEXT NOT NULL,
    "citizen_id" UUID,
    "language" "Language" NOT NULL DEFAULT 'en',
    "workflow_key" TEXT NOT NULL,
    "workflow_version" INTEGER NOT NULL,
    "current_node_id" TEXT NOT NULL,
    "context" JSONB NOT NULL,
    "back_stack" JSONB NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'active',
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_definitions" (
    "workflow_key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_definitions_pkey" PRIMARY KEY ("workflow_key","version")
);

-- CreateTable
CREATE TABLE "districts" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "list_title_en" TEXT NOT NULL,
    "list_title_or" TEXT NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blocks" (
    "id" TEXT NOT NULL,
    "district_id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "list_title_en" TEXT NOT NULL,
    "list_title_or" TEXT NOT NULL,
    "note_en" TEXT NOT NULL,
    "note_or" TEXT NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gram_panchayats" (
    "id" TEXT NOT NULL,
    "block_id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "list_title_en" TEXT NOT NULL,
    "list_title_or" TEXT NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "gram_panchayats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "villages" (
    "id" TEXT NOT NULL,
    "gram_panchayat_id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "list_title_en" TEXT NOT NULL,
    "list_title_or" TEXT NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "villages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schemes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "list_title_en" TEXT NOT NULL,
    "list_title_or" TEXT NOT NULL,
    "description_en" TEXT NOT NULL,
    "description_or" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "questions" JSONB NOT NULL,
    "rules" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "schemes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_records" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "citizen_id" UUID NOT NULL,
    "scheme_id" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL,
    "remarks_en" TEXT NOT NULL,
    "remarks_or" TEXT NOT NULL,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "application_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facilities" (
    "code" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "description_en" TEXT NOT NULL,
    "description_or" TEXT NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "facilities_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "beneficiary_records" (
    "id" UUID NOT NULL,
    "citizen_id" UUID NOT NULL,
    "facility_code" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "delivery_status" TEXT NOT NULL,
    "delivered_on" DATE,
    "notes_en" TEXT NOT NULL,
    "notes_or" TEXT NOT NULL,
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "beneficiary_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorities" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_or" TEXT NOT NULL,
    "categories" TEXT[],
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',

    CONSTRAINT "authorities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grievances" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "citizen_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "district_id" TEXT NOT NULL,
    "block_id" TEXT NOT NULL,
    "gram_panchayat_id" TEXT NOT NULL,
    "village_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "GrievanceStatus" NOT NULL DEFAULT 'submitted',
    "authority_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "public_remarks" TEXT NOT NULL DEFAULT '',
    "internal_remarks" TEXT NOT NULL DEFAULT '',
    "data_origin" TEXT NOT NULL DEFAULT 'synthetic_demonstration',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "grievances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grievance_events" (
    "id" UUID NOT NULL,
    "grievance_id" UUID NOT NULL,
    "from_status" "GrievanceStatus",
    "to_status" "GrievanceStatus" NOT NULL,
    "public_remark" TEXT NOT NULL DEFAULT '',
    "internal_remark" TEXT NOT NULL DEFAULT '',
    "actor_admin_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grievance_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence_attachments" (
    "id" UUID NOT NULL,
    "grievance_id" UUID,
    "citizen_id" UUID NOT NULL,
    "storage_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "status" "EvidenceStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_users" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL,
    "display_name" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "csrf_token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inbound_events" (
    "id" UUID NOT NULL,
    "wamid" TEXT NOT NULL,
    "wa_id" TEXT NOT NULL DEFAULT '',
    "phone_number_id" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "message_type" TEXT,
    "text_body" TEXT,
    "action_id" TEXT,
    "media_id" TEXT,
    "media_mime" TEXT,
    "status_value" TEXT,
    "status_message_id" TEXT,
    "processing" "InboundStatus" NOT NULL DEFAULT 'accepted',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),
    "error" TEXT,

    CONSTRAINT "inbound_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbound_messages" (
    "id" UUID NOT NULL,
    "wa_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboundStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider_message_id" TEXT,
    "last_error" TEXT,
    "notification_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbound_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "citizen_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "status" "NotificationStatus" NOT NULL,
    "summary" TEXT NOT NULL,
    "window_open" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_receipts" (
    "id" UUID NOT NULL,
    "provider_message_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "status_at" TIMESTAMPTZ(6) NOT NULL,
    "recipient_wa_id" TEXT NOT NULL,
    "error_code" TEXT,

    CONSTRAINT "delivery_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "actor_type" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL DEFAULT '',
    "metadata" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_requests" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "wa_id" TEXT NOT NULL,
    "citizen_id" UUID,
    "language" "Language" NOT NULL,
    "summary" TEXT NOT NULL,
    "status" "SupportStatus" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_windows" (
    "wa_id" TEXT NOT NULL,
    "last_inbound_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "channel_windows_pkey" PRIMARY KEY ("wa_id")
);

-- CreateTable
CREATE TABLE "rate_limit_buckets" (
    "id" UUID NOT NULL,
    "bucket_key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(6) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "demo_citizens_code_key" ON "demo_citizens"("code");

-- CreateIndex
CREATE UNIQUE INDEX "demo_citizens_registered_wa_id_key" ON "demo_citizens"("registered_wa_id");

-- CreateIndex
CREATE UNIQUE INDEX "authorized_testers_wa_id_key" ON "authorized_testers"("wa_id");

-- CreateIndex
CREATE UNIQUE INDEX "authorized_testers_citizen_id_key" ON "authorized_testers"("citizen_id");

-- CreateIndex
CREATE INDEX "consent_records_wa_id_created_at_idx" ON "consent_records"("wa_id", "created_at");

-- CreateIndex
CREATE INDEX "conversation_sessions_wa_id_status_idx" ON "conversation_sessions"("wa_id", "status");

-- CreateIndex
CREATE INDEX "blocks_district_id_idx" ON "blocks"("district_id");

-- CreateIndex
CREATE INDEX "gram_panchayats_block_id_idx" ON "gram_panchayats"("block_id");

-- CreateIndex
CREATE INDEX "villages_gram_panchayat_id_idx" ON "villages"("gram_panchayat_id");

-- CreateIndex
CREATE UNIQUE INDEX "schemes_code_key" ON "schemes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "application_records_reference_key" ON "application_records"("reference");

-- CreateIndex
CREATE INDEX "application_records_citizen_id_idx" ON "application_records"("citizen_id");

-- CreateIndex
CREATE INDEX "beneficiary_records_citizen_id_idx" ON "beneficiary_records"("citizen_id");

-- CreateIndex
CREATE UNIQUE INDEX "beneficiary_records_citizen_id_facility_code_key" ON "beneficiary_records"("citizen_id", "facility_code");

-- CreateIndex
CREATE UNIQUE INDEX "grievances_reference_key" ON "grievances"("reference");

-- CreateIndex
CREATE INDEX "grievances_status_updated_at_idx" ON "grievances"("status", "updated_at");

-- CreateIndex
CREATE INDEX "grievances_citizen_id_idx" ON "grievances"("citizen_id");

-- CreateIndex
CREATE UNIQUE INDEX "grievances_citizen_id_idempotency_key_key" ON "grievances"("citizen_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "grievance_events_grievance_id_created_at_idx" ON "grievance_events"("grievance_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "evidence_attachments_storage_name_key" ON "evidence_attachments"("storage_name");

-- CreateIndex
CREATE INDEX "evidence_attachments_grievance_id_idx" ON "evidence_attachments"("grievance_id");

-- CreateIndex
CREATE UNIQUE INDEX "admin_users_username_key" ON "admin_users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_user_id_idx" ON "admin_sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "inbound_events_wamid_key" ON "inbound_events"("wamid");

-- CreateIndex
CREATE INDEX "inbound_events_processing_received_at_idx" ON "inbound_events"("processing", "received_at");

-- CreateIndex
CREATE INDEX "outbound_messages_status_next_attempt_at_idx" ON "outbound_messages"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "notifications_citizen_id_created_at_idx" ON "notifications"("citizen_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_status_idx" ON "notifications"("status");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_receipts_provider_message_id_key" ON "delivery_receipts"("provider_message_id");

-- CreateIndex
CREATE INDEX "audit_events_created_at_idx" ON "audit_events"("created_at");

-- CreateIndex
CREATE INDEX "audit_events_entity_type_entity_id_idx" ON "audit_events"("entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_requests_reference_key" ON "support_requests"("reference");

-- CreateIndex
CREATE INDEX "support_requests_status_created_at_idx" ON "support_requests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_buckets_bucket_key_window_start_key" ON "rate_limit_buckets"("bucket_key", "window_start");

-- AddForeignKey
ALTER TABLE "demo_citizens" ADD CONSTRAINT "demo_citizens_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authorized_testers" ADD CONSTRAINT "authorized_testers_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gram_panchayats" ADD CONSTRAINT "gram_panchayats_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "blocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "villages" ADD CONSTRAINT "villages_gram_panchayat_id_fkey" FOREIGN KEY ("gram_panchayat_id") REFERENCES "gram_panchayats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_records" ADD CONSTRAINT "application_records_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_records" ADD CONSTRAINT "application_records_scheme_id_fkey" FOREIGN KEY ("scheme_id") REFERENCES "schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiary_records" ADD CONSTRAINT "beneficiary_records_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiary_records" ADD CONSTRAINT "beneficiary_records_facility_code_fkey" FOREIGN KEY ("facility_code") REFERENCES "facilities"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "authorities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievance_events" ADD CONSTRAINT "grievance_events_grievance_id_fkey" FOREIGN KEY ("grievance_id") REFERENCES "grievances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievance_events" ADD CONSTRAINT "grievance_events_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_attachments" ADD CONSTRAINT "evidence_attachments_grievance_id_fkey" FOREIGN KEY ("grievance_id") REFERENCES "grievances"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_attachments" ADD CONSTRAINT "evidence_attachments_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_citizen_id_fkey" FOREIGN KEY ("citizen_id") REFERENCES "demo_citizens"("id") ON DELETE SET NULL ON UPDATE CASCADE;
