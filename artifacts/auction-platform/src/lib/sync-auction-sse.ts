import type { QueryClient } from "@tanstack/react-query";
import {
  isAuctionActivityEventType,
  parseActivityTimestamp,
  recordAuctionActivity,
} from "@workspace/api-base/auction-connection-state";
import {
  decideBidMutationApply,
  logBidLifecycle,
  mergeBidFields,
  nextMonotonicVersion,
  shouldApplyBidDelta as shouldApplyBidDeltaShared,
} from "@workspace/api-base/auction-bid-sync";
import {
  getGetAuctionStateQueryKey,
  getGetManualBidHistoryQueryKey,
  getGetTeamPursesQueryKey,
  getGetTournamentInsightsQueryKey,
  getGetTournamentSummaryQueryKey,
  getListBidsQueryKey,
  getListPlayersQueryKey,
  getListTeamsQueryKey,
  type Bid,
  type ManualBidEntry,
  type ManualBidHistoryResponse,
  type TeamPurse,
} from "@workspace/api-client-react";
import { syncServerClock } from "@/lib/server-clock";

type AuctionStateCache = Record<string, unknown> & {
  teamPurses?: TeamPurse[];
  eventVersion?: number;
  lastAuctionActivityAt?: string | null;
};

export type SseAuctionMessage = {
  type?: string;
  version?: number;
  lastAuctionActivityAt?: string | null;
  state?: AuctionStateCache;
  invalidate?: string[];
  // bid delta
  currentBid?: number;
  currentBidTeamId?: number;
  currentBidTeamName?: string | null;
  currentBidTeamColor?: string | null;
  currentBidTeamLogoUrl?: string | null;
  timerEndsAt?: string | null;
  timerType?: string | null;
  lastAction?: string;
  bidIncrement?: number;
  // manual_bid delta
  roundId?: string;
  revision?: number;
  manualBiddingStage?: "bidding" | "closed" | null;
  action?: "bid" | "correction";
  committedEntry?: ManualBidEntry;
  // sold delta
  playerId?: number;
  teamId?: number;
  amount?: number;
  lastOutcome?: unknown;
  teamPurses?: TeamPurse[];
  soldPlayersCount?: number;
  unsoldPlayersCount?: number;
  remainingPlayersCount?: number;
  currentPlayerId?: number | null;
  /** Full-screen sponsor cue for auction OBS. */
  sponsorMedia?: unknown;
  sponsorDisplayTokens?: { obs?: string; led?: string };
  lastSoldPlayer?: unknown;
  // cheer / misc
  supporterLabel?: string;
  message?: string;
  teamColor?: string | null;
  timestamp?: number;
  heatLevel?: string;
  fanBattle?: Record<string, number>;
  [key: string]: unknown;
};

const versionByTournament = new Map<number, number>();
const latestSnapshotByTournament = new Map<number, AuctionStateCache>();

export function getCachedVersion(tournamentId: number): number {
  return versionByTournament.get(tournamentId) ?? 0;
}

export function resetCachedVersion(tournamentId: number, version: number): void {
  versionByTournament.set(tournamentId, version);
}

export function resetCachedVersionsForTests(): void {
  versionByTournament.clear();
  latestSnapshotByTournament.clear();
}

export function recordLatestAuctionSnapshot(
  tournamentId: number,
  snapshot: AuctionStateCache | undefined,
): void {
  if (!snapshot || typeof snapshot !== "object") return;
  const prev = latestSnapshotByTournament.get(tournamentId);
  if (!prev) {
    latestSnapshotByTournament.set(tournamentId, snapshot);
    return;
  }
  const { merged } = mergeDualRevisionSnapshot(prev, snapshot);
  latestSnapshotByTournament.set(tournamentId, merged);
}

/**
 * Prevents a stale in-flight HTTP GET /auction response from overwriting a
 * newer SSE auction or presentation revision already committed to the cache.
 */
