import { isTerminalCricketMatchStatus, type ScoringMatchJson } from "@/lib/scoring-api";

export function getCricketMatchEffectiveStatus(m: ScoringMatchJson): string {
  if (isTerminalCricketMatchStatus(m.status)) return m.status;
  const sessionStatus = (m.stateJson as { matchStatus?: string } | null)?.matchStatus;
  if (sessionStatus && isTerminalCricketMatchStatus(sessionStatus)) {
    return sessionStatus;
  }
  return m.status;
}

export function cricketTerminalStatusLabel(status: string): string {
  switch (status) {
    case "walkover":
      return "Walkover";
    case "no_result":
      return "No Result";
    case "abandoned":
      return "Abandoned";
    case "completed":
      return "Completed";
    default:
      return status;
  }
}

export function sortScorerHomeMatches(list: ScoringMatchJson[]): ScoringMatchJson[] {
  return [...list].sort((a, b) => {
    const aStatus = getCricketMatchEffectiveStatus(a);
    const bStatus = getCricketMatchEffectiveStatus(b);

    const aLive = aStatus === "live";
    const bLive = bStatus === "live";
    if (aLive && !bLive) return -1;
    if (bLive && !aLive) return 1;

    const aCompleted = isTerminalCricketMatchStatus(aStatus);
    const bCompleted = isTerminalCricketMatchStatus(bStatus);
    if (aCompleted && bCompleted) {
      const timeA = new Date(a.completedAt || a.scheduledAt || 0).getTime();
      const timeB = new Date(b.completedAt || b.scheduledAt || 0).getTime();
      if (timeB !== timeA) return timeB - timeA;
    }

    const timeA = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
    const timeB = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
    if (timeA && timeB && timeA !== timeB) {
      return timeA - timeB;
    }
    if (timeA && !timeB) return -1;
    if (!timeA && timeB) return 1;

    const numA = a.tournamentMatchNumber ?? a.id;
    const numB = b.tournamentMatchNumber ?? b.id;
    return numA - numB;
  });
}

export function splitScorerHomeMatches(matches: ScoringMatchJson[]) {
  const liveMatches: ScoringMatchJson[] = [];
  const scheduledMatches: ScoringMatchJson[] = [];
  const completedMatches: ScoringMatchJson[] = [];

  for (const m of matches) {
    const status = getCricketMatchEffectiveStatus(m);
    if (status === "live") {
      liveMatches.push(m);
    } else if (status === "scheduled") {
      scheduledMatches.push(m);
    } else if (isTerminalCricketMatchStatus(status)) {
      completedMatches.push(m);
    }
  }

  return { liveMatches, scheduledMatches, completedMatches };
}
