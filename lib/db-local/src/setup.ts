import type { Client } from "@libsql/client";

export async function setupTables(client: Client): Promise<void> {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sport TEXT NOT NULL DEFAULT 'cricket',
      venue TEXT,
      season TEXT,
      city TEXT,
      auction_date TEXT,
      organizer_name TEXT,
      organizer_mobile TEXT,
      organizer_email TEXT,
      logo_url TEXT,
      sponsor_logos TEXT,
      base_purse INTEGER NOT NULL DEFAULT 10000000,
      min_bid INTEGER NOT NULL DEFAULT 100000,
      bid_increment INTEGER NOT NULL DEFAULT 100000,
      bid_tier1_up_to INTEGER NOT NULL DEFAULT 100000,
      bid_tier1_increment INTEGER NOT NULL DEFAULT 25000,
      bid_tier2_up_to INTEGER NOT NULL DEFAULT 200000,
      bid_tier2_increment INTEGER NOT NULL DEFAULT 50000,
      bid_tier3_increment INTEGER NOT NULL DEFAULT 100000,
      bid_tiers TEXT,
      timer_seconds INTEGER NOT NULL DEFAULT 10,
      bid_timer_seconds INTEGER NOT NULL DEFAULT 10,
      player_selection_mode TEXT NOT NULL DEFAULT 'random',
      minimum_squad_size INTEGER NOT NULL DEFAULT 0,
      maximum_squad_size INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'setup',
      cloud_id INTEGER,
      cloud_base_url TEXT,
      export_token TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      owner_mobile TEXT,
      color TEXT DEFAULT '#3B82F6',
      logo_url TEXT,
      purse INTEGER NOT NULL DEFAULT 10000000,
      purse_used INTEGER NOT NULL DEFAULT 0,
      is_bidding_enabled INTEGER NOT NULL DEFAULT 1,
      access_code TEXT,
      cloud_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      serial_no INTEGER NOT NULL DEFAULT 0,
      category_id INTEGER,
      team_id INTEGER,
      name TEXT NOT NULL,
      city TEXT,
      role TEXT,
      batting_style TEXT,
      bowling_style TEXT,
      age INTEGER,
      gender TEXT,
      photo_url TEXT,
      base_price INTEGER NOT NULL DEFAULT 100000,
      sold_price INTEGER,
      retained_price INTEGER,
      status TEXT NOT NULL DEFAULT 'available',
      jersey_number TEXT,
      jersey_size TEXT,
      achievements TEXT,
      mobile_number TEXT,
      crichero_url TEXT,
      availability_dates TEXT,
      specialization TEXT,
      is_non_playing_member INTEGER NOT NULL DEFAULT 0,
      cloud_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      min_bid INTEGER NOT NULL DEFAULT 100000,
      bid_increment INTEGER,
      max_players INTEGER,
      color_code TEXT DEFAULT '#F59E0B',
      sort_order INTEGER NOT NULL DEFAULT 0,
      cloud_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      player_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      timestamp TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auction_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'idle',
      current_player_id INTEGER,
      current_player_started_at TEXT,
      current_bid INTEGER,
      current_bid_team_id INTEGER,
      timer_seconds INTEGER,
      timer_ends_at TEXT,
      last_action TEXT,
      is_break INTEGER NOT NULL DEFAULT 0,
      break_ends_at TEXT,
      fortune_wheel_active INTEGER NOT NULL DEFAULT 0,
      wheel_spinning INTEGER NOT NULL DEFAULT 0,
      team_purse_view_active INTEGER NOT NULL DEFAULT 0,
      display_overlay TEXT,
      wheel_items_json TEXT,
      wheel_winner TEXT,
      active_category_ids TEXT,
      paused_time_remaining INTEGER,
      display_countdown TEXT,
      sold_players_count INTEGER NOT NULL DEFAULT 0,
      unsold_players_count INTEGER NOT NULL DEFAULT 0,
      manual_bidding_stage TEXT,
      manual_bid_round_id TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operation TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      synced_at TEXT,
      failed INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS purse_boosters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      local_uuid TEXT NOT NULL UNIQUE,
      cloud_id INTEGER,
      tournament_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_by_type TEXT NOT NULL,
      created_by_id TEXT,
      created_by_label TEXT,
      created_at TEXT NOT NULL,
      cancelled_by_type TEXT,
      cancelled_by_id TEXT,
      cancelled_by_label TEXT,
      cancelled_at TEXT,
      cancel_reason TEXT,
      previous_capacity INTEGER NOT NULL,
      new_capacity INTEGER NOT NULL,
      origin TEXT NOT NULL DEFAULT 'local',
      sync_state TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE INDEX IF NOT EXISTS ix_purse_boosters_tournament_team_status
      ON purse_boosters (tournament_id, team_id, status);
  `);

  // Run schema migrations for existing databases (ALTER TABLE ADD COLUMN is idempotent via try-catch)
  const migrations = [
    "ALTER TABLE tournaments ADD COLUMN cloud_base_url TEXT",
    "ALTER TABLE tournaments ADD COLUMN export_token TEXT",
    "ALTER TABLE tournaments ADD COLUMN local_mode_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tournaments ADD COLUMN operator_pin TEXT",
    "ALTER TABLE tournaments ADD COLUMN organizer_password TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN wheel_spinning INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE auction_sessions ADD COLUMN display_overlay TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN display_countdown TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN last_purse_booster_json TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN last_led_toast_json TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN random_draw_queue TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN re_auction_strategy_json TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN display_player_filter TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN obs_context_json TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN current_player_started_at TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN manual_bidding_stage TEXT",
    "ALTER TABLE auction_sessions ADD COLUMN manual_bid_round_id TEXT",
    "ALTER TABLE teams ADD COLUMN owner_email TEXT",
    "ALTER TABLE teams ADD COLUMN owner_photo_url TEXT",
    "ALTER TABLE players ADD COLUMN email TEXT",
    "ALTER TABLE players ADD COLUMN gender TEXT",
    "ALTER TABLE players ADD COLUMN jersey_size TEXT",
    "ALTER TABLE tournaments ADD COLUMN minimum_squad_size INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tournaments ADD COLUMN maximum_squad_size INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tournaments ADD COLUMN enable_registration_payment INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tournaments ADD COLUMN registration_fee INTEGER",
    "ALTER TABLE tournaments ADD COLUMN upi_id TEXT",
    "ALTER TABLE tournaments ADD COLUMN payment_verification_method TEXT",
    "ALTER TABLE tournaments ADD COLUMN payment_collection_mode TEXT NOT NULL DEFAULT 'manual_verification'",
    "ALTER TABLE players ADD COLUMN registration_payment_status TEXT",
    "ALTER TABLE players ADD COLUMN utr_number TEXT",
    "ALTER TABLE players ADD COLUMN payment_screenshot_url TEXT",
    "ALTER TABLE players ADD COLUMN payment_submitted_at TEXT",
    "ALTER TABLE players ADD COLUMN serial_no INTEGER",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_players_tournament_serial_no ON players (tournament_id, serial_no)",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_tournament_owner_mobile ON teams (tournament_id, owner_mobile)",
    "ALTER TABLE auction_sessions ADD COLUMN deferred_player_ids TEXT",
    "ALTER TABLE tournaments ADD COLUMN cheer_messages_enabled INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE tournaments ADD COLUMN cheer_message_presets TEXT",
    "ALTER TABLE tournaments ADD COLUMN cheer_cooldown_seconds INTEGER NOT NULL DEFAULT 2",
    "ALTER TABLE tournaments ADD COLUMN cheer_heat_meter_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tournaments ADD COLUMN cheer_fan_battle_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE tournaments ADD COLUMN auction_unit TEXT NOT NULL DEFAULT 'points'",
    "ALTER TABLE tournaments ADD COLUMN city TEXT",
    "ALTER TABLE tournaments ADD COLUMN season TEXT",
    "ALTER TABLE players ADD COLUMN is_non_playing_member INTEGER NOT NULL DEFAULT 0",
    `CREATE TABLE IF NOT EXISTS venue_snapshots (
      key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  ];
  for (const sql of migrations) {
    try {
      await client.execute(sql);
    } catch {
      // Column already exists — expected for existing databases
    }
  }

  // Backfill tournament-scoped serial numbers for existing player rows
  try {
    const nullRows = await client.execute("SELECT COUNT(*) AS c FROM players WHERE serial_no IS NULL OR serial_no = 0");
    const needsBackfill = Number(nullRows.rows[0]?.c ?? 0) > 0;
    if (needsBackfill) {
      const tourneys = await client.execute("SELECT DISTINCT tournament_id FROM players");
      for (const row of tourneys.rows) {
        const tid = row.tournament_id as number;
        const players = await client.execute({
          sql: "SELECT id FROM players WHERE tournament_id = ? ORDER BY created_at ASC, id ASC",
          args: [tid],
        });
        for (let i = 0; i < players.rows.length; i++) {
          await client.execute({
            sql: "UPDATE players SET serial_no = ? WHERE id = ?",
            args: [i + 1, players.rows[i]!.id],
          });
        }
      }
    }
  } catch {
    // Non-fatal — local DB may be empty or mid-migration
  }
}
