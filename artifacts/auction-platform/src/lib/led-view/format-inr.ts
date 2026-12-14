import type { AuctionUnit } from "@workspace/api-base/auction-unit";
import {
  formatLedAuctionAmount,
  formatLedAuctionAmountFull,
} from "@workspace/api-base/auction-unit";

export function formatINR(n: number, unit: AuctionUnit = "points"): string {
  return formatLedAuctionAmount(n, unit);
}

export function formatINRFull(n: number, unit: AuctionUnit = "points"): string {
  return formatLedAuctionAmountFull(n, unit);
}

export function nextIncrement(
  currentBid: number,
  tiers: { upTo: number; step: number }[],
  baseStep = 0,
  authoritativeStep = 0,
): number {
  if (authoritativeStep > 0) return authoritativeStep;
  const activeTiers = tiers.filter((t) => t.step > 0);
  if (activeTiers.length > 0) {
    const tierStep =
      activeTiers.find((t) => currentBid < t.upTo)?.step ??
      activeTiers[activeTiers.length - 1]?.step ??
      0;
    if (tierStep > 0) return tierStep;
  }
  if (baseStep > 0) return baseStep;
  return 10_000;
}
