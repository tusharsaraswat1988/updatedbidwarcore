import { isTeamEligibleForTrialAuction } from "@workspace/api-base";
import type {
  AuctionState,
  ManualBidHistoryResponse,
  Team,
  TeamPurse,
} from "@workspace/api-client-react";

export type ManualTeamEligibilityReasonCode =
  | "ok"
  | "trial_locked"
  | "bidding_disabled"
  | "squad_full"
  | "category_limit"
  | "insufficient_purse";

export interface ManualTeamEligibility {
  eligible: boolean;
  reasonCode: ManualTeamEligibilityReasonCode;
  badgeLabel: string;
  reasonText: string | null;
  remainingPurse: number;
  maxAllowedBid: number;
  reservePurse: number;
  slotsRequired: number;
  playersBought: number;
  maximumSquadSize: number;
  categoryCount: number | null;
  categoryMaxPlayers: number | null;
}

export function evaluateManualSellTeamEligibility(params: {
  team: Team;
  purseData?: TeamPurse | null;
  lockedAmount: number;
  licenseStatus: string;
  trialTeamIds?: number[] | null;
  currentCategoryMaxPlayers?: number | null;
  currentCategoryName?: string | null;
  teamCategoryPlayerCounts?: Record<string, number> | null;
  formatAmount: (n: number) => string;
}): ManualTeamEligibility {
  const {
    team,
    purseData,
    lockedAmount,
    licenseStatus,
    trialTeamIds,
    currentCategoryMaxPlayers,
    currentCategoryName,
    teamCategoryPlayerCounts,
    formatAmount,
  } = params;

  const capacity = purseData?.effectiveCapacity ?? team.purse ?? 0;
  const purseUsed = purseData?.purseUsed ?? team.purseUsed ?? 0;
  const remainingPurse =
    purseData?.purseRemaining ?? Math.max(0, capacity - purseUsed);
  const maxAllowedBid = purseData?.maxAllowedBid ?? remainingPurse;
  const reservePurse =
    purseData?.futureReservePurse ?? purseData?.reservePurse ?? 0;
  const slotsRequired =
    purseData?.futureSlotsRequired ?? purseData?.slotsRequired ?? 0;
  const playersBought = purseData?.playersBought ?? 0;
  const maximumSquadSize = purseData?.maximumSquadSize ?? 0;

  const categoryMax =
    currentCategoryMaxPlayers != null && currentCategoryMaxPlayers > 0
      ? currentCategoryMaxPlayers
      : null;
  const categoryCount =
    categoryMax != null
      ? (teamCategoryPlayerCounts?.[String(team.id)] ?? 0)
      : null;

  const trialLocked = !isTeamEligibleForTrialAuction(team.id, {
    licenseStatus,
    trialTeamIds,
  });
  const biddingDisabled = team.isBiddingEnabled === false;
  const squadFull = maximumSquadSize > 0 && playersBought >= maximumSquadSize;
  const categoryLimitReached =
    categoryMax != null &&
    categoryCount != null &&
    categoryCount >= categoryMax;
  const insufficientPurse =
    lockedAmount > 0 ? maxAllowedBid < lockedAmount : maxAllowedBid <= 0;

  let reasonCode: ManualTeamEligibilityReasonCode = "ok";
  let badgeLabel = "ELIGIBLE";
  let reasonText: string | null = null;

  if (trialLocked) {
    reasonCode = "trial_locked";
    badgeLabel = "TRIAL LOCKED";
    reasonText = "Only the first 2 teams can acquire players in trial mode.";
  } else if (biddingDisabled) {
    reasonCode = "bidding_disabled";
    badgeLabel = "BIDDING OFF";
    reasonText = "Team bidding is disabled by the organizer.";
  } else if (squadFull) {
    reasonCode = "squad_full";
    badgeLabel = "SQUAD FULL";
    reasonText = `Squad full (${playersBought}/${maximumSquadSize} players).`;
  } else if (categoryLimitReached) {
    reasonCode = "category_limit";
    badgeLabel = "CATEGORY LIMIT";
    reasonText = currentCategoryName
      ? `Category limit reached (${categoryCount}/${categoryMax} in ${currentCategoryName}).`
      : `Category limit reached (${categoryCount}/${categoryMax}).`;
  } else if (insufficientPurse) {
    reasonCode = "insufficient_purse";
    badgeLabel = "NO PURSE";
    reasonText =
      remainingPurse >= lockedAmount && reservePurse > 0
        ? `Max allowed bid is ${formatAmount(maxAllowedBid)} (${formatAmount(reservePurse)} reserved for ${slotsRequired} remaining slot${slotsRequired === 1 ? "" : "s"}).`
        : `Max allowed bid is ${formatAmount(maxAllowedBid)}, below locked amount ${formatAmount(lockedAmount)}.`;
  }

  return {
    eligible: reasonCode === "ok",
    reasonCode,
    badgeLabel,
    reasonText,
    remainingPurse,
    maxAllowedBid,
    reservePurse,
    slotsRequired,
    playersBought,
    maximumSquadSize,
    categoryCount,
    categoryMaxPlayers: categoryMax,
  };
}

