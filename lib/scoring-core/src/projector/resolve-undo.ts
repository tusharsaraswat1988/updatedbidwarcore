import { CricketEventType, type CricketBallUndonePayload } from "../events/cricket";
import type { ScoringEventEnvelope } from "../types";

/**
 * Undoable action event types within the active innings segment.
 * Terminates cleanly at innings boundaries (INNINGS_ENDED, SUPER_OVER_STARTED),
 * DLS revisions (DLS_APPLIED), interruptions, and terminal match states.
 */
const UNDOABLE_STEP_EVENT_TYPES = new Set<string>([
  CricketEventType.MATCH_STARTED,
  CricketEventType.LINEUP_SET,
  CricketEventType.BATTER_SELECTED,
  CricketEventType.BOWLER_CHANGED,
  CricketEventType.PLAYER_RETIRED,
  CricketEventType.PENALTY_AWARDED,
  CricketEventType.SUPER_BALL_DECLARED,
  CricketEventType.SUPER_BALL_CANCELLED,
]);

const TERMINAL_BOUNDARY_EVENT_TYPES = new Set<string>([
  CricketEventType.MATCH_COMPLETED,
  CricketEventType.MATCH_ABANDONED,
  CricketEventType.WALKOVER_AWARDED,
]);

export type CricketUndoTarget = {
  kind: "ball" | "setup";
  event: ScoringEventEnvelope;
};

function undoneSequencesOf(events: ScoringEventEnvelope[]): Set<number> {
  const undoneSequences = new Set<number>();
  for (const event of events) {
    if (event.eventType !== CricketEventType.BALL_UNDONE) continue;
    const payload = event.payload as CricketBallUndonePayload;
    if (typeof payload?.undoesSequence === "number") {
      undoneSequences.add(payload.undoesSequence);
    }
  }
  return undoneSequences;
}

/**
 * Resolves the strict chronological LIFO undo target within the active innings.
 * Never skips a newer dependent selection/action (e.g. BATTER_SELECTED or
 * BOWLER_CHANGED) to tombstone an earlier delivery, and never crosses
 * innings boundaries, DLS applications, or match-completion events.
 */
export function resolveCricketUndoTarget(
  events: ScoringEventEnvelope[],
): CricketUndoTarget | null {
  const undoneSequences = undoneSequencesOf(events);
  const active = events
    .filter(
      (event) =>
        event.eventType !== CricketEventType.BALL_UNDONE &&
        !undoneSequences.has(event.sequence),
    )
    .sort((a, b) => a.sequence - b.sequence);

  if (active.some((event) => TERMINAL_BOUNDARY_EVENT_TYPES.has(event.eventType))) {
    return null;
  }

  const last = active[active.length - 1];
  if (!last) return null;

  if (last.eventType === CricketEventType.BALL_RECORDED) {
    return { kind: "ball", event: last };
  }
  if (UNDOABLE_STEP_EVENT_TYPES.has(last.eventType)) {
    return { kind: "setup", event: last };
  }
  return null;
}

/**
 * Drop undo markers and every event they tombstone (balls and pre-ball setup steps).
 * Replay uses ascending sequence order without requiring contiguous sequences.
 */
export function resolveEventsForReplay(events: ScoringEventEnvelope[]): ScoringEventEnvelope[] {
  const undoneSequences = undoneSequencesOf(events);

  return [...events]
    .filter((event) => event.eventType !== CricketEventType.BALL_UNDONE)
    .filter((event) => !undoneSequences.has(event.sequence))
    .sort((a, b) => a.sequence - b.sequence);
}
