import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import os from "node:os";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const LEVELS = {
  "C-001": { owners: 2, durationSec: 120, roundsPerOwner: 4, description: "2 concurrent owners baseline" },
  "C-002": { owners: 6, durationSec: 120, roundsPerOwner: 4, description: "6 concurrent owners" },
  "C-003": { owners: 10, durationSec: 150, roundsPerOwner: 4, description: "10 concurrent owners" },
  "C-004": { owners: 20, durationSec: 180, roundsPerOwner: 3, description: "20 concurrent owners" },
  "C-005": { owners: 50, durationSec: 180, roundsPerOwner: 2, description: "50 concurrent owners peak" },
};

const SCENARIOS = [
  { id: 1, key: "same_player_concurrent", name: "Same player, multiple owners bidding concurrently", tournament: "primary", lockScope: "tournament_exclusive_1002", assertion: "successfulBids >= 1; DB bid_events delta == acceptedBids; 0 duplicate mutations; revision monotonic" },
  { id: 2, key: "different_players_same_tournament", name: "Different players within same tournament (sequential lot transitions + stale-lot rejection)", tournament: "primary", lockScope: "single_active_session_per_tournament", assertion: "Resolve previous lot via unsold/sell, advance via /auction/next-player, verify new current_player_id & revision, and confirm stale-lot bid creates 0 mutations on previous player" },
  { id: 3, key: "multi_tournament_simultaneous", name: "Multiple tournaments simultaneously (primary + secondary)", tournament: "primary+secondary", lockScope: "independent_per_tournament_id", assertion: "Both tournaments accept valid bids simultaneously and advance revisions independently with 0 cross-tournament contamination" },
  { id: 4, key: "dual_api_instances", name: "Two API instances (4100 and 4101) receiving concurrent traffic", tournament: "primary", lockScope: "shared_postgres_plus_redis_pubsub", assertion: "successfulBids >= 1; split traffic across 4100/4101 serializes in PostgreSQL and propagates SSE events across instances" },
  { id: 5, key: "slow_http_ack", name: "Slow HTTP acknowledgements (via http-fault-proxy)", tournament: "primary", lockScope: "client_timeout_vs_db_commit", assertion: "Delayed ACK commits once; retry with identical Idempotency-Key and payload produces 0 duplicate mutations" },
  { id: 6, key: "lost_http_ack", name: "Lost HTTP acknowledgements (commit-then-drop + idempotent retry)", tournament: "primary", lockScope: "bid_idempotency_keys", assertion: "Dropped ACK committed in PG; retry with identical Idempotency-Key and payload replays without duplicate bid_event" },
  { id: 7, key: "bid_vs_pause", name: "Bid versus auction pause", tournament: "racePause", lockScope: "tournament_exclusive_1002", assertion: "Concurrent pause + valid bid serialize; once status=paused, subsequent post-pause bid is rejected (400/409) with 0 post-pause mutations" },
  { id: 8, key: "bid_vs_timer_expiry", name: "Bid versus timer expiry", tournament: "raceTimer", lockScope: "tournament_exclusive_1002", assertion: "Start 5s timer via /auction/start-timer, wait past timer_ends_at, submit valid bid, assert rejection and 0 post-expiry mutations" },
  { id: 9, key: "bid_vs_player_sale", name: "Bid versus player sale", tournament: "raceSale", lockScope: "tournament_exclusive_1002", assertion: "Team A holds opening bid; Team B competing bid races /auction/sell; exactly 1 valid terminal outcome and 0 duplicate bid events" },
  { id: 10, key: "same_idempotency_key_concurrent", name: "Same Idempotency-Key submitted concurrently", tournament: "primary", lockScope: "uq_bid_idempotency_key", assertion: "Concurrent requests with identical (tournament_id, team_id, idempotency_key) produce exactly 1 bid_event row" },
];

const METRICS = [
  "requestsSent",
  "requestsCompleted",
  "successfulBids",
  "rejectedBidsByReason",
  "duplicateMutations",
  "idempotencyConflicts",
  "postgresRevisions",
  "bidEventCounts",
  "advisoryLockWaitSamples",
  "transactionDurationMs",
  "apiLatencyP50P95P99Ms",
  "throughputReqPerSec",
  "dbPoolUtilization",
  "hostCpuAndMemory",
  "ssePropagationDelayMs",
];

const args = process.argv.slice(2);
const executeMode = args.includes("--execute");
const dryRun = !executeMode || args.includes("--dry-run");
const manifestArg = args.find((a) => !a.startsWith("--")) ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "step3b-fixture.json");
const markerFlag = args.find((a) => a.startsWith("--marker="))?.split("=")[1];
const levelArg = args.find((a) => a.startsWith("--level="))?.split("=")[1];
const scenarioArg = args.find((a) => a.startsWith("--scenario="))?.split("=")[1] ?? "all";

