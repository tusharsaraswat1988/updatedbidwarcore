import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  FAIR_QUEUE_PAYLOAD_VERSION,
  FAIR_RANDOM_POOL_THRESHOLD,
  pickRandomPlayerFromPool,
  pickSequentialPlayerFromPool,
  removePlayerFromFairQueue,
} from "@workspace/api-base/auction-player-selection";

describe("pickRandomPlayerFromPool", () => {
  it("uses independent random draw when the pool is larger than the fair threshold", () => {
    const pool = Array.from({ length: FAIR_RANDOM_POOL_THRESHOLD + 1 }, (_, i) => ({
      id: i + 1,
    }));

    const result = pickRandomPlayerFromPool(pool, {
      queueJson: JSON.stringify([99]),
      lastPlayerId: 3,
    });

    expect(pool.some((p) => p.id === result.playerId)).toBe(true);
    expect(result.queueJson).toBeNull();
  });

  it("alternates between two players without immediate repeats", () => {
    const pool = [{ id: 10 }, { id: 20 }];

    const first = pickRandomPlayerFromPool(pool, {
      queueJson: null,
      lastPlayerId: 10,
    });
    const second = pickRandomPlayerFromPool(pool, {
      queueJson: first.queueJson,
      lastPlayerId: first.playerId,
    });
    const third = pickRandomPlayerFromPool(pool, {
      queueJson: second.queueJson,
      lastPlayerId: second.playerId,
    });

    expect(first.playerId).not.toBe(10);
    expect(second.playerId).not.toBe(first.playerId);
    expect(third.playerId).not.toBe(second.playerId);
    expect(new Set([first.playerId, second.playerId, third.playerId]).size).toBe(2);
  });

  it("covers every player in a three-player pool before repeating", () => {
    const pool = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const seen: number[] = [];
    let queueJson: string | null = null;
    let lastPlayerId: number | null = null;

    for (let i = 0; i < 3; i++) {
      const result = pickRandomPlayerFromPool(pool, { queueJson, lastPlayerId });
      seen.push(result.playerId);
      queueJson = result.queueJson;
      lastPlayerId = result.playerId;
    }

    expect(new Set(seen)).toEqual(new Set([1, 2, 3]));
  });

  it("reshuffles when the pool membership changes", () => {
    const initial = pickRandomPlayerFromPool([{ id: 1 }, { id: 2 }, { id: 3 }], {
      queueJson: null,
      lastPlayerId: null,
    });

    const afterRemoval = pickRandomPlayerFromPool([{ id: 1 }, { id: 3 }], {
      queueJson: initial.queueJson,
      lastPlayerId: initial.playerId,
    });

    expect([1, 3]).toContain(afterRemoval.playerId);
  });

  it("stores structured fair-queue payload across picks", () => {
    const first = pickRandomPlayerFromPool(
      [{ id: 1 }, { id: 2 }, { id: 3 }],
      { queueJson: null, lastPlayerId: null },
    );
    expect(first.queueJson).toMatch(/"pool"/);
    expect(first.queueJson).toMatch(/"queue"/);

    const second = pickRandomPlayerFromPool(
      [{ id: 1 }, { id: 2 }, { id: 3 }],
      { queueJson: first.queueJson, lastPlayerId: first.playerId },
    );
    expect(second.playerId).not.toBe(first.playerId);
    const payload = JSON.parse(second.queueJson!);
    expect(payload.queue).toHaveLength(1);
  });

  it("reshuffles legacy queue when a queued player leaves the pool", () => {
    const legacy = pickRandomPlayerFromPool([{ id: 1 }, { id: 2 }, { id: 3 }], {
      queueJson: null,
      lastPlayerId: null,
    });
    const afterSold = pickRandomPlayerFromPool([{ id: 1 }, { id: 3 }], {
      queueJson: JSON.stringify([2, 3]),
      lastPlayerId: 1,
    });
    expect([1, 3]).toContain(afterSold.playerId);
    expect(afterSold.queueJson).toMatch(/"pool"/);
  });
});

