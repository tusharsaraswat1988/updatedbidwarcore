import type { Request } from "express";
import { db, tournamentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { isAuctionEnabled, isTournamentLicensed } from "@workspace/platform-core";
import { isTournamentOrganizer } from "../middleware/require-organizer";
import {
  DISPLAY_COOKIE_NAME,
  OWNER_COOKIE_NAME,
  verifyDisplaySessionJwt,
  verifyOwnerSessionJwt,
} from "./jwt";

export interface PublicAuctionVisibilityTournament {
  id?: number;
  organizerId?: number | null;
  auctionEnabled?: boolean | null;
  scoringEnabled?: boolean | null;
  licenseStatus?: string | null;
  adminLocked?: boolean | null;
  officialActivatedAt?: Date | string | null;
  status?: string | null;
  name?: string | null;
  featuresJson?: unknown;
}

const VISIBILITY_CACHE_TTL_MS = 1000;
const visibilityCache = new Map<number, { visible: boolean; cachedAt: number }>();

export function invalidatePublicAuctionVisibilityCache(tournamentId: number): void {
  visibilityCache.delete(tournamentId);
}

/**
 * Central policy deciding whether a tournament's auction state/events may be
 * viewed by unauthenticated public Fan Page visitors.
 *
 * Mirrors Fan Discovery eligibility:
 * - auction module enabled
 * - active license (licenseStatus === "active")
 * - not emergency admin-locked
 * - officially activated for live production (officialActivatedAt != null)
 * - not archived, private, or marked [test]/[dev]/[demo]
 *
 * Officially activated completed tournaments remain visible for archive mode.
 */
export function isTournamentAuctionPubliclyVisible(
  tournament: PublicAuctionVisibilityTournament | null | undefined,
): boolean {
  if (!tournament) return false;
  if (!isAuctionEnabled(tournament)) return false;
  if (!isTournamentLicensed(tournament)) return false;
  if (tournament.adminLocked) return false;
  if (!tournament.officialActivatedAt) return false;
  if (tournament.status === "archived") return false;
  const fj = tournament.featuresJson as Record<string, unknown> | null | undefined;
  if (fj?.visibility === "private") return false;
  if (tournament.name && /\[test\]|\[dev\]|\[demo\]/i.test(tournament.name)) return false;
  return true;
}

export async function isTournamentAuctionPubliclyVisibleById(
  tournamentId: number,
): Promise<boolean> {
  const cached = visibilityCache.get(tournamentId);
  if (cached && Date.now() - cached.cachedAt < VISIBILITY_CACHE_TTL_MS) {
    return cached.visible;
  }
  try {
    const [row] = await db
      .select({
        id: tournamentsTable.id,
        auctionEnabled: tournamentsTable.auctionEnabled,
        scoringEnabled: tournamentsTable.scoringEnabled,
        licenseStatus: tournamentsTable.licenseStatus,
        adminLocked: tournamentsTable.adminLocked,
        officialActivatedAt: tournamentsTable.officialActivatedAt,
        status: tournamentsTable.status,
        name: tournamentsTable.name,
        featuresJson: tournamentsTable.featuresJson,
      })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tournamentId));
    const visible = isTournamentAuctionPubliclyVisible(row);
    visibilityCache.set(tournamentId, { visible, cachedAt: Date.now() });
    return visible;
  } catch {
    return false;
  }
}

/**
 * Checks whether the request carries a valid owner session JWT for any team
 * in the specified tournament (used so team owners can still participate in
 * authorized pre-activation rehearsals).
 */
export function hasAuthorizedTournamentOwnerSession(
  req: Request,
  tournamentId: number,
): boolean {
  const token = req.cookies?.[OWNER_COOKIE_NAME];
  if (typeof token !== "string" || token.length === 0) return false;
  const claims = verifyOwnerSessionJwt(token);
  if (!claims) return false;
  if (claims.tournamentId === tournamentId) return true;
  if (claims.teams && typeof claims.teams === "object") {
    const prefix = `${tournamentId}:`;
    return Object.keys(claims.teams).some((key) => key.startsWith(prefix));
  }
  return false;
}

