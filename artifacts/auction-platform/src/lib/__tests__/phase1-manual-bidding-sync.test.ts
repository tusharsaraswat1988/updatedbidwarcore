import { describe, it, expect, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  getGetAuctionStateQueryKey,
  getGetManualBidHistoryQueryKey,
} from "@workspace/api-client-react";
import {
  applyAuctionSseMessage,
  applyMutationAuctionState,
  resetCachedVersionsForTests,
} from "../sync-auction-sse";
import {
  extractStepBackTarget,
  isNetworkFailureError,
} from "../manual-bidding-helpers";

const TID = 707;

describe("Phase 1 — Manual Bid SSE, HTTP ACK & Step Back Sync", () => {
  let qc: QueryClient;

  beforeEach(() => {
    resetCachedVersionsForTests();
    qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    qc.setQueryData(getGetAuctionStateQueryKey(TID), {
      tournamentId: TID,
      status: "active",
      revision: 10,
      eventVersion: 10,
      currentBid: 90_000,
      currentBidTeamId: null,
      manualBiddingStage: "bidding",
      effectiveBasePrice: 50_000,
      currentPlayer: { id: 42, name: "Test Player", basePrice: 75_000 },
    });
    qc.setQueryData(getGetManualBidHistoryQueryKey(TID), {
      manualBiddingStage: "bidding",
      roundId: "round-1",
      playerId: 42,
      currentBid: 90_000,
      hasRecordedBid: true,
      entries: [
        {
          id: 1,
          sequenceNo: 1,
          action: "start",
          amount: 50_000,
          previousAmount: null,
          reason: null,
          operatorActorId: "op-1",
          operatorActorLabel: "Operator",
          resultingRevision: 8,
          createdAt: "2026-12-20T10:00:00.000Z",
        },
        {
          id: 2,
          sequenceNo: 2,
          action: "bid",
          amount: 70_000,
          previousAmount: 50_000,
          reason: null,
          operatorActorId: "op-1",
          operatorActorLabel: "Operator",
          resultingRevision: 9,
          createdAt: "2026-12-20T10:00:01.000Z",
        },
        {
          id: 3,
          sequenceNo: 3,
          action: "bid",
          amount: 90_000,
          previousAmount: 70_000,
          reason: null,
          operatorActorId: "op-1",
          operatorActorLabel: "Operator",
          resultingRevision: 10,
          createdAt: "2026-12-20T10:00:02.000Z",
        },
      ],
    });
  });

  it("accepts downward manual_bid correction (90k -> 70k) via SSE and upserts history without invalidating", () => {
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 10,
      state: qc.getQueryData(getGetAuctionStateQueryKey(TID)),
    });

    const corrEntry = {
      id: 4,
      sequenceNo: 4,
      action: "correction" as const,
      amount: 70_000,
      previousAmount: 90_000,
      reason: "Operator step back to previous bid",
      operatorActorId: "op-1",
      operatorActorLabel: "Operator",
      resultingRevision: 11,
      createdAt: "2026-12-20T10:00:03.000Z",
    };

    applyAuctionSseMessage(qc, TID, {
      type: "manual_bid",
      version: 11,
      playerId: 42,
      roundId: "round-1",
      currentBid: 70_000,
      currentBidTeamId: undefined,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "correction",
      lastAction: "Floor bid corrected to ₹70,000",
      committedEntry: corrEntry,
    });

    const state = qc.getQueryData<any>(getGetAuctionStateQueryKey(TID));
    expect(state.currentBid).toBe(70_000);
    expect(state.revision).toBe(11);

    const history = qc.getQueryData<any>(getGetManualBidHistoryQueryKey(TID));
    expect(history.entries).toHaveLength(4);
    expect(history.entries[3].action).toBe("correction");
    expect(history.entries[3].amount).toBe(70_000);
    expect(history.currentBid).toBe(70_000);
  });

  it("accepts downward manual_bid correction via HTTP ACK and rejects stale HTTP ACK after newer SSE", () => {
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 10,
      state: qc.getQueryData(getGetAuctionStateQueryKey(TID)),
    });

    applyMutationAuctionState(qc, TID, {
      bidAck: true,
      manualBidAck: true,
      eventVersion: 11,
      playerId: 42,
      roundId: "round-1",
      currentBid: 70_000,
      currentBidTeamId: null,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "correction",
      committedEntry: {
        id: 4,
        sequenceNo: 4,
        action: "correction",
        amount: 70_000,
        previousAmount: 90_000,
        reason: "Step back",
        operatorActorId: "op-1",
        operatorActorLabel: "Operator",
        resultingRevision: 11,
        createdAt: "2026-12-20T10:00:03.000Z",
      },
    });

    expect((qc.getQueryData<any>(getGetAuctionStateQueryKey(TID))).currentBid).toBe(70_000);

    // Newer SSE arrives (version 12 -> 80,000)
    applyAuctionSseMessage(qc, TID, {
      type: "manual_bid",
      version: 12,
      playerId: 42,
      roundId: "round-1",
      currentBid: 80_000,
      manualBiddingStage: "bidding",
      revision: 12,
      action: "bid",
      committedEntry: {
        id: 5,
        sequenceNo: 5,
        action: "bid",
        amount: 80_000,
        previousAmount: 70_000,
        reason: null,
        operatorActorId: "op-1",
        operatorActorLabel: "Operator",
        resultingRevision: 12,
        createdAt: "2026-12-20T10:00:04.000Z",
      },
    });

    // Late HTTP ACK with older eventVersion 11 must be rejected
    applyMutationAuctionState(qc, TID, {
      bidAck: true,
      manualBidAck: true,
      eventVersion: 11,
      playerId: 42,
      roundId: "round-1",
      currentBid: 70_000,
      currentBidTeamId: null,
      manualBiddingStage: "bidding",
      revision: 11,
    });

    expect((qc.getQueryData<any>(getGetAuctionStateQueryKey(TID))).currentBid).toBe(80_000);

    // Stale-round idempotent replay must not clobber current player state
    applyMutationAuctionState(qc, TID, {
      idempotentReplay: true,
      staleRoundAlreadyCommitted: true,
      eventVersion: 13,
      currentBid: 10_000,
    });
    expect((qc.getQueryData<any>(getGetAuctionStateQueryKey(TID))).currentBid).toBe(80_000);
  });

  it("extractStepBackTarget & isNetworkFailureError enforce effective floor and transport classification", () => {
    const entries = [
      { sequenceNo: 1, action: "start", amount: 10_000, previousAmount: null },
      { sequenceNo: 2, action: "bid", amount: 70_000, previousAmount: 10_000 },
      { sequenceNo: 3, action: "bid", amount: 90_000, previousAmount: 70_000 },
    ];
    expect(extractStepBackTarget(entries, 10_000, 90_000)).toBe(70_000);
    expect(extractStepBackTarget(entries, 75_000, 90_000)).toBeNull();
    expect(extractStepBackTarget(entries, 10_000, 70_000)).toBeNull();

    expect(isNetworkFailureError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkFailureError({ status: 409, message: "stale_revision" })).toBe(false);
  });

  it("ignores mismatched playerId manual_bid SSE and handles same-version SSE before HTTP ACK idempotently", () => {
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 10,
      state: qc.getQueryData(getGetAuctionStateQueryKey(TID)),
    });

    // SSE arrives BEFORE HTTP ACK for version 11 (amount 100k)
    const entry11 = {
      id: 4,
      sequenceNo: 4,
      action: "bid" as const,
      amount: 100_000,
      previousAmount: 90_000,
      reason: null,
      operatorActorId: "op-1",
      operatorActorLabel: "Operator",
      resultingRevision: 11,
      createdAt: "2026-12-20T10:00:05.000Z",
    };
    applyAuctionSseMessage(qc, TID, {
      type: "manual_bid",
      version: 11,
      playerId: 42,
      roundId: "round-1",
      currentBid: 100_000,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "bid",
      committedEntry: entry11,
    });

    // HTTP ACK arrives after SSE with same version 11 -> idempotent upsert (no duplicate)
    applyMutationAuctionState(qc, TID, {
      bidAck: true,
      manualBidAck: true,
      eventVersion: 11,
      playerId: 42,
      roundId: "round-1",
      currentBid: 100_000,
      currentBidTeamId: null,
      manualBiddingStage: "bidding",
      revision: 11,
      action: "bid",
      committedEntry: entry11,
    });

    const hist = qc.getQueryData<any>(getGetManualBidHistoryQueryKey(TID));
    expect(hist.entries.filter((e: any) => e.sequenceNo === 4)).toHaveLength(1);
    expect((qc.getQueryData<any>(getGetAuctionStateQueryKey(TID))).currentBid).toBe(100_000);

    // Mismatched playerId SSE (player 999 while stage is player 42) must NOT overwrite player 42's currentBid
    applyAuctionSseMessage(qc, TID, {
      type: "manual_bid",
      version: 12,
      playerId: 999,
      roundId: "round-other",
      currentBid: 15_000,
      manualBiddingStage: "bidding",
      revision: 12,
      action: "bid",
    });
    expect((qc.getQueryData<any>(getGetAuctionStateQueryKey(TID))).currentBid).toBe(100_000);
  });
});
