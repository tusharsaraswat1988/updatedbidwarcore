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
  getGetTeamPursesQueryKey,
  getGetTeamQueryKey,
  getGetTeamScoutQueryKey,
  getListBidsQueryKey,
  getListPlayersQueryKey,
  type TeamPurse,
} from "@workspace/api-client-react";
import { syncServerClock } from "@workspace/api-base";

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
  currentBid?: number;
  currentBidTeamId?: number;
  currentBidTeamName?: string | null;
  currentBidTeamColor?: string | null;
  currentBidTeamLogoUrl?: string | null;
  timerEndsAt?: string | null;
  timerType?: string | null;
  lastAction?: string;
  currentBidIncrement?: number;
  bidIncrement?: number;
  roundId?: string;
  revision?: number;
  manualBiddingStage?: "bidding" | "closed" | null;
  action?: "bid" | "correction";
  playerId?: number;
  teamId?: number;
  amount?: number;
  lastOutcome?: unknown;
  teamPurses?: TeamPurse[];
  soldPlayersCount?: number;
  unsoldPlayersCount?: number;
  remainingPlayersCount?: number;
  currentPlayerId?: number | null;
  lastSoldPlayer?: unknown;
  [key: string]: unknown;
};

const versionByTournament = new Map<number, number>();

export function getCachedVersion(tournamentId: number): number {
  return versionByTournament.get(tournamentId) ?? 0;
}

export function resetCachedVersion(tournamentId: number, version: number): void {
  versionByTournament.set(tournamentId, version);
}

