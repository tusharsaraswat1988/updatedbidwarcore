import { randomUUID, createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const scenario = process.argv[2];
const config = {
  before: { mode: "delay-response", delayMs: 2000 },
  after: { mode: "slow-network", delayMs: 11000 },
  delayed_ack: { mode: "delay-response", delayMs: 11000 },
  refresh: { mode: "slow-network", delayMs: 12000 },
}[scenario];
if (!config) throw new Error("Use before, after, delayed_ack, or refresh.");
const require = createRequire(path.join(repoRoot, "artifacts", "owner-app", "package.json"));
const { chromium } = require("playwright");
const fixture = JSON.parse(await readFile(path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"), "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-[A-Z0-9-]+$/.test(fixture.marker)) throw new Error("Refusing R-005 outside the synthetic fixture.");
const out = path.join(repoRoot, "tmp", "bidwar-runtime-test", "step2b-runtime", "R-005");
await mkdir(out, { recursive: true });
const queryState = async () => {
  const db = new Client({ connectionString }); await db.connect();
  const state = (await db.query(`SELECT s.revision,s.current_bid,s.current_bid_team_id,(SELECT count(*) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) events,(SELECT array_agg(e.id ORDER BY e.id) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_ids,(SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') keys,(SELECT array_agg(k.id ORDER BY k.id) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_ids FROM auction_sessions s JOIN tournaments t ON t.id=s.tournament_id WHERE s.tournament_id=$1 AND t.name LIKE $2`, [fixture.tournamentId, `${fixture.marker} - Step 2B synthetic auction%`])).rows[0];
  await db.end(); return state;
};
const before = await queryState();
if (!before || Number(before.revision) !== 1 || before.current_bid_team_id !== null) throw new Error("R-005 must start from the opening fixture state.");
const browser = await chromium.launch({ headless: true, channel: process.env.BIDWAR_TEST_BROWSER_CHANNEL ?? "chrome" });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const correlationId = `R005-${scenario}-${randomUUID()}`;
const retryCorrelationId = `R005-${scenario}-RETRY-${randomUUID()}`;
const base = `http://127.0.0.1:5290/owner-app/tournament/${fixture.tournamentId}/owner/${fixture.teams[0].id}`;
const storageKey = `bidwar:pending-bid:${fixture.tournamentId}:${fixture.teams[0].id}`;
const route = new RegExp(`/api/tournaments/${fixture.tournamentId}/auction/bid$`);
const responseEvents = [];
page.on("response", r => { if (r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`)) responseEvents.push({ status: r.status(), at: new Date().toISOString() }); });
let requestCapture = null;
const run = { testId: `R-005-${scenario}`, timestamp: new Date().toISOString(), fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId,
  requestPath: "127.0.0.1:5290 -> 4102 -> 4100 -> bidwar_test", proxyMode: config.mode, proxyDelayMs: config.delayMs,
  before: { revision: Number(before.revision), currentBid: Number(before.current_bid), leaderTeamId: before.current_bid_team_id } };

async function login() {
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.getByPlaceholder("ACCESS CODE").waitFor({ state: "visible", timeout: 15000 });
  await page.getByPlaceholder("ACCESS CODE").fill(fixture.teams[0].accessCode);
  await page.getByRole("button", { name: "ENTER", exact: true }).click();
  await page.getByText("Current Bid", { exact: true }).waitFor({ state: "visible", timeout: 30000 });
}
async function installFault(correlation, mode, delayMs) {
  await page.route(route, async r => {
    const headers = await r.request().allHeaders();
    const payload = JSON.parse(r.request().postData() ?? "{}");
    const key = headers["idempotency-key"] ?? "";
    requestCapture = { key, redactedKey: key ? `${key.slice(0,4)}…${key.slice(-4)}` : null,
      payload: { teamId: payload.teamId, amount: payload.amount },
      payloadFingerprint: createHash("sha256").update(JSON.stringify({ tournamentId: fixture.tournamentId, teamId: payload.teamId, playerId: fixture.players[0].id, amount: payload.amount })).digest("hex") };
    headers["x-test-correlation-id"] = correlation;
    headers["x-test-fault-mode"] = mode;
    headers["x-test-fault-delay-ms"] = String(delayMs);
    await r.continue({ headers });
  });
}
async function queryAfter() {
  const row = await queryState();
  return { revision: Number(row.revision), currentBid: Number(row.current_bid), leaderTeamId: row.current_bid_team_id == null ? null : Number(row.current_bid_team_id),
    bidEventCount: Number(row.events), auctionBidEventIds: row.event_ids, committedIdempotencyCount: Number(row.keys), idempotencyRecordIds: row.key_ids };
}

try {
  await login();
  run.readyScreenshot = path.join(out, `R-005-${scenario}-ready.png`);
  if (scenario === "before") await page.screenshot({ path: run.readyScreenshot, fullPage: true });
  await installFault(correlationId, config.mode, config.delayMs);
  const firstResponse = scenario === "refresh" ? null : page.waitForResponse(r => r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`), { timeout: 25000 });
  const click = page.getByRole("button", { name: /^BID/ }).first().click();
  if (scenario !== "before") {
    await page.getByText("CONNECTION_ERROR", { exact: true }).waitFor({ state: "visible", timeout: 15000 });
    run.connectionErrorAt = new Date().toISOString();
    run.connectionErrorVisible = true;
    if (scenario === "after" || scenario === "delayed_ack") run.stateAtConnectionError = await queryAfter();
    run.pendingAtConnectionError = await page.evaluate(k => { const v=localStorage.getItem(k); return v ? JSON.parse(v) : null; }, storageKey);
    if (run.pendingAtConnectionError?.idempotencyKey) {
      run.pendingKeyRedacted = `${run.pendingAtConnectionError.idempotencyKey.slice(0,4)}…${run.pendingAtConnectionError.idempotencyKey.slice(-4)}`;
      delete run.pendingAtConnectionError.idempotencyKey;
    }
    run.connectionErrorScreenshot = path.join(out, `R-005-${scenario}-connection-error.png`);
    await page.screenshot({ path: run.connectionErrorScreenshot, fullPage: true });
  }
  if (scenario === "refresh") {
    await page.unroute(route);
    const noCommit = await queryAfter();
    run.stateBeforeRefreshRetry = noCommit;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText("CONNECTION_ERROR", { exact: true }).waitFor({ state: "visible", timeout: 15000 });
    run.connectionErrorRestoredAfterRefresh = true;
    const retryRoute = new RegExp(`/api/tournaments/${fixture.tournamentId}/auction/bid$`);
    let retryKeyRedacted = null;
    await page.route(retryRoute, async r => {
      const headers = await r.request().allHeaders(); const key=headers["idempotency-key"]??"";
      retryKeyRedacted=key?`${key.slice(0,4)}…${key.slice(-4)}`:null;
      headers["x-test-correlation-id"]=retryCorrelationId; await r.continue({headers});
    });
    const retryResponse = page.waitForResponse(r=>r.url().includes(`/api/tournaments/${fixture.tournamentId}/auction/bid`)&&r.status()>=200,{timeout:20000});
    await page.getByRole("button",{name:"RETRY BID",exact:true}).click();
    const response = await retryResponse;
    run.retry = { correlationId: retryCorrelationId, status: response.status(), idempotencyKeyRedacted: retryKeyRedacted,
      sameKey: retryKeyRedacted === run.pendingKeyRedacted, bidAck: (await response.json().catch(()=>({}))).bidAck === true };
    await page.unroute(retryRoute);
  } else {
    const response = await firstResponse;
    run.initialHttpStatus = response.status();
    await click;
    if (scenario === "before") {
      run.acceptedBeforeWatchdogScreenshot = path.join(out, "R-005-before-accepted.png");
      await page.screenshot({ path: run.acceptedBeforeWatchdogScreenshot, fullPage: true });
      run.connectionErrorVisible = false;
    } else {
      await page.getByText("BID PLACED!", { exact: true }).waitFor({ state: "visible", timeout: 10000 });
      run.lateAckRecoveredUi = true;
      run.lateAckScreenshot = path.join(out, `R-005-${scenario}-late-ack.png`);
      await page.screenshot({ path: run.lateAckScreenshot, fullPage: true });
    }
    await page.unroute(route);
  }
  await page.waitForTimeout(300);
  run.responseEvents = responseEvents;
  run.after = await queryAfter();
  run.mutationCount = run.after.revision - Number(before.revision);
  run.requestCorrelationId = correlationId;
  run.retryCorrelationId = scenario === "refresh" ? retryCorrelationId : null;
  if (requestCapture) {
    run.idempotencyKeyRedacted = requestCapture.redactedKey;
    run.payload = requestCapture.payload;
    run.payloadFingerprint = requestCapture.payloadFingerprint;
    delete requestCapture.key;
  }
  const oneMutation = run.mutationCount === 1 && run.after.bidEventCount === 1 && run.after.committedIdempotencyCount === 1;
  const responseSuccess = scenario === "refresh" ? run.retry?.status === 200 && run.retry?.bidAck && run.retry.sameKey : run.initialHttpStatus === 200;
  run.result = oneMutation && responseSuccess ? "PASS" : "FAIL";
  run.completedAt = new Date().toISOString();
  await writeFile(path.join(out, `${scenario}-evidence.json`), `${JSON.stringify(run, null, 2)}\n`);
  console.log(JSON.stringify({ result: run.result, evidence: path.join(out, `${scenario}-evidence.json`), scenario, initialHttpStatus: run.initialHttpStatus,
    connectionErrorVisible: run.connectionErrorVisible, lateAckRecoveredUi: run.lateAckRecoveredUi, refreshRecovery: run.connectionErrorRestoredAfterRefresh,
    mutationCount: run.mutationCount, after: run.after }, null, 2));
} finally { await context.close(); await browser.close(); }
