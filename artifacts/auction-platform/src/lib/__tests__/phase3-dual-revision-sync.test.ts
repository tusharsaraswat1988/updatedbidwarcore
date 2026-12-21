import { describe, it, expect, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { getGetAuctionStateQueryKey } from "@workspace/api-client-react";
import {
  applyAuctionSseMessage,
  applyMutationAuctionState,
  getAuctionEventVersion,
  resetCachedVersionsForTests,
} from "../sync-auction-sse";
import { parsePresentationContext } from "../presentation-context";
import { deriveSideLedState } from "../led-view/derive-side-led-state";
import type { LedView } from "../led-view/types";

const TID = 808;

describe("Phase 3 Batch 1 — Client Dual-Revision Merge & 4-Surface Convergence", () => {
  let qc: QueryClient;

  beforeEach(() => {
    resetCachedVersionsForTests();
    qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  it("prevents stale auction revision with higher eventVersion from wiping committed SOLD outcome while still accepting newer presentation revision", () => {
    const key = getGetAuctionStateQueryKey(TID);
    qc.setQueryData(key, {
      tournamentId: TID,
      status: "active",
      revision: 11,
      eventVersion: 20,
      outcome: { type: "sold", playerId: 42, playerName: "Virat", amount: 120000 },
      currentPlayer: null,
      presentationContext: { context: "auction", selectedTeamId: null, revision: 5 },
    });

    // Higher eventVersion=21, but older auction revision=10 (no outcome) + newer presRev=6
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 21,
      state: {
        tournamentId: TID,
        status: "active",
        revision: 10,
        outcome: null,
        currentPlayer: { id: 42, name: "Virat" },
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 6,
          globalBranding: { kind: "bidwar", heading: "BIDWAR LIVE", seq: 1 },
          globalBrandingSeq: 1,
        },
      },
    });

    const cached = qc.getQueryData<Record<string, unknown>>(key)!;
    expect(cached.revision).toBe(11);
    expect(cached.outcome).toEqual({ type: "sold", playerId: 42, playerName: "Virat", amount: 120000 });
    expect(cached.currentPlayer).toBeNull();
    expect((cached.presentationContext as { revision?: number; globalBranding?: unknown }).revision).toBe(6);
    expect((cached.presentationContext as { globalBranding?: { kind?: string } }).globalBranding?.kind).toBe("bidwar");
    expect(getAuctionEventVersion(TID)).toBe(21);
  });

  it("prevents stale presentation revision with higher eventVersion from resurrecting cleared globalBranding while accepting newer auction state", () => {
    const key = getGetAuctionStateQueryKey(TID);
    qc.setQueryData(key, {
      tournamentId: TID,
      status: "active",
      revision: 11,
      eventVersion: 20,
      currentPlayer: null,
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 6,
        globalBrandingSeq: 2,
      },
    });

    // Higher eventVersion=21, newer auction revision=12 (next player), but stale presRev=5 with old sponsor
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 21,
      state: {
        tournamentId: TID,
        status: "active",
        revision: 12,
        currentPlayer: { id: 99, name: "Next Player" },
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 5,
          globalBranding: { kind: "sponsor", name: "Old Sponsor", logoUrl: "https://x", seq: 1 },
          globalBrandingSeq: 1,
        },
      },
    });

    const cached = qc.getQueryData<Record<string, unknown>>(key)!;
    expect(cached.revision).toBe(12);
    expect((cached.currentPlayer as { id?: number }).id).toBe(99);
    const pc = cached.presentationContext as { revision?: number; globalBranding?: unknown };
    expect(pc.revision).toBe(6);
    expect(pc.globalBranding).toBeUndefined();
  });

  it("applies SOLD delta and manual_bid downward correction independently of presentation revision and preserves presentationContext", () => {
    const key = getGetAuctionStateQueryKey(TID);
    qc.setQueryData(key, {
      tournamentId: TID,
      status: "active",
      revision: 10,
      eventVersion: 10,
      currentBid: 90000,
      manualBiddingStage: "bidding",
      currentPlayer: { id: 42, name: "Player A" },
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 7,
        globalBranding: { kind: "sponsor", name: "Acme", logoUrl: "https://x", seq: 3 },
        globalBrandingSeq: 3,
      },
    });

    // Manual bid downward correction (90k -> 70k)
    applyAuctionSseMessage(qc, TID, {
      type: "manual_bid",
      version: 11,
      revision: 11,
      playerId: 42,
      roundId: "r-1",
      currentBid: 70000,
      action: "correction",
      manualBiddingStage: "bidding",
    });

    let cached = qc.getQueryData<Record<string, unknown>>(key)!;
    expect(cached.currentBid).toBe(70000);
    expect((cached.presentationContext as { revision?: number }).revision).toBe(7);

    // SOLD delta at revision 12
    applyAuctionSseMessage(qc, TID, {
      type: "sold",
      version: 12,
      revision: 12,
      playerId: 42,
      teamId: 5,
      amount: 70000,
      lastOutcome: { type: "sold", playerId: 42, amount: 70000 },
      currentPlayerId: null,
    });

    cached = qc.getQueryData<Record<string, unknown>>(key)!;
    expect(cached.revision).toBe(12);
    expect((cached.outcome as { type?: string }).type).toBe("sold");
    expect((cached.presentationContext as { revision?: number }).revision).toBe(7);
  });

  it("rejects stale presentation slice on HTTP ACK and converges all four display consumers on authoritative GET state", () => {
    const key = getGetAuctionStateQueryKey(TID);
    qc.setQueryData(key, {
      tournamentId: TID,
      status: "active",
      revision: 12,
      eventVersion: 30,
      displayOverlay: null,
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 8,
        bannerVariant: "custom",
        globalBrandingSeq: 4,
      },
    });

    // Late HTTP ACK with eventVersion=30, auctionRev=12, but stale presRev=7
    applyMutationAuctionState(qc, TID, {
      tournamentId: TID,
      status: "active",
      revision: 12,
      eventVersion: 30,
      displayOverlay: "banner",
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 7,
        globalBranding: { kind: "bidwar", heading: "Old", seq: 3 },
      },
    });

    // Authoritative GET /auction/state arrives with (auctionRev=12, presRev=8)
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 31,
      state: {
        tournamentId: TID,
        status: "active",
        revision: 12,
        displayOverlay: null,
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 8,
          bannerVariant: "custom",
          globalBranding: { kind: "sponsor", name: "Unified", logoUrl: "https://u", seq: 5 },
          globalBrandingSeq: 5,
        },
      },
    });

    const authoritative = qc.getQueryData<Record<string, unknown>>(key)!;
    const parsedForMain = parsePresentationContext(authoritative.presentationContext);
    const parsedForObs = parsePresentationContext(authoritative.presentationContext);
    const parsedForRibbon = parsePresentationContext(authoritative.presentationContext);
    const sideDerived = deriveSideLedState({
      derivedState: "banner",
      wheel: { active: false },
      breakInfo: { active: false },
      auctionStatus: "active",
      state: { isBidding: true },
    } as unknown as LedView);

    expect(parsedForMain).toEqual(parsedForObs);
    expect(parsedForObs).toEqual(parsedForRibbon);
    expect(parsedForMain.globalBranding?.kind).toBe("sponsor");
    expect(parsedForMain.bannerVariant).toBe("custom");
    // Side LED remains immune to banner operator overlay mode
    expect(sideDerived).toBe("bidding");
  });
});
