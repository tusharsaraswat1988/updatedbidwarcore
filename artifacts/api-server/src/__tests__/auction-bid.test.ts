import { describe, expect, it } from "vitest";
import {
  computeLiveManualBidLadder,
  computeManualSellSuggestions,
  computeNextBidAmount,
  computeTieredBidIncrement,
  isValidAuctionBidStep,
  resolveActiveBidTiers,
  validateBidAmount,
  validateManualFloorBid,
} from "@workspace/api-base/auction-bid";

const BASE = 10_000;
const INCREMENT = 25_000;

describe("computeNextBidAmount", () => {
  it("returns base price when no team has bid yet", () => {
    expect(
      computeNextBidAmount({
        currentBid: BASE,
        bidIncrement: INCREMENT,
        currentBidTeamId: null,
      }),
    ).toBe(BASE);
  });

  it("returns current bid + increment after Team A opens at base", () => {
    expect(
      computeNextBidAmount({
        currentBid: BASE,
        bidIncrement: INCREMENT,
        currentBidTeamId: 1,
      }),
    ).toBe(BASE + INCREMENT);
  });

  it("returns current bid + increment after Team B raises to 35000", () => {
    expect(
      computeNextBidAmount({
        currentBid: BASE + INCREMENT,
        bidIncrement: INCREMENT,
        currentBidTeamId: 2,
      }),
    ).toBe(BASE + INCREMENT * 2);
  });
});

describe("validateBidAmount", () => {
  const noBidder = {
    currentBid: BASE,
    bidIncrement: INCREMENT,
    currentBidTeamId: null as number | null,
  };

  it("accepts opening bid exactly equal to base price", () => {
    expect(validateBidAmount(BASE, noBidder)).toEqual({ ok: true });
  });

  it("rejects sub-increment amounts on opening bid (11000, 12000, 15000)", () => {
    for (const amount of [11_000, 12_000, 15_000]) {
      expect(validateBidAmount(amount, noBidder).ok).toBe(false);
    }
  });

  it("rejects opening bid above base price without a prior bidder", () => {
    expect(validateBidAmount(BASE + INCREMENT, noBidder).ok).toBe(false);
  });

  it("accepts exactly currentBid + increment after first bid", () => {
    expect(
      validateBidAmount(BASE + INCREMENT, {
        currentBid: BASE,
        bidIncrement: INCREMENT,
        currentBidTeamId: 1,
      }),
    ).toEqual({ ok: true });
  });

  it("rejects invalid raises after first bid", () => {
    const afterTeamA = {
      currentBid: BASE,
      bidIncrement: INCREMENT,
      currentBidTeamId: 1,
    };
    expect(validateBidAmount(BASE + 1, afterTeamA).ok).toBe(false);
    expect(validateBidAmount(BASE + 5_000, afterTeamA).ok).toBe(false);
    expect(validateBidAmount(BASE + INCREMENT + 5_000, afterTeamA).ok).toBe(false);
  });

  it("accepts third bid at 60000 after current bid is 35000", () => {
    expect(
      validateBidAmount(BASE + INCREMENT * 2, {
        currentBid: BASE + INCREMENT,
        bidIncrement: INCREMENT,
        currentBidTeamId: 2,
      }),
    ).toEqual({ ok: true });
  });
});

describe("expected bid sequence (base 10000, increment 25000)", () => {
  it("follows 10000 → 35000 → 60000 → 85000", () => {
    let currentBid = BASE;
    let currentBidTeamId: number | null = null;

    const step = () =>
      computeNextBidAmount({
        currentBid,
        bidIncrement: INCREMENT,
        currentBidTeamId,
      });

    expect(step()).toBe(10_000);
    expect(validateBidAmount(10_000, { currentBid, bidIncrement: INCREMENT, currentBidTeamId }).ok).toBe(true);
    currentBid = 10_000;
    currentBidTeamId = 1;

    expect(step()).toBe(35_000);
    expect(
      validateBidAmount(35_000, { currentBid, bidIncrement: INCREMENT, currentBidTeamId }).ok,
    ).toBe(true);
    currentBid = 35_000;
    currentBidTeamId = 2;

    expect(step()).toBe(60_000);
    expect(
      validateBidAmount(60_000, { currentBid, bidIncrement: INCREMENT, currentBidTeamId }).ok,
    ).toBe(true);
    currentBid = 60_000;
    currentBidTeamId = 1;

    expect(step()).toBe(85_000);
    expect(
      validateBidAmount(85_000, { currentBid, bidIncrement: INCREMENT, currentBidTeamId }).ok,
    ).toBe(true);
  });
});

