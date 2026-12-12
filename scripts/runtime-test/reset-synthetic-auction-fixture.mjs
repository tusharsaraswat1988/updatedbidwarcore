import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const fixturePath = path.resolve(process.argv[2] ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"));
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-[A-Z0-9-]+$/.test(fixture.marker)) throw new Error("Refusing reset: not a recognized isolated fixture.");
const client = new Client({ connectionString });
await client.connect();
try {
  const tournament = await client.query("SELECT name FROM tournaments WHERE id=$1", [fixture.tournamentId]);
  if (tournament.rowCount !== 1 || !tournament.rows[0].name.startsWith(`${fixture.marker} - Step 2B synthetic auction`)) throw new Error("Refusing reset: fixture identity check failed.");
  await client.query("BEGIN");
  await client.query("DELETE FROM bid_idempotency_keys WHERE tournament_id=$1", [fixture.tournamentId]);
  await client.query("DELETE FROM bids WHERE tournament_id=$1", [fixture.tournamentId]);
  await client.query("DELETE FROM auction_bid_events WHERE tournament_id=$1 AND player_id=ANY($2::int[]) AND team_id=ANY($3::int[])", [fixture.tournamentId, fixture.players.map((p) => p.id), fixture.teams.map((t) => t.id)]);
  await client.query("DELETE FROM auction_player_events WHERE tournament_id=$1 AND player_id=ANY($2::int[])", [fixture.tournamentId, fixture.players.map((p) => p.id)]);
  await client.query("DELETE FROM auction_timer_events WHERE tournament_id=$1 AND (player_id=ANY($2::int[]) OR player_id IS NULL)", [fixture.tournamentId, fixture.players.map((p) => p.id)]);
  await client.query("DELETE FROM platform_audit_events WHERE tournament_id=$1 AND position($2 in summary)>0", [fixture.tournamentId, fixture.marker]);
  await client.query("UPDATE players SET status='available', team_id=NULL, sold_price=NULL WHERE tournament_id=$1 AND id=ANY($2::int[])", [fixture.tournamentId, fixture.players.map((p) => p.id)]);
  await client.query("UPDATE teams SET purse_used=0 WHERE tournament_id=$1 AND id=ANY($2::int[])", [fixture.tournamentId, fixture.teams.map((t) => t.id)]);
  await client.query(`UPDATE auction_sessions SET status='active', current_player_id=$2, current_bid=100000,
    current_bid_team_id=NULL, revision=1, timer_ends_at=$3, timer_type='player', last_action='player_selected',
    last_outcome=NULL, updated_at=now() WHERE tournament_id=$1`, [fixture.tournamentId, fixture.players[0].id, new Date(Date.now() + 30 * 60_000).toISOString()]);
  await client.query("COMMIT");
  console.log(JSON.stringify({ result: "reset", fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId,
    currentPlayerId: fixture.players[0].id, openingBid: 100000, currentBidTeamId: null, revision: 1,
    retainedOwnerSessions: true }, null, 2));
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally { await client.end(); }
