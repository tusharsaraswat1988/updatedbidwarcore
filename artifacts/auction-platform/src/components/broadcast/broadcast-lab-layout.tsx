import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { AuctionState, Player, TeamPurse } from "@workspace/api-client-react";
import type { SponsorLogo } from "@/lib/sponsor-logo";
import { BROADCAST_OVERLAY_HEIGHT, BROADCAST_OVERLAY_WIDTH } from "@/lib/broadcast-overlay";
import type { AuctionFeedState } from "@/hooks/use-auction-connection-state";
import { parsePresentationContext, type SponsorPresentationMode } from "@/lib/presentation-context";
import {
  deriveAuctionDisplayMode,
  outcomeEventKey,
  resolveAuctionDisplayOutcome,
} from "@/lib/auction-display-status";
import { useBroadcastAudio } from "@/components/display/use-broadcast-audio";
import { useDisplayAudioLeader } from "@/components/display/use-display-audio-leader";
import type { AudioSettings } from "@/lib/audio-manager";
import {
  buildSoldAudioKey,
  extractDisplayCountdownAudioState,
} from "@/lib/tournament-audio-settings";
import { SponsorMediaLayer } from "@/components/scoring/sponsor-media-layer";
import { useBroadcastDirector } from "./use-broadcast-director";
import type { BroadcastOutputTarget, BroadcastSettings } from "./types";
import "./obs-v2/broadcast.css";
import { BroadcastStage } from "./obs-v2/BroadcastStage";
import { adaptAuctionToBroadcastFrame } from "./obs-v2/auction-v2-adapter";
import type { ObsV2BroadcastEvent } from "./obs-v2/obs-v2-events";
import {
  advanceIplEventQueue,
  createIplEventQueueState,
  enqueueIplAuctionEvent,
  mapOutcomeToIplEvent,
  type IplEventQueueState,
} from "./obs-v2/ipl-event-queue";

export type BroadcastLabLayoutProps = {
  tournamentId: number;
  outputTarget?: BroadcastOutputTarget;
  tournamentName: string | null;
  tournamentLogoUrl: string | null;
  auctionStartsAt?: string | null;
  sponsorLogos: SponsorLogo[];
  state: AuctionState | undefined;
  teamPurses: TeamPurse[] | undefined;
  soldPlayers?: Player[] | undefined;
  settings: BroadcastSettings;
  isObsMode: boolean;
  formatAmount: (n: number) => string;
  auctionUnit?: "rupee" | "points";
  feedState: AuctionFeedState;
  secondsSinceLastActivity: number | null;
  isStaleFeed: boolean;
  activeEvent?: ObsV2BroadcastEvent | null;
  features?: unknown;
  audioSettings?: AudioSettings | null;
  bannerUrl?: string | null;
  bannerFit?: string | null;
};

/**
 * Broadcast Overlay V2 Layout — Master presentation powered by the
 * new Lovable Broadcast Overlay Design System.
 *
 * This is the only auction broadcast overlay. It powers `/obs/v2`
 * (and the `/obs/lab` alias). `/obs` redirects here.
 */