/**
 * Checks whether the request carries a valid code-verified display session JWT
 * for the specified tournament (used by venue LED / side screens without
 * organizer login).
 */
export function hasAuthorizedTournamentDisplaySession(
  req: Request,
  tournamentId: number,
): boolean {
  const token = req.cookies?.[DISPLAY_COOKIE_NAME];
  if (typeof token !== "string" || token.length === 0) return false;
  const claims = verifyDisplaySessionJwt(token);
  if (!claims) return false;
  return claims.tournaments?.[String(tournamentId)] === true;
}

/**
 * Authorized operational callers (tournament organizer, admin, verified team
 * owner, or code-verified venue display) may continue to view pre-activation
 * practice/rehearsal auction state.
 */
export function canViewUnactivatedAuctionState(
  req: Request,
  tournament: PublicAuctionVisibilityTournament | null | undefined,
): boolean {
  if (!tournament || typeof tournament.id !== "number") return false;
  if (isTournamentOrganizer(req, tournament.id, tournament.organizerId)) {
    return true;
  }
  if (hasAuthorizedTournamentOwnerSession(req, tournament.id)) {
    return true;
  }
  return hasAuthorizedTournamentDisplaySession(req, tournament.id);
}

/**
 * Intentionally empty, non-live public snapshot returned to unauthorized
 * viewers prior to official live activation. Zero rehearsal counters, players,
 * bids, outcomes, or purse changes are exposed.
 */
export function buildPublicGatedAuctionState(tournamentId: number) {
  return {
    tournamentId,
    status: "idle" as const,
    revision: 0,
    publicVisibilityGated: true,
    awaitingOfficialActivation: true,
    currentPlayer: null,
    currentBid: null,
    currentBidTeamId: null,
    currentBidTeamName: null,
    currentBidTeamColor: null,
    currentBidTeamLogoUrl: null,
    bidIncrement: 0,
    timerSeconds: 0,
    bidTimerSeconds: 0,
    timerEndsAt: null,
    timerType: null,
    manualBiddingStage: null,
    mainRoundExhausted: false,
    allPlayersSold: false,
    lastAction: null,
    outcome: null,
    soldPlayersCount: 0,
    unsoldPlayersCount: 0,
    remainingPlayersCount: 0,
    fortuneWheelActive: false,
    wheelSpinning: false,
    wheelItems: [],
    wheelWinner: null,
    teamPurseViewActive: false,
    displayOverlay: null,
    lastSoldPlayer: null,
    lastPurseBooster: null,
    ledPurseToast: null,
    ledPurseBoosterOverlay: null,
    pausedTimeRemaining: null,
    teamPurses: [],
    lastAuctionActivityAt: null,
    presentationContext: null,
    randomPlayerReveal: null,
  };
}

/**
 * Strip rehearsal auction outcomes from public player list before official
 * live activation so sold/unsold status and soldPrice cannot leak.
 */
export function sanitizePreActivationPublicPlayers<T extends Record<string, any>>(
  players: T[],
): T[] {
  return players.map((player) => ({
    ...player,
    status:
      player.status === "sold" || player.status === "unsold"
        ? "available"
        : player.status,
    soldPrice: null,
    soldToTeamId: null,
    soldAt: null,
    isRetained: false,
  }));
}

/**
 * Strip rehearsal purse/squad-count mutations from public team list before
 * official live activation.
 */
export function sanitizePreActivationPublicTeams<T extends Record<string, any>>(
  teams: T[],
): T[] {
  return teams.map((team) => ({
    ...team,
    purseRemaining:
      typeof team.totalPurse === "number"
        ? team.totalPurse
        : typeof team.basePurse === "number"
          ? team.basePurse
          : 0,
    playersCount: 0,
  }));
}
