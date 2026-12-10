import type { CricketScoreboardState } from "@workspace/scoring-core";
import {
  deriveCricketMatchResult,
  getSuperOverPairNumber,
  isOversComplete,
  isSuperOverInnings,
} from "@workspace/scoring-core";
import {
  calculateDlsChaseTarget,
  calculateDlsMidChasePar,
  type DlsChaseTargetResult,
} from "@workspace/scoring-core";
import { isTerminalCricketMatchStatus } from "@/lib/scoring-api";
import { getActiveInnings, oversText } from "@/lib/scoring-ball";

export type CricketPadLifecycleSelectors = {
  isFirstHalfInningsFinished: boolean;
  isSecondHalfInningsFinished: boolean;
  isTargetReached: boolean;
  isOversLimitReached: boolean;
  isMatchCompleteState: boolean;
  isSuperOver: boolean;
  isSuperOverTie: boolean;
  superOverPair: number | null;
};

/**
 * Computes innings-break vs match-complete UI lifecycle selectors across
 * regulation innings (1, 2) and arbitrary Super Over pairs (3/4, 5/6, ...).
 */
export function resolveCricketPadLifecycle(
  state: CricketScoreboardState,
): CricketPadLifecycleSelectors {
  const innings = getActiveInnings(state);
  const ballsPerOver = state.ballsPerOver && state.ballsPerOver > 0 ? state.ballsPerOver : 6;
  const inningsOversLimit = innings?.oversLimit ?? state.oversLimit;
  const isOversLimitReached =
    !!innings && isOversComplete(innings, inningsOversLimit, ballsPerOver);

  const isOddFirstHalf = state.currentInnings % 2 === 1;
  const isEvenChaseHalf = state.currentInnings >= 2 && state.currentInnings % 2 === 0;
  const isSuperOver = isSuperOverInnings(state.currentInnings);
  const superOverPair = getSuperOverPairNumber(state.currentInnings);

  const isTargetReached =
    isEvenChaseHalf &&
    state.target != null &&
    !!innings &&
    innings.runs >= state.target;

  const isFirstHalfInningsFinished =
    isOddFirstHalf &&
    !!innings &&
    (innings.phase === "completed" ||
      innings.wickets >= state.maxWickets ||
      isOversLimitReached);

  const isSecondHalfInningsFinished =
    isEvenChaseHalf &&
    !!innings &&
    (innings.phase === "completed" ||
      isTargetReached ||
      innings.wickets >= state.maxWickets ||
      isOversLimitReached);

  const isMatchCompleteState =
    isTerminalCricketMatchStatus(state.matchStatus) || isSecondHalfInningsFinished;

  let isSuperOverTie = false;
  if (isSuperOver && isEvenChaseHalf && isSecondHalfInningsFinished) {
    try {
      isSuperOverTie = deriveCricketMatchResult(state).isTie;
    } catch {
      isSuperOverTie = false;
    }
  }

  return {
    isFirstHalfInningsFinished,
    isSecondHalfInningsFinished,
    isTargetReached,
    isOversLimitReached,
    isMatchCompleteState,
    isSuperOver,
    isSuperOverTie,
    superOverPair,
  };
}

export function battingTeamId(state: CricketScoreboardState): number | null {
  return getActiveInnings(state)?.battingTeamId ?? null;
}

export function bowlingTeamId(state: CricketScoreboardState): number | null {
  return getActiveInnings(state)?.bowlingTeamId ?? null;
}

export function inningsOversLabel(state: CricketScoreboardState): string {
  const inn = getActiveInnings(state);
  if (!inn) return "0.0";
  return oversText(inn.over, inn.ball);
}

export function canEndInnings(state: CricketScoreboardState): boolean {
  const inn = getActiveInnings(state);
  if (!inn || inn.phase !== "in_progress") return false;
  return true;
}

export function suggestInningsEndReason(
  state: CricketScoreboardState,
): "all_out" | "overs_complete" | "target_reached" {
  const inn = getActiveInnings(state);
  if (!inn) return "overs_complete";
  if (state.target != null && inn.runs >= state.target) return "target_reached";
  if (inn.wickets >= state.maxWickets) return "all_out";
  const limit = inn.oversLimit || state.oversLimit;
  if (isOversComplete(inn, limit, state.ballsPerOver ?? 6)) return "overs_complete";
  return "overs_complete";
}

/** Client preview — server overwrites MATCH_COMPLETED with the same derivation. */
export function buildMatchResult(state: CricketScoreboardState) {
  return deriveCricketMatchResult(state);
}

/** Compute DLS par score and revised target for rain-affected overs. */
export function computeDlsApplication(
  state: CricketScoreboardState,
  revisedOvers: number,
): DlsChaseTargetResult & { innings: number } {
  const scheduled = state.oversLimit;
  const first = state.innings.find((i) => i.innings === 1);
  if (!first) {
    throw new Error("First innings required for DLS");
  }

  const firstOvers = oversText(first.over, first.ball);
  const second = state.innings.find((i) => i.innings === 2);

  // If 1st innings is still in progress
  if (first.phase === "in_progress" && (!second || second.phase !== "in_progress")) {
    const result = calculateDlsChaseTarget({
      scheduledOvers: scheduled,
      firstInningsRuns: Math.max(1, first.runs),
      firstInningsOvers: firstOvers === "0.0" ? `${revisedOvers}.0` : firstOvers,
      firstInningsWickets: first.wickets,
      revisedOvers,
    });
    return { ...result, innings: 1 };
  }

  // If 1st innings is completed and 2nd innings hasn't started or is just starting
  if (!second || second.phase !== "in_progress") {
    const result = calculateDlsChaseTarget({
      scheduledOvers: scheduled,
      firstInningsRuns: first.runs,
      firstInningsOvers: firstOvers,
      firstInningsWickets: first.wickets,
      revisedOvers,
    });
    return { ...result, innings: 2 };
  }

  // If 2nd innings is mid-chase
  const result = calculateDlsMidChasePar({
    scheduledOvers: scheduled,
    firstInningsRuns: first.runs,
    firstInningsOvers: firstOvers,
    firstInningsWickets: first.wickets,
    revisedOvers,
    secondInningsRuns: second.runs,
    secondInningsOvers: oversText(second.over, second.ball),
    secondInningsWickets: second.wickets,
  });
  return { ...result, innings: second.innings };
}
