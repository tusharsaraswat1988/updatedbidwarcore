-- BidWar Migration 0047: Web Chat ("Talk to us !") Lead Sessions, Messages & Admin WhatsApp Summary Toggle

CREATE TABLE IF NOT EXISTS "web_chat_sessions" (
  "id" serial PRIMARY KEY NOT NULL,
  "session_token" text NOT NULL UNIQUE,
  "visitor_name" text,
  "visitor_city" text,
  "visitor_phone" text,
  "language" text NOT NULL DEFAULT 'hinglish',
  "explored_topics" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "lead_temperature" text NOT NULL DEFAULT 'explorer',
  "status" text NOT NULL DEFAULT 'active',
  "summary_text" text,
  "admin_notes" text,
  "whatsapp_pushed_at" timestamptz,
  "whatsapp_push_status" text NOT NULL DEFAULT 'pending',
  "whatsapp_push_error" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "last_activity_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "ix_web_chat_sessions_status" ON "web_chat_sessions" ("status");
CREATE INDEX IF NOT EXISTS "ix_web_chat_sessions_temperature" ON "web_chat_sessions" ("lead_temperature");
CREATE INDEX IF NOT EXISTS "ix_web_chat_sessions_last_activity" ON "web_chat_sessions" ("last_activity_at");
CREATE INDEX IF NOT EXISTS "ix_web_chat_sessions_created_at" ON "web_chat_sessions" ("created_at");

CREATE TABLE IF NOT EXISTS "web_chat_messages" (
  "id" serial PRIMARY KEY NOT NULL,
  "session_id" integer NOT NULL REFERENCES "web_chat_sessions"("id") ON DELETE CASCADE,
  "sender" text NOT NULL,
  "message_type" text NOT NULL DEFAULT 'text',
  "content" text NOT NULL,
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "ix_web_chat_messages_session_id" ON "web_chat_messages" ("session_id", "id");

ALTER TABLE "admin_notification_settings"
  ADD COLUMN IF NOT EXISTS "whatsapp_lead_summary_enabled" boolean NOT NULL DEFAULT true;
