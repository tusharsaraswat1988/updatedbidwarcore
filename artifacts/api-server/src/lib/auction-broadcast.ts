import type { BuiltAuctionState } from "./auction-sse-payload";
import { compactAuctionStateForSse } from "./auction-sse-payload";
import { publishAuctionEvent, publishAuctionEventGuarded } from "./auction-events";

export type BidDeltaFields = {
  playerId: number;
  currentBid: number;
  currentBidTeamId: number;
  currentBidTeamName: string | null;
  currentBidTeamColor: string | null;
  currentBidTeamLogoUrl: string | null;
  timerEndsAt: string;
  timerType: "bid";
  lastAction: string;
  bidIncrement: number;
};

export type ManualBidCommittedEntry = {
  id: number;
  sequenceNo: number;
  action: "start" | "bid" | "correction" | "close" | "reopen";
  amount: number;
  previousAmount: number | null;
  reason: string | null;
  operatorActorId: string | null;
  operatorActorLabel: string | null;
  resultingRevision: number;
  createdAt: string;
};

export type ManualBidDeltaFields = {
  playerId: number;
  roundId: string;
  currentBid: number;
  currentBidTeamId: null;
  manualBiddingStage: "bidding";
  revision: number;
  action: "bid" | "correction";
  lastAction: string;
  committedEntry: ManualBidCommittedEntry;
};

export type SoldDeltaFields = {
  revision?: number;
  playerId: number;
  teamId: number;
  amount: number;
  lastOutcome: unknown;
  lastAction: string;
  teamPurses: BuiltAuctionState["teamPurses"];
  soldPlayersCount: number;
  unsoldPlayersCount: number;
  remainingPlayersCount: number;
  currentPlayerId: number | null;
  currentBid: number | null;
  currentBidTeamId: number | null;
  timerEndsAt: string | null;
  timerType: string | null;
  lastSoldPlayer: BuiltAuctionState["lastSoldPlayer"];
};

function extractStateRevisions(state: BuiltAuctionState): {
  auctionRev: number;
  presRev: number;
} {
  const auctionRev = typeof state.revision === "number" ? state.revision : -1;
  const pc = state.presentationContext as { revision?: unknown } | null | undefined;
  const presRev = pc && typeof pc.revision === "number" ? pc.revision : -1;
  return { auctionRev, presRev };
}

export type GuardedEmitResult<T> =
  | { emitted: true; state: T }
  | { emitted: false; reason: "auction_rev" | "pres_rev" };

export async function emitAuctionStateEventGuarded<T extends BuiltAuctionState = BuiltAuctionState>(
  tournamentId: number,
  state: BuiltAuctionState,
  invalidate: string[] = [],
  options?: { publicVisible?: boolean },
): Promise<GuardedEmitResult<T>> {
  const sseInvalidate = state.teamPurses?.length
    ? invalidate.filter((key) => key !== "purses")
    : invalidate;

  const { auctionRev, presRev } = extractStateRevisions(state);
  const serverTimeMs = Date.now();
  const res = await publishAuctionEventGuarded(
    tournamentId,
    {
      type: "auction_state",
      state: { ...compactAuctionStateForSse(state), serverTimeMs },
      serverTimeMs,
      invalidate: sseInvalidate,
    },
    {
      publicVisible: options?.publicVisible,
      publicationKind: "snapshot",
      incomingAuctionRev: auctionRev,
      incomingPresRev: presRev,
      knownRevision: auctionRev >= 0 ? auctionRev : undefined,
    },
  );

  if (!res.published) {
    return { emitted: false, reason: res.reason };
  }

  return {
    emitted: true,
    state: { ...state, serverTimeMs, eventVersion: res.envelope.version } as unknown as T,
  };
}

export async function emitAuctionStateEvent<T extends BuiltAuctionState = BuiltAuctionState>(
  tournamentId: number,
  state: BuiltAuctionState,
  invalidate: string[] = [],
  options?: { publicVisible?: boolean },
): Promise<T> {
  const sseInvalidate = state.teamPurses?.length
    ? invalidate.filter((key) => key !== "purses")
    : invalidate;

  const { auctionRev, presRev } = extractStateRevisions(state);
  const serverTimeMs = Date.now();
  const envelope = await publishAuctionEvent(
    tournamentId,
    {
      type: "auction_state",
      state: { ...compactAuctionStateForSse(state), serverTimeMs },
      serverTimeMs,
      invalidate: sseInvalidate,
    },
    {
      publicVisible: options?.publicVisible,
      publicationKind: "snapshot",
      incomingAuctionRev: auctionRev,
      incomingPresRev: presRev,
      knownRevision: auctionRev >= 0 ? auctionRev : undefined,
    },
  );

  return { ...state, serverTimeMs, eventVersion: envelope.version } as unknown as T;
}

export async function emitBidEvent(
  tournamentId: number,
  delta: BidDeltaFields,
  options?: { publicVisible?: boolean },
): Promise<number> {
  const envelope = await publishAuctionEvent(
    tournamentId,
    {
      type: "bid",
      ...delta,
      serverTimeMs: Date.now(),
      invalidate: [],
    },
    {
      publicVisible: options?.publicVisible,
      publicationKind: "delta",
    },
  );
  return envelope.version;
}

export async function emitManualBidEvent(
  tournamentId: number,
  delta: ManualBidDeltaFields,
  options?: { publicVisible?: boolean; knownRevision?: number },
): Promise<number> {
  const knownRev = options?.knownRevision ?? delta.revision;
  const envelope = await publishAuctionEvent(
    tournamentId,
    {
      type: "manual_bid",
      ...delta,
      serverTimeMs: Date.now(),
      invalidate: [],
    },
    {
      publicVisible: options?.publicVisible,
      publicationKind: "delta",
      incomingAuctionRev: knownRev,
      knownRevision: knownRev,
    },
  );
  return envelope.version;
}

export async function emitSoldEvent(
  tournamentId: number,
  delta: SoldDeltaFields,
  invalidate: string[] = ["bids", "players"],
  options?: { publicVisible?: boolean },
): Promise<void> {
  const sseInvalidate = delta.teamPurses?.length
    ? invalidate.filter((key) => key !== "purses")
    : invalidate;

  await publishAuctionEvent(
    tournamentId,
    {
      type: "sold",
      ...delta,
      serverTimeMs: Date.now(),
      invalidate: sseInvalidate,
    },
    {
      publicVisible: options?.publicVisible,
      publicationKind: "delta",
      incomingAuctionRev: typeof delta.revision === "number" ? delta.revision : -1,
      knownRevision: typeof delta.revision === "number" ? delta.revision : undefined,
    },
  );
}

export async function emitUnsoldEvent(
  tournamentId: number,
  delta: Omit<SoldDeltaFields, "teamId" | "amount"> & { playerId: number },
  invalidate: string[] = ["players"],
  options?: { publicVisible?: boolean },
): Promise<void> {
  await publishAuctionEvent(
    tournamentId,
    {
      type: "unsold",
      ...delta,
      serverTimeMs: Date.now(),
      invalidate,
    },
    {
      publicVisible: options?.publicVisible,
      publicationKind: "delta",
      incomingAuctionRev: typeof delta.revision === "number" ? delta.revision : -1,
      knownRevision: typeof delta.revision === "number" ? delta.revision : undefined,
    },
  );
}
