import { randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const execFileAsync = promisify(execFile);
const require = createRequire(path.join(repoRoot, "artifacts", "api-server", "package.json"));
const Redis = require("ioredis");
const [fixtureArg] = process.argv.slice(2);
if (!fixtureArg) throw new Error("Pass a fresh isolated synthetic auction fixture.");
const fixture = JSON.parse(await readFile(path.resolve(fixtureArg), "utf8"));
const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test" || fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-/.test(fixture.marker)) throw new Error("Refusing outage test outside the marked local test fixture.");
if (process.env.REDIS_URL !== "redis://localhost:6379") throw new Error("Refusing outage test outside loopback test Redis.");
const adminPassword = process.env.ADMIN_PASSWORD?.trim();
if (!adminPassword) throw new Error("Test-only authorized diagnostics password is unavailable.");
const [ownerA, ownerB] = fixture.teams;
const workDir = path.join(repoRoot, "tmp", "bidwar-runtime-test", "api-redis");
const stamp = randomUUID();
const signalPath = path.join(workDir, `outage-${stamp}.signal`);
const now = () => new Date().toISOString();
const report = { startedAt: now(), fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId, database: "127.0.0.1:55432/bidwar_test", redis: "localhost:6379 local test Memurai", result: "IN_PROGRESS" };
await mkdir(workDir, { recursive: true });
await rm(signalPath, { force: true });
const pg = new Client({ connectionString });
await pg.connect();

async function authenticate(port, owner) {
  const response = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/teams/${owner.id}/verify-access`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: owner.accessCode }) });
  const body = await response.json();
  if (!response.ok || body.valid !== true) throw new Error(`Owner access authentication failed on test API ${port} (HTTP ${response.status}).`);
  const cookies = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
  const cookie = cookies.map(x => x.split(";")[0]).find(x => x.startsWith("bidwar_owner=") && x.length > 30);
  if (!cookie) throw new Error(`Test API ${port} did not issue an owner session cookie.`);
  const session = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/teams/${owner.id}/owner-session`, { headers: { cookie } });
  if (!session.ok || (await session.json()).verified !== true) throw new Error(`Owner session verification failed on test API ${port}.`);
  return cookie;
}

async function readOneSse(port, cookie, lastEventId) {
  const controller = new AbortController();
  const headers = { cookie, accept: "text/event-stream" };
  if (lastEventId != null) headers["Last-Event-ID"] = String(lastEventId);
  const response = await fetch(`http://127.0.0.1:${port}/api/tournaments/${fixture.tournamentId}/auction/events`, { headers, signal: controller.signal });
  if (!response.ok || !response.body) throw new Error(`SSE request to test API ${port} failed (HTTP ${response.status}).`);
  const reader = response.body.getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("SSE stream closed before an auction event arrived.");
      buffer += new TextDecoder().decode(value, { stream: true });
      const idx = buffer.indexOf("\n\n");
      if (idx < 0) continue;
      const frame = buffer.slice(0, idx);
      const id = frame.split(/\r?\n/).find(line => line.startsWith("id:"))?.slice(3).trim();
      const data = frame.split(/\r?\n/).find(line => line.startsWith("data:"))?.slice(5).trim();
      if (!data) continue;
      return { id: id ? Number(id) : null, event: JSON.parse(data) };
    }
  } finally { controller.abort(); await reader.cancel().catch(() => {}); }
}

async function apiDiagnostics(port) {
  const login = await fetch(`http://127.0.0.1:${port}/api/auth/admin/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: adminPassword }) });
  if (!login.ok) throw new Error(`Authorized test diagnostics login failed on API ${port}.`);
  const body = await login.json();
  if (body.adminLevel !== "master") throw new Error(`Authorized diagnostics role mismatch on API ${port}.`);
  const cookies = login.headers.getSetCookie?.() ?? [login.headers.get("set-cookie") ?? ""];
  const cookie = cookies.map(x => x.split(";")[0]).find(x => x.startsWith("bidwar_auth=") && x.length > 30);
  if (!cookie) throw new Error(`Authorized diagnostics cookie missing on API ${port}.`);
  const result = await fetch(`http://127.0.0.1:${port}/api/auth/admin/diagnostics/startup`, { headers: { cookie } });
  if (!result.ok) throw new Error(`Authorized Redis diagnostics failed on API ${port}.`);
  const redis = (await result.json()).redis;
  return { apiPort: port, status: redis.status, commandClientStatus: redis.commandClientStatus, subscriberClientStatus: redis.subscriberClientStatus, ready: redis.status === "ready" && redis.commandClientStatus === "ready" && redis.subscriberClientStatus === "ready" };
}

async function runPowerShell(file, args) {
  const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...args], { cwd: repoRoot, timeout: 90000, windowsHide: true, maxBuffer: 1024 * 1024 });
  return stdout.trim();
}

