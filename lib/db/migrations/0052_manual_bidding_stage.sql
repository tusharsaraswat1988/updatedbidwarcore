-- 0052_manual_bidding_stage.sql
-- Adds two-stage live manual bidding state on auction_sessions and a private
-- audit/idempotency ledger (auction_manual_bid_entries) for Stage 1 bids & corrections.

ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS manual_bidding_stage TEXT;
ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS manual_bid_round_id TEXT;

CREATE TABLE IF NOT EXISTS auction_manual_bid_entries (
  id SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL,
  round_id TEXT NOT NULL,
  sequence_no INTEGER NOT NULL,
  client_request_id TEXT,
  action TEXT NOT NULL,
  amount INTEGER NOT NULL,
  previous_amount INTEGER,
  reason TEXT,
  operator_actor_id TEXT,
  operator_actor_label TEXT,
  resulting_revision INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_manual_bid_entries_client_request
  ON auction_manual_bid_entries (tournament_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_manual_bid_entries_round
  ON auction_manual_bid_entries (tournament_id, player_id, round_id, sequence_no);
