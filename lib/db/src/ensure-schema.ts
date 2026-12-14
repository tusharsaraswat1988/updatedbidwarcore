import type pg from "pg";
import { recordSystemDMetrics } from "./boot-metrics";
import { resolveDatabaseUrl } from "./database-url";
import {
  resolveEffectiveAutoHeal,
  resolveEnvironment,
  runSchemaGovernance,
} from "./schema-governance/index.js";
import { runVersionedMigrations } from "./migrator.js";
import {
  assertEnvironmentDatabaseIsolation,
  classifyDatabaseRole,
  gateAutoHealForDatabase,
} from "./schema-governance/database-identity.js";
import {
  resolveSchemaBootTimeoutMs,
  withTimeout,
  type DbQueryable,
} from "./schema-governance/timeouts.js";

/**
 * Boot schema orchestration.
 *
 * Order: validate/heal schema → then callers may start the HTTP server.
 * Never bind PORT before this completes successfully.
 *
 * Environment selection (simple, required):
 * 1. BIDWAR_ENV=local|staging|production (required — fail if missing)
 * 2. DATABASE_URL from Render / .env
 * 3. Optional NEON_*_HOST_ALLOWLIST safety guard
 *
 * - local / staging: auto-heal
 * - production: validate-only
 *
 * Hang guardrails: SCHEMA_BOOT_TIMEOUT_MS + per-session lock/statement timeouts.
 */
export async function ensureCoreSchema(pool: pg.Pool): Promise<void> {
  const timeoutMs = resolveSchemaBootTimeoutMs();
  const startedAt = Date.now();

  await withTimeout(
    runEnsureCoreSchemaWithClient(pool),
    timeoutMs,
    `[schema] bootstrap timed out after ${timeoutMs}ms. ` +
      `Check DATABASE_URL / Neon wake, lock contention, and SCHEMA_BOOT_TIMEOUT_MS. ` +
      `Refusing to start HTTP server.`,
  );

  console.info(`[schema] bootstrap finished in ${Date.now() - startedAt}ms`);
}

async function runEnsureCoreSchemaWithClient(pool: pg.Pool): Promise<void> {
  const startedAt = Date.now();
  const databaseUrl = resolveDatabaseUrl();
  const environment = resolveEnvironment();
  assertEnvironmentDatabaseIsolation(environment, databaseUrl);

  const desiredHeal = resolveEffectiveAutoHeal(undefined, databaseUrl);
  // Belt-and-suspenders: never run legacy DDL against production Neon.
  const autoHeal = gateAutoHealForDatabase(desiredHeal, databaseUrl);

  console.info("[schema] boot policy", {
    environment,
    databaseRole: classifyDatabaseRole(databaseUrl),
    autoHealEnabled: autoHeal,
  });

  const connectTimeoutMs = pool.options.connectionTimeoutMillis || 20_000;
  const client = await withTimeout(
    pool.connect(),
    connectTimeoutMs + 1_000,
    `[schema] timed out acquiring a DB connection after ${connectTimeoutMs}ms. Refusing to start HTTP server.`,
  );

  let success = false;
  let errorMessage: string | undefined;
  let executedQueryCount = 0;

  try {
    await client.query(`SET lock_timeout = '15s'`);
    await client.query(`SET statement_timeout = '30s'`);

    // Canonical versioned migrations: execute pending versioned migrations across all environments (including production)
    let migResult = { appliedCount: 0, alreadyAppliedCount: 0, appliedFiles: [] as string[] };
    try {
      migResult = await runVersionedMigrations(client, {
        log: (msg) => console.info(`[schema] ${msg}`),
      });
      console.info("[schema] versioned migrations result:", {
        applied: migResult.appliedCount,
        alreadyApplied: migResult.alreadyAppliedCount,
        files: migResult.appliedFiles,
      });
      executedQueryCount += migResult.appliedCount;
    } catch (migErr) {
      console.error("[schema] versioned migrations execution error:", {
        message: migErr instanceof Error ? migErr.message : String(migErr),
        code: (migErr as { code?: string })?.code,
      });
      if (environment === "production" || !autoHeal) {
        throw migErr;
      }
    }

    // Idempotent safe additive bootstrap: ensures all IF NOT EXISTS tables and columns are created (local/staging only)
    // Only run if legacy bootstrap is explicitly requested or on fresh DB with no applied migrations
    const forceLegacyBootstrap = process.env.ENABLE_LEGACY_BOOTSTRAP_DDL === "true";
    if (autoHeal && (forceLegacyBootstrap || migResult.alreadyAppliedCount === 0)) {
      await runLegacyBootstrapDdl(client);
    }

    // Fast-path for warm boots: if all versioned migrations are already applied and no new migrations ran,
    // skip expensive information_schema live introspection (tables/columns/indexes) unless forced.
    const forceIntrospection = process.env.FORCE_SCHEMA_INTROSPECTION === "true";
    const isWarmBoot = migResult.alreadyAppliedCount > 0 && migResult.appliedCount === 0 && !forceIntrospection && !autoHeal;

    if (isWarmBoot) {
      console.info("[schema-governance] schema OK (warm boot: all " + migResult.alreadyAppliedCount + " versioned migrations verified, skipping live introspection)", {
        environment,
        databaseRole: classifyDatabaseRole(databaseUrl),
        migrationsVerified: migResult.alreadyAppliedCount,
      });
    } else {
      executedQueryCount += 3;
      await runSchemaGovernance(client, {
        autoHeal,
        environment,
        databaseUrl,
        log: (msg, extra) => {
          if (extra) console.info(msg, extra);
          else console.info(msg);
        },
      });
    }

    success = true;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    try {
      await client.query("RESET lock_timeout");
      await client.query("RESET statement_timeout");
    } catch {
      // ignore — connection may already be broken
    }
    client.release();

    recordSystemDMetrics({
      executionTimeMs: Date.now() - startedAt,
      queryCount: executedQueryCount,
      success,
      failure: !success,
      errorMessage,
    });
  }
}