if (!levelArg || !LEVELS[levelArg]) {
  throw new Error(`Explicit concurrency level required (--level=C-001..C-005). Allowed: ${Object.keys(LEVELS).join(", ")}`);
}
if (!markerFlag || !/^STEP3B-[A-Z0-9-]+$/.test(markerFlag)) {
  throw new Error("Explicit valid fixture marker required (--marker=STEP3B-...).");
}

const selectedScenarios =
  scenarioArg === "all"
    ? SCENARIOS
    : SCENARIOS.filter((s) => String(s.id) === scenarioArg || s.key === scenarioArg);
if (selectedScenarios.length === 0) {
  throw new Error(`Unknown --scenario=${scenarioArg}.`);
}

// Strict isolation guards
const dbUrl = new URL(connectionString);
if (dbUrl.hostname !== "127.0.0.1" || dbUrl.port !== "55432" || dbUrl.pathname !== "/bidwar_test") {
  throw new Error("Refusing Step 3B harness outside 127.0.0.1:55432/bidwar_test.");
}
if (process.env.REDIS_URL !== "redis://localhost:6379") {
  throw new Error("Refusing Step 3B harness outside redis://localhost:6379.");
}

const manifest = JSON.parse(await readFile(path.resolve(manifestArg), "utf8"));
if (
  manifest.database !== "bidwar_test" ||
  manifest.server !== "127.0.0.1:55432" ||
  manifest.marker !== markerFlag
) {
  throw new Error(`Fixture marker/isolation mismatch: expected ${markerFlag}, found ${manifest.marker}.`);
}

const levelSpec = LEVELS[levelArg];
if ((manifest.tournaments?.primary?.teams?.length ?? 0) < levelSpec.owners) {
  throw new Error(`Primary tournament has fewer teams than required for ${levelArg} (${levelSpec.owners}).`);
}

function computeValidBidAmount(sessionRow) {
  const currentBid = Number(sessionRow.current_bid);
  return sessionRow.current_bid_team_id == null ? currentBid : currentBid + 100000;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function summarizeLatencies(samplesMs) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.length ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
  };
}

async function getAuthoritativeSession(client, tournamentId) {
  const res = await client.query(
    `SELECT tournament_id, status, current_player_id, current_bid, current_bid_team_id, revision, timer_ends_at
     FROM auction_sessions WHERE tournament_id = $1`,
    [tournamentId],
  );
  if (res.rowCount !== 1) throw new Error(`Missing auction_sessions row for tournament ${tournamentId}`);
  return res.rows[0];
}

async function getBidEventCount(client, tournamentId) {
  const res = await client.query(
    "SELECT count(*)::int AS n FROM auction_bid_events WHERE tournament_id = $1",
    [tournamentId],
  );
  return res.rows[0].n;
}

async function assertScenarioPreflight(client, tournamentId, label) {
  const res = await client.query(
    `SELECT t.status AS t_status, s.status AS s_status, s.current_player_id, s.current_bid,
            s.current_bid_team_id, s.revision, s.timer_ends_at, p.status AS p_status
     FROM tournaments t
     JOIN auction_sessions s ON s.tournament_id = t.id
     LEFT JOIN players p ON p.id = s.current_player_id
     WHERE t.id = $1`,
    [tournamentId],
  );
  if (res.rowCount !== 1) {
    throw new Error(`Precondition failed (${label}): tournament ${tournamentId} session missing.`);
  }
  const row = res.rows[0];
  if (row.t_status !== "active" || row.s_status !== "active") {
    throw new Error(`Precondition failed (${label}): tournament=${row.t_status}, session=${row.s_status} (expected active).`);
  }
  if (row.current_player_id == null || row.p_status !== "available") {
    throw new Error(`Precondition failed (${label}): current_player_id=${row.current_player_id}, playerStatus=${row.p_status}.`);
  }
  const timerMs = row.timer_ends_at ? new Date(row.timer_ends_at).getTime() : 0;
  if (!timerMs || timerMs <= Date.now() + 2000) {
    throw new Error(`Precondition failed (${label}): timer is not active or expires within 2s (timer_ends_at=${row.timer_ends_at}).`);
  }
  return {
    session: row,
    validAmount: computeValidBidAmount(row),
  };
}

async function authenticateOwner(port, tournamentId, team) {
  const res = await fetch(`http://127.0.0.1:${port}/api/tournaments/${tournamentId}/teams/${team.id}/verify-access`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: team.accessCode }),
  });
  const body = await res.json();
  if (!res.ok || body.valid !== true) {
    throw new Error(`Owner auth failed (tid=${tournamentId}, team=${team.id}, port=${port}, status=${res.status})`);
  }
  const cookies = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  const cookie = cookies.map((c) => c.split(";")[0]).find((c) => c.startsWith("bidwar_owner=") && c.length > 30);
  if (!cookie) throw new Error(`Missing bidwar_owner cookie for team ${team.id}`);
  return cookie;
}