export function guardHttpAuctionStateSnapshot(
  qc: QueryClient,
  tournamentId: number,
  incoming: AuctionStateCache | undefined,
): void {
  if (!incoming || typeof incoming !== "object") return;
  const prev = latestSnapshotByTournament.get(tournamentId);
  if (!prev) {
    latestSnapshotByTournament.set(tournamentId, incoming);
    return;
  }
  const { merged, hadStaleSlice } = mergeDualRevisionSnapshot(prev, incoming);
  latestSnapshotByTournament.set(tournamentId, merged);
  if (hadStaleSlice) {
    qc.setQueryData(getGetAuctionStateQueryKey(tournamentId), merged);
  }
}

function setCachedVersion(tournamentId: number, version: number): void {
  // Never regress the cursor — stale HTTP responses must not unlock older SSE events.
  const current = versionByTournament.get(tournamentId) ?? 0;
  if (version > current) versionByTournament.set(tournamentId, version);
}

function isStale(tournamentId: number, version: number | undefined): boolean {
  if (version == null || version <= 0) return false;
  return version <= getCachedVersion(tournamentId);
}

function stampVersion(state: AuctionStateCache, version: number | undefined): AuctionStateCache {
  if (version == null) return state;
  return { ...state, eventVersion: version };
}

function readRevisionNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function readPresentationRevision(pc: unknown): number | null {
  if (!pc || typeof pc !== "object") return null;
  return readRevisionNumber((pc as { revision?: unknown }).revision);
}

/**
 * Independently merge auction-state slice (`state.revision`) and presentation slice
 * (`presentationContext.revision`) so an older snapshot on either axis never
 * regresses newer committed state even if its SSE eventVersion is higher.
 */
function mergeDualRevisionSnapshot(
  prev: AuctionStateCache | undefined,
  incoming: AuctionStateCache,
  version?: number,
): { merged: AuctionStateCache; hadStaleSlice: boolean } {
  const prevAuctionRev = readRevisionNumber(prev?.revision);
  const incomingAuctionRev = readRevisionNumber(incoming.revision);
  const staleAuctionSlice =
    prevAuctionRev !== null &&
    incomingAuctionRev !== null &&
    incomingAuctionRev < prevAuctionRev;

  const prevPresRev = readPresentationRevision(prev?.presentationContext);
  const incomingPresRev = readPresentationRevision(incoming.presentationContext);
  const stalePresSlice =
    prevPresRev !== null &&
    ((incomingPresRev !== null && incomingPresRev < prevPresRev) ||
      (incomingPresRev === null && prevPresRev > 0));

  let base: AuctionStateCache;
  if (staleAuctionSlice && prev) {
    base = { ...prev };
    if (!stalePresSlice) {
      if (incoming.presentationContext !== undefined) {
        base.presentationContext = incoming.presentationContext;
      }
      if ("displayOverlay" in incoming) {
        base.displayOverlay = incoming.displayOverlay;
      }
      if ("teamPurseViewActive" in incoming) {
        base.teamPurseViewActive = incoming.teamPurseViewActive;
      }
    }
  } else {
    base = { ...incoming };
    if (stalePresSlice && prev) {
      base.presentationContext = prev.presentationContext;
      if ("displayOverlay" in prev) {
        base.displayOverlay = prev.displayOverlay;
      }
      if ("teamPurseViewActive" in prev) {
        base.teamPurseViewActive = prev.teamPurseViewActive;
      }
    }
  }

  const nextVersion = nextMonotonicVersion(
    readRevisionNumber(prev?.eventVersion) ?? 0,
    version,
  );
  const merged =
    nextVersion > 0
      ? stampVersion(base, nextVersion)
      : version != null
        ? stampVersion(base, version)
        : base;

  return { merged, hadStaleSlice: staleAuctionSlice || stalePresSlice };
}

