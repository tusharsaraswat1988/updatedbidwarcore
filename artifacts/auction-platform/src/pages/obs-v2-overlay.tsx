import { useEffect, useMemo } from "react";
import { useRoute } from "wouter";
import {
  useGetAuctionState,
  getGetAuctionStateQueryKey,
  useGetTournament,
  getGetTournamentQueryKey,
  useGetTeamPurses,
  getGetTeamPursesQueryKey,
  useListPlayers,
  getListPlayersQueryKey,
} from "@workspace/api-client-react";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useAutoDisplaySession } from "@/hooks/use-auto-display-session";
import { useAuctionConnectionState } from "@/hooks/use-auction-connection-state";
import { sseAwareRefetchInterval } from "@/lib/sse-polling";
import { useAuctionUnit } from "@/hooks/use-auction-unit";
import { getSponsorsByPriority, parseSponsorLogos } from "@/lib/sponsor-logo";
import { BROADCAST_OVERLAY_HEIGHT } from "@/lib/broadcast-overlay";
import {
  resolveBroadcastSettings,
  useObsBrowserSource,
} from "@/components/broadcast";
import { BroadcastLabLayout } from "@/components/broadcast/broadcast-lab-layout";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { resolveTournamentAudioSettings } from "@/lib/tournament-audio-settings";

/**
 * Broadcast Overlay — polished lower-thirds (Top5 strip, 6-team pages, bid pop).
 * Routes: `/obs/v2` (and legacy `/obs/lab` alias). `/obs` redirects here.
 */
