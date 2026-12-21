import { describe, it, expect, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  getGetAuctionStateQueryKey,
  getGetTeamPursesQueryKey,
  getGetTeamQueryKey,
  getGetTeamScoutQueryKey,
} from "@workspace/api-client-react";
import { isPlayerOnAuctionStage } from "../auction-stage";
import {
  applyAuctionSseMessage,
  resetAuctionEventVersion,
  resetCachedVersionsForTests,
} from "../sync-auction-sse";

describe("Issue 04 — isPlayerOnAuctionStage navigation lock", () => {
  it("locks only during active online owner-eligible bidding", () => {
    expect(isPlayerOnAuctionStage(null)).toBe(false);
    expect(isPlayerOnAuctionStage({ status: "idle", currentPlayer: null })).toBe(false);
    expect(isPlayerOnAuctionStage({ status: "paused", currentPlayer: { id: 1 } })).toBe(false);
    expect(isPlayerOnAuctionStage({ status: "active", currentPlayer: null })).toBe(false);
    expect(
      isPlayerOnAuctionStage({
        status: "active",
        currentPlayer: { id: 1 },
        manualBiddingStage: null,
        ownerBiddingEnabled: true,
      }),
    ).toBe(true);
    expect(
      isPlayerOnAuctionStage({
        status: "active",
        currentPlayer: { id: 1 },
        manualBiddingStage: "bidding",
        ownerBiddingEnabled: true,
      }),
    ).toBe(false);
    expect(
      isPlayerOnAuctionStage({
        status: "active",
        currentPlayer: { id: 1 },
        manualBiddingStage: "closed",
        ownerBiddingEnabled: true,
      }),
    ).toBe(false);
    expect(
      isPlayerOnAuctionStage({
        status: "active",
        currentPlayer: { id: 1 },
        manualBiddingStage: null,
        ownerBiddingEnabled: false,
      }),
    ).toBe(false);
    expect(isPlayerOnAuctionStage({ status: "completed", currentPlayer: null })).toBe(false);
  });
});

describe("Phase 2 — Owner App SSE sync (manual_bid & purse invalidations)", () => {
  const tournamentId = 77;
  let qc: QueryClient;

  beforeEach(() => {
    resetCachedVersionsForTests();
    resetAuctionEventVersion(tournamentId);
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(getGetAuctionStateQueryKey(tournamentId), {
      status: "active",
      currentPlayer: { id: 101, name: "Virat" },
      currentBid: 10_000,
      currentBidTeamId: 5,
      manualBiddingStage: null,
      revision: 10,
      teamPurses: [{ teamId: 5, purseRemaining: 100_000, maxAllowedBid: 80_000 }],
    });
    qc.setQueryData(getGetTeamScoutQueryKey(tournamentId), { teams: [], unsoldPlayers: [] });
    qc.setQueryData(getGetTeamQueryKey(tournamentId, 5), { id: 5, purse: 100_000, purseUsed: 0 });
    applyAuctionSseMessage(qc, tournamentId, {
      type: "auction_state",
      version: 10,
      state: qc.getQueryData(getGetAuctionStateQueryKey(tournamentId)) as Record<string, unknown>,
    });
  });

  it("applies manual_bid increments and downward corrections without refetching", () => {
    applyAuctionSseMessage(qc, tournamentId, {
      type: "manual_bid",
      version: 11,
      playerId: 101,
      currentBid: 20_000,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "bid",
      lastAction: "Manual bid ₹20,000",
    });

    let state = qc.getQueryData<Record<string, unknown>>(getGetAuctionStateQueryKey(tournamentId));
    expect(state?.currentBid).toBe(20_000);
    expect(state?.currentBidTeamId).toBeNull();
    expect(state?.manualBiddingStage).toBe("bidding");
    expect(qc.getQueryState(getGetTeamScoutQueryKey(tournamentId))?.isInvalidated).toBe(false);
    expect(qc.getQueryState(getGetTeamQueryKey(tournamentId, 5))?.isInvalidated).toBe(false);

    // Downward correction must NOT be dropped
    applyAuctionSseMessage(qc, tournamentId, {
      type: "manual_bid",
      version: 12,
      playerId: 101,
      currentBid: 15_000,
      manualBiddingStage: "bidding",
      revision: 12,
      action: "correction",
      lastAction: "Manual bid corrected to ₹15,000",
    });

    state = qc.getQueryData<Record<string, unknown>>(getGetAuctionStateQueryKey(tournamentId));
    expect(state?.currentBid).toBe(15_000);
    expect(state?.revision).toBe(12);

    // Stale manual_bid is rejected
    applyAuctionSseMessage(qc, tournamentId, {
      type: "manual_bid",
      version: 11,
      playerId: 101,
      currentBid: 99_000,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "bid",
    });
    state = qc.getQueryData<Record<string, unknown>>(getGetAuctionStateQueryKey(tournamentId));
    expect(state?.currentBid).toBe(15_000);
  });

  it("invalidates auction state on playerId mismatch or sequence gap", () => {
    applyAuctionSseMessage(qc, tournamentId, {
      type: "manual_bid",
      version: 11,
      playerId: 999,
      currentBid: 25_000,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "bid",
    });
    expect(qc.getQueryState(getGetAuctionStateQueryKey(tournamentId))?.isInvalidated).toBe(true);

    qc.setQueryData(getGetAuctionStateQueryKey(tournamentId), {
      status: "active",
      currentPlayer: { id: 101 },
      currentBid: 15_000,
    });
    applyAuctionSseMessage(qc, tournamentId, {
      type: "manual_bid",
      version: 15,
      playerId: 101,
      currentBid: 40_000,
      manualBiddingStage: "bidding",
      revision: 15,
      action: "bid",
    });
    expect(qc.getQueryState(getGetAuctionStateQueryKey(tournamentId))?.isInvalidated).toBe(true);
  });

  it("invalidates scout and team queries on sold and purse-changing auction_state", () => {
    applyAuctionSseMessage(qc, tournamentId, {
      type: "sold",
      version: 11,
      playerId: 101,
      teamId: 5,
      amount: 20_000,
      currentPlayerId: null,
      teamPurses: [{ teamId: 5, purseRemaining: 80_000, maxAllowedBid: 60_000 } as never],
      invalidate: ["bids", "players"],
    });

    expect(qc.getQueryData(getGetTeamPursesQueryKey(tournamentId))).toEqual([
      { teamId: 5, purseRemaining: 80_000, maxAllowedBid: 60_000 },
    ]);
    expect(qc.getQueryState(getGetTeamScoutQueryKey(tournamentId))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(getGetTeamQueryKey(tournamentId, 5))?.isInvalidated).toBe(true);
  });
});
