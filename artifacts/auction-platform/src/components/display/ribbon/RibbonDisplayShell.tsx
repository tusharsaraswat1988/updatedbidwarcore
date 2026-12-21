import { useEffect, useMemo, useRef, useState } from "react";
import {
  useGetAuctionState,
  useGetTournament,
  useListTeams,
  getGetAuctionStateQueryKey,
  getGetTournamentQueryKey,
  getListTeamsQueryKey,
} from "@workspace/api-client-react";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useAutoDisplaySession } from "@/hooks/use-auto-display-session";
import { useLedView } from "@/lib/led-view/use-led-view";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { parsePresentationContext } from "@/lib/presentation-context";
import { deriveAuctionDisplayMode } from "@/lib/auction-display-status";
import {
  buildSoldAudioKey,
  extractDisplayCountdownAudioState,
  resolveTournamentAudioSettings,
} from "@/lib/tournament-audio-settings";
import { useBroadcastAudio } from "../use-broadcast-audio";
import { useDisplayAudioLeader } from "../use-display-audio-leader";
import {
  DEFAULT_RIBBON_HARDWARE_CONFIG,
  DEFAULT_RIBBON_TIMING_CONFIG,
  type RibbonEvent,
  type RibbonHardwareConfig,
  type RibbonMappingMode,
  type RibbonTimingConfig,
} from "./types";
import {
  buildRibbonSponsors,
  buildRibbonTeams,
  preloadRibbonImages,
} from "./ribbon-data-adapter";
import { getRibbonTheme } from "./themes";
import { useRibbonController } from "./use-ribbon-controller";
import { RibbonStage } from "./RibbonStage";
import { RibbonHardwareControls } from "./RibbonHardwareControls";
import { BIDWAR_STINGER_TIMING, type BidwarBrandingPhase } from "./states/BidwarBrandingState";

