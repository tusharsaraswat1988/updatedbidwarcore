-- 0048_add_bid_idempotency_keys.sql
-- Idempotency key mechanism for durable bid submission recovery
-- Ensures that a repeated logical bid submission cannot create two accepted bids

CREATE TABLE IF NOT EXISTS bid_idempotency_keys (
  id SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL,
  team_id INTEGER NOT NULL,
  idempotency_key UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'committed', 'rolled_back')),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),

  CONSTRAINT uq_bid_idempotency_key UNIQUE (tournament_id, team_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_bid_idempotency_tournament ON bid_idempotency_keys (tournament_id);
CREATE INDEX IF NOT EXISTS idx_bid_idempotency_team ON bid_idempotency_keys (team_id);
CREATE INDEX IF NOT EXISTS idx_bid_idempotency_status ON bid_idempotency_keys (status);

COMMENT ON TABLE bid_idempotency_keys IS 'Durable idempotency key storage for bid submissions. Each logical bid request is bound to a unique idempotency key scoped to tournament and authenticated team.';
