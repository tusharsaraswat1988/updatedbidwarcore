import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const require = createRequire(path.join(repoRoot, "artifacts", "owner-app", "package.json"));
const { chromium } = require("playwright");
const fixture = JSON.parse(await readFile(path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"), "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432") throw new Error("Refusing R-001: non-test fixture.");
const evidenceDir = path.join(repoRoot, "tmp", "bidwar-runtime-test", "step2b-runtime", "R-001");
await mkdir(evidenceDir, { recursive: true });

const db = new Client({ connectionString });
await db.connect();
const baseline = await db.query(`SELECT current_database() db,current_user role,inet_server_addr() address,inet_server_port() port,
  (SELECT name FROM tournaments WHERE id=$1) tournament_name,
  s.current_bid,s.current_bid_team_id,s.revision,s.current_player_id
  FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId]);
await db.end();
const before = baseline.rows[0];
if (!before || before.db !== "bidwar_test" || before.role !== "bidwar_test_app" || before.address !== "127.0.0.1" || Number(before.port) !== 55432 || !before.tournament_name.startsWith(`${fixture.marker} - Step 2B synthetic auction`) || Number(before.current_bid) !== 100000 || before.current_bid_team_id !== null || Number(before.revision) !== 1) throw new Error("R-001 precondition failed: fixture marker, DB identity, or opening state mismatch.");

const browser = await chromium.launch({ headless: true, channel: process.env.BIDWAR_TEST_BROWSER_CHANNEL ?? "chrome" });
const contexts = [];
const run = { testId: "R-001", startedAt: new Date().toISOString(), fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId,
  requestPath: "http://127.0.0.1:5290 -> Vite proxy 4102 -> fault proxy target 4100 -> PostgreSQL 127.0.0.1:55432/bidwar_test",
  before: { revision: Number(before.revision), currentBid: Number(before.current_bid), leadingTeamId: before.current_bid_team_id }, owners: [], bids: [] };

async function login(team) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  contexts.push(context);
  const page = await context.newPage();
  const owner = { label: team.label, pageErrors: [], consoleErrors: [], httpErrors: [] };
  page.on("pageerror", (e) => owner.pageErrors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") owner.consoleErrors.push(m.text()); });
  page.on("response", (r) => { if (new URL(r.url()).pathname.startsWith("/api/") && r.status() >= 400) owner.httpErrors.push({ status: r.status(), path: new URL(r.url()).pathname }); });
  const response = await page.goto(`http://127.0.0.1:5290/owner-app/tournament/${fixture.tournamentId}/owner/${team.id}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || response.status() !== 200) throw new Error(`${team.label} owner page failed to load.`);
  await page.getByPlaceholder("ACCESS CODE").waitFor({ state: "visible", timeout: 20000 });
  await page.getByPlaceholder("ACCESS CODE").fill(team.accessCode);
  await page.getByRole("button", { name: "ENTER", exact: true }).click();
  await page.getByText("Current Bid", { exact: true }).waitFor({ state: "visible", timeout: 30000 });
  await page.getByText("Purse Left", { exact: true }).waitFor({ state: "visible", timeout: 15000 });
  const session = await page.evaluate(async ({ tid, teamId }) => {
    const r = await fetch(`/api/tournaments/${tid}/teams/${teamId}/owner-session`, { credentials: "include" });
    return { status: r.status, body: await r.json() };
  }, { tid: fixture.tournamentId, teamId: team.id });
  if (session.status !== 200 || session.body.verified !== true) throw new Error(`${team.label} authenticated owner-session check failed.`);
  owner.authenticated = true;
  owner.ownerSessionStatus = session.status;
  run.owners.push(owner);
  return { page, owner, team };
}

async function submitBid(owner, amount, expectedDisplay, label) {
  const correlationId = `R001-${label}-${randomUUID()}`;
  let captured;
  const routePattern = new RegExp(`/api/tournaments/${fixture.tournamentId}/auction/bid$`);
  await owner.page.route(routePattern, async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    const rawBody = request.postData() ?? "";
    const payload = JSON.parse(rawBody);
    const idempotency = headers["idempotency-key"] ?? null;
    captured = {
      logicalBid: label,
      correlationId,
      idempotencyKeyPresent: Boolean(idempotency),
      idempotencyKey: idempotency,
      idempotencyKeyRedacted: idempotency ? `${idempotency.slice(0, 4)}…${idempotency.slice(-4)}` : null,
      payloadFingerprint: createHash("sha256").update(JSON.stringify({ tournamentId: fixture.tournamentId, teamId: payload.teamId, playerId: fixture.players[0].id, amount: payload.amount })).digest("hex"),
      rawPayloadHash: createHash("sha256").update(rawBody).digest("hex"),
      payload: { teamId: payload.teamId, amount: payload.amount },
      startedAt: new Date().toISOString(),
    };
    headers["x-test-correlation-id"] = correlationId;
    await route.continue({ headers });
  });
  const responsePromise = owner.page.waitForResponse((r) => r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`), { timeout: 20000 });
  const bidButton = owner.page.getByRole("button", { name: /^BID/ }).first();
  await bidButton.click();
  const response = await responsePromise;
  const body = await response.json().catch(() => ({}));
  await owner.page.unroute(routePattern);
  captured.httpStatus = response.status();
  captured.response = { bidAck: body.bidAck ?? null, currentBid: body.currentBid ?? null, currentBidTeamId: body.currentBidTeamId ?? null, error: body.error ?? null };
  captured.completedAt = new Date().toISOString();
  if (response.status() !== 200) {
    await owner.page.waitForTimeout(500);
    captured.visibleError = await owner.page.locator("body").innerText().then((s) => s.split("\n").filter((line) => /bid must|bid failed|already the highest/i.test(line)).slice(0, 4));
    await owner.page.screenshot({ path: path.join(evidenceDir, `${label}-rejected.png`), fullPage: true });
    run.bids.push(captured);
    return captured;
  }
  await owner.page.getByText(expectedDisplay, { exact: true }).first().waitFor({ state: "visible", timeout: 20000 });
  captured.authoritativeAck = body.bidAck === true && Number(body.currentBid) === amount && Number(body.currentBidTeamId) === owner.team.id;
  captured.uiLeaderIndicatorVisible = await owner.page.getByText("HIGHEST BIDDER", { exact: true }).isVisible().catch(() => false);
  await owner.page.screenshot({ path: path.join(evidenceDir, `${label}-confirmed.png`), fullPage: true });
  run.bids.push(captured);
  return captured;
}

try {
  const a = await login(fixture.teams[0]);
  const b = await login(fixture.teams[1]);
  await submitBid(a, 100000, "1,00,000 Pt.", "A");
  // The owner feed may be connected before bidding starts; reload after the
  // authoritative ACK so the next bidder acts from a fresh auction snapshot.
  await b.page.reload({ waitUntil: "domcontentloaded" });
  await b.page.getByRole("button", { name: /BID\s+2,00,000 Pt\./ }).waitFor({ state: "visible", timeout: 20000 });
  const bidB = await submitBid(b, 200000, "2,00,000 Pt.", "B");
  if (bidB.httpStatus !== 200) {
    run.failure = "Owner B's authenticated LiveBid rendered stale bidding state and sent the opening amount after Owner A's accepted bid.";
    const checkDb = new Client({ connectionString });
    await checkDb.connect();
    const failedState = await checkDb.query(`SELECT s.current_bid,s.current_bid_team_id,s.revision,
      (SELECT count(*) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_count,
      (SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_count
      FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId]);
    await checkDb.end();
    const state = failedState.rows[0];
    run.after = { revision: Number(state.revision), currentBid: Number(state.current_bid), leadingTeamId: Number(state.current_bid_team_id), auctionBidEvents: Number(state.event_count), committedIdempotencyKeys: Number(state.key_count) };
    run.mutationsObservedByRevision = run.after.revision - run.before.revision;
    run.result = "FAIL";
    run.retryCRequirementPassed = false;
    run.completedAt = new Date().toISOString();
    await writeFile(path.join(evidenceDir, "attempt-1-failure.json"), `${JSON.stringify(run, null, 2)}\n`);
    console.log(JSON.stringify({ result: run.result, evidencePath: path.join(evidenceDir, "attempt-1-failure.json"), failure: run.failure, bids: run.bids.map((bid) => ({ logicalBid: bid.logicalBid, status: bid.httpStatus, payload: bid.payload, idempotencyKeyPresent: bid.idempotencyKeyPresent, correlationId: bid.correlationId })), after: run.after }, null, 2));
    throw new Error("R-001 failure evidence captured; scenario stopped before further bids.");
  }
  await a.page.reload({ waitUntil: "domcontentloaded" });
  await a.page.getByRole("button", { name: /BID\s+3,00,000 Pt\./ }).waitFor({ state: "visible", timeout: 20000 });
  const bidC = await submitBid(a, 300000, "3,00,000 Pt.", "C");
  const retryCorrelationId = `R001-C-RETRY-${randomUUID()}`;
  const retryResponse = await a.page.evaluate(async ({ tournamentId, payload, key, correlationId }) => {
    const response = await fetch(`/api/tournaments/${tournamentId}/auction/bid`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key, "X-Test-Correlation-Id": correlationId },
      body: JSON.stringify(payload),
    });
    return { status: response.status, body: await response.json() };
  }, { tournamentId: fixture.tournamentId, payload: bidC.payload, key: bidC.idempotencyKey, correlationId: retryCorrelationId });
  run.retryC = { attempted: true, correlationId: retryCorrelationId,
    idempotencyKeyRedacted: bidC.idempotencyKeyRedacted, payloadFingerprint: bidC.payloadFingerprint,
    httpStatus: retryResponse.status, bidAck: retryResponse.body.bidAck === true,
    currentBid: retryResponse.body.currentBid, currentBidTeamId: retryResponse.body.currentBidTeamId,
    samePayload: JSON.stringify(bidC.payload) === JSON.stringify({ teamId: retryResponse.body.currentBidTeamId, amount: retryResponse.body.currentBid }),
    screenshot: path.join(evidenceDir, "C-retry-confirmed.png") };
  await a.page.screenshot({ path: run.retryC.screenshot, fullPage: true });

  const verify = new Client({ connectionString });
  await verify.connect();
  const afterRows = await verify.query(`SELECT s.current_bid,s.current_bid_team_id,s.revision,
    (SELECT count(*) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_count,
    (SELECT array_agg(e.id ORDER BY e.id) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_ids,
    (SELECT array_agg(b.id ORDER BY b.id) FROM bids b WHERE b.tournament_id=s.tournament_id) bid_ids,
    (SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_count,
    (SELECT array_agg(k.id ORDER BY k.id) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_ids,
    (SELECT count(*) FROM platform_audit_events p WHERE p.tournament_id=s.tournament_id AND position($2 in p.summary)>0 AND p.event_action='auction.bid_placed') audit_bid_count
    FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId, fixture.marker]);
  const state = afterRows.rows[0];
  await verify.end();
  run.after = { revision: Number(state.revision), currentBid: Number(state.current_bid), leadingTeamId: Number(state.current_bid_team_id), auctionBidEvents: Number(state.event_count), auctionBidEventIds: state.event_ids, bidRecordIds: state.bid_ids, committedIdempotencyKeys: Number(state.key_count), committedIdempotencyRecordIds: state.key_ids, fixtureAuditBidRows: Number(state.audit_bid_count) };
  for (const bid of run.bids) delete bid.idempotencyKey;
  run.mutationsObservedByRevision = run.after.revision - run.before.revision;
  run.distinctIdempotencyKeys = new Set(run.bids.map((b) => b.idempotencyKeyRedacted).filter(Boolean)).size;
  run.exactUiState = run.bids.length === 3 && run.after.currentBid === 300000 && run.after.leadingTeamId === fixture.teams[0].id;
  run.idempotencyRequirementPassed = run.bids.every((bid) => bid.idempotencyKeyPresent) && run.distinctIdempotencyKeys === 3 && run.after.committedIdempotencyKeys === 3;
  run.retryCRequirementPassed = run.retryC.httpStatus === 200 && run.retryC.bidAck && run.retryC.samePayload &&
    run.retryC.idempotencyKeyRedacted === bidC.idempotencyKeyRedacted;
  run.committedMutationCountPassed = run.mutationsObservedByRevision === 3 && run.after.auctionBidEvents === 3 && run.after.fixtureAuditBidRows === 3;
  run.result = run.exactUiState && run.idempotencyRequirementPassed && run.retryCRequirementPassed && run.committedMutationCountPassed ? "PASS" : "FAIL";
  run.completedAt = new Date().toISOString();
  await writeFile(path.join(evidenceDir, "evidence.json"), `${JSON.stringify(run, null, 2)}\n`);
  console.log(JSON.stringify({ result: run.result, evidencePath: path.join(evidenceDir, "evidence.json"), bids: run.bids.map((bid) => ({ label: bid.logicalBid, status: bid.httpStatus, idempotencyKeyPresent: bid.idempotencyKeyPresent, correlationId: bid.correlationId })), after: run.after, retryC: run.retryC }, null, 2));
} finally {
  await Promise.all(contexts.map((context) => context.close()));
  await browser.close();
}
