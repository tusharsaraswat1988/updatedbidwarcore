import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const fixturePath = path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json");
const evidenceDir = path.join(repoRoot, "tmp", "bidwar-runtime-test", "step2b-runtime");
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const frontendOrigin = process.env.BIDWAR_TEST_OWNER_ORIGIN ?? "http://127.0.0.1:5290";
const parsedOrigin = new URL(frontendOrigin);
if (parsedOrigin.hostname !== "127.0.0.1" || parsedOrigin.port !== "5290") throw new Error("Refusing network verification: frontend must be the dedicated local port 5290 (never 5174).");
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432") throw new Error("Fixture metadata does not match the isolated test DB.");
const db = new Client({ connectionString });
await db.connect();
try {
  const identity = await db.query(`SELECT current_database() db, current_user role,
    inet_server_addr() address, inet_server_port() port,
    (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) superuser,
    (SELECT name FROM tournaments WHERE id=$1) tournament_name,
    (SELECT current_bid FROM auction_sessions WHERE tournament_id=$1) current_bid,
    (SELECT current_bid_team_id FROM auction_sessions WHERE tournament_id=$1) leading_team_id,
    (SELECT revision FROM auction_sessions WHERE tournament_id=$1) revision`, [fixture.tournamentId]);
  const row = identity.rows[0];
  if (!row || row.db !== "bidwar_test" || row.role !== "bidwar_test_app" || row.address !== "127.0.0.1" || Number(row.port) !== 55432 || row.superuser !== false || !row.tournament_name.startsWith(`${fixture.marker} - Step 2B synthetic auction`)) throw new Error("Database identity or fixture marker failed verification.");
  if (Number(row.current_bid) !== 100000 || row.leading_team_id !== null) throw new Error("Fixture is not at opening baseline; reset it before this scenario.");
  const correlationId = `step2b-path-${randomUUID()}`;
  const urls = [
    `http://127.0.0.1:4100/api/tournaments/${fixture.tournamentId}`,
    `http://127.0.0.1:4102/api/tournaments/${fixture.tournamentId}`,
    `${frontendOrigin}/api/tournaments/${fixture.tournamentId}`,
  ];
  const responses = [];
  for (const url of urls) {
    const response = await fetch(url, { headers: { "X-Test-Correlation-ID": correlationId } });
    const body = await response.json();
    if (response.status !== 200 || body.name !== row.tournament_name) throw new Error(`Fixture marker mismatch via ${new URL(url).origin}: HTTP ${response.status}`);
    responses.push({ origin: new URL(url).origin, status: response.status, tournamentId: body.id, markerMatched: body.name.startsWith(fixture.marker) });
  }
  const result = { result: "passed", timestamp: new Date().toISOString(), fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId,
    database: { name: row.db, role: row.role, address: row.address, port: Number(row.port), superuser: row.superuser, revision: Number(row.revision), currentBid: Number(row.current_bid), leadingTeamId: row.leading_team_id },
    requestPath: ["browser/frontend 127.0.0.1:5290", "vite API proxy 127.0.0.1:4102", "fault proxy target 127.0.0.1:4100", "PostgreSQL 127.0.0.1:55432/bidwar_test"],
    correlationId, responses, excludedFrontend: "127.0.0.1:5174 (not contacted)" };
  await mkdir(evidenceDir, { recursive: true });
  await writeFile(path.join(evidenceDir, "phase0-network-path.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} finally { await db.end(); }
