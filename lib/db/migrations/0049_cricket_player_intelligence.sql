-- 0049_cricket_player_intelligence.sql
-- Non-destructive schema upgrade for Cricket Player Intelligence & Admin Configuration.
-- Preserves all historical player records; missing capabilities remain NULL (Unknown).

-- 1. Extend players table with independent capability flags & structured cricket attributes
ALTER TABLE players ADD COLUMN IF NOT EXISTS can_bat BOOLEAN;
ALTER TABLE players ADD COLUMN IF NOT EXISTS can_bowl BOOLEAN;
ALTER TABLE players ADD COLUMN IF NOT EXISTS can_keep BOOLEAN;
ALTER TABLE players ADD COLUMN IF NOT EXISTS batting_hand TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS batting_specialization TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS bowling_arm TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS bowling_specialization TEXT;

-- 2. Extend sport_roles with immutable role_key so display labels can be edited safely
ALTER TABLE sport_roles ADD COLUMN IF NOT EXISTS role_key TEXT;

-- 3. Extend role_spec_groups to support capability-scoped attributes
ALTER TABLE role_spec_groups ALTER COLUMN role_id DROP NOT NULL;
ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS sport_id INTEGER;
ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS capability_key TEXT;
ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS field_key TEXT;
ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS visible BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS ix_role_spec_groups_sport_cap ON role_spec_groups (sport_id, capability_key);

-- 4. Independent player capabilities per sport
CREATE TABLE IF NOT EXISTS sport_capabilities (
  id SERIAL PRIMARY KEY,
  sport_id INTEGER NOT NULL,
  capability_key TEXT NOT NULL,
  label TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sport_capabilities_sport_key ON sport_capabilities (sport_id, capability_key);
CREATE INDEX IF NOT EXISTS ix_sport_capabilities_sport_id ON sport_capabilities (sport_id);

-- 5. Role-to-capability defaults
CREATE TABLE IF NOT EXISTS role_capability_defaults (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL,
  capability_key TEXT NOT NULL,
  default_enabled BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_role_cap_defaults_role_key ON role_capability_defaults (role_id, capability_key);
CREATE INDEX IF NOT EXISTS ix_role_cap_defaults_role_id ON role_capability_defaults (role_id);

-- 6. Sport field configuration (Visible / Hidden / Optional / Required)
CREATE TABLE IF NOT EXISTS sport_field_configs (
  id SERIAL PRIMARY KEY,
  sport_id INTEGER NOT NULL,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  capability_key TEXT,
  visible BOOLEAN NOT NULL DEFAULT TRUE,
  required BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sport_field_configs_sport_key ON sport_field_configs (sport_id, field_key);
CREATE INDEX IF NOT EXISTS ix_sport_field_configs_sport_id ON sport_field_configs (sport_id);
