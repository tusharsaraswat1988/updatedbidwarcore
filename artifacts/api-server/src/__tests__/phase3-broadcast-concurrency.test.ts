import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRedisState,
  mockDbState,
  mockPublishedFrames,
} = vi.hoisted(() => ({
  mockRedisState: {
    enabled: true,
    available: true,
    version: new Map<string, number>(),
    pubMeta: new Map<string, { auctionRev: number; presRev: number }>(),
    events: new Map<string, string[]>(),
  },
  mockDbState: {
    auctionRev: 10,
    presRev: 5,
  },
  mockPublishedFrames: [] as Array<{ channel: string; payload: string }>,
}));

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: {
      select: () => ({
        from: () => ({
          where: async () => [
            {
              revision: mockDbState.auctionRev,
              obsContextJson: JSON.stringify({
                context: "auction",
                selectedTeamId: null,
                revision: mockDbState.presRev,
              }),
            },
          ],
        }),
      }),
    },
  };
});

vi.mock("../lib/redis", () => ({
  isRedisEnabled: () => mockRedisState.enabled,
  markRedisUnavailable: () => {
    mockRedisState.available = false;
  },
  getRedisSubscriberClient: () => null,
  getRedisCommandClient: () => {
    if (!mockRedisState.enabled || !mockRedisState.available) return null;
    return {
      get: async (key: string) => {
        const v = mockRedisState.version.get(key);
        return v !== undefined ? String(v) : null;
      },
      set: async (key: string, val: string) => {
        mockRedisState.version.set(key, Number(val));
      },
      lrange: async (key: string, start: number, stop: number) => {
        const list = mockRedisState.events.get(key) ?? [];
        return list.slice(start, stop + 1);
      },
      // Executes exact semantics of LUA_ATOMIC_PUBLISH_WITH_WATERMARK in-memory
      eval: async (_script: string, _numKeys: number, ...args: string[]) => {
        const [verKey, metaKey, bufKey, pubChan, mode, inAucStr, inPresStr, dbAucStr, dbPresStr, maxBufStr, bodyTail] = args;
        const inAuctionRev = Number(inAucStr);
        const inPresRev = Number(inPresStr);
        const dbAuctionRev = Number(dbAucStr);
        const dbPresRev = Number(dbPresStr);
        const maxBuf = Number(maxBufStr);

        const existingMeta = mockRedisState.pubMeta.get(metaKey);
        let storedAuction = existingMeta?.auctionRev ?? dbAuctionRev;
        if (dbAuctionRev > storedAuction) storedAuction = dbAuctionRev;
        let storedPres = existingMeta?.presRev ?? dbPresRev;
        if (dbPresRev > storedPres) storedPres = dbPresRev;

        if (mode === "snapshot") {
          if (inAuctionRev >= 0 && inAuctionRev < storedAuction) {
            mockRedisState.pubMeta.set(metaKey, { auctionRev: storedAuction, presRev: storedPres });
            return [0, storedAuction, storedPres, "auction_rev"];
          }
          if (inPresRev >= 0 && inPresRev < storedPres) {
            mockRedisState.pubMeta.set(metaKey, { auctionRev: storedAuction, presRev: storedPres });
            return [0, storedAuction, storedPres, "pres_rev"];
          }
          if (inAuctionRev > storedAuction) storedAuction = inAuctionRev;
          if (inPresRev > storedPres) storedPres = inPresRev;
        } else if (mode === "delta") {
          if (inAuctionRev >= 0 && inAuctionRev < storedAuction) {
            mockRedisState.pubMeta.set(metaKey, { auctionRev: storedAuction, presRev: storedPres });
            return [0, storedAuction, storedPres, "auction_rev"];
          }
          if (inAuctionRev > storedAuction) storedAuction = inAuctionRev;
        }

        mockRedisState.pubMeta.set(metaKey, { auctionRev: storedAuction, presRev: storedPres });

        const currentVer = mockRedisState.version.get(verKey);
        const nextVer =
          currentVer === undefined
            ? storedAuction > 0
              ? storedAuction
              : 1
            : storedAuction > currentVer
              ? storedAuction
              : currentVer + 1;
        mockRedisState.version.set(verKey, nextVer);

        const serialized = `{"version":${nextVer},${bodyTail}`;
        const list = mockRedisState.events.get(bufKey) ?? [];
        list.unshift(serialized);
        if (list.length > maxBuf) list.length = maxBuf;
        mockRedisState.events.set(bufKey, list);
        mockPublishedFrames.push({ channel: pubChan, payload: serialized });

        return [nextVer, storedAuction, storedPres, "ok"];
      },
    };
  },
}));

import {
  getEventsAfter,
  LUA_ATOMIC_PUBLISH_WITH_WATERMARK,
  publishAuctionEventGuarded,
  resetLocalEventStateForTests,
} from "../lib/auction-events";
import { emitAuctionStateEventGuarded, emitSoldEvent } from "../lib/auction-broadcast";

