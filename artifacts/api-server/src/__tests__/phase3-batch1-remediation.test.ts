import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockRedisEnabled } = vi.hoisted(() => ({
  mockRedisEnabled: { value: false },
}));

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: {
      select: () => ({
        from: () => ({
          where: async () => [{ revision: 1, obsContextJson: null }],
        }),
      }),
    },
  };
});

vi.mock("../lib/redis", () => ({
  isRedisEnabled: () => mockRedisEnabled.value,
  markRedisUnavailable: vi.fn(),
  getRedisSubscriberClient: () => null,
  getRedisCommandClient: () => null,
}));

import {
  clearAllAuctionBuildCaches,
  getCachedRoster,
  getCachedStatic,
  resetAuctionBuildCacheForTests,
  setCachedRoster,
  setCachedStatic,
} from "../lib/auction-state-build-cache";
import {
  publishAuctionEventGuarded,
  resetLocalEventStateForTests,
} from "../lib/auction-events";

describe("Phase 3 Batch 1 Remediation — Cache Revision Stamps & Redis Fail-Closed", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    resetAuctionBuildCacheForTests();
    resetLocalEventStateForTests();
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  it("evicts rosterCache and staticCache when expectedAuctionRev advances (Guarantee C)", () => {
    setCachedRoster(701, {
      teams: [],
      counts: { soldCount: 0, unsoldCount: 0, availableCount: 3 },
      rosterPlayers: [],
      purses: [],
      auctionRev: 4,
    });
    setCachedStatic(701, {
      tournament: {
        playerSelectionMode: "sequential",
        timerSeconds: 30,
        bidTimerSeconds: 15,
        bidExtensionEnabled: false,
        bidExtensionThresholdSeconds: 5,
        bidExtensionSeconds: 5,
        bidTier1UpTo: 100000,
        bidTier1Increment: 10000,
        bidTier2UpTo: 200000,
        bidTier2Increment: 25000,
        bidTier3Increment: 50000,
        bidTiers: null,
        licenseStatus: "active",
        minimumSquadSize: 1,
        maximumSquadSize: 15,
        minBid: 1000,
        sponsorLogos: null,
        ownerBiddingEnabled: true,
      },
      tiers: [],
      auctionRev: 4,
    });

    expect(getCachedRoster(701, 4)).not.toBeNull();
    expect(getCachedStatic(701, 4)).not.toBeNull();

    // Advancing revision to 5 must immediately evict rev=4 entries despite active TTL
    expect(getCachedRoster(701, 5)).toBeNull();
    expect(getCachedStatic(701, 5)).toBeNull();
    expect(getCachedRoster(701, 4)).toBeNull();
  });

  it("clearAllAuctionBuildCaches clears all tournaments on subscriber reconnect", () => {
    setCachedRoster(702, {
      teams: [],
      counts: { soldCount: 1, unsoldCount: 0, availableCount: 2 },
      rosterPlayers: [],
      purses: [],
      auctionRev: 1,
    });
    clearAllAuctionBuildCaches();
    expect(getCachedRoster(702, 1)).toBeNull();
  });

  it("fails closed on publishAuctionEventGuarded when BIDWAR_REQUIRE_REDIS=true and REDIS_URL is unset", async () => {
    mockRedisEnabled.value = false;
    process.env.BIDWAR_REQUIRE_REDIS = "true";
    process.env.REDIS_URL = "";

    await expect(
      publishAuctionEventGuarded(
        703,
        { type: "auction_state", state: { revision: 1 } },
        { publicationKind: "snapshot", incomingAuctionRev: 1, incomingPresRev: 1 },
      ),
    ).rejects.toThrow(/Redis is required/i);
  });

  it("allows single-instance local development fallback when BIDWAR_REQUIRE_REDIS is unset and REDIS_URL is empty", async () => {
    mockRedisEnabled.value = false;
    delete process.env.BIDWAR_REQUIRE_REDIS;
    process.env.REDIS_URL = "";

    const res = await publishAuctionEventGuarded(
      704,
      { type: "auction_state", state: { revision: 1 } },
      { publicationKind: "snapshot", incomingAuctionRev: 1, incomingPresRev: 1 },
    );
    expect(res.published).toBe(true);
    if (res.published) {
      expect(res.envelope.version).toBe(1);
    }
  });
});