describe("resolveActiveBidTiers & computeManualSellSuggestions", () => {
  it("generates exact sequential multiples for a flat single-tier increment", () => {
    const activeTiers = resolveActiveBidTiers({
      tournament: { bidTiers: JSON.stringify([{ increment: 10_000 }]) },
    });
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers,
      }),
    ).toEqual([100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 160_000, 170_000]);
  });

  it("respects tiered bid increment thresholds across brackets", () => {
    const activeTiers = resolveActiveBidTiers({
      tournament: {
        bidTiers: JSON.stringify([
          { upTo: 150_000, increment: 10_000 },
          { increment: 25_000 },
        ]),
      },
    });
    expect(computeTieredBidIncrement(140_000, activeTiers)).toBe(10_000);
    expect(computeTieredBidIncrement(150_000, activeTiers)).toBe(25_000);
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers,
      }),
    ).toEqual([100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 175_000, 200_000]);
  });

  it("prefers category bidTiers / bidIncrement over tournament tiers", () => {
    const catTierOverride = resolveActiveBidTiers({
      tournament: { bidTiers: JSON.stringify([{ increment: 10_000 }]) },
      category: { bidTiers: JSON.stringify([{ upTo: 200_000, increment: 25_000 }, { increment: 50_000 }]) },
    });
    expect(
      computeManualSellSuggestions({
        basePrice: 150_000,
        currentBid: 150_000,
        activeTiers: catTierOverride,
        limit: 5,
      }),
    ).toEqual([150_000, 175_000, 200_000, 250_000, 300_000]);

    const catFlatOverride = resolveActiveBidTiers({
      tournament: { bidTiers: JSON.stringify([{ increment: 10_000 }]) },
      category: { bidTiers: null, bidIncrement: 20_000 },
    });
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 0,
        activeTiers: catFlatOverride,
        limit: 4,
      }),
    ).toEqual([100_000, 120_000, 140_000, 160_000]);
  });

  it("caps suggestions by maxAllowedBid without injecting off-step odd amounts", () => {
    const activeTiers = resolveActiveBidTiers({
      tournament: { bidTiers: JSON.stringify([{ increment: 10_000 }]) },
    });
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers,
        maxAllowedBid: 145_000,
      }),
    ).toEqual([100_000, 110_000, 120_000, 130_000, 140_000]);
  });

  it("starts from currentBid when bidding has already progressed beyond basePrice", () => {
    const activeTiers = resolveActiveBidTiers({
      tournament: { bidTiers: JSON.stringify([{ increment: 10_000 }]) },
    });
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 140_000,
        activeTiers,
        limit: 4,
      }),
    ).toEqual([140_000, 150_000, 160_000, 170_000]);
  });

  it("omits zero and starts at first positive increment when basePrice and currentBid are 0", () => {
    const activeTiers = resolveActiveBidTiers({
      tournament: null,
      fallbackIncrement: 25_000,
    });
    expect(
      computeManualSellSuggestions({
        basePrice: 0,
        currentBid: 0,
        activeTiers,
        fallbackIncrement: 25_000,
        limit: 4,
      }),
    ).toEqual([25_000, 50_000, 75_000, 100_000]);
  });

  it("expands forward from valid anchorAmounts without removing earlier chips", () => {
    const activeTiers = resolveActiveBidTiers({
      tournament: { bidTiers: JSON.stringify([{ increment: 10_000 }]) },
    });

    // Clicking last initial chip (1,70,000) keeps 1,00,000..1,70,000 and adds 1,80,000..2,40,000
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers,
        anchorAmounts: [170_000],
      }),
    ).toEqual([
      100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 160_000, 170_000,
      180_000, 190_000, 200_000, 210_000, 220_000, 230_000, 240_000,
    ]);

    // Typing a nearby valid multiple (2,10,000) bridges intermediate steps while keeping earlier chips
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers,
        anchorAmounts: [210_000],
      }),
    ).toEqual([
      100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 160_000, 170_000,
      180_000, 190_000, 200_000, 210_000, 220_000, 230_000, 240_000, 250_000,
      260_000, 270_000, 280_000,
    ]);

    // Typing a far valid multiple (5,00,000) preserves 1,00,000..1,70,000 and appends 5,00,000..5,70,000
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers,
        anchorAmounts: [500_000],
      }),
    ).toEqual([
      100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 160_000, 170_000,
      500_000, 510_000, 520_000, 530_000, 540_000, 550_000, 560_000, 570_000,
    ]);
  });

  it("ignores off-step anchorAmounts and validates tiered steps accurately", () => {
    const tiered = resolveActiveBidTiers({
      tournament: {
        bidTiers: JSON.stringify([
          { upTo: 150_000, increment: 10_000 },
          { increment: 25_000 },
        ]),
      },
    });

    expect(
      isValidAuctionBidStep(250_000, { basePrice: 100_000, currentBid: 100_000, activeTiers: tiered }),
    ).toBe(true);
    expect(
      isValidAuctionBidStep(180_000, { basePrice: 100_000, currentBid: 100_000, activeTiers: tiered }),
    ).toBe(false);

    // Invalid anchor 1,80,000 must not pollute suggestions
    expect(
      computeManualSellSuggestions({
        basePrice: 100_000,
        currentBid: 100_000,
        activeTiers: tiered,
        anchorAmounts: [180_000],
      }),
    ).toEqual([100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 175_000, 200_000]);
  });
});