function touchAuctionActivity(
  tournamentId: number,
  msg: SseAuctionMessage,
): string | undefined {
  if (!isAuctionActivityEventType(msg.type)) return undefined;
  const atMs = parseActivityTimestamp(msg.lastAuctionActivityAt) ?? Date.now();
  recordAuctionActivity(tournamentId, atMs);
  return typeof msg.lastAuctionActivityAt === "string"
    ? msg.lastAuctionActivityAt
    : new Date(atMs).toISOString();
}

function withActivityStamp(
  state: AuctionStateCache,
  activityIso: string | undefined,
): AuctionStateCache {
  if (!activityIso) return state;
  return { ...state, lastAuctionActivityAt: activityIso };
}

function applyInvalidations(
  qc: QueryClient,
  tournamentId: number,
  invalidate: string[],
  teamPurses?: TeamPurse[],
): void {
  if (invalidate.includes("bids")) {
    qc.invalidateQueries({ queryKey: getListBidsQueryKey(tournamentId) });
  }
  if (invalidate.includes("purses") && !teamPurses?.length) {
    qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
  }
  if (invalidate.includes("players")) {
    void qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
    void qc.refetchQueries({ queryKey: getListPlayersQueryKey(tournamentId), type: "active" });
  }
}

function bumpInsightsQueries(qc: QueryClient, tournamentId: number): void {
  qc.invalidateQueries({ queryKey: getGetTournamentInsightsQueryKey(tournamentId) });
  qc.invalidateQueries({ queryKey: getGetTournamentSummaryQueryKey(tournamentId) });
}

function syncTeamPurses(
  qc: QueryClient,
  tournamentId: number,
  teamPurses: TeamPurse[] | undefined,
): void {
  if (teamPurses?.length) {
    qc.setQueryData(getGetTeamPursesQueryKey(tournamentId), teamPurses);
  }
}

/** Reject out-of-order SSE bid deltas that would regress the live bid amount. */
function shouldApplyBidDelta(
  base: AuctionStateCache | undefined,
  msg: SseAuctionMessage,
): boolean {
  return shouldApplyBidDeltaShared(
    {
      currentBid: typeof base?.currentBid === "number" ? base.currentBid : null,
      timerEndsAt: typeof base?.timerEndsAt === "string" ? base.timerEndsAt : null,
    },
    {
      currentBid: msg.currentBid,
      timerEndsAt: msg.timerEndsAt,
    },
  );
}

function resolveBidPlayerId(
  msg: SseAuctionMessage,
  auctionState: AuctionStateCache | undefined,
): number | null {
  if (typeof msg.playerId === "number") return msg.playerId;
  const currentPlayer = auctionState?.currentPlayer as { id?: number } | null | undefined;
  if (typeof currentPlayer?.id === "number") return currentPlayer.id;
  const currentPlayerId = auctionState?.currentPlayerId;
  return typeof currentPlayerId === "number" ? currentPlayerId : null;
}

/** Append live bid to cache — bid-events DB write is async so refetch alone drops history. */
function appendBidToCache(
  qc: QueryClient,
  tournamentId: number,
  msg: SseAuctionMessage,
  auctionState: AuctionStateCache | undefined,
): void {
  const playerId = resolveBidPlayerId(msg, auctionState);
  const teamId = msg.currentBidTeamId;
  const amount = msg.currentBid;
  if (playerId == null || teamId == null || amount == null) return;

  const bidsKey = getListBidsQueryKey(tournamentId);
  const prev = qc.getQueryData<Bid[]>(bidsKey) ?? [];
  const nowMs = Date.now();
  const alreadyRecorded = prev.some(
    (b) =>
      b.playerId === playerId &&
      b.teamId === teamId &&
      b.amount === amount &&
      Math.abs(new Date(b.timestamp).getTime() - nowMs) < 10_000,
  );
  if (alreadyRecorded) return;

  const currentPlayer = auctionState?.currentPlayer as { name?: string } | null | undefined;
  const entry: Bid = {
    id: -nowMs,
    tournamentId,
    playerId,
    teamId,
    amount,
    timestamp: new Date(nowMs).toISOString(),
    playerName: currentPlayer?.name ?? null,
    teamName: msg.currentBidTeamName ?? null,
    teamColor: msg.currentBidTeamColor ?? null,
  };

  qc.setQueryData(bidsKey, [entry, ...prev]);
}

