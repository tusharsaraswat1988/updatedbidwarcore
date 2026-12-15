import { useEffect, useMemo } from "react";
import {
  useGetAuctionState,
  useGetTournament,
  useListTeams,
  getGetAuctionStateQueryKey,
  getGetTournamentQueryKey,
  getListTeamsQueryKey,
} from "@workspace/api-client-react";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useLedView } from "@/lib/led-view/use-led-view";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { readSponsorPresentationMode } from "@/lib/presentation-context";
import {
  DEFAULT_RIBBON_HARDWARE_CONFIG,
  DEFAULT_RIBBON_TIMING_CONFIG,
  type RibbonEvent,
  type RibbonHardwareConfig,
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

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function parseHardwareFromSearch(search: string): RibbonHardwareConfig {
  const params = new URLSearchParams(search);
  const pixelWidth = parsePositiveInt(params.get("w") ?? params.get("width"));
  const pixelHeight = parsePositiveInt(params.get("h") ?? params.get("height"));
  const ratioRaw = params.get("ratio");
  let aspectRatio = DEFAULT_RIBBON_HARDWARE_CONFIG.aspectRatio;
  if (ratioRaw) {
    const parsed = Number.parseFloat(ratioRaw);
    if (Number.isFinite(parsed) && parsed >= 2 && parsed <= 40) {
      aspectRatio = parsed;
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

  const { connectionStatus } = useAuctionSocket(tournamentId);
  const view = useLedView(tournamentId, connectionStatus);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
  });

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
  const hardware = useMemo(() => parseHardwareFromSearch(search), [search]);
  const timing = useMemo(() => parseTimingFromSearch(search), [search]);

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

  // Preload tournament, team, sponsor, and active player images for flicker-free LED transitions
  useEffect(() => {
    preloadRibbonImages([
      tournament?.logoUrl,
      view.currentPlayer?.portrait,
      ...teams.map((t) => t.logoUrl),
      ...teams.map((t) => t.sponsorLogoUrl),
      ...sponsors.map((s) => s.logoUrl),
    ]);
  }, [tournament?.logoUrl, view.currentPlayer?.portrait, teams, sponsors]);

  const rawEventVersion = (auctionState as { eventVersion?: unknown } | undefined)?.eventVersion;
  const eventVersion = typeof rawEventVersion === "number" ? rawEventVersion : 0;

  const rawSponsorMode = (
    auctionState as { presentationContext?: { sponsorMode?: unknown } } | undefined
  )?.presentationContext?.sponsorMode;
  const operatorSponsorMode = readSponsorPresentationMode(rawSponsorMode);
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
  });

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

  const effectiveSnapshot = useMemo(() => {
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
  }, [previewStateParam, previewTeamIdx, snapshot, teams.length]);

  const tournamentName = tournament?.name || view.tournament.name || "BIDWAR LIVE AUCTION";
  const tournamentLogoUrl = tournament?.logoUrl ?? view.tournament.logoUrl ?? null;
  const tournamentVenue =
    tournament?.auctionVenue || tournament?.venue || view.tournament.venue || null;

  return (
    <RibbonStage
      tournamentName={tournamentName}
      tournamentLogoUrl={tournamentLogoUrl}
      tournamentVenue={tournamentVenue}
      teams={teams}
      sponsors={sponsors}
      snapshot={effectiveSnapshot}
      theme={theme}
      hardware={hardware}
    />
  );
}
