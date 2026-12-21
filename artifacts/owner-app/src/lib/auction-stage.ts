/**
 * True when an active online owner-eligible lot is on the auction stage.
 * Unlocks navigation during manual floor bidding or when owner bidding is disabled.
 */
export function isPlayerOnAuctionStage(
  state: {
    status?: string;
    currentPlayer?: unknown;
    manualBiddingStage?: string | null;
    ownerBiddingEnabled?: boolean;
  } | null | undefined,
): boolean {
  return (
    state?.status === "active" &&
    !!state?.currentPlayer &&
    !state?.manualBiddingStage &&
    state?.ownerBiddingEnabled !== false
  );
}

export const AUCTION_STAGE_NAV_MESSAGE =
  "Player is currently on the auction stage. Please wait until bidding for this player is completed.";