export const BroadcastLabLayout = memo(function BroadcastLabLayout(props: BroadcastLabLayoutProps) {
  // Authoritative BidWar Broadcast Director handles scene transitions, ephemeral holds, timers
  const directorFrame = useBroadcastDirector({
    tournamentId: props.tournamentId,
    outputTarget: props.outputTarget ?? "obs",
    state: props.state,
    teamPurses: props.teamPurses,
    soldPlayers: props.soldPlayers,
    tournament: undefined,
    tournamentName: props.tournamentName,
    tournamentLogoUrl: props.tournamentLogoUrl,
    auctionStartsAt: props.auctionStartsAt ?? null,
    sponsorLogos: props.sponsorLogos,
    settings: props.settings,
    isObsMode: props.isObsMode,
    isStaleFeed: props.isStaleFeed,
    formatAmount: props.formatAmount,
  });

  // Adapt authoritative director frame and live state to Lovable BroadcastFrame presentation model
  const parsedPresentation = useMemo(
    () =>
      parsePresentationContext(
        (props.state as { presentationContext?: unknown } | undefined)?.presentationContext,
      ),
    [props.state],
  );
  const prizePlate = parsedPresentation.prize ?? null;
  const sponsorMode: SponsorPresentationMode = parsedPresentation.sponsorMode ?? "ticker";
  const globalBranding = parsedPresentation.globalBranding ?? null;
  const bannerVariant = parsedPresentation.bannerVariant ?? null;
  const bannerActive = props.state?.displayOverlay === "banner";

  // IPL Style event graphic lifecycle — driven exclusively by real auction outcome events.
  const isIplTheme = props.settings.theme === "ipl-style";
  const displayMode = useMemo(() => deriveAuctionDisplayMode(props.state), [props.state]);
  const soldKey = buildSoldAudioKey(displayMode, props.state);
  const {
    displayCountdownType,
    displayCountdownEndsAt,
    displayCountdownMusicMuted,
  } = extractDisplayCountdownAudioState(props.state as any);
  const isAudioLeader = useDisplayAudioLeader(props.tournamentId, "obs");

  useBroadcastAudio({
    status: displayMode.phase,
    timerEndsAt: props.state?.timerEndsAt,
    soldKey,
    currentPlayerId: props.state?.currentPlayer?.id ?? null,
    settings: props.audioSettings ?? null,
    displayCountdownType,
    displayCountdownEndsAt,
    displayCountdownMusicMuted,
    auctionStateReady: !!props.state,
    isAudioLeader,
  });

  const [iplEventState, setIplEventState] = useState<IplEventQueueState>(createIplEventQueueState);
  const hasHydratedOutcomeRef = useRef(false);
  const iplEventTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const resolved = resolveAuctionDisplayOutcome(props.state);
    const key = outcomeEventKey(resolved);

    // Avoid firing a stale outcome that was already persisted before the overlay mounted.
    if (!hasHydratedOutcomeRef.current) {
      hasHydratedOutcomeRef.current = true;
      if (key) {
        setIplEventState((prev) =>
          prev.seenKeys.includes(key) ? prev : { ...prev, seenKeys: [...prev.seenKeys, key] },
        );
      }
      return;
    }

    if (!isIplTheme || !resolved || !key) return;
    const record = resolved.record;
    const matchedTeam = record?.teamName
      ? props.teamPurses?.find((t) => t.teamName === record.teamName)
      : undefined;
    const matchedPlayer =
      record?.playerId != null
        ? props.soldPlayers?.find((p) => p.id === record.playerId)
        : undefined;

    const payload = mapOutcomeToIplEvent({
      eventKey: key,
      outcomeType: resolved.type,
      playerName: record?.playerName ?? props.state?.currentPlayer?.name ?? "Player",
      playerRole: matchedPlayer?.role ?? props.state?.currentPlayer?.role ?? undefined,
      playerPhotoUrl: record?.photoUrl ?? props.state?.currentPlayer?.photoUrl ?? undefined,
      amount: record?.amount ?? props.state?.currentBid ?? null,
      teamName: record?.teamName ?? undefined,
      teamShort: matchedTeam?.shortCode ?? undefined,
      teamLogoUrl: record?.teamLogoUrl ?? matchedTeam?.logoUrl ?? undefined,
      holdMs: Math.max(7000, props.settings.soldAnimationDurationMs ?? 0),
      timestamp: Date.now(),
    });
    if (!payload) return;

    setIplEventState((prev) => {
      const next = enqueueIplAuctionEvent(prev, payload, Date.now());
      return next.state;
    });
  }, [isIplTheme, props.state, props.teamPurses, props.soldPlayers, props.settings.soldAnimationDurationMs]);

  useEffect(() => {
    if (iplEventTimerRef.current) {
      clearTimeout(iplEventTimerRef.current);
      iplEventTimerRef.current = null;
    }
    if (!iplEventState.active) return;
    const delay = Math.max(0, iplEventState.activeExpiresAt - Date.now());
    iplEventTimerRef.current = setTimeout(() => {
      setIplEventState((prev) => advanceIplEventQueue(prev, Date.now()).state);
    }, delay);
    return () => {
      if (iplEventTimerRef.current) {
        clearTimeout(iplEventTimerRef.current);
        iplEventTimerRef.current = null;
      }
    };
  }, [iplEventState.active, iplEventState.activeExpiresAt]);

  const lovableFrame = useMemo(() => {
    return adaptAuctionToBroadcastFrame({
      directorFrame,
      tournamentName: props.tournamentName,
      tournamentLogoUrl: props.tournamentLogoUrl,
      auctionStartsAt: props.auctionStartsAt,
      sponsorLogos: props.sponsorLogos,
      state: props.state,
      teamPurses: props.teamPurses,
      soldPlayers: props.soldPlayers,
      formatAmount: props.formatAmount,
      auctionUnit: props.auctionUnit,
      isStaleFeed: props.isStaleFeed,
      feedState: props.feedState,
      secondsSinceLastActivity: props.secondsSinceLastActivity,
      performanceMode:
        props.settings.theme === "ipl-style"
          ? false
          : props.isObsMode || props.settings.obsPerformanceMode,
      showTicker: props.sponsorLogos.length > 0,
      tournamentId: props.tournamentId,
      features: props.features,
    });
  }, [
    directorFrame,
    props.tournamentName,
    props.tournamentLogoUrl,
    props.auctionStartsAt,
    props.sponsorLogos,
    props.state,
    props.teamPurses,
    props.soldPlayers,
    props.formatAmount,
    props.auctionUnit,
    props.isStaleFeed,
    props.feedState,
    props.secondsSinceLastActivity,
    props.isObsMode,
    props.settings.obsPerformanceMode,
    props.settings.theme,
  ]);

  const isDirectorOutcomeActive =
    directorFrame.sceneId === "SOLD" || directorFrame.sceneId === "UNSOLD";

  return (
    <div
      data-broadcast-overlay-v2-root
      data-broadcast-overlay-root
      data-broadcast-scene={directorFrame.sceneId}
      data-broadcast-context={directorFrame.currentContext}
      data-broadcast-output={directorFrame.outputTarget}
      className="bw-obs-root"
      style={{
        background: "transparent",
        width: `${BROADCAST_OVERLAY_WIDTH}px`,
        height: `${BROADCAST_OVERLAY_HEIGHT}px`,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <BroadcastStage
        frame={lovableFrame}
        activeEvent={props.activeEvent}
        prizePlate={prizePlate}
        obsTheme={props.settings.theme}
        sponsorMode={sponsorMode}
        iplEvent={isIplTheme ? iplEventState.active : null}
        outcomeActive={isDirectorOutcomeActive}
        globalBranding={globalBranding}
        bannerActive={bannerActive}
        bannerVariant={bannerVariant}
        bannerUrl={props.bannerUrl ?? null}
        bannerFit={props.bannerFit ?? null}
      />
      {props.tournamentId > 0 ? (
        <SponsorMediaLayer tournamentId={props.tournamentId} surface="obs" cover="absolute" />
      ) : null}
    </div>
  );
});
