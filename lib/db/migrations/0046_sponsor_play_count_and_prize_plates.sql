-- BidWar Migration 0046: Sponsor OBS Play Tracking & Pre-defined Auction Prize Plates
ALTER TABLE "cricket_sponsor_media_slots" ADD COLUMN IF NOT EXISTS "play_count" integer NOT NULL DEFAULT 0;
ALTER TABLE "cricket_sponsor_media_slots" ADD COLUMN IF NOT EXISTS "last_played_at" timestamptz;
ALTER TABLE "cricket_sponsor_media_slots" ADD COLUMN IF NOT EXISTS "last_counted_cue_id" text;

ALTER TABLE "tournaments" ADD COLUMN IF NOT EXISTS "prize_plates_json" jsonb;
