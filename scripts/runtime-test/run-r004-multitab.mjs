import { randomUUID, createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { Client, connectionString, repoRoot } from "./test-db.mjs";
const require = createRequire(path.join(repoRoot, "artifacts", "owner-app", "package.json"));
const { chromium } = require("playwright");
const fixture = JSON.parse(await readFile(path.join(repoRoot, "tmp", "bidwar-runtime-test", "synthetic-auction-fixture.json"), "utf8"));
if (fixture.database !== "bidwar_test" || fixture.server !== "127.0.0.1:55432" || !/^RUNTIME-[A-Z0-9-]+$/.test(fixture.marker)) throw new Error("Refusing R-004 outside the synthetic fixture.");
const out = path.join(repoRoot, "tmp", "bidwar-runtime-test", "step2b-runtime", "R-004");
await mkdir(out, { recursive: true });
const db = new Client({ connectionString });
await db.connect();
const before = (await db.query(`SELECT current_database() db,current_user role,inet_server_addr() address,inet_server_port() port,s.revision,s.current_bid,s.current_bid_team_id FROM auction_sessions s JOIN tournaments t ON t.id=s.tournament_id WHERE s.tournament_id=$1 AND t.name LIKE $2`, [fixture.tournamentId, `${fixture.marker} - Step 2B synthetic auction%`])).rows[0];
await db.end();
if (!before || before.db !== "bidwar_test" || before.role !== "bidwar_test_app" || before.address !== "127.0.0.1" || Number(before.port) !== 55432 || Number(before.revision) !== 1 || before.current_bid_team_id !== null) throw new Error("R-004 fixture/database precondition failed.");
const browser = await chromium.launch({ headless: true, channel: process.env.BIDWAR_TEST_BROWSER_CHANNEL ?? "chrome" });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const a = await context.newPage();
const b = await context.newPage();
const corrA = `R004-A-${randomUUID()}`;
const corrB = `R004-B-${randomUUID()}`;
const events = [];
for (const [label,page] of [["A",a],["B",b]]) {
  page.on("response",r=>{if(r.url().includes("/auction/bid")) events.push({tab:label,status:r.status()});});
  page.on("pageerror",e=>events.push({tab:label,pageError:e.message}));
}
const start = new Date().toISOString();
try {
  await a.goto(`http://127.0.0.1:5290/owner-app/tournament/${fixture.tournamentId}/owner/${fixture.teams[0].id}`, { waitUntil:"domcontentloaded" });
  await a.getByPlaceholder("ACCESS CODE").fill(fixture.teams[0].accessCode);
  await a.getByRole("button",{name:"ENTER",exact:true}).click();
  await a.getByText("Current Bid",{exact:true}).waitFor({state:"visible",timeout:30000});
  await b.goto(`http://127.0.0.1:5290/owner-app/tournament/${fixture.tournamentId}/owner/${fixture.teams[0].id}`, { waitUntil:"domcontentloaded" });
  await b.getByPlaceholder("ACCESS CODE").waitFor({ state:"visible", timeout:5000 }).catch(()=>{});
  if (await b.getByPlaceholder("ACCESS CODE").isVisible().catch(()=>false)) {
    await b.getByPlaceholder("ACCESS CODE").fill(fixture.teams[0].accessCode);
    await b.getByRole("button",{name:"ENTER",exact:true}).click();
  }
  try {
    await b.getByText("Current Bid",{exact:true}).waitFor({state:"visible",timeout:10000});
  } catch {
    const diagnostic = (await b.locator("body").innerText()).slice(0, 1200);
    await b.screenshot({ path: path.join(out, "R-004-tab-B-auth-blocked.png"), fullPage: true });
    await writeFile(path.join(out, "auth-blocked-diagnostic.txt"), `${diagnostic}\n`);
    throw new Error("Second same-owner tab did not reach LiveBid; diagnostic screenshot saved.");
  }
  const key = `bidwar:pending-bid:${fixture.tournamentId}:${fixture.teams[0].id}`;
  const route = new RegExp(`/api/tournaments/${fixture.tournamentId}/auction/bid$`);
  let capturedA, capturedB;
  await a.route(route,async r=>{const h=await r.request().allHeaders();const body=JSON.parse(r.request().postData()??"{}");capturedA={key:h["idempotency-key"],redacted:h["idempotency-key"]?`${h["idempotency-key"].slice(0,4)}…${h["idempotency-key"].slice(-4)}`:null,amount:body.amount,payloadFingerprint:createHash("sha256").update(JSON.stringify({tournamentId:fixture.tournamentId,teamId:body.teamId,playerId:fixture.players[0].id,amount:body.amount})).digest("hex")};h["x-test-correlation-id"]=corrA;h["x-test-fault-mode"]="slow-network";await r.continue({headers:h});});
  await b.route(route,async r=>{const h=await r.request().allHeaders();const body=JSON.parse(r.request().postData()??"{}");capturedB={key:h["idempotency-key"],redacted:h["idempotency-key"]?`${h["idempotency-key"].slice(0,4)}…${h["idempotency-key"].slice(-4)}`:null,amount:body.amount,payloadFingerprint:createHash("sha256").update(JSON.stringify({tournamentId:fixture.tournamentId,teamId:body.teamId,playerId:fixture.players[0].id,amount:body.amount})).digest("hex")};h["x-test-correlation-id"]=corrB;await r.continue({headers:h});});
  const clickA=a.getByRole("button",{name:/^BID/}).first().click();
  await a.waitForTimeout(150);
  const pendingDuring = await a.evaluate(k=>localStorage.getItem(k),key);
  const clickB=b.getByRole("button",{name:/^BID/}).first().click();
  await Promise.all([clickA,clickB]);
  await b.getByText("1,00,000 Pt.",{exact:true}).first().waitFor({state:"visible",timeout:20000});
  await a.waitForTimeout(2500);
  const pendingAfter = await b.evaluate(k=>localStorage.getItem(k),key);
  await a.screenshot({path:path.join(out,"R-004-tab-A.png"),fullPage:true});
  await b.screenshot({path:path.join(out,"R-004-tab-B.png"),fullPage:true});
  await a.reload({waitUntil:"domcontentloaded"});
  await a.waitForTimeout(1500);
  const syncAfterRefresh = await a.locator("body").innerText();
  await a.screenshot({path:path.join(out,"R-004-tab-A-after-refresh.png"),fullPage:true});
  const verify=new Client({connectionString});await verify.connect();
  const after=(await verify.query(`SELECT s.revision,s.current_bid,s.current_bid_team_id,(SELECT count(*) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) events,(SELECT array_agg(e.id ORDER BY e.id) FROM auction_bid_events e WHERE e.tournament_id=s.tournament_id) event_ids,(SELECT count(*) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') keys,(SELECT array_agg(k.id ORDER BY k.id) FROM bid_idempotency_keys k WHERE k.tournament_id=s.tournament_id AND k.status='committed') key_ids FROM auction_sessions s WHERE s.tournament_id=$1`,[fixture.tournamentId])).rows[0];await verify.end();
  const exactOneMutation=Number(after.revision)-Number(before.revision)===1&&Number(after.events)===1&&Number(after.keys)===1;
  const sameKey = capturedA.key===capturedB.key;
  delete capturedA.key;
  delete capturedB.key;
  const run={testId:"R-004",startedAt:start,completedAt:new Date().toISOString(),fixtureMarker:fixture.marker,tournamentId:fixture.tournamentId,
    requestPath:"127.0.0.1:5290 -> 4102 -> 4100 -> bidwar_test",before:{revision:Number(before.revision),currentBid:Number(before.current_bid)},
    tabA:{correlationId:corrA,...capturedA},tabB:{correlationId:corrB,...capturedB},sameKey,
    pendingKeyRetainedDuringTabA:!!pendingDuring,pendingClearedAfterAck:pendingAfter===null,responseEvents:events,
    after:{revision:Number(after.revision),currentBid:Number(after.current_bid),leaderTeamId:Number(after.current_bid_team_id),bidEvents:Number(after.events),auctionBidEventIds:after.event_ids,committedKeys:Number(after.keys),idempotencyRecordIds:after.key_ids},
    mutationCount:Number(after.revision)-Number(before.revision),exactOneMutation,refreshedTabContainsLeader:syncAfterRefresh.includes("YOU ARE LEADING"),
    refreshedPageText:syncAfterRefresh.split("\n").filter(x=>/access code|current bid|leading|reconnect|sync/i.test(x)).slice(0,10),
    screenshots:[path.join(out,"R-004-tab-A.png"),path.join(out,"R-004-tab-B.png"),path.join(out,"R-004-tab-A-after-refresh.png")],result:exactOneMutation&&sameKey&&syncAfterRefresh.includes("YOU ARE LEADING")?"PASS":"FAIL"};
  await writeFile(path.join(out,"evidence.json"),`${JSON.stringify(run,null,2)}\n`);
  console.log(JSON.stringify({result:run.result,evidencePath:path.join(out,"evidence.json"),sameKey:run.sameKey,pendingRetained:run.pendingKeyRetainedDuringTabA,events,after:run.after},null,2));
} finally {await context.close();await browser.close();}