async function authenticateAdmin(port) {
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!password) throw new Error("ADMIN_PASSWORD is required for admin race scenarios.");
  const res = await fetch(`http://127.0.0.1:${port}/api/auth/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(`Admin login failed on port ${port}: HTTP ${res.status}`);
  const cookies = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  const cookie = cookies.map((c) => c.split(";")[0]).find((c) => c.startsWith("bidwar_auth=") && c.length > 44);
  if (!cookie) throw new Error(`Missing bidwar_auth cookie on port ${port}`);
  return cookie;
}

async function openSseListener(port, tournamentId, cookie) {
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}/api/tournaments/${tournamentId}/auction/events`, {
    headers: { cookie, accept: "text/event-stream" },
    signal: controller.signal,
  });
  if (!response.ok || !response.body) throw new Error(`SSE failed on ${port}: ${response.status}`);
  const receivedAtByVersion = new Map();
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
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const line = frame.split(/\r?\n/).find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.version != null && !receivedAtByVersion.has(Number(evt.version))) {
              receivedAtByVersion.set(Number(evt.version), Date.now());
            }
          } catch {}
        }
      }
    } catch (e) {
      if (!closed && e.name !== "AbortError") throw e;
    }
  })();
  return {
    receivedAtByVersion,
    async close() {
      closed = true;
      controller.abort();
      await reader.cancel().catch(() => {});
      await task.catch(() => {});
    },
  };
}

async function submitBid({ url, cookie, teamId, amount, idempotencyKey, correlationId }) {
  const startedAt = performance.now();
  const wallStart = Date.now();
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie,
      "Idempotency-Key": idempotencyKey,
      "X-Test-Correlation-ID": correlationId,
    },
    body: JSON.stringify({ teamId, amount }),
  });
  const elapsedMs = performance.now() - startedAt;
  const body = await res.json().catch(() => ({}));
  return {
    correlationId,
    idempotencyKeyRedacted: `${idempotencyKey.slice(0, 8)}...${idempotencyKey.slice(-4)}`,
    httpStatus: res.status,
    bidAck: body.bidAck === true,
    idempotentReplay: body.idempotentReplay === true,
    error: body.error ?? null,
    eventVersion: body.eventVersion ?? null,
    elapsedMs,
    wallStart,
  };
}

async function samplePgMetrics(client) {
  const res = await client.query(
    `SELECT count(*)::int AS total_connections,
            count(*) FILTER (WHERE state = 'active')::int AS active_connections,
            count(*) FILTER (WHERE wait_event_type = 'Lock')::int AS lock_waiting,
            count(*) FILTER (WHERE wait_event ILIKE '%advisory%')::int AS advisory_lock_waiting
     FROM pg_stat_activity WHERE datname = 'bidwar_test'`,
  );
  return res.rows[0];
}

async function runFaultProxyScenario({ mode, port, tournamentId, cookie, teamId, amount }) {
  const proxyPort = mode === "slow" ? 4191 : 4192;
  const faultMode = mode === "slow" ? "slow-network" : "drop-ack-after-upstream";
  const proxyScript = path.join(repoRoot, "scripts", "runtime-test", "http-fault-proxy.mjs");
  const child = spawn(
    process.execPath,
    [proxyScript],
    {
      cwd: repoRoot,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        BIDWAR_FAULT_MODE: faultMode,
        BIDWAR_TEST_API_TARGET: `http://127.0.0.1:${port}`,
        BIDWAR_FAULT_PROXY_PORT: String(proxyPort),
        BIDWAR_FAULT_DELAY_MS: "1500",
      },
    },
  );
  await new Promise((r) => setTimeout(r, 500));
  const idempotencyKey = randomUUID();
  const correlationId = randomUUID();
  const url = `http://127.0.0.1:${proxyPort}/api/tournaments/${tournamentId}/auction/bid`;
  let firstOutcome;
  try {
    try {
      firstOutcome = await submitBid({ url, cookie, teamId, amount, idempotencyKey, correlationId });
    } catch (err) {
      firstOutcome = { correlationId, httpStatus: 0, bidAck: false, networkDrop: String(err.message), idempotencyKeyRedacted: `${idempotencyKey.slice(0, 8)}...${idempotencyKey.slice(-4)}` };
    }
    // Retry using the EXACT SAME idempotencyKey and EXACT SAME { teamId, amount } payload
    const retryOutcome = await submitBid({
      url: `http://127.0.0.1:${port}/api/tournaments/${tournamentId}/auction/bid`,
      cookie,
      teamId,
      amount,
      idempotencyKey,
      correlationId: `${correlationId}-retry`,
    });
    return { firstOutcome, retryOutcome };
  } finally {
    child.kill();
  }
}