/**
 * Legacy System D bootstrap (idempotent CREATE/ALTER IF NOT EXISTS).
 * Used only when auto-heal is enabled (empty DB / local / staging).
 * Do not call this on production boot — production uses versioned migrations.
 */
async function runLegacyBootstrapDdl(db: DbQueryable): Promise<void> {
  const startedAt = Date.now();
  let queryCount = 0;
  let success = false;
  let errorMessage: string | undefined;

  /** Metrics wrapper — identical SQL passed through to db.query. */
  const q = (sql: string) => {
    queryCount += 1;
    return db.query(sql);
  };

  try {
    await q(`
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS enable_registration_payment boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_fee integer;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS upi_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS payment_verification_method text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS payment_collection_mode text NOT NULL DEFAULT 'manual_verification';
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS enable_registration_declaration boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_declaration_text text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bid_value_mode text NOT NULL DEFAULT 'system';
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bid_value_options text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS auto_approve_withdrawn_re_registration boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bid_extension_enabled boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bid_extension_threshold_seconds integer NOT NULL DEFAULT 3;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bid_extension_seconds integer NOT NULL DEFAULT 5;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS cheer_heat_meter_enabled boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS cheer_fan_battle_enabled boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS local_mode_enabled boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS export_token text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS export_token_expires_at timestamptz;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS export_token_synced_at timestamptz;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS export_token_last_mirror_at timestamptz;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS features_json jsonb;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS auction_enabled boolean NOT NULL DEFAULT true;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scoring_enabled boolean NOT NULL DEFAULT false;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scoring_phase text NOT NULL DEFAULT 'disabled';
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scoring_pin text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scoring_settings_json jsonb;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS variant_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS competition_type_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS rule_profile_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS rule_profile_version text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS presentation_profile_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS presentation_profile_version text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_mode_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS player_registration_mode text NOT NULL DEFAULT 'auction';
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_category_mode text NOT NULL DEFAULT 'hidden';
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS coach_name text;
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS coach_mobile text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS team_formation_strategy_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS squad_rules_json jsonb;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS rule_overrides_json jsonb;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS participant_constraints_json jsonb;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS business_stage_id text;

    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS whatsapp_consent boolean NOT NULL DEFAULT false;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS whatsapp_consent_at timestamptz;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS whatsapp_consent_method text;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS whatsapp_consent_ip text;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS photo_url text;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;
  `);

  await q(`
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS random_draw_queue TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS obs_context_json TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS re_auction_strategy_json TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS display_countdown TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS last_purse_booster_json TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS last_led_toast_json TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS last_outcome TEXT;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE auction_sessions ADD COLUMN IF NOT EXISTS current_player_started_at TIMESTAMPTZ;
    ALTER TABLE auction_player_events ADD COLUMN IF NOT EXISTS is_superseded BOOLEAN NOT NULL DEFAULT false;
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS branding_assets (
      id SERIAL PRIMARY KEY,
      asset_type TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_name TEXT,
      mime_type TEXT,
      width INTEGER,
      height INTEGER,
      file_size INTEGER,
      version INTEGER NOT NULL DEFAULT 1,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS branding_assets_asset_type_active_idx
      ON branding_assets (asset_type);
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS intelligence_archives (
      id SERIAL PRIMARY KEY,
      source_tournament_id INTEGER NOT NULL,
      tournament_name TEXT NOT NULL,
      tournament_sport TEXT NOT NULL DEFAULT 'cricket',
      organizer_id INTEGER,
      archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      bid_event_count INTEGER NOT NULL DEFAULT 0,
      player_event_count INTEGER NOT NULL DEFAULT 0,
      timer_event_count INTEGER NOT NULL DEFAULT 0,
      metadata_json JSONB
    );
    CREATE TABLE IF NOT EXISTS intelligence_archive_bid_events (
      id SERIAL PRIMARY KEY,
      archive_id INTEGER NOT NULL REFERENCES intelligence_archives(id) ON DELETE CASCADE,
      source_tournament_id INTEGER NOT NULL,
      source_event_id INTEGER,
      tournament_name TEXT NOT NULL,
      tournament_sport TEXT NOT NULL,
      player_id INTEGER NOT NULL,
      global_player_id TEXT,
      team_id INTEGER NOT NULL,
      team_name TEXT,
      team_short_code TEXT,
      sport TEXT NOT NULL,
      bid_amount INTEGER NOT NULL,
      previous_bid_amount INTEGER,
      bid_increment INTEGER NOT NULL,
      bid_sequence_number INTEGER NOT NULL,
      milliseconds_since_last_bid INTEGER,
      timer_remaining_seconds INTEGER,
      is_manual_bid BOOLEAN NOT NULL DEFAULT false,
      became_leader BOOLEAN NOT NULL DEFAULT true,
      timestamp TIMESTAMPTZ NOT NULL
    );
    CREATE TABLE IF NOT EXISTS intelligence_archive_player_events (
      id SERIAL PRIMARY KEY,
      archive_id INTEGER NOT NULL REFERENCES intelligence_archives(id) ON DELETE CASCADE,
      source_tournament_id INTEGER NOT NULL,
      source_event_id INTEGER,
      tournament_name TEXT NOT NULL,
      tournament_sport TEXT NOT NULL,
      player_id INTEGER NOT NULL,
      global_player_id TEXT,
      category_id INTEGER,
      category_name TEXT,
      sport TEXT NOT NULL,
      player_name TEXT NOT NULL,
      player_role TEXT,
      player_age INTEGER,
      player_city TEXT,
      player_snapshot_json TEXT,
      base_price INTEGER,
      outcome TEXT NOT NULL,
      auction_started_at TIMESTAMPTZ,
      auction_ended_at TIMESTAMPTZ,
      final_amount INTEGER,
      sold_to_team_id INTEGER,
      sold_to_team_name TEXT,
      total_bids_received INTEGER,
      interested_teams_count INTEGER,
      auction_duration_seconds INTEGER,
      average_secs_between_bids INTEGER,
      timestamp TIMESTAMPTZ NOT NULL
    );
    CREATE TABLE IF NOT EXISTS intelligence_archive_timer_events (
      id SERIAL PRIMARY KEY,
      archive_id INTEGER NOT NULL REFERENCES intelligence_archives(id) ON DELETE CASCADE,
      source_tournament_id INTEGER NOT NULL,
      source_event_id INTEGER,
      tournament_name TEXT NOT NULL,
      tournament_sport TEXT NOT NULL,
      player_id INTEGER,
      action TEXT NOT NULL,
      timer_type TEXT,
      timer_seconds INTEGER,
      triggered_by TEXT NOT NULL,
      timestamp TIMESTAMPTZ NOT NULL
    );
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS communication_assets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      asset_key TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      content TEXT NOT NULL,
      mime_type TEXT,
      description TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_communication_assets_asset_key ON communication_assets (asset_key);

    CREATE TABLE IF NOT EXISTS communication_templates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      internal_key TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT '',
      html_body TEXT NOT NULL DEFAULT '',
      header_image_asset_id UUID,
      footer_html TEXT,
      signature_html TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      auto_send BOOLEAN NOT NULL DEFAULT TRUE,
      is_draft BOOLEAN NOT NULL DEFAULT FALSE,
      is_archived BOOLEAN NOT NULL DEFAULT FALSE,
      current_version INTEGER NOT NULL DEFAULT 1,
      event_type TEXT,
      created_by TEXT,
      updated_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_communication_templates_internal_key ON communication_templates (internal_key);

    CREATE TABLE IF NOT EXISTS communication_template_versions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      template_id UUID NOT NULL,
      version_number INTEGER NOT NULL,
      subject TEXT NOT NULL,
      html_body TEXT NOT NULL,
      header_image_asset_id UUID,
      footer_html TEXT,
      signature_html TEXT,
      change_note TEXT,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_communication_template_versions_tpl_ver
      ON communication_template_versions (template_id, version_number);

    CREATE TABLE IF NOT EXISTS communication_jobs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      channel TEXT NOT NULL DEFAULT 'email',
      template_id UUID,
      template_version_id UUID,
      template_internal_key TEXT,
      tournament_id INTEGER,
      triggered_by_event TEXT,
      entity_type TEXT,
      entity_id INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      pending_reason TEXT,
      subject TEXT,
      html_body TEXT,
      merge_data JSONB NOT NULL DEFAULT '{}',
      idempotency_key TEXT NOT NULL,
      parent_job_id UUID,
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 5,
      next_retry_at TIMESTAMPTZ,
      sent_by TEXT NOT NULL DEFAULT 'system',
      created_by_admin TEXT,
      provider_message_id TEXT,
      error_message TEXT,
      bulk_campaign_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      queued_at TIMESTAMPTZ,
      sent_at TIMESTAMPTZ,
      delivered_at TIMESTAMPTZ,
      opened_at TIMESTAMPTZ,
      clicked_at TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_communication_jobs_idempotency_key ON communication_jobs (idempotency_key);
    CREATE INDEX IF NOT EXISTS ix_communication_jobs_status ON communication_jobs (status);
    CREATE INDEX IF NOT EXISTS ix_communication_jobs_tournament_id ON communication_jobs (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_communication_jobs_created_at ON communication_jobs (created_at);

    CREATE TABLE IF NOT EXISTS communication_job_recipients (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      job_id UUID NOT NULL,
      recipient_name TEXT,
      recipient_email TEXT,
      recipient_phone TEXT,
      recipient_role TEXT,
      is_primary BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_communication_job_recipients_job_id ON communication_job_recipients (job_id);
    CREATE INDEX IF NOT EXISTS ix_communication_job_recipients_email ON communication_job_recipients (recipient_email);

    CREATE TABLE IF NOT EXISTS communication_logs (
      id SERIAL PRIMARY KEY,
      job_id UUID,
      template_id UUID,
      template_version_id UUID,
      action TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      channel TEXT NOT NULL DEFAULT 'email',
      recipient_name TEXT,
      recipient_email TEXT,
      created_by TEXT,
      triggered_by TEXT,
      ip_address TEXT,
      metadata JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_communication_logs_job_id ON communication_logs (job_id);
    CREATE INDEX IF NOT EXISTS ix_communication_logs_created_at ON communication_logs (created_at);

    CREATE TABLE IF NOT EXISTS communication_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL DEFAULT '{}',
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await q(`
    ALTER TABLE players ADD COLUMN IF NOT EXISTS photo_public_id text;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS payment_screenshot_public_id text;
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS logo_public_id text;
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS owner_photo_public_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS logo_public_id text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS main_banner_public_id text;
    -- P0 2026-07-13: Drizzle maps tournaments.city; missing column breaks SELECT * / Google login.
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS city text;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS season text;
    ALTER TABLE organizers ADD COLUMN IF NOT EXISTS photo_public_id text;
    ALTER TABLE global_players ADD COLUMN IF NOT EXISTS photo_public_id text;
    ALTER TABLE badminton_players ADD COLUMN IF NOT EXISTS photo_public_id text;
    ALTER TABLE badminton_players ADD COLUMN IF NOT EXISTS flag_public_id text;
    ALTER TABLE branding_assets ADD COLUMN IF NOT EXISTS file_public_id text;
    ALTER TABLE branding_assets ADD COLUMN IF NOT EXISTS metadata_json jsonb;
    ALTER TABLE showcase_events ADD COLUMN IF NOT EXISTS image_public_id text;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS photo_override_public_id text;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS sub_category text;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS auction_batch text;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS rating integer;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS priority integer;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS remarks text;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS is_wildcard boolean NOT NULL DEFAULT false;
    ALTER TABLE tournament_player_profiles ADD COLUMN IF NOT EXISTS auction_data_json jsonb;
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS bulk_import_jobs (
      id SERIAL PRIMARY KEY,
      tournament_id INTEGER NOT NULL,
      module_type TEXT NOT NULL DEFAULT 'auction_data',
      uploaded_by TEXT NOT NULL,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      file_name TEXT,
      ip_address TEXT,
      browser TEXT,
      processing_time_ms INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      total_rows INTEGER NOT NULL DEFAULT 0,
      updated_rows INTEGER NOT NULL DEFAULT 0,
      failed_rows INTEGER NOT NULL DEFAULT 0,
      skipped_rows INTEGER NOT NULL DEFAULT 0,
      preview_json JSONB,
      error_report_json JSONB,
      rolled_back_at TIMESTAMPTZ,
      rolled_back_by TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_bulk_import_jobs_tournament
      ON bulk_import_jobs (tournament_id, uploaded_at);
    CREATE INDEX IF NOT EXISTS ix_bulk_import_jobs_module
      ON bulk_import_jobs (module_type, uploaded_at);

    CREATE TABLE IF NOT EXISTS bulk_import_job_items (
      id BIGSERIAL PRIMARY KEY,
      job_id INTEGER NOT NULL,
      player_id INTEGER,
      field_name TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      error_message TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_bulk_import_job_items_job ON bulk_import_job_items (job_id);
    CREATE INDEX IF NOT EXISTS ix_bulk_import_job_items_player ON bulk_import_job_items (player_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGSERIAL PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      field_name TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      action TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ip_address TEXT,
      user_agent TEXT,
      job_id INTEGER,
      tournament_id INTEGER
    );
    CREATE INDEX IF NOT EXISTS ix_audit_logs_entity
      ON audit_logs (entity_type, entity_id, performed_at);
    CREATE INDEX IF NOT EXISTS ix_audit_logs_job ON audit_logs (job_id);
    ALTER TABLE bulk_import_jobs ADD COLUMN IF NOT EXISTS import_mode text;
    ALTER TABLE bulk_import_jobs ADD COLUMN IF NOT EXISTS source_type text DEFAULT 'excel';
    ALTER TABLE bulk_import_jobs ADD COLUMN IF NOT EXISTS google_sheet_url text;
    ALTER TABLE bulk_import_jobs ADD COLUMN IF NOT EXISTS workbook_version_id integer;

    CREATE TABLE IF NOT EXISTS competition_configuration_history (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      version integer NOT NULL DEFAULT 1,
      payload_json jsonb NOT NULL,
      checksum text,
      frozen_by text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_competition_configuration_history_tournament_version
      ON competition_configuration_history (tournament_id, version);

    ALTER TABLE teams ADD COLUMN IF NOT EXISTS team_type_id text DEFAULT 'competitive';
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS display_name text;
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS secondary_color text;
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS visibility text DEFAULT 'tournament';
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS theme_json jsonb;
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS lifecycle_status text DEFAULT 'draft';
    ALTER TABLE teams ADD COLUMN IF NOT EXISTS configuration_locked boolean NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS team_configuration_history (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      team_id integer NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      version integer NOT NULL DEFAULT 1,
      payload_json jsonb NOT NULL,
      checksum text,
      frozen_by text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_team_configuration_history_team_version
      ON team_configuration_history (team_id, version);

    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS match_type_id text DEFAULT 'league';
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS display_name text;
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS surface text;
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS visibility text DEFAULT 'tournament';
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS branding_json jsonb;
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS lifecycle_status text DEFAULT 'draft';
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS configuration_locked boolean NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS match_configuration_history (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      match_id integer NOT NULL REFERENCES scoring_matches(id) ON DELETE CASCADE,
      version integer NOT NULL DEFAULT 1,
      payload_json jsonb NOT NULL,
      checksum text,
      frozen_by text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_match_configuration_history_match_version
      ON match_configuration_history (match_id, version);

    ALTER TABLE badminton_draws ADD COLUMN IF NOT EXISTS fixture_type_id text;
    ALTER TABLE badminton_draws ADD COLUMN IF NOT EXISTS lifecycle_status text DEFAULT 'draft';
    ALTER TABLE badminton_draws ADD COLUMN IF NOT EXISTS configuration_locked boolean NOT NULL DEFAULT false;

    ALTER TABLE scoring_draws ADD COLUMN IF NOT EXISTS fixture_type_id text;
    ALTER TABLE scoring_draws ADD COLUMN IF NOT EXISTS lifecycle_status text DEFAULT 'draft';
    ALTER TABLE scoring_draws ADD COLUMN IF NOT EXISTS configuration_locked boolean NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS fixture_configuration_history (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      fixture_key text NOT NULL,
      source text NOT NULL,
      source_id integer NOT NULL,
      version integer NOT NULL DEFAULT 1,
      payload_json jsonb NOT NULL,
      checksum text,
      frozen_by text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_fixture_configuration_history_key_version
      ON fixture_configuration_history (fixture_key, version);

    ALTER TABLE badminton_draws ADD COLUMN IF NOT EXISTS scheduling_strategy_id text;
    ALTER TABLE badminton_draws ADD COLUMN IF NOT EXISTS scheduling_lifecycle_status text DEFAULT 'draft';
    ALTER TABLE badminton_draws ADD COLUMN IF NOT EXISTS scheduling_configuration_locked boolean NOT NULL DEFAULT false;

    ALTER TABLE scoring_draws ADD COLUMN IF NOT EXISTS scheduling_strategy_id text;
    ALTER TABLE scoring_draws ADD COLUMN IF NOT EXISTS scheduling_lifecycle_status text DEFAULT 'draft';
    ALTER TABLE scoring_draws ADD COLUMN IF NOT EXISTS scheduling_configuration_locked boolean NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS scheduling_configuration_history (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      scheduling_key text NOT NULL,
      source text NOT NULL,
      source_id integer NOT NULL,
      version integer NOT NULL DEFAULT 1,
      payload_json jsonb NOT NULL,
      checksum text,
      frozen_by text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_scheduling_configuration_history_key_version
      ON scheduling_configuration_history (scheduling_key, version);

    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS execution_phase text DEFAULT 'preparing';
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS current_runtime_version integer;
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS runtime_prep_metadata_json jsonb;
    ALTER TABLE scoring_matches ADD COLUMN IF NOT EXISTS rule_preset_id integer;
    ALTER TABLE scoring_fixtures ADD COLUMN IF NOT EXISTS rule_preset_id integer;

    CREATE TABLE IF NOT EXISTS cricket_rule_presets (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      name text NOT NULL,
      description text,
      variant_id text NOT NULL DEFAULT 'cricket.box',
      rule_profile_id text NOT NULL DEFAULT 'cricket.box.corporate_standard',
      rule_profile_version text NOT NULL DEFAULT '1.0.0',
      rule_overrides_json jsonb,
      squad_rules_json jsonb,
      is_default boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS ix_cricket_rule_presets_tournament_id
      ON cricket_rule_presets (tournament_id);

    CREATE TABLE IF NOT EXISTS cricket_broadcast_message_templates (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      name text NOT NULL,
      details text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS ix_cricket_broadcast_message_templates_tournament_id
      ON cricket_broadcast_message_templates (tournament_id);

    CREATE TABLE IF NOT EXISTS runtime_match_history (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      match_id integer NOT NULL REFERENCES scoring_matches(id) ON DELETE CASCADE,
      operation text NOT NULL,
      snapshot_version integer,
      execution_phase text,
      actor text,
      reason text,
      payload_json jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS ix_runtime_match_history_match_id
      ON runtime_match_history (match_id);
    CREATE INDEX IF NOT EXISTS ix_runtime_match_history_match_created
      ON runtime_match_history (match_id, created_at);

    CREATE TABLE IF NOT EXISTS workbook_versions (
      id SERIAL PRIMARY KEY,
      tournament_id INTEGER NOT NULL,
      job_id INTEGER,
      version_label TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      snapshot_meta JSONB,
      rolled_back_at TIMESTAMPTZ,
      rolled_back_by TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_workbook_versions_tournament
      ON workbook_versions (tournament_id, created_at);

    ALTER TABLE workbook_versions ADD COLUMN IF NOT EXISTS version_notes text;
    ALTER TABLE workbook_versions ADD COLUMN IF NOT EXISTS manifest_snapshot jsonb;

    CREATE TABLE IF NOT EXISTS workbook_mapping_profiles (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      organizer_id INTEGER,
      tournament_id INTEGER,
      source_label TEXT,
      sport TEXT,
      fields_json JSONB NOT NULL DEFAULT '[]',
      created_by TEXT NOT NULL DEFAULT 'system',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMPTZ,
      use_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS ix_workbook_mapping_profiles_tournament
      ON workbook_mapping_profiles (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_workbook_mapping_profiles_organizer
      ON workbook_mapping_profiles (organizer_id);

    CREATE TABLE IF NOT EXISTS bulk_import_photo_items (
      id BIGSERIAL PRIMARY KEY,
      job_id INTEGER NOT NULL,
      tournament_id INTEGER NOT NULL,
      player_id INTEGER,
      player_name TEXT,
      sheet_row INTEGER,
      source_url TEXT NOT NULL,
      source_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      validation_status TEXT,
      stored_url TEXT,
      public_id TEXT,
      failure_reason TEXT,
      reused_from_item_id INTEGER,
      uploaded_by TEXT NOT NULL,
      processed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_bulk_import_photo_items_job
      ON bulk_import_photo_items (job_id);
    CREATE INDEX IF NOT EXISTS ix_bulk_import_photo_items_tournament
      ON bulk_import_photo_items (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_bulk_import_photo_items_source_key
      ON bulk_import_photo_items (tournament_id, source_key);
    CREATE INDEX IF NOT EXISTS ix_bulk_import_photo_items_status
      ON bulk_import_photo_items (job_id, status);

    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS source_type TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS drive_file_id TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_file_name TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_stored_url TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_public_id TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_width INTEGER;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_height INTEGER;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_bytes INTEGER;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS original_format TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS downloaded_at TIMESTAMPTZ;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS quality_warnings JSONB;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS skip_reason TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS reused_from_cache_id INTEGER;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS had_existing_photo INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS photo_import_mode TEXT;
    ALTER TABLE bulk_import_photo_items ADD COLUMN IF NOT EXISTS processing_version TEXT;

    ALTER TABLE players ADD COLUMN IF NOT EXISTS photo_original_url TEXT;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS photo_original_public_id TEXT;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS lower_size TEXT;

    CREATE TABLE IF NOT EXISTS photo_source_assets (
      id BIGSERIAL PRIMARY KEY,
      source_key TEXT NOT NULL,
      source_type TEXT NOT NULL,
      drive_file_id TEXT,
      checksum TEXT NOT NULL,
      original_source_url TEXT NOT NULL,
      original_file_name TEXT,
      original_url TEXT NOT NULL,
      original_public_id TEXT NOT NULL,
      original_width INTEGER,
      original_height INTEGER,
      original_bytes INTEGER,
      original_format TEXT,
      standard_url TEXT NOT NULL,
      standard_public_id TEXT NOT NULL,
      downloaded_at TIMESTAMPTZ NOT NULL,
      processing_version TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_photo_source_assets_source_key
      ON photo_source_assets (source_key);
    CREATE INDEX IF NOT EXISTS ix_photo_source_assets_checksum
      ON photo_source_assets (checksum);
    CREATE INDEX IF NOT EXISTS ix_photo_source_assets_drive_file_id
      ON photo_source_assets (drive_file_id);
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS owner_sessions (
      id TEXT PRIMARY KEY,
      tournament_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_owner_sessions_tournament_team
      ON owner_sessions (tournament_id, team_id);
    CREATE INDEX IF NOT EXISTS ix_owner_sessions_expires_at
      ON owner_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id SERIAL PRIMARY KEY,
      tournament_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
    ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS owner_session_id TEXT;
    ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS ix_push_subscriptions_tournament_id
      ON push_subscriptions (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_push_subscriptions_owner_session_id
      ON push_subscriptions (owner_session_id);
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS academy_categories (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_academy_categories_slug ON academy_categories (slug);
    CREATE INDEX IF NOT EXISTS ix_academy_categories_active ON academy_categories (active);
    CREATE INDEX IF NOT EXISTS ix_academy_categories_display_order ON academy_categories (display_order);

    CREATE TABLE IF NOT EXISTS academy_lessons (
      id SERIAL PRIMARY KEY,
      episode_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      slug TEXT NOT NULL,
      short_description TEXT,
      content TEXT,
      content_format TEXT NOT NULL DEFAULT 'plain',
      youtube_url TEXT,
      youtube_video_id TEXT,
      category_id INTEGER REFERENCES academy_categories(id),
      seo_title TEXT,
      seo_description TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_academy_lessons_slug ON academy_lessons (slug);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_academy_lessons_episode_number ON academy_lessons (episode_number);
    CREATE INDEX IF NOT EXISTS ix_academy_lessons_status ON academy_lessons (status);
    CREATE INDEX IF NOT EXISTS ix_academy_lessons_category_id ON academy_lessons (category_id);
    CREATE INDEX IF NOT EXISTS ix_academy_lessons_display_order ON academy_lessons (display_order);
    ALTER TABLE academy_lessons ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS scorer_accounts (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_login_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_scorer_accounts_mobile ON scorer_accounts (mobile);

    CREATE TABLE IF NOT EXISTS scorer_sessions (
      id TEXT PRIMARY KEY,
      scorer_id INTEGER NOT NULL,
      device_name TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS ix_scorer_sessions_scorer_id ON scorer_sessions (scorer_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_sessions_expires_at ON scorer_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS scorer_match_locks (
      match_id INTEGER PRIMARY KEY,
      scorer_id INTEGER NOT NULL,
      session_id TEXT NOT NULL,
      lease_id TEXT NOT NULL DEFAULT gen_random_uuid()::text,
      lease_version INTEGER NOT NULL DEFAULT 1,
      locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '180 seconds')
    );
    CREATE INDEX IF NOT EXISTS ix_scorer_match_locks_session_id ON scorer_match_locks (session_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_match_locks_last_heartbeat ON scorer_match_locks (last_heartbeat_at);
    CREATE INDEX IF NOT EXISTS ix_scorer_match_locks_lease_id ON scorer_match_locks (lease_id);

    ALTER TABLE scorer_match_locks ADD COLUMN IF NOT EXISTS lease_id TEXT;
    ALTER TABLE scorer_match_locks ADD COLUMN IF NOT EXISTS lease_version INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE scorer_match_locks ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
    UPDATE scorer_match_locks SET lease_id = gen_random_uuid()::text WHERE lease_id IS NULL;
    UPDATE scorer_match_locks SET expires_at = last_heartbeat_at + INTERVAL '180 seconds' WHERE expires_at IS NULL;

    CREATE TABLE IF NOT EXISTS scorer_audit_log (
      id SERIAL PRIMARY KEY,
      actor_type TEXT NOT NULL,
      actor_id TEXT,
      scorer_id INTEGER,
      session_id TEXT,
      tournament_id INTEGER,
      match_id INTEGER,
      sport TEXT,
      action TEXT NOT NULL,
      payload JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_scorer_audit_log_match_id ON scorer_audit_log (match_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_audit_log_tournament_id ON scorer_audit_log (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_audit_log_scorer_id ON scorer_audit_log (scorer_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_audit_log_created_at ON scorer_audit_log (created_at);
    CREATE INDEX IF NOT EXISTS ix_scorer_audit_log_action ON scorer_audit_log (action);

    CREATE TABLE IF NOT EXISTS scorer_tournament_assignments (
      id SERIAL PRIMARY KEY,
      scorer_id INTEGER NOT NULL,
      tournament_id INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_scorer_tournament_assignment
      ON scorer_tournament_assignments (scorer_id, tournament_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_tournament_assignments_tournament
      ON scorer_tournament_assignments (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_scorer_tournament_assignments_scorer
      ON scorer_tournament_assignments (scorer_id);

    ALTER TABLE badminton_match_details
      ADD COLUMN IF NOT EXISTS pre_match_toss_json JSONB;

    ALTER TABLE badminton_match_details
      ADD COLUMN IF NOT EXISTS master_stats_applied_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS clients (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      logo_url TEXT,
      logo_public_id TEXT,
      website_url TEXT,
      client_type TEXT NOT NULL DEFAULT 'brand',
      display_order INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_clients_active ON clients (active);
    CREATE INDEX IF NOT EXISTS ix_clients_display_order ON clients (display_order);

    -- Seed initial 8 clients if table is empty
    INSERT INTO clients (name, client_type, display_order, active)
    SELECT seed.name, seed.client_type, seed.display_order, true
    FROM (
      VALUES
        ('Vyapari Network', 'brand', 0),
        ('Rotary Shine', 'organisation', 1),
        ('SJMAA (St. John''s Marhauli Alumni Association)', 'organisation', 2),
        ('Lions Diamond Varanasi', 'organisation', 3),
        ('Heritage Hospitals', 'brand', 4),
        ('Good Morning', 'brand', 5),
        ('Live VNS Studio', 'brand', 6),
        ('KV Tech Media', 'brand', 7)
    ) AS seed(name, client_type, display_order)
    WHERE NOT EXISTS (SELECT 1 FROM clients LIMIT 1);

    -- Admin notifications resolution fields & tournament license requests
    ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS resolution_status text NOT NULL DEFAULT 'pending';
    ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
    ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS resolved_by text;
    ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS action_metadata jsonb;
    CREATE INDEX IF NOT EXISTS ix_admin_notifications_resolution_status ON admin_notifications (resolution_status);

    CREATE TABLE IF NOT EXISTS tournament_license_requests (
      id SERIAL PRIMARY KEY,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      organizer_id INTEGER REFERENCES organizers(id) ON DELETE CASCADE,
      requested_modules TEXT NOT NULL DEFAULT 'auction',
      status TEXT NOT NULL DEFAULT 'pending',
      organizer_mobile TEXT,
      notes TEXT,
      payment_verified BOOLEAN NOT NULL DEFAULT FALSE,
      payment_amount INTEGER,
      payment_mode TEXT,
      payment_ref TEXT,
      verified_by TEXT,
      verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE tournament_license_requests ALTER COLUMN organizer_id DROP NOT NULL;
    CREATE INDEX IF NOT EXISTS ix_tournament_license_requests_tournament_id ON tournament_license_requests (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_tournament_license_requests_organizer_id ON tournament_license_requests (organizer_id);
    CREATE INDEX IF NOT EXISTS ix_tournament_license_requests_status ON tournament_license_requests (status);
  `);

  await q(`
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      first_name TEXT,
      last_name TEXT,
      primary_mobile TEXT,
      primary_email TEXT,
      is_mobile_verified BOOLEAN NOT NULL DEFAULT FALSE,
      is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      dob TEXT,
      gender TEXT,
      country TEXT,
      state TEXT,
      city TEXT,
      avatar_url TEXT,
      avatar_public_id TEXT,
      account_status TEXT NOT NULL DEFAULT 'active',
      metadata_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_members_display_name ON members (display_name);
    CREATE INDEX IF NOT EXISTS ix_members_primary_mobile ON members (primary_mobile);
    CREATE INDEX IF NOT EXISTS ix_members_primary_email ON members (primary_email);
    CREATE INDEX IF NOT EXISTS ix_members_account_status ON members (account_status);

    CREATE TABLE IF NOT EXISTS member_roles (
      id SERIAL PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'global',
      tournament_id INTEGER REFERENCES tournaments(id) ON DELETE CASCADE,
      team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
      match_id INTEGER REFERENCES scoring_matches(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_member_roles_member_id ON member_roles (member_id);
    CREATE INDEX IF NOT EXISTS ix_member_roles_role ON member_roles (role);
    CREATE INDEX IF NOT EXISTS ix_member_roles_scope ON member_roles (scope);
    CREATE INDEX IF NOT EXISTS ix_member_roles_tournament_id ON member_roles (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_member_roles_team_id ON member_roles (team_id);
    CREATE INDEX IF NOT EXISTS ix_member_roles_match_id ON member_roles (match_id);

    CREATE TABLE IF NOT EXISTS member_sport_profiles (
      id SERIAL PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      sport_slug TEXT NOT NULL,
      primary_role TEXT,
      secondary_role TEXT,
      handedness TEXT,
      federation_code TEXT,
      profile_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_msp_member_sport ON member_sport_profiles (member_id, sport_slug);
    CREATE INDEX IF NOT EXISTS ix_msp_member_id ON member_sport_profiles (member_id);
    CREATE INDEX IF NOT EXISTS ix_msp_sport_slug ON member_sport_profiles (sport_slug);

    CREATE TABLE IF NOT EXISTS tournament_participations (
      id SERIAL PRIMARY KEY,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'player',
      status TEXT NOT NULL DEFAULT 'active',
      team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
      category_id INTEGER,
      display_name_override TEXT,
      initials TEXT,
      jersey_number TEXT,
      metadata_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_tp_tournament_member_role ON tournament_participations (tournament_id, member_id, role);
    CREATE INDEX IF NOT EXISTS ix_tp_tournament_id ON tournament_participations (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_tp_member_id ON tournament_participations (member_id);
    CREATE INDEX IF NOT EXISTS ix_tp_team_id ON tournament_participations (team_id);
    CREATE INDEX IF NOT EXISTS ix_tp_role ON tournament_participations (role);
    CREATE INDEX IF NOT EXISTS ix_tp_status ON tournament_participations (status);

    CREATE TABLE IF NOT EXISTS member_identity_links (
      id SERIAL PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      source_table TEXT NOT NULL,
      source_record_id TEXT NOT NULL,
      link_type TEXT NOT NULL DEFAULT 'direct_fk',
      confidence_score INTEGER NOT NULL DEFAULT 100,
      provenance_json JSONB,
      status TEXT NOT NULL DEFAULT 'active',
      reviewed_by TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mil_source_record_member ON member_identity_links (source_table, source_record_id, member_id);
    CREATE INDEX IF NOT EXISTS ix_mil_member_id ON member_identity_links (member_id);
    CREATE INDEX IF NOT EXISTS ix_mil_source ON member_identity_links (source_table, source_record_id);
    CREATE INDEX IF NOT EXISTS ix_mil_status ON member_identity_links (status);

    CREATE TABLE IF NOT EXISTS member_auth_identities (
      id SERIAL PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      provider_subject TEXT,
      normalized_identifier TEXT,
      password_hash TEXT,
      is_verified BOOLEAN NOT NULL DEFAULT FALSE,
      is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      metadata_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mai_provider_subject ON member_auth_identities (provider, provider_subject);
    CREATE INDEX IF NOT EXISTS ix_mai_member_id ON member_auth_identities (member_id);
    CREATE INDEX IF NOT EXISTS ix_mai_identifier ON member_auth_identities (normalized_identifier);
    CREATE INDEX IF NOT EXISTS ix_mai_provider_identifier ON member_auth_identities (provider, normalized_identifier);

    CREATE TABLE IF NOT EXISTS member_sessions (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      auth_identity_id INTEGER REFERENCES member_auth_identities(id) ON DELETE CASCADE,
      token_hash TEXT,
      device_name TEXT,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_ms_member_id ON member_sessions (member_id);
    CREATE INDEX IF NOT EXISTS ix_ms_expires_at ON member_sessions (expires_at);
    CREATE INDEX IF NOT EXISTS ix_ms_revoked_at ON member_sessions (revoked_at);

    CREATE TABLE IF NOT EXISTS organizer_sessions (
      id TEXT PRIMARY KEY,
      organizer_account_id INTEGER REFERENCES organizers(id) ON DELETE CASCADE,
      member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
      tournament_id INTEGER REFERENCES tournaments(id) ON DELETE CASCADE,
      session_scope TEXT NOT NULL DEFAULT 'account',
      token_hash TEXT NOT NULL,
      device_name TEXT,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_orgsess_account_id ON organizer_sessions (organizer_account_id);
    CREATE INDEX IF NOT EXISTS ix_orgsess_member_id ON organizer_sessions (member_id);
    CREATE INDEX IF NOT EXISTS ix_orgsess_tournament_id ON organizer_sessions (tournament_id);
    CREATE INDEX IF NOT EXISTS ix_orgsess_lookup ON organizer_sessions (id, revoked_at, expires_at);
    CREATE INDEX IF NOT EXISTS ix_orgsess_token_hash ON organizer_sessions (token_hash);

    CREATE TABLE IF NOT EXISTS bpl_editions (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      edition_number INTEGER NOT NULL,
      slug TEXT NOT NULL,
      year INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      venue TEXT,
      city TEXT,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      linked_tournament_id INTEGER REFERENCES tournaments(id) ON DELETE SET NULL,
      live_stream_url TEXT,
      fan_page_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ix_bpl_editions_edition_number ON bpl_editions (edition_number);
    CREATE UNIQUE INDEX IF NOT EXISTS ix_bpl_editions_slug ON bpl_editions (slug);
    CREATE UNIQUE INDEX IF NOT EXISTS ix_bpl_editions_single_live ON bpl_editions (status) WHERE status = 'LIVE';
    CREATE INDEX IF NOT EXISTS ix_bpl_editions_linked_tournament_id ON bpl_editions (linked_tournament_id);

    CREATE TABLE IF NOT EXISTS bpl_edition_sponsors (
      id SERIAL PRIMARY KEY,
      edition_id INTEGER NOT NULL REFERENCES bpl_editions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      logo_url TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'PARTNER',
      website_url TEXT,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ix_bpl_edition_sponsors_edition_id ON bpl_edition_sponsors (edition_id);
    CREATE INDEX IF NOT EXISTS ix_bpl_edition_sponsors_order ON bpl_edition_sponsors (edition_id, display_order);

    -- Master sports & global players (ensure present in auto-heal / legacy bootstrap)
    CREATE TABLE IF NOT EXISTS sports (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ix_sports_slug ON sports (slug);

    CREATE TABLE IF NOT EXISTS sport_roles (
      id SERIAL PRIMARY KEY,
      sport_id INTEGER NOT NULL,
      role_name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT true
    );
    CREATE INDEX IF NOT EXISTS ix_sport_roles_sport_id ON sport_roles (sport_id);

    CREATE TABLE IF NOT EXISTS role_spec_groups (
      id SERIAL PRIMARY KEY,
      role_id INTEGER NOT NULL,
      group_name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      optional BOOLEAN NOT NULL DEFAULT true,
      active BOOLEAN NOT NULL DEFAULT true
    );
    CREATE INDEX IF NOT EXISTS ix_role_spec_groups_role_id ON role_spec_groups (role_id);

    CREATE TABLE IF NOT EXISTS role_spec_options (
      id SERIAL PRIMARY KEY,
      group_id INTEGER NOT NULL,
      option_name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT true
    );
    CREATE INDEX IF NOT EXISTS ix_role_spec_options_group_id ON role_spec_options (group_id);

    CREATE TABLE IF NOT EXISTS global_players (
      id TEXT PRIMARY KEY,
      canonical_name TEXT NOT NULL,
      first_name TEXT,
      last_name TEXT,
      display_name TEXT,
      mobile_number TEXT,
      email TEXT,
      dob TEXT,
      gender TEXT,
      country TEXT,
      state TEXT,
      city TEXT,
      academy TEXT,
      handedness TEXT,
      world_ranking INTEGER,
      national_ranking INTEGER,
      sponsor_id TEXT,
      auction_player_id INTEGER,
      sport TEXT NOT NULL DEFAULT 'cricket',
      default_role TEXT,
      age INTEGER,
      photo_url TEXT,
      photo_public_id TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ix_gp_mobile ON global_players (mobile_number);
    CREATE INDEX IF NOT EXISTS ix_gp_canonical_name ON global_players (canonical_name);
    CREATE UNIQUE INDEX IF NOT EXISTS ix_gp_auction_player_id ON global_players (auction_player_id) WHERE auction_player_id IS NOT NULL;

    -- Cricket Player Intelligence & Admin Configuration (0049)
    ALTER TABLE players ADD COLUMN IF NOT EXISTS can_bat BOOLEAN;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS can_bowl BOOLEAN;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS can_keep BOOLEAN;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS batting_hand TEXT;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS batting_specialization TEXT;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS bowling_arm TEXT;
    ALTER TABLE players ADD COLUMN IF NOT EXISTS bowling_specialization TEXT;
    ALTER TABLE sport_roles ADD COLUMN IF NOT EXISTS role_key TEXT;
    ALTER TABLE role_spec_groups ALTER COLUMN role_id DROP NOT NULL;
    ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS sport_id INTEGER;
    ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS capability_key TEXT;
    ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS field_key TEXT;
    ALTER TABLE role_spec_groups ADD COLUMN IF NOT EXISTS visible BOOLEAN NOT NULL DEFAULT TRUE;
    CREATE INDEX IF NOT EXISTS ix_role_spec_groups_sport_cap ON role_spec_groups (sport_id, capability_key);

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

    CREATE TABLE IF NOT EXISTS role_capability_defaults (
      id SERIAL PRIMARY KEY,
      role_id INTEGER NOT NULL,
      capability_key TEXT NOT NULL,
      default_enabled BOOLEAN NOT NULL DEFAULT FALSE
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_role_cap_defaults_role_key ON role_capability_defaults (role_id, capability_key);
    CREATE INDEX IF NOT EXISTS ix_role_cap_defaults_role_id ON role_capability_defaults (role_id);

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

    -- Live Two-Stage Manual Bidding (0052)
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
  `);
    success = true;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
    throw err;
  }
}
