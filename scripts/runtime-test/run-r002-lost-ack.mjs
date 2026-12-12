import { randomUUID, createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const require = createRequire(path.join(repoRoot, "artifacts", "owner-app", "package.json"));
const { chromium } = require("playwright");
const scenario = process.argv[2] ?? "R-002";
if (!["R-002", "R-003"].includes(scenario)) throw new Error("Use R-002 or R-003.");
const proxyMode = scenario === "R-003" ? "fail-before-upstream" : "drop-ack-after-upstream";
const fixture = JSON.parse(await readFile(path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"), "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-[A-Z0-9-]+$/.test(fixture.marker)) throw new Error("Refusing R-002 outside the synthetic test fixture.");
const out = path.join(repoRoot, "tmp", "bidwar-runtime-test", "step2b-runtime", scenario);
await mkdir(out, { recursive: true });
const db = new Client({ connectionString });
await db.connect();
const before = (await db.query(`SELECT current_database() db,current_user role,inet_server_addr() address,inet_server_port() port,s.revision,s.current_bid,s.current_bid_team_id FROM auction_sessions s JOIN tournaments t ON t.id=s.tournament_id WHERE s.tournament_id=$1 AND t.name LIKE $2`, [fixture.tournamentId, `${fixture.marker} - Step 2B synthetic auction%`])).rows[0];
await db.end();
if (!before || before.db !== "bidwar_test" || before.role !== "bidwar_test_app" || before.address !== "127.0.0.1" || Number(before.port) !== 55432 || Number(before.revision) !== 1 || before.current_bid_team_id !== null) throw new Error("R-002 fixture/database precondition failed.");

const browser = await chromium.launch({ headless: true, channel: process.env.BIDWAR_TEST_BROWSER_CHANNEL ?? "chrome" });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
const failedRequests = [];
const bidResponses = [];
page.on("pageerror", e => errors.push(e.message));
page.on("requestfailed", r => { if (r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`)) failedRequests.push({ url: r.url(), failure: r.failure()?.errorText ?? "request failed" }); });
page.on("response", r => { if (r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`)) bidResponses.push({ status: r.status(), url: r.url() }); });
const corr = `R002-${randomUUID()}`;
const pendingPath = `bidwar:pending-bid:${fixture.tournamentId}:${fixture.teams[0].id}`;
const run = { testId: scenario, timestamp: new Date().toISOString(), fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId,
  requestPath: "127.0.0.1:5290 -> fault proxy 127.0.0.1:4102 -> API 127.0.0.1:4100 -> bidwar_test",
  before: { revision: Number(before.revision), currentBid: Number(before.current_bid), leadingTeamId: before.current_bid_team_id },
  correlationId: corr, proxyMode, browserErrors: errors };
try {
  await page.goto(`http://127.0.0.1:5290/owner-app/tournament/${fixture.tournamentId}/owner/${fixture.teams[0].id}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.getByPlaceholder("ACCESS CODE").fill(fixture.teams[0].accessCode);
  await page.getByRole("button", { name: "ENTER", exact: true }).click();
  await page.getByText("Current Bid", { exact: true }).waitFor({ state: "visible", timeout: 30000 });
  const route = new RegExp(`/api/tournaments/${fixture.tournamentId}/auction/bid$`);
  let requestInfo;
  await page.route(route, async r => {
    const req = r.request();
    const h = await req.allHeaders();
    const body = JSON.parse(req.postData() ?? "{}");
    requestInfo = { payload: body, idempotencyKey: h["idempotency-key"], redactedKey: h["idempotency-key"] ? `${h["idempotency-key"].slice(0,4)}…${h["idempotency-key"].slice(-4)}` : null,
      payloadFingerprint: createHash("sha256").update(JSON.stringify({ tournamentId: fixture.tournamentId, teamId: body.teamId, playerId: fixture.players[0].id, amount: body.amount })).digest("hex"), httpResult: "pending" };
    h["x-test-correlation-id"] = corr;
    h["x-test-fault-mode"] = proxyMode;
    await r.continue({ headers: h });
  });
  await page.getByRole("button", { name: /^BID/ }).first().click();
  await page.waitForTimeout(3000);
  run.browserNetworkFailure = failedRequests.at(-1)?.failure ?? "no Playwright requestfailed event observed";
  await page.unroute(route);
  run.bidResponseEvents = bidResponses;
  requestInfo.httpResult = bidResponses[0]?.status ?? run.browserNetworkFailure;
  await page.screenshot({ path: path.join(out, `${scenario}-fault-ui.png`), fullPage: true });
  run.screenshot = path.join(out, `${scenario}-fault-ui.png`);
  run.visibleFeedback = (await page.locator("body").innerText()).split("\n").filter(x => /connection|bid failed|retry|reconcil/i.test(x)).slice(0, 8);
  run.pendingRequestAfterFailure = await page.evaluate(key => { const value = localStorage.getItem(key); return value ? JSON.parse(value) : null; }, pendingPath);
  run.pendingKeyMatches = run.pendingRequestAfterFailure?.idempotencyKey === requestInfo.idempotencyKey;
  const inspect = new Client({ connectionString });
  await inspect.connect();
  const committed = (await inspect.query(`SELECT s.revision,s.current_bid,s.current_bid_team_id,(SELECT count(*) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) events,(SELECT array_agg(e.id ORDER BY e.id) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_ids,(SELECT array_agg(b.id ORDER BY b.id) FROM bids b WHERE b.tournament_id=s.tournament_id) bid_ids,(SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') keys,(SELECT array_agg(k.id ORDER BY k.id) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_ids FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId])).rows[0];
  await inspect.end();
  run.afterLostAck = { revision: Number(committed.revision), currentBid: Number(committed.current_bid), leadingTeamId: Number(committed.current_bid_team_id), bidEvents: Number(committed.events), auctionBidEventIds: committed.event_ids, bidRecordIds: committed.bid_ids, committedKeys: Number(committed.keys), idempotencyRecordIds: committed.key_ids };
  run.committedBeforeRetry = run.afterLostAck.revision === Number(before.revision) + 1 && run.afterLostAck.bidEvents === 1 && run.afterLostAck.committedKeys === 1;
  run.noCommitBeforeRetry = run.afterLostAck.revision === Number(before.revision) && run.afterLostAck.bidEvents === 0 && run.afterLostAck.committedKeys === 0;
  const retryCorrelationId = `R002-RETRY-${randomUUID()}`;
  const retryRoute = new RegExp(`/api/tournaments/${fixture.tournamentId}/auction/bid$`);
  let retryKeyRedacted = null;
  await page.route(retryRoute, async r => {
    const headers = await r.request().allHeaders();
    const key = headers["idempotency-key"] ?? "";
    retryKeyRedacted = key ? `${key.slice(0,4)}…${key.slice(-4)}` : null;
    headers["x-test-correlation-id"] = retryCorrelationId;
    await r.continue({ headers });
  });
  const retryResponse = page.waitForResponse(r => r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`) && r.status() >= 200, { timeout: 20000 });
  await page.getByRole("button", { name: "RETRY BID", exact: true }).click();
  await page.getByText("RECONCILING", { exact: true }).waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  await page.screenshot({ path: path.join(out, `${scenario}-reconciling.png`), fullPage: true });
  await page.getByText("RETRYING", { exact: true }).waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  await page.screenshot({ path: path.join(out, `${scenario}-retrying.png`), fullPage: true });
  const response = await retryResponse;
  const retry = { status: response.status(), body: await response.json().catch(() => ({})) };
  await page.unroute(retryRoute);
  run.retryCorrelationId = retryCorrelationId;
  run.retry = { status: retry.status, bidAck: retry.body.bidAck === true, currentBid: retry.body.currentBid, currentBidTeamId: retry.body.currentBidTeamId,
    idempotencyKeyRedacted: retryKeyRedacted, originalKeyReused: retryKeyRedacted === requestInfo.redactedKey,
    payloadFingerprint: requestInfo.payloadFingerprint };
  const verify = new Client({ connectionString });
  await verify.connect();
  const after = (await verify.query(`SELECT s.revision,s.current_bid,s.current_bid_team_id,(SELECT count(*) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) events,(SELECT array_agg(e.id ORDER BY e.id) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_ids,(SELECT array_agg(b.id ORDER BY b.id) FROM bids b WHERE b.tournament_id=s.tournament_id) bid_ids,(SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') keys,(SELECT array_agg(k.id ORDER BY k.id) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_ids FROM auction_sessions s WHERE s.tournament_id=$1`, [fixture.tournamentId])).rows[0];
  await verify.end();
  run.afterRetry = { revision: Number(after.revision), currentBid: Number(after.current_bid), leadingTeamId: Number(after.current_bid_team_id), bidEvents: Number(after.events), auctionBidEventIds: after.event_ids, bidRecordIds: after.bid_ids, committedKeys: Number(after.keys), idempotencyRecordIds: after.key_ids };
  run.mutationCount = run.afterRetry.revision - Number(before.revision);
  const networkConditionPassed = scenario === "R-002" ? run.committedBeforeRetry : run.noCommitBeforeRetry;
  const uiRecoveryVisible = run.visibleFeedback.some(value => /CONNECTION_ERROR/i.test(value)) && retryKeyRedacted === requestInfo.redactedKey;
  run.result = networkConditionPassed && run.pendingKeyMatches && retry.status === 200 && retry.body.bidAck === true && run.afterRetry.bidEvents === 1 && uiRecoveryVisible ? "PASS" : "FAIL";
  run.completedAt = new Date().toISOString();
  delete requestInfo.idempotencyKey;
  if (run.pendingRequestAfterFailure?.idempotencyKey) {
    run.pendingRequestAfterFailure.idempotencyKeyRedacted = `${run.pendingRequestAfterFailure.idempotencyKey.slice(0,4)}…${run.pendingRequestAfterFailure.idempotencyKey.slice(-4)}`;
    delete run.pendingRequestAfterFailure.idempotencyKey;
  }
  run.request = requestInfo;
  await writeFile(path.join(out, "evidence.json"), `${JSON.stringify(run, null, 2)}\n`);
  console.log(JSON.stringify({ result: run.result, evidencePath: path.join(out, "evidence.json"), correlationId: corr, proxyMode: run.proxyMode, upstreamCommitted: run.committedBeforeRetry, pendingKeyRetained: run.pendingKeyMatches, retryStatus: retry.status, before: run.before, after: run.afterRetry, visibleFeedback: run.visibleFeedback }, null, 2));
} finally { await context.close(); await browser.close(); }
