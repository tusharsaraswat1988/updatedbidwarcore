/**
 * Shared auction bid math — used by API validation and all bidding UIs.
 *
 * Before any team has bid (currentBidTeamId is null), currentBid holds the
 * base/reserve price and the opening bid must match it exactly.
 * After a bidder exists, each raise must be exactly currentBid + bidIncrement.
 */

export type BidAmountInput = {
  currentBid: number | null | undefined;
  bidIncrement: number;
  currentBidTeamId: number | null | undefined;
};

export function computeNextBidAmount(input: BidAmountInput): number {
  const currentBid = input.currentBid ?? 0;
  if (input.currentBidTeamId == null) {
    return currentBid;
  }
  return currentBid + input.bidIncrement;
}

export function validateBidAmount(
  amount: number,
  input: BidAmountInput,
): { ok: true } | { ok: false; error: string } {
  const expected = computeNextBidAmount(input);
  if (amount === expected) {
    return { ok: true };
  }

  const formatted = expected.toLocaleString("en-IN");
  if (input.currentBidTeamId == null) {
    return {
      ok: false,
      error: `Opening bid must be exactly ₹${formatted}`,
    };
  }
  return {
    ok: false,
    error: `Bid must be exactly ₹${formatted} (current bid + increment)`,
  };
}

export type BidTierRule = { upTo?: number; increment: number };

export type ResolveActiveBidTiersInput = {
  tournament?: {
    bidTiers?: string | null;
    bidIncrement?: number | null;
    bidTier1UpTo?: number | null;
    bidTier1Increment?: number | null;
    bidTier2UpTo?: number | null;
    bidTier2Increment?: number | null;
    bidTier3Increment?: number | null;
  } | null;
  category?: {
    bidTiers?: string | null;
    bidIncrement?: number | null;
  } | null;
  fallbackIncrement?: number | null;
};

