import {
  scoringAppPath,
  sportsMissionControlAppPath,
  sportsMissionControlPath,
} from "@workspace/api-base/scoring-urls";
import { isAuctionEnabled, isScoringEnabled } from "@workspace/platform-core";

export { sportsMissionControlAppPath, sportsMissionControlPath };

/** Relative path to the live auction operator room for a tournament. */
export function auctionRoomPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/auction`;
}

/** Clear practice data page — optional `from` records where the user came from. */
export function auctionResetPath(tournamentId: number, from?: string | null): string {
  const base = `/tournament/${tournamentId}/reset`;
  if (!from?.startsWith("/") || from.startsWith("//")) return base;
  return `${base}?from=${encodeURIComponent(from)}`;
}

/** Safe return target after leaving the reset page. */
export function resolveReturnPath(from: string | null | undefined, tournamentId: number): string {
  if (from?.startsWith("/") && !from.startsWith("//") && !from.includes("/reset")) {
    return from.split("?")[0] ?? from;
  }
  return setupAreaPath(tournamentId);
}

/** Short label for the reset page back button. */
export function returnPathBackLabel(path: string): string {
  if (path.includes("/settings")) return "Back to Settings";
  if (path.includes("/auction-overview") || path.includes("/overview")) {
    return "Back to Auction Overview";
  }
  if (path.includes("/auction")) return "Back to Auction Room";
  if (/^\/tournament\/\d+\/?$/.test(path.replace(/\?.*$/, ""))) {
    return "Back to Auction Overview";
  }
  if (path.includes("/mission-control")) {
    return "Back to Tournament Dashboard";
  }
  if (path.includes("/links")) return "Back to Links";
  if (path.includes("/reports")) return "Back to Reports";
  if (path.includes("/teams")) return "Back to Teams";
  if (path.includes("/players")) return "Back to Players";
  if (path.includes("/categories")) return "Back to Categories";
  if (path.includes("/reset")) return "Back to Auction Overview";
  return "Back to Auction Overview";
}

/**
 * Open the auction room in a new browser tab (dedicated operator surface).
 * Omits noopener so the auction tab can focus the setup tab via window.opener.
 */
export function openAuctionRoom(tournamentId: number): void {
  window.open(auctionRoomPath(tournamentId), "_blank");
}

/**
 * Legacy compatibility URL for `/tournament/:id` (redirects to module landing).
 */
export function tournamentHomePath(tournamentId: number): string {
  return `/tournament/${tournamentId}`;
}

/** Platform-relative entry into the independent Sports Scoring shell. */
export function resolveScoringEntryPath(tournamentId: number, sport?: string | null): string {
  const s = (sport || "").toLowerCase();
  if (s.includes("badminton")) return `/tournament/${tournamentId}/badminton`;
  if (s.includes("cricket")) return `/tournament/${tournamentId}/score`;
  return `/tournament/${tournamentId}/mission-control`;
}

type TournamentModuleFlags = {
  auctionEnabled?: boolean | null;
  scoringEnabled?: boolean | null;
  sport?: string | null;
};

/** Default organizer landing after auth, creation, or legacy `/tournament/:id` URLs. */
export function resolveTournamentOrganizerLandingPath(
  tournamentId: number,
  tournament: TournamentModuleFlags | null | undefined,
): string {
  if (tournament && isAuctionEnabled(tournament)) {
    return auctionOverviewPath(tournamentId);
  }
  if (tournament && isScoringEnabled(tournament)) {
    return resolveScoringEntryPath(tournamentId, tournament.sport);
  }
  return `/tournament/${tournamentId}/settings`;
}

/**
 * Auction Overview — Dedicated Auction workspace overview.
 * Canonical path: `/tournament/${tournamentId}/auction-overview`
 */
export function auctionOverviewPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/auction-overview`;
}

/**
 * @deprecated Prefer `auctionOverviewPath` for Auction, or `sportsMissionControlAppPath` for Sports.
 * Resolves to Auction Overview — Sports Mission Control lives under the Sports product host.
 */
export function tournamentMissionControlPath(tournamentId: number): string {
  return auctionOverviewPath(tournamentId);
}

/** @alias auctionOverviewPath — historical name used by auction operator return. */
export function setupAreaPath(tournamentId: number): string {
  return auctionOverviewPath(tournamentId);
}

/** LED big-screen display path (optional auction code for public gate). */
export function displayScreenPath(
  tournamentId: number,
  auctionCode?: string | null,
): string {
  const base = `/tournament/${tournamentId}/display`;
  if (!auctionCode?.trim()) return base;
  return `${base}?code=${encodeURIComponent(auctionCode.trim())}`;
}

