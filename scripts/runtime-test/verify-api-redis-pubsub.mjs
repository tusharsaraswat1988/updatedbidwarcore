import { randomUUID, createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const [fixtureArg] = process.argv.slice(2);
if (!fixtureArg) throw new Error("Pass the existing isolated synthetic fixture JSON path.");
const fixturePath = path.resolve(fixtureArg);
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-/.test(fixture.marker)) {
  throw new Error("Fixture identity is not an approved isolated test fixture.");
}
const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test") {
  throw new Error("Refusing API verification outside isolated PostgreSQL.");
}
if (process.env.REDIS_URL !== "redis://localhost:6379") throw new Error("Refusing API verification without local test Redis.");
const [ownerA, ownerB] = fixture.teams;
if (!ownerA?.accessCode || !ownerB?.accessCode) throw new Error("Fixture owner credentials are missing.");
const now = () => new Date().toISOString();
const report = { startedAt: now(), marker: fixture.marker, tournamentId: fixture.tournamentId, database: "127.0.0.1:55432/bidwar_test", redisEndpoint: "localhost:6379 (local test only)", results: [] };
const client = new Client({ connectionString });
await client.connect();
try {
  const verify = await client.query(`SELECT t.name, s.current_player_id, s.current_bid, s.current_bid_team_id, s.revision, s.status, s.timer_ends_at
    FROM tournaments t JOIN auction_sessions s ON s.tournament_id=t.id WHERE t.id=$1`, [fixture.tournamentId]);
  if (verify.rowCount !== 1 || !verify.rows[0].name.includes(fixture.marker)) throw new Error("Synthetic marker/session verification failed.");
  const initial = verify.rows[0];
  if (initial.status !== "active" || Number(initial.current_bid) !== 100000 || initial.current_bid_team_id != null || new Date(initial.timer_ends_at) <= new Date()) {
    throw new Error("Synthetic auction is not in the expected active opening state.");
  }
  report.initialState = { playerId: initial.current_player_id, currentBid: Number(initial.current_bid), revision: Number(initial.revision), status: initial.status };
  const authenticate = async (port, owner) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/teams/${owner.id}/verify-access`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: owner.accessCode }),
    });
    const body = await response.json();
    if (!response.ok || body.valid !== true) throw new Error(`Owner access verification failed on API ${port} (HTTP ${response.status}).`);
    const setCookies = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
    const cookie = setCookies.map(x => x.split(";")[0]).find(x => x.startsWith("bidwar_owner=") && x.length > 30);
    if (!cookie) throw new Error(`API ${port} did not issue the expected owner session cookie.`);
    const check = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/teams/${owner.id}/owner-session`, { headers: { cookie } });
    if (!check.ok || (await check.json()).verified !== true) throw new Error(`Owner session verification failed on API ${port}.`);
    return cookie;
  };
  const cookieA = await authenticate(4100, ownerA);
  const cookieB = await authenticate(4101, ownerB);
  report.ownerAuthentication = [{ owner: "A", apiPort: 4100, result: "passed" }, { owner: "B", apiPort: 4101, result: "passed" }];

  const stream = async (port, cookie) => {
    const controller = new AbortController();
    const response = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/auction/events`, { headers: { cookie, accept: "text/event-stream" }, signal: controller.signal });
    if (!response.ok || !response.body) throw new Error(`SSE connect to API ${port} failed (${response.status}).`);
    const events = [];
    const waiters = [];
    const reader = response.body.getReader();
    let buffer = "";
    let closed = false;
    const task = (async () => {
      try {
        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += new TextDecoder().decode(value, { stream: true });
          let boundary;
          while ((boundary = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
            const line = frame.split(/\r?\n/).find(x => x.startsWith("data:"));
            if (!line) continue;
            try {
              const data = JSON.parse(line.slice(5).trim());
              events.push(data);
              for (let i = waiters.length - 1; i >= 0; i--) {
                if (waiters[i].predicate(data)) { const [w] = waiters.splice(i, 1); w.resolve(data); }
              }
            } catch {}
          }
        }
      } catch (e) { if (!closed && e.name !== "AbortError") throw e; }
    })();
    return {
      events,
      waitFor(predicate, timeoutMs = 8000) {
        const found = events.find(predicate); if (found) return Promise.resolve(found);
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => { const i = waiters.findIndex(w => w.resolve === resolve); if (i >= 0) waiters.splice(i, 1); reject(new Error(`SSE event timeout on API ${port}.`)); }, timeoutMs);
          waiters.push({ predicate, resolve: x => { clearTimeout(timer); resolve(x); } });
        });
      },
      async close() { closed = true; controller.abort(); await reader.cancel().catch(() => {}); await task.catch(() => {}); },
    };
  };
  const streamA = await stream(4100, cookieA);
  const streamB = await stream(4101, cookieB);
  await Promise.all([streamA.waitFor(e => e.type === "auction_state"), streamB.waitFor(e => e.type === "auction_state")]);
  report.sseConnections = [{ owner: "A", apiPort: 4100, result: "connected + initial authoritative snapshot" }, { owner: "B", apiPort: 4101, result: "connected + initial authoritative snapshot" }];

  const submit = async ({ port, cookie, owner, amount }) => {
    const key = randomUUID();
    const correlationId = randomUUID();
    const started = Date.now();
    const response = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/auction/bid`, {
      method: "POST", headers: { "content-type": "application/json", cookie, "Idempotency-Key": key, "X-Test-Correlation-ID": correlationId },
      body: JSON.stringify({ teamId: owner.id, amount }),
    });
    const body = await response.json();
    const elapsedMs = Date.now() - started;
    if (!response.ok || body.bidAck !== true || Number(body.currentBid) !== amount || Number(body.currentBidTeamId) !== owner.id) {
      throw new Error(`Authenticated bid failed at API ${port} (HTTP ${response.status}; error=${String(body.error ?? "none")}).`);
    }
    const fingerprint = createHash("sha256").update(JSON.stringify({ tournamentId: fixture.tournamentId, teamId: owner.id, playerId: initial.current_player_id, amount })).digest("hex");
    return { port, owner: owner.label, amount, correlationId, keyRedacted: `${key.slice(0, 8)}…${key.slice(-4)}`, payloadFingerprint: fingerprint, httpStatus: response.status, elapsedMs, eventVersion: body.eventVersion, playerId: body.playerId };
  };
  const beforeCount = async () => (await client.query("SELECT count(*)::int AS n FROM auction_bid_events WHERE tournament_id=$1 AND player_id=$2", [fixture.tournamentId, initial.current_player_id])).rows[0].n;
  const initialBidCount = await beforeCount();
  const first = await submit({ port: 4100, cookie: cookieA, owner: ownerA, amount: 100000 });
  const seenByB = await streamB.waitFor(e => e.type === "bid" && Number(e.currentBidTeamId) === ownerA.id && Number(e.currentBid) === 100000);
  const second = await submit({ port: 4101, cookie: cookieB, owner: ownerB, amount: 200000 });
  const seenByA = await streamA.waitFor(e => e.type === "bid" && Number(e.currentBidTeamId) === ownerB.id && Number(e.currentBid) === 200000);
  const dbResults = await client.query(`SELECT s.revision, s.current_bid, s.current_bid_team_id,
      (SELECT count(*)::int FROM auction_bid_events b WHERE b.tournament_id=$1 AND b.player_id=$2) AS bid_count,
      (SELECT count(*)::int FROM bid_idempotency_keys k WHERE k.tournament_id=$1 AND k.team_id=ANY($3::int[]) AND k.status='committed') AS idem_count,
      (SELECT json_agg(json_build_object('id', b.id, 'teamId', b.team_id, 'amount', b.bid_amount) ORDER BY b.id) FROM auction_bid_events b WHERE b.tournament_id=$1 AND b.player_id=$2) AS bid_rows,
      (SELECT json_agg(json_build_object('id', k.id, 'teamId', k.team_id, 'status', k.status, 'fingerprint', k.payload_fingerprint) ORDER BY k.id) FROM bid_idempotency_keys k WHERE k.tournament_id=$1 AND k.team_id=ANY($3::int[]) AND k.status='committed') AS idem_rows
    FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId, initial.current_player_id, [ownerA.id, ownerB.id]]);
  const dbRow = dbResults.rows[0];
  const matching = (dbRow.bid_rows ?? []).filter(b => [100000, 200000].includes(Number(b.amount)));
  const matchingIdem = (dbRow.idem_rows ?? []).filter(k => Number(k.fingerprint?.length ?? 0) > 0);
  const expectedBidCount = initialBidCount + 2;
  if (Number(dbRow.bid_count) !== expectedBidCount || matching.length !== 2 || matchingIdem.length < 2 || Number(dbRow.current_bid) !== 200000 || Number(dbRow.current_bid_team_id) !== ownerB.id) {
    throw new Error("PostgreSQL verification failed: bid mutation count or authoritative state differs from API/SSE results.");
  }
  report.results = [
    { direction: "4100 publishes → 4101 receives", request: first, received: { type: seenByB.type, version: seenByB.version, tournamentId: seenByB.tournamentId, currentBid: seenByB.currentBid, currentBidTeamId: seenByB.currentBidTeamId }, duplicateDeliveryCount: streamB.events.filter(e => e.type === "bid" && Number(e.currentBidTeamId) === ownerA.id && Number(e.currentBid) === 100000).length - 1, result: "PASS" },
    { direction: "4101 publishes → 4100 receives", request: second, received: { type: seenByA.type, version: seenByA.version, tournamentId: seenByA.tournamentId, currentBid: seenByA.currentBid, currentBidTeamId: seenByA.currentBidTeamId }, duplicateDeliveryCount: streamA.events.filter(e => e.type === "bid" && Number(e.currentBidTeamId) === ownerB.id && Number(e.currentBid) === 200000).length - 1, result: "PASS" },
  ];
  report.postgres = { revisionAfter: Number(dbRow.revision), currentBid: Number(dbRow.current_bid), leaderTeamId: Number(dbRow.current_bid_team_id), bidMutationCountBefore: initialBidCount, bidMutationCountAfter: Number(dbRow.bid_count), idempotencyRows: (dbRow.idem_rows ?? []).map(k => ({ id: k.id, teamId: Number(k.teamId), status: k.status, fingerprintPrefix: k.fingerprint.slice(0, 12) })), bidRows: matching };
  if (report.results.some(x => x.duplicateDeliveryCount !== 0)) throw new Error("Duplicate cross-instance SSE delivery observed.");
  await Promise.all([streamA.close(), streamB.close()]);
} finally { await client.end(); }
report.completedAt = now();
const outDir = path.join(repoRoot, "tmp", "bidwar-runtime-test", "api-redis");
await mkdir(outDir, { recursive: true });
const out = path.join(outDir, "api-pubsub-verification.json");
await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ result: "PASS", outputPath: out, marker: report.marker, tournamentId: report.tournamentId, startedAt: report.startedAt, completedAt: report.completedAt, results: report.results, postgres: report.postgres }, null, 2));
