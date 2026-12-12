import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { Client, connectionString, repoRoot } from "./test-db.mjs";

const require = createRequire(path.join(repoRoot, "artifacts", "owner-app", "package.json"));
const { chromium } = require("playwright");
const fixturePath = path.resolve(process.argv[2] ?? path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"));
const evidenceDir = path.join(repoRoot, "tmp", "bidwar-runtime-test", "authenticated-livebid");
const ownerBase = process.env.BIDWAR_TEST_OWNER_URL ?? "http://127.0.0.1:5287/owner-app/";
const ownerOrigin = new URL(ownerBase).origin;
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432") throw new Error("Refusing browser verification: non-test fixture metadata.");
await mkdir(evidenceDir, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: process.env.BIDWAR_TEST_BROWSER_CHANNEL ?? "chrome" });
const logs = [];
const contexts = [];
const result = { fixtureMarker: fixture.marker, tournamentId: fixture.tournamentId, owners: [], apiChecks: [], startedAt: new Date().toISOString() };
const teamA = fixture.teams[0];
const teamB = fixture.teams[1];

async function authenticateOwner(team, index) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  contexts.push(context);
  const page = await context.newPage();
  const ownerLog = { owner: team.label, consoleErrors: [], pageErrors: [], failedRequests: [], httpErrors: [], responses: [] };
  page.on("console", (msg) => { if (msg.type() === "error") ownerLog.consoleErrors.push({ text: msg.text(), location: msg.location() }); });
  page.on("pageerror", (error) => ownerLog.pageErrors.push(error.message));
  page.on("requestfailed", (req) => ownerLog.failedRequests.push({ url: req.url(), error: req.failure()?.errorText }));
  page.on("response", (res) => {
    if (new URL(res.url()).pathname.startsWith("/api/")) ownerLog.responses.push({ status: res.status(), path: new URL(res.url()).pathname });
    if (res.status() >= 400) ownerLog.httpErrors.push({ status: res.status(), url: res.url() });
  });
  const route = `${ownerBase}tournament/${fixture.tournamentId}/owner/${team.id}`;
  const response = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || response.status() !== 200) throw new Error(`${team.label}: owner route HTTP ${response?.status() ?? "no response"}`);
  try {
    await page.getByPlaceholder("ACCESS CODE").waitFor({ state: "visible", timeout: 20000 });
  } catch (error) {
    const diagnostic = { url: page.url(), title: await page.title(), bodyText: (await page.locator("body").innerText()).slice(0, 3000), ownerLog };
    await page.screenshot({ path: path.join(evidenceDir, `owner-${index}-auth-failure.png`), fullPage: true }).catch(() => {});
    await writeFile(path.join(evidenceDir, `owner-${index}-auth-failure.json`), JSON.stringify(diagnostic, null, 2));
    throw error;
  }
  await page.getByPlaceholder("ACCESS CODE").fill(team.accessCode);
  await page.getByRole("button", { name: "ENTER", exact: true }).click();
  await page.getByText("Current Bid", { exact: true }).waitFor({ state: "visible", timeout: 30000 });
  await page.getByText("Purse Left", { exact: true }).waitFor({ state: "visible", timeout: 15000 });
  await page.getByText("1,00,000 Pt.", { exact: true }).first().waitFor({ state: "visible", timeout: 10000 });
  await page.getByText("1.00 Cr Pt.", { exact: true }).first().waitFor({ state: "visible", timeout: 10000 });
  await page.getByText(fixture.players[0].name, { exact: false }).first().waitFor({ state: "visible", timeout: 15000 });
  const session = await page.evaluate(async ({ tournamentId, teamId }) => {
    const response = await fetch(`/api/tournaments/${tournamentId}/teams/${teamId}/owner-session`, { credentials: "include" });
    return { status: response.status, body: await response.json() };
  }, { tournamentId: fixture.tournamentId, teamId: team.id });
  if (session.status !== 200 || session.body.verified !== true) throw new Error(`${team.label}: authenticated owner-session check failed.`);
  await page.screenshot({ path: path.join(evidenceDir, `owner-${index}-livebid.png`), fullPage: true });
  ownerLog.authenticated = true;
  ownerLog.sessionCheckStatus = session.status;
  ownerLog.visibleState = { playerName: fixture.players[0].name, currentBidLabel: "Current Bid", purseLabel: "Purse Left", auctionStatus: "active" };
  result.owners.push(ownerLog);
  return { context, page, ownerLog };
}

