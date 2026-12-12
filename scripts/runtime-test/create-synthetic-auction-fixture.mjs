import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const outputPath = path.resolve(process.argv[2] ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"));
const marker = `RUNTIME-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex").toUpperCase()}`;
const client = new Client({ connectionString });
const codes = [randomBytes(4).toString("hex").toUpperCase(), randomBytes(4).toString("hex").toUpperCase(), randomBytes(4).toString("hex").toUpperCase(), randomBytes(4).toString("hex").toUpperCase()];
const fixture = { version: 1, marker, createdAt: new Date().toISOString(), database: "bidwar_test", server: "127.0.0.1:55432", owners: [], teams: [], players: [] };

await client.connect();
try {
  await client.query("BEGIN");
  const tournament = (await client.query(`
    INSERT INTO tournaments (name, sport, organizer_name, auction_unit, base_purse, min_bid,
      bid_increment, bid_tiers, bid_tier1_up_to, bid_tier1_increment, bid_tier2_up_to, bid_tier2_increment,
      bid_tier3_increment, timer_seconds, bid_timer_seconds, owner_bidding_enabled, status,
      license_status, admin_locked, auction_enabled, scoring_enabled, scoring_phase)
    VALUES ($1, 'cricket', 'Synthetic Runtime Fixture', 'points', 10000000, 100000,
      100000, '[{"increment":100000}]', 100000, 25000, 200000, 50000, 100000, 30, 10, true, 'active',
      'active', false, true, false, 'disabled') RETURNING id
  `, [`${marker} - Step 2B synthetic auction`])).rows[0];
  fixture.tournamentId = tournament.id;
  for (let i = 0; i < 4; i++) {
    const code = codes[i];
    const team = (await client.query(`
      INSERT INTO teams (tournament_id, name, short_code, owner_name, owner_mobile, owner_email,
        color, purse, purse_used, is_bidding_enabled, access_code, lifecycle_status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 10000000, 0, true, $8, 'active') RETURNING id
    `, [fixture.tournamentId, `${marker} Owner Team ${String.fromCharCode(65 + i)}`, `T${i + 1}${marker.slice(-3)}`,
      `Synthetic Owner ${String.fromCharCode(65 + i)}`, `999000${String(fixture.tournamentId).slice(-4)}${i + 1}`,
      `${marker.toLowerCase()}-${i + 1}@bidwar.test`, ["#2563EB", "#DC2626", "#059669", "#7C3AED"][i], code])).rows[0];
    fixture.teams.push({ id: team.id, label: `Owner ${String.fromCharCode(65 + i)}`, accessCode: code });
  }
  for (let i = 0; i < 6; i++) {
    const player = (await client.query(`
      INSERT INTO players (tournament_id, serial_no, name, city, role, base_price, status, mobile_number)
      VALUES ($1, $2, $3, 'Runtime Test', $4, 100000, 'available', '') RETURNING id
    `, [fixture.tournamentId, i + 1, `${marker} Player ${i + 1}`, ["batter", "bowler", "all-rounder"][i % 3]])).rows[0];
    fixture.players.push({ id: player.id, serialNo: i + 1, name: `${marker} Player ${i + 1}` });
  }
  await client.query(`
    INSERT INTO auction_sessions (tournament_id, status, current_player_id, current_bid,
      current_bid_team_id, revision, timer_ends_at, timer_type, last_action)
    VALUES ($1, 'active', $2, 100000, NULL, 1, $3, 'player', 'player_selected')
  `, [fixture.tournamentId, fixture.players[0].id, new Date(Date.now() + 30 * 60_000).toISOString()]);
  fixture.owners = fixture.teams.slice(0, 2).map((team) => ({ teamId: team.id, label: team.label }));
  await client.query("COMMIT");
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(fixture, null, 2)}\n`, { flag: "wx" });
  console.log(JSON.stringify({ result: "created", outputPath, marker, tournamentId: fixture.tournamentId,
    teamIds: fixture.teams.map(({ id }) => id), playerIds: fixture.players.map(({ id }) => id), ownerCount: fixture.owners.length }, null, 2));
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  // If output creation failed after DB commit, report the marker for audited cleanup.
  console.error(`Fixture provisioning failed (marker ${marker}).`, error);
  process.exitCode = 1;
} finally {
  await client.end();
}