describe("computeLiveManualBidLadder", () => {
  const multiTier = resolveActiveBidTiers({
    tournament: {
      bidTiers: JSON.stringify([
        { upTo: 50_000, increment: 10_000 },
        { upTo: 150_000, increment: 25_000 },
        { increment: 50_000 },
      ]),
    },
  });

  it("opens at player basePrice before any manual bid is recorded", () => {
    const ladder = computeLiveManualBidLadder({
      basePrice: 20_000,
      currentBid: 20_000,
      hasRecordedBid: false,
      activeTiers: multiTier,
      stepCount: 6,
    });

    expect(ladder.openingBid).toBe(20_000);
    expect(ladder.nextSuggestedBid).toBe(20_000);
    expect(ladder.currentIncrement).toBe(10_000);
    // Crosses bracket at 50,000 (+25k) and 150,000 (+50k)
    expect(ladder.ladderAmounts).toEqual([
      20_000, 30_000, 40_000, 50_000, 75_000, 100_000,
    ]);
    expect(ladder.incrementChoices).toEqual([]);
  });

  it("starts at first tier increment when basePrice is 0 and no bid is recorded", () => {
    const ladder = computeLiveManualBidLadder({
      basePrice: 0,
      currentBid: 0,
      hasRecordedBid: false,
      activeTiers: multiTier,
      stepCount: 4,
    });

    expect(ladder.openingBid).toBe(0);
    expect(ladder.nextSuggestedBid).toBe(10_000);
    expect(ladder.ladderAmounts).toEqual([10_000, 20_000, 30_000, 40_000]);
  });

  it("recalculates nextSuggestedBid, tiered ladder, and quick-raise choices after a recorded bid", () => {
    const ladder = computeLiveManualBidLadder({
      basePrice: 20_000,
      currentBid: 40_000,
      hasRecordedBid: true,
      activeTiers: multiTier,
      stepCount: 6,
    });

    expect(ladder.currentAmount).toBe(40_000);
    expect(ladder.currentIncrement).toBe(10_000);
    expect(ladder.nextSuggestedBid).toBe(50_000);
    expect(ladder.ladderAmounts).toEqual([
      50_000, 75_000, 100_000, 125_000, 150_000, 200_000,
    ]);
    expect(ladder.incrementChoices).toEqual([
      { multiplier: 1, delta: 10_000, targetAmount: 50_000 },
      { multiplier: 2, delta: 20_000, targetAmount: 60_000 },
      { multiplier: 5, delta: 50_000, targetAmount: 90_000 },
    ]);
  });

  it("adapts seamlessly after non-linear custom jumps across tier boundaries", () => {
    // Auctioneer jumped directly from 20,000 to custom 135,000
    const ladder = computeLiveManualBidLadder({
      basePrice: 20_000,
      currentBid: 135_000,
      hasRecordedBid: true,
      activeTiers: multiTier,
      stepCount: 4,
    });

    // At 135,000 (< 150,000), increment is 25,000 -> nextSuggestedBid = 160,000;
    // at 160,000 (>= 150,000), increment switches to 50,000 -> 210,000, 260,000, 310,000
    expect(ladder.currentIncrement).toBe(25_000);
    expect(ladder.nextSuggestedBid).toBe(160_000);
    expect(ladder.ladderAmounts).toEqual([160_000, 210_000, 260_000, 310_000]);
  });

  it("respects optional maxAllowedBid cap on ladderAmounts and incrementChoices", () => {
    const ladder = computeLiveManualBidLadder({
      basePrice: 20_000,
      currentBid: 40_000,
      hasRecordedBid: true,
      activeTiers: multiTier,
      stepCount: 6,
      maxAllowedBid: 80_000,
    });

    expect(ladder.ladderAmounts).toEqual([50_000, 75_000]);
    expect(ladder.incrementChoices).toEqual([
      { multiplier: 1, delta: 10_000, targetAmount: 50_000 },
      { multiplier: 2, delta: 20_000, targetAmount: 60_000 },
    ]);
  });
});