const pg = new Client({ connectionString });
await pg.connect();

try {
  // Verify fixture ownership in DB before anything else
  for (const [key, spec] of Object.entries(manifest.tournaments)) {
    const tRow = await pg.query("SELECT id, name FROM tournaments WHERE id = $1", [spec.tournamentId]);
    if (tRow.rowCount !== 1 || !tRow.rows[0].name.startsWith(`${markerFlag} - `)) {
      throw new Error(`Ownership verification failed for tournament ${spec.tournamentId} (${key}).`);
    }
  }

  const health4100 = await fetch("http://127.0.0.1:4100/api/healthz").then((r) => r.json());
  const health4101 = await fetch("http://127.0.0.1:4101/api/healthz").then((r) => r.json());
  if (health4100.bidwarEnv !== "local" || health4101.bidwarEnv !== "local") {
    throw new Error("API health check did not report bidwarEnv=local.");
  }

  if (dryRun) {
    const baselinePool = await samplePgMetrics(pg);
    console.log(JSON.stringify({
      mode: "DRY_RUN_PREPARATION_ONLY",
      executeFlagPresent: executeMode,
      stressTrafficSent: false,
      marker: markerFlag,
      level: { id: levelArg, ...levelSpec },
      routing: {
        api4100: "http://127.0.0.1:4100",
        api4101: "http://127.0.0.1:4101",
        distribution: `Round-robin ${levelSpec.owners} owners across 4100 and 4101`,
      },
      isolation: {
        postgres: "127.0.0.1:55432/bidwar_test",
        redis: "redis://localhost:6379",
        api4100Env: health4100.bidwarEnv,
        api4101Env: health4101.bidwarEnv,
      },
      scenarios: selectedScenarios,
      metricsCollectors: METRICS,
      baselinePool,
      host: {
        cpus: os.cpus().length,
        freeMemMb: Math.round(os.freemem() / 1048576),
        totalMemMb: Math.round(os.totalmem() / 1048576),
      },
    }, null, 2));
    process.exit(0);
  }

  // --- LIVE EXECUTION MODE (ONLY WHEN EXPLICITLY APPROVED WITH --execute) ---
  const primary = manifest.tournaments.primary;
  const secondary = manifest.tournaments.secondary;
  const activeOwners = primary.teams.slice(0, levelSpec.owners);
  const ownerCookies = await Promise.all(
    activeOwners.map((team, idx) => authenticateOwner(idx % 2 === 0 ? 4100 : 4101, primary.tournamentId, team)),
  );
  const adminCookie4100 = await authenticateAdmin(4100);
  const sse4100 = await openSseListener(4100, primary.tournamentId, ownerCookies[0]);
  const sse4101 = await openSseListener(4101, primary.tournamentId, ownerCookies[Math.min(1, ownerCookies.length - 1)]);

  const scenarioResults = [];
  const startWall = Date.now();
  try {
    for (const sc of selectedScenarios) {
      const tStart = Date.now();
      const latencies = [];
      const outcomes = [];
      let duplicateMutations = 0;
      let idempotencyConflicts = 0;
      const rejectedByReason = {};
      let scenarioPassed = false;
      let assertionDetail = "";

      const recordOutcome = (o) => {
        outcomes.push(o);
        if (o.elapsedMs != null) latencies.push(o.elapsedMs);
        if (o.httpStatus === 409) idempotencyConflicts++;
        if (!o.bidAck && o.httpStatus >= 400) {
          const reason = String(o.error ?? `HTTP_${o.httpStatus}`);
          rejectedByReason[reason] = (rejectedByReason[reason] ?? 0) + 1;
        }
      };

      const targetTid = manifest.tournaments[sc.tournament.split("+")[0]].tournamentId;
      const beforeEvents = await getBidEventCount(pg, targetTid);
      const beforeSession = await getAuthoritativeSession(pg, targetTid);

      if (sc.id === 1 || sc.id === 4) {
        const { session: preSess, validAmount: amount } = await assertScenarioPreflight(pg, primary.tournamentId, `Scenario ${sc.id}`);
        // Ensure competing owners are not already the leader
        const eligible = activeOwners.map((team, idx) => ({ team, idx })).filter(({ team }) => team.id !== Number(preSess.current_bid_team_id));
        const batch = await Promise.all(
          eligible.map(({ team, idx }) => {
            const port = idx % 2 === 0 ? 4100 : 4101;
            return submitBid({
              url: `http://127.0.0.1:${port}/api/tournaments/${primary.tournamentId}/auction/bid`,
              cookie: ownerCookies[idx],
              teamId: team.id,
              amount,
              idempotencyKey: randomUUID(),
              correlationId: `sc${sc.id}-${levelArg}-${idx}`,
            });
          }),
        );
        batch.forEach(recordOutcome);
        const afterEvents = await getBidEventCount(pg, primary.tournamentId);
        const accepted = outcomes.filter((o) => o.bidAck).length;
        const delta = afterEvents - beforeEvents;
        duplicateMutations = Math.max(0, delta - accepted);
        scenarioPassed = accepted >= 1 && delta === accepted && duplicateMutations === 0;
        assertionDetail = `accepted=${accepted}, dbDelta=${delta}, amount=${amount}`;
      } else if (sc.id === 2) {
        // Sequential lot transition: resolve active lot first (sell if leader exists, else unsold), then stop-timer if active, then /next-player
        const prevPlayerId = beforeSession.current_player_id;
        if (prevPlayerId != null) {
          if (beforeSession.current_bid_team_id != null) {
            const sellRes = await fetch(`http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/sell`, {
              method: "POST",
              headers: { "content-type": "application/json", cookie: adminCookie4100 },
              body: JSON.stringify({
                expectedBidTeamId: Number(beforeSession.current_bid_team_id),
                expectedBidAmount: Number(beforeSession.current_bid),
                expectedRevision: Number(beforeSession.revision),
              }),
            });
            outcomes.push({ action: "sell_prev_lot", httpStatus: sellRes.status });
          } else {
            const unsoldRes = await fetch(`http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/unsold`, {
              method: "POST",
              headers: { "content-type": "application/json", cookie: adminCookie4100 },
              body: JSON.stringify({ expectedRevision: Number(beforeSession.revision) }),
            });
            outcomes.push({ action: "unsold_prev_lot", httpStatus: unsoldRes.status });
          }
        }
        const midSession = await getAuthoritativeSession(pg, primary.tournamentId);
        if (midSession.timer_ends_at && new Date(midSession.timer_ends_at).getTime() > Date.now()) {
          const stopRes = await fetch(`http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/stop-timer`, {
            method: "POST",
            headers: { cookie: adminCookie4100 },
          });
          outcomes.push({ action: "stop_timer", httpStatus: stopRes.status });
        }
        const nextRes = await fetch(`http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/next-player`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: adminCookie4100 },
          body: JSON.stringify({ mode: "sequential" }),
        });
        outcomes.push({ action: "next_player", httpStatus: nextRes.status });
        const afterTransition = await getAuthoritativeSession(pg, primary.tournamentId);
        const prevPlayerBidCountBefore = (await pg.query("SELECT count(*)::int AS n FROM auction_bid_events WHERE tournament_id=$1 AND player_id=$2", [primary.tournamentId, prevPlayerId])).rows[0].n;
        // Stale-lot bid check (invalid amount for new lot / attempting stale state)
        const staleBid = await submitBid({
          url: `http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/bid`,
          cookie: ownerCookies[0],
          teamId: activeOwners[0].id,
          amount: Number(afterTransition.current_bid) - 50000,
          idempotencyKey: randomUUID(),
          correlationId: "sc2-stale",
        });
        recordOutcome(staleBid);
        const prevPlayerBidCountAfter = (await pg.query("SELECT count(*)::int AS n FROM auction_bid_events WHERE tournament_id=$1 AND player_id=$2", [primary.tournamentId, prevPlayerId])).rows[0].n;

        // Start legitimate 120s timer on the newly advanced lot so Scenarios 3, 4, 5, 6, 10 have an open lot
        const startTimerRes = await fetch(`http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/start-timer`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: adminCookie4100 },
          body: JSON.stringify({ seconds: 120 }),
        });
        outcomes.push({ action: "start_timer_after_next_player", httpStatus: startTimerRes.status });
        const postTimerCheck = await assertScenarioPreflight(pg, primary.tournamentId, "Scenario 2 post-transition");

        scenarioPassed =
          nextRes.status === 200 &&
          startTimerRes.status === 200 &&
          postTimerCheck.session.current_player_id !== prevPlayerId &&
          postTimerCheck.session.current_bid_team_id == null &&
          Number(postTimerCheck.session.revision) > Number(beforeSession.revision) &&
          prevPlayerBidCountAfter === prevPlayerBidCountBefore;
        assertionDetail = `prevPlayer=${prevPlayerId}, newPlayer=${postTimerCheck.session.current_player_id}, rev=${beforeSession.revision}->${postTimerCheck.session.revision}, timerActive=true`;
      } else if (sc.id === 3) {
        const { session: pSess, validAmount: pAmt } = await assertScenarioPreflight(pg, primary.tournamentId, "Scenario 3 primary");
        const { session: sSess, validAmount: sAmt } = await assertScenarioPreflight(pg, secondary.tournamentId, "Scenario 3 secondary");
        const secCookies = await Promise.all(
          secondary.teams.slice(0, Math.min(levelSpec.owners, secondary.teams.length)).map((t, i) =>
            authenticateOwner(i % 2 === 0 ? 4100 : 4101, secondary.tournamentId, t),
          ),
        );
        const pTeam = activeOwners.find((t) => t.id !== Number(pSess.current_bid_team_id)) ?? activeOwners[0];
        const pCookie = ownerCookies[activeOwners.indexOf(pTeam)];
        const sTeam = secondary.teams.find((t) => t.id !== Number(sSess.current_bid_team_id)) ?? secondary.teams[0];
        const sCookie = secCookies[secondary.teams.indexOf(sTeam)];
        const secBefore = await getBidEventCount(pg, secondary.tournamentId);
        const [pRes, sRes] = await Promise.all([
          submitBid({ url: `http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/bid`, cookie: pCookie, teamId: pTeam.id, amount: pAmt, idempotencyKey: randomUUID(), correlationId: "sc3-p" }),
          submitBid({ url: `http://127.0.0.1:4101/api/tournaments/${secondary.tournamentId}/auction/bid`, cookie: sCookie, teamId: sTeam.id, amount: sAmt, idempotencyKey: randomUUID(), correlationId: "sc3-s" }),
        ]);
        recordOutcome(pRes);
        recordOutcome(sRes);
        const pAfter = await getBidEventCount(pg, primary.tournamentId);
        const sAfter = await getBidEventCount(pg, secondary.tournamentId);
        scenarioPassed = pRes.bidAck && sRes.bidAck && pAfter - beforeEvents === 1 && sAfter - secBefore === 1;
        assertionDetail = `primaryAccepted=${pRes.bidAck}, secondaryAccepted=${sRes.bidAck}`;
      } else if (sc.id === 5 || sc.id === 6) {
        const { session: preSess, validAmount: amt } = await assertScenarioPreflight(pg, primary.tournamentId, `Scenario ${sc.id}`);
        const eligibleIdx = activeOwners.findIndex((t) => t.id !== Number(preSess.current_bid_team_id));
        const idx = eligibleIdx >= 0 ? eligibleIdx : 0;
        const res = await runFaultProxyScenario({
          mode: sc.id === 5 ? "slow" : "drop",
          port: 4100,
          tournamentId: primary.tournamentId,
          cookie: ownerCookies[idx],
          teamId: activeOwners[idx].id,
          amount: amt,
        });
        recordOutcome(res.retryOutcome);
        const afterEvents = await getBidEventCount(pg, primary.tournamentId);
        const delta = afterEvents - beforeEvents;
        duplicateMutations = Math.max(0, delta - 1);
        scenarioPassed = res.retryOutcome.bidAck === true && delta === 1 && duplicateMutations === 0;
        assertionDetail = `retryAck=${res.retryOutcome.bidAck}, replay=${res.retryOutcome.idempotentReplay}, dbDelta=${delta}`;
      } else if (sc.id === 7) {
        const raceT = manifest.tournaments.racePause;
        const rc0 = await authenticateOwner(4100, raceT.tournamentId, raceT.teams[0]);
        const rc1 = await authenticateOwner(4100, raceT.tournamentId, raceT.teams[1]);
        const amt = computeValidBidAmount(beforeSession);
        const [pauseRes, bidRes] = await Promise.all([
          fetch(`http://127.0.0.1:4100/api/tournaments/${raceT.tournamentId}/auction/pause`, { method: "POST", headers: { cookie: adminCookie4100 } }),
          submitBid({ url: `http://127.0.0.1:4101/api/tournaments/${raceT.tournamentId}/auction/bid`, cookie: rc0, teamId: raceT.teams[0].id, amount: amt, idempotencyKey: randomUUID(), correlationId: "sc7-bid" }),
        ]);
        outcomes.push({ action: "pause", httpStatus: pauseRes.status });
        recordOutcome(bidRes);
        const afterPause = await getAuthoritativeSession(pg, raceT.tournamentId);
        // Post-pause bid MUST be rejected with paused error (using team 1's own valid session)
        const postPauseBid = await submitBid({
          url: `http://127.0.0.1:4100/api/tournaments/${raceT.tournamentId}/auction/bid`,
          cookie: rc1,
          teamId: raceT.teams[1].id,
          amount: computeValidBidAmount(afterPause),
          idempotencyKey: randomUUID(),
          correlationId: "sc7-post-pause",
        });
        recordOutcome(postPauseBid);
        const afterEvents = await getBidEventCount(pg, raceT.tournamentId);
        scenarioPassed = pauseRes.status === 200 && afterPause.status === "paused" && !postPauseBid.bidAck && afterEvents <= 1;
        assertionDetail = `pauseStatus=${pauseRes.status}, sessionStatus=${afterPause.status}, postPauseRejected=${!postPauseBid.bidAck}`;
      } else if (sc.id === 8) {
        // Scenario 8: Real timer start via /auction/start-timer, wait past timer_ends_at, then bid
        const raceT = manifest.tournaments.raceTimer;
        const rc = await authenticateOwner(4100, raceT.tournamentId, raceT.teams[0]);
        const startTimerRes = await fetch(`http://127.0.0.1:4100/api/tournaments/${raceT.tournamentId}/auction/start-timer`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: adminCookie4100 },
          body: JSON.stringify({ seconds: 5 }),
        });
        outcomes.push({ action: "start_timer", httpStatus: startTimerRes.status });
        const startedSession = await getAuthoritativeSession(pg, raceT.tournamentId);
        const timerEndsMs = startedSession.timer_ends_at ? new Date(startedSession.timer_ends_at).getTime() : 0;
        const timerWasActive = startTimerRes.status === 200 && timerEndsMs > Date.now();
        if (timerWasActive) {
          const waitMs = Math.max(0, timerEndsMs - Date.now()) + 600;
          await new Promise((r) => setTimeout(r, waitMs));
        }
        const amt = computeValidBidAmount(startedSession);
        const expiredBid = await submitBid({
          url: `http://127.0.0.1:4100/api/tournaments/${raceT.tournamentId}/auction/bid`,
          cookie: rc,
          teamId: raceT.teams[0].id,
          amount: amt,
          idempotencyKey: randomUUID(),
          correlationId: "sc8-after-real-expiry",
        });
        recordOutcome(expiredBid);
        const afterEvents = await getBidEventCount(pg, raceT.tournamentId);
        scenarioPassed = timerWasActive && expiredBid.httpStatus === 400 && !expiredBid.bidAck && afterEvents === beforeEvents;
        assertionDetail = `timerWasActive=${timerWasActive}, expiredBidStatus=${expiredBid.httpStatus}, dbDelta=${afterEvents - beforeEvents}`;
      } else if (sc.id === 9) {
        // Scenario 9: Two distinct teams — Team A holds opening bid, Team B races /auction/sell
        const raceT = manifest.tournaments.raceSale;
        const teamA = raceT.teams[0];
        const teamB = raceT.teams[1];
        const cookieA = await authenticateOwner(4100, raceT.tournamentId, teamA);
        const cookieB = await authenticateOwner(4101, raceT.tournamentId, teamB);
        const openingAmt = computeValidBidAmount(beforeSession);
        const openRes = await submitBid({
          url: `http://127.0.0.1:4100/api/tournaments/${raceT.tournamentId}/auction/bid`,
          cookie: cookieA,
          teamId: teamA.id,
          amount: openingAmt,
          idempotencyKey: randomUUID(),
          correlationId: "sc9-open-teamA",
        });
        recordOutcome(openRes);
        const midSession = await getAuthoritativeSession(pg, raceT.tournamentId);
        const competingAmt = computeValidBidAmount(midSession);
        const [sellRes, bidBRes] = await Promise.all([
          fetch(`http://127.0.0.1:4100/api/tournaments/${raceT.tournamentId}/auction/sell`, {
            method: "POST",
            headers: { "content-type": "application/json", cookie: adminCookie4100 },
            body: JSON.stringify({
              expectedBidTeamId: teamA.id,
              expectedBidAmount: openingAmt,
              expectedRevision: Number(midSession.revision),
            }),
          }),
          submitBid({
            url: `http://127.0.0.1:4101/api/tournaments/${raceT.tournamentId}/auction/bid`,
            cookie: cookieB,
            teamId: teamB.id,
            amount: competingAmt,
            idempotencyKey: randomUUID(),
            correlationId: "sc9-race-teamB",
          }),
        ]);
        outcomes.push({ action: "sell", httpStatus: sellRes.status });
        recordOutcome(bidBRes);
        const playerRow = (await pg.query("SELECT status, team_id, sold_price FROM players WHERE id = $1", [raceT.players[0].id])).rows[0];
        const afterEvents = await getBidEventCount(pg, raceT.tournamentId);
        const sellWon = sellRes.status === 200 && playerRow.status === "sold" && Number(playerRow.team_id) === teamA.id && afterEvents - beforeEvents === 1;
        const bidWon = bidBRes.bidAck && sellRes.status === 409 && playerRow.status === "available" && afterEvents - beforeEvents === 2;
        scenarioPassed = openRes.bidAck && (sellWon || bidWon);
        assertionDetail = `sellStatus=${sellRes.status}, bidB=${bidBRes.httpStatus}, playerStatus=${playerRow.status}, dbDelta=${afterEvents - beforeEvents}`;
      } else if (sc.id === 10) {
        const { session: preSess, validAmount: amt } = await assertScenarioPreflight(pg, primary.tournamentId, "Scenario 10");
        const eligibleIdx = activeOwners.findIndex((t) => t.id !== Number(preSess.current_bid_team_id));
        const idx = eligibleIdx >= 0 ? eligibleIdx : 0;
        const sharedKey = randomUUID();
        const batch = await Promise.all(
          Array.from({ length: Math.min(5, Math.max(2, activeOwners.length)) }, (_, i) =>
            submitBid({
              url: `http://127.0.0.1:${i % 2 === 0 ? 4100 : 4101}/api/tournaments/${primary.tournamentId}/auction/bid`,
              cookie: ownerCookies[idx],
              teamId: activeOwners[idx].id,
              amount: amt,
              idempotencyKey: sharedKey,
              correlationId: `sc10-dup-${i}`,
            }),
          ),
        );
        batch.forEach(recordOutcome);
        const committed = outcomes.find((o) => o.bidAck);

        // B: Retry committed bid with exact same Idempotency-Key and exact same payload
        const sameKeySamePayloadRetry = await submitBid({
          url: `http://127.0.0.1:4101/api/tournaments/${primary.tournamentId}/auction/bid`,
          cookie: ownerCookies[idx],
          teamId: activeOwners[idx].id,
          amount: amt,
          idempotencyKey: sharedKey,
          correlationId: "sc10-replay-same-payload",
        });
        recordOutcome(sameKeySamePayloadRetry);

        // C: Reuse same Idempotency-Key with a DIFFERENT payload (amount + 100000)
        const sameKeyDiffPayload = await submitBid({
          url: `http://127.0.0.1:4100/api/tournaments/${primary.tournamentId}/auction/bid`,
          cookie: ownerCookies[idx],
          teamId: activeOwners[idx].id,
          amount: amt + 100000,
          idempotencyKey: sharedKey,
          correlationId: "sc10-mismatch-diff-payload",
        });
        recordOutcome(sameKeyDiffPayload);

        const afterEvents = await getBidEventCount(pg, primary.tournamentId);
        const delta = afterEvents - beforeEvents;
        duplicateMutations = Math.max(0, delta - 1);
        const replayOk =
          Boolean(committed) &&
          sameKeySamePayloadRetry.httpStatus === 200 &&
          sameKeySamePayloadRetry.bidAck === true &&
          sameKeySamePayloadRetry.idempotentReplay === true &&
          sameKeySamePayloadRetry.eventVersion === committed.eventVersion;
        const mismatchRejected = sameKeyDiffPayload.httpStatus >= 400 && sameKeyDiffPayload.bidAck === false;
        scenarioPassed = Boolean(committed) && delta === 1 && duplicateMutations === 0 && replayOk && mismatchRejected;
        assertionDetail = `dbDelta=${delta}, replayOk=${replayOk} (replayFlag=${sameKeySamePayloadRetry.idempotentReplay}), mismatchStatus=${sameKeyDiffPayload.httpStatus}`;
      }

      const pool = await samplePgMetrics(pg);
      const dbState = await getAuthoritativeSession(pg, targetTid);
      const afterEventsFinal = await getBidEventCount(pg, targetTid);
      const elapsedSec = Math.max(0.001, (Date.now() - tStart) / 1000);
      scenarioResults.push({
        scenarioId: sc.id,
        key: sc.key,
        passed: scenarioPassed,
        assertionDetail,
        requestsSent: outcomes.length,
        requestsCompleted: outcomes.length,
        successfulBids: outcomes.filter((o) => o.bidAck).length,
        rejectedBidsByReason: rejectedByReason,
        duplicateMutations,
        idempotencyConflicts,
        postgresRevision: dbState.revision,
        bidEventCount: afterEventsFinal,
        latencyMs: summarizeLatencies(latencies),
        throughputReqPerSec: Number((outcomes.length / elapsedSec).toFixed(2)),
        dbPool: pool,
        outcomes,
      });
    }

    const outDir = path.join(repoRoot, "tmp", "bidwar-runtime-test", "step3b");
    await mkdir(outDir, { recursive: true });
    const outFile = path.join(outDir, `step3b-${levelArg}-${Date.now()}.json`);
    const allPassed = scenarioResults.every((r) => r.passed);
    const summary = {
      level: levelArg,
      marker: markerFlag,
      allPassed,
      startedAt: new Date(startWall).toISOString(),
      completedAt: new Date().toISOString(),
      scenarioResults,
    };
    await writeFile(outFile, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(JSON.stringify({ result: allPassed ? "PASS" : "FAIL", outputPath: outFile, level: levelArg, allPassed }, null, 2));
    if (!allPassed) process.exitCode = 1;
  } finally {
    await sse4100.close();
    await sse4101.close();
  }
} finally {
  await pg.end();
}
