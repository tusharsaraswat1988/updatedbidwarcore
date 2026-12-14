import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { AuctionState, ManualBidHistoryResponse, Team, TeamPurse } from "@workspace/api-client-react";
import {
  evaluateManualSellTeamEligibility,
  extractManualBiddingError,
  getManualRoundRestoreDismissKey,
  resolveStableClientRequestId,
  shouldAutoOpenManualBiddingDialog,
} from "../manual-bidding-helpers";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const formatAmount = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function makeTeam(overrides: Partial<Team> = {}): Team {
  return {
    id: 4,
    tournamentId: 5,
    name: "Royal Strikers",
    shortCode: "RST",
    color: "#3b82f6",
    purse: 500_000,
    purseUsed: 100_000,
    isBiddingEnabled: true,
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makePurse(overrides: Partial<TeamPurse> = {}): TeamPurse {
  return {
    teamId: 4,
    teamName: "Royal Strikers",
    teamColor: "#3b82f6",
    initialPurse: 500_000,
    purseUsed: 100_000,
    purseRemaining: 400_000,
    playersBought: 3,
    minimumSquadSize: 8,
    maximumSquadSize: 12,
    slotsRequired: 5,
    reservePurse: 50_000,
    maxAllowedBid: 350_000,
    ...overrides,
  };
}

describe("manual-bidding-helpers", () => {
  it("evaluates purse, reserve slots, squad limit, category limit, and trial restrictions accurately", () => {
    const team = makeTeam();
    const purse = makePurse({ maxAllowedBid: 350_000, purseRemaining: 400_000, futureReservePurse: 50_000, futureSlotsRequired: 5 });

    const ok = evaluateManualSellTeamEligibility({
      team,
      purseData: purse,
      lockedAmount: 300_000,
      licenseStatus: "active",
      formatAmount,
    });
    expect(ok.eligible).toBe(true);
    expect(ok.reasonCode).toBe("ok");

    const overMax = evaluateManualSellTeamEligibility({
      team,
      purseData: purse,
      lockedAmount: 375_000,
      licenseStatus: "active",
      formatAmount,
    });
    expect(overMax.eligible).toBe(false);
    expect(overMax.reasonCode).toBe("insufficient_purse");
    expect(overMax.reasonText).toContain("reserved for 5 remaining slots");

    const squadFull = evaluateManualSellTeamEligibility({
      team,
      purseData: makePurse({ playersBought: 12, maximumSquadSize: 12 }),
      lockedAmount: 50_000,
      licenseStatus: "active",
      formatAmount,
    });
    expect(squadFull.eligible).toBe(false);
    expect(squadFull.reasonCode).toBe("squad_full");

    const categoryFull = evaluateManualSellTeamEligibility({
      team,
      purseData: purse,
      lockedAmount: 50_000,
      licenseStatus: "active",
      currentCategoryMaxPlayers: 2,
      currentCategoryName: "Marquee",
      teamCategoryPlayerCounts: { "4": 2 },
      formatAmount,
    });
    expect(categoryFull.eligible).toBe(false);
    expect(categoryFull.reasonCode).toBe("category_limit");
    expect(categoryFull.reasonText).toContain("2/2 in Marquee");

    const trialLocked = evaluateManualSellTeamEligibility({
      team: makeTeam({ id: 9 }),
      purseData: purse,
      lockedAmount: 50_000,
      licenseStatus: "trial",
      trialTeamIds: [4, 5],
      formatAmount,
    });
    expect(trialLocked.eligible).toBe(false);
    expect(trialLocked.reasonCode).toBe("trial_locked");
  });

  it("preserves clientRequestId across same-signature retries and mints new IDs on state change", () => {
    let counter = 0;
    const gen = () => `req-${++counter}`;

    const first = resolveStableClientRequestId(null, "bid:r1:5:30000", gen);
    expect(first.clientRequestId).toBe("req-1");

    const retrySame = resolveStableClientRequestId(first, "bid:r1:5:30000", gen);
    expect(retrySame.clientRequestId).toBe("req-1");

    const nextBid = resolveStableClientRequestId(retrySame, "bid:r1:6:40000", gen);
    expect(nextBid.clientRequestId).toBe("req-2");
  });

  it("supports Stage 1 and Stage 2 refresh recovery without reopening dismissed rounds prematurely", () => {
    const baseState: AuctionState = {
      tournamentId: 5,
      status: "active",
      manualBiddingStage: "bidding",
      currentBid: 30_000,
      currentPlayer: {
        id: 116,
        tournamentId: 5,
        name: "Animesh Thakur",
        basePrice: 10_000,
        status: "available",
        createdAt: "2026-01-01T00:00:00Z",
      },
    };
    const history: ManualBidHistoryResponse = {
      manualBiddingStage: "bidding",
      roundId: "round-abc",
      playerId: 116,
      currentBid: 30_000,
      hasRecordedBid: true,
      entries: [],
    };

    // On page refresh (dismissedRoundKey = null), auto-opens Stage 1 or Stage 2
    expect(
      shouldAutoOpenManualBiddingDialog({
        state: baseState,
        history,
        dismissedRoundKey: null,
      }),
    ).toBe(true);

    expect(
      shouldAutoOpenManualBiddingDialog({
        state: { ...baseState, manualBiddingStage: "closed" },
        history: { ...history, manualBiddingStage: "closed" },
        dismissedRoundKey: null,
      }),
    ).toBe(true);

    // After explicit minimize, does not immediately pop back open for the same round
    const dismissKey = getManualRoundRestoreDismissKey(baseState, history);
    expect(dismissKey).toBe("116:round-abc");
    expect(
      shouldAutoOpenManualBiddingDialog({
        state: baseState,
        history,
        dismissedRoundKey: dismissKey,
      }),
    ).toBe(false);

    // When round resets to null, stays closed
    expect(
      shouldAutoOpenManualBiddingDialog({
        state: { ...baseState, manualBiddingStage: null },
        history: null,
        dismissedRoundKey: null,
      }),
    ).toBe(false);
  });

  it("extracts API hint, status, and error message cleanly", () => {
    const parsed = extractManualBiddingError(
      {
        status: 409,
        data: {
          error: "Selling amount is locked to the closed floor bid.",
          hint: "locked_amount_mismatch",
        },
      },
      "Fallback",
    );
    expect(parsed.status).toBe(409);
    expect(parsed.hint).toBe("locked_amount_mismatch");
    expect(parsed.message).toContain("locked");
  });
});

describe("Operator V1 & V2 ManualBiddingDialog integration", () => {
  const dialogSrc = readFileSync(
    path.resolve(__dirname, "../../components/auction/manual-bidding-dialog.tsx"),
    "utf8",
  );
  const v1Src = readFileSync(
    path.resolve(__dirname, "../../pages/auction-operator.tsx"),
    "utf8",
  );
  const v2Src = readFileSync(
    path.resolve(__dirname, "../../pages/auction-operator-v2.tsx"),
    "utf8",
  );

  it("mounts the shared ManualBiddingDialog in both Operator V1 and V2", () => {
    expect(v1Src).toContain("<ManualBiddingDialog");
    expect(v2Src).toContain("<ManualBiddingDialog");
    expect(v1Src).not.toContain("Manual Sell Player");
    expect(v2Src).not.toContain("Manual Sell Player");
  });

  it("preserves automatic auction flows while guarding against active manual bidding", () => {
    for (const src of [v1Src, v2Src]) {
      expect(src).toContain("handleStartBiddingClick");
      expect(src).toContain("handleBid");
      expect(src).toContain("handleSell");
      expect(src).toContain("manualBiddingActive");
      expect(src).toContain("dismissedManualRoundKey");
    }
  });

  it("implements simplified 3-zone manual bidding with dynamic ladder, custom amount, instant adjust, direct SOLD/DEFER/UNSOLD, and safety guards", () => {
    expect(dialogSrc).toContain("computeLiveManualBidLadder");
    expect(dialogSrc).toContain("validateManualFloorBid");
    expect(dialogSrc).toContain("useStartManualBidding");
    expect(dialogSrc).toContain("usePlaceManualBid");
    expect(dialogSrc).toContain("useGetManualBidHistory");
    expect(dialogSrc).toContain("useManualSell");
    expect(dialogSrc).toContain("useDeferPlayer");
    expect(dialogSrc).toContain("useMarkUnsold");
    expect(dialogSrc).toContain("Highest bid recorded");
    expect(dialogSrc).toContain("inFlightRef");
    expect(dialogSrc).toContain("onInteractOutside");
    expect(dialogSrc).toContain("CONFLICT_OF_INTEREST_CONFIRMATION_REQUIRED");
  });
});
