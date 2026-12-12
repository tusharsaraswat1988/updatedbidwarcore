import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const manifestArg = args.find((a) => !a.startsWith("--")) ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "step3b-fixture.json");
const markerFlag = args.find((a) => a.startsWith("--marker="))?.split("=")[1];

if (!markerFlag) {
  throw new Error("Usage: node reset-step3b-fixture.mjs <manifest.json> --marker=<STEP3B-...> [--dry-run]");
}

const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test") {
  throw new Error("Refusing reset outside 127.0.0.1:55432/bidwar_test.");
}

const manifestPath = path.resolve(manifestArg);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (
  manifest.database !== "bidwar_test" ||
  manifest.server !== "127.0.0.1:55432" ||
  !/^STEP3B-[A-Z0-9-]+$/.test(manifest.marker) ||
  manifest.marker !== markerFlag
) {
  throw new Error("Refusing reset: manifest marker or isolation metadata mismatch.");
}

const client = new Client({ connectionString });
await client.connect();

try {
  const entries = Object.entries(manifest.tournaments ?? {});
  if (entries.length === 0) throw new Error("Refusing reset: manifest contains no tournaments.");

  const verified = [];
  for (const [key, spec] of entries) {
    const tRes = await client.query("SELECT id, name FROM tournaments WHERE id = $1", [spec.tournamentId]);
    if (tRes.rowCount !== 1 || !tRes.rows[0].name.startsWith(`${manifest.marker} - `)) {
      throw new Error(`Refusing reset: tournament ${spec.tournamentId} (${key}) is missing or does not carry marker ${manifest.marker}.`);
    }
    const teamIds = spec.teams.map((t) => t.id);
    const badTeams = await client.query(
      "SELECT id FROM teams WHERE tournament_id = $1 AND id = ANY($2::int[]) AND NOT (name LIKE $3)",
      [spec.tournamentId, teamIds, `${manifest.marker}%`],
    );
    if (badTeams.rowCount > 0) {
      throw new Error(`Refusing reset: unmarked team(s) detected in tournament ${spec.tournamentId}.`);
    }
    const playerIds = spec.players.map((p) => p.id);
    const badPlayers = await client.query(
      "SELECT id FROM players WHERE tournament_id = $1 AND id = ANY($2::int[]) AND NOT (name LIKE $3)",
      [spec.tournamentId, playerIds, `${manifest.marker}%`],
    );
    if (badPlayers.rowCount > 0) {
      throw new Error(`Refusing reset: unmarked player(s) detected in tournament ${spec.tournamentId}.`);
    }
    verified.push({ key, tournamentId: spec.tournamentId, teamIds, playerIds, openingPlayerId: playerIds[0] });
  }

  if (dryRun) {
    console.log(JSON.stringify({
      result: "dry_run_verified",
      database: "127.0.0.1:55432/bidwar_test",
      marker: manifest.marker,
      destructiveActionExecuted: false,
      retainedOwnerSessions: true,
      tournamentsVerified: verified.map((v) => ({
        key: v.key,
        tournamentId: v.tournamentId,
        teamsVerified: v.teamIds.length,
        playersVerified: v.playerIds.length,
        openingPlayerId: v.openingPlayerId,
      })),
    }, null, 2));
    process.exit(0);
  }

  await client.query("BEGIN");
  const timerEndsAt = new Date(Date.now() + 60 * 60_000).toISOString();
  for (const t of verified) {
    await client.query("DELETE FROM bid_idempotency_keys WHERE tournament_id = $1", [t.tournamentId]);
    await client.query("DELETE FROM bids WHERE tournament_id = $1", [t.tournamentId]);
    await client.query("DELETE FROM auction_bid_events WHERE tournament_id = $1 AND player_id = ANY($2::int[]) AND team_id = ANY($3::int[])", [t.tournamentId, t.playerIds, t.teamIds]);
    await client.query("DELETE FROM auction_player_events WHERE tournament_id = $1 AND player_id = ANY($2::int[])", [t.tournamentId, t.playerIds]);
    await client.query("DELETE FROM auction_timer_events WHERE tournament_id = $1 AND (player_id = ANY($2::int[]) OR player_id IS NULL)", [t.tournamentId, t.playerIds]);
    await client.query("DELETE FROM platform_audit_events WHERE tournament_id = $1 AND position($2 in summary) > 0", [t.tournamentId, manifest.marker]);
    await client.query("UPDATE players SET status = 'available', team_id = NULL, sold_price = NULL WHERE tournament_id = $1 AND id = ANY($2::int[])", [t.tournamentId, t.playerIds]);
    await client.query("UPDATE teams SET purse_used = 0 WHERE tournament_id = $1 AND id = ANY($2::int[])", [t.tournamentId, t.teamIds]);
    await client.query("UPDATE tournaments SET status = 'active' WHERE id = $1", [t.tournamentId]);
    await client.query(
      `UPDATE auction_sessions SET status = 'active', current_player_id = $2, current_bid = 100000,
        current_bid_team_id = NULL, revision = 1, timer_ends_at = $3, timer_type = 'player',
        last_action = 'player_selected', last_outcome = NULL, paused_time_remaining = NULL, updated_at = now()
       WHERE tournament_id = $1`,
      [t.tournamentId, t.openingPlayerId, timerEndsAt],
    );
  }
  await client.query("COMMIT");

  console.log(JSON.stringify({
    result: "reset",
    marker: manifest.marker,
    tournamentsReset: verified.map((v) => v.tournamentId),
    retainedOwnerSessions: true,
  }, null, 2));
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await client.end();
}