export function resetCachedVersionsForTests(): void {
  versionByTournament.clear();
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

function invalidateTeamQueriesForTournament(qc: QueryClient, tournamentId: number): void {
  const samplePrefix = getGetTeamQueryKey(tournamentId, 0);
  const teamPathPrefix = samplePrefix[0]?.replace(/\/0$/, "/") ?? `/api/tournaments/${tournamentId}/teams/`;
  qc.invalidateQueries({
    predicate: (query) =>
      typeof query.queryKey[0] === "string" && query.queryKey[0].startsWith(teamPathPrefix),
  });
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
    qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
  }
  if (invalidate.includes("purses") || invalidate.includes("players") || invalidate.includes("teams")) {
    qc.invalidateQueries({ queryKey: getGetTeamScoutQueryKey(tournamentId) });
    invalidateTeamQueriesForTournament(qc, tournamentId);
  }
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
  return stampVersion(
    {
      ...base,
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

  // Authoritative full state snapshots always apply and advance/reset the version cursor
  if (msg.type === "auction_state" && msg.state) {
    void qc.cancelQueries({ queryKey: key });
    if (msg.version != null && msg.version > 0) {
      resetCachedVersion(tournamentId, msg.version);
    }
    const prevState = qc.getQueryData<AuctionStateCache>(key);
    const teamPurses = msg.state.teamPurses;
    const pursesChanged =
      Boolean(teamPurses?.length) &&
      JSON.stringify(prevState?.teamPurses ?? null) !== JSON.stringify(teamPurses ?? null);
    const activityAt =
      activityIso ??
      (typeof msg.state.lastAuctionActivityAt === "string" ? msg.state.lastAuctionActivityAt : null) ??
      (typeof msg.lastAuctionActivityAt === "string" ? msg.lastAuctionActivityAt : null);
    qc.setQueryData(
      key,
      stampVersion({ ...msg.state, lastAuctionActivityAt: activityAt ?? null }, msg.version),
    );
    syncTeamPurses(qc, tournamentId, teamPurses);
    applyInvalidations(qc, tournamentId, msg.invalidate ?? [], teamPurses);
    if (pursesChanged && !msg.invalidate?.includes("purses") && !msg.invalidate?.includes("players")) {
      qc.invalidateQueries({ queryKey: getGetTeamScoutQueryKey(tournamentId) });
      invalidateTeamQueriesForTournament(qc, tournamentId);
    }
    return;
  }

  // Reject stale or duplicate deltas
  if (isStale(tournamentId, msg.version)) return;

  // Gap detection: if delta version jumps ahead, we missed intermediate events -> pull fresh snapshot
  const cached = getCachedVersion(tournamentId);
  const hasSequenceGap = cached > 0 && msg.version != null && msg.version > cached + 1;

  if (msg.version != null && msg.version > 0) {
    setCachedVersion(tournamentId, msg.version);
  }

  if (msg.type === "manual_bid") {
    void qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<AuctionStateCache>(key);
    const prevPlayerId = (prev?.currentPlayer as { id?: number } | null | undefined)?.id;
    if (typeof prevPlayerId === "number" && typeof msg.playerId === "number" && prevPlayerId !== msg.playerId) {
      qc.invalidateQueries({ queryKey: key });
      return;
    }
    qc.setQueryData(
      key,
      withActivityStamp(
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
      ),
    );
    if (hasSequenceGap) {
      qc.invalidateQueries({ queryKey: key });
    }
    return;
  }

  if (msg.type === "bid") {
    const prev = qc.getQueryData<AuctionStateCache>(key);
    if (!shouldApplyBidDelta(prev, msg)) {
      if (hasSequenceGap) qc.invalidateQueries({ queryKey: key });
      return;
    }
    qc.setQueryData(key, withActivityStamp(mergeBidDelta(prev, msg), activityIso));
    if (hasSequenceGap) {
      qc.invalidateQueries({ queryKey: key });
    }
    return;
  }

  if (msg.type === "sold") {
    const prev = qc.getQueryData<AuctionStateCache>(key);
    const merged = withActivityStamp(mergeSoldDelta(prev, msg), activityIso);
    qc.setQueryData(key, merged);
    syncTeamPurses(qc, tournamentId, msg.teamPurses);
    applyInvalidations(qc, tournamentId, msg.invalidate ?? [], msg.teamPurses);
    qc.invalidateQueries({ queryKey: getGetTeamScoutQueryKey(tournamentId) });
    invalidateTeamQueriesForTournament(qc, tournamentId);
    if (hasSequenceGap) {
      qc.invalidateQueries({ queryKey: key });
    }
    return;
  }

  if (msg.type === "unsold") {
    const prev = qc.getQueryData<AuctionStateCache>(key);
    qc.setQueryData(
      key,
      withActivityStamp(
        stampVersion(
          {
            ...(prev ?? {}),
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
    if (hasSequenceGap) {
      qc.invalidateQueries({ queryKey: key });
    }
  }
}

export function resetAuctionEventVersion(tournamentId: number): void {
  versionByTournament.delete(tournamentId);
}

/**
 * Apply an HTTP mutation response with a monotonic version gate.
 * Stale bid ACKs (older than the latest SSE event) are rejected so they cannot
 * regress the live leader and stick the owner bid button on HIGHEST BIDDER.
 */
export function applyMutationAuctionState(
  qc: QueryClient,
  tournamentId: number,
  result: AuctionStateCache,
): void {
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
    if (!shouldApplyBidDelta(prev, result)) {
      logBidLifecycle({
        event: "stale_mutation_rejected",
        tournamentId,
        eventVersion: result.eventVersion,
        cachedVersion,
        detail: "bid_amount_regression",
      });
      // Still advance version cursor if the ACK is newer so we don't replay it.
      if (result.eventVersion != null && result.eventVersion > 0) {
        setCachedVersion(tournamentId, nextMonotonicVersion(cachedVersion, result.eventVersion));
      }
      return;
    }
    const version = result.eventVersion;
    qc.setQueryData(key, mergeBidFields(prev, result, version));
    if (version != null && version > 0) {
      setCachedVersion(tournamentId, nextMonotonicVersion(cachedVersion, version));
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

  const version = result.eventVersion;
  const stamped = version != null ? stampVersion(result, version) : result;
  qc.setQueryData(key, stamped);
  if (version != null && version > 0) {
    setCachedVersion(tournamentId, nextMonotonicVersion(cachedVersion, version));
  }
  logBidLifecycle({
    event: "full_state_replaced",
    tournamentId,
    eventVersion: version,
    cachedVersion: getCachedVersion(tournamentId),
  });
  syncTeamPurses(qc, tournamentId, result.teamPurses);
}

export function getAuctionEventVersion(tournamentId: number): number {
  return getCachedVersion(tournamentId);
}