export default function ObsV2Overlay() {
  const [, v2Params] = useRoute("/tournament/:id/obs/v2");
  const [, labParams] = useRoute("/tournament/:id/obs/lab");
  const tournamentId = parseInt(v2Params?.id || labParams?.id || "0");
  const isObsMode = useObsBrowserSource();

  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const settings = useMemo(
    () => resolveBroadcastSettings(tournamentId),
    [tournamentId],
  );

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById("root");
    const prev = {
      htmlBg: html.style.background,
      bodyBg: body.style.background,
      rootBg: root?.style.background ?? "",
      rootMinH: root?.style.minHeight ?? "",
      htmlMinH: html.style.minHeight,
      bodyMinH: body.style.minHeight,
      bodyOverflow: body.style.overflow,
    };

    html.style.background = "transparent";
    body.style.background = "transparent";
    body.style.overflow = "hidden";
    html.style.minHeight = "0";
    body.style.minHeight = "0";
    if (root) {
      root.style.background = "transparent";
      root.style.minHeight = `${BROADCAST_OVERLAY_HEIGHT}px`;
    }

    return () => {
      html.style.background = prev.htmlBg;
      body.style.background = prev.bodyBg;
      body.style.overflow = prev.bodyOverflow;
      html.style.minHeight = prev.htmlMinH;
      body.style.minHeight = prev.bodyMinH;
      if (root) {
        root.style.background = prev.rootBg;
        root.style.minHeight = prev.rootMinH;
      }
    };
  }, []);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
  });

  const effectiveSettings = useMemo(() => {
    const searchTheme =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("theme")
        : null;
    if (
      searchTheme === "premium-dark" ||
      searchTheme === "gold" ||
      searchTheme === "crimson" ||
      searchTheme === "ipl-style"
    ) {
      return { ...settings, theme: searchTheme };
    }
    const tFeatures = (tournament as any)?.features ?? (tournament as any)?.featuresJson;
    const savedObsTheme = tFeatures?.obsTheme;
    if (
      savedObsTheme === "premium-dark" ||
      savedObsTheme === "gold" ||
      savedObsTheme === "crimson" ||
      savedObsTheme === "ipl-style"
    ) {
      return { ...settings, theme: savedObsTheme };
    }
    return settings;
  }, [settings, tournament]);

  const isAuctionDisabled = tournament && tournament.auctionEnabled === false;
  const isInvalidModuleState = tournament && tournament.auctionEnabled === false && tournament.scoringEnabled === false;

  const { sessionKey: displaySessionKey } = useAutoDisplaySession(tournamentId, {
    auctionCode: tournament?.auctionCode,
    tournamentLoaded: Boolean(tournament),
    enabled: !!tournamentId && !isAuctionDisabled,
  });

  const { connectionStatus } = useAuctionSocket(tournamentId, {
    enabled: !!tournamentId && !isAuctionDisabled,
    sessionKey: displaySessionKey,
  });

  const { data: state } = useGetAuctionState(tournamentId, {
    query: {
      queryKey: getGetAuctionStateQueryKey(tournamentId),
      enabled: !!tournamentId && !isAuctionDisabled,
      refetchInterval: isAuctionDisabled ? false : sseAwareRefetchInterval(connectionStatus, 10000),
    },
  });

  const lastActivityAt =
    typeof (state as unknown as { lastAuctionActivityAt?: string })?.lastAuctionActivityAt === "string"
      ? (state as unknown as { lastAuctionActivityAt?: string }).lastAuctionActivityAt!
      : null;
  const feed = useAuctionConnectionState(connectionStatus, tournamentId, lastActivityAt);
  const isStaleFeed = feed.state === "disconnected" || feed.state === "reconnecting";

  const embeddedPurses = state?.teamPurses;
  const { data: teamPursesFromQuery } = useGetTeamPurses(tournamentId, {
    query: {
      queryKey: getGetTeamPursesQueryKey(tournamentId),
      enabled: !!tournamentId && !isAuctionDisabled && !embeddedPurses?.length,
      refetchInterval: isAuctionDisabled ? false : sseAwareRefetchInterval(connectionStatus, 30000),
      staleTime: 15000,
    },
  });
  const teamPurses = embeddedPurses ?? teamPursesFromQuery;

  const { data: players } = useListPlayers(tournamentId, {
    query: {
      queryKey: getListPlayersQueryKey(tournamentId),
      enabled: !!tournamentId && !isAuctionDisabled,
      refetchInterval: isAuctionDisabled ? false : sseAwareRefetchInterval(connectionStatus, 15000),
      staleTime: 10000,
    },
  });

  const { unit, formatAmount } = useAuctionUnit(tournament);

  const sponsorLogos = useMemo(
    () => getSponsorsByPriority(parseSponsorLogos(tournament?.sponsorLogos)),
    [tournament?.sponsorLogos],
  );

  const auctionStartsAt = useMemo(() => {
    if (!tournament?.auctionDate) return null;
    const time = tournament.auctionTime ?? "00:00";
    return `${tournament.auctionDate}T${time}:00`;
  }, [tournament?.auctionDate, tournament?.auctionTime]);

  const audioSettings = useMemo(
    () => resolveTournamentAudioSettings(tournament as any),
    [tournament],
  );

  if (!tournamentId) return null;

  if (isInvalidModuleState || isAuctionDisabled) {
    if (isObsMode) {
      return <div style={{ width: "100%", height: "100%", background: "transparent" }} />;
    }
    return (
      <div className="flex items-center justify-center min-h-[160px] text-white/50 text-sm font-medium bg-black/40 rounded-xl border border-white/10 m-4 p-6">
        Auction module is not enabled for this tournament
      </div>
    );
  }

  return (
    <BroadcastLabLayout
      tournamentId={tournamentId}
      tournamentName={tournament?.name ?? null}
      tournamentLogoUrl={tournament?.logoUrl ?? null}
      auctionStartsAt={auctionStartsAt}
      sponsorLogos={sponsorLogos}
      state={state}
      teamPurses={teamPurses}
      soldPlayers={players}
      settings={effectiveSettings}
      isObsMode={isObsMode}
      formatAmount={formatAmount}
      auctionUnit={unit}
      feedState={feed.state}
      secondsSinceLastActivity={feed.secondsSinceLastActivity}
      isStaleFeed={isStaleFeed}
      features={(tournament as any)?.featuresJson ?? (tournament as any)?.features}
      audioSettings={audioSettings}
      bannerUrl={(tournament as { mainBannerUrl?: string | null } | undefined)?.mainBannerUrl ?? null}
      bannerFit={(tournament as { mainBannerFit?: string | null } | undefined)?.mainBannerFit ?? null}
    />
  );
}