function upsertManualBidEntryInCache(
  qc: QueryClient,
  tournamentId: number,
  payload: {
    playerId?: number | null;
    roundId?: string | null;
    currentBid?: number | null;
    manualBiddingStage?: "bidding" | "closed" | null;
    committedEntry?: ManualBidEntry | null;
  },
): void {
  const entry = payload.committedEntry;
  if (!entry || payload.playerId == null || !payload.roundId) return;

  const historyKey = getGetManualBidHistoryQueryKey(tournamentId);
  qc.setQueryData<ManualBidHistoryResponse>(historyKey, (prev) => {
    if (!prev || prev.playerId !== payload.playerId || prev.roundId !== payload.roundId) {
      return prev;
    }
    const existingIdx = prev.entries.findIndex(
      (e) =>
        (entry.id > 0 && e.id === entry.id) ||
        e.sequenceNo === entry.sequenceNo,
    );
    const nextEntries =
      existingIdx >= 0
        ? prev.entries.map((e, i) => (i === existingIdx ? entry : e))
        : [...prev.entries, entry].sort((a, b) => a.sequenceNo - b.sequenceNo);

    return {
      ...prev,
      manualBiddingStage: payload.manualBiddingStage ?? prev.manualBiddingStage,
      currentBid: payload.currentBid ?? entry.amount,
      hasRecordedBid: true,
      entries: nextEntries,
    };
  });
}

function mergeBidDelta(
  prev: AuctionStateCache | undefined,
  msg: SseAuctionMessage,
): AuctionStateCache {
  return mergeBidFields(prev, msg, msg.version);
}

function mergeSoldDelta(
  prev: AuctionStateCache | undefined,
  msg: SseAuctionMessage,
): AuctionStateCache {
  const base = prev ?? {};
  const prevRev = readRevisionNumber(base.revision);
  const incomingRev = readRevisionNumber(msg.revision);
  if (prevRev !== null && incomingRev !== null && incomingRev < prevRev) {
    return base;
  }
  return stampVersion(
    {
      ...base,
      revision: incomingRev !== null ? incomingRev : base.revision,
      outcome: msg.lastOutcome ?? base.outcome,
      lastAction: msg.lastAction ?? base.lastAction,
      teamPurses: msg.teamPurses ?? base.teamPurses,
      soldPlayersCount: msg.soldPlayersCount ?? base.soldPlayersCount,
      unsoldPlayersCount: msg.unsoldPlayersCount ?? base.unsoldPlayersCount,
      remainingPlayersCount: msg.remainingPlayersCount ?? base.remainingPlayersCount,
      currentPlayer: msg.currentPlayerId == null ? null : base.currentPlayer,
      currentPlayerId: msg.currentPlayerId !== undefined ? msg.currentPlayerId : base.currentPlayerId,
      currentBid: msg.currentBid !== undefined ? msg.currentBid : base.currentBid,
      currentBidTeamId: msg.currentBidTeamId !== undefined ? msg.currentBidTeamId : base.currentBidTeamId,
      timerEndsAt: msg.timerEndsAt !== undefined ? msg.timerEndsAt : base.timerEndsAt,
      timerType: msg.timerType !== undefined ? msg.timerType : base.timerType,
      manualBiddingStage: msg.manualBiddingStage !== undefined ? msg.manualBiddingStage : null,
      lastSoldPlayer: msg.lastSoldPlayer ?? base.lastSoldPlayer,
    },
    msg.version,
  );
}

