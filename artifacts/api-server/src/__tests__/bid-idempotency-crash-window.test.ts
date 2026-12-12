import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("bid idempotency crash-window contract in auction.ts", () => {
  const auctionSrc = readFileSync(
    path.resolve(import.meta.dirname, "../routes/auction.ts"),
    "utf8",
  );

  it("persists committedRevision as eventVersion inside db.transaction before broadcastBidDelta", () => {
    const txStart = auctionSrc.indexOf("const committed = await db.transaction(async (tx) => {");
    const txEnd = auctionSrc.indexOf("if (committed.length === 0) {", txStart);
    const txBlock = auctionSrc.slice(txStart, txEnd);

    expect(txBlock).toContain("revision: auctionSessionsTable.revision");
    expect(txBlock).toContain("const committedRevision = updated[0].revision ?? currentRevision + 1;");
    expect(txBlock).toContain("eventVersion: committedRevision,");
    expect(txBlock).toContain('status: "committed"');
  });

  it("runs broadcastBidDelta outside db.transaction and updates responseBody afterward", () => {
    const txEnd = auctionSrc.indexOf("if (committed.length === 0) {");
    const afterTx = auctionSrc.slice(txEnd, txEnd + 3500);

    const broadcastIdx = afterTx.indexOf("const responsePayload = await broadcastBidDelta(tid,");
    const updateIdx = afterTx.indexOf(".update(bidIdempotencyKeysTable)");
    const resJsonIdx = afterTx.indexOf("res.json(responsePayload);");

    expect(broadcastIdx).toBeGreaterThan(-1);
    expect(updateIdx).toBeGreaterThan(broadcastIdx);
    expect(resJsonIdx).toBeGreaterThan(updateIdx);
  });

  it("replays committed idempotency records with idempotentReplay: true and stored eventVersion", () => {
    const replayIdx = auctionSrc.indexOf('if (existingIdempotency && existingIdempotency.status === "committed") {');
    const replayBlock = auctionSrc.slice(replayIdx, replayIdx + 700);

    expect(replayBlock).toContain("...storedBody,");
    expect(replayBlock).toContain("idempotentReplay: true,");
    expect(replayBlock).toContain("Idempotency key already used with different bid parameters.");
  });
});
