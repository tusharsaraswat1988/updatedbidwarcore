import { describe, expect, it, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { BroadcastDirector } from "../../director/broadcast-director";
import { computeAuctionInputKey, computeDirectorSnapshotKey } from "../../director/snapshot-key";
import { DEFAULT_BROADCAST_SETTINGS } from "../../types";
import { adaptAuctionToBroadcastFrame } from "../auction-v2-adapter";
import {
  applyAuctionSseMessage,
  resetCachedVersionsForTests,
} from "@/lib/sync-auction-sse";
import { getGetAuctionStateQueryKey } from "@workspace/api-client-react";
import { mergeBidFields } from "@workspace/api-base/auction-bid-sync";
import { nextIncrement } from "@/lib/led-view/format-inr";
import type { DirectorContext } from "../../director/types";

function makeDirectorContext(overrides: Partial<DirectorContext> = {}): DirectorContext {
  return {
    tournamentId: 101,
    outputTarget: "obs",
    tournamentName: "BidWar Premier",
    tournamentLogoUrl: null,
    auctionStartsAt: null,
    sponsorLogos: [],
    settings: DEFAULT_BROADCAST_SETTINGS,
    isObsMode: true,
    isStaleFeed: false,
    formatAmount: (n: number) => `₹${n.toLocaleString("en-IN")}`,
    resolvePhotoSrc: (url) => url ?? null,
    auctionStatus: "active",
    currentPlayerId: 12,
    currentBid: 10_000,
    currentBidTeamId: null,
    currentBidTeamName: null,
    currentBidTeamColor: null,
    currentBidTeamLogoUrl: null,
    manualBiddingStage: null,
    timerEndsAt: null,
    remainingPlayersCount: 15,
    currentCategoryName: "Marquee",
    playerName: "Virat Kohli",
    playerPhotoUrl: null,
    playerRole: "Batsman",
    playerCity: "Delhi",
    playerBasePrice: 10_000,
    playerTag: null,
    displayIsBreak: false,
    breakEndsAt: null,
    breakMessage: null,
    outcomeType: null,
    outcomeKey: null,
    outcomeIsManual: false,
    soldPlayerName: null,
    soldPhotoUrl: null,
    soldAmount: null,
    soldTeamName: null,
    soldTeamColor: null,
    soldTeamLogoUrl: null,
    unsoldPlayerName: null,
    unsoldPhotoUrl: null,
    presentationContext: {
      viewMode: "live",
      top5Title: null,
      selectedTeamId: null,
      teamCycleActive: false,
      prize: null,
    },
    teamPurses: [
      {
        teamId: 1,
        teamName: "Royal Challengers",
        shortCode: "RCB",
        color: "#dc2626",
        logoUrl: null,
        purse: 1_000_000,
        purseUsed: 100_000,
        purseRemaining: 900_000,
        playersBought: 2,
        slotsRequired: 10,
      } as any,
    ],
    soldPlayers: [],
    summarySold: 2,
    summaryUnsold: 0,
    summaryRemaining: 15,
    summaryHighestBid: 100_000,
    summaryHighestBidPlayer: "Player A",
    summaryTopBuyerName: "Royal Challengers",
    summaryTopBuyerSpend: 100_000,
    summaryHighestTeamSpend: 100_000,
    summaryHighestTeamName: "Royal Challengers",
    nowMs: 1_700_000_000_000,
    ...overrides,
  };
}

describe("Step 3 — Live Display, OBS & SSE Manual Floor Bidding Integration", () => {
  beforeEach(() => {
    resetCachedVersionsForTests();
  });

  it("propagates Stage 1 manual bids & downward corrections through BroadcastDirector and OBS adapter without exposing any team", () => {
    const director = new BroadcastDirector();

    const startCtx = makeDirectorContext({
      manualBiddingStage: "bidding",
      currentBid: 10_000,
      currentBidTeamId: 1,
      currentBidTeamName: "Royal Challengers",
      currentBidTeamColor: "#dc2626",
    });

    const tickStart = director.tick(startCtx);
    expect(tickStart.frame.scene.kind).toBe("AUCTION");
    if (tickStart.frame.scene.kind === "AUCTION") {
      expect(tickStart.frame.scene.bidLabel).toBe("CURRENT BID");
      expect(tickStart.frame.scene.bidTeamName).toBeNull();
      expect(tickStart.frame.scene.manualBiddingStage).toBe("bidding");
    }

    const adapterStart = adaptAuctionToBroadcastFrame({
      directorFrame: tickStart.frame,
      tournamentName: "BidWar Premier",
      tournamentLogoUrl: null,
      sponsorLogos: [],
      state: {
        status: "active",
        currentPlayer: { id: 12, name: "Virat Kohli", role: "Batsman", basePrice: 10_000 } as any,
        currentBid: 10_000,
        currentBidTeamId: 1,
        manualBiddingStage: "bidding",
      } as any,
      teamPurses: startCtx.teamPurses,
      soldPlayers: [],
      formatAmount: startCtx.formatAmount,
      isStaleFeed: false,
      feedState: "live",
    });

    expect(adapterStart.scene).toBe("AUCTION");
    if (adapterStart.scene === "AUCTION") {
      expect(adapterStart.model.currentBid).toBe(10_000);
      expect(adapterStart.model.leadingTeam).toBeUndefined();
      expect(adapterStart.model.manualBiddingStage).toBe("bidding");
    }

    // Downward correction from 40,000 -> 30,000 must bust director snapshot cache cleanly
    const fortyCtx = makeDirectorContext({ manualBiddingStage: "bidding", currentBid: 40_000 });
    const tickForty = director.tick(fortyCtx);
    const thirtyCtx = makeDirectorContext({ manualBiddingStage: "bidding", currentBid: 30_000 });
    const tickThirty = director.tick(thirtyCtx);

    expect(tickThirty.frame.frameId).not.toBe(tickForty.frame.frameId);
    if (tickThirty.frame.scene.kind === "AUCTION") {
      expect(tickThirty.frame.scene.bidAmountLabel).toBe("₹30,000");
      expect(tickThirty.frame.scene.bidTeamName).toBeNull();
    }

    // Close bidding -> Stage 2 closed indicator still with zero team exposure
    const closedCtx = makeDirectorContext({ manualBiddingStage: "closed", currentBid: 30_000 });
    const tickClosed = director.tick(closedCtx);
    expect(
      computeDirectorSnapshotKey(closedCtx, director.getState()),
    ).not.toBe(computeDirectorSnapshotKey(thirtyCtx, director.getState()));
    expect(
      computeAuctionInputKey({
        tournamentId: 101,
        tournamentName: "BidWar Premier",
        tournamentLogoUrl: null,
        auctionStartsAt: null,
        sponsorLogos: [],
        settings: DEFAULT_BROADCAST_SETTINGS,
        isObsMode: true,
        isStaleFeed: false,
        state: { currentBid: 30_000, manualBiddingStage: "closed" } as any,
        teamPurses: startCtx.teamPurses,
        displayIsBreak: false,
        breakEndsAt: null,
        breakMessage: null,
        outcomeKey: null,
        summarySold: 2,
        summaryUnsold: 0,
        summaryRemaining: 15,
        summaryHighestBid: 100_000,
        summaryTopBuyerName: "Royal Challengers",
        summaryHighestTeamSpend: 100_000,
      }),
    ).not.toBe(
      computeAuctionInputKey({
        tournamentId: 101,
        tournamentName: "BidWar Premier",
        tournamentLogoUrl: null,
        auctionStartsAt: null,
        sponsorLogos: [],
        settings: DEFAULT_BROADCAST_SETTINGS,
        isObsMode: true,
        isStaleFeed: false,
        state: { currentBid: 30_000, manualBiddingStage: "bidding" } as any,
        teamPurses: startCtx.teamPurses,
        displayIsBreak: false,
        breakEndsAt: null,
        breakMessage: null,
        outcomeKey: null,
        summarySold: 2,
        summaryUnsold: 0,
        summaryRemaining: 15,
        summaryHighestBid: 100_000,
        summaryTopBuyerName: "Royal Challengers",
        summaryHighestTeamSpend: 100_000,
      }),
    );

    const adapterClosed = adaptAuctionToBroadcastFrame({
      directorFrame: tickClosed.frame,
      tournamentName: "BidWar Premier",
      tournamentLogoUrl: null,
      sponsorLogos: [],
      state: {
        status: "active",
        currentPlayer: { id: 12, name: "Virat Kohli", role: "Batsman", basePrice: 10_000 } as any,
        currentBid: 30_000,
        currentBidTeamId: null,
        manualBiddingStage: "closed",
      } as any,
      teamPurses: startCtx.teamPurses,
      soldPlayers: [],
      formatAmount: closedCtx.formatAmount,
      isStaleFeed: false,
      feedState: "live",
    });

    if (adapterClosed.scene === "AUCTION") {
      expect(adapterClosed.model.manualBiddingStage).toBe("closed");
      expect(adapterClosed.model.leadingTeam).toBeUndefined();
    }
  });

  it("preserves automatic bidding leader timeline and team display when manualBiddingStage is null", () => {
    const director = new BroadcastDirector();
    const autoCtx = makeDirectorContext({
      manualBiddingStage: null,
      currentBid: 50_000,
      currentBidTeamId: 1,
      currentBidTeamName: "Royal Challengers",
      currentBidTeamColor: "#dc2626",
      timerEndsAt: "2026-12-14T10:00:00.000Z",
    });

    const tickAuto = director.tick(autoCtx);
    expect(tickAuto.frame.scene.kind).toBe("AUCTION");
    if (tickAuto.frame.scene.kind === "AUCTION") {
      expect(tickAuto.frame.scene.bidLabel).toBe("CURRENT BID");
      expect(tickAuto.frame.scene.bidTeamName).toBe("Royal Challengers");
      expect(tickAuto.frame.scene.timerEndsAt).toBe("2026-12-14T10:00:00.000Z");
    }

    const adaptedAuto = adaptAuctionToBroadcastFrame({
      directorFrame: tickAuto.frame,
      tournamentName: "BidWar Premier",
      tournamentLogoUrl: null,
      sponsorLogos: [],
      state: {
        status: "active",
        currentPlayer: { id: 12, name: "Virat Kohli", role: "Batsman", basePrice: 10_000 } as any,
        currentBid: 50_000,
        currentBidTeamId: 1,
        manualBiddingStage: null,
      } as any,
      teamPurses: autoCtx.teamPurses,
      soldPlayers: [],
      formatAmount: autoCtx.formatAmount,
      isStaleFeed: false,
      feedState: "live",
    });

    if (adaptedAuto.scene === "AUCTION") {
      expect(adaptedAuto.model.leadingTeam?.teamId).toBe("1");
      expect(adaptedAuto.model.leadingTeam?.name).toBe("Royal Challengers");
      expect(adaptedAuto.model.manualBiddingStage).toBeNull();
    }
  });

  it("handles null currentBidTeamId, downward auction_state corrections, and sold stage reset in SSE sync", () => {
    const qc = new QueryClient();
    const TID = 77;
    const key = getGetAuctionStateQueryKey(TID);

    // Clear team leader cleanly when null is explicitly supplied
    const merged = mergeBidFields(
      { currentBid: 20_000, currentBidTeamId: 1, currentBidTeamName: "RCB", manualBiddingStage: null },
      { currentBid: 10_000, currentBidTeamId: null, currentBidTeamName: null, manualBiddingStage: "bidding" },
      11,
    );
    expect(merged.currentBid).toBe(10_000);
    expect(merged.currentBidTeamId).toBeNull();
    expect(merged.currentBidTeamName).toBeNull();
    expect(merged.manualBiddingStage).toBe("bidding");

    // 40,000 -> 30,000 downward correction via auction_state snapshot
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 20,
      state: {
        status: "active",
        currentBid: 40_000,
        currentBidTeamId: null,
        manualBiddingStage: "bidding",
      },
    } as any);
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 21,
      state: {
        status: "active",
        currentBid: 30_000,
        currentBidTeamId: null,
        manualBiddingStage: "bidding",
      },
    } as any);
    expect(qc.getQueryData<any>(key).currentBid).toBe(30_000);

    // Close then SOLD clears manualBiddingStage
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 22,
      state: {
        status: "active",
        currentBid: 50_000,
        currentBidTeamId: null,
        manualBiddingStage: "closed",
      },
    } as any);
    applyAuctionSseMessage(qc, TID, {
      type: "sold",
      version: 23,
      playerId: 12,
      teamId: 1,
      amount: 50_000,
      currentPlayerId: null,
      currentBid: null,
      currentBidTeamId: null,
      lastOutcome: { type: "sold", playerId: 12, teamId: 1, teamName: "RCB", amount: 50_000 },
    } as any);
    expect(qc.getQueryData<any>(key).manualBiddingStage).toBeNull();
    expect(qc.getQueryData<any>(key).outcome.teamName).toBe("RCB");
  });

  it("computes Main LED nextIncrement using authoritative server bidIncrement and tiers before flat baseStep", () => {
    const tiers = [
      { upTo: 50_000, step: 10_000 },
      { upTo: 150_000, step: 25_000 },
      { upTo: Number.MAX_SAFE_INTEGER, step: 50_000 },
    ];
    // Authoritative server bidIncrement always wins (e.g. category override or jump bid)
    expect(nextIncrement(50_000, tiers, 10_000, 25_000)).toBe(25_000);
    // Without authoritative server step, tier brackets win over flat baseStep
    expect(nextIncrement(20_000, tiers, 10_000, 0)).toBe(10_000);
    expect(nextIncrement(50_000, tiers, 10_000, 0)).toBe(25_000);
    expect(nextIncrement(150_000, tiers, 10_000, 0)).toBe(50_000);
    // Falls back to flat baseStep when no tiers are active
    expect(nextIncrement(50_000, [], 15_000, 0)).toBe(15_000);
  });
});