/** Apply any auction SSE envelope to React Query caches (full state, deltas, versioning). */
export function applyAuctionSseMessage(
  qc: QueryClient,
  tournamentId: number,
  msg: SseAuctionMessage,
): void {
  const key = getGetAuctionStateQueryKey(tournamentId);
  syncServerClock(msg.serverTimeMs ?? msg.state?.serverTimeMs);
  const activityIso = touchAuctionActivity(tournamentId, msg);

  // Full state snapshots gate auction & presentation revisions independently and never regress eventVersion.
  if (msg.type === "auction_state" && msg.state) {
    void qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<AuctionStateCache>(key);
    if (msg.version != null && msg.version > 0) {
      setCachedVersion(tournamentId, msg.version);
    }
    const activityAt =
      activityIso ??
      (typeof msg.state.lastAuctionActivityAt === "string" ? msg.state.lastAuctionActivityAt : null) ??
      (typeof msg.lastAuctionActivityAt === "string" ? msg.lastAuctionActivityAt : null);
    const incomingWithActivity: AuctionStateCache = {
      ...msg.state,
      lastAuctionActivityAt: activityAt ?? null,
    };
    const { merged, hadStaleSlice } = mergeDualRevisionSnapshot(prev, incomingWithActivity, msg.version);
    latestSnapshotByTournament.set(tournamentId, merged);
    qc.setQueryData(key, merged);
    const teamPurses = merged.teamPurses;
    syncTeamPurses(qc, tournamentId, teamPurses);
    if (!hadStaleSlice && (msg.invalidate ?? []).includes("bids")) {
      qc.setQueryData(getListBidsQueryKey(tournamentId), []);
    }
    applyInvalidations(qc, tournamentId, msg.invalidate ?? [], teamPurses);
    if (hadStaleSlice) {
      void qc.invalidateQueries({ queryKey: key });
    }
    bumpInsightsQueries(qc, tournamentId);
    return;
  }

  // Reject stale or duplicate deltas
  if (isStale(tournamentId, msg.version)) return;

  // Gap detection: if delta version jumps ahead, we missed intermediate events -> pull fresh snapshot
  const cached = getCachedVersion(tournamentId);
  if (cached > 0 && msg.version != null && msg.version > cached + 1) {
    qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
    qc.invalidateQueries({ queryKey: getGetManualBidHistoryQueryKey(tournamentId) });
  }

  if (msg.version != null && msg.version > 0) {
    setCachedVersion(tournamentId, msg.version);
  }

  if (msg.type === "manual_bid") {
    void qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<AuctionStateCache>(key);
    const prevPlayerId = (prev?.currentPlayer as { id?: number } | null | undefined)?.id;
    if (typeof prevPlayerId === "number" && typeof msg.playerId === "number" && prevPlayerId !== msg.playerId) {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: getGetManualBidHistoryQueryKey(tournamentId) });
      return;
    }
    const nextState = withActivityStamp(
      stampVersion(
        {
          ...(prev ?? {}),
          currentBid: msg.currentBid !== undefined ? msg.currentBid : prev?.currentBid,
          currentBidTeamId: null,
          currentBidTeamName: null,
          currentBidTeamColor: null,
          currentBidTeamLogoUrl: null,
          manualBiddingStage:
            msg.manualBiddingStage !== undefined
              ? msg.manualBiddingStage
              : (prev?.manualBiddingStage ?? "bidding"),
          revision: typeof msg.revision === "number" ? msg.revision : prev?.revision,
          lastAction: msg.lastAction ?? prev?.lastAction,
        },
        msg.version,
      ),
      activityIso,
    );
    qc.setQueryData(key, nextState);
    upsertManualBidEntryInCache(qc, tournamentId, {
      playerId: msg.playerId,
      roundId: msg.roundId,
      currentBid: msg.currentBid,
      manualBiddingStage: msg.manualBiddingStage,
      committedEntry: msg.committedEntry,
    });
    return;
  }

  if (msg.type === "bid") {
    void qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<AuctionStateCache>(key);
    if (!shouldApplyBidDelta(prev, msg)) return;
    qc.setQueryData(key, withActivityStamp(mergeBidDelta(prev, msg), activityIso));
    appendBidToCache(qc, tournamentId, msg, prev);
    return;
  }

  if (msg.type === "sold") {
    void qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<AuctionStateCache>(key);
    const merged = withActivityStamp(mergeSoldDelta(prev, msg), activityIso);
    qc.setQueryData(key, merged);
    syncTeamPurses(qc, tournamentId, msg.teamPurses);
    applyInvalidations(qc, tournamentId, msg.invalidate ?? [], msg.teamPurses);
    bumpInsightsQueries(qc, tournamentId);
    return;
  }

  if (msg.type === "unsold") {
    void qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<AuctionStateCache>(key);
    const prevRev = readRevisionNumber(prev?.revision);
    const incomingRev = readRevisionNumber(msg.revision);
    if (prevRev !== null && incomingRev !== null && incomingRev < prevRev) {
      return;
    }
    qc.setQueryData(
      key,
      withActivityStamp(
        stampVersion(
          {
            ...(prev ?? {}),
            revision: incomingRev !== null ? incomingRev : prev?.revision,
            outcome: msg.lastOutcome ?? prev?.outcome,
            lastAction: msg.lastAction ?? prev?.lastAction,
            soldPlayersCount: msg.soldPlayersCount ?? prev?.soldPlayersCount,
            unsoldPlayersCount: msg.unsoldPlayersCount ?? prev?.unsoldPlayersCount,
            remainingPlayersCount: msg.remainingPlayersCount ?? prev?.remainingPlayersCount,
            currentPlayer: msg.currentPlayerId == null ? null : prev?.currentPlayer,
            currentBid: msg.currentBid !== undefined ? msg.currentBid : prev?.currentBid,
            currentBidTeamId: msg.currentBidTeamId !== undefined ? msg.currentBidTeamId : prev?.currentBidTeamId,
            timerEndsAt: msg.timerEndsAt !== undefined ? msg.timerEndsAt : prev?.timerEndsAt,
            timerType: msg.timerType !== undefined ? msg.timerType : prev?.timerType,
            manualBiddingStage: msg.manualBiddingStage !== undefined ? msg.manualBiddingStage : null,
          },
          msg.version,
        ),
        activityIso,
      ),
    );
    applyInvalidations(qc, tournamentId, msg.invalidate ?? []);
    bumpInsightsQueries(qc, tournamentId);
    return;
  }
}

