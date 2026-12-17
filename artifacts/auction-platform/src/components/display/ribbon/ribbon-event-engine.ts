import type {
  RibbonDisplayState,
  RibbonEvent,
  RibbonEventType,
  RibbonShowcaseKind,
  RibbonTimingConfig,
} from "./types";

/**
 * Event priority ladder.
 * Higher priority immediately preempts lower priority.
 * Authoritative outcomes (SOLD/UNSOLD/DEFERRED) always preempt PLAYER_INTRO.
 */
export const RIBBON_EVENT_PRIORITY: Record<RibbonEventType, number> = {
  PLAYER_INTRO: 60,
  PLAYER_SOLD: 100,
  PLAYER_UNSOLD: 100,
  PLAYER_DEFERRED: 100,
};

export interface RibbonEngineState {
  activeState: RibbonDisplayState;
  activeEvent: RibbonEvent | null;
  transitionSeq: number;
  teamIndex: number;
  sponsorIndex: number;
  /** Last processed event sequence for stale-event protection. */
  lastAcceptedSequence: number;
  /** Bounded set of recently processed eventIds for duplicate protection. */
  processedEventIds: string[];
  /** Tracks which idle step comes next after a team/sponsor showcase. */
  idleStep: "branding" | "team_sponsor";
  /** Which single entity is currently showcased (one per ribbon frame, never both). */
  showcaseKind: RibbonShowcaseKind;
}

const MAX_PROCESSED_EVENT_IDS = 120;

export function createInitialRibbonEngineState(): RibbonEngineState {
  return {
    activeState: "TOURNAMENT_BRANDING",
    activeEvent: null,
    transitionSeq: 1,
    teamIndex: 0,
    sponsorIndex: 0,
    lastAcceptedSequence: 0,
    processedEventIds: [],
    idleStep: "branding",
    showcaseKind: "team",
  };
}

export function getEventDurationMs(
  type: RibbonEventType,
  timing: RibbonTimingConfig,
): number {
  switch (type) {
    case "PLAYER_INTRO":
      return (
        Math.max(0, timing.playerIntroAnnouncementMs) +
        Math.max(10000, timing.playerIntroDurationMs)
      );
    case "PLAYER_SOLD":
      return timing.soldDurationMs;
    case "PLAYER_UNSOLD":
      return timing.unsoldDurationMs;
    case "PLAYER_DEFERRED":
      return timing.deferredDurationMs;
  }
}

export function getIdleDurationMs(
  state: RibbonDisplayState,
  timing: RibbonTimingConfig,
): number {
  if (state === "TEAM_SPONSOR_SHOWCASE") return timing.teamSponsorDurationMs;
  return timing.brandingDurationMs;
}

/**
 * Decide whether an incoming auction event should preempt the current ribbon state.
 * Enforces:
 * 1. Duplicate-event protection (eventId).
 * 2. Stale-event rejection (sequence / timestamp).
 * 3. Priority preemption (SOLD/UNSOLD/DEFERRED interrupt PLAYER_INTRO immediately).
 */
export function applyRibbonEvent(
  prev: RibbonEngineState,
  event: RibbonEvent,
): { next: RibbonEngineState; accepted: boolean } {
  // Duplicate check
  if (prev.processedEventIds.includes(event.eventId)) {
    return { next: prev, accepted: false };
  }

  // Monotonic sequence check (when both carry a positive sequence number)
  if (
    event.sequence > 0 &&
    prev.lastAcceptedSequence > 0 &&
    event.sequence < prev.lastAcceptedSequence
  ) {
    return { next: prev, accepted: false };
  }

  // Priority check against currently playing event
  if (prev.activeEvent) {
    const incomingPriority = RIBBON_EVENT_PRIORITY[event.type];
    const currentPriority = RIBBON_EVENT_PRIORITY[prev.activeEvent.type];
    const incomingIsNewer =
      event.sequence > prev.activeEvent.sequence ||
      event.timestampMs > prev.activeEvent.timestampMs;

    if (incomingPriority < currentPriority && !incomingIsNewer) {
      return { next: prev, accepted: false };
    }
    if (incomingPriority === currentPriority && !incomingIsNewer && event.timestampMs < prev.activeEvent.timestampMs) {
      return { next: prev, accepted: false };
    }
  }

  const nextProcessed = [...prev.processedEventIds, event.eventId];
  if (nextProcessed.length > MAX_PROCESSED_EVENT_IDS) {
    nextProcessed.splice(0, nextProcessed.length - MAX_PROCESSED_EVENT_IDS);
  }

  return {
    accepted: true,
    next: {
      ...prev,
      activeState: event.type,
      activeEvent: event,
      transitionSeq: prev.transitionSeq + 1,
      lastAcceptedSequence: Math.max(prev.lastAcceptedSequence, event.sequence),
      processedEventIds: nextProcessed,
    },
  };
}

