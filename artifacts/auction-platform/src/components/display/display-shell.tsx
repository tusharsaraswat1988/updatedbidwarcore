import { useEffect, useMemo } from "react";
import {
  useGetAuctionState,
  useGetTournament,
  getGetAuctionStateQueryKey,
  getGetTournamentQueryKey,
} from "@workspace/api-client-react";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useAuctionConnectionState } from "@/hooks/use-auction-connection-state";
import { useLedView } from "@/lib/led-view/use-led-view";
import type { DisplayTheme } from "@/lib/display-theme";
import { resolveTournamentLedTheme } from "@/lib/led-stage-theme";
import { deriveAuctionDisplayMode } from "@/lib/auction-display-status";
import { useBroadcastAudio } from "./use-broadcast-audio";
import { useDisplayAudioLeader } from "./use-display-audio-leader";
import { AudioUnlockButton } from "./audio-unlock-button";
import { DisplayConnectionBanner } from "./display-connection-banner";
import { DisplayStageViewport } from "./display-stage-viewport";
import { LedStageContent, StageThemeProvider } from "./v1";
import { useStageTheme } from "./v1/StageThemeProvider";
import { IplStageContent } from "./ipl";
import type { LedView } from "@/lib/led-view/types";
import { BootSplash } from "@/components/boot-splash";
import { resolveReconnectStandby } from "./display-reconnect-standby";
import {
  buildSoldAudioKey,
  extractDisplayCountdownAudioState,
  resolveTournamentAudioSettings,
} from "@/lib/tournament-audio-settings";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { parseLedHardwareOverride } from "@/lib/led-hardware-config";
import { LedCalibrationOverlay } from "./LedCalibrationOverlay";

function LedStageRouter({ view, tournamentId }: { view: LedView; tournamentId: number }) {
  const { theme } = useStageTheme();
  if (theme.designSystem === "ipl-style") {
    return <IplStageContent view={view} tournamentId={tournamentId} />;
  }
  return <LedStageContent view={view} tournamentId={tournamentId} />;
}

/**
 * DisplayShell — single owner of realtime auction state for the LED broadcast screen.
 * V1 stadium-gold layout with production SSE + React Query data via useLedView().
 */
export function DisplayShell({
  tournamentId,
  theme,
  previewSearch = "",
}: {
  tournamentId: number;
  theme?: DisplayTheme;
  previewSearch?: string;
}) {
  const hardware = useMemo(
    () => parseLedHardwareOverride(previewSearch),
    [previewSearch],
  );
  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const { connectionStatus } = useAuctionSocket(tournamentId);
  const view = useLedView(tournamentId, connectionStatus);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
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

  const audioSettings = useMemo(
    () => resolveTournamentAudioSettings(tournament as any),
    [tournament],
  );

  const soldKey = buildSoldAudioKey(displayMode, state, view.derivedState);
  const {
    displayCountdownType,
    displayCountdownEndsAt,
    displayCountdownMusicMuted,
  } = extractDisplayCountdownAudioState(state as any);

  const isAudioLeader = useDisplayAudioLeader(tournamentId, "main");
  const audioStatus =
    view.derivedState === "sold"
      ? "sold"
      : view.derivedState === "unsold"
        ? "unsold"
        : displayMode.phase;

  const { isUnlocked, unlockAudio } = useBroadcastAudio({
    status: audioStatus,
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
    <DisplayStageViewport hardware={hardware}>
      {!standby && (
        <StageThemeProvider initialTheme={resolvedTheme}>
          <LedStageRouter view={view} tournamentId={tournamentId} />
        </StageThemeProvider>
      )}

      {!standby && (
        <DisplayConnectionBanner
          feedState={feed.state}
          secondsSinceLastActivity={feed.secondsSinceLastActivity}
        />
      )}

      {!standby && (
        <AudioUnlockButton
          visible={!!audioSettings?.audioEnabled && isAudioLeader && !isUnlocked && !showSoldOverlay}
          onUnlock={unlockAudio}
        />
      )}

      {hardware.calibrate && (
        <LedCalibrationOverlay
          displayLabel="Main Live LED"
          canvasWidth={hardware.pixelWidth}
          canvasHeight={hardware.pixelHeight}
          mappingLabel={hardware.mappingMode}
          initialPattern={hardware.initialPattern}
        />
      )}
    </DisplayStageViewport>
  );
}