/**
 * Apply the authoritative auction snapshot returned by reset-trial (or any full
 * state write). Clears bid history, syncs purses, and eagerly refetches players
 * so LED/operator views cannot show pre-reset sold rosters from stale caches.
 */
export function applyAuctionResetState(
  qc: QueryClient,
  tournamentId: number,
  state: {
    teamPurses?: TeamPurse[];
    resetMode?: string;
  },
): void {
  qc.setQueryData(getGetAuctionStateQueryKey(tournamentId), state as AuctionStateCache);
  syncTeamPurses(qc, tournamentId, state.teamPurses);
  const preserveOriginalBids = state.resetMode === "demo";
  if (preserveOriginalBids) {
    void qc.invalidateQueries({ queryKey: getListBidsQueryKey(tournamentId) });
    void qc.invalidateQueries({ queryKey: getListTeamsQueryKey(tournamentId) });
    void qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
  } else {
    qc.setQueryData(getListBidsQueryKey(tournamentId), []);
    void qc.invalidateQueries({ queryKey: getListBidsQueryKey(tournamentId) });
  }
  void qc.refetchQueries({ queryKey: getListPlayersQueryKey(tournamentId), type: "active" });
  if (!state.teamPurses?.length) {
    void qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
  }
  bumpInsightsQueries(qc, tournamentId);
}

/**
 * Apply an HTTP mutation response with a monotonic version gate.
 * Stale bid ACKs (older than the latest SSE event) are rejected so they cannot
 * regress the live leader and stick bid controls on the wrong team.
 */
