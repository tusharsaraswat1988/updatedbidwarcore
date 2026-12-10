/**
 * Pure selection helpers for multi-live-match fan view and scorer home
 * tournament context resolution.
 */

export function resolveSelectedLiveMatch<T extends { id: number }>(
  liveMatches: readonly T[],
  selectedMatchId: number | null,
): T | null {
  if (liveMatches.length === 0) return null;
  if (selectedMatchId != null) {
    const matched = liveMatches.find((m) => m.id === selectedMatchId);
    if (matched) return matched;
  }
  return liveMatches[0] ?? null;
}

export function resolveScorerHomeTournamentId(params: {
  tidFromQuery: number;
  session: { tournamentId?: number; tournaments?: Array<{ id: number }> } | null;
  tournamentIdInput: string;
  savedTid: number;
}): number {
  const { tidFromQuery, session, tournamentIdInput, savedTid } = params;

  if (Number.isInteger(tidFromQuery) && tidFromQuery > 0) {
    return tidFromQuery;
  }

  const parsedInput = parseInt(tournamentIdInput || "0", 10);
  if (Number.isFinite(parsedInput) && parsedInput > 0) {
    return parsedInput;
  }

  // Only consult session / saved tournament context when authenticated.
  if (!session) {
    return 0;
  }

  const assigned = session.tournaments ?? [];
  if (session.tournamentId && session.tournamentId > 0) {
    if (assigned.length === 0 || assigned.some((t) => t.id === session.tournamentId)) {
      return session.tournamentId;
    }
  }

  if (assigned.length > 0 && assigned[0].id > 0) {
    return assigned[0].id;
  }

  return savedTid > 0 ? savedTid : 0;
}