function parsePositiveBidTiersJson(raw: string | null | undefined): BidTierRule[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const valid = parsed
      .map((row) => ({
        upTo: typeof row?.upTo === "number" ? row.upTo : undefined,
        increment: Number(row?.increment) || 0,
      }))
      .filter((row) => row.increment > 0);
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the effective bid increment tier rules for a player on the block,
 * matching server-side category -> tournament tier precedence.
 */
export function resolveActiveBidTiers(input: ResolveActiveBidTiersInput): BidTierRule[] {
  const fallback =
    input.fallbackIncrement && input.fallbackIncrement > 0 ? input.fallbackIncrement : 50_000;

  const catTiers = parsePositiveBidTiersJson(input.category?.bidTiers);
  if (catTiers) return catTiers;
  if (input.category?.bidIncrement && input.category.bidIncrement > 0) {
    return [{ increment: input.category.bidIncrement }];
  }

  const t = input.tournament;
  const tournamentTiers = parsePositiveBidTiersJson(t?.bidTiers);
  if (tournamentTiers) return tournamentTiers;

  if (
    t &&
    ((t.bidTier1Increment ?? 0) > 0 ||
      (t.bidTier2Increment ?? 0) > 0 ||
      (t.bidTier3Increment ?? 0) > 0)
  ) {
    const legacy = [
      { upTo: t.bidTier1UpTo ?? 100_000, increment: t.bidTier1Increment ?? 0 },
      { upTo: t.bidTier2UpTo ?? 200_000, increment: t.bidTier2Increment ?? 0 },
      { increment: t.bidTier3Increment ?? 0 },
    ].filter((tier) => tier.increment > 0);
    if (legacy.length > 0) return legacy;
  }

  if (t?.bidIncrement && t.bidIncrement > 0) {
    return [{ increment: t.bidIncrement }];
  }

  return [{ increment: fallback }];
}

/**
 * Returns the bid increment step applicable at `currentAmount` under `tiers`.
 */
export function computeTieredBidIncrement(
  currentAmount: number,
  tiers: BidTierRule[],
  fallbackIncrement = 50_000,
): number {
  const validTiers = tiers.filter((t) => t.increment > 0);
  for (const tier of validTiers) {
    if (tier.upTo === undefined || currentAmount < tier.upTo) {
      return tier.increment;
    }
  }
  return (
    validTiers[validTiers.length - 1]?.increment ??
    (fallbackIncrement > 0 ? fallbackIncrement : 50_000)
  );
}

export type ManualSellSuggestionsInput = {
  basePrice?: number | null;
  currentBid?: number | null;
  activeTiers: BidTierRule[];
  fallbackIncrement?: number | null;
  maxAllowedBid?: number | null;
  anchorAmounts?: number[];
  limit?: number;
};

/**
 * Checks whether `amount` lies on the valid auction bid progression starting from
 * `currentBid` (when > 0) or `basePrice` under `activeTiers`.
 */
export function isValidAuctionBidStep(
  amount: number,
  input: Pick<
    ManualSellSuggestionsInput,
    "basePrice" | "currentBid" | "activeTiers" | "fallbackIncrement"
  >,
): boolean {
  if (!Number.isFinite(amount) || amount <= 0) return false;

  const basePrice = Math.max(0, input.basePrice ?? 0);
  const currentBid = Math.max(0, input.currentBid ?? 0);
  const fallback =
    input.fallbackIncrement && input.fallbackIncrement > 0 ? input.fallbackIncrement : 50_000;
  const startingPoint = currentBid > 0 ? currentBid : basePrice;

  if (startingPoint > 0 && amount === startingPoint) return true;
  if (amount < startingPoint) return false;

  const validTiers = input.activeTiers.filter((t) => t.increment > 0);
  const effectiveTiers = validTiers.length > 0 ? validTiers : [{ increment: fallback }];

  let cursor = startingPoint;
  let iter = 0;
  while (cursor < amount && iter < 500) {
    let matchedIndex = -1;
    for (let i = 0; i < effectiveTiers.length; i++) {
      const tier = effectiveTiers[i];
      if (tier.upTo === undefined || cursor < tier.upTo) {
        matchedIndex = i;
        break;
      }
    }
    if (matchedIndex === -1) matchedIndex = effectiveTiers.length - 1;
    const matchedTier = effectiveTiers[matchedIndex];

    // Once in an open-ended or final tier, the step is constant forever above cursor.
    if (matchedTier.upTo === undefined || matchedIndex === effectiveTiers.length - 1) {
      return (amount - cursor) % matchedTier.increment === 0;
    }

    cursor += matchedTier.increment;
    iter++;
  }

  return cursor === amount;
}

/**
 * Generates sequential valid bid suggestions following the tournament/category
 * bid increment settings (including tiered increments), optionally expanding from
 * valid `anchorAmounts` while keeping all earlier chips intact, and capped by
 * `maxAllowedBid` without injecting off-step amounts.
 */
export function computeManualSellSuggestions(input: ManualSellSuggestionsInput): number[] {
  const limit = input.limit ?? 8;
  if (limit <= 0) return [];

  const basePrice = Math.max(0, input.basePrice ?? 0);
  const currentBid = Math.max(0, input.currentBid ?? 0);
  const fallback =
    input.fallbackIncrement && input.fallbackIncrement > 0 ? input.fallbackIncrement : 50_000;

  let cursor = currentBid > 0 ? currentBid : basePrice;
  const suggestionsSet = new Set<number>();

  if (cursor > 0) {
    suggestionsSet.add(cursor);
  }

  while (suggestionsSet.size < limit) {
    const step = computeTieredBidIncrement(cursor, input.activeTiers, fallback);
    if (step <= 0) break;
    cursor += step;
    suggestionsSet.add(cursor);
  }

  const validAnchors = (input.anchorAmounts ?? [])
    .filter((amt) => isValidAuctionBidStep(amt, input))
    .sort((a, b) => a - b);

  for (const anchor of validAnchors) {
    let currentMax = 0;
    for (const val of suggestionsSet) {
      if (val > currentMax) currentMax = val;
    }

    // If anchor is close to the current tail (<= limit steps away), bridge smoothly without gaps.
    let bridgeCursor = currentMax;
    let bridgeCount = 0;
    const bridgeValues: number[] = [];
    let bridged = bridgeCursor >= anchor;

    while (!bridged && bridgeCount < limit) {
      const step = computeTieredBidIncrement(bridgeCursor, input.activeTiers, fallback);
      if (step <= 0) break;
      bridgeCursor += step;
      bridgeValues.push(bridgeCursor);
      bridgeCount++;
      if (bridgeCursor >= anchor) {
        bridged = bridgeCursor === anchor;
        break;
      }
    }

    if (bridged && bridgeCursor === anchor) {
      for (const v of bridgeValues) suggestionsSet.add(v);
    }

    // Add `anchor` plus `limit - 1` sequential steps beyond it.
    let anchorCursor = anchor;
    suggestionsSet.add(anchorCursor);
    for (let i = 1; i < limit; i++) {
      const step = computeTieredBidIncrement(anchorCursor, input.activeTiers, fallback);
      if (step <= 0) break;
      anchorCursor += step;
      suggestionsSet.add(anchorCursor);
    }
  }

  const sorted = Array.from(suggestionsSet).sort((a, b) => a - b);
  if (input.maxAllowedBid != null) {
    return sorted.filter((amt) => amt <= input.maxAllowedBid!);
  }
  return sorted;
}

export type ManualBiddingStage = "bidding" | "closed";

export type LiveManualBidLadderInput = {
  basePrice?: number | null;
  currentBid?: number | null;
  hasRecordedBid?: boolean;
  activeTiers: BidTierRule[];
  fallbackIncrement?: number | null;
  stepCount?: number;
  quickRaiseMultipliers?: number[];
  maxAllowedBid?: number | null;
};

export type ManualBidIncrementChoice = {
  multiplier: number;
  delta: number;
  targetAmount: number;
};

export type LiveManualBidLadderResult = {
  openingBid: number;
  currentAmount: number;
  currentIncrement: number;
  nextSuggestedBid: number;
  ladderAmounts: number[];
  incrementChoices: ManualBidIncrementChoice[];
};

/**
 * Computes the dynamic live manual bidding ladder for Stage 1 floor bidding.
 * - Before any bid is recorded, suggests opening at `basePrice` (or first tier step if base is 0)
 *   plus ascending tiered amounts.
 * - After any bid (including non-linear/custom jumps), anchors on `currentBid`, evaluates the
 *   active tier bracket at `currentBid`, and generates the next suggested bid + dynamic chips.
 */
export function computeLiveManualBidLadder(
  input: LiveManualBidLadderInput,
): LiveManualBidLadderResult {
  const stepCount = input.stepCount ?? 8;
  const openingBid = Math.max(0, Math.trunc(input.basePrice ?? 0));
  const currentAmount = Math.max(0, Math.trunc(input.currentBid ?? 0));
  const hasRecordedBid = Boolean(input.hasRecordedBid);
  const fallback =
    input.fallbackIncrement && input.fallbackIncrement > 0
      ? Math.trunc(input.fallbackIncrement)
      : 50_000;
  const multipliers = input.quickRaiseMultipliers ?? [1, 2, 5];

  if (!hasRecordedBid) {
    const firstBid =
      openingBid > 0
        ? openingBid
        : computeTieredBidIncrement(0, input.activeTiers, fallback);
    const currentIncrement = computeTieredBidIncrement(
      firstBid,
      input.activeTiers,
      fallback,
    );

    const ladderAmounts: number[] = [];
    if (stepCount > 0) {
      let cursor = firstBid;
      ladderAmounts.push(cursor);
      while (ladderAmounts.length < stepCount) {
        const step = computeTieredBidIncrement(cursor, input.activeTiers, fallback);
        if (step <= 0) break;
        cursor += step;
        ladderAmounts.push(cursor);
      }
    }

    const filteredLadder =
      input.maxAllowedBid != null
        ? ladderAmounts.filter((amt) => amt <= input.maxAllowedBid!)
        : ladderAmounts;

    return {
      openingBid,
      currentAmount,
      currentIncrement,
      nextSuggestedBid: firstBid,
      ladderAmounts: filteredLadder,
      incrementChoices: [],
    };
  }

  const anchor = currentAmount > 0 ? currentAmount : openingBid;
  const currentIncrement = computeTieredBidIncrement(
    anchor,
    input.activeTiers,
    fallback,
  );
  const nextSuggestedBid = anchor + currentIncrement;

  const ladderAmounts: number[] = [];
  if (stepCount > 0) {
    let cursor = anchor;
    while (ladderAmounts.length < stepCount) {
      const step = computeTieredBidIncrement(cursor, input.activeTiers, fallback);
      if (step <= 0) break;
      cursor += step;
      ladderAmounts.push(cursor);
    }
  }

  const incrementChoices: ManualBidIncrementChoice[] = [];
  const seenTargets = new Set<number>();
  for (const rawMult of multipliers) {
    const multiplier = Math.trunc(rawMult);
    if (multiplier <= 0) continue;
    const delta = multiplier * currentIncrement;
    const targetAmount = anchor + delta;
    if (seenTargets.has(targetAmount)) continue;
    if (input.maxAllowedBid != null && targetAmount > input.maxAllowedBid) continue;
    seenTargets.add(targetAmount);
    incrementChoices.push({ multiplier, delta, targetAmount });
  }

  const filteredLadder =
    input.maxAllowedBid != null
      ? ladderAmounts.filter((amt) => amt <= input.maxAllowedBid!)
      : ladderAmounts;

  return {
    openingBid,
    currentAmount: anchor,
    currentIncrement,
    nextSuggestedBid,
    ladderAmounts: filteredLadder,
    incrementChoices,
  };
}

export type ValidateManualFloorBidInput = {
  amount: number;
  action: "bid" | "correction";
  basePrice?: number | null;
  currentBid?: number | null;
  hasRecordedBid?: boolean;
};

/**
 * Validates Stage 1 live manual bids and audited bid corrections.
 * - First bid must meet/exceed `basePrice` (or > 0 when basePrice is 0).
 * - Subsequent normal bids must strictly increase `currentBid` (non-linear jumps allowed).
 * - Downward adjustments or exact overrides require explicit `action: "correction"`.
 */
export function validateManualFloorBid(
  input: ValidateManualFloorBidInput,
): { ok: true } | { ok: false; error: string } {
  if (!Number.isInteger(input.amount) || input.amount < 0) {
    return { ok: false, error: "Bid amount must be a valid non-negative integer" };
  }

  const basePrice = Math.max(0, Math.trunc(input.basePrice ?? 0));
  const currentBid = Math.max(0, Math.trunc(input.currentBid ?? 0));
  const hasRecordedBid = Boolean(input.hasRecordedBid);

  if (input.action === "bid") {
    if (!hasRecordedBid) {
      if (basePrice > 0 && input.amount < basePrice) {
        return {
          ok: false,
          error: `First bid must be at least the player's base price (₹${basePrice.toLocaleString("en-IN")})`,
        };
      }
      if (basePrice === 0 && input.amount <= 0) {
        return { ok: false, error: "First bid must be greater than ₹0" };
      }
      return { ok: true };
    }

    if (input.amount <= currentBid) {
      return {
        ok: false,
        error: `Bid amount must be greater than current bid (₹${currentBid.toLocaleString("en-IN")}). Use bid correction to adjust downward.`,
      };
    }
    return { ok: true };
  }

  if (!hasRecordedBid) {
    return { ok: false, error: "No recorded bid yet to correct" };
  }
  if (input.amount === currentBid) {
    return {
      ok: false,
      error: `Corrected amount must differ from current bid (₹${currentBid.toLocaleString("en-IN")})`,
    };
  }
  if (basePrice > 0 && input.amount < basePrice) {
    return {
      ok: false,
      error: `Corrected amount cannot be lower than base price (₹${basePrice.toLocaleString("en-IN")})`,
    };
  }
  if (basePrice === 0 && input.amount <= 0) {
    return { ok: false, error: "Corrected amount must be greater than ₹0" };
  }
  return { ok: true };
}
