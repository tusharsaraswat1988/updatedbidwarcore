import { replaceEqualDeep, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { CricketScoreboardState } from "@workspace/scoring-core";
import { buildTossResultCopy, isTossResultHold, type TossTeamRef } from "@/lib/cricket-toss-result";
import {
  getScoringLive,
  getScoringMatch,
  getScoringStandings,
  getSquadReadiness,
  listScoringMatches,
  type ScoringLiveDisplay,
  type ScoringMatchDetail,
} from "@/lib/scoring-api";
import { sseAwareRefetchInterval } from "@/lib/sse-polling";
import type { ScoringConnectionStatus } from "@/hooks/use-scoring-socket";

export function scoringLiveQueryKey(tournamentId: number, matchId?: number | null) {
  return matchId != null && matchId > 0
    ? (["scoring-live", tournamentId, matchId] as const)
    : (["scoring-live", tournamentId] as const);
}

export function scoringMatchesQueryKey(tournamentId: number) {
  return ["scoring-matches", tournamentId] as const;
}

export function scoringMatchQueryKey(tournamentId: number, matchId: number) {
  return ["scoring-match", tournamentId, matchId] as const;
}

export function scoringScorecardQueryKey(tournamentId: number, matchId: number) {
  return ["scoring-scorecard", tournamentId, matchId] as const;
}

export function scoringEventsQueryKey(tournamentId: number, matchId: number) {
  return ["scoring-events", tournamentId, matchId] as const;
}

function isTerminalMatchStatus(status: unknown): boolean {
  return (
    status === "completed" ||
    status === "abandoned" ||
    status === "walkover" ||
    status === "no_result"
  );
}

function matchDetailSequence(detail: ScoringMatchDetail | undefined): number {
  if (!detail) return -1;
  if (typeof detail.lastSequence === "number") return detail.lastSequence;
  if (typeof detail.state?.lastSequence === "number") return detail.state.lastSequence;
  return -1;
}

/** A slower poll or a late socket frame must not rewind the live scoreboard or bleed across matches. */
export function preferNewerLiveDisplay<T>(
  oldData: T,
  newData: T,
  scopedMatchId?: number | null,
): T {
  const previous = oldData as ScoringLiveDisplay | null | undefined;
  const incoming = newData as ScoringLiveDisplay | null | undefined;
  if (!incoming) return oldData;

  const incomingMatchId = incoming.state?.matchId ?? incoming.match?.id ?? null;
  if (
    scopedMatchId != null &&
    scopedMatchId > 0 &&
    incomingMatchId != null &&
    incomingMatchId !== scopedMatchId
  ) {
    return oldData;
  }

  if (!previous?.state || !incoming.state) {
    if (!incoming.state && previous?.state) {
      if (
        scopedMatchId != null &&
        scopedMatchId > 0 &&
        incoming.match?.id === scopedMatchId &&
        isTerminalMatchStatus(incoming.match?.status)
      ) {
        return replaceEqualDeep(oldData, newData);
      }
      return oldData;
    }
    return replaceEqualDeep(oldData, newData);
  }

  if (previous.state.matchId !== incoming.state.matchId) {
    return replaceEqualDeep(oldData, newData);
  }

  const previousSeq = previous.state.lastSequence ?? -1;
  const incomingSeq = incoming.state.lastSequence ?? -1;
  if (incomingSeq < previousSeq) return oldData;
  return replaceEqualDeep(oldData, newData);
}

/** A slower poll must not put an older crease back over a ball that already landed or cross match boundaries. */
export function shareNewerMatchDetail<T>(
  oldData: T,
  newData: T,
  scopedMatchId?: number | null,
): T {
  const previous = oldData as ScoringMatchDetail | undefined;
  const incoming = newData as ScoringMatchDetail | undefined;
  if (!incoming) return oldData;

  const prevMatchId = previous?.match?.id ?? previous?.state?.matchId;
  const inMatchId = incoming?.match?.id ?? incoming?.state?.matchId;

  if (
    scopedMatchId != null &&
    scopedMatchId > 0 &&
    inMatchId != null &&
    inMatchId !== scopedMatchId
  ) {
    return oldData;
  }
  if (prevMatchId != null && inMatchId != null && prevMatchId !== inMatchId) {
    return oldData;
  }

  if (matchDetailSequence(incoming) < matchDetailSequence(previous)) {
    return oldData;
  }
  return replaceEqualDeep(oldData, newData);
}

export function scoringStandingsQueryKey(tournamentId: number) {
  return ["scoring-standings", tournamentId] as const;
}

export function scoringSquadsQueryKey(tournamentId: number) {
  return ["scoring-squads", tournamentId] as const;
}

export function useScoringMatches(tournamentId: number, enabled = true) {
  return useQuery({
    queryKey: scoringMatchesQueryKey(tournamentId),
    queryFn: () => listScoringMatches(tournamentId),
    enabled: tournamentId > 0 && enabled,
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      const hasLive = list.some((m) => m.status === "live");
      return hasLive ? 4000 : 30000;
    },
  });
}