export function createClientRequestId(): string {
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface PendingRequestRecord {
  signature: string;
  clientRequestId: string;
}

/**
 * Reuses the same clientRequestId if the user retries the exact same operation
 * signature (action + roundId + expectedRevision + amount/stage) before state
 * advances, and mints a fresh clientRequestId when the signature changes.
 */
export function resolveStableClientRequestId(
  current: PendingRequestRecord | null,
  signature: string,
  generateId: () => string = createClientRequestId,
): PendingRequestRecord {
  if (current && current.signature === signature) {
    return current;
  }
  return {
    signature,
    clientRequestId: generateId(),
  };
}

export interface QueuedManualBidIntent {
  id: string;
  amount: number;
  source: "chip" | "step" | "custom";
  clientRequestId: string;
}

/**
 * Resolve the last valid committed previous amount for one-click Step Back.
 * Never steps back below effectiveBasePrice or to the same current bid.
 */
export function extractStepBackTarget(
  entries: Array<{
    action: string;
    sequenceNo: number;
    amount: number;
    previousAmount?: number | null;
  }>,
  effectiveBasePrice: number,
  currentBid: number,
): number | null {
  if (!entries.length) return null;
  const sortedDesc = [...entries].sort((a, b) => b.sequenceNo - a.sequenceNo);
  const latestBid = sortedDesc.find(
    (e) => e.action === "bid" || e.action === "correction",
  );
  if (!latestBid || latestBid.previousAmount == null) return null;
  const prev = Math.trunc(latestBid.previousAmount);
  const floor = Math.max(0, Math.trunc(effectiveBasePrice));
  if (floor > 0 && prev < floor) return null;
  if (floor === 0 && prev <= 0) return null;
  if (prev === Math.trunc(currentBid)) return null;
  return prev;
}

/** True when a mutation error represents a transport/network drop rather than an HTTP status response. */
export function isNetworkFailureError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: unknown }).status;
  if (typeof status === "number" && status > 0) return false;
  if (err instanceof TypeError) return true;
  const msg = String((err as { message?: unknown }).message ?? "").toLowerCase();
  return (
    msg.includes("network") ||
    msg.includes("failed to fetch") ||
    msg.includes("fetch") ||
    msg.includes("timeout") ||
    msg.includes("abort")
  );
}

export function getManualRoundIdentityKey(state?: AuctionState | null): string | null {
  if (!state?.currentPlayer?.id || !state.manualBiddingStage) return null;
  return `${state.currentPlayer.id}:${state.manualBiddingStage}`;
}

export function getManualRoundRestoreDismissKey(
  state?: AuctionState | null,
  history?: ManualBidHistoryResponse | null,
): string | null {
  if (!state?.currentPlayer?.id || !state.manualBiddingStage) return null;
  const roundPart =
    history?.playerId === state.currentPlayer.id && history.roundId
      ? history.roundId
      : `player-${state.currentPlayer.id}`;
  return `${state.currentPlayer.id}:${roundPart}`;
}

export function shouldAutoOpenManualBiddingDialog(params: {
  state?: AuctionState | null;
  history?: ManualBidHistoryResponse | null;
  dismissedRoundKey: string | null;
}): boolean {
  const { state, history, dismissedRoundKey } = params;
  if (!state?.currentPlayer?.id) return false;
  if (
    state.manualBiddingStage !== "bidding" &&
    state.manualBiddingStage !== "closed"
  ) {
    return false;
  }
  const restoreKey = getManualRoundRestoreDismissKey(state, history);
  if (dismissedRoundKey && restoreKey === dismissedRoundKey) {
    return false;
  }
  return true;
}

export function extractManualBiddingError(
  err: unknown,
  fallback: string,
): { message: string; hint: string | null; errorCode: string | null; status: number | null } {
  const anyErr = err as {
    status?: number;
    data?: { error?: string; hint?: string; message?: string };
    message?: string;
  } | null;
  const hint = typeof anyErr?.data?.hint === "string" ? anyErr.data.hint : null;
  const errorCode =
    typeof anyErr?.data?.error === "string" ? anyErr.data.error : null;
  const message =
    (typeof anyErr?.data?.message === "string" && anyErr.data.message.trim()) ||
    (typeof anyErr?.data?.error === "string" &&
      anyErr.data.error !== "CONFLICT_OF_INTEREST_CONFIRMATION_REQUIRED" &&
      anyErr.data.error.trim()) ||
    (err instanceof Error && err.message.trim()) ||
    fallback;
  return {
    message,
    hint,
    errorCode,
    status: typeof anyErr?.status === "number" ? anyErr.status : null,
  };
}
