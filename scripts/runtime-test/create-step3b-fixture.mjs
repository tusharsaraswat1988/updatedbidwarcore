import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test") {
  throw new Error("Refusing Step 3B fixture creation outside 127.0.0.1:55432/bidwar_test.");
}

const outputPath = path.resolve(
  process.argv[2] ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "step3b-fixture.json"),
);
const marker = `STEP3B-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex").toUpperCase()}`;

const client = new Client({ connectionString });
await client.connect();

const manifest = {
  version: 1,
  purpose: "step3b-concurrency-preparation",
  marker,
  createdAt: new Date().toISOString(),
  database: "bidwar_test",
  server: "127.0.0.1:55432",
  tournaments: {},
};

async function createTournamentSpec(tx, { key, label, teamCount, playerCount, timerMinutes = 60, shortPrefix }) {
  const tRow = (
    await tx.query(
      `INSERT INTO tournaments (
        name, sport, organizer_name, auction_unit, base_purse, min_bid,
        bid_increment, bid_tiers, bid_tier1_up_to, bid_tier1_increment,
        bid_tier2_up_to, bid_tier2_increment, bid_tier3_increment,
        timer_seconds, bid_timer_seconds, owner_bidding_enabled, status,
        license_status, admin_locked, auction_enabled, scoring_enabled, scoring_phase
      ) VALUES (
        $1, 'cricket', $2, 'points', 100000000, 100000,
        100000, '[{"increment":100000}]', 1000000, 100000,
        5000000, 100000, 100000,
        120, 30, true, 'active',
        'active', false, true, false, 'disabled'
      ) RETURNING id`,
      [`${marker} - ${label}`, `${marker} Organizer`],
    )
  ).rows[0];

  const teams = [];
  for (let i = 0; i < teamCount; i++) {
    const idx = String(i + 1).padStart(2, "0");
    const accessCode = randomBytes(4).toString("hex").toUpperCase();
    const teamRow = (
      await tx.query(
        `INSERT INTO teams (
          tournament_id, name, short_code, owner_name, owner_mobile, owner_email,
          color, purse, purse_used, is_bidding_enabled, access_code, lifecycle_status
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, 100000000, 0, true, $8, 'active'
        ) RETURNING id`,
        [
          tRow.id,
          `${marker} ${shortPrefix} Team ${idx}`,
          `${shortPrefix}${idx}`,
          `${marker} Owner ${idx}`,
          `998${String(tRow.id).padStart(4, "0")}${idx}`,
          `${marker.toLowerCase()}-${shortPrefix.toLowerCase()}-${idx}@bidwar.test`,
          ["#2563EB", "#DC2626", "#059669", "#7C3AED", "#D97706"][i % 5],
          accessCode,
        ],
      )
    ).rows[0];
    teams.push({ id: teamRow.id, label: `Owner ${idx}`, accessCode });
  }

  const players = [];
  for (let i = 0; i < playerCount; i++) {
    const idx = String(i + 1).padStart(2, "0");
    const pRow = (
      await tx.query(
        `INSERT INTO players (
          tournament_id, serial_no, name, city, role, base_price, status, mobile_number
        ) VALUES ($1, $2, $3, 'Step3B Test', $4, 100000, 'available', '') RETURNING id`,
        [
          tRow.id,
          i + 1,
          `${marker} ${shortPrefix} Player ${idx}`,
          ["batter", "bowler", "all-rounder"][i % 3],
        ],
      )
    ).rows[0];
    players.push({ id: pRow.id, serialNo: i + 1, name: `${marker} ${shortPrefix} Player ${idx}` });
  }

  await tx.query(
    `INSERT INTO auction_sessions (
      tournament_id, status, current_player_id, current_bid,
      current_bid_team_id, revision, timer_ends_at, timer_type, last_action
    ) VALUES ($1, 'active', $2, 100000, NULL, 1, $3, 'player', 'player_selected')`,
    [tRow.id, players[0].id, new Date(Date.now() + timerMinutes * 60_000).toISOString()],
  );

  manifest.tournaments[key] = {
    tournamentId: tRow.id,
    name: `${marker} - ${label}`,
    teamCount: teams.length,
    playerCount: players.length,
    teams,
    players,
  };
}

try {
  await client.query("BEGIN");
  await createTournamentSpec(client, { key: "primary", label: "Step 3B Primary 50-Owner", teamCount: 50, playerCount: 10, shortPrefix: "P" });
  await createTournamentSpec(client, { key: "secondary", label: "Step 3B Secondary Multi-Tournament", teamCount: 10, playerCount: 6, shortPrefix: "S" });
  await createTournamentSpec(client, { key: "racePause", label: "Step 3B Race Pause", teamCount: 6, playerCount: 3, shortPrefix: "RP" });
  await createTournamentSpec(client, { key: "raceTimer", label: "Step 3B Race Timer", teamCount: 6, playerCount: 3, shortPrefix: "RT" });
  await createTournamentSpec(client, { key: "raceSale", label: "Step 3B Race Sale", teamCount: 6, playerCount: 3, shortPrefix: "RS" });
  await client.query("COMMIT");

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });

  console.log(JSON.stringify({
    result: "created",
    outputPath,
    marker,
    tournaments: Object.fromEntries(
      Object.entries(manifest.tournaments).map(([k, v]) => [
        k,
        { tournamentId: v.tournamentId, teamCount: v.teamCount, playerCount: v.playerCount },
      ]),
    ),
  }, null, 2));
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await client.end();
}
