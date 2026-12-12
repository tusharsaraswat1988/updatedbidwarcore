import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test") {
  throw new Error("Refusing auth verification outside 127.0.0.1:55432/bidwar_test.");
}

const manifestPath = path.resolve(
  process.argv[2] ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "step3b-fixture.json"),
);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (!/^STEP3B-[A-Z0-9-]+$/.test(manifest.marker)) {
  throw new Error("Invalid Step 3B manifest marker.");
}

const primary = manifest.tournaments.primary;
if (!primary || primary.teams.length !== 50) {
  throw new Error(`Expected 50 primary teams in manifest, got ${primary?.teams?.length ?? 0}.`);
}

const ports = [4100, 4101];
const verified = [];

for (let i = 0; i < primary.teams.length; i++) {
  const team = primary.teams[i];
  const port = ports[i % 2];
  const verifyRes = await fetch(
    `http://127.0.0.1:${port}/api/tournaments/${primary.tournamentId}/teams/${team.id}/verify-access`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: team.accessCode }),
    },
  );
  const verifyBody = await verifyRes.json();
  if (!verifyRes.ok || verifyBody.valid !== true) {
    throw new Error(`Owner ${team.label} (teamId=${team.id}) verify-access failed on port ${port}: HTTP ${verifyRes.status}`);
  }
  const setCookies = verifyRes.headers.getSetCookie?.() ?? [verifyRes.headers.get("set-cookie") ?? ""];
  const cookie = setCookies.map((c) => c.split(";")[0]).find((c) => c.startsWith("bidwar_owner=") && c.length > 30);
  if (!cookie) {
    throw new Error(`Owner ${team.label} did not receive a valid bidwar_owner cookie from port ${port}.`);
  }

  // Verify session on the OTHER API instance to prove shared DB/cookie session portability across 4100 <-> 4101
  const otherPort = ports[(i + 1) % 2];
  const sessionRes = await fetch(
    `http://127.0.0.1:${otherPort}/api/tournaments/${primary.tournamentId}/teams/${team.id}/owner-session`,
    { headers: { cookie } },
  );
  const sessionBody = await sessionRes.json();
  if (!sessionRes.ok || sessionBody.verified !== true) {
    throw new Error(`Cross-instance owner-session check failed for ${team.label} on port ${otherPort}.`);
  }
  verified.push({ teamId: team.id, label: team.label, issuedByPort: port, verifiedOnPort: otherPort });
}

const client = new Client({ connectionString });
await client.connect();
try {
  const dbCount = await client.query(
    "SELECT count(*)::int AS active_sessions FROM owner_sessions WHERE tournament_id = $1",
    [primary.tournamentId],
  );
  console.log(JSON.stringify({
    result: "passed",
    marker: manifest.marker,
    tournamentId: primary.tournamentId,
    authenticatedOwners: verified.length,
    dbActiveOwnerSessions: dbCount.rows[0].active_sessions,
    crossInstanceVerified: true,
    portsTested: ports,
  }, null, 2));
} finally {
  await client.end();
}