export function useScoringLive(
  tournamentId: number,
  enabled = true,
  connectionStatus?: ScoringConnectionStatus,
  matchId?: number | null,
) {
  return useQuery({
    queryKey: scoringLiveQueryKey(tournamentId, matchId),
    queryFn: () => getScoringLive(tournamentId, matchId),
    enabled: tournamentId > 0 && enabled && (matchId === undefined || matchId === null || matchId > 0),
    refetchInterval:
      connectionStatus !== undefined
        ? sseAwareRefetchInterval(connectionStatus, 15000)
        : enabled
          ? 15000
          : false,
    structuralSharing: (oldData, newData) => preferNewerLiveDisplay(oldData, newData, matchId),
  });
}

export type LiveScorelineMatchRef = {
  id: number;
  homeTeamId: number;
  awayTeamId: number;
};

/** Formats an inline scoreline strictly when display belongs to `match.id` (prevents cross-match leakage). */
export function formatLiveMatchScoreline(
  display: ScoringLiveDisplay | null | undefined,
  match: LiveScorelineMatchRef,
  teams: TossTeamRef[],
): string | null {
  if (!display?.state || display.match?.id !== match.id) return null;
  const state = display.state as CricketScoreboardState;
  if (isTossResultHold(state)) {
    return (
      buildTossResultCopy(state, teams, match.homeTeamId, match.awayTeamId)?.sentence ?? null
    );
  }
  const raw = display.state as Record<string, unknown>;
  const directRuns = raw.runs ?? raw.totalRuns;
  if (directRuns != null) {
    const wickets = raw.wickets ?? raw.totalWickets;
    const overs = raw.overs ?? raw.oversBowled;
    const wk = wickets != null ? `/${wickets}` : "";
    const ov = overs != null ? ` (${overs})` : "";
    return `${directRuns}${wk}${ov}`;
  }
  const activeInn =
    state.innings?.find((i) => i.innings === state.currentInnings) ??
    state.innings?.[state.innings.length - 1];
  if (activeInn && activeInn.phase !== "not_started") {
    return `${activeInn.runs}/${activeInn.wickets} (${activeInn.over}.${activeInn.ball})`;
  }
  return null;
}

/**
 * Fetches and returns match-isolated live scorelines keyed by `matchId`, so multiple
 * simultaneous live matches on fan pages each display their own independent scoreline.
 */
export function useLiveScorelinesByMatch(
  tournamentId: number,
  liveMatches: LiveScorelineMatchRef[],
  teams: TossTeamRef[],
  enabled = true,
): Map<number, string> {
  const results = useQueries({
    queries: liveMatches.map((m) => ({
      queryKey: scoringLiveQueryKey(tournamentId, m.id),
      queryFn: () => getScoringLive(tournamentId, m.id),
      enabled: tournamentId > 0 && m.id > 0 && enabled,
      refetchInterval: 8000,
      structuralSharing: (oldData: unknown, newData: unknown) =>
        preferNewerLiveDisplay(oldData, newData, m.id),
    })),
  });

  return useMemo(() => {
    const map = new Map<number, string>();
    liveMatches.forEach((m, idx) => {
      const display = results[idx]?.data;
      const line = formatLiveMatchScoreline(display, m, teams);
      if (line) map.set(m.id, line);
    });
    return map;
  }, [liveMatches, results, teams]);
}

export function useScoringMatch(tournamentId: number, matchId: number, enabled = true) {
  return useQuery({
    queryKey: scoringMatchQueryKey(tournamentId, matchId),
    queryFn: () => getScoringMatch(tournamentId, matchId),
    enabled: tournamentId > 0 && matchId > 0 && enabled,
    refetchInterval: enabled ? 4000 : false,
    structuralSharing: (oldData, newData) => shareNewerMatchDetail(oldData, newData, matchId),
  });
}

export function useScoringStandings(tournamentId: number, enabled = true) {
  return useQuery({
    queryKey: scoringStandingsQueryKey(tournamentId),
    queryFn: () => getScoringStandings(tournamentId),
    enabled: tournamentId > 0 && enabled,
    staleTime: 30_000,
    refetchInterval: 30_000,
  });
}

export function useSquadReadiness(tournamentId: number, enabled = true) {
  return useQuery({
    queryKey: scoringSquadsQueryKey(tournamentId),
    queryFn: () => getSquadReadiness(tournamentId),
    enabled: tournamentId > 0 && enabled,
    staleTime: 60_000,
  });
}

export function useInvalidateScoring(tournamentId: number, matchId?: number) {
  const qc = useQueryClient();
  return {
    invalidateAll: () => {
      void qc.invalidateQueries({ queryKey: scoringMatchesQueryKey(tournamentId) });
      void qc.invalidateQueries({ queryKey: scoringStandingsQueryKey(tournamentId) });
      if (matchId) {
        void qc.invalidateQueries({ queryKey: scoringMatchQueryKey(tournamentId, matchId) });
        void qc.invalidateQueries({ queryKey: scoringLiveQueryKey(tournamentId, matchId) });
        void qc.invalidateQueries({ queryKey: scoringScorecardQueryKey(tournamentId, matchId) });
        void qc.invalidateQueries({ queryKey: scoringEventsQueryKey(tournamentId, matchId) });
      }
    },
    setMatchDetail: (detail: ScoringMatchDetail) => {
      if (!matchId) return;
      qc.setQueryData<ScoringMatchDetail>(
        scoringMatchQueryKey(tournamentId, matchId),
        (current) => shareNewerMatchDetail(current, detail, matchId),
      );
    },
  };
}