describe("pickSequentialPlayerFromPool", () => {
  it("prefers serialNo over db id", () => {
    expect(
      pickSequentialPlayerFromPool([
        { id: 100, serialNo: 5 },
        { id: 2, serialNo: 1 },
      ]),
    ).toBe(2);
  });

  it("falls back to id when serialNo is missing", () => {
    expect(
      pickSequentialPlayerFromPool([
        { id: 5 },
        { id: 2 },
      ]),
    ).toBe(2);
  });
});

describe("auction player selection mode and fair-queue integrity", () => {
  it("removes a manually picked player from fair-random queue without dropping remaining queued turns", () => {
    const queueJson = JSON.stringify({
      v: FAIR_QUEUE_PAYLOAD_VERSION,
      pool: [10, 20, 30, 40],
      queue: [30, 10, 40, 20],
    });

    const updated = removePlayerFromFairQueue(queueJson, 10);
    expect(updated).not.toBeNull();
    const parsed = JSON.parse(updated!);
    expect(parsed.pool).toEqual([20, 30, 40]);
    expect(parsed.queue).toEqual([30, 40, 20]);

    const nextPick = pickRandomPlayerFromPool(
      [{ id: 20 }, { id: 30 }, { id: 40 }],
      { queueJson: updated, lastPlayerId: 10 },
    );
    expect(nextPick.playerId).toBe(30);
  });

  it("returns null when removing the last remaining player from fair-random queue", () => {
    const queueJson = JSON.stringify({
      v: FAIR_QUEUE_PAYLOAD_VERSION,
      pool: [10, 20],
      queue: [10],
    });

    expect(removePlayerFromFairQueue(queueJson, 10)).toBeNull();
    expect(removePlayerFromFairQueue(null, 10)).toBeNull();
  });

  it("invalidates build cache on playerSelectionMode updates before broadcasting settings_changed", () => {
    const tournamentsSrc = readFileSync(
      path.resolve(__dirname, "../routes/tournaments.ts"),
      "utf8",
    );
    const cacheCheckIdx = tournamentsSrc.indexOf("d.playerSelectionMode !== undefined");
    const broadcastIdx = tournamentsSrc.indexOf('broadcastToTournament(id, { type: "settings_changed" })');

    expect(cacheCheckIdx).toBeGreaterThan(-1);
    expect(broadcastIdx).toBeGreaterThan(cacheCheckIdx);
  });

  it("guards POST /next-player against unavailable playerId and blank draws in manual mode", () => {
    const auctionSrc = readFileSync(
      path.resolve(__dirname, "../routes/auction.ts"),
      "utf8",
    );
    const handlerStart = auctionSrc.indexOf(
      'router.post("/tournaments/:tournamentId/auction/next-player"',
    );
    const handlerEnd = auctionSrc.indexOf(
      'router.post("/tournaments/:tournamentId/auction/bid"',
    );
    const handler = auctionSrc.slice(handlerStart, handlerEnd);

    expect(handler).toContain('eq(playersTable.status, "available")');
    expect(handler).toContain("removePlayerFromFairQueue(session.randomDrawQueue, playerId)");
    expect(handler).toContain('if (effectiveMode === "manual")');
  });

  it("clears deferredPlayerIds and randomDrawQueue during operational reset/activate-live and single re-auction", () => {
    const lifecycleSrc = readFileSync(
      path.resolve(__dirname, "../lib/tournament-lifecycle-service.ts"),
      "utf8",
    );
    expect(lifecycleSrc).toContain("deferredPlayerIds: null");
    expect(lifecycleSrc).toContain("randomDrawQueue: null");

    const auctionSrc = readFileSync(
      path.resolve(__dirname, "../routes/auction.ts"),
      "utf8",
    );
    const reauctionStart = auctionSrc.indexOf('router.post("/tournaments/:tournamentId/auction/re-auction"');
    const reauctionEnd = auctionSrc.indexOf('router.post("/tournaments/:tournamentId/auction/re-auction-unsold"');
    const reauctionHandler = auctionSrc.slice(reauctionStart, reauctionEnd);
    expect(reauctionHandler).toContain("nextDeferredIds");
    expect(reauctionHandler).toContain("deferredPlayerIds:");
  });
});