export type SideLedPanelMode = "sponsors" | "player";

/** Side LED panel — sponsors carousel or live player profile (ignores operator overlays). */
export function sideDisplayPath(
  tournamentId: number,
  panel: SideLedPanelMode = "player",
  auctionCode?: string | null,
): string {
  const params = new URLSearchParams({ panel });
  if (auctionCode?.trim()) {
    params.set("code", auctionCode.trim());
  }
  return `/tournament/${tournamentId}/side-display?${params.toString()}`;
}

/** Automated Stage Ribbon LED display path (ultra-wide 13:1 stage fascia, opens directly). */
export function ribbonDisplayPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/ribbon-led`;
}

/** Public live auction viewer — shareable, no auction code required. */
export function liveViewerPath(tournamentId: number): string {
  return `/live/${tournamentId}`;
}

/** @deprecated Use liveViewerPath — kept for backward-compatible bookmarks. */
export function legacyLiveViewerPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/liveviewer`;
}

/** Broadcast Overlay path (browser-source for streaming). */
export function obsOverlayPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/obs/v2`;
}

/** @alias obsOverlayPath */
export const broadcastOverlayPath = obsOverlayPath;

/** Mobile cricket scorer (organizer) — external scoring app. */
export function scoringPath(tournamentId: number): string {
  return scoringAppPath(`/tournament/${tournamentId}/score`);
}

/** Cricket tournament dashboard (organizer day-ops). */
export function cricketDashboardAppPath(tournamentId: number): string {
  return scoringAppPath(`/tournament/${tournamentId}/score/dashboard`);
}

/** Tournament schedule generator (organizer) — external scoring app. */
export function scoringSchedulePath(tournamentId: number): string {
  return scoringAppPath(`/tournament/${tournamentId}/score/schedule`);
}

/** Cricket standings (organizer). */
export function cricketStandingsAppPath(tournamentId: number): string {
  return scoringAppPath(`/tournament/${tournamentId}/score/standings`);
}

/** Cricket statistics (organizer). */
export function cricketStatsAppPath(tournamentId: number): string {
  return scoringAppPath(`/tournament/${tournamentId}/score/stats`);
}

/** In-app fan paths (scoring-app wouter base already applied). */
export function cricketFanHomePath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket`;
}

export function cricketFanMatchesPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/matches`;
}

export function cricketFanStandingsPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/standings`;
}

export function cricketFanTeamsPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/teams`;
}

export function cricketFanPlayersPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/players`;
}

export function cricketFanStatisticsPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/statistics`;
}

export function cricketFanSponsorsPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/sponsors`;
}

export function cricketFanMatchPath(tournamentId: number, matchId: number): string {
  return `/tournament/${tournamentId}/cricket/match/${matchId}`;
}

export function cricketFanPlayerPath(tournamentId: number, playerId: number): string {
  return `/tournament/${tournamentId}/cricket/player/${playerId}`;
}

export function cricketFanTeamPath(
  tournamentId: number,
  teamId: number,
  drawId?: number | null,
): string {
  const path = `/tournament/${tournamentId}/cricket/team/${teamId}`;
  return drawId != null ? `${path}?drawId=${drawId}` : path;
}

/** Public cricket tournament page (fans) — external scoring app. */
export function cricketPublicPath(tournamentId: number): string {
  return scoringAppPath(cricketFanHomePath(tournamentId));
}

/** Public full scorecard for a completed match. */
export function cricketMatchPublicPath(tournamentId: number, matchId: number): string {
  return scoringAppPath(cricketFanMatchPath(tournamentId, matchId));
}

/** Public tournament player profile. */
export function cricketPlayerPublicPath(tournamentId: number, playerId: number): string {
  return scoringAppPath(cricketFanPlayerPath(tournamentId, playerId));
}

/** Public tournament team profile. */
export function cricketTeamPublicPath(
  tournamentId: number,
  teamId: number,
  drawId?: number | null,
): string {
  return scoringAppPath(cricketFanTeamPath(tournamentId, teamId, drawId));
}

/** Global cricket player career profile. */
export function globalCricketPlayerPath(globalPlayerId: string): string {
  return scoringAppPath(`/player/${globalPlayerId}`);
}

/** Global cricket career leaderboards. */
export function globalCricketLeaderboardsPath(): string {
  return scoringAppPath("/cricket/leaderboards");
}

