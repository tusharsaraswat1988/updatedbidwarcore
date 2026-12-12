import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const manifestArg = args.find((a) => !a.startsWith("--"));
const markerFlag = args.find((a) => a.startsWith("--marker="))?.split("=")[1];

if (!manifestArg || !markerFlag) {
  throw new Error("Usage: node cleanup-step3b-fixture.mjs <manifest.json> --marker=<STEP3B-...> [--dry-run]");
}

const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test") {
  throw new Error("Refusing cleanup outside 127.0.0.1:55432/bidwar_test.");
}

const fixturePath = path.resolve(manifestArg);
const manifest = JSON.parse(await readFile(fixturePath, "utf8"));

if (
  manifest.database !== "bidwar_test" ||
  manifest.server !== "127.0.0.1:55432" ||
  !/^STEP3B-[A-Z0-9-]+$/.test(manifest.marker) ||
  manifest.marker !== markerFlag
) {
  throw new Error("Refusing cleanup: manifest marker or isolation metadata mismatch.");
}

const client = new Client({ connectionString });
await client.connect();

try {
  const entries = Object.entries(manifest.tournaments ?? {});
  if (entries.length === 0) throw new Error("Refusing cleanup: manifest contains no tournaments.");

  const verifiedTournaments = [];
  for (const [key, spec] of entries) {
    const tRes = await client.query("SELECT id, name FROM tournaments WHERE id = $1", [spec.tournamentId]);
    if (tRes.rowCount !== 1 || !tRes.rows[0].name.startsWith(`${manifest.marker} - `)) {
      throw new Error(`Refusing cleanup: tournament ${spec.tournamentId} (${key}) is missing or does not carry marker ${manifest.marker}.`);
    }

    const teamIds = spec.teams.map((t) => t.id);
    const badTeams = await client.query(
      "SELECT id, name FROM teams WHERE tournament_id = $1 AND id = ANY($2::int[]) AND NOT (name LIKE $3)",
      [spec.tournamentId, teamIds, `${manifest.marker}%`],
    );
    if (badTeams.rowCount > 0) {
      throw new Error(`Refusing cleanup: unmarked team(s) detected in tournament ${spec.tournamentId}.`);
    }

    const playerIds = spec.players.map((p) => p.id);
    const badPlayers = await client.query(
      "SELECT id, name FROM players WHERE tournament_id = $1 AND id = ANY($2::int[]) AND NOT (name LIKE $3)",
      [spec.tournamentId, playerIds, `${manifest.marker}%`],
    );
    if (badPlayers.rowCount > 0) {
      throw new Error(`Refusing cleanup: unmarked player(s) detected in tournament ${spec.tournamentId}.`);
    }

    verifiedTournaments.push({ key, tournamentId: spec.tournamentId, teamIds, playerIds });
  }

  if (dryRun) {
    console.log(JSON.stringify({
      result: "dry_run_verified",
      database: "127.0.0.1:55432/bidwar_test",
      marker: manifest.marker,
      destructiveActionExecuted: false,
      verifiedTournaments: verifiedTournaments.map((t) => ({
        key: t.key,
        tournamentId: t.tournamentId,
        teamsVerified: t.teamIds.length,
        playersVerified: t.playerIds.length,
      })),
    }, null, 2));
    process.exit(0);
  }

  await client.query("BEGIN");
  for (const t of verifiedTournaments) {
    await client.query("DELETE FROM owner_sessions WHERE tournament_id = $1 AND team_id = ANY($2::int[])", [t.tournamentId, t.teamIds]);
    await client.query("DELETE FROM bid_idempotency_keys WHERE tournament_id = $1", [t.tournamentId]);
    await client.query("DELETE FROM bids WHERE tournament_id = $1", [t.tournamentId]);
    await client.query("DELETE FROM auction_bid_events WHERE tournament_id = $1 AND player_id = ANY($2::int[]) AND team_id = ANY($3::int[])", [t.tournamentId, t.playerIds, t.teamIds]);
    await client.query("DELETE FROM auction_player_events WHERE tournament_id = $1 AND player_id = ANY($2::int[])", [t.tournamentId, t.playerIds]);
    await client.query("DELETE FROM auction_timer_events WHERE tournament_id = $1 AND (player_id = ANY($2::int[]) OR player_id IS NULL)", [t.tournamentId, t.playerIds]);
    await client.query("DELETE FROM platform_audit_events WHERE tournament_id = $1 AND (summary ILIKE '%' || $2 || '%' OR actor_label ILIKE '%' || $2 || '%')", [t.tournamentId, manifest.marker]);
    await client.query("DELETE FROM auction_sessions WHERE tournament_id = $1", [t.tournamentId]);
    await client.query("DELETE FROM players WHERE tournament_id = $1 AND id = ANY($2::int[])", [t.tournamentId, t.playerIds]);
    await client.query("DELETE FROM teams WHERE tournament_id = $1 AND id = ANY($2::int[])", [t.tournamentId, t.teamIds]);
    await client.query("DELETE FROM tournaments WHERE id = $1", [t.tournamentId]);
  }
  await client.query("COMMIT");
  await unlink(fixturePath);

  console.log(JSON.stringify({
    result: "cleaned",
    marker: manifest.marker,
    tournamentsDeleted: verifiedTournaments.length,
    fixtureFileRemoved: fixturePath,
  }, null, 2));
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await client.end();
}