export function applyMutationAuctionState(
  qc: QueryClient,
  tournamentId: number,
  result: AuctionStateCache,
): void {
  if ((result as { staleRoundAlreadyCommitted?: boolean }).staleRoundAlreadyCommitted) {
    return;
  }
  const key = getGetAuctionStateQueryKey(tournamentId);
  syncServerClock(result.serverTimeMs);
  const cachedVersion = getCachedVersion(tournamentId);
  const decision = decideBidMutationApply(cachedVersion, result);

  if (decision.action === "reject_stale") {
    logBidLifecycle({
      event: "stale_mutation_rejected",
      tournamentId,
      eventVersion: result.eventVersion,
      cachedVersion,
      detail: decision.reason,
    });
    return;
  }

  if (decision.action === "merge_bid_ack") {
    const prev = qc.getQueryData<AuctionStateCache>(key);
    const isManualBidAck = Boolean(
      (result as { manualBidAck?: boolean; committedEntry?: unknown }).manualBidAck ||
        (result as { committedEntry?: unknown }).committedEntry,
    );
    if (!isManualBidAck && !shouldApplyBidDelta(prev, result)) {
      logBidLifecycle({
        event: "stale_mutation_rejected",
        tournamentId,
        eventVersion: result.eventVersion,
        cachedVersion,
        detail: "bid_amount_regression",
      });
      if (result.eventVersion != null && result.eventVersion > 0) {
        setCachedVersion(tournamentId, nextMonotonicVersion(cachedVersion, result.eventVersion));
      }
      return;
    }
    const version = result.eventVersion;
    const merged = mergeBidFields(prev, result, version);
    if (isManualBidAck) {
      merged.currentBidTeamId = null;
      merged.currentBidTeamName = null;
      merged.currentBidTeamColor = null;
      merged.currentBidTeamLogoUrl = null;
      if (typeof result.revision === "number") {
        merged.revision = result.revision;
      }
    }
    qc.setQueryData(key, merged);
    if (version != null && version > 0) {
      setCachedVersion(tournamentId, nextMonotonicVersion(cachedVersion, version));
    }
    if (isManualBidAck) {
      upsertManualBidEntryInCache(qc, tournamentId, {
        playerId: typeof result.playerId === "number" ? result.playerId : undefined,
        roundId: typeof result.roundId === "string" ? result.roundId : undefined,
        currentBid: typeof result.currentBid === "number" ? result.currentBid : undefined,
        manualBiddingStage:
          (result.manualBiddingStage as "bidding" | "closed" | null | undefined) ?? undefined,
        committedEntry: (result as { committedEntry?: ManualBidEntry }).committedEntry,
      });
    }
    logBidLifecycle({
      event: "bid_ack_merged",
      tournamentId,
      eventVersion: version,
      cachedVersion: getCachedVersion(tournamentId),
      amount: typeof result.currentBid === "number" ? result.currentBid : undefined,
    });
    syncTeamPurses(qc, tournamentId, result.teamPurses);
    return;
  }

  const prev = qc.getQueryData<AuctionStateCache>(key);
  const version = result.eventVersion;
  const { merged, hadStaleSlice } = mergeDualRevisionSnapshot(prev, result, version);
  latestSnapshotByTournament.set(tournamentId, merged);
  qc.setQueryData(key, merged);
  if (version != null && version > 0) {
    setCachedVersion(tournamentId, nextMonotonicVersion(cachedVersion, version));
  }
  if (hadStaleSlice) {
    void qc.invalidateQueries({ queryKey: key });
  }
  logBidLifecycle({
    event: "full_state_replaced",
    tournamentId,
    eventVersion: version,
    cachedVersion: getCachedVersion(tournamentId),
  });
  syncTeamPurses(qc, tournamentId, merged.teamPurses);
}

/** Reset tracked version on reconnect recovery (full snapshot follows). */
export function resetAuctionEventVersion(tournamentId: number): void {
  versionByTournament.delete(tournamentId);
}

export function getAuctionEventVersion(tournamentId: number): number {
  return getCachedVersion(tournamentId);
}
