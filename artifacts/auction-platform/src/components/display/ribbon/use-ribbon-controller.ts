import { useEffect, useMemo, useRef, useState } from "react";
import { formatINR } from "@/lib/led-view/format-inr";
import type { LedView } from "@/lib/led-view/types";
import {
  advanceRibbonIdleRotation,
  applyRibbonEvent,
  clearRibbonActiveEvent,
  completeRibbonEvent,
  createInitialRibbonEngineState,
  getEventDurationMs,
  getIdleDurationMs,
  type RibbonEngineState,
} from "./ribbon-event-engine";
import type {
  RibbonControllerSnapshot,
  RibbonEvent,
  RibbonIntroStage,
  RibbonShowcaseKind,
  RibbonSponsorItem,
  RibbonTeamItem,
  RibbonTimingConfig,
} from "./types";

interface UseRibbonControllerParams {
  view: LedView;
  teams: RibbonTeamItem[];
  sponsors: RibbonSponsorItem[];
  timing: RibbonTimingConfig;
  /** Monotonic SSE event version from auction state cache, if available. */
  eventVersion?: number;
  /** Optional demo event injected via ?previewState=... for testing/verification. */
  previewEvent?: RibbonEvent | null;
  /** Optional operator override from presentationContext.sponsorMode. */
  forcedMode?: "team" | "sponsor" | "sponsor-showcase" | "tournament" | null;
  /**
   * True once both tournament metadata and auctionState have loaded.
   * Prevents premature baseline capture before historical lastOutcome arrives.
   */
  ready?: boolean;
  /**
   * Monotonic/composite key of explicit operator ribbon triggers (forcedMode + ribbonBrandSeq).
   * When this changes after baseline, any active transient event (e.g. PLAYER_SOLD) is preempted immediately.
   */
  manualTriggerKey?: string | null;
}

/**
 * Bridges authoritative BIDWAR LedView state into the pure Ribbon Event Engine.
 *
 * Key safety guarantees:
 * - Never replays stale SOLD / UNSOLD / DEFERRED outcomes on refresh or reconnect.
 * - Authoritative outcomes immediately cancel any active PLAYER_INTRO timer.
 * - Deterministic rotation guarantees every registered team is shown.
 * - Cleans up all timers safely on unmount or state preemption.
 */