const BIDWAR_BRANDING_DURATION_MS = BIDWAR_STINGER_TIMING.totalDurationMs;

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function parseSizeParam(raw: string | null): number | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d+(?:\.\d+)?)\s*[xX×:]\s*(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const w = Number.parseFloat(match[1]);
  const h = Number.parseFloat(match[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const ratio = w / h;
  return ratio >= 2 && ratio <= 40 ? ratio : null;
}

function parseNonNegativeInt(raw: string | null): number {
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function parseMappingMode(params: URLSearchParams): RibbonMappingMode {
  const raw = (params.get("mapping") ?? params.get("fit") ?? params.get("origin") ?? "")
    .trim()
    .toLowerCase();
  if (raw === "stretch" || raw === "fill" || raw === "processor-stretch") return "stretch";
  if (raw === "top-left" || raw === "topleft" || raw === "native" || raw === "1:1") {
    return "top-left";
  }
  return DEFAULT_RIBBON_HARDWARE_CONFIG.mappingMode;
}

function parseHardwareFromSearch(search: string): RibbonHardwareConfig {
  const params = new URLSearchParams(search);
  const pixelWidth = parsePositiveInt(params.get("w") ?? params.get("width"));
  const pixelHeight = parsePositiveInt(params.get("h") ?? params.get("height"));
  const ratioRaw = params.get("ratio");
  const sizeRatio = parseSizeParam(params.get("size"));
  let aspectRatio = DEFAULT_RIBBON_HARDWARE_CONFIG.aspectRatio;
  let hasExplicitRatio = Boolean(pixelWidth && pixelHeight);

  if (sizeRatio != null) {
    aspectRatio = sizeRatio;
    hasExplicitRatio = true;
  }
  if (ratioRaw) {
    const parsed = Number.parseFloat(ratioRaw);
    if (Number.isFinite(parsed) && parsed >= 2 && parsed <= 40) {
      aspectRatio = parsed;
      hasExplicitRatio = true;
    }
  }
  const parseSafe = (key: string, fallback: number, max: number) => {
    const raw = params.get(key);
    if (!raw) return fallback;
    const val = Number.parseFloat(raw);
    return Number.isFinite(val) && val >= 0 && val <= max ? val : fallback;
  };
  return {
    ...DEFAULT_RIBBON_HARDWARE_CONFIG,
    pixelWidth,
    pixelHeight,
    aspectRatio,
    hasExplicitRatio,
    mappingMode: parseMappingMode(params),
    offsetX: parseNonNegativeInt(params.get("offsetX") ?? params.get("x")),
    offsetY: parseNonNegativeInt(params.get("offsetY") ?? params.get("y")),
    safePaddingXPercent: parseSafe("safeX", DEFAULT_RIBBON_HARDWARE_CONFIG.safePaddingXPercent, 15),
    safePaddingYPercent: parseSafe("safeY", DEFAULT_RIBBON_HARDWARE_CONFIG.safePaddingYPercent, 25),
  };
}

function parseTimingFromSearch(search: string): RibbonTimingConfig {
  const params = new URLSearchParams(search);
  const ms = (key: string, fallback: number) => {
    const parsed = parsePositiveInt(params.get(key));
    return parsed != null ? Math.max(2000, Math.min(60000, parsed)) : fallback;
  };
  return {
    brandingDurationMs: ms("brandingMs", DEFAULT_RIBBON_TIMING_CONFIG.brandingDurationMs),
    teamSponsorDurationMs: ms("teamMs", DEFAULT_RIBBON_TIMING_CONFIG.teamSponsorDurationMs),
    playerIntroAnnouncementMs: ms(
      "introAnnounceMs",
      DEFAULT_RIBBON_TIMING_CONFIG.playerIntroAnnouncementMs,
    ),
    playerIntroDurationMs: Math.max(
      10000,
      ms("introMs", DEFAULT_RIBBON_TIMING_CONFIG.playerIntroDurationMs),
    ),
    soldDurationMs: ms("soldMs", DEFAULT_RIBBON_TIMING_CONFIG.soldDurationMs),
    unsoldDurationMs: ms("unsoldMs", DEFAULT_RIBBON_TIMING_CONFIG.unsoldDurationMs),
    deferredDurationMs: ms("deferredMs", DEFAULT_RIBBON_TIMING_CONFIG.deferredDurationMs),
  };
}

function buildPreviewEvent(
  search: string,
  teams: ReturnType<typeof buildRibbonTeams>,
  fallbackPlayerName?: string,
  fallbackPhotoUrl?: string | null,
): RibbonEvent | null {
  const params = new URLSearchParams(search);
  const preview = params.get("previewState");
  if (!preview) return null;

  const sampleTeam = teams[0];
  const playerName = params.get("playerName") || fallbackPlayerName || "ARJUN SHARMA";
  const amountLabel = params.get("amount") || "₹ 1,25,00,000";

  if (preview === "PLAYER_INTRO") {
    return {
      eventId: "preview:PLAYER_INTRO",
      type: "PLAYER_INTRO",
      sequence: 999999,
      timestampMs: Date.now(),
      player: {
        id: "preview",
        name: playerName,
        role: "ALL-ROUNDER",
        city: "MUMBAI",
        photoUrl: fallbackPhotoUrl ?? null,
        serialNo: 42,
        categoryName: "MARQUEE",
        basePriceLabel: "₹ 20 L",
      },
    };
  }
  if (preview === "PLAYER_SOLD") {
    return {
      eventId: "preview:PLAYER_SOLD",
      type: "PLAYER_SOLD",
      sequence: 999999,
      timestampMs: Date.now(),
      outcome: {
        playerId: "preview",
        playerName,
        photoUrl: fallbackPhotoUrl ?? null,
        serialNo: 42,
        amountLabel,
        amountValue: 12500000,
        teamName: sampleTeam?.name || "ROYAL STRIKERS",
        teamShort: sampleTeam?.short || "RST",
        teamLogoUrl: sampleTeam?.logoUrl || null,
        teamColor: sampleTeam?.color || "#2563EB",
      },
    };
  }
  if (preview === "PLAYER_UNSOLD") {
    return {
      eventId: "preview:PLAYER_UNSOLD",
      type: "PLAYER_UNSOLD",
      sequence: 999999,
      timestampMs: Date.now(),
      outcome: {
        playerId: "preview",
        playerName,
        photoUrl: fallbackPhotoUrl ?? null,
        serialNo: 42,
      },
    };
  }
  if (preview === "PLAYER_DEFERRED") {
    return {
      eventId: "preview:PLAYER_DEFERRED",
      type: "PLAYER_DEFERRED",
      sequence: 999999,
      timestampMs: Date.now(),
      outcome: {
        playerId: "preview",
        playerName,
        photoUrl: fallbackPhotoUrl ?? null,
        serialNo: 42,
      },
    };
  }
  return null;
}

/**
 * RibbonDisplayShell — Independent production shell for the automated Stage Ribbon LED.
 * Consumes authoritative BIDWAR SSE + React Query state without modifying Main LED,
 * Side LED, or OBS outputs.
 */
export function RibbonDisplayShell({
  tournamentId,
  search = "",
}: {
  tournamentId: number;
  search?: string;
}) {
  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
  });

  const { sessionKey: displaySessionKey } = useAutoDisplaySession(tournamentId, {
    auctionCode: tournament?.auctionCode,
    tournamentLoaded: Boolean(tournament),
    enabled: !!tournamentId,
  });

  const { connectionStatus } = useAuctionSocket(tournamentId, {
    enabled: !!tournamentId,
    sessionKey: displaySessionKey,
  });
  const view = useLedView(tournamentId, connectionStatus);

  const { data: auctionState } = useGetAuctionState(tournamentId, {
    query: { queryKey: getGetAuctionStateQueryKey(tournamentId), enabled: !!tournamentId },
  });

  const { data: rawTeams } = useListTeams(tournamentId, {
    query: { queryKey: getListTeamsQueryKey(tournamentId), enabled: !!tournamentId },
  });

  const themeParam = useMemo(
    () => new URLSearchParams(search).get("theme"),
    [search],
  );
  const theme = useMemo(() => getRibbonTheme(themeParam), [themeParam]);
  const parsedHardware = useMemo(() => parseHardwareFromSearch(search), [search]);
  const timing = useMemo(() => parseTimingFromSearch(search), [search]);

  const [hardwareOverride, setHardwareOverride] = useState<Partial<RibbonHardwareConfig>>({});
  const [calibrateOverride, setCalibrateOverride] = useState<boolean | null>(null);

  const hardware = useMemo<RibbonHardwareConfig>(
    () => ({ ...parsedHardware, ...hardwareOverride }),
    [parsedHardware, hardwareOverride],
  );

  const teams = useMemo(
    () =>
      buildRibbonTeams(
        view.state.teams,
        rawTeams as Array<{ id?: number; themeJson?: Record<string, unknown> | null }> | undefined,
      ),
    [view.state.teams, rawTeams],
  );

  const sponsors = useMemo(
    () => buildRibbonSponsors(tournament?.sponsorLogos),
    [tournament?.sponsorLogos],
  );

  // Preload tournament, team, sponsor, BidWar brand, and active player images for flicker-free LED transitions
  useEffect(() => {
    preloadRibbonImages([
      "/assets/branding/bidwar-reverse-logo-official.png",
      tournament?.logoUrl,
      view.currentPlayer?.portrait,
      ...teams.map((t) => t.logoUrl),
      ...teams.map((t) => t.sponsorLogoUrl),
      ...sponsors.map((s) => s.logoUrl),
    ]);
  }, [tournament?.logoUrl, view.currentPlayer?.portrait, teams, sponsors]);

  const rawEventVersion = (auctionState as { eventVersion?: unknown } | undefined)?.eventVersion;
  const eventVersion = typeof rawEventVersion === "number" ? rawEventVersion : 0;
  const isStateReady = !view.loading && auctionState !== undefined;

  const displayMode = useMemo(() => deriveAuctionDisplayMode(auctionState), [auctionState]);
  const audioSettings = useMemo(
    () => resolveTournamentAudioSettings(tournament as any),
    [tournament],
  );
  const soldKey = buildSoldAudioKey(displayMode, auctionState, view.derivedState);
  const {
    displayCountdownType,
    displayCountdownEndsAt,
    displayCountdownMusicMuted,
  } = extractDisplayCountdownAudioState(auctionState as any);
  const isAudioLeader = useDisplayAudioLeader(tournamentId, "ribbon");
  const audioStatus =
    view.derivedState === "sold"
      ? "sold"
      : view.derivedState === "unsold"
        ? "unsold"
        : displayMode.phase;

  useBroadcastAudio({
    status: audioStatus,
    timerEndsAt: auctionState?.timerEndsAt,
    soldKey,
    currentPlayerId: auctionState?.currentPlayer?.id ?? null,
    settings: audioSettings,
    displayCountdownType,
    displayCountdownEndsAt,
    displayCountdownMusicMuted,
    auctionStateReady: isStateReady,
    isAudioLeader,
  });

  const parsedPresentation = useMemo(
    () =>
      parsePresentationContext(
        (auctionState as { presentationContext?: unknown } | undefined)?.presentationContext,
      ),
    [auctionState],
  );
  const ribbonBrandSeq = parsedPresentation.ribbonBrandSeq ?? 0;
  const operatorSponsorMode = parsedPresentation.sponsorMode ?? null;
  const selectedTeamId = parsedPresentation.selectedTeamId ?? null;
  const globalBranding = parsedPresentation.globalBranding ?? null;
  const forcedMode =
    operatorSponsorMode === "team"
      ? ("team" as const)
      : operatorSponsorMode === "showcase"
        ? ("sponsor-showcase" as const)
        : operatorSponsorMode === "parade"
          ? ("sponsor" as const)
          : operatorSponsorMode === "tournament"
            ? ("tournament" as const)
            : null;

  // 8-second BidWar Branding stinger triggered by isolated ribbonBrandSeq:
  // - Captures baseline on initial load / reconnect so refresh never replays stale stingers
  // - Restarts cleanly from Beat 1 when re-triggered (newer seq clears previous timer)
  // - Automatically clears after 8s and returns to previous/normal ribbon mode
  const [bidwarStingerKey, setBidwarStingerKey] = useState<string | null>(null);
  const ribbonBrandBaselineCapturedRef = useRef(false);
  const lastSeenRibbonBrandSeqRef = useRef(0);
  const bidwarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastForcedModeRef = useRef(forcedMode);

  const clearBidwarTimer = () => {
    if (bidwarTimerRef.current != null) {
      clearTimeout(bidwarTimerRef.current);
      bidwarTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!isStateReady) return;
    if (!ribbonBrandBaselineCapturedRef.current) {
      ribbonBrandBaselineCapturedRef.current = true;
      lastSeenRibbonBrandSeqRef.current = ribbonBrandSeq;
      return;
    }
    if (ribbonBrandSeq > lastSeenRibbonBrandSeqRef.current) {
      lastSeenRibbonBrandSeqRef.current = ribbonBrandSeq;
      clearBidwarTimer();
      const triggerKey = `bidwar:${ribbonBrandSeq}`;
      setBidwarStingerKey(triggerKey);
      bidwarTimerRef.current = setTimeout(() => {
        setBidwarStingerKey((current) => (current === triggerKey ? null : current));
        bidwarTimerRef.current = null;
      }, BIDWAR_BRANDING_DURATION_MS);
    }
  }, [isStateReady, ribbonBrandSeq]);

  useEffect(() => {
    return () => clearBidwarTimer();
  }, []);

  const previewEvent = useMemo(
    () =>
      buildPreviewEvent(
        search,
        teams,
        view.currentPlayer?.name ?? view.state.players[0]?.name,
        view.currentPlayer?.portrait ?? view.state.players[0]?.portrait ?? null,
      ),
    [search, teams, view.currentPlayer?.name, view.currentPlayer?.portrait, view.state.players],
  );

  const snapshot = useRibbonController({
    view,
    teams,
    sponsors,
    timing,
    eventVersion,
    previewEvent,
    forcedMode,
    selectedTeamId,
    ready: isStateReady,
  });

  // Newer operator forcedMode changes or persistent globalBranding immediately cancel any active 8s stinger.
  // Authoritative player outcomes/intros do NOT destroy the stinger if it was triggered concurrently;
  // effectiveSnapshot simply prioritizes snapshot.isEventActive above the stinger.
  useEffect(() => {
    const modeChanged = lastForcedModeRef.current !== forcedMode;
    lastForcedModeRef.current = forcedMode;
    if ((modeChanged || Boolean(globalBranding)) && bidwarStingerKey) {
      clearBidwarTimer();
      setBidwarStingerKey(null);
    }
  }, [forcedMode, globalBranding, bidwarStingerKey]);

  // Allow forcing TEAM_SPONSOR_SHOWCASE preview for QA/browser verification
  const previewStateParam = useMemo(
    () => new URLSearchParams(search).get("previewState"),
    [search],
  );
  const previewTeamIdx = useMemo(() => {
    const raw = parsePositiveInt(new URLSearchParams(search).get("teamIndex"));
    return raw != null ? raw - 1 : 0;
  }, [search]);
  const previewSponsorIdx = useMemo(() => {
    const raw = parsePositiveInt(new URLSearchParams(search).get("sponsorIndex"));
    return raw != null ? raw - 1 : 0;
  }, [search]);
  const previewShowcaseKind = useMemo(() => {
    const raw = new URLSearchParams(search).get("showcaseKind");
    if (raw === "sponsor-marquee") return "sponsor-marquee" as const;
    return raw === "sponsor" ? ("sponsor" as const) : ("team" as const);
  }, [search]);

  const previewBidwarPhase = useMemo<BidwarBrandingPhase | null>(() => {
    const raw = new URLSearchParams(search).get("bidwarPhase");
    if (raw === "logo" || raw === "tagline" || raw === "impact" || raw === "lockup") return raw;
    if (raw === "flash") return "impact";
    return null;
  }, [search]);

  const effectiveSnapshot = useMemo(() => {
    if (previewStateParam === "BIDWAR_BRANDING") {
      return {
        ...snapshot,
        activeState: "BIDWAR_BRANDING" as const,
        transitionKey: `preview:BIDWAR_BRANDING:${previewBidwarPhase ?? "auto"}`,
        isEventActive: false,
      };
    }
    if (snapshot.isEventActive) {
      return snapshot;
    }
    if (globalBranding) {
      return {
        ...snapshot,
        activeState: "GLOBAL_BRANDING" as const,
        globalBranding,
        transitionKey: `global:${globalBranding.kind}:${globalBranding.seq}`,
        isEventActive: false,
      };
    }
    if (bidwarStingerKey) {
      return {
        ...snapshot,
        activeState: "BIDWAR_BRANDING" as const,
        transitionKey: bidwarStingerKey,
        isEventActive: false,
      };
    }
    if (previewStateParam === "TEAM_SPONSOR_SHOWCASE" && (teams.length > 0 || sponsors.length > 0)) {
      const kind =
        previewShowcaseKind === "sponsor-marquee" && sponsors.length > 0
          ? ("sponsor-marquee" as const)
          : previewShowcaseKind === "sponsor" && sponsors.length > 0
            ? ("sponsor" as const)
            : teams.length > 0
              ? ("team" as const)
              : ("sponsor" as const);
      return {
        ...snapshot,
        activeState: "TEAM_SPONSOR_SHOWCASE" as const,
        showcaseKind: kind,
        teamIndex: teams.length > 0 ? previewTeamIdx % teams.length : 0,
        sponsorIndex: sponsors.length > 0 ? previewSponsorIdx % sponsors.length : 0,
        isEventActive: false,
      };
    }
    if (previewStateParam === "TOURNAMENT_BRANDING") {
      return {
        ...snapshot,
        activeState: "TOURNAMENT_BRANDING" as const,
        isEventActive: false,
      };
    }
    return snapshot;
  }, [bidwarStingerKey, globalBranding, previewBidwarPhase, previewSponsorIdx, previewShowcaseKind, previewStateParam, previewTeamIdx, snapshot, sponsors.length, teams.length]);

  const tournamentName = tournament?.name || view.tournament.name || "BIDWAR LIVE AUCTION";
  const tournamentLogoUrl = tournament?.logoUrl ?? view.tournament.logoUrl ?? null;
  const tournamentVenue =
    tournament?.auctionVenue || tournament?.venue || view.tournament.venue || null;

  const urlCalibrationPattern = useMemo(() => {
    const params = new URLSearchParams(search);
    const tp = params.get("testPattern");
    if (tp) return tp;
    const cal = params.get("calibrate");
    if (cal === "1" || cal === "true") return "white";
    return null;
  }, [search]);

  const calibrationPattern =
    calibrateOverride === true
      ? urlCalibrationPattern ?? "white"
      : calibrateOverride === false
        ? null
        : urlCalibrationPattern;

  const isCalibrating = Boolean(calibrationPattern);

  const updateUrlParams = (updates: Record<string, string | null>) => {
    if (typeof window === "undefined") return;
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(updates)) {
      if (v == null) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  };

  const toggleCalibrate = () => {
    const next = !isCalibrating;
    setCalibrateOverride(next);
    updateUrlParams({
      calibrate: next ? "1" : null,
      ...(next ? {} : { testPattern: null }),
    });
  };

  const handleChangeHardware = (patch: Partial<RibbonHardwareConfig>) => {
    setHardwareOverride((prev) => ({ ...prev, ...patch }));
    const urlUpdates: Record<string, string | null> = {};
    if (patch.mappingMode !== undefined) {
      urlUpdates.mapping = patch.mappingMode === "contain" ? null : patch.mappingMode;
    }
    if (patch.aspectRatio !== undefined) {
      urlUpdates.ratio = String(patch.aspectRatio);
    }
    if (patch.pixelWidth !== undefined) {
      urlUpdates.w = patch.pixelWidth ? String(patch.pixelWidth) : null;
    }
    if (patch.pixelHeight !== undefined) {
      urlUpdates.h = patch.pixelHeight ? String(patch.pixelHeight) : null;
    }
    if (Object.keys(urlUpdates).length > 0) {
      updateUrlParams(urlUpdates);
    }
  };

  const handleResetHardware = () => {
    setHardwareOverride({});
    setCalibrateOverride(false);
    updateUrlParams({
      mapping: null,
      ratio: null,
      size: null,
      w: null,
      h: null,
      calibrate: null,
      testPattern: null,
    });
  };

  return (
    <>
      <RibbonStage
        tournamentName={tournamentName}
        tournamentLogoUrl={tournamentLogoUrl}
        tournamentVenue={tournamentVenue}
        teams={teams}
        sponsors={sponsors}
        snapshot={effectiveSnapshot}
        theme={theme}
        hardware={hardware}
        bidwarPhase={previewStateParam === "BIDWAR_BRANDING" ? previewBidwarPhase : null}
        calibrationPattern={calibrationPattern}
      />

      <RibbonHardwareControls
        hardware={hardware}
        isCalibrating={isCalibrating}
        onChangeHardware={handleChangeHardware}
        onToggleCalibrate={toggleCalibrate}
        onReset={handleResetHardware}
      />
    </>
  );
}