/**
 * Advance deterministic idle rotation.
 * Guarantees EVERY registered team and EVERY sponsor appears fairly in its own
 * dedicated single-entity frame (never two sponsors/entities on one strip).
 * Interleaves Tournament Branding periodically so the stage stays high-impact.
 */
export function advanceRibbonIdleRotation(
  prev: RibbonEngineState,
  teamCount: number,
  sponsorCount: number,
): RibbonEngineState {
  // If neither teams nor sponsors exist, stay on Tournament Branding with fresh sweep
  if (teamCount <= 0 && sponsorCount <= 0) {
    return {
      ...prev,
      activeState: "TOURNAMENT_BRANDING",
      activeEvent: null,
      idleStep: "branding",
      transitionSeq: prev.transitionSeq + 1,
    };
  }

  // Currently showing branding -> move to a single-entity showcase (team if available, else sponsor)
  if (prev.activeState === "TOURNAMENT_BRANDING") {
    const nextKind: RibbonShowcaseKind =
      teamCount > 0 && (prev.showcaseKind === "team" || sponsorCount <= 0)
        ? "team"
        : "sponsor";
    return {
      ...prev,
      activeState: "TEAM_SPONSOR_SHOWCASE",
      activeEvent: null,
      idleStep: "team_sponsor",
      showcaseKind: nextKind,
      transitionSeq: prev.transitionSeq + 1,
    };
  }

  // Currently showing a single TEAM -> advance teamIndex, then show a SPONSOR (if any) or next TEAM
  if (prev.showcaseKind === "team" && teamCount > 0) {
    const nextTeamIndex = (prev.teamIndex + 1) % teamCount;

    if (sponsorCount > 0) {
      return {
        ...prev,
        activeState: "TEAM_SPONSOR_SHOWCASE",
        activeEvent: null,
        teamIndex: nextTeamIndex,
        showcaseKind: "sponsor",
        idleStep: "team_sponsor",
        transitionSeq: prev.transitionSeq + 1,
      };
    }

    const showBrandingPause =
      nextTeamIndex === 0 || (teamCount > 4 && nextTeamIndex % 3 === 0);
    return {
      ...prev,
      activeState: showBrandingPause ? "TOURNAMENT_BRANDING" : "TEAM_SPONSOR_SHOWCASE",
      activeEvent: null,
      teamIndex: nextTeamIndex,
      showcaseKind: "team",
      idleStep: showBrandingPause ? "branding" : "team_sponsor",
      transitionSeq: prev.transitionSeq + 1,
    };
  }

  // Currently showing a single SPONSOR -> advance sponsorIndex, then pause for branding or show next TEAM
  const nextSponsorIndex =
    sponsorCount > 0 ? (prev.sponsorIndex + 1) % sponsorCount : 0;

  if (teamCount > 0) {
    const showBrandingPause =
      prev.teamIndex === 0 || (teamCount > 4 && prev.teamIndex % 3 === 0);
    return {
      ...prev,
      activeState: showBrandingPause ? "TOURNAMENT_BRANDING" : "TEAM_SPONSOR_SHOWCASE",
      activeEvent: null,
      sponsorIndex: nextSponsorIndex,
      showcaseKind: "team",
      idleStep: showBrandingPause ? "branding" : "team_sponsor",
      transitionSeq: prev.transitionSeq + 1,
    };
  }

  // Sponsor-only tournament (no teams registered)
  const showBrandingPause =
    nextSponsorIndex === 0 || (sponsorCount > 4 && nextSponsorIndex % 3 === 0);
  return {
    ...prev,
    activeState: showBrandingPause ? "TOURNAMENT_BRANDING" : "TEAM_SPONSOR_SHOWCASE",
    activeEvent: null,
    sponsorIndex: nextSponsorIndex,
    showcaseKind: "sponsor",
    idleStep: showBrandingPause ? "branding" : "team_sponsor",
    transitionSeq: prev.transitionSeq + 1,
  };
}

/**
 * Exit a completed transient event cleanly and resume normal rotation.
 */
export function completeRibbonEvent(
  prev: RibbonEngineState,
  expectedEventId: string,
): RibbonEngineState {
  if (!prev.activeEvent || prev.activeEvent.eventId !== expectedEventId) {
    return prev;
  }
  return {
    ...prev,
    activeState: "TOURNAMENT_BRANDING",
    activeEvent: null,
    idleStep: "branding",
    transitionSeq: prev.transitionSeq + 1,
  };
}

/**
 * Immediately preempt any active transient event (e.g. PLAYER_SOLD / PLAYER_INTRO)
 * when an operator explicitly triggers a manual Ribbon mode or BIDWAR stinger.
 */
export function clearRibbonActiveEvent(prev: RibbonEngineState): RibbonEngineState {
  if (!prev.activeEvent) {
    return prev;
  }
  return {
    ...prev,
    activeState: "TOURNAMENT_BRANDING",
    activeEvent: null,
    idleStep: "branding",
    transitionSeq: prev.transitionSeq + 1,
  };
}