describe("validateManualFloorBid", () => {
  it("enforces base price on the first bid while allowing higher opening calls", () => {
    expect(
      validateManualFloorBid({
        amount: 5_000,
        action: "bid",
        basePrice: 10_000,
        currentBid: 10_000,
        hasRecordedBid: false,
      }).ok,
    ).toBe(false);

    expect(
      validateManualFloorBid({
        amount: 10_000,
        action: "bid",
        basePrice: 10_000,
        currentBid: 10_000,
        hasRecordedBid: false,
      }),
    ).toEqual({ ok: true });

    expect(
      validateManualFloorBid({
        amount: 25_000,
        action: "bid",
        basePrice: 10_000,
        currentBid: 10_000,
        hasRecordedBid: false,
      }),
    ).toEqual({ ok: true });
  });

  it("requires > 0 on first bid when basePrice is 0", () => {
    expect(
      validateManualFloorBid({
        amount: 0,
        action: "bid",
        basePrice: 0,
        currentBid: 0,
        hasRecordedBid: false,
      }).ok,
    ).toBe(false);

    expect(
      validateManualFloorBid({
        amount: 5_000,
        action: "bid",
        basePrice: 0,
        currentBid: 0,
        hasRecordedBid: false,
      }),
    ).toEqual({ ok: true });
  });

  it("rejects equal or lower amounts on normal subsequent bids and permits non-linear raises", () => {
    expect(
      validateManualFloorBid({
        amount: 50_000,
        action: "bid",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }).ok,
    ).toBe(false);

    expect(
      validateManualFloorBid({
        amount: 40_000,
        action: "bid",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }).ok,
    ).toBe(false);

    expect(
      validateManualFloorBid({
        amount: 73_500,
        action: "bid",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }),
    ).toEqual({ ok: true });
  });

  it("permits downward/upward adjustments via explicit correction action while respecting basePrice and differing amount", () => {
    // Cannot correct before any bid is recorded
    expect(
      validateManualFloorBid({
        amount: 10_000,
        action: "correction",
        basePrice: 10_000,
        currentBid: 10_000,
        hasRecordedBid: false,
      }).ok,
    ).toBe(false);

    // Cannot correct below base price
    expect(
      validateManualFloorBid({
        amount: 5_000,
        action: "correction",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }).ok,
    ).toBe(false);

    // Must differ from currentBid
    expect(
      validateManualFloorBid({
        amount: 50_000,
        action: "correction",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }).ok,
    ).toBe(false);

    // Valid downward correction
    expect(
      validateManualFloorBid({
        amount: 35_000,
        action: "correction",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }),
    ).toEqual({ ok: true });

    // Valid correction back down to base price
    expect(
      validateManualFloorBid({
        amount: 10_000,
        action: "correction",
        basePrice: 10_000,
        currentBid: 50_000,
        hasRecordedBid: true,
      }),
    ).toEqual({ ok: true });
  });

  it("rejects negative or non-integer amounts", () => {
    expect(
      validateManualFloorBid({
        amount: -100,
        action: "bid",
        basePrice: 10_000,
        currentBid: 10_000,
        hasRecordedBid: false,
      }).ok,
    ).toBe(false);
    expect(
      validateManualFloorBid({
        amount: 10_000.5,
        action: "bid",
        basePrice: 10_000,
        currentBid: 10_000,
        hasRecordedBid: false,
      }).ok,
    ).toBe(false);
  });
});