const TID = 9901;

describe("Phase 3 Batch 1 — Cross-Instance Watermark, Redis Expiry & Delta Independence", () => {
  beforeEach(() => {
    resetLocalEventStateForTests();
    mockRedisState.enabled = true;
    mockRedisState.available = true;
    mockRedisState.version.clear();
    mockRedisState.pubMeta.clear();
    mockRedisState.events.clear();
    mockDbState.auctionRev = 10;
    mockDbState.presRev = 5;
    mockPublishedFrames.length = 0;
  });

  afterEach(() => {
    delete process.env.BIDWAR_REQUIRE_REDIS;
  });

  it("includes atomic watermark check, version allocation, replay insert, and publish in Lua script", () => {
    expect(LUA_ATOMIC_PUBLISH_WITH_WATERMARK).toContain("redis.call('hget', metaKey, 'auctionRev')");
    expect(LUA_ATOMIC_PUBLISH_WITH_WATERMARK).toContain("redis.call('hget', metaKey, 'presRev')");
    expect(LUA_ATOMIC_PUBLISH_WITH_WATERMARK).toContain("redis.call('lpush', bufKey, serialized)");
    expect(LUA_ATOMIC_PUBLISH_WITH_WATERMARK).toContain("redis.call('publish', pubChan, serialized)");
  });

  it("rejects cross-instance stale presentation snapshot after Instance B committed and published", async () => {
    // Instance B commits presRev=6 and publishes first
    mockDbState.presRev = 6;
    const instB = await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 10,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 6, globalBranding: null },
    });
    expect(instB.emitted).toBe(true);

    // Instance A (built earlier at presRev=5) tries to publish afterward
    const instA = await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 10,
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 5,
        globalBranding: { kind: "sponsor", name: "Stale", logoUrl: "https://x", seq: 1 },
      },
    });

    expect(instA).toEqual({ emitted: false, reason: "pres_rev" });
    expect(mockPublishedFrames).toHaveLength(1);
    const replay = await getEventsAfter(TID, 0);
    expect(replay).toHaveLength(1);
    expect((replay[0]?.state as { presentationContext?: { revision?: number } })?.presentationContext?.revision).toBe(6);
  });

  it("recovers watermarks from PostgreSQL after Redis restart or key expiry and rejects stale snapshots", async () => {
    // Simulate Redis restart / key eviction: pubMeta & version cleared while DB holds (12, 8)
    mockDbState.auctionRev = 12;
    mockDbState.presRev = 8;

    const staleAuction = await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 11,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 8 },
    });
    expect(staleAuction).toEqual({ emitted: false, reason: "auction_rev" });

    const stalePres = await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 12,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 7 },
    });
    expect(stalePres).toEqual({ emitted: false, reason: "pres_rev" });

    const fresh = await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 12,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 8 },
    });
    expect(fresh.emitted).toBe(true);
  });

  it("never blocks SOLD delta when presentation revision is higher, and protects against older snapshot afterward", async () => {
    // Presentation advances to presRev=9
    mockDbState.presRev = 9;
    await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 10,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 9, globalBranding: null },
    });

    // Concurrent SOLD delta at auctionRev=11 (carries no presentationContext)
    mockDbState.auctionRev = 11;
    await emitSoldEvent(TID, {
      revision: 11,
      playerId: 42,
      teamId: 3,
      amount: 150000,
      lastOutcome: { type: "sold", playerId: 42, amount: 150000 },
      lastAction: "SOLD",
      teamPurses: [],
      soldPlayersCount: 1,
      unsoldPlayersCount: 0,
      remainingPlayersCount: 9,
      currentPlayerId: null,
      currentBid: null,
      currentBidTeamId: null,
      timerEndsAt: null,
      timerType: null,
      lastSoldPlayer: null,
    });

    expect(mockPublishedFrames).toHaveLength(2);
    const soldEnvelope = JSON.parse(mockPublishedFrames[1]!.payload) as { type: string; revision: number };
    expect(soldEnvelope.type).toBe("sold");
    expect(soldEnvelope.revision).toBe(11);

    // A stale auction_state from revision=10 must now be rejected even if presRev=9
    const staleSnapshot = await emitAuctionStateEventGuarded(TID, {
      tournamentId: TID,
      revision: 10,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 9 },
    });
    expect(staleSnapshot).toEqual({ emitted: false, reason: "auction_rev" });
  });

  it("fails safely when BIDWAR_REQUIRE_REDIS=true and Redis is unavailable", async () => {
    mockRedisState.available = false;
    process.env.BIDWAR_REQUIRE_REDIS = "true";

    await expect(
      publishAuctionEventGuarded(
        TID,
        { type: "auction_state", state: { revision: 1 } },
        { publicationKind: "snapshot", incomingAuctionRev: 1, incomingPresRev: 1 },
      ),
    ).rejects.toThrow(/Redis is required/i);
  });
});