let outageChild;
let redisWasRestored = false;
try {
  const stateQuery = await pg.query(`SELECT t.name,s.current_player_id,s.current_bid,s.current_bid_team_id,s.revision,s.status,s.timer_ends_at::timestamptz AS timer_ends_at
    FROM tournaments t JOIN auction_sessions s ON s.tournament_id=t.id WHERE t.id=$1`, [fixture.tournamentId]);
  const initial = stateQuery.rows[0];
  if (!initial || !initial.name.includes(fixture.marker) || initial.status !== "active" || Number(initial.current_bid) !== 100000 || initial.current_bid_team_id != null || initial.timer_ends_at <= new Date()) throw new Error("Fresh synthetic auction marker or opening state did not verify.");
  const [cookieA, cookieB] = await Promise.all([authenticate(4100, ownerA), authenticate(4101, ownerB)]);
  const opening = await readOneSse(4101, cookieB, null);
  if (opening.event.type !== "auction_state" || Number(opening.event.state?.currentBid) !== 100000) throw new Error("Owner B did not receive the expected pre-outage authoritative state.");
  const beforeRevision = Number(initial.revision);
  report.preOutage = { at: now(), sseApi: 4101, lastEventId: opening.id ?? opening.event.version, stateRevision: beforeRevision, currentBid: 100000 };

  outageChild = await import("node:child_process").then(({ spawn }) => spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(repoRoot, "scripts", "runtime-test", "local-redis-controlled-outage.ps1"), "-SignalPath", signalPath, "-HoldDownSeconds", "8"], { cwd: repoRoot, windowsHide: true, stdio: "ignore" }));
  const outageDeadline = Date.now() + 15000;
  while (Date.now() < outageDeadline) {
    try { await readFile(signalPath); break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  try { await readFile(signalPath); } catch { throw new Error("Controlled local Redis outage did not signal its start."); }
  report.outageStartedAt = (await readFile(signalPath, "utf8")).trim();
  const redisProbe = new Redis(process.env.REDIS_URL, { connectTimeout: 500, maxRetriesPerRequest: 1, retryStrategy: () => null });
  let isDown = false;
  try { await redisProbe.ping(); } catch { isDown = true; } finally { redisProbe.disconnect(); }
  if (!isDown) throw new Error("Local Redis was not observed down before the test bid.");
  report.apiDiagnosticsDuringOutage = await Promise.all([apiDiagnostics(4100), apiDiagnostics(4101)]);

  const key = randomUUID();
  const correlationId = randomUUID();
  const body = { teamId: ownerA.id, amount: 100000 };
  const response = await fetch(`http://127.0.0.1:4100/api/tournaments/${fixture.tournamentId}/auction/bid`, { method: "POST", headers: { "content-type": "application/json", cookie: cookieA, "Idempotency-Key": key, "X-Test-Correlation-ID": correlationId }, body: JSON.stringify(body) });
  const bidResponse = await response.json();
  if (!response.ok || bidResponse.bidAck !== true) throw new Error(`Bid during local Redis outage did not commit successfully (HTTP ${response.status}; error=${String(bidResponse.error ?? "none")}).`);
  report.outageBid = { at: now(), apiPort: 4100, correlationId, idempotencyKeyRedacted: `${key.slice(0, 8)}…${key.slice(-4)}`, payloadFingerprint: createHash("sha256").update(JSON.stringify({ tournamentId: fixture.tournamentId, teamId: ownerA.id, playerId: initial.current_player_id, amount: 100000 })).digest("hex"), httpStatus: response.status, bidAck: true, currentBid: bidResponse.currentBid, currentBidTeamId: bidResponse.currentBidTeamId, eventVersion: bidResponse.eventVersion };

  const redis = new Redis(process.env.REDIS_URL, { connectTimeout: 1000, maxRetriesPerRequest: 1, retryStrategy: n => n > 5 ? null : 200 });
  const redisDeadline = Date.now() + 35000;
  while (Date.now() < redisDeadline) {
    try { if (await redis.ping() === "PONG") { redisWasRestored = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!redisWasRestored) throw new Error("Local test Redis did not return to PING-ready state.");
  const info = await redis.info("server");
  report.redisRestoredAt = now();
  report.redisVersion = info.match(/^redis_version:(.+)$/m)?.[1] ?? "unknown";
  await redis.quit();
  if (outageChild.exitCode == null) await new Promise(resolve => outageChild.once("exit", resolve));

  const persisted = await pg.query(`SELECT s.revision,s.current_bid,s.current_bid_team_id,
      (SELECT count(*)::int FROM auction_bid_events b WHERE b.tournament_id=$1 AND b.player_id=$2) AS bid_events,
      (SELECT json_agg(json_build_object('id',b.id,'teamId',b.team_id,'amount',b.bid_amount) ORDER BY b.id) FROM auction_bid_events b WHERE b.tournament_id=$1 AND b.player_id=$2) AS rows
    FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId, initial.current_player_id]);
  const committed = persisted.rows[0];
  if (Number(committed.revision) !== beforeRevision + 1 || Number(committed.current_bid) !== 100000 || Number(committed.current_bid_team_id) !== ownerA.id || Number(committed.bid_events) !== 1) throw new Error("PostgreSQL does not show exactly one authoritative outage bid mutation.");
  report.postgresAfterOutageBid = { revision: Number(committed.revision), currentBid: Number(committed.current_bid), leaderTeamId: Number(committed.current_bid_team_id), bidEventCount: Number(committed.bid_events), bidEventRows: committed.rows };

  report.apiRestarts = [];
  for (const port of [4100, 4101]) report.apiRestarts.push({ port, evidence: await runPowerShell(path.join(repoRoot, "scripts", "runtime-test", "restart-test-api.ps1"), ["-Port", String(port)]) });
  report.apiDiagnosticsAfterRestart = await Promise.all([apiDiagnostics(4100), apiDiagnostics(4101)]);
  if (report.apiDiagnosticsAfterRestart.some(x => !x.ready)) throw new Error("One or both APIs did not restore Redis readiness after guarded restart.");

  const recoveredCookieB = await authenticate(4101, ownerB);
  const recovered = await readOneSse(4101, recoveredCookieB, report.preOutage.lastEventId);
  const event = recovered.event;
  const recoveredBid = event.type === "auction_state" ? Number(event.state?.currentBid) : Number(event.currentBid);
  const recoveredTeam = event.type === "auction_state" ? Number(event.state?.currentBidTeamId) : Number(event.currentBidTeamId);
  const recoveredRevision = event.type === "auction_state" ? Number(event.state?.revision ?? event.version) : Number(event.version);
  if (!["auction_state", "bid"].includes(event.type) || recoveredBid !== 100000 || recoveredTeam !== ownerA.id || recoveredRevision < Number(committed.revision)) throw new Error("Reconnect did not recover the missed bid from authoritative PostgreSQL state.");
  report.reconnectRecovery = { at: now(), owner: "B", apiPort: 4101, lastEventId: report.preOutage.lastEventId, receivedType: event.type, receivedVersion: event.version, frameId: recovered.id, currentBid: recoveredBid, currentBidTeamId: recoveredTeam, auctionRevision: recoveredRevision, verifiedAgainstPostgres: true, result: "PASS" };
  report.result = "PASS_WITH_API_RESTART_REQUIRED";
  report.completedAt = now();
  const out = path.join(workDir, "api-outage-reconciliation.json");
  await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ result: report.result, outputPath: out, marker: report.fixtureMarker, tournamentId: report.tournamentId, outageStartedAt: report.outageStartedAt, redisRestoredAt: report.redisRestoredAt, apiDiagnosticsDuringOutage: report.apiDiagnosticsDuringOutage, apiDiagnosticsAfterRestart: report.apiDiagnosticsAfterRestart, postgresAfterOutageBid: report.postgresAfterOutageBid, reconnectRecovery: report.reconnectRecovery }, null, 2));
} catch (error) {
  report.result = "FAIL";
  report.failure = String(error?.message ?? error);
  report.completedAt = now();
  const out = path.join(workDir, "api-outage-reconciliation-failed.json");
  await writeFile(out, `${JSON.stringify(report, null, 2)}\n`).catch(() => {});
  throw error;
} finally {
  await pg.end();
  if (outageChild?.exitCode == null && outageChild?.pid) outageChild.kill();
  if (redisWasRestored) {
    const finalPing = new Redis(process.env.REDIS_URL, { connectTimeout: 1000, maxRetriesPerRequest: 1, retryStrategy: () => null });
    await finalPing.ping().catch(() => {});
    await finalPing.quit().catch(() => finalPing.disconnect());
  }
}
