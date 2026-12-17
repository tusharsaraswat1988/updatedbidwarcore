import { useEffect, useMemo } from "react";
import {
  useGetAuctionState,
  useGetTournament,
  getGetAuctionStateQueryKey,
  getGetTournamentQueryKey,
} from "@workspace/api-client-react";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useAuctionConnectionState } from "@/hooks/use-auction-connection-state";
import { useSideLedView } from "@/lib/led-view/use-side-led-view";
import type { DisplayTheme } from "@/lib/display-theme";
import { resolveTournamentLedTheme } from "@/lib/led-stage-theme";
import { deriveAuctionDisplayMode } from "@/lib/auction-display-status";
import {
  isDeveloperMode,
  parseBroadcastCanvasPreview,
} from "@/lib/broadcast-canvas/preview-mode";
import { useBroadcastAudio } from "./use-broadcast-audio";
import { useDisplayAudioLeader } from "./use-display-audio-leader";
import { AudioUnlockButton } from "./audio-unlock-button";
import { DisplayConnectionBanner } from "./display-connection-banner";
import { StageThemeProvider } from "./v1";
import {
  SideLedStageContent,
  type SideLedPanelMode,
} from "./side/SideLedStageContent";
import {
  BroadcastCanvasProvider,
  DisplayViewport,
  DisplayPreviewControls,
  SideLedStretchControls,
} from "./broadcast-canvas";
import type { AudioSettings } from "@/lib/audio-manager";
import { resolveBroadcastAudioUrls } from "@workspace/api-base/platform-audio";
import type { PlatformAudioDefaults } from "@workspace/api-base/platform-audio";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { BootSplash } from "@/components/boot-splash";
import { resolveReconnectStandby } from "./display-reconnect-standby";
import { parseLedHardwareOverride } from "@/lib/led-hardware-config";
import { LedCalibrationOverlay } from "./LedCalibrationOverlay";
import {
  BROADCAST_CANVAS_HEIGHT,
  BROADCAST_CANVAS_WIDTH,
} from "@/lib/broadcast-canvas/constants";

/**
 * Side LED display shell — fixed 1080×1920 broadcast canvas scaled to viewport.
 * Player and sponsor scenes share the same scaling engine; each scene keeps its own layout.
 */