export function useRibbonController({
  view,
  teams,
  sponsors,
  timing,
  eventVersion = 0,
  previewEvent = null,
  forcedMode = null,
  ready = true,
  manualTriggerKey = null,
}: UseRibbonControllerParams): RibbonControllerSnapshot {
  const [engine, setEngine] = useState<RibbonEngineState>(() =>
    createInitialRibbonEngineState(),
  );
  const [introStage, setIntroStage] = useState<RibbonIntroStage>("announcement");

  // Track initial load / baseline so refresh or reconnect never replays old outcomes.
  const baselineCapturedRef = useRef(false);
  const lastSeenPlayerIdRef = useRef<string | null>(null);
  const lastSeenOutcomeKeyRef = useRef<string | null>(null);
  const lastSeenManualTriggerKeyRef = useRef<string | null>(manualTriggerKey);
  const prevConnectionRef = useRef(view.connectionStatus);
  const eventTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSeqRef = useRef(1);

  const clearEventTimer = () => {
    if (eventTimerRef.current != null) {
      clearTimeout(eventTimerRef.current);
      eventTimerRef.current = null;
    }
  };

  const clearStageTimer = () => {
    if (stageTimerRef.current != null) {
      clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  };

  const clearIdleTimer = () => {
    if (idleTimerRef.current != null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  };

  // Capture current state as baseline on first ready snapshot OR immediately after reconnect.
  const outcomeKey = useMemo(() => {
    const o = view.lastOutcome;
    if (!o || !o.type) return null;
    return `${o.type}:${o.playerId ?? 0}:${o.amount ?? 0}:${o.teamId ?? 0}`;
  }, [view.lastOutcome]);

  const currentPlayerId = view.currentPlayer?.id ?? null;

  useEffect(() => {
    const wasDisconnected =
      prevConnectionRef.current === "disconnected" ||
      prevConnectionRef.current === "reconnecting";
    const isNowConnected = view.connectionStatus === "connected";
    prevConnectionRef.current = view.connectionStatus;

    // Wait until initial data (both tournament and auctionState) is ready before locking baseline
    if (view.loading || !ready) return;

    if (!baselineCapturedRef.current || (wasDisconnected && isNowConnected)) {
      baselineCapturedRef.current = true;
      lastSeenPlayerIdRef.current = currentPlayerId;
      lastSeenOutcomeKeyRef.current = outcomeKey;
      lastSeenManualTriggerKeyRef.current = manualTriggerKey;
      return;
    }

    // 1. Detect authoritative outcome (SOLD / UNSOLD / DEFERRED) — highest priority
    const o = view.lastOutcome;
    if (o && outcomeKey && outcomeKey !== lastSeenOutcomeKeyRef.current) {
      lastSeenOutcomeKeyRef.current = outcomeKey;

      const eventType =
        o.type === "sold"
          ? "PLAYER_SOLD"
          : o.type === "unsold"
            ? "PLAYER_UNSOLD"
            : o.type === "deferred"
              ? "PLAYER_DEFERRED"
              : null;

      if (eventType) {
        const seq = Math.max(eventVersion, localSeqRef.current++);
        const amountLabel =
          o.amount != null && o.amount > 0
            ? formatINR(o.amount, view.tournament.auctionUnit)
            : null;
        const matchedTeam =
          o.teamId != null
            ? teams.find((t) => t.id === String(o.teamId))
            : undefined;
        const matchedPlayer =
          o.playerId != null
            ? view.state.players.find((p) => p.id === String(o.playerId))
            : undefined;

        const eventId =
          eventVersion > 0
            ? `outcome:${outcomeKey}:v${eventVersion}`
            : `outcome:${outcomeKey}`;

        const evt: RibbonEvent = {
          eventId,
          type: eventType,
          sequence: seq,
          timestampMs: Date.now(),
          outcome: {
            playerId: String(o.playerId ?? ""),
            playerName: o.playerName || matchedPlayer?.name || "PLAYER",
            photoUrl: o.photoUrl || matchedPlayer?.portrait || null,
            role: matchedPlayer?.roleRaw || null,
            serialNo: matchedPlayer?.serialNo ?? null,
            amountLabel,
            amountValue: o.amount ?? null,
            teamName: o.teamName || matchedTeam?.name || null,
            teamShort: matchedTeam?.short || null,
            teamLogoUrl: o.teamLogoUrl || matchedTeam?.logoUrl || null,
            teamColor: o.teamColor || matchedTeam?.color || null,
          },
        };

        setEngine((prev) => applyRibbonEvent(prev, evt).next);
        return;
      }
    }

    // 2. Detect new player introduction on stage
    if (
      currentPlayerId &&
      currentPlayerId !== lastSeenPlayerIdRef.current &&
      view.currentPlayer &&
      view.derivedState !== "sold" &&
      view.derivedState !== "unsold"
    ) {
      lastSeenPlayerIdRef.current = currentPlayerId;
      const p = view.currentPlayer;
      const seq = Math.max(eventVersion, localSeqRef.current++);
      const evt: RibbonEvent = {
        eventId: `intro:${p.id}:${seq}`,
        type: "PLAYER_INTRO",
        sequence: seq,
        timestampMs: Date.now(),
        player: {
          id: p.id,
          name: p.name,
          role: p.roleRaw || p.categoryName || "",
          city: p.city || "",
          photoUrl: p.portrait || null,
          serialNo: p.serialNo ?? null,
          categoryName: p.categoryName ?? null,
          basePriceLabel: view.basePriceLabel || null,
        },
      };
      setEngine((prev) => applyRibbonEvent(prev, evt).next);
      return;
    }

    if (!currentPlayerId) {
      lastSeenPlayerIdRef.current = null;
    }
  }, [
    view.loading,
    view.connectionStatus,
    view.lastOutcome,
    view.currentPlayer,
    view.derivedState,
    view.state.players,
    view.tournament.auctionUnit,
    view.basePriceLabel,
    outcomeKey,
    currentPlayerId,
    eventVersion,
    teams,
    ready,
    manualTriggerKey,
  ]);

  // Explicit operator triggers (Tournament, Team, Sponsor Showcase/Parade, Auto, BIDWAR Branding)
  // immediately preempt any active transient event (e.g. PLAYER_SOLD / PLAYER_INTRO).
  useEffect(() => {
    if (view.loading || !ready || !baselineCapturedRef.current) return;
    if (manualTriggerKey === lastSeenManualTriggerKeyRef.current) return;
    lastSeenManualTriggerKeyRef.current = manualTriggerKey;
    clearEventTimer();
    clearStageTimer();
    setEngine((prev) => clearRibbonActiveEvent(prev));
  }, [view.loading, ready, manualTriggerKey]);

  // Support explicit preview event injection (used by QA / ?previewState=...)
  useEffect(() => {
    if (!previewEvent) return;
    setEngine((prev) => applyRibbonEvent(prev, previewEvent).next);
  }, [previewEvent]);

  // Manage transient event duration, two-stage PLAYER_INTRO transition, & return to normal rotation
  useEffect(() => {
    clearEventTimer();
    clearStageTimer();
    const activeEvent = engine.activeEvent;
    if (!activeEvent) {
      setIntroStage("announcement");
      return;
    }

    clearIdleTimer();

    // Two-stage PLAYER_INTRO: Stage 1 (NEW PLAYER 2,000ms) -> Stage 2 (Player Reveal)
    if (activeEvent.type === "PLAYER_INTRO") {
      setIntroStage("announcement");
      const announceMs = Math.max(0, timing.playerIntroAnnouncementMs);
      stageTimerRef.current = setTimeout(() => {
        setIntroStage("reveal");
      }, announceMs);
    }

    // In explicit preview mode, hold the reveal stage without auto-clearing
    if (previewEvent && activeEvent.eventId === previewEvent.eventId) {
      return () => {
        clearStageTimer();
      };
    }

    const duration = getEventDurationMs(activeEvent.type, timing);
    eventTimerRef.current = setTimeout(() => {
      setEngine((prev) => completeRibbonEvent(prev, activeEvent.eventId));
    }, duration);

    return () => {
      clearEventTimer();
      clearStageTimer();
    };
  }, [engine.activeEvent, timing, previewEvent]);

  // Manage normal idle rotation (Tournament Branding ↔ every registered Team + Sponsor)
  useEffect(() => {
    clearIdleTimer();
    if (engine.activeEvent) return;
    if (forcedMode === "sponsor-showcase") return;

    const duration = forcedMode
      ? forcedMode === "tournament"
        ? timing.brandingDurationMs
        : timing.teamSponsorDurationMs
      : getIdleDurationMs(engine.activeState, timing);
    idleTimerRef.current = setTimeout(() => {
      setEngine((prev) => {
        if (forcedMode === "tournament") {
          return {
            ...prev,
            activeState: "TOURNAMENT_BRANDING",
            transitionSeq: prev.transitionSeq + 1,
          };
        }
        if (forcedMode === "team") {
          return {
            ...prev,
            activeState: "TEAM_SPONSOR_SHOWCASE",
            showcaseKind: "team",
            teamIndex: teams.length > 0 ? (prev.teamIndex + 1) % teams.length : 0,
            transitionSeq: prev.transitionSeq + 1,
          };
        }
        if (forcedMode === "sponsor") {
          return {
            ...prev,
            activeState: "TEAM_SPONSOR_SHOWCASE",
            showcaseKind: "sponsor",
            sponsorIndex: sponsors.length > 0 ? (prev.sponsorIndex + 1) % sponsors.length : 0,
            transitionSeq: prev.transitionSeq + 1,
          };
        }
        return advanceRibbonIdleRotation(prev, teams.length, sponsors.length);
      });
    }, duration);

    return clearIdleTimer;
  }, [
    engine.activeEvent,
    engine.activeState,
    engine.transitionSeq,
    teams.length,
    sponsors.length,
    timing,
    forcedMode,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearEventTimer();
      clearStageTimer();
      clearIdleTimer();
    };
  }, []);

  const effectiveActiveState =
    !engine.activeEvent && forcedMode
      ? forcedMode === "tournament"
        ? "TOURNAMENT_BRANDING"
        : "TEAM_SPONSOR_SHOWCASE"
      : engine.activeState;

  const effectiveShowcaseKind: RibbonShowcaseKind =
    !engine.activeEvent && forcedMode && forcedMode !== "tournament"
      ? forcedMode === "sponsor-showcase" && sponsors.length > 0
        ? "sponsor-marquee"
        : forcedMode === "sponsor" && sponsors.length > 0
          ? "sponsor"
          : teams.length > 0
            ? "team"
            : "sponsor"
      : engine.showcaseKind === "sponsor" && sponsors.length > 0
        ? "sponsor"
        : teams.length > 0
          ? "team"
          : "sponsor";

  return {
    activeState: effectiveActiveState,
    showcaseKind: effectiveShowcaseKind,
    introStage,
    transitionKey: `${effectiveActiveState}:${effectiveShowcaseKind}:${engine.transitionSeq}`,
    teamIndex: teams.length > 0 ? engine.teamIndex % teams.length : 0,
    sponsorIndex: sponsors.length > 0 ? engine.sponsorIndex % sponsors.length : 0,
    activeEvent: engine.activeEvent,
    isEventActive: engine.activeEvent != null,
  };
}
