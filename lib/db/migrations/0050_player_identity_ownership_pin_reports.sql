-- 0050: Player Identity Ownership, 4-Digit PIN Lockout, and Identity Reports

CREATE UNIQUE INDEX IF NOT EXISTS uq_members_verified_mobile
  ON members (primary_mobile)
  WHERE is_mobile_verified = true AND primary_mobile IS NOT NULL;

ALTER TABLE member_auth_identities
  ADD COLUMN IF NOT EXISTS failed_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

ALTER TABLE global_players
  ADD COLUMN IF NOT EXISTS ownership_status text NOT NULL DEFAULT 'unclaimed',
  ADD COLUMN IF NOT EXISTS owner_member_id text,
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE INDEX IF NOT EXISTS ix_gp_ownership_status
  ON global_players (ownership_status);

CREATE UNIQUE INDEX IF NOT EXISTS uq_gp_owner_member_id
  ON global_players (owner_member_id)
  WHERE owner_member_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS player_identity_reports (
  id serial PRIMARY KEY,
  report_code text NOT NULL,
  reporter_actor_type text NOT NULL,
  reporter_member_id text,
  reporter_organizer_id integer,
  reporter_ip text,
  tournament_id integer,
  player_id integer,
  global_player_id text,
  target_member_id text,
  submitted_mobile text,
  issue_category text NOT NULL,
  description text NOT NULL,
  supporting_info text,
  status text NOT NULL DEFAULT 'pending',
  assigned_admin_id text,
  admin_notes text,
  resolution_summary text,
  resolution_history_json jsonb,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pir_report_code
  ON player_identity_reports (report_code);
CREATE INDEX IF NOT EXISTS ix_pir_status
  ON player_identity_reports (status);
CREATE INDEX IF NOT EXISTS ix_pir_tournament_id
  ON player_identity_reports (tournament_id);
CREATE INDEX IF NOT EXISTS ix_pir_global_player_id
  ON player_identity_reports (global_player_id);
CREATE INDEX IF NOT EXISTS ix_pir_submitted_mobile
  ON player_identity_reports (submitted_mobile);
CREATE INDEX IF NOT EXISTS ix_pir_created_at
  ON player_identity_reports (created_at);