/** LED cricket scoreboard (public, optional auction code) — external scoring app. */
export function scoreDisplayPath(
  tournamentId: number,
  auctionCode?: string | null,
): string {
  const base = scoringAppPath(`/tournament/${tournamentId}/score-display`);
  if (!auctionCode?.trim()) return base;
  return `${base}?code=${encodeURIComponent(auctionCode.trim())}`;
}

/** In-app Cricket OBS path (tournament live follow). */
export function cricketObsLiveAppPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/live`;
}

/** In-app Cricket OBS path (match pin). */
export function cricketObsMatchAppPath(tournamentId: number, matchId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/${matchId}`;
}

/** Absolute Cricket OBS Browser Source URL (scoring-app + optional code). */
export function cricketObsLivePath(
  tournamentId: number,
  auctionCode?: string | null,
): string {
  const base = scoringAppPath(cricketObsLiveAppPath(tournamentId));
  if (!auctionCode?.trim()) return base;
  return `${base}?code=${encodeURIComponent(auctionCode.trim())}`;
}

/** Absolute match-pinned Cricket OBS URL. */
export function cricketObsMatchPath(
  tournamentId: number,
  matchId: number,
  auctionCode?: string | null,
): string {
  const base = scoringAppPath(cricketObsMatchAppPath(tournamentId, matchId));
  if (!auctionCode?.trim()) return base;
  return `${base}?code=${encodeURIComponent(auctionCode.trim())}`;
}

export function openCricketObsLive(
  tournamentId: number,
  auctionCode?: string | null,
): void {
  window.open(cricketObsLivePath(tournamentId, auctionCode), "_blank", "noopener,noreferrer");
}

export function openScoreDisplay(
  tournamentId: number,
  auctionCode?: string | null,
): void {
  window.open(
    scoreDisplayPath(tournamentId, auctionCode),
    "_blank",
    "noopener,noreferrer",
  );
}

/** In-app Cricket OBS V2 Broadcast Overlay path (transparent 1920x1080). */
export function cricketObsV2Path(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/v2`;
}

/** In-app Cricket OBS V2 Broadcast Preview path. */
export function cricketObsV2PreviewPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/v2/preview`;
}

/** In-app Cricket OBS V2 Test Control path (QA only). */
export function cricketObsV2ControlPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/v2/control`;
}

export function openCricketObsV2(tournamentId: number): void {
  window.open(cricketObsV2Path(tournamentId), "_blank", "noopener,noreferrer");
}

export function openCricketObsV2Preview(tournamentId: number): void {
  window.open(cricketObsV2PreviewPath(tournamentId), "_blank", "noopener,noreferrer");
}

/** In-app Cricket OBS V3 Royal Wedding Broadcast Overlay path (transparent 1920x1080). */
export function cricketObsWeddingPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/wedding`;
}

/** In-app Cricket OBS V3 Royal Wedding Broadcast Preview path. */
export function cricketObsWeddingPreviewPath(tournamentId: number): string {
  return `/tournament/${tournamentId}/cricket/obs/wedding/preview`;
}

export function openCricketObsWedding(tournamentId: number): void {
  window.open(cricketObsWeddingPath(tournamentId), "_blank", "noopener,noreferrer");
}

export function openCricketObsWeddingPreview(tournamentId: number): void {
  window.open(cricketObsWeddingPreviewPath(tournamentId), "_blank", "noopener,noreferrer");
}

/** Open setup in the opener tab when launched from Setup; otherwise new tab. */
export function openSetupArea(tournamentId: number): void {
  const path = setupAreaPath(tournamentId);
  if (window.opener && !window.opener.closed) {
    window.opener.location.href = path;
    window.opener.focus();
    return;
  }
  window.open(path, "_blank", "noopener,noreferrer");
}

export function openDisplayScreen(
  tournamentId: number,
  auctionCode?: string | null,
): void {
  window.open(
    displayScreenPath(tournamentId, auctionCode),
    "_blank",
    "noopener,noreferrer",
  );
}

export function openSideDisplayScreen(
  tournamentId: number,
  panel: SideLedPanelMode = "player",
  auctionCode?: string | null,
): void {
  window.open(
    sideDisplayPath(tournamentId, panel, auctionCode),
    "_blank",
    "noopener,noreferrer",
  );
}

export function openObsOverlay(tournamentId: number): void {
  window.open(obsOverlayPath(tournamentId), "_blank", "noopener,noreferrer");
}

/** @alias openObsOverlay */
export const openBroadcastOverlay = openObsOverlay;