export function SideDisplayShell({
  tournamentId,
  theme,
  panel,
  previewSearch = "",
}: {
  tournamentId: number;
  theme?: DisplayTheme;
  panel: SideLedPanelMode;
  previewSearch?: string;
}) {
  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const initialPreview = useMemo(
    () => parseBroadcastCanvasPreview(previewSearch),
    [previewSearch],
  );
  const hardware = useMemo(
    () => parseLedHardwareOverride(previewSearch),
    [previewSearch],
  );

  const { connectionStatus } = useAuctionSocket(tournamentId);
  const view = useSideLedView(tournamentId, connectionStatus);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: {
      queryKey: getGetTournamentQueryKey(tournamentId),
      enabled: !!tournamentId,
      staleTime: 5 * 60 * 1000,
    },
  });

  const { data: state } = useGetAuctionState(tournamentId, {
    query: {
      queryKey: getGetAuctionStateQueryKey(tournamentId),
      enabled: !!tournamentId,
    },
  });

  const rawActivityAt = (state as { lastAuctionActivityAt?: unknown } | undefined)?.lastAuctionActivityAt;
  const lastActivityAt = typeof rawActivityAt === "string" ? rawActivityAt : null;
  const feed = useAuctionConnectionState(connectionStatus, tournamentId, lastActivityAt);

  // Unified tournament LED theme shared across Main LED, Side LED Player, and Side LED Sponsor
  const resolvedTheme = useMemo(
    () => resolveTournamentLedTheme(tournament as any, theme),
    [tournament, theme],
  );
  const displayMode = useMemo(() => deriveAuctionDisplayMode(state), [state]);

  const audioSettings = useMemo<AudioSettings | null>(() => {
    if (!tournament) return null;
    const platform = (tournament as { platformAudioDefaults?: PlatformAudioDefaults }).platformAudioDefaults;
    const resolved = resolveBroadcastAudioUrls(
      {
        countdownSoundUrl:
          (tournament as { resolvedCountdownSoundUrl?: string | null }).resolvedCountdownSoundUrl
          ?? tournament.countdownSoundUrl,
        soldSoundUrl:
          (tournament as { resolvedSoldSoundUrl?: string | null }).resolvedSoldSoundUrl
          ?? tournament.soldSoundUrl,
        breakEndMusicUrl:
          (tournament as { resolvedBreakEndMusicUrl?: string | null }).resolvedBreakEndMusicUrl
          ?? tournament.breakEndMusicUrl,
      },
      platform ?? {
        countdownSoundUrl: null,
        soldSoundUrl: null,
        breakEndMusicUrl: null,
      },
    );
    return {
      audioEnabled: tournament.audioEnabled ?? true,
      masterVolume: tournament.masterVolume ?? 80,
      countdownSoundEnabled: tournament.countdownSoundEnabled ?? true,
      countdownSoundUrl: resolved.countdownSoundUrl,
      countdownSoundVolume: tournament.countdownSoundVolume ?? 70,
      soldSoundEnabled: tournament.soldSoundEnabled ?? true,
      soldSoundUrl: resolved.soldSoundUrl,
      soldSoundVolume: tournament.soldSoundVolume ?? 80,
      breakEndMusicEnabled: tournament.breakEndMusicEnabled ?? false,
      breakEndMusicUrl: resolved.breakEndMusicUrl,
      breakEndMusicVolume: tournament.breakEndMusicVolume ?? 80,
    };
  }, [tournament]);

  const soldKey =
    view.derivedState === "sold" || view.derivedState === "unsold"
      ? displayMode.outcome?.action ?? `${state?.soldPlayersCount ?? 0}`
      : "";

  const dc = state?.displayCountdown ?? null;
  const displayCountdownType = dc?.type;
  const displayCountdownEndsAt =
    dc?.type === "break" || dc?.type === "pre-auction" ? (dc?.endsAt ?? null) : null;
  const displayCountdownMusicMuted = (dc as { musicMuted?: boolean } | null)?.musicMuted === true;

  const isAudioLeader = useDisplayAudioLeader(tournamentId, "side");

  const { isUnlocked, unlockAudio } = useBroadcastAudio({
    status: view.derivedState === "sold" ? "sold" : view.derivedState === "unsold" ? "unsold" : displayMode.phase,
    timerEndsAt: state?.timerEndsAt,
    soldKey,
    currentPlayerId: state?.currentPlayer?.id ?? null,
    settings: audioSettings,
    displayCountdownType,
    displayCountdownEndsAt,
    displayCountdownMusicMuted,
    auctionStateReady: !!state,
    isAudioLeader,
  });

  const showSoldOverlay = view.derivedState === "sold" || view.derivedState === "unsold";
  const standby = resolveReconnectStandby(view, feed.state);

  if (standby && !hardware.calibrate) {
    return <BootSplash />;
  }

  return (
    <BroadcastCanvasProvider initialPreview={initialPreview}>
      <DisplayViewport hardware={hardware} panelLabel={panel}>
        {!standby && (
          <StageThemeProvider initialTheme={resolvedTheme}>
            <SideLedStageContent view={view} panel={panel} tournamentId={tournamentId} />
          </StageThemeProvider>
        )}
        {hardware.calibrate && (
          <div
            className="absolute inset-0 z-50"
            style={{
              width: BROADCAST_CANVAS_WIDTH,
              height: BROADCAST_CANVAS_HEIGHT,
            }}
          >
            <LedCalibrationOverlay
              displayLabel={panel === "sponsors" ? "Side LED — Sponsors" : "Side LED — Player"}
              canvasWidth={hardware.pixelWidth ?? BROADCAST_CANVAS_WIDTH}
              canvasHeight={hardware.pixelHeight ?? BROADCAST_CANVAS_HEIGHT}
              mappingLabel={hardware.mappingMode}
              initialPattern={hardware.initialPattern}
            />
          </div>
        )}
      </DisplayViewport>

      {/* On-screen LED Screen Stretch & Aspect ratio controls for venue operators */}
      <SideLedStretchControls />

      {isDeveloperMode(initialPreview) ? (
        <>
          <DisplayConnectionBanner
            feedState={feed.state}
            secondsSinceLastActivity={feed.secondsSinceLastActivity}
          />
          <AudioUnlockButton
            visible={!!audioSettings?.audioEnabled && isAudioLeader && !isUnlocked && !showSoldOverlay}
            onUnlock={unlockAudio}
          />
          <DisplayPreviewControls />
        </>
      ) : null}
    </BroadcastCanvasProvider>
  );
}
