import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const fixturePath = path.resolve(process.argv[2] ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"));
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-[A-Z0-9-]+$/.test(fixture.marker)) {
  throw new Error("Refusing cleanup: fixture metadata is not a recognized local test fixture.");
}
const client = new Client({ connectionString });
await client.connect();
try {
  const result = await client.query("SELECT name FROM tournaments WHERE id = $1", [fixture.tournamentId]);
  if (result.rowCount !== 1 || !result.rows[0].name.startsWith(`${fixture.marker} - Step 2B synthetic auction`)) {
    throw new Error("Refusing cleanup: tournament ID does not belong to the recorded fixture marker.");
  }
  await client.query("BEGIN");
  const teamIds = fixture.teams.map((t) => t.id);
  const playerIds = fixture.players.map((p) => p.id);
  // Remove only auction/auth rows scoped to the exact fixture tournament/team/player IDs.
  await client.query("DELETE FROM owner_sessions WHERE tournament_id = $1 AND team_id = ANY($2::int[])", [fixture.tournamentId, teamIds]);
  await client.query("DELETE FROM bid_idempotency_keys WHERE tournament_id = $1", [fixture.tournamentId]);
  await client.query("DELETE FROM bids WHERE tournament_id = $1", [fixture.tournamentId]);
  await client.query("DELETE FROM auction_bid_events WHERE tournament_id = $1 AND player_id = ANY($2::int[]) AND team_id = ANY($3::int[])", [fixture.tournamentId, playerIds, teamIds]);
  await client.query("DELETE FROM auction_player_events WHERE tournament_id = $1 AND player_id = ANY($2::int[])", [fixture.tournamentId, playerIds]);
  await client.query("DELETE FROM auction_timer_events WHERE tournament_id = $1 AND (player_id = ANY($2::int[]) OR player_id IS NULL)", [fixture.tournamentId, playerIds]);
  await client.query("DELETE FROM platform_audit_events WHERE tournament_id = $1 AND (summary ILIKE '%' || $2 || '%' OR actor_label ILIKE '%' || $2 || '%')", [fixture.tournamentId, fixture.marker]);
  await client.query("DELETE FROM auction_sessions WHERE tournament_id = $1", [fixture.tournamentId]);
  await client.query("DELETE FROM players WHERE tournament_id = $1 AND id = ANY($2::int[])", [fixture.tournamentId, playerIds]);
  await client.query("DELETE FROM teams WHERE tournament_id = $1 AND id = ANY($2::int[])", [fixture.tournamentId, teamIds]);
  await client.query("DELETE FROM tournaments WHERE id = $1", [fixture.tournamentId]);
  await client.query("COMMIT");
  await unlink(fixturePath);
  console.log(JSON.stringify({ result: "cleaned", fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId,
    deletedTeamIds: teamIds, deletedPlayerIds: playerIds, fixtureFileRemoved: fixturePath }, null, 2));
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
