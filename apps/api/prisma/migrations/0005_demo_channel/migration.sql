-- Isolated browser demonstration channel. Identities are dch_* values, never WhatsApp numbers.

CREATE TABLE "demo_channels" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "wa_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "csrf_token_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "demo_channels_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "demo_channels_wa_id_key" ON "demo_channels"("wa_id");
CREATE UNIQUE INDEX "demo_channels_token_hash_key" ON "demo_channels"("token_hash");
CREATE INDEX "demo_channels_status_expires_at_idx" ON "demo_channels"("status", "expires_at");

CREATE TABLE "demo_turns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "channel_id" UUID NOT NULL,
    "client_message_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "demo_turns_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "demo_turns_channel_id_client_message_id_key" ON "demo_turns"("channel_id", "client_message_id");
ALTER TABLE "demo_turns" ADD CONSTRAINT "demo_turns_channel_id_fkey"
  FOREIGN KEY ("channel_id") REFERENCES "demo_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "demo_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "channel_id" UUID NOT NULL,
    "turn_id" UUID,
    "role" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "demo_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "demo_messages_channel_id_created_at_idx" ON "demo_messages"("channel_id", "created_at");
ALTER TABLE "demo_messages" ADD CONSTRAINT "demo_messages_channel_id_fkey"
  FOREIGN KEY ("channel_id") REFERENCES "demo_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "demo_messages" ADD CONSTRAINT "demo_messages_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "demo_turns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