try {
  const a = await authenticateOwner(teamA, "a");
  const b = await authenticateOwner(teamB, "b");
  const bidUrl = `${ownerOrigin}/api/tournaments/${fixture.tournamentId}/auction/bid`;
  async function postBid(context, team, amount, key) {
    const response = await context.request.post(bidUrl, {
      data: { teamId: team.id, amount },
      headers: { "Idempotency-Key": key },
      timeout: 20000,
    });
    const body = await response.json().catch(() => ({}));
    return { status: response.status(), body };
  }
  const openingKey = randomUUID();
  const opening = await postBid(a.context, teamA, 100000, openingKey);
  if (opening.status !== 200 || opening.body.bidAck !== true || opening.body.currentBid !== 100000) throw new Error(`Opening bid failed: HTTP ${opening.status}`);
  result.apiChecks.push({ check: "normal valid opening bid", status: opening.status, bidAck: opening.body.bidAck, currentBid: opening.body.currentBid, idempotencyKey: openingKey });

  const retry = await postBid(a.context, teamA, 100000, openingKey);
  const replayMatchesCommit = retry.body.bidAck === opening.body.bidAck &&
    retry.body.playerId === opening.body.playerId && retry.body.currentBid === opening.body.currentBid &&
    retry.body.currentBidTeamId === opening.body.currentBidTeamId;
  if (retry.status !== opening.status || !replayMatchesCommit) throw new Error(`Idempotent retry did not replay the committed bid values: HTTP ${retry.status}`);
  result.apiChecks.push({ check: "same-key idempotent retry", status: retry.status, committedBidValuesReplayed: true, idempotencyKey: openingKey });

  const competingKey = randomUUID();
  const competing = await postBid(b.context, teamB, 200000, competingKey);
  if (competing.status !== 200 || competing.body.bidAck !== true || competing.body.currentBid !== 200000) throw new Error(`Competing owner bid failed: HTTP ${competing.status}`);
  result.apiChecks.push({ check: "competing owner valid bid", status: competing.status, bidAck: competing.body.bidAck, currentBid: competing.body.currentBid, idempotencyKey: competingKey });

  const invalidKey = randomUUID();
  const invalid = await postBid(a.context, teamA, 250000, invalidKey);
  if (invalid.status !== 400) throw new Error(`Invalid increment was not rejected as expected: HTTP ${invalid.status}`);
  result.apiChecks.push({ check: "invalid bid increment rejected", status: invalid.status, error: invalid.body.error ?? null, idempotencyKey: invalidKey });

  const db = new Client({ connectionString });
  await db.connect();
  try {
    const verifyState = async () => db.query(`
      SELECT s.current_bid, s.current_bid_team_id, s.revision,
        (SELECT count(*) FROM auction_bid_events b WHERE b.tournament_id = s.tournament_id) AS bid_events,
        (SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id = s.tournament_id AND k.status = 'committed') AS committed_keys,
        (SELECT count(*) FROM owner_sessions os WHERE os.tournament_id = s.tournament_id AND os.expires_at > now()) AS live_owner_sessions
      FROM auction_sessions s WHERE s.tournament_id = $1
    `, [fixture.tournamentId]);
    let state;
    for (let attempt = 0; attempt < 20; attempt++) {
      state = (await verifyState()).rows[0];
      if (state && Number(state.current_bid) === 200000 && Number(state.current_bid_team_id) === teamB.id && Number(state.bid_events) === 2 && Number(state.committed_keys) === 2 && Number(state.live_owner_sessions) >= 2) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!state || Number(state.current_bid) !== 200000 || Number(state.current_bid_team_id) !== teamB.id || Number(state.bid_events) !== 2 || Number(state.committed_keys) !== 2 || Number(state.live_owner_sessions) < 2) {
      throw new Error(`Post-bid database state did not match after polling: ${JSON.stringify(state)}`);
    }
    result.databaseCheck = { currentBid: Number(state.current_bid), currentBidTeamId: Number(state.current_bid_team_id), revision: Number(state.revision), auctionBidEvents: Number(state.bid_events), committedIdempotencyKeys: Number(state.committed_keys), liveOwnerSessions: Number(state.live_owner_sessions) };
  } finally { await db.end(); }
  result.completedAt = new Date().toISOString();
  await writeFile(path.join(evidenceDir, "api-verification.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ result: "passed", evidenceDir, apiChecks: result.apiChecks, databaseCheck: result.databaseCheck,
    browserErrors: result.owners.map((o) => ({ owner: o.owner, console: o.consoleErrors.length, page: o.pageErrors.length, httpErrors: o.httpErrors.length, failedRequests: o.failedRequests.length })) }, null, 2));
} finally {
  await Promise.all(contexts.map((context) => context.close()));
  await browser.close();
}
