import { Router } from "express";
import { isTournamentOrganizer, requireTournamentOrganizer } from "../middleware/require-organizer";
import { requireAuctionModule, assertAuctionModule } from "../middleware/require-module";
import { serializePlayerWithSpecifications } from "../lib/player-spec-response";
import { requireTeamInTournament } from "../lib/team-tournament-guard";
import { db } from "@workspace/db";
import { cheerLimiter } from "../lib/rate-limiters";
import { validateExportToken } from "../lib/export-token";
// NOTE: Auction operations are intentionally not rate-limited to support
// rapid bidding (2-3 req/sec per player) and polling (every 1s on 4+ screens).
import {
  auctionSessionsTable,
  playersTable,
  teamsTable,
  bidsTable,
  auctionBidEventsTable,
  auctionPlayerEventsTable,
  auctionTimerEventsTable,
  tournamentsTable,
  categoriesTable,
  organizersTable,
  purseBoostersTable,
  bidIdempotencyKeysTable,
  auctionManualBidEntriesTable,
} from "@workspace/db";
import { eq, and, asc, desc, inArray, notInArray, sql, isNull } from "drizzle-orm";
import { z } from "zod";
import { addSseClient, removeSseClient, getSseClientCount } from "../lib/broadcast";
import { logger } from "../lib/logger";
import {
  emitAuctionStateEvent,
  emitBidEvent,
  emitManualBidEvent,
  emitSoldEvent,
  type BidDeltaFields,
  type ManualBidCommittedEntry,
  type ManualBidDeltaFields,
  type SoldDeltaFields,
} from "../lib/auction-broadcast";
import {
  buildPublicGatedAuctionState,
  canViewUnactivatedAuctionState,
  invalidatePublicAuctionVisibilityCache,
  isTournamentAuctionPubliclyVisible,
  isTournamentAuctionPubliclyVisibleById,
} from "../lib/public-auction-visibility";
import {
  applyRememberedLedOverlayPatch,
  ledOverlaySessionPatch,
  liveAuctionSessionWrite,
  overlayModeFromPresentationContext,
  parsePersistedPresentationContext,
  presentationContextAfterLedOverlay,
  rememberLedOverlayPatch,
  type LedOverlaySessionPatch,
} from "../lib/led-overlay-patch";
import { commitPresentationContext, presentationWriteFailure } from "../lib/presentation-context-write";
import {
  clearRandomPlayerReveal,
  getRandomPlayerReveal,
  recordRandomPlayerReveal,
} from "../lib/random-player-reveal";
import {
  EVENT_BUFFER_MAX,
  formatSseFrame,
  getCurrentEventVersion,
  getEventsAfter,
  getLastAuctionActivityAt,
  publishAuctionEvent,
} from "../lib/auction-events";
import { computeTeamPurseProtection } from "../lib/purse-protection";
import { formatPurseProtectionBidError } from "@workspace/api-base/purse-protection";
import { notifyPlayerSold } from "../lib/whatsapp";
import { enqueuePlayerSoldEmailAsync } from "../lib/communication/player-sold-email-service.js";
import { isNameClean } from "../lib/name-filter";
import { CHEER_DEFAULT_PRESETS } from "../lib/cheer-constants";
import { getAdminPassword, getPublicOrigin, getRuntimeConfig } from "../lib/runtime-env";
import { scheduleGoogleSheetSync } from "../lib/google-sheets-sync-queue.js";

function afterPlayerDataChanged(tournamentId: number, log?: import("pino").Logger) {
  scheduleGoogleSheetSync(tournamentId, log);
}

function bumpTournamentInsights(tournamentId: number) {
  invalidateTournamentInsightsCache(tournamentId);
}
import {
  logBidEvent,
  logPlayerAuctionStart,
  logPlayerAuctionEnd,
  logTimerEvent,
  logManualSellBoundaryEvents,
} from "../lib/auction-logger";
import { computeInferredContenderCount } from "../lib/auction-contenders";
import { randomUUID } from "node:crypto";
import { validateBidAmount, validateManualFloorBid } from "@workspace/api-base/auction-bid";
import { TRIAL_AUCTION_ELIGIBLE_TEAM_LIMIT, isAuctionLicenseActive } from "@workspace/api-base";
import { assertTeamAllowedInTrialAuction } from "../lib/auction-trial";
import {
  rejectIfAuctionCleanupInProgress,
  tryBeginAuctionCleanup,
} from "../lib/auction-cleanup-lock";
import {
  getOrCreateSessionInTx,
  bumpAuctionRevisionInTx,
  lockAuctionMutation,
} from "../lib/auction-mutation-lock";
import { planPracticeReset } from "../lib/auction-demo-reset-plan";
import {
  parseReAuctionStrategy,
  parseReAuctionStrategyFromRequest,
  resolveOpeningBid,
  resolveSinglePlayerReAuctionBid,
  serializeReAuctionStrategy,
  validateFixedReAuctionAmount,
} from "@workspace/api-base/re-auction-strategy";
import {
  pickRandomPlayerFromPool,
  pickSequentialPlayerFromPool,
  removePlayerFromFairQueue,
} from "@workspace/api-base/auction-player-selection";
import {
  tournamentToReadinessInput,
  validateAuctionReadiness,
  type AuctionReadinessMode,
} from "@workspace/api-base/auction-readiness";
import { evaluateVenueAuctionGuard } from "@workspace/api-base/venue-auction-guard";
import { parseLedPurseBoosterOverlay } from "@workspace/api-base";
import { auditLog } from "../lib/audit-service";
import { invalidateIntelCacheForTournament } from "../lib/intelligence-cache";
import { invalidateTournamentInsightsCache } from "../lib/tournament-insights";
import { parseAuditReason, defaultManualSellReason, resolveAuditReasonWithDefault } from "../lib/audit-reason";
import {
  onAuctionPlayerSoldAsync,
} from "../lib/master-sports/sync";
import {
  handoffAuctionParticipantsToSports,
  handoffAuctionParticipantsToSportsAsync,
} from "../lib/master-sports/cricket-roster";
import { snapshotPlayer, snapshotTeam } from "../lib/audit-snapshots";
import {
  acquireOperatorLock,
  forceAcquireOperatorLock,
  heartbeatOperatorLock,
  releaseOperatorLock,
} from "../lib/operator-lock";
import { buildTeamPurseSnapshot } from "../lib/team-purse-snapshot";
import { compactAuctionStateForSse } from "../lib/auction-sse-payload";
import {
  clearAllAuctionBuildCaches,
  createBuildTimings,
  formatAuctionStateFlamegraph,
  getBuildCacheInvalidationSeq,
  getCachedRoster,
  getCachedStatic,
  invalidateAuctionBuildCache,
  setCachedRoster,
  setCachedStatic,
  type AuctionBuildCacheScope,
  type AuctionStateBuildTimings,
  type CachedRosterPlayer,
  type CachedTeamRow,
  type CachedTournamentSettings,
} from "../lib/auction-state-build-cache";
import { registerAuctionCacheInvalidator } from "../lib/auction-events";
import { registerRedisReconnectHook } from "../lib/redis";
import { getActiveBoosterTotalsForTeams } from "../lib/purse-capacity";

const router = Router();

const operatorLockBodySchema = z.object({
  tabId: z.string().min(8).max(128),
});

function operatorOwnerId(req: import("express").Request): string {
  const u = req.jwtUser;
  if (!u) return "anonymous";
  if (u.isAdmin) return "admin";
  if (u.organizerAccountId) return `org:${u.organizerAccountId}`;
  return "organizer";
}

const WHEEL_SPIN_DURATION_MS = 5000;
const wheelSpinStopTimers = new Map<number, ReturnType<typeof setTimeout>>();

function clearWheelSpinStop(tournamentId: number) {
  const timer = wheelSpinStopTimers.get(tournamentId);
  if (timer) {
    clearTimeout(timer);
    wheelSpinStopTimers.delete(tournamentId);
  }
}

function scheduleWheelSpinStop(tournamentId: number) {
  clearWheelSpinStop(tournamentId);
  const timer = setTimeout(async () => {
    wheelSpinStopTimers.delete(tournamentId);
    try {
      const [session] = await db
        .select({ wheelSpinning: auctionSessionsTable.wheelSpinning })
        .from(auctionSessionsTable)
        .where(eq(auctionSessionsTable.tournamentId, tournamentId));
      if (!session?.wheelSpinning) return;
      await db
        .update(auctionSessionsTable)
        .set({ wheelSpinning: false })
        .where(eq(auctionSessionsTable.tournamentId, tournamentId));
      await broadcastState(tournamentId);
    } catch (err) {
      logger.warn({ err, tournamentId }, "fortune wheel auto-stop failed");
    }
  }, WHEEL_SPIN_DURATION_MS);
  wheelSpinStopTimers.set(tournamentId, timer);
}

async function getOrCreateSession(tournamentId: number) {
  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId));
  assertAuctionModule(tournament);

  const [existing] = await db
    .select()
    .from(auctionSessionsTable)
    .where(eq(auctionSessionsTable.tournamentId, tournamentId));
  if (existing) return existing;

  // Missing-session creation slow path: serialize via lockAuctionMutation
  // so concurrent first GETs and player/team mutations cannot race on rev=0.
  return db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tournamentId);
    return getOrCreateSessionInTx(tx, tournamentId, tournament.timerSeconds);
  });
}

const AUCTION_PAUSED_ERROR = "Auction is paused. Resume the auction before continuing.";

/** Opening timer for first bid on a player; bid timer after any bid or pause/resume with bids. */
function resolveTimerPhase(session: {
  currentBidTeamId: number | null;
  timerType: string | null;
}): "start" | "bid" {
  if (session.currentBidTeamId || session.timerType === "bid") return "bid";
  return "start";
}

type AuctionPlayerPick = {
  playerId: number;
  randomDrawQueue: string | null;
};

type PlayerSelectionMode = "sequential" | "random" | "manual";

function normalizePlayerSelectionMode(mode: string | null | undefined): PlayerSelectionMode {
  if (mode === "random" || mode === "manual") return mode;
  return "sequential";
}

function selectPlayerFromPool(
  pool: { id: number; serialNo?: number | null }[],
  mode: PlayerSelectionMode | undefined,
  session: { randomDrawQueue?: string | null; currentPlayerId?: number | null },
): AuctionPlayerPick | null {
  if (pool.length === 0) return null;

  if (mode === "random") {
    const pick = pickRandomPlayerFromPool(pool, {
      queueJson: session.randomDrawQueue,
      lastPlayerId: session.currentPlayerId,
    });
    return { playerId: pick.playerId, randomDrawQueue: pick.queueJson };
  }

  return {
    playerId: pickSequentialPlayerFromPool(pool),
    randomDrawQueue: null,
  };
}

function computeBidTimerDuration(
  session: { timerEndsAt: string | null },
  tournament: {
    bidTimerSeconds?: number | null;
    bidExtensionEnabled?: boolean | null;
    bidExtensionThresholdSeconds?: number | null;
    bidExtensionSeconds?: number | null;
  } | null | undefined,
): number {
  const bidTimerSecs = tournament?.bidTimerSeconds ?? 15;
  if (!tournament?.bidExtensionEnabled || !session.timerEndsAt) return bidTimerSecs;

  const remaining = Math.ceil((new Date(session.timerEndsAt).getTime() - Date.now()) / 1000);
  const threshold = tournament.bidExtensionThresholdSeconds ?? 3;
  const extensionSecs = tournament.bidExtensionSeconds ?? 5;
  if (remaining > 0 && remaining <= threshold) {
    return remaining + extensionSecs;
  }
  return bidTimerSecs;
}

/**
 * When the available player pool is empty: complete only if all auctionable players
 * are sold; otherwise keep the session active for an unsold round.
 */
async function handleAvailablePoolExhausted(tid: number): Promise<void> {
  const allPlayers = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tid));

  const unsoldCount = allPlayers.filter((p) => p.status === "unsold").length;
  const auctionable = allPlayers.filter((p) => p.status !== "retained");
  const allSold =
    auctionable.length > 0 && auctionable.every((p) => p.status === "sold");

  if (allSold || (unsoldCount === 0 && auctionable.length > 0)) {
    await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
      await tx
        .update(auctionSessionsTable)
        .set({
          status: "completed",
          currentPlayerId: null,
          currentPlayerStartedAt: null,
          currentBid: null,
          currentBidTeamId: null,
          timerEndsAt: null,
          timerType: null,
          manualBiddingStage: null,
          manualBidRoundId: null,
          deferredPlayerIds: null,
          randomDrawQueue: null,
          displayCountdown: null,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: "Auction completed — all players sold",
          lastOutcome: null,
        })
        .where(eq(auctionSessionsTable.tournamentId, tid));
      // Concluding the auction must not prematurely complete a tournament whose sports scoring is active
    const [tRow] = await tx
      .select({
        scoringEnabled: tournamentsTable.scoringEnabled,
        scoringPhase: tournamentsTable.scoringPhase,
      })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tid))
      .for("update");

    const isScoringPending = (tRow?.scoringEnabled ?? false) && tRow?.scoringPhase !== "completed";
    if (!isScoringPending) {
      await tx.update(tournamentsTable).set({ status: "completed" }).where(eq(tournamentsTable.id, tid));
    }
    });
    handoffAuctionParticipantsToSportsAsync(tid);
    return;
  }

  if (unsoldCount > 0) {
    await db
      .update(auctionSessionsTable)
      .set({
        status: "active",
        currentPlayerId: null,
        currentPlayerStartedAt: null,
        currentBid: null,
        currentBidTeamId: null,
        timerEndsAt: null,
        timerType: null,
        manualBiddingStage: null,
        manualBidRoundId: null,
        randomDrawQueue: null,
        revision: sql`COALESCE(revision, 0) + 1`,
        lastAction: `Main round complete — ${unsoldCount} unsold player${unsoldCount !== 1 ? "s" : ""} remaining`,
        lastOutcome: null,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    return;
  }

  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    await tx
      .update(auctionSessionsTable)
      .set({
        status: "completed",
        currentPlayerId: null,
        currentPlayerStartedAt: null,
        currentBid: null,
        currentBidTeamId: null,
        timerEndsAt: null,
        timerType: null,
        manualBiddingStage: null,
        manualBidRoundId: null,
        deferredPlayerIds: null,
        randomDrawQueue: null,
        displayCountdown: null,
        revision: sql`COALESCE(revision, 0) + 1`,
        lastAction: "Auction completed",
        lastOutcome: null,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    // Concluding the auction must not prematurely complete a tournament whose sports scoring is active
    const [tRow] = await tx
      .select({
        scoringEnabled: tournamentsTable.scoringEnabled,
        scoringPhase: tournamentsTable.scoringPhase,
      })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tid))
      .for("update");

    const isScoringPending = (tRow?.scoringEnabled ?? false) && tRow?.scoringPhase !== "completed";
    if (!isScoringPending) {
      await tx.update(tournamentsTable).set({ status: "completed" }).where(eq(tournamentsTable.id, tid));
    }
  });
  handoffAuctionParticipantsToSportsAsync(tid);
}

function rejectIfAuctionPaused(
  session: { status: string },
  res: { status: (code: number) => { json: (body: object) => void } },
): boolean {
  if (session.status === "paused") {
    res.status(409).json({ error: AUCTION_PAUSED_ERROR });
    return true;
  }
  return false;
}

type BidTier = { upTo?: number; increment: number };

function parseBidTiers(tiersJson: string | null | undefined, fallback: {
  bidTier1UpTo: number; bidTier1Increment: number;
  bidTier2UpTo: number; bidTier2Increment: number;
  bidTier3Increment: number;
}): BidTier[] {
  if (tiersJson) {
    try {
      const parsed = JSON.parse(tiersJson);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as BidTier[];
    } catch { /* ignore */ }
  }
  return [
    { upTo: fallback.bidTier1UpTo, increment: fallback.bidTier1Increment },
    { upTo: fallback.bidTier2UpTo, increment: fallback.bidTier2Increment },
    { increment: fallback.bidTier3Increment },
  ];
}

function computeTieredIncrement(currentBid: number, tiers: BidTier[]): number {
  for (const tier of tiers) {
    if (tier.upTo === undefined || currentBid < tier.upTo) return tier.increment;
  }
  return tiers[tiers.length - 1]?.increment ?? 50000;
}

function getCategoryTiers(
  category: { bidTiers: string | null; bidIncrement: number | null },
  fallbackTiers: BidTier[]
): BidTier[] {
  if (category.bidTiers) {
    try {
      const parsed = JSON.parse(category.bidTiers);
      if (Array.isArray(parsed) && parsed.length >= 1) return parsed as BidTier[];
    } catch { /* ignore */ }
  }
  if (category.bidIncrement && category.bidIncrement > 0) {
    return [{ increment: category.bidIncrement }];
  }
  return fallbackTiers;
}

async function resolveTournamentBidTiers(tournamentId: number): Promise<BidTier[]> {
  const [tournamentRow] = await db
    .select({
      bidTier1UpTo: tournamentsTable.bidTier1UpTo,
      bidTier1Increment: tournamentsTable.bidTier1Increment,
      bidTier2UpTo: tournamentsTable.bidTier2UpTo,
      bidTier2Increment: tournamentsTable.bidTier2Increment,
      bidTier3Increment: tournamentsTable.bidTier3Increment,
      bidTiers: tournamentsTable.bidTiers,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId));

  return parseBidTiers(tournamentRow?.bidTiers, {
    bidTier1UpTo: tournamentRow?.bidTier1UpTo ?? 100000,
    bidTier1Increment: tournamentRow?.bidTier1Increment ?? 25000,
    bidTier2UpTo: tournamentRow?.bidTier2UpTo ?? 200000,
    bidTier2Increment: tournamentRow?.bidTier2Increment ?? 50000,
    bidTier3Increment: tournamentRow?.bidTier3Increment ?? 100000,
  });
}

async function resolveActiveBidIncrement(
  tournamentId: number,
  session: { currentPlayerId: number | null; currentBid: number | null },
): Promise<number> {
  const tiers = await resolveTournamentBidTiers(tournamentId);
  let activeTiers = tiers;

  if (session.currentPlayerId) {
    const [p] = await db
      .select({ categoryId: playersTable.categoryId })
      .from(playersTable)
      .where(eq(playersTable.id, session.currentPlayerId));
    if (p?.categoryId) {
      const [cat] = await db
        .select({ bidTiers: categoriesTable.bidTiers, bidIncrement: categoriesTable.bidIncrement })
        .from(categoriesTable)
        .where(eq(categoriesTable.id, p.categoryId));
      if (cat) {
        activeTiers = getCategoryTiers(cat, tiers);
      }
    }
  }

  return computeTieredIncrement(session.currentBid ?? 0, activeTiers);
}

async function resolveOpeningBidForPlayer(
  tournamentId: number,
  player: { basePrice: number; categoryId: number | null },
  reAuctionStrategyJson: string | null | undefined,
): Promise<number> {
  const [tournamentRow] = await db
    .select({ minBid: tournamentsTable.minBid })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId));

  let categoryMinBid: number | null = null;
  if (player.categoryId) {
    const [cat] = await db
      .select({ minBid: categoriesTable.minBid })
      .from(categoriesTable)
      .where(eq(categoriesTable.id, player.categoryId));
    categoryMinBid = cat?.minBid ?? null;
  }

  return resolveOpeningBid({
    strategy: parseReAuctionStrategy(reAuctionStrategyJson),
    playerBasePrice: player.basePrice,
    categoryMinBid,
    tournamentMinBid: tournamentRow?.minBid ?? 0,
  });
}

async function countPlayerStatuses(tournamentId: number) {
  const rows = await db
    .select({
      status: playersTable.status,
      count: sql<number>`cast(count(*) as int)`,
    })
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tournamentId))
    .groupBy(playersTable.status);

  let soldCount = 0;
  let unsoldCount = 0;
  let availableCount = 0;
  for (const row of rows) {
    if (row.status === "sold") soldCount = row.count;
    else if (row.status === "unsold") unsoldCount = row.count;
    else if (row.status === "available") availableCount = row.count;
  }
  return { soldCount, unsoldCount, availableCount };
}

async function buildAuctionState(tournamentId: number): Promise<{
  state: Awaited<ReturnType<typeof buildAuctionStateInner>>;
  timings: AuctionStateBuildTimings;
}> {
  const timings = createBuildTimings();
  const tTotal = Date.now();
  const state = await buildAuctionStateInner(tournamentId, timings);
  timings.total = Date.now() - tTotal;
  return { state, timings };
}

async function buildAuctionStateInner(tournamentId: number, timings: AuctionStateBuildTimings) {
  let t0 = Date.now();
  const session = await getOrCreateSession(tournamentId);
  const sessionRev = session.revision ?? 0;
  timings.session = Date.now() - t0;

  // ── Static cache: tournament settings + bid tiers (immutable during live auction) ──
  let tournamentRow: CachedTournamentSettings;
  let tiers: BidTier[];

  const cachedStatic = getCachedStatic(tournamentId, sessionRev);
  if (cachedStatic) {
    timings.cacheHits.static = true;
    tournamentRow = cachedStatic.tournament;
    tiers = cachedStatic.tiers;
  } else {
    const seqBeforeStatic = getBuildCacheInvalidationSeq(tournamentId);
    t0 = Date.now();
    const [row] = await db
      .select({
        playerSelectionMode: tournamentsTable.playerSelectionMode,
        timerSeconds: tournamentsTable.timerSeconds,
        bidTimerSeconds: tournamentsTable.bidTimerSeconds,
        bidExtensionEnabled: tournamentsTable.bidExtensionEnabled,
        bidExtensionThresholdSeconds: tournamentsTable.bidExtensionThresholdSeconds,
        bidExtensionSeconds: tournamentsTable.bidExtensionSeconds,
        bidTier1UpTo: tournamentsTable.bidTier1UpTo,
        bidTier1Increment: tournamentsTable.bidTier1Increment,
        bidTier2UpTo: tournamentsTable.bidTier2UpTo,
        bidTier2Increment: tournamentsTable.bidTier2Increment,
        bidTier3Increment: tournamentsTable.bidTier3Increment,
        bidTiers: tournamentsTable.bidTiers,
        licenseStatus: tournamentsTable.licenseStatus,
        minimumSquadSize: tournamentsTable.minimumSquadSize,
        maximumSquadSize: tournamentsTable.maximumSquadSize,
        minBid: tournamentsTable.minBid,
        sponsorLogos: tournamentsTable.sponsorLogos,
        ownerBiddingEnabled: tournamentsTable.ownerBiddingEnabled,
      })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tournamentId));
    timings.tournament = Date.now() - t0;

    t0 = Date.now();
    tournamentRow = {
      playerSelectionMode: row?.playerSelectionMode ?? null,
      timerSeconds: row?.timerSeconds ?? null,
      bidTimerSeconds: row?.bidTimerSeconds ?? null,
      bidExtensionEnabled: row?.bidExtensionEnabled ?? null,
      bidExtensionThresholdSeconds: row?.bidExtensionThresholdSeconds ?? null,
      bidExtensionSeconds: row?.bidExtensionSeconds ?? null,
      bidTier1UpTo: row?.bidTier1UpTo ?? null,
      bidTier1Increment: row?.bidTier1Increment ?? null,
      bidTier2UpTo: row?.bidTier2UpTo ?? null,
      bidTier2Increment: row?.bidTier2Increment ?? null,
      bidTier3Increment: row?.bidTier3Increment ?? null,
      bidTiers: row?.bidTiers ?? null,
      licenseStatus: row?.licenseStatus ?? null,
      minimumSquadSize: row?.minimumSquadSize ?? null,
      maximumSquadSize: row?.maximumSquadSize ?? null,
      minBid: row?.minBid ?? null,
      sponsorLogos: row?.sponsorLogos ?? null,
      ownerBiddingEnabled: row?.ownerBiddingEnabled ?? true,
    };
    tiers = parseBidTiers(tournamentRow.bidTiers, {
      bidTier1UpTo: tournamentRow.bidTier1UpTo ?? 100000,
      bidTier1Increment: tournamentRow.bidTier1Increment ?? 25000,
      bidTier2UpTo: tournamentRow.bidTier2UpTo ?? 200000,
      bidTier2Increment: tournamentRow.bidTier2Increment ?? 50000,
      bidTier3Increment: tournamentRow.bidTier3Increment ?? 100000,
    });
    timings.settings = Date.now() - t0;

    if (getBuildCacheInvalidationSeq(tournamentId) === seqBeforeStatic) {
      setCachedStatic(tournamentId, { tournament: tournamentRow, tiers, auctionRev: sessionRev });
    }
  }

  const timerSeconds = tournamentRow.timerSeconds ?? 30;
  const bidTimerSeconds = tournamentRow.bidTimerSeconds ?? 15;

  let currentPlayer = null;
  let currentPlayerIdNum: number | null = null;
  let currentPlayerBasePrice = 0;
  let activeTiers = tiers;
  let currentCategoryMaxPlayers: number | null = null;
  let currentCategoryName: string | null = null;
  let currentCategoryMinBid: number | null = null;
  let teamCategoryPlayerCounts: Record<string, number> | null = null;

  if (session.currentPlayerId) {
    t0 = Date.now();
    const [p] = await db
      .select()
      .from(playersTable)
      .where(eq(playersTable.id, session.currentPlayerId));
    if (p) {
      currentPlayerIdNum = p.id;
      currentPlayerBasePrice = p.basePrice ?? 0;
      const serT0 = Date.now();
      currentPlayer = await serializePlayerWithSpecifications(p, "auction");
      timings.serialization += Date.now() - serT0;
      if (p.categoryId) {
        const [cat] = await db
          .select({ bidTiers: categoriesTable.bidTiers, bidIncrement: categoriesTable.bidIncrement, maxPlayers: categoriesTable.maxPlayers, name: categoriesTable.name, minBid: categoriesTable.minBid })
          .from(categoriesTable)
          .where(eq(categoriesTable.id, p.categoryId));
        if (cat) {
          currentCategoryMinBid = cat.minBid ?? null;
          activeTiers = getCategoryTiers(cat, tiers);
          if (cat.maxPlayers && cat.maxPlayers > 0) {
            currentCategoryMaxPlayers = cat.maxPlayers;
            currentCategoryName = cat.name;
            const catPlayers = await db
              .select({ teamId: playersTable.teamId })
              .from(playersTable)
              .where(
                and(
                  eq(playersTable.tournamentId, tournamentId),
                  eq(playersTable.categoryId, p.categoryId),
                  inArray(playersTable.status, ["sold", "retained"]),
                ),
              );
            const counts: Record<string, number> = {};
            for (const cp of catPlayers) {
              if (cp.teamId != null) {
                const key = String(cp.teamId);
                counts[key] = (counts[key] ?? 0) + 1;
              }
            }
            teamCategoryPlayerCounts = counts;
          }
        }
      }
    }
    timings.currentPlayer = Date.now() - t0;
  }

  const bidIncrement = computeTieredIncrement(session.currentBid ?? 0, activeTiers);

  let effectiveBasePrice: number | null = null;
  if (currentPlayer && currentPlayerIdNum != null) {
    if (session.manualBidRoundId) {
      const [startEntry] = await db
        .select({
          amount: auctionManualBidEntriesTable.amount,
          action: auctionManualBidEntriesTable.action,
        })
        .from(auctionManualBidEntriesTable)
        .where(
          and(
            eq(auctionManualBidEntriesTable.tournamentId, tournamentId),
            eq(auctionManualBidEntriesTable.playerId, currentPlayerIdNum),
            eq(auctionManualBidEntriesTable.roundId, session.manualBidRoundId),
          ),
        )
        .orderBy(asc(auctionManualBidEntriesTable.sequenceNo))
        .limit(1);
      if (startEntry && startEntry.action === "start") {
        effectiveBasePrice = startEntry.amount;
      }
    }
    if (effectiveBasePrice == null) {
      if (session.currentBidTeamId == null && session.currentBid != null && session.currentBid > 0) {
        effectiveBasePrice = session.currentBid;
      } else {
        effectiveBasePrice = resolveOpeningBid({
          strategy: parseReAuctionStrategy(session.reAuctionStrategyJson),
          playerBasePrice: currentPlayerBasePrice,
          categoryMinBid: currentCategoryMinBid,
          tournamentMinBid: tournamentRow.minBid ?? 0,
        });
      }
    }
  }

  let currentBidTeamName = null;
  let currentBidTeamColor = null;
  let currentBidTeamLogoUrl = null;

  // ── Roster cache: teams, player counts, sold/retained roster, purses ──
  let teams: CachedTeamRow[];
  let soldCount: number;
  let unsoldCount: number;
  let availableCount: number;
  let teamPurses: Awaited<ReturnType<typeof buildTeamPurseSnapshot>>;

  const cachedRoster = getCachedRoster(tournamentId, sessionRev);
  if (cachedRoster) {
    timings.cacheHits.roster = true;
    teams = cachedRoster.teams;
    soldCount = cachedRoster.counts.soldCount;
    unsoldCount = cachedRoster.counts.unsoldCount;
    availableCount = cachedRoster.counts.availableCount;
    teamPurses = cachedRoster.purses;
  } else {
    const seqBeforeRoster = getBuildCacheInvalidationSeq(tournamentId);
    t0 = Date.now();
    const teamRows = await db
      .select()
      .from(teamsTable)
      .where(eq(teamsTable.tournamentId, tournamentId))
      .orderBy(asc(teamsTable.id));
    teams = teamRows.map((t) => ({
      id: t.id,
      name: t.name,
      shortCode: t.shortCode,
      color: t.color,
      logoUrl: t.logoUrl,
      purse: t.purse,
      purseUsed: t.purseUsed,
    }));
    timings.teams = Date.now() - t0;

    t0 = Date.now();
    const counts = await countPlayerStatuses(tournamentId);
    soldCount = counts.soldCount;
    unsoldCount = counts.unsoldCount;
    availableCount = counts.availableCount;
    timings.players = Date.now() - t0;

    t0 = Date.now();
    const rosterPlayers = await db
      .select()
      .from(playersTable)
      .where(
        and(
          eq(playersTable.tournamentId, tournamentId),
          inArray(playersTable.status, ["sold", "retained"]),
        ),
      );
    timings.players += Date.now() - t0;

    const sponsorT0 = Date.now();
    const boosterTotals = await getActiveBoosterTotalsForTeams(
      tournamentId,
      teams.map((t) => t.id),
    );
    timings.sponsors = Date.now() - sponsorT0;

    const purseT0 = Date.now();
    teamPurses = await buildTeamPurseSnapshot(tournamentId, {
      teams: teamRows,
      rosterPlayers,
      tournamentRow: {
        minimumSquadSize: tournamentRow.minimumSquadSize,
        maximumSquadSize: tournamentRow.maximumSquadSize,
        minBid: tournamentRow.minBid,
      },
      boosterTotals,
    });
    timings.purses = Date.now() - purseT0;

    const rosterPlayersCached: CachedRosterPlayer[] = rosterPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      teamId: p.teamId,
      basePrice: p.basePrice,
      soldPrice: p.soldPrice,
      retainedPrice: p.retainedPrice,
      isNonPlayingMember: p.isNonPlayingMember,
    }));

    if (getBuildCacheInvalidationSeq(tournamentId) === seqBeforeRoster) {
      setCachedRoster(tournamentId, {
        teams,
        counts: { soldCount, unsoldCount, availableCount },
        rosterPlayers: rosterPlayersCached,
        purses: teamPurses,
        auctionRev: sessionRev,
      });
    }
  }

  if (session.currentBidTeamId) {
    t0 = Date.now();
    const team = teams.find((t) => t.id === session.currentBidTeamId);
    if (team) {
      currentBidTeamName = team.name;
      currentBidTeamColor = team.color;
      currentBidTeamLogoUrl = team.logoUrl;
    } else {
      const [bidTeam] = await db
        .select()
        .from(teamsTable)
        .where(eq(teamsTable.id, session.currentBidTeamId));
      if (bidTeam) {
        currentBidTeamName = bidTeam.name;
        currentBidTeamColor = bidTeam.color;
        currentBidTeamLogoUrl = bidTeam.logoUrl;
      }
    }
    timings.currentBid = Date.now() - t0;
  }

  let wheelItems: { label: string; color: string }[] = [];
  try {
    if (session.wheelItemsJson) wheelItems = JSON.parse(session.wheelItemsJson);
  } catch { /* ignore */ }

  let activeCategoryIds: number[] | null = null;
  try {
    if (session.activeCategoryIds) activeCategoryIds = JSON.parse(session.activeCategoryIds);
  } catch { /* ignore */ }

  const licenseStatus = tournamentRow.licenseStatus ?? "trial";
  const isTrialMode = !isAuctionLicenseActive(licenseStatus);
  let trialTeamIds: number[] | null = null;
  if (isTrialMode) {
    trialTeamIds = teams.slice(0, TRIAL_AUCTION_ELIGIBLE_TEAM_LIMIT).map((t) => t.id);
  }

  let deferredPlayerIds: number[] = [];
  try {
    if (session.deferredPlayerIds) deferredPlayerIds = JSON.parse(session.deferredPlayerIds);
  } catch { /* ignore */ }

  let displayCountdown: { type: string; endsAt: string; message: string | null; musicMuted?: boolean } | null = null;
  try {
    if (session.displayCountdown) {
      const parsed = JSON.parse(session.displayCountdown) as {
        type: string;
        endsAt: string;
        message: string | null;
        musicMuted?: boolean;
      };
      if (new Date(parsed.endsAt).getTime() > Date.now()) {
        displayCountdown = parsed;
      } else {
        await db.update(auctionSessionsTable).set({ displayCountdown: null }).where(eq(auctionSessionsTable.tournamentId, tournamentId));
      }
    }
  } catch { /* ignore */ }

  let outcome:
    | {
        type: "sold" | "unsold" | "deferred";
        playerId: number | null;
        playerName: string;
        photoUrl: string | null;
        teamId?: number | null;
        teamName?: string | null;
        teamColor?: string | null;
        teamLogoUrl?: string | null;
        amount?: number | null;
        isManual?: boolean;
      }
    | null = null;
  try {
    if (session.lastOutcome) {
      const parsed = JSON.parse(session.lastOutcome);
      if (parsed && (parsed.type === "sold" || parsed.type === "unsold" || parsed.type === "deferred")) {
        outcome = parsed;
      }
    }
  } catch { /* ignore malformed outcome */ }

  let lastSoldPlayer: {
    id: number; name: string; role: string | null; photoUrl: string | null;
    soldToTeamId: number; soldToTeamName: string | null; soldToTeamColor: string | null;
    soldAmount: number;
  } | null = null;
  if (!session.currentPlayerId && outcome?.type === "sold") {
    let lp: { id: number; role: string | null; photoUrl: string | null } | null = null;
    if (outcome.playerId) {
      [lp] = await db
        .select({ id: playersTable.id, role: playersTable.role, photoUrl: playersTable.photoUrl })
        .from(playersTable)
        .where(eq(playersTable.id, outcome.playerId));
    }
    lastSoldPlayer = {
      id: outcome.playerId ?? lp?.id ?? 0,
      name: outcome.playerName,
      role: lp?.role ?? null,
      photoUrl: outcome.photoUrl ?? lp?.photoUrl ?? null,
      soldToTeamId: outcome.teamId ?? 0,
      soldToTeamName: outcome.teamName ?? null,
      soldToTeamColor: outcome.teamColor ?? null,
      soldAmount: outcome.amount ?? 0,
    };
  } else if (!session.currentPlayerId && outcome?.type !== "unsold") {
    const otherT0 = Date.now();
    const [lastBid] = await db
      .select()
      .from(bidsTable)
      .where(eq(bidsTable.tournamentId, tournamentId))
      .orderBy(desc(bidsTable.timestamp))
      .limit(1);
    if (lastBid) {
      const [lp] = await db.select().from(playersTable).where(eq(playersTable.id, lastBid.playerId));
      const lt = teams.find((t) => t.id === lastBid.teamId)
        ?? await db.select().from(teamsTable).where(eq(teamsTable.id, lastBid.teamId)).then(([t]) => t);
      if (lp?.status === "sold") {
        lastSoldPlayer = {
          id: lp.id, name: lp.name, role: lp.role, photoUrl: lp.photoUrl,
          soldToTeamId: lastBid.teamId,
          soldToTeamName: lt?.name ?? null,
          soldToTeamColor: lt?.color ?? null,
          soldAmount: lastBid.amount,
        };
      }
    }
    timings.other += Date.now() - otherT0;
  }

  let lastPurseBooster: {
    id: number;
    teamId: number;
    teamName: string;
    amount: number;
    previousCapacity: number;
    newCapacity: number;
    appliedAt: string;
  } | null = null;
  if (session.lastPurseBoosterJson) {
    try {
      lastPurseBooster = JSON.parse(session.lastPurseBoosterJson);
    } catch { /* ignore */ }
  }

  let ledPurseBoosterOverlay = parseLedPurseBoosterOverlay(session.lastLedToastJson);
  let ledPurseToast: { teamName: string; expiresAt?: string } | null = null;
  if (ledPurseBoosterOverlay) {
    ledPurseToast = null;
  } else if (session.lastLedToastJson) {
    try {
      const parsed = JSON.parse(session.lastLedToastJson) as { teamName: string; expiresAt: string };
      if (parsed?.teamName && parsed.expiresAt && new Date(parsed.expiresAt) > new Date()) {
        ledPurseToast = { teamName: parsed.teamName, expiresAt: parsed.expiresAt };
      }
    } catch { /* ignore legacy */ }
  }

  const activityT0 = Date.now();
  const lastAuctionActivityAt =
    (await getLastAuctionActivityAt(tournamentId)) ??
    session.updatedAt?.toISOString() ??
    null;
  timings.other += Date.now() - activityT0;

  const presentationContext = parsePersistedPresentationContext(session.obsContextJson);

  const serT0 = Date.now();
  const result = {
    tournamentId,
    serverTimeMs: Date.now(),
    status: session.status,
    revision: session.revision ?? 0,
    currentPlayer,
    effectiveBasePrice,
    currentBid: session.currentBid,
    currentBidTeamId: session.currentBidTeamId,
    currentBidTeamName,
    currentBidTeamColor,
    currentBidTeamLogoUrl,
    bidIncrement,
    timerSeconds,
    bidTimerSeconds,
    timerEndsAt: session.timerEndsAt,
    timerType: session.timerType ?? null,
    manualBiddingStage: (session.manualBiddingStage as "bidding" | "closed" | null) ?? null,
    currentPlayerStartedAt: session.currentPlayerStartedAt
      ? new Date(session.currentPlayerStartedAt).toISOString()
      : null,
    bidExtensionEnabled: tournamentRow.bidExtensionEnabled ?? false,
    bidExtensionThresholdSeconds: tournamentRow.bidExtensionThresholdSeconds ?? 3,
    bidExtensionSeconds: tournamentRow.bidExtensionSeconds ?? 5,
    ownerBiddingEnabled: tournamentRow.ownerBiddingEnabled ?? true,
    mainRoundExhausted:
      session.status === "active" &&
      availableCount === 0 &&
      !session.currentPlayerId &&
      (soldCount > 0 || unsoldCount > 0),
    allPlayersSold:
      session.status === "active" &&
      availableCount === 0 &&
      unsoldCount === 0 &&
      soldCount > 0 &&
      !session.currentPlayerId,
    lastAction: session.lastAction,
    outcome,
    soldPlayersCount: soldCount,
    unsoldPlayersCount: unsoldCount,
    remainingPlayersCount: availableCount,
    fortuneWheelActive: session.fortuneWheelActive,
    wheelSpinning: session.wheelSpinning,
    wheelItems,
    wheelWinner: session.wheelSpinning ? null : session.wheelWinner,
    teamPurseViewActive: session.teamPurseViewActive,
    displayOverlay: session.displayOverlay,
    displayPlayerFilter: session.displayPlayerFilter
      ? (() => { try { return JSON.parse(session.displayPlayerFilter as string); } catch { return undefined; } })()
      : undefined,
    activeCategoryIds,
    playerSelectionMode: tournamentRow.playerSelectionMode ?? "sequential",
    licenseStatus,
    trialTeamIds,
    deferredPlayerIds: deferredPlayerIds.length > 0 ? deferredPlayerIds : null,
    currentCategoryMaxPlayers,
    currentCategoryName,
    teamCategoryPlayerCounts,
    displayCountdown,
    lastSoldPlayer,
    lastPurseBooster,
    ledPurseToast,
    ledPurseBoosterOverlay,
    pausedTimeRemaining: session.pausedTimeRemaining ?? null,
    teamPurses,
    lastAuctionActivityAt,
    presentationContext,
    randomPlayerReveal: (() => {
      const activeReveal = getRandomPlayerReveal(tournamentId);
      return activeReveal &&
        activeReveal.playerId === session.currentPlayerId &&
        !session.timerEndsAt &&
        !session.currentBidTeamId
        ? { playerId: activeReveal.playerId, startedAt: activeReveal.startedAt }
        : null;
    })(),
  };
  timings.serialization += Date.now() - serT0;
  return result;
}

// ── Auction state cache ───────────────────────────────────────────────────────
// Prevents reconnect storms and rapid polls from hammering Neon with identical
// reads. A 500 ms TTL means all viewers who reconnect within the same half-second
// share one DB snapshot. Mutations always call invalidateStateCache() first so
// they bypass stale data and always broadcast a fresh snapshot.
type AuctionState = Awaited<ReturnType<typeof buildAuctionStateInner>>;

interface StateCacheEntry {
  data: AuctionState;
  cachedAt: number;
  invalidationSeq: number;
}
const _stateCache = new Map<number, StateCacheEntry>();
const STATE_CACHE_TTL_MS = 500;
let _cacheHits = 0;
let _cacheMisses = 0;

function invalidateStateCache(tournamentId: number) {
  _stateCache.delete(tournamentId);
  invalidatePublicAuctionVisibilityCache(tournamentId);
}

function resetAuctionStateCacheForTests() {
  _stateCache.clear();
}

function resolveBuildCacheInvalidation(invalidate: string[]): AuctionBuildCacheScope | null {
  if (invalidate.includes("purses") && invalidate.includes("players")) return "all";
  if (invalidate.includes("purses") || invalidate.includes("players")) return "roster";
  if (invalidate.includes("static") || invalidate.includes("settings")) return "static";
  return null;
}

const MAX_STATE_BUILD_ATTEMPTS = 3;

export class AuctionStateConsistencyError extends Error {
  readonly status = 503;
  readonly code = "state_consistency_retry_exhausted";
  constructor(tournamentId: number) {
    super(`Auction state build for tournament ${tournamentId} overlapped concurrent commits across ${MAX_STATE_BUILD_ATTEMPTS} attempts`);
    this.name = "AuctionStateConsistencyError";
  }
}

registerAuctionCacheInvalidator((event) => {
  const tid = event.tournamentId;
  if (!Number.isFinite(tid)) return;
  invalidateStateCache(tid);
  const rawInv = (event as Record<string, unknown>).invalidate;
  const inv = Array.isArray(rawInv) ? (rawInv as string[]) : [];
  const scope = resolveBuildCacheInvalidation(inv);
  if (scope) {
    invalidateAuctionBuildCache(tid, scope);
  } else if (event.type === "sold" || event.type === "unsold" || event.type === "re_auction" || event.type === "auction_state") {
    invalidateAuctionBuildCache(tid, "roster");
  }
});

registerRedisReconnectHook(() => {
  _stateCache.clear();
  clearAllAuctionBuildCaches();
});

async function getCachedOrBuildState(tournamentId: number): Promise<AuctionState> {
  const cached = _stateCache.get(tournamentId);
  const invalidationSeq = getBuildCacheInvalidationSeq(tournamentId);
  if (
    cached &&
    cached.invalidationSeq === invalidationSeq &&
    Date.now() - cached.cachedAt < STATE_CACHE_TTL_MS
  ) {
    const dbRevs = await readLatestDbRevisions(tournamentId);
    const cachedRevs = extractAuctionAndPresRevisions(cached.data);
    if (cachedRevs.auctionRev >= dbRevs.auctionRev && cachedRevs.presRev >= dbRevs.presRev) {
      _cacheHits++;
      return { ...cached.data, serverTimeMs: Date.now() };
    }
    invalidateStateCache(tournamentId);
    if (cachedRevs.auctionRev < dbRevs.auctionRev) {
      invalidateAuctionBuildCache(tournamentId, "roster");
    }
  }

  for (let attempt = 1; attempt <= MAX_STATE_BUILD_ATTEMPTS; attempt++) {
    const seqBefore = getBuildCacheInvalidationSeq(tournamentId);
    const dbRevsBefore = await readLatestDbRevisions(tournamentId);
    _cacheMisses++;
    const { state: data, timings } = await buildAuctionState(tournamentId);
    const dbRevsAfter = await readLatestDbRevisions(tournamentId);
    const builtRevs = extractAuctionAndPresRevisions(data);

    const consistent =
      dbRevsBefore.auctionRev === dbRevsAfter.auctionRev &&
      dbRevsBefore.presRev === dbRevsAfter.presRev &&
      builtRevs.auctionRev === dbRevsAfter.auctionRev &&
      builtRevs.presRev === dbRevsAfter.presRev;

    if (!consistent) {
      logger.warn(
        { tournamentId, attempt, dbRevsBefore, dbRevsAfter, builtRevs },
        "Auction state build overlapped concurrent commit — discarding and retrying",
      );
      invalidateStateCache(tournamentId);
      invalidateAuctionBuildCache(tournamentId, "all");
      continue;
    }

    const elapsed = timings.total;
    const flamegraph = formatAuctionStateFlamegraph(timings);
    if (elapsed > 100) {
      logger.info(
        { tournamentId, elapsed, timings, flamegraph, fn: "buildAuctionState" },
        "auction state build timing",
      );
    }
    if (elapsed > 300) {
      logger.warn(
        { tournamentId, elapsed, timings, flamegraph, fn: "buildAuctionState" },
        "auction state build slow",
      );
    }

    applyRememberedLedOverlayPatch(tournamentId, data as Record<string, unknown>);
    if (getBuildCacheInvalidationSeq(tournamentId) === seqBefore) {
      _stateCache.set(tournamentId, { data, cachedAt: Date.now(), invalidationSeq: seqBefore });
    }
    return { ...data, serverTimeMs: Date.now() };
  }

  throw new AuctionStateConsistencyError(tournamentId);
}

function peekAuctionStateCache(tournamentId: number): AuctionState | null {
  const cached = _stateCache.get(tournamentId);
  if (!cached || cached.invalidationSeq !== getBuildCacheInvalidationSeq(tournamentId)) {
    return null;
  }
  return cached.data;
}

function extractAuctionAndPresRevisions(data: {
  revision?: unknown;
  presentationContext?: unknown;
}): { auctionRev: number; presRev: number } {
  const auctionRev = typeof data.revision === "number" ? data.revision : 0;
  const pc = data.presentationContext as { revision?: unknown } | null | undefined;
  const presRev = pc && typeof pc.revision === "number" ? pc.revision : 0;
  return { auctionRev, presRev };
}

function writeAuctionStateCache(tournamentId: number, data: AuctionState): void {
  const invalidationSeq = getBuildCacheInvalidationSeq(tournamentId);
  const existing = _stateCache.get(tournamentId);
  if (existing && existing.invalidationSeq === invalidationSeq) {
    const prevRevs = extractAuctionAndPresRevisions(existing.data);
    const nextRevs = extractAuctionAndPresRevisions(data);
    if (nextRevs.auctionRev < prevRevs.auctionRev || nextRevs.presRev < prevRevs.presRev) {
      // Never allow an older snapshot to overwrite a newer cached revision.
      invalidateStateCache(tournamentId);
      return;
    }
  }
  _stateCache.set(tournamentId, {
    data: { ...data },
    cachedAt: Date.now(),
    invalidationSeq,
  });
}

const _broadcastPublishQueues = new Map<number, Promise<void>>();

/** Per-tournament in-process publication serializer (cross-instance safety is enforced by Redis Lua watermarks). */
async function serializeAuctionBroadcast<T>(tournamentId: number, fn: () => Promise<T>): Promise<T> {
  const prev = _broadcastPublishQueues.get(tournamentId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const nextTail = prev.then(() => gate, () => gate);
  _broadcastPublishQueues.set(tournamentId, nextTail);

  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (_broadcastPublishQueues.get(tournamentId) === nextTail) {
      _broadcastPublishQueues.delete(tournamentId);
    }
  }
}

async function readLatestDbRevisions(tournamentId: number): Promise<{ auctionRev: number; presRev: number }> {
  const [latestSession] = await db
    .select({
      revision: auctionSessionsTable.revision,
      obsContextJson: auctionSessionsTable.obsContextJson,
    })
    .from(auctionSessionsTable)
    .where(eq(auctionSessionsTable.tournamentId, tournamentId))
    .limit(1);
  return {
    auctionRev: latestSession?.revision ?? 0,
    presRev: parsePersistedPresentationContext(latestSession?.obsContextJson).revision,
  };
}

async function emitFreshStateWithRetry(
  tournamentId: number,
  initialState: AuctionState,
  rebuildFresh: () => Promise<AuctionState>,
  invalidate: string[] = [],
  maxRetries = 2,
): Promise<AuctionState> {
  let state = initialState;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const dbRevs = await readLatestDbRevisions(tournamentId);
    const stateRevs = extractAuctionAndPresRevisions(state);
    if (dbRevs.auctionRev > stateRevs.auctionRev || dbRevs.presRev > stateRevs.presRev) {
      invalidateStateCache(tournamentId);
      state = await rebuildFresh();
    }
    const publicVisible = await isTournamentAuctionPubliclyVisibleById(tournamentId);
    try {
      const emitted = await emitAuctionStateEvent(tournamentId, state, invalidate, { publicVisible });
      return (emitted ?? state) as AuctionState;
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        (err as { name?: string }).name === "StaleAuctionPublicationError" &&
        attempt < maxRetries
      ) {
        invalidateStateCache(tournamentId);
        state = await rebuildFresh();
        continue;
      }
      throw err;
    }
  }
  return state;
}

/** Patch LED overlay onto cached state and emit immediately — skip a full rebuild unless stale. */
async function broadcastLedOverlayPatch(
  tournamentId: number,
  patch: LedOverlaySessionPatch,
  extra?: Record<string, unknown>,
): Promise<AuctionState> {
  rememberLedOverlayPatch(tournamentId, patch);
  return serializeAuctionBroadcast(tournamentId, async () => {
    const buildPatched = async (): Promise<AuctionState> => {
      const dbRevs = await readLatestDbRevisions(tournamentId);
      const cached = peekAuctionStateCache(tournamentId);
      const cachedRevs = cached ? extractAuctionAndPresRevisions(cached) : null;
      const base =
        cached &&
        cachedRevs &&
        cachedRevs.auctionRev >= dbRevs.auctionRev &&
        (Boolean(extra?.presentationContext) || cachedRevs.presRev >= dbRevs.presRev)
          ? cached
          : await (async () => {
              invalidateStateCache(tournamentId);
              return getCachedOrBuildState(tournamentId);
            })();
      const nextState = {
        ...base,
        ...patch,
        ...(extra ?? {}),
      } as AuctionState;
      writeAuctionStateCache(tournamentId, nextState);
      return nextState;
    };

    const initialState = await buildPatched();
    return emitFreshStateWithRetry(
      tournamentId,
      initialState,
      async () => {
        invalidateStateCache(tournamentId);
        const rebuilt = await getCachedOrBuildState(tournamentId);
        const patched = { ...rebuilt, ...patch, ...(extra ?? {}) } as AuctionState;
        writeAuctionStateCache(tournamentId, patched);
        return patched;
      },
      [],
    );
  });
}

// Log cache hit rate every 5 minutes
setInterval(() => {
  const total = _cacheHits + _cacheMisses;
  if (total > 0) {
    logger.info(
      { cacheHits: _cacheHits, cacheMisses: _cacheMisses, hitRate: `${((_cacheHits / total) * 100) | 0}%` },
      "auction state cache metrics",
    );
    _cacheHits = 0;
    _cacheMisses = 0;
  }
}, 5 * 60 * 1000);

const UPGRADE_REQUIRED_MSG =
  "A newer version of BidWar is live. Please refresh this page (Ctrl+R) before continuing.";

async function broadcastPostCommitSafely(
  tournamentId: number,
  action: string,
  publishFn: () => Promise<AuctionState>,
): Promise<AuctionState & { broadcastDegraded?: boolean }> {
  try {
    return await publishFn();
  } catch (err) {
    logger.error(
      { err, tournamentId, action },
      "Post-commit auction broadcast failed; returning committed DB state with broadcastDegraded=true",
    );
    invalidateStateCache(tournamentId);
    invalidateAuctionBuildCache(tournamentId, "all");
    const committed = await getCachedOrBuildState(tournamentId);
    return { ...committed, broadcastDegraded: true };
  }
}

async function broadcastState(tournamentId: number, invalidate: string[] = []) {
  return serializeAuctionBroadcast(tournamentId, async () => {
    invalidateStateCache(tournamentId);
    const buildScope = resolveBuildCacheInvalidation(invalidate);
    if (buildScope) invalidateAuctionBuildCache(tournamentId, buildScope);
    const state = await getCachedOrBuildState(tournamentId);
    return emitFreshStateWithRetry(
      tournamentId,
      state,
      async () => {
        if (buildScope) invalidateAuctionBuildCache(tournamentId, buildScope);
        return getCachedOrBuildState(tournamentId);
      },
      invalidate,
    );
  });
}

async function broadcastBidDelta(tournamentId: number, delta: BidDeltaFields) {
  invalidateStateCache(tournamentId);
  const publicVisible = await isTournamentAuctionPubliclyVisibleById(tournamentId);
  const eventVersion = await emitBidEvent(tournamentId, delta, { publicVisible });
  // Warm the state cache in the background. The bid ACK must not wait on a full
  // buildAuctionState rebuild — that path was blocking the HTTP response under
  // load and left owner/operator bid buttons spinning until the rebuild finished.
  void getCachedOrBuildState(tournamentId).catch((err) => {
    logger.warn({ err, tournamentId }, "bid cache warm failed after bid ACK");
  });
  logger.info(
    {
      tournamentId,
      eventVersion,
      currentBid: delta.currentBid,
      currentBidTeamId: delta.currentBidTeamId,
      playerId: delta.playerId,
    },
    "bid_ack_emitted",
  );
  return {
    bidAck: true as const,
    eventVersion,
    ...delta,
  };
}

function serializeManualBidEntry(e: {
  id: number;
  sequenceNo: number;
  action: string;
  amount: number;
  previousAmount: number | null;
  reason: string | null;
  operatorActorId: string | null;
  operatorActorLabel: string | null;
  resultingRevision: number;
  createdAt: Date | string;
}): ManualBidCommittedEntry {
  return {
    id: e.id,
    sequenceNo: e.sequenceNo,
    action: e.action as ManualBidCommittedEntry["action"],
    amount: e.amount,
    previousAmount: e.previousAmount ?? null,
    reason: e.reason ?? null,
    operatorActorId: e.operatorActorId ?? null,
    operatorActorLabel: e.operatorActorLabel ?? null,
    resultingRevision: e.resultingRevision,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
  };
}

async function broadcastManualBidDelta(
  tournamentId: number,
  delta: ManualBidDeltaFields,
  publicVisibleOverride?: boolean,
) {
  invalidateStateCache(tournamentId);
  const publicVisible =
    publicVisibleOverride !== undefined
      ? publicVisibleOverride
      : await isTournamentAuctionPubliclyVisibleById(tournamentId);
  const eventVersion = await emitManualBidEvent(tournamentId, delta, {
    publicVisible,
    knownRevision: delta.revision,
  });
  // Warm the state cache asynchronously so manual bid HTTP ACKs never block on full DB rebuilds.
  void getCachedOrBuildState(tournamentId).catch((err) => {
    logger.warn({ err, tournamentId }, "manual bid cache warm failed after ACK");
  });
  return {
    bidAck: true as const,
    manualBidAck: true as const,
    eventVersion,
    ...delta,
  };
}

async function broadcastSoldDelta(
  tournamentId: number,
  sold: Pick<SoldDeltaFields, "playerId" | "teamId" | "amount">,
  invalidate: string[] = ["bids", "players"],
) {
  return serializeAuctionBroadcast(tournamentId, async () => {
    invalidateStateCache(tournamentId);
    invalidateAuctionBuildCache(tournamentId, "roster");
    const state = await getCachedOrBuildState(tournamentId);
    const publicVisible = await isTournamentAuctionPubliclyVisibleById(tournamentId);
    await emitSoldEvent(
      tournamentId,
      {
        revision: typeof state.revision === "number" ? state.revision : undefined,
        playerId: sold.playerId,
        teamId: sold.teamId,
        amount: sold.amount,
        lastOutcome: state.outcome,
        lastAction: state.lastAction ?? "",
        teamPurses: state.teamPurses,
        soldPlayersCount: state.soldPlayersCount as number,
        unsoldPlayersCount: state.unsoldPlayersCount as number,
        remainingPlayersCount: state.remainingPlayersCount as number,
        currentPlayerId: (state.currentPlayer as { id?: number } | null)?.id ?? null,
        currentBid: state.currentBid as number | null,
        currentBidTeamId: state.currentBidTeamId as number | null,
        timerEndsAt: state.timerEndsAt as string | null,
        timerType: state.timerType as string | null,
        lastSoldPlayer: state.lastSoldPlayer as SoldDeltaFields["lastSoldPlayer"],
      },
      invalidate,
      { publicVisible },
    );
    return state;
  });
}

// GET SSE stream
router.get("/tournaments/:tournamentId/auction/events", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const canViewPrivate = canViewUnactivatedAuctionState(req, tournament);
  const publicVisible = isTournamentAuctionPubliclyVisible(tournament);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  res.write(": connected\n\n");

  const client = addSseClient(tid, res, { isAuthorized: canViewPrivate });
  logger.info({ tournamentId: tid, clientCount: getSseClientCount(tid) }, "SSE client connected");

  const lastEventHeader = req.headers["last-event-id"];
  const afterVersion = lastEventHeader ? parseInt(String(lastEventHeader), 10) : 0;

  try {
    if (!canViewPrivate && !publicVisible) {
      const gatedEnvelope = {
        type: "auction_state",
        version: 0,
        tournamentId: tid,
        state: buildPublicGatedAuctionState(tid),
        invalidate: [] as string[],
      };
      res.write(`data: ${JSON.stringify(gatedEnvelope)}\n\n`);
    } else if (afterVersion > 0) {
      const missed = await getEventsAfter(tid, afterVersion, { includePrivate: canViewPrivate });
      const latestVersion = await getCurrentEventVersion(tid);
      const gap = latestVersion - afterVersion;

      if (afterVersion > latestVersion || gap > EVENT_BUFFER_MAX || (gap > 0 && missed.length < gap)) {
        logger.info(
          { tournamentId: tid, afterVersion, latestVersion, gap, missedCount: missed.length, action: "sse_resync_snapshot" },
          "SSE event sequence mismatch or gap — sending authoritative auction snapshot",
        );
        const state = await getCachedOrBuildState(tid);
        const version = Math.max(latestVersion, state.revision ?? 0);
        const envelope = {
          type: "auction_state",
          version,
          tournamentId: tid,
          serverTimeMs: state.serverTimeMs,
          state: compactAuctionStateForSse(state),
          invalidate: [] as string[],
        };
        res.write(formatSseFrame(version, envelope));
      } else {
        if (missed.length > 0) {
          logger.info(
            { tournamentId: tid, afterVersion, latestVersion, count: missed.length, action: "sse_replay_missed" },
            "SSE replaying missed events to reconnecting client",
          );
        }
        for (const event of missed) {
          res.write(formatSseFrame(event.version, event));
        }
      }
    } else {
      const state = await getCachedOrBuildState(tid);
      const version = Math.max(await getCurrentEventVersion(tid), state.revision ?? 0);
      const envelope = {
        type: "auction_state",
        version,
        tournamentId: tid,
        serverTimeMs: state.serverTimeMs,
        state: compactAuctionStateForSse(state),
        invalidate: [] as string[],
      };
      res.write(formatSseFrame(version || 1, envelope));
    }
  } catch (err) {
    logger.error({ err, tournamentId: tid }, "SSE initial state failed");
    res.write(`event: error\ndata: ${JSON.stringify({ error: "auction_state_unavailable" })}\n\n`);
  }

  const cleanup = () => {
    clearInterval(heartbeat);
    removeSseClient(client);
    req.off("close", cleanup);
    res.off("close", cleanup);
    logger.info({ tournamentId: tid, clientCount: getSseClientCount(tid) }, "SSE client disconnected");
  };

  const heartbeat = setInterval(() => {
    try { res.write("event: ping\ndata: {}\n\n"); } catch { cleanup(); }
  }, 12000);

  req.on("close", cleanup);
  res.on("close", cleanup);
});

// GET auction state
router.get("/tournaments/:tournamentId/auction", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const canViewPrivate = canViewUnactivatedAuctionState(req, tournament);
  const publicVisible = isTournamentAuctionPubliclyVisible(tournament);
  if (!canViewPrivate && !publicVisible) {
    res.json(buildPublicGatedAuctionState(tid));
    return;
  }
  try {
    res.json(await getCachedOrBuildState(tid));
  } catch (err) {
    if (err instanceof AuctionStateConsistencyError) {
      res.status(503).json({ error: err.message, code: err.code });
      return;
    }
    throw err;
  }
});

// PATCH/POST auction settings (e.g. owner bidding enable/disable)
const handleUpdateAuctionSettings = async (req: import("express").Request, res: import("express").Response) => {
  const tid = parseInt(req.params.tournamentId as string);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    ownerBiddingEnabled: z.boolean().optional(),
    allowOwnerSelfBidding: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings payload", details: parsed.error.issues });
    return;
  }

  let updated = false;
  const tournamentUpdate: Record<string, unknown> = {};

  if (parsed.data.ownerBiddingEnabled !== undefined) {
    const previousValue = tournament.ownerBiddingEnabled ?? true;
    const newValue = parsed.data.ownerBiddingEnabled;

    auditLog(req, {
      category: "auction",
      action: newValue ? "auction.owner_bidding_enabled" : "auction.owner_bidding_disabled",
      summary: `Online owner bidding ${newValue ? "enabled" : "disabled"}`,
      tournamentId: tid,
      resource: { type: "tournament", id: tid },
      metadata: {
        previousValue,
        newValue,
      },
    });

    tournamentUpdate.ownerBiddingEnabled = newValue;
    updated = true;
  }

  if (parsed.data.allowOwnerSelfBidding !== undefined) {
    const existingFeatures =
      (tournament.featuresJson && typeof tournament.featuresJson === "object"
        ? (tournament.featuresJson as Record<string, unknown>)
        : {});
    const previousValue = Boolean(existingFeatures.allowOwnerSelfBidding);
    const newValue = parsed.data.allowOwnerSelfBidding;

    auditLog(req, {
      category: "auction",
      action: newValue
        ? "auction.allow_owner_self_bidding_enabled"
        : "auction.allow_owner_self_bidding_disabled",
      summary: `Owner self-bidding ${newValue ? "enabled" : "disabled"}`,
      tournamentId: tid,
      resource: { type: "tournament", id: tid },
      metadata: {
        previousValue,
        newValue,
      },
    });

    tournamentUpdate.featuresJson = {
      ...existingFeatures,
      allowOwnerSelfBidding: newValue,
    };
    updated = true;
  }

  if (updated) {
    await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);
      await tx
        .update(tournamentsTable)
        .set(tournamentUpdate)
        .where(eq(tournamentsTable.id, tid));
      await bumpAuctionRevisionInTx(tx, tid);
    });

    invalidateAuctionBuildCache(tid, "static");
    invalidateStateCache(tid);
  }

  res.json(
    await broadcastPostCommitSafely(tid, "settings", async () => {
      const state = await getCachedOrBuildState(tid);
      await emitAuctionStateEvent(tid, state, ["static"]);
      return state;
    }),
  );
};

router.patch("/tournaments/:tournamentId/auction/settings", handleUpdateAuctionSettings);
router.post("/tournaments/:tournamentId/auction/settings", handleUpdateAuctionSettings);

// ── Operator session lock (one controlling tab per tournament) ───────────────

router.post("/tournaments/:tournamentId/auction/operator-lock/acquire", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const parsed = operatorLockBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid body" }); return; }
  const result = await acquireOperatorLock(tid, parsed.data.tabId, operatorOwnerId(req));
  res.json(result);
});

router.post("/tournaments/:tournamentId/auction/operator-lock/heartbeat", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const parsed = operatorLockBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid body" }); return; }
  const result = await heartbeatOperatorLock(tid, parsed.data.tabId, operatorOwnerId(req));
  res.json(result);
});

router.post("/tournaments/:tournamentId/auction/operator-lock/release", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const parsed = operatorLockBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid body" }); return; }
  await releaseOperatorLock(tid, parsed.data.tabId);
  res.json({ ok: true });
});

// POST force-takeover: authenticated organizer explicitly displaces the current lock holder.
// This is the safe "Take Over" path — the operator must confirm in the UI before calling
// this route, so it is never triggered by a transient network error.
router.post("/tournaments/:tournamentId/auction/operator-lock/takeover", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const parsed = operatorLockBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid body" }); return; }
  const result = await forceAcquireOperatorLock(tid, parsed.data.tabId, operatorOwnerId(req));
  auditLog(req, {
    category: "auction",
    action: "auction.operator_takeover",
    summary: "Operator session lock force-taken over",
    tournamentId: tid,
    resource: { type: "auction_session", id: tid },
    metadata: { tabId: parsed.data.tabId },
  });
  res.json(result);
});

// POST start / resume auction
router.post("/tournaments/:tournamentId/auction/start", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const session = await getOrCreateSession(tid);

  if (tournament?.status === "completed" || session.status === "completed") {
    res.status(409).json({ error: "Tournament or auction is completed and cannot be started or resumed." });
    return;
  }

  // Block if admin-locked, UNLESS a super-admin reset happened AFTER the lock was applied.
  // A reset (lastResetAt > adminLockedAt) explicitly supersedes the lock and restores the
  // tournament to a runnable state — treating the stale adminLocked flag as a hard block
  // would incorrectly prevent valid live auctions from starting.
  if (tournament?.adminLocked) {
    const lockedAt = tournament.adminLockedAt ? new Date(tournament.adminLockedAt).getTime() : 0;
    const resetAt = tournament.lastResetAt ? new Date(tournament.lastResetAt).getTime() : 0;
    if (resetAt <= lockedAt) {
      res.status(403).json({ error: "This tournament has been locked by the admin. No further auction operations are allowed." });
      return;
    }
    // Reset happened after the lock — clear the stale flag so future starts don't re-evaluate
    await db.update(tournamentsTable)
      .set({ adminLocked: false, adminLockedAt: null })
      .where(eq(tournamentsTable.id, tid));
  }

  if (tournament?.localModeEnabled && session.status === "idle") {
    const guard = evaluateVenueAuctionGuard({
      localModeEnabled: true,
      cloudSessionStatus: session.status,
      lastMirrorAt: tournament.exportTokenLastMirrorAt,
    });
    if (guard.blockCloudStart) {
      res.status(409).json({ error: guard.blockCloudStartReason });
      return;
    }
  }

  // Readiness gate — first start only (idle → active). Resume from pause skips validation.
  if (session.status === "idle" && tournament) {
    const [{ count: teamCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(teamsTable)
      .where(eq(teamsTable.tournamentId, tid));
    const [{ count: playerCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(playersTable)
      .where(eq(playersTable.tournamentId, tid));

    const readinessMode: AuctionReadinessMode =
      tournament.licenseStatus === "active" ? "live" : "trial";
    const issues = validateAuctionReadiness(
      tournamentToReadinessInput(tournament, teamCount, playerCount),
      readinessMode,
    );
    if (issues.length > 0) {
      res.status(400).json({
        error: "Auction is not ready.",
        issues: issues.map((i) => i.message),
      });
      return;
    }
  }

  const timerSecs = tournament?.timerSeconds ?? 30;

  // On resume: restore the remaining timer that was frozen on pause
  let isFirstStart = session.status === "idle";
  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    const [freshSession] = await tx
      .select()
      .from(auctionSessionsTable)
      .where(eq(auctionSessionsTable.tournamentId, tid))
      .for("update")
      .limit(1);
    const currentStatus = freshSession?.status ?? session.status;
    isFirstStart = currentStatus === "idle";
    const patch: Record<string, unknown> = {
      status: "active",
      lastAction: isFirstStart ? "Auction started" : "Auction resumed",
      timerSeconds: timerSecs,
      displayCountdown: null,
      revision: sql`COALESCE(revision, 0) + 1`,
    };
    if (isFirstStart) {
      Object.assign(patch, liveAuctionSessionWrite(freshSession?.obsContextJson ?? session.obsContextJson));
      patch.fortuneWheelActive = false;
      patch.wheelSpinning = false;
      patch.wheelWinner = null;
    }
    const pausedRem = freshSession?.pausedTimeRemaining ?? session.pausedTimeRemaining;
    const activePid = freshSession?.currentPlayerId ?? session.currentPlayerId;
    if (pausedRem && pausedRem > 0 && activePid) {
      patch.timerEndsAt = new Date(Date.now() + pausedRem * 1000).toISOString();
      patch.pausedTimeRemaining = null;
    }
    await tx.update(auctionSessionsTable).set(patch).where(eq(auctionSessionsTable.tournamentId, tid));
    await tx.update(tournamentsTable).set({ status: "active" }).where(eq(tournamentsTable.id, tid));
  });
  invalidatePublicAuctionVisibilityCache(tid);

  if (isFirstStart) {
    rememberLedOverlayPatch(tid, { displayOverlay: null, teamPurseViewActive: false });
  }

  // Fire-and-forget push notification — only on the first true start (idle → active),
  // not on every resume from pause, to avoid repeated notifications to owners.
  if (session.status === "idle") {
    import("./push").then(({ sendPushToTournament }) => {
      sendPushToTournament(tid, {
        title: "Auction is Live!",
        body:  "Your auction has started — open BidWar to place your bids.",
      }).catch(() => {});
    }).catch(() => {});
  }

  auditLog(req, {
    category: "auction",
    action: session.status === "idle" ? "auction.started" : "auction.resumed",
    summary: session.status === "idle" ? "Auction started" : "Auction resumed",
    tournamentId: tid,
    resource: { type: "auction_session", id: tid },
  });

  bumpTournamentInsights(tid);
  res.json(await broadcastState(tid));
});

// POST pause auction
router.post("/tournaments/:tournamentId/auction/pause", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  const session = await getOrCreateSession(tid);

  if (tournament?.status === "completed" || session.status === "completed") {
    res.status(409).json({ error: "Tournament or auction is completed and cannot be paused." });
    return;
  }

  // Idempotency: if already paused, do not re-evaluate pausedTimeRemaining (which would wipe it to null)
  if (session.status === "paused") {
    res.json(await broadcastState(tid));
    return;
  }

  // Capture remaining timer so it can be restored on resume
  let pausedTimeRemaining: number | null = null;
  if (session.timerEndsAt) {
    const remaining = Math.ceil((new Date(session.timerEndsAt).getTime() - Date.now()) / 1000);
    pausedTimeRemaining = remaining > 0 ? remaining : null;
  }

  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    await tx
      .update(auctionSessionsTable)
      .set({
        status: "paused",
        lastAction: "Auction paused",
        timerEndsAt: null,
        pausedTimeRemaining,
        revision: sql`COALESCE(revision, 0) + 1`,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    await tx.update(tournamentsTable).set({ status: "paused" }).where(eq(tournamentsTable.id, tid));
  });
  auditLog(req, {
    category: "auction",
    action: "auction.paused",
    summary: "Auction paused",
    tournamentId: tid,
    resource: { type: "auction_session", id: tid },
    metadata: { pausedTimeRemaining },
  });
  bumpTournamentInsights(tid);
  res.json(await broadcastState(tid));
});

// POST next player
router.post("/tournaments/:tournamentId/auction/next-player", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    playerId: z.number().int().optional(),
    mode: z.enum(["sequential", "random", "manual"]).optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  if (parsed.data.expectedRevision === undefined) {
    res.status(426).json({ error: UPGRADE_REQUIRED_MSG, code: "upgrade_required" });
    return;
  }

  const { playerId, mode, expectedRevision } = parsed.data;
  const timerSecs = tournament?.timerSeconds ?? 30;

  const session = await getOrCreateSession(tid);
  if ((session.revision ?? 0) !== expectedRevision) {
    res.status(409).json({
      error: "Auction state changed — a new action occurred before your next-player request. Please refresh.",
      hint: "stale_next_player",
    });
    return;
  }
  if (session.currentPlayerId) {
    res.status(400).json({ error: "Finish the current player (Sold, Unsold, or Defer) before loading the next player" });
    return;
  }
  if (session.timerEndsAt && new Date(session.timerEndsAt).getTime() > Date.now()) {
    res.status(400).json({ error: "Stop bidding before loading the next player" });
    return;
  }
  // Capture revision for optimistic concurrency — prevents two simultaneous
  // next-player calls from both committing (last-writer-wins race).
  const nextPlayerRevision = expectedRevision;

  // Parse active category filter
  let activeCatIds: number[] | null = null;
  try {
    if (session.activeCategoryIds) activeCatIds = JSON.parse(session.activeCategoryIds);
  } catch { /* ignore */ }

  // Parse deferred player IDs (bring-later queue)
  let deferredIds: number[] = [];
  try { if (session.deferredPlayerIds) deferredIds = JSON.parse(session.deferredPlayerIds); } catch { /* ignore */ }

  let selectedPlayerId: number | null = null;
  let selectedPlayerRow: typeof playersTable.$inferSelect | null = null;
  let newDeferredIds = deferredIds;
  let newRandomDrawQueue: string | null = session.randomDrawQueue ?? null;

  if (playerId) {
    // Manual selection — verify player belongs to this tournament and is still available
    const [pickedPlayer] = await db
      .select()
      .from(playersTable)
      .where(
        and(
          eq(playersTable.id, playerId),
          eq(playersTable.tournamentId, tid),
          eq(playersTable.status, "available"),
        ),
      );
    if (!pickedPlayer) {
      res.status(400).json({ error: "Selected player is not available in this tournament" });
      return;
    }
    selectedPlayerId = pickedPlayer.id;
    selectedPlayerRow = pickedPlayer;
    newRandomDrawQueue = removePlayerFromFairQueue(session.randomDrawQueue, playerId);
    if (deferredIds.includes(playerId)) {
      newDeferredIds = deferredIds.filter(id => id !== playerId);
    }
  } else {
    const effectiveMode = mode ?? normalizePlayerSelectionMode(tournament?.playerSelectionMode);
    if (effectiveMode === "manual") {
      res.status(400).json({ error: "Manual pick mode is active — select a player from the queue." });
      return;
    }

    // Build base conditions
    const baseConditions = [eq(playersTable.tournamentId, tid), eq(playersTable.status, "available")];
    if (activeCatIds && activeCatIds.length > 0) baseConditions.push(inArray(playersTable.categoryId, activeCatIds));

    const allAvailable = await db.select().from(playersTable).where(and(...baseConditions));

    // Non-deferred players come first; fall back to deferred only when pool is empty
    const nonDeferred = allAvailable.filter(p => !deferredIds.includes(p.id));
    const pool = nonDeferred.length > 0 ? nonDeferred : allAvailable.filter(p => deferredIds.includes(p.id));

    const pick = selectPlayerFromPool(
      pool,
      effectiveMode,
      session,
    );
    if (pick) {
      selectedPlayerId = pick.playerId;
      newRandomDrawQueue = pick.randomDrawQueue;
      // If selected player came from the deferred list, remove them from it
      if (deferredIds.includes(pick.playerId)) {
        newDeferredIds = deferredIds.filter(id => id !== pick.playerId);
      }
    }
  }

  if (!selectedPlayerId) {
    await handleAvailablePoolExhausted(tid);
    res.json(await broadcastState(tid, ["players"]));
    return;
  }

  const [selectedPlayer] = selectedPlayerRow
    ? [selectedPlayerRow]
    : await db
        .select()
        .from(playersTable)
        .where(eq(playersTable.id, selectedPlayerId));

  const openingBid = await resolveOpeningBidForPlayer(
    tid,
    selectedPlayer,
    session.reAuctionStrategyJson,
  );
  // Optimistic concurrency: only commit if no other next-player call mutated
  // the session since we read it (prevents concurrent random-draw queue corruption).
  // Compute liveAuctionSessionWrite INSIDE the lock from fresh obsContextJson so a
  // concurrent presentation mutation cannot be overwritten or resurrected.
  let returnToLive = liveAuctionSessionWrite(session.obsContextJson);
  const nextPlayerCommitted = await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    const [freshSession] = await tx
      .select({ obsContextJson: auctionSessionsTable.obsContextJson })
      .from(auctionSessionsTable)
      .where(eq(auctionSessionsTable.tournamentId, tid))
      .for("update")
      .limit(1);
    returnToLive = liveAuctionSessionWrite(freshSession?.obsContextJson ?? session.obsContextJson);
    return tx
    .update(auctionSessionsTable)
    .set({
      status: "active",
      currentPlayerId: selectedPlayerId,
      currentPlayerStartedAt: new Date(),
      currentBid: openingBid,
      currentBidTeamId: null,
      timerSeconds: timerSecs,
      timerEndsAt: null,
      timerType: null,
      pausedTimeRemaining: null,
      manualBiddingStage: null,
      manualBidRoundId: null,
      deferredPlayerIds: newDeferredIds.length > 0 ? JSON.stringify(newDeferredIds) : null,
      randomDrawQueue: newRandomDrawQueue,
      displayCountdown: null,
      lastAction: `Now bidding: ${selectedPlayer.name}`,
      lastOutcome: null,
      revision: sql`COALESCE(revision, 0) + 1`,
      ...returnToLive,
    })
    .where(and(
      eq(auctionSessionsTable.tournamentId, tid),
      sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${nextPlayerRevision}`,
    ))
    .returning({ id: auctionSessionsTable.id });
  });

  // Log player auction start only if our update actually committed.
  // If a concurrent call won the race (0 rows updated), we skip the log and
  // broadcast the current state — the operator sees whatever the winning call
  // selected, which is correct.
  if (nextPlayerCommitted.length === 0) {
    res.status(409).json({
      error: "Auction state changed — a new action occurred before your next-player request. Please refresh.",
      hint: "stale_next_player",
    });
    return;
  }

  if (nextPlayerCommitted.length > 0) {
    // Every committed player nomination gets the LED reveal, including manual
    // pool picks and sequential draws. The reveal targets the committed player.
    recordRandomPlayerReveal(tid, selectedPlayer.id);
    // A layout click remembers its overlay for a few seconds. Pin live auction
    // so the broadcast rebuild cannot put Team / Player / Top 5 back on screen.
    rememberLedOverlayPatch(tid, returnToLive);
    logPlayerAuctionStart({
      tournamentId: tid,
      playerId: selectedPlayer.id,
      globalPlayerId: (selectedPlayer as any).globalPlayerId ?? null,
      categoryId: selectedPlayer.categoryId,
      sport: tournament?.sport ?? "cricket",
      playerName: selectedPlayer.name,
      playerRole: selectedPlayer.role,
      playerAge: selectedPlayer.age,
      playerCity: selectedPlayer.city,
      basePrice: selectedPlayer.basePrice,
      playerSnapshotJson: JSON.stringify(selectedPlayer),
    });
  }

  res.json(await broadcastPostCommitSafely(tid, "next-player", () => broadcastState(tid, ["players"])));
});

// POST place bid
router.post("/tournaments/:tournamentId/auction/bid", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    teamId: z.number().int(),
    amount: z.number().int(),
    accessCode: z.string().optional(),
    confirmSelfBid: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const { teamId, amount, accessCode, confirmSelfBid } = parsed.data;
  const rawIdempotencyKey = req.header("idempotency-key")?.trim();
  let idempotencyKey: string | undefined;
  if (rawIdempotencyKey) {
    const keyParse = z.string().uuid().safeParse(rawIdempotencyKey);
    if (!keyParse.success) {
      res.status(400).json({ error: "Invalid Idempotency-Key header (must be a UUID)" });
      return;
    }
    idempotencyKey = keyParse.data;
  }

  const session = await getOrCreateSession(tid);
  // Capture revision before any concurrent writes — used for the optimistic
  // concurrency check at the end of this handler to prevent two simultaneous
  // bids from both succeeding on the same session state.
  const currentRevision = session.revision ?? 0;

  if (tournament && tournament.ownerBiddingEnabled === false) {
    res.status(403).json({
      success: false,
      error: "OWNER_BIDDING_DISABLED",
      message: "Online owner bidding is currently disabled by the organizer.",
    });
    return;
  }

  const team = await requireTeamInTournament(res, tid, teamId);
  if (!team) return;
  if (!team.isBiddingEnabled) { res.status(400).json({ error: "Bidding disabled for this team" }); return; }

  // Owner Session & Access-Code Authorization (P0-B & P0-C hardening)
  const { requireVerifiedOwnerSession, createVerifiedOwnerSession } = await import("../lib/owner-session");
  const ownerAuth = await requireVerifiedOwnerSession(req, tid, teamId);
  let isVerifiedOwner = ownerAuth.ok;
  let isOrganizerOverride = false;

  if (!isVerifiedOwner) {
    const isOrganizer = isTournamentOrganizer(req, tid, tournament?.organizerId);
    if (isOrganizer) {
      isOrganizerOverride = true;
    } else {
      // Non-organizer callers without session cookie must supply the access code to establish session
      const teamCode = (team.accessCode ?? "").trim();
      const suppliedCode = (accessCode ?? "").trim();

      if (!teamCode) {
        res.status(403).json({ error: "Owner session required for this team" });
        return;
      }

      // Timing-safe comparison — prevents timing-based brute-force attacks.
      const a = teamCode.toUpperCase();
      const b = suppliedCode.toUpperCase();
      let timingSafeResult = a.length === b.length;
      if (timingSafeResult) {
        let diff = 0;
        for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
        timingSafeResult = diff === 0;
      }
      if (!timingSafeResult) {
        res.status(403).json({ error: "Invalid access code" });
        return;
      }

      // Automatically issue verified owner session cookie so future bids are authenticated
      await createVerifiedOwnerSession(res, tid, teamId, req);
      isVerifiedOwner = true;
    }
  }

  // Durable idempotency check (after authentication, before bid-amount/leader guards
  // so a lost-ACK retry for an already-committed bid replays cleanly).
  const idempotencyFingerprint = idempotencyKey
    ? JSON.stringify({
        tournamentId: tid,
        teamId,
        playerId: session.currentPlayerId,
        amount,
      })
    : undefined;

  if (idempotencyKey && idempotencyFingerprint) {
    const [existingIdempotency] = await db
      .select({
        status: bidIdempotencyKeysTable.status,
        responseStatus: bidIdempotencyKeysTable.responseStatus,
        responseBody: bidIdempotencyKeysTable.responseBody,
        payloadFingerprint: bidIdempotencyKeysTable.payloadFingerprint,
      })
      .from(bidIdempotencyKeysTable)
      .where(
        and(
          eq(bidIdempotencyKeysTable.tournamentId, tid),
          eq(bidIdempotencyKeysTable.teamId, teamId),
          eq(bidIdempotencyKeysTable.idempotencyKey, idempotencyKey),
        ),
      );

    if (existingIdempotency && existingIdempotency.status === "committed") {
      if (existingIdempotency.payloadFingerprint === idempotencyFingerprint) {
        const storedBody =
          existingIdempotency.responseBody &&
          typeof existingIdempotency.responseBody === "object"
            ? (existingIdempotency.responseBody as Record<string, unknown>)
            : {};
        res.status(existingIdempotency.responseStatus).json({
          ...storedBody,
          idempotentReplay: true,
        });
        return;
      }
      res.status(409).json({
        error: "Idempotency key already used with different bid parameters.",
        hint: "stale_bid",
      });
      return;
    }
  }

  if (!session.currentPlayerId) { res.status(400).json({ error: "No player currently up for bid" }); return; }
  if (session.status !== "active") { res.status(400).json({ error: "Auction is not active" }); return; }
  if (session.manualBiddingStage != null) {
    res.status(409).json({
      error: "Manual floor bidding is currently active for this player. Online bidding is blocked.",
      hint: "manual_bidding_active",
    });
    return;
  }
  if (!session.timerEndsAt || new Date(session.timerEndsAt).getTime() <= Date.now()) {
    res.status(400).json({ error: "Bidding is not open — operator must start the timer first" });
    return;
  }

  const bidIncrement = await resolveActiveBidIncrement(tid, session);
  const bidValidation = validateBidAmount(amount, {
    currentBid: session.currentBid,
    bidIncrement,
    currentBidTeamId: session.currentBidTeamId,
  });
  if (!bidValidation.ok) {
    res.status(400).json({ error: bidValidation.error });
    return;
  }

  // Double-bid prevention — same team can't bid if already leading
  if (session.currentBidTeamId === teamId) {
    res.status(409).json({ error: "Your team is already the highest bidder" });
    return;
  }

  // ── Conflict of Interest: Self-Bidding Prevention (P0-C) ─────────────────────
  let selfBidConfirmed = false;
  if (session.currentPlayerId) {
    const [currentPlayer] = await db
      .select()
      .from(playersTable)
      .where(eq(playersTable.id, session.currentPlayerId));

    const rawPlayerDigits = currentPlayer?.mobileNumber ? currentPlayer.mobileNumber.replace(/\D/g, "").slice(-10) : "";
    const rawOwnerDigits = team.ownerMobile ? team.ownerMobile.replace(/\D/g, "").slice(-10) : "";
    const rawOrganizerDigits = tournament?.organizerMobile ? tournament.organizerMobile.replace(/\D/g, "").slice(-10) : "";

    const isSelfBidding = Boolean(
      currentPlayer && (
        ((currentPlayer.playerTag === "owner" || currentPlayer.playerTag === "co_owner") && currentPlayer.playerTagTeamId === teamId) ||
        (rawPlayerDigits && rawOwnerDigits && rawPlayerDigits === rawOwnerDigits)
      )
    );

    const isOrganizerTeam = Boolean(
      (rawOrganizerDigits && rawOwnerDigits && rawOrganizerDigits === rawOwnerDigits) ||
      (tournament?.organizerEmail && team.ownerEmail && tournament.organizerEmail.trim().toLowerCase() === team.ownerEmail.trim().toLowerCase())
    );

    // Only flag organizer self-bidding when the bidding team itself is the organizer's team;
    // unrelated teams bidding on a player who shares the organizer's mobile are not self-bidding.
    const isOrganizerSelfBidding = Boolean(
      isOrganizerOverride &&
      isOrganizerTeam &&
      currentPlayer &&
      rawOrganizerDigits &&
      rawPlayerDigits &&
      rawPlayerDigits === rawOrganizerDigits
    );

    const tournamentFeatures = (tournament as any)?.featuresJson || {};
    const allowOwnerSelfBidding = Boolean(tournamentFeatures.allowOwnerSelfBidding);

    if ((isSelfBidding || isOrganizerSelfBidding) && !allowOwnerSelfBidding) {
      if (tournamentFeatures.strictConflictPolicy) {
        res.status(403).json({
          error: "CONFLICT_OF_INTEREST_PROHIBITED",
          message: "Self-bidding is prohibited under strict tournament conflict policy.",
        });
        return;
      }

      if (!isOrganizerOverride) {
        res.status(403).json({
          error: "SELF_BIDDING_DISALLOWED",
          message: "Team owners and organizers cannot bid on their own player profile.",
        });
        return;
      }

      if (confirmSelfBid !== true) {
        res.status(400).json({
          error: "SELF_BIDDING_CONFIRMATION_REQUIRED",
          message: "This team's owner matches the player on stage. Confirm to place a proxy bid or allow self-bidding.",
          requiresConfirmation: true,
          conflictType: isOrganizerSelfBidding ? "organizer_self_bid" : "owner_self_bid",
        });
        return;
      }

      selfBidConfirmed = true;
    }
  }

  // Trial mode: only the first N teams (by ID) may bid — same gate as manual-sell / owner panel
  if (!(await assertTeamAllowedInTrialAuction(res, tournament, tid, teamId))) return;

  const protection = await computeTeamPurseProtection(tid, teamId, {
    team: { purse: team.purse, purseUsed: team.purseUsed },
  });
  const { maxAllowedBid, maximumSquadSize } = protection;

  // Max squad check — count players already on this team
  if (maximumSquadSize > 0) {
    const allPlayers = await db
      .select({ id: playersTable.id, status: playersTable.status, teamId: playersTable.teamId, isNonPlayingMember: playersTable.isNonPlayingMember })
      .from(playersTable)
      .where(eq(playersTable.tournamentId, tid));
    // Non-playing members don't count toward squad-slot limits
    const playersBought = allPlayers.filter(
      (p) => p.teamId === teamId && (p.status === "sold" || p.status === "retained") && !p.isNonPlayingMember
    ).length;
    if (playersBought >= maximumSquadSize) {
      res.status(400).json({ error: `Maximum squad size reached — this team already has ${playersBought} player${playersBought !== 1 ? "s" : ""} (limit: ${maximumSquadSize})` });
      return;
    }
  }

  // Category max players check — if current player belongs to a category with a max, enforce it
  if (session.currentPlayerId) {
    const [bidPlayer] = await db
      .select({ categoryId: playersTable.categoryId })
      .from(playersTable)
      .where(eq(playersTable.id, session.currentPlayerId));
    if (bidPlayer?.categoryId) {
      const [bidCat] = await db
        .select({ maxPlayers: categoriesTable.maxPlayers, name: categoriesTable.name })
        .from(categoriesTable)
        .where(eq(categoriesTable.id, bidPlayer.categoryId));
      if (bidCat?.maxPlayers && bidCat.maxPlayers > 0) {
        const catPlayers = await db
          .select({ id: playersTable.id, isNonPlayingMember: playersTable.isNonPlayingMember })
          .from(playersTable)
          .where(
            and(
              eq(playersTable.tournamentId, tid),
              eq(playersTable.teamId, teamId),
              eq(playersTable.categoryId, bidPlayer.categoryId),
              inArray(playersTable.status, ["sold", "retained"])
            )
          );
        // Non-playing members don't count toward category limits either
        const catPlayerCount = catPlayers.filter((p) => !p.isNonPlayingMember).length;
        if (catPlayerCount >= bidCat.maxPlayers) {
          res.status(400).json({
            error: `Category limit reached — your team already has the maximum ${bidCat.maxPlayers} player${bidCat.maxPlayers !== 1 ? "s" : ""} in the "${bidCat.name}" category`,
          });
          return;
        }
      }
    }
  }

  if (amount > maxAllowedBid) {
    res.status(400).json({ error: formatPurseProtectionBidError(protection) });
    return;
  }

  const timerDurationSecs = computeBidTimerDuration(session, tournament);
  const newTimerEndsAt = new Date(Date.now() + timerDurationSecs * 1000).toISOString();

  // Optimistic concurrency: only commit if no other bid or operator action has mutated the session
  // since we read it. COALESCE handles existing rows created before this column.
  // If 0 rows are updated, a concurrent bid or auction state change won the race — return 409.
  const committed = await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    const updated = await tx
      .update(auctionSessionsTable)
      .set({
        currentBid: amount,
        currentBidTeamId: teamId,
        timerEndsAt: newTimerEndsAt,
        timerType: "bid",
        pausedTimeRemaining: null,
        revision: sql`COALESCE(revision, 0) + 1`,
        lastAction: `${team.name} bid ₹${amount.toLocaleString("en-IN")}`,
      })
      .where(and(
        eq(auctionSessionsTable.tournamentId, tid),
        sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${currentRevision}`,
        eq(auctionSessionsTable.currentPlayerId, session.currentPlayerId!),
        eq(auctionSessionsTable.status, "active"),
        isNull(auctionSessionsTable.manualBiddingStage),
      ))
      .returning({
        id: auctionSessionsTable.id,
        revision: auctionSessionsTable.revision,
      });

    if (updated.length > 0 && idempotencyKey && idempotencyFingerprint) {
      const committedRevision = updated[0].revision ?? currentRevision + 1;
      await tx
        .insert(bidIdempotencyKeysTable)
        .values({
          tournamentId: tid,
          teamId,
          idempotencyKey,
          payloadFingerprint: idempotencyFingerprint,
          responseStatus: 200,
          responseBody: {
            bidAck: true,
            eventVersion: committedRevision,
            playerId: session.currentPlayerId!,
            currentBid: amount,
            currentBidTeamId: teamId,
            currentBidTeamName: team.name,
            currentBidTeamColor: team.color ?? null,
            currentBidTeamLogoUrl: team.logoUrl ?? null,
            timerEndsAt: newTimerEndsAt,
            timerType: "bid",
          },
          status: "committed",
        })
        .onConflictDoNothing();
    }

    return updated;
  });

  if (committed.length === 0) {
    res.status(409).json({
      error: "A concurrent bid or auction state change occurred — please refresh and bid again.",
      hint: "stale_bid",
    });
    return;
  }

  // Log bid event (fire-and-forget — never blocks the response)
  logBidEvent({
    tournamentId: tid,
    playerId: session.currentPlayerId!,
    globalPlayerId: null,
    teamId,
    sport: tournament?.sport ?? "cricket",
    bidAmount: amount,
    previousBidAmount: session.currentBid,
    timerEndsAt: session.timerEndsAt,
    isManualBid: isOrganizerOverride,
  });

  auditLog(req, {
    category: "auction",
    action: isOrganizerOverride ? "auction.organizer_proxy_bid" : "auction.bid_placed",
    summary: isOrganizerOverride
      ? `Organizer placed proxy bid of ₹${amount.toLocaleString("en-IN")} on behalf of "${team.name}"`
      : `${team.name} placed bid of ₹${amount.toLocaleString("en-IN")}`,
    severity: isOrganizerOverride ? "warning" : "info",
    tournamentId: tid,
    playerId: session.currentPlayerId!,
    teamId,
    actor: isOrganizerOverride
      ? {
          type: "tournament_organizer",
          id: String(req.jwtUser?.organizerAccountId || tournament?.organizerId || "organizer"),
          label: (req.jwtUser as any)?.name || tournament?.organizerName || "Organizer",
        }
      : {
          type: "team_owner",
          id: String(teamId),
          label: team.ownerName || team.name,
        },
    metadata: {
      amount,
      isProxyBid: isOrganizerOverride,
      ...(selfBidConfirmed ? { selfBidConfirmed: true } : {}),
      bidIncrement,
    },
  });

  const nextBidIncrement = await resolveActiveBidIncrement(tid, {
    ...session,
    currentBid: amount,
  });

  const responsePayload = await broadcastBidDelta(tid, {
    playerId: session.currentPlayerId!,
    currentBid: amount,
    currentBidTeamId: teamId,
    currentBidTeamName: team.name,
    currentBidTeamColor: team.color ?? null,
    currentBidTeamLogoUrl: team.logoUrl ?? null,
    timerEndsAt: newTimerEndsAt,
    timerType: "bid",
    lastAction: `${team.name} bid ₹${amount.toLocaleString("en-IN")}`,
    bidIncrement: nextBidIncrement,
  });

  if (idempotencyKey && idempotencyFingerprint) {
    await db
      .update(bidIdempotencyKeysTable)
      .set({ responseBody: responsePayload })
      .where(
        and(
          eq(bidIdempotencyKeysTable.tournamentId, tid),
          eq(bidIdempotencyKeysTable.teamId, teamId),
          eq(bidIdempotencyKeysTable.idempotencyKey, idempotencyKey),
        ),
      );
  }

  res.json(responsePayload);
});

// POST sell player (to highest bidder)
router.post("/tournaments/:tournamentId/auction/sell", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  // Optional sell-confirmation guard: the operator UI sends these fields so the
  // server can detect if a new bid arrived between when the operator saw the
  // leading bid and when this request reached the server.
  const sellBodySchema = z.object({
    expectedBidTeamId: z.number().int().optional(),
    expectedBidAmount: z.number().int().optional(),
    expectedRevision: z.number().int().optional(),
  });
  const sellBody = sellBodySchema.safeParse(req.body ?? {});
  const sellConfirmation = sellBody.success ? sellBody.data : {};

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;
  if (session.manualBiddingStage != null) {
    res.status(409).json({
      error: "Manual floor bidding is active. Close bidding and confirm sale via manual sell.",
      hint: "manual_bidding_active",
    });
    return;
  }
  if (!session.currentPlayerId || !session.currentBidTeamId) {
    res.status(400).json({ error: "No current player or bidder" });
    return;
  }

  if (!(await assertTeamAllowedInTrialAuction(res, tournament, tid, session.currentBidTeamId))) return;

  // Phase 3 sell-race guard: if the operator sent expected values, verify that
  // the auction state still matches what they saw when they clicked SELL.
  // If a new bid arrived in flight, return 409 so the UI can confirm with the
  // actual current leader instead of selling to the wrong team.
  if (sellConfirmation.expectedBidTeamId !== undefined &&
      sellConfirmation.expectedBidTeamId !== session.currentBidTeamId) {
    res.status(409).json({
      error: "Auction state changed — a new bid arrived before your sell request. Please confirm the current leader.",
      currentBidTeamId: session.currentBidTeamId,
      currentBid: session.currentBid,
      hint: "sell_race",
    });
    return;
  }
  if (sellConfirmation.expectedBidAmount !== undefined &&
      sellConfirmation.expectedBidAmount !== session.currentBid) {
    res.status(409).json({
      error: "Auction state changed — the bid amount changed before your sell request. Please confirm the current bid.",
      currentBidTeamId: session.currentBidTeamId,
      currentBid: session.currentBid,
      hint: "sell_race",
    });
    return;
  }
  if (sellConfirmation.expectedRevision !== undefined &&
      session.revision !== null && session.revision !== undefined &&
      sellConfirmation.expectedRevision !== session.revision) {
    res.status(409).json({
      error: "Auction state changed — a new action occurred before your sell request. Please refresh.",
      currentBidTeamId: session.currentBidTeamId,
      currentBid: session.currentBid,
      hint: "stale_sell",
    });
    return;
  }

  const playerId = session.currentPlayerId;
  const teamId = session.currentBidTeamId;
  const soldAmount = session.currentBid ?? 0;
  const expectedRevision = sellConfirmation.expectedRevision ?? (session.revision ?? 0);
  const auctionStartedAt = session.currentPlayerStartedAt
    ? new Date(session.currentPlayerStartedAt)
    : null;

  class SellTransactionAbortError extends Error {
    constructor(public reason: "stale_sell" | "player_not_available") {
      super(`Sell transaction aborted: ${reason}`);
      this.name = "SellTransactionAbortError";
    }
  }

  // All four table writes are atomic: a mid-flight server failure or race cannot leave
  // players sold while purse is unchanged, bids recorded without a sold player,
  // or a stale SELL overwriting a newer winning bid.
  let sellResult: { soldPlayer: any; team: any };
  try {
    sellResult = await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
      const [txPlayer] = await tx.select().from(playersTable).where(eq(playersTable.id, playerId));
      const [txTeam] = await tx.select().from(teamsTable).where(eq(teamsTable.id, teamId));

      // 1. Atomic session CAS guard: verify session revision, player, leader team, and amount.
      // If a concurrent bid or operator action modified the session in-flight, 0 rows match.
      const updatedSessions = await tx
        .update(auctionSessionsTable)
        .set({
          currentPlayerId: null,
          currentPlayerStartedAt: null,
          currentBid: null,
          currentBidTeamId: null,
          timerEndsAt: null,
          timerType: null,
          pausedTimeRemaining: null,
          manualBiddingStage: null,
          manualBidRoundId: null,
          // Bump revision so any in-flight bid (concurrent with this sell) returns
          // stale_bid instead of silently overwriting the sold state.
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: `SOLD: ${txPlayer?.name ?? "Player"} to ${txTeam?.name ?? "Team"} for ₹${soldAmount.toLocaleString("en-IN")}`,
          lastOutcome: JSON.stringify({
            type: "sold",
            playerId,
            playerName: txPlayer?.name ?? "Player",
            photoUrl: txPlayer?.photoUrl ?? null,
            teamId,
            teamName: txTeam?.name ?? null,
            teamColor: txTeam?.color ?? null,
            teamLogoUrl: txTeam?.logoUrl ?? null,
            amount: soldAmount,
            isManual: false,
          }),
        })
        .where(and(
          eq(auctionSessionsTable.tournamentId, tid),
          sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${expectedRevision}`,
          eq(auctionSessionsTable.currentPlayerId, playerId),
          eq(auctionSessionsTable.currentBidTeamId, teamId),
          eq(auctionSessionsTable.currentBid, soldAmount),
        ))
        .returning();

      if (updatedSessions.length === 0) {
        throw new SellTransactionAbortError("stale_sell");
      }

      // 2. Atomic status transition: player can only be sold if currently 'available'.
      // If a concurrent, duplicate, or retried SELL request already transitioned the player,
      // this update matches 0 rows and cleanly aborts before any financial mutation.
      const updatedPlayers = await tx
        .update(playersTable)
        .set({ status: "sold", teamId, soldPrice: soldAmount })
        .where(and(
          eq(playersTable.id, playerId),
          eq(playersTable.status, "available"),
        ))
        .returning();

      if (updatedPlayers.length === 0) {
        throw new SellTransactionAbortError("player_not_available");
      }

      const txSoldPlayer = updatedPlayers[0];

      // 3. Phase 6: atomic purse increment — no read-modify-write, no lost update
      await tx
        .update(teamsTable)
        .set({ purseUsed: sql`COALESCE(purse_used, 0) + ${soldAmount}` })
        .where(eq(teamsTable.id, teamId));

      // 4. Record winning bid
      await tx.insert(bidsTable).values({ tournamentId: tid, playerId, teamId, amount: soldAmount });

      return { soldPlayer: txSoldPlayer, team: txTeam };
    });
  } catch (err: any) {
    if (err instanceof SellTransactionAbortError || err?.name === "SellTransactionAbortError") {
      if (err.reason === "stale_sell") {
        const freshSession = await getOrCreateSession(tid);
        res.status(409).json({
          error: "Auction state changed — a new bid arrived before your sell request. Please confirm the current leader.",
          currentBidTeamId: freshSession.currentBidTeamId,
          currentBid: freshSession.currentBid,
          hint: "stale_sell",
        });
        return;
      }
      res.status(409).json({
        error: "This player has already been sold or is no longer available.",
        hint: "already_sold",
      });
      return;
    }
    throw err;
  }

  const { soldPlayer, team } = sellResult;

  if (tournament?.officialActivatedAt) {
    // Fire-and-forget WhatsApp notification with dynamic Player Sold poster
    void notifyPlayerSold({
      mobile: soldPlayer?.mobileNumber ?? null,
      tournamentId: tid,
      playerId: soldPlayer?.id ?? playerId,
      playerName: soldPlayer?.name ?? "Player",
      playerPhotoUrl: soldPlayer?.photoUrl ?? null,
      playerRole: soldPlayer?.role ?? null,
      teamId: team?.id ?? teamId,
      teamName: team?.name ?? "Team",
      teamLogoUrl: team?.logoUrl ?? null,
      teamShortCode: team?.shortCode ?? null,
      teamColor: team?.color ?? null,
      amount: soldAmount,
      tournamentName: tournament?.name ?? "the tournament",
      tournamentSport: tournament?.sport ?? "cricket",
      auctionUnit: (tournament?.auctionUnit ?? "points") as any,
      whatsappConsent: soldPlayer?.whatsappConsent,
    });

    enqueuePlayerSoldEmailAsync({
      playerId,
      teamId,
      amount: soldAmount,
      tournamentId: tid,
    });

    // DLT SMS: notify player about being sold (fire-and-forget, officially activated live tournaments only)
    if (tournament?.licenseStatus === "active" && soldPlayer?.mobileNumber) {
      const playerMobile = soldPlayer.mobileNumber;
      void (async () => {
        try {
          const { smsNotificationSettingsTable } = await import("@workspace/db");
          const { sendDltSms, playerSoldTemplateId } = await import("../lib/fast2sms");
          const [settings] = await db.select().from(smsNotificationSettingsTable).limit(1);
          // Env var takes priority over DB setting so the template ID is universal
          const envTemplateId = playerSoldTemplateId();
          const templateId = envTemplateId || settings?.playerSoldTemplateId;
          logger.info({
            playerId,
            dltEnabled: settings?.dltEnabled,
            playerSoldEnabled: settings?.playerSoldEnabled,
            templateIdSource: envTemplateId ? "env" : "db",
            templateId,
            mobile: playerMobile.slice(0, 4) + "xxxxxx",
          }, "DLT player-sold SMS: pre-flight check");
          if (settings?.dltEnabled && settings.playerSoldEnabled && templateId) {
            // Template vars (must match approved DLT sample exactly):
            // 1=player name, 2=team name, 3=amount as plain number, 4=app URL
            const appUrl = getPublicOrigin();
            const result = await sendDltSms(
              [playerMobile],
              templateId,
              [soldPlayer.name ?? "Player", team?.name ?? "Team", String(soldAmount), appUrl],
            );
            if (result.success) {
              logger.info({ playerId, templateId, mobile: playerMobile.slice(0, 4) + "xxxxxx" }, "DLT player-sold SMS: sent");
            } else {
              logger.error({ playerId, templateId, err: result.error }, "DLT player-sold SMS: API rejected");
            }
          } else {
            logger.warn({
              playerId,
              dltEnabled: settings?.dltEnabled,
              playerSoldEnabled: settings?.playerSoldEnabled,
              templateId,
            }, "DLT player-sold SMS: skipped (condition not met)");
          }
        } catch (err) { logger.error({ err, playerId }, "DLT player-sold SMS failed"); }
      })();
    } else {
      logger.info({
        playerId,
        licenseStatus: tournament?.licenseStatus,
        hasMobile: !!soldPlayer?.mobileNumber,
      }, "DLT player-sold SMS: not attempted (no mobile or not active)");
    }
  } else {
    logger.info({
      tournamentId: tid,
      playerId,
      licenseStatus: tournament?.licenseStatus,
    }, "Player sold communications (WhatsApp/Email/SMS) suppressed — Activate Live not completed");
  }

  // Log player auction end (fire-and-forget)
  logPlayerAuctionEnd({
    tournamentId: tid,
    playerId,
    globalPlayerId: (soldPlayer as any)?.globalPlayerId ?? null,
    categoryId: soldPlayer?.categoryId,
    sport: tournament?.sport ?? "cricket",
    playerName: soldPlayer?.name ?? "Player",
    playerRole: soldPlayer?.role,
    playerAge: soldPlayer?.age,
    playerCity: soldPlayer?.city,
    basePrice: soldPlayer?.basePrice,
    playerSnapshotJson: JSON.stringify(soldPlayer),
    outcome: "sold",
    finalAmount: soldAmount,
    soldToTeamId: teamId,
    soldToTeamName: team?.name,
    auctionStartedAt,
  });

  if (soldPlayer && team) {
    onAuctionPlayerSoldAsync(soldPlayer, team, tid);
  }

  afterPlayerDataChanged(tid, req.log);
  bumpTournamentInsights(tid);
  res.json(
    await broadcastPostCommitSafely(tid, "sell", () =>
      broadcastSoldDelta(tid, { playerId, teamId, amount: soldAmount }, ["bids", "players"]),
    ),
  );
});

function manualOperatorActor(req: import("express").Request, tournament?: { organizerName?: string | null; organizerId?: number | null }) {
  const u = req.jwtUser;
  if (u?.isAdmin) {
    return {
      id: "admin",
      label: (u as any)?.name || "Admin",
    };
  }
  return {
    id: String(u?.organizerAccountId || tournament?.organizerId || "organizer"),
    label: (u as any)?.name || tournament?.organizerName || "Organizer",
  };
}

// POST start live two-stage manual floor bidding on the current player
router.post("/tournaments/:tournamentId/auction/manual-bidding/start", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    expectedRevision: z.number().int(),
    clientRequestId: z.string().min(8).max(128).optional(),
    confirmOverridePreviousLeader: z.boolean().optional(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const { expectedRevision, clientRequestId, confirmOverridePreviousLeader } = parsed.data;
  const userReason = parsed.data.reason?.trim() || null;

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;

  // Idempotency check across all previously processed clientRequestIds in this tournament
  if (clientRequestId) {
    const [existingEntry] = await db
      .select()
      .from(auctionManualBidEntriesTable)
      .where(
        and(
          eq(auctionManualBidEntriesTable.tournamentId, tid),
          eq(auctionManualBidEntriesTable.clientRequestId, clientRequestId),
        ),
      );
    if (existingEntry) {
      const sameParams =
        existingEntry.action === "start" &&
        (existingEntry.previousAmount != null) === Boolean(confirmOverridePreviousLeader);
      if (sameParams) {
        const sameActiveRound =
          existingEntry.playerId === session.currentPlayerId &&
          existingEntry.roundId === session.manualBidRoundId &&
          session.manualBiddingStage != null;
        const state = await getCachedOrBuildState(tid);
        res.json({
          ...state,
          idempotentReplay: true,
          ...(sameActiveRound ? {} : { staleRoundAlreadyCommitted: true }),
        });
        return;
      }
      res.status(409).json({
        error: "clientRequestId already used with different request parameters.",
        hint: "idempotency_conflict",
      });
      return;
    }
  }

  if (!session.currentPlayerId) {
    res.status(400).json({ error: "No player currently on stage" });
    return;
  }

  if (session.timerEndsAt && new Date(session.timerEndsAt).getTime() > Date.now()) {
    res.status(409).json({
      error: "Stop the automatic bidding timer before starting manual bidding.",
      hint: "auto_timer_active",
    });
    return;
  }

  if (session.manualBiddingStage != null) {
    res.status(409).json({
      error: "Manual bidding is already active for this player.",
      manualBiddingStage: session.manualBiddingStage,
      hint: "manual_bidding_already_active",
    });
    return;
  }

  const playerId = session.currentPlayerId;
  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, playerId));
  if (!player || player.status !== "available") {
    res.status(409).json({
      error: "This player is no longer available for bidding.",
      hint: "player_not_available",
    });
    return;
  }

  const hadPreviousLeader = session.currentBidTeamId != null;
  if (hadPreviousLeader && confirmOverridePreviousLeader !== true) {
    res.status(409).json({
      error: "An automatic bid leader exists for this player. Confirm to reset to base price and start manual floor bidding.",
      requiresConfirmation: true,
      currentBid: session.currentBid,
      currentBidTeamId: session.currentBidTeamId,
      hint: "previous_leader_exists",
    });
    return;
  }

  const fallbackOpeningBid = await resolveOpeningBidForPlayer(
    tid,
    player,
    session.reAuctionStrategyJson,
  );
  const openingAmount =
    !hadPreviousLeader && session.currentBid != null && session.currentBid > 0
      ? session.currentBid
      : fallbackOpeningBid;
  const previousBid = hadPreviousLeader ? (session.currentBid ?? 0) : null;
  const previousTeamId = session.currentBidTeamId ?? null;
  const actor = manualOperatorActor(req, tournament);
  const roundId = randomUUID();

  class ManualStartAbortError extends Error {
    constructor(
      public code: "stale_revision" | "idempotency_replay" | "idempotency_replay_stale_round" | "idempotency_conflict" | "auto_timer_active" | "manual_already_active" | "player_not_available",
    ) {
      super(`Manual start aborted: ${code}`);
    }
  }

  try {
    await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);

      if (clientRequestId) {
        const [txExisting] = await tx
          .select()
          .from(auctionManualBidEntriesTable)
          .where(
            and(
              eq(auctionManualBidEntriesTable.tournamentId, tid),
              eq(auctionManualBidEntriesTable.clientRequestId, clientRequestId),
            ),
          );
        if (txExisting) {
          const [txSess] = await tx
            .select()
            .from(auctionSessionsTable)
            .where(eq(auctionSessionsTable.tournamentId, tid));
          const sameParams =
            txExisting.action === "start" &&
            (txExisting.previousAmount != null) === Boolean(confirmOverridePreviousLeader);
          if (!sameParams) {
            throw new ManualStartAbortError("idempotency_conflict");
          }
          const sameActiveRound =
            txExisting.playerId === txSess?.currentPlayerId &&
            txExisting.roundId === txSess?.manualBidRoundId &&
            txSess?.manualBiddingStage != null;
          throw new ManualStartAbortError(
            sameActiveRound ? "idempotency_replay" : "idempotency_replay_stale_round",
          );
        }
      }

      const [txPlayer] = await tx.select().from(playersTable).where(eq(playersTable.id, playerId));
      if (!txPlayer || txPlayer.status !== "available") {
        throw new ManualStartAbortError("player_not_available");
      }

      const [txSession] = await tx
        .select()
        .from(auctionSessionsTable)
        .where(eq(auctionSessionsTable.tournamentId, tid))
        .for("update");

      if (!txSession || txSession.currentPlayerId !== playerId || (txSession.revision ?? 0) !== expectedRevision) {
        throw new ManualStartAbortError("stale_revision");
      }
      if (txSession.timerEndsAt && new Date(txSession.timerEndsAt).getTime() > Date.now()) {
        throw new ManualStartAbortError("auto_timer_active");
      }
      if (txSession.manualBiddingStage != null) {
        throw new ManualStartAbortError("manual_already_active");
      }

      const updated = await tx
        .update(auctionSessionsTable)
        .set({
          currentBid: openingAmount,
          currentBidTeamId: null,
          timerEndsAt: null,
          timerType: null,
          pausedTimeRemaining: null,
          manualBiddingStage: "bidding",
          manualBidRoundId: roundId,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: hadPreviousLeader
            ? `Manual bidding opened at base price ₹${openingAmount.toLocaleString("en-IN")} for ${txPlayer.name}`
            : `Manual bidding opened for ${txPlayer.name}`,
        })
        .where(
          and(
            eq(auctionSessionsTable.tournamentId, tid),
            eq(auctionSessionsTable.currentPlayerId, playerId),
            isNull(auctionSessionsTable.manualBiddingStage),
            sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${expectedRevision}`,
          ),
        )
        .returning({ revision: auctionSessionsTable.revision });

      if (updated.length === 0) {
        throw new ManualStartAbortError("stale_revision");
      }

      const resultingRevision = updated[0].revision ?? expectedRevision + 1;
      await tx.insert(auctionManualBidEntriesTable).values({
        tournamentId: tid,
        playerId,
        roundId,
        sequenceNo: 1,
        clientRequestId: clientRequestId ?? null,
        action: "start",
        amount: openingAmount,
        previousAmount: previousBid,
        reason:
          userReason ??
          (hadPreviousLeader
            ? `Override previous automatic leader (team #${previousTeamId}) and reset to base price`
            : null),
        operatorActorId: actor.id,
        operatorActorLabel: actor.label,
        resultingRevision,
      });
    });
  } catch (err: any) {
    if (err instanceof ManualStartAbortError) {
      if (err.code === "idempotency_replay" || err.code === "idempotency_replay_stale_round") {
        const state = await getCachedOrBuildState(tid);
        res.json({
          ...state,
          idempotentReplay: true,
          ...(err.code === "idempotency_replay_stale_round" ? { staleRoundAlreadyCommitted: true } : {}),
        });
        return;
      }
      if (err.code === "idempotency_conflict") {
        res.status(409).json({
          error: "clientRequestId already used with different request parameters.",
          hint: "idempotency_conflict",
        });
        return;
      }
      if (err.code === "auto_timer_active") {
        res.status(409).json({
          error: "Stop the automatic bidding timer before starting manual bidding.",
          hint: "auto_timer_active",
        });
        return;
      }
      if (err.code === "manual_already_active") {
        res.status(409).json({
          error: "Manual bidding is already active for this player.",
          hint: "manual_bidding_already_active",
        });
        return;
      }
      if (err.code === "player_not_available") {
        res.status(409).json({
          error: "This player is no longer available for bidding.",
          hint: "player_not_available",
        });
        return;
      }
      res.status(409).json({
        error: "Auction state changed before starting manual bidding. Please refresh.",
        hint: "stale_revision",
      });
      return;
    }
    throw err;
  }

  auditLog(req, {
    category: "auction",
    action: hadPreviousLeader ? "auction.manual_bidding_started_override" : "auction.manual_bidding_started",
    summary: hadPreviousLeader
      ? `Manual bidding started for ${player.name} — cleared previous leader (team #${previousTeamId}, ₹${(previousBid ?? 0).toLocaleString("en-IN")}) and reset to base ₹${openingAmount.toLocaleString("en-IN")}`
      : `Manual bidding started for ${player.name} at ₹${openingAmount.toLocaleString("en-IN")}`,
    severity: hadPreviousLeader ? "warning" : "info",
    reason: userReason ?? undefined,
    tournamentId: tid,
    playerId,
    teamId: previousTeamId ?? undefined,
    before: { currentBid: session.currentBid, currentBidTeamId: previousTeamId },
    after: { currentBid: openingAmount, currentBidTeamId: null, manualBiddingStage: "bidding" },
    metadata: {
      roundId,
      hadPreviousLeader,
      previousTeamId,
      previousBid,
      openingAmount,
    },
  });

  res.json(await broadcastState(tid));
});

// POST record a Stage-1 live manual floor bid or audited bid correction
router.post("/tournaments/:tournamentId/auction/manual-bid", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }
  if (!isTournamentOrganizer(req, tid, tournament.organizerId)) {
    res.status(403).json({ error: "Authentication required" });
    return;
  }
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    amount: z.number().int().min(0),
    action: z.enum(["bid", "correction"]).optional().default("bid"),
    expectedRevision: z.number().int(),
    clientRequestId: z.string().min(8).max(128),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const { amount, action, expectedRevision, clientRequestId } = parsed.data;
  const reasonResult =
    action === "correction"
      ? resolveAuditReasonWithDefault(req.body, "Floor bid adjusted by operator")
      : parseAuditReason(req.body, false);
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }

  const actor = manualOperatorActor(req, tournament);

  class ManualBidAbortError extends Error {
    constructor(
      public code:
        | "auction_paused"
        | "no_player"
        | "auto_timer_active"
        | "manual_bidding_closed"
        | "manual_bidding_not_started"
        | "idempotency_replay"
        | "idempotency_replay_stale_round"
        | "idempotency_conflict"
        | "stale_revision"
        | "manual_bidding_not_open"
        | "player_not_available"
        | "invalid_amount",
      public detail?: string,
      public replayEntry?: typeof auctionManualBidEntriesTable.$inferSelect,
      public replaySession?: typeof auctionSessionsTable.$inferSelect,
    ) {
      super(detail ?? `Manual bid aborted: ${code}`);
    }
  }

  let committedMeta: {
    playerId: number;
    playerName: string;
    roundId: string;
    previousAmount: number | null;
    sequenceNo: number;
    resultingRevision: number;
    lastAction: string;
    committedEntry: ManualBidCommittedEntry;
  };
  try {
    committedMeta = await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);

      const [txSession] = await tx
        .select()
        .from(auctionSessionsTable)
        .where(eq(auctionSessionsTable.tournamentId, tid))
        .for("update");

      if (txSession && txSession.status === "paused") {
        throw new ManualBidAbortError("auction_paused");
      }

      const [txExisting] = await tx
        .select()
        .from(auctionManualBidEntriesTable)
        .where(
          and(
            eq(auctionManualBidEntriesTable.tournamentId, tid),
            eq(auctionManualBidEntriesTable.clientRequestId, clientRequestId),
          ),
        );
      if (txExisting) {
        const sameParams =
          txExisting.action === action &&
          txExisting.amount === amount;
        if (!sameParams) {
          throw new ManualBidAbortError("idempotency_conflict");
        }
        const sameActiveRound =
          txExisting.playerId === txSession?.currentPlayerId &&
          txExisting.roundId === txSession?.manualBidRoundId;
        throw new ManualBidAbortError(
          sameActiveRound ? "idempotency_replay" : "idempotency_replay_stale_round",
          undefined,
          txExisting,
          txSession,
        );
      }

      if (!txSession?.currentPlayerId) {
        throw new ManualBidAbortError("no_player");
      }
      if (txSession.timerEndsAt && new Date(txSession.timerEndsAt).getTime() > Date.now()) {
        throw new ManualBidAbortError("auto_timer_active");
      }
      if (txSession.manualBiddingStage !== "bidding" || !txSession.manualBidRoundId) {
        throw new ManualBidAbortError(
          txSession.manualBiddingStage === "closed"
            ? "manual_bidding_closed"
            : "manual_bidding_not_started",
        );
      }

      const playerId = txSession.currentPlayerId;
      const roundId = txSession.manualBidRoundId;

      if ((txSession.revision ?? 0) !== expectedRevision) {
        throw new ManualBidAbortError("stale_revision");
      }

      const [txPlayer] = await tx.select().from(playersTable).where(eq(playersTable.id, playerId));
      if (!txPlayer || txPlayer.status !== "available") {
        throw new ManualBidAbortError("player_not_available");
      }

      const roundEntries = await tx
        .select()
        .from(auctionManualBidEntriesTable)
        .where(
          and(
            eq(auctionManualBidEntriesTable.tournamentId, tid),
            eq(auctionManualBidEntriesTable.playerId, playerId),
            eq(auctionManualBidEntriesTable.roundId, roundId),
          ),
        )
        .orderBy(asc(auctionManualBidEntriesTable.sequenceNo));

      const startEntry = roundEntries.find((e) => e.action === "start");
      const effectiveBasePrice =
        startEntry != null
          ? startEntry.amount
          : await resolveOpeningBidForPlayer(tid, txPlayer, txSession.reAuctionStrategyJson);
      const hasRecordedBid = roundEntries.some(
        (e) => e.action === "bid" || e.action === "correction",
      );
      const validation = validateManualFloorBid({
        amount,
        action,
        basePrice: effectiveBasePrice,
        currentBid: txSession.currentBid,
        hasRecordedBid,
      });
      if (!validation.ok) {
        throw new ManualBidAbortError("invalid_amount", validation.error);
      }

      const previousAmount = txSession.currentBid ?? null;
      const nextSeq = (roundEntries[roundEntries.length - 1]?.sequenceNo ?? 0) + 1;
      const lastActionText =
        action === "correction"
          ? `Floor bid corrected to ₹${amount.toLocaleString("en-IN")}`
          : `Floor bid: ₹${amount.toLocaleString("en-IN")}`;

      const updated = await tx
        .update(auctionSessionsTable)
        .set({
          currentBid: amount,
          currentBidTeamId: null,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: lastActionText,
        })
        .where(
          and(
            eq(auctionSessionsTable.tournamentId, tid),
            eq(auctionSessionsTable.currentPlayerId, playerId),
            eq(auctionSessionsTable.manualBidRoundId, roundId),
            eq(auctionSessionsTable.manualBiddingStage, "bidding"),
            sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${expectedRevision}`,
          ),
        )
        .returning({ revision: auctionSessionsTable.revision });

      if (updated.length === 0) {
        throw new ManualBidAbortError("stale_revision");
      }

      const resultingRevision = updated[0].revision ?? expectedRevision + 1;
      const [insertedEntry] = await tx
        .insert(auctionManualBidEntriesTable)
        .values({
          tournamentId: tid,
          playerId,
          roundId,
          sequenceNo: nextSeq,
          clientRequestId,
          action,
          amount,
          previousAmount,
          reason: reasonResult.reason,
          operatorActorId: actor.id,
          operatorActorLabel: actor.label,
          resultingRevision,
        })
        .returning();

      const committedEntry = serializeManualBidEntry(
        insertedEntry ?? {
          id: -Date.now(),
          sequenceNo: nextSeq,
          action,
          amount,
          previousAmount,
          reason: reasonResult.reason,
          operatorActorId: actor.id,
          operatorActorLabel: actor.label,
          resultingRevision,
          createdAt: new Date(),
        },
      );

      return {
        playerId,
        playerName: txPlayer.name,
        roundId,
        previousAmount,
        sequenceNo: nextSeq,
        resultingRevision,
        lastAction: lastActionText,
        committedEntry,
      };
    });
  } catch (err: any) {
    if (err instanceof ManualBidAbortError) {
      if (err.code === "auction_paused") {
        res.status(409).json({
          error: "Auction is paused. Resume the auction to continue.",
          hint: "auction_paused",
        });
        return;
      }
      if (err.code === "no_player") {
        res.status(400).json({ error: "No player currently on stage" });
        return;
      }
      if (err.code === "auto_timer_active") {
        res.status(409).json({
          error: "Automatic bidding timer is active — manual floor bidding is blocked.",
          hint: "auto_timer_active",
        });
        return;
      }
      if (err.code === "manual_bidding_closed") {
        res.status(409).json({
          error: "Manual bidding is closed. Reopen bidding to record or correct bids.",
          hint: "manual_bidding_closed",
        });
        return;
      }
      if (err.code === "manual_bidding_not_started") {
        res.status(409).json({
          error: "Start manual bidding before recording floor bids.",
          hint: "manual_bidding_not_started",
        });
        return;
      }
      if (err.code === "idempotency_replay" || err.code === "idempotency_replay_stale_round") {
        const eventVersion = await getCurrentEventVersion(tid);
        const replayEntry = err.replayEntry;
        const replaySession = err.replaySession;
        if (err.code === "idempotency_replay" && replayEntry) {
          res.json({
            bidAck: true as const,
            manualBidAck: true as const,
            idempotentReplay: true,
            eventVersion,
            playerId: replayEntry.playerId,
            roundId: replayEntry.roundId,
            currentBid: replaySession?.currentBid ?? replayEntry.amount,
            currentBidTeamId: null,
            manualBiddingStage:
              (replaySession?.manualBiddingStage as "bidding" | "closed" | null) ?? "bidding",
            revision: replaySession?.revision ?? replayEntry.resultingRevision,
            action: replayEntry.action as "bid" | "correction",
            lastAction: replaySession?.lastAction ?? "",
            committedEntry: serializeManualBidEntry(replayEntry),
          });
          return;
        }
        res.json({
          idempotentReplay: true,
          staleRoundAlreadyCommitted: true,
          eventVersion,
          playerId: replayEntry?.playerId ?? null,
          roundId: replayEntry?.roundId ?? null,
          revision: replaySession?.revision ?? replayEntry?.resultingRevision ?? expectedRevision,
          action: replayEntry?.action ?? action,
          ...(replayEntry ? { committedEntry: serializeManualBidEntry(replayEntry) } : {}),
        });
        return;
      }
      if (err.code === "idempotency_conflict") {
        res.status(409).json({
          error: "clientRequestId already used with different request parameters.",
          hint: "idempotency_conflict",
        });
        return;
      }
      if (err.code === "invalid_amount") {
        res.status(400).json({ error: err.detail ?? "Invalid manual bid amount" });
        return;
      }
      if (err.code === "player_not_available") {
        res.status(409).json({
          error: "This player is no longer available for bidding.",
          hint: "player_not_available",
        });
        return;
      }
      if (err.code === "manual_bidding_not_open") {
        res.status(409).json({
          error: "Manual bidding is not currently open for this player.",
          hint: "manual_bidding_not_open",
        });
        return;
      }
      res.status(409).json({
        error: "Auction state changed before your manual bid was applied. Please refresh.",
        hint: "stale_revision",
      });
      return;
    }
    throw err;
  }

  auditLog(req, {
    category: "auction",
    action: action === "correction" ? "auction.manual_bid_corrected" : "auction.manual_bid_recorded",
    summary:
      action === "correction"
        ? `Manual bid corrected for ${committedMeta.playerName}: ₹${(committedMeta.previousAmount ?? 0).toLocaleString("en-IN")} → ₹${amount.toLocaleString("en-IN")}`
        : `Manual floor bid for ${committedMeta.playerName}: ₹${amount.toLocaleString("en-IN")}`,
    severity: action === "correction" ? "warning" : "info",
    reason: reasonResult.reason ?? undefined,
    tournamentId: tid,
    playerId: committedMeta.playerId,
    before: { currentBid: committedMeta.previousAmount },
    after: { currentBid: amount },
    metadata: {
      roundId: committedMeta.roundId,
      sequenceNo: committedMeta.sequenceNo,
      clientRequestId,
      action,
      resultingRevision: committedMeta.resultingRevision,
    },
  });

  res.json(
    await broadcastManualBidDelta(
      tid,
      {
        playerId: committedMeta.playerId,
        roundId: committedMeta.roundId,
        currentBid: amount,
        currentBidTeamId: null,
        manualBiddingStage: "bidding",
        revision: committedMeta.resultingRevision,
        action,
        lastAction: committedMeta.lastAction,
        committedEntry: committedMeta.committedEntry,
      },
      isTournamentAuctionPubliclyVisible(tournament),
    ),
  );
});

// POST close Stage 1 manual bidding (advance to Stage 2) or reopen Stage 1
router.post("/tournaments/:tournamentId/auction/manual-bidding/stage", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    stage: z.enum(["closed", "bidding"]),
    expectedRevision: z.number().int(),
    clientRequestId: z.string().min(8).max(128).optional(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const { stage, expectedRevision, clientRequestId } = parsed.data;
  const entryAction = stage === "closed" ? "close" : "reopen";
  const reasonResult =
    stage === "bidding"
      ? resolveAuditReasonWithDefault(req.body, "Auction operator: reopened manual floor bidding")
      : parseAuditReason(req.body, false);
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;

  if (clientRequestId) {
    const [existingEntry] = await db
      .select()
      .from(auctionManualBidEntriesTable)
      .where(
        and(
          eq(auctionManualBidEntriesTable.tournamentId, tid),
          eq(auctionManualBidEntriesTable.clientRequestId, clientRequestId),
        ),
      );
    if (existingEntry) {
      const sameIdentity =
        existingEntry.playerId === session.currentPlayerId &&
        existingEntry.roundId === session.manualBidRoundId &&
        existingEntry.action === entryAction &&
        existingEntry.amount === (session.currentBid ?? 0);
      if (sameIdentity) {
        const state = await getCachedOrBuildState(tid);
        res.json({ ...state, idempotentReplay: true });
        return;
      }
      res.status(409).json({
        error: "clientRequestId already used with different request parameters.",
        hint: "idempotency_conflict",
      });
      return;
    }
  }

  if (!session.currentPlayerId || !session.manualBidRoundId || !session.manualBiddingStage) {
    res.status(409).json({
      error: "No active manual bidding round for the current player.",
      hint: "manual_bidding_not_started",
    });
    return;
  }

  const playerId = session.currentPlayerId;
  const roundId = session.manualBidRoundId;
  const [player] = await db.select().from(playersTable).where(eq(playersTable.id, playerId));
  const actor = manualOperatorActor(req, tournament);

  class ManualStageAbortError extends Error {
    constructor(
      public code:
        | "idempotency_replay"
        | "idempotency_conflict"
        | "stale_revision"
        | "invalid_transition"
        | "no_bid_recorded",
    ) {
      super(`Manual stage transition aborted: ${code}`);
    }
  }

  let lockedAmount = session.currentBid ?? 0;
  try {
    lockedAmount = await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);

      if (clientRequestId) {
        const [txExisting] = await tx
          .select()
          .from(auctionManualBidEntriesTable)
          .where(
            and(
              eq(auctionManualBidEntriesTable.tournamentId, tid),
              eq(auctionManualBidEntriesTable.clientRequestId, clientRequestId),
            ),
          );
        if (txExisting) {
          const [txSess] = await tx
            .select()
            .from(auctionSessionsTable)
            .where(eq(auctionSessionsTable.tournamentId, tid));
          const sameIdentity =
            txExisting.playerId === txSess?.currentPlayerId &&
            txExisting.roundId === txSess?.manualBidRoundId &&
            txExisting.action === entryAction &&
            txExisting.amount === (txSess?.currentBid ?? 0);
          throw new ManualStageAbortError(sameIdentity ? "idempotency_replay" : "idempotency_conflict");
        }
      }

      const [txSession] = await tx
        .select()
        .from(auctionSessionsTable)
        .where(eq(auctionSessionsTable.tournamentId, tid))
        .for("update");

      if (
        !txSession ||
        txSession.currentPlayerId !== playerId ||
        txSession.manualBidRoundId !== roundId ||
        !txSession.manualBiddingStage
      ) {
        throw new ManualStageAbortError("invalid_transition");
      }
      if ((txSession.revision ?? 0) !== expectedRevision) {
        throw new ManualStageAbortError("stale_revision");
      }

      const expectedCurrentStage = stage === "closed" ? "bidding" : "closed";
      if (txSession.manualBiddingStage !== expectedCurrentStage) {
        throw new ManualStageAbortError("invalid_transition");
      }

      const roundEntries = await tx
        .select()
        .from(auctionManualBidEntriesTable)
        .where(
          and(
            eq(auctionManualBidEntriesTable.tournamentId, tid),
            eq(auctionManualBidEntriesTable.playerId, playerId),
            eq(auctionManualBidEntriesTable.roundId, roundId),
          ),
        )
        .orderBy(asc(auctionManualBidEntriesTable.sequenceNo));

      if (stage === "closed") {
        const hasRecordedBid = roundEntries.some(
          (e) => e.action === "bid" || e.action === "correction",
        );
        if (!hasRecordedBid) {
          throw new ManualStageAbortError("no_bid_recorded");
        }
      }

      const amountSnapshot = txSession.currentBid ?? 0;
      const nextSeq = (roundEntries[roundEntries.length - 1]?.sequenceNo ?? 0) + 1;

      const updated = await tx
        .update(auctionSessionsTable)
        .set({
          manualBiddingStage: stage,
          currentBidTeamId: null,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction:
            stage === "closed"
              ? `Bidding closed at ₹${amountSnapshot.toLocaleString("en-IN")} — selecting winning team`
              : `Manual bidding reopened for ${player?.name ?? "Player"}`,
        })
        .where(
          and(
            eq(auctionSessionsTable.tournamentId, tid),
            eq(auctionSessionsTable.currentPlayerId, playerId),
            eq(auctionSessionsTable.manualBidRoundId, roundId),
            eq(auctionSessionsTable.manualBiddingStage, expectedCurrentStage),
            sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${expectedRevision}`,
          ),
        )
        .returning({ revision: auctionSessionsTable.revision });

      if (updated.length === 0) {
        throw new ManualStageAbortError("stale_revision");
      }

      const resultingRevision = updated[0].revision ?? expectedRevision + 1;
      await tx.insert(auctionManualBidEntriesTable).values({
        tournamentId: tid,
        playerId,
        roundId,
        sequenceNo: nextSeq,
        clientRequestId: clientRequestId ?? null,
        action: entryAction,
        amount: amountSnapshot,
        previousAmount: amountSnapshot,
        reason: reasonResult.reason,
        operatorActorId: actor.id,
        operatorActorLabel: actor.label,
        resultingRevision,
      });

      return amountSnapshot;
    });
  } catch (err: any) {
    if (err instanceof ManualStageAbortError) {
      if (err.code === "idempotency_replay") {
        const state = await getCachedOrBuildState(tid);
        res.json({ ...state, idempotentReplay: true });
        return;
      }
      if (err.code === "idempotency_conflict") {
        res.status(409).json({
          error: "clientRequestId already used with different request parameters.",
          hint: "idempotency_conflict",
        });
        return;
      }
      if (err.code === "no_bid_recorded") {
        res.status(400).json({
          error: "Record at least one floor bid before closing bidding, or mark the player Unsold/Defer.",
          hint: "no_bid_recorded",
        });
        return;
      }
      if (err.code === "invalid_transition") {
        res.status(409).json({
          error: `Cannot transition manual bidding to "${stage}" from current state.`,
          hint: "invalid_manual_stage_transition",
        });
        return;
      }
      res.status(409).json({
        error: "Auction state changed before updating manual bidding stage. Please refresh.",
        hint: "stale_revision",
      });
      return;
    }
    throw err;
  }

  auditLog(req, {
    category: "auction",
    action: stage === "closed" ? "auction.manual_bidding_closed" : "auction.manual_bidding_reopened",
    summary:
      stage === "closed"
        ? `Manual bidding closed for ${player?.name ?? "Player"} at locked ₹${lockedAmount.toLocaleString("en-IN")}`
        : `Manual bidding reopened for ${player?.name ?? "Player"} at ₹${lockedAmount.toLocaleString("en-IN")}`,
    severity: stage === "bidding" ? "warning" : "info",
    reason: reasonResult.reason ?? undefined,
    tournamentId: tid,
    playerId,
    metadata: { roundId, stage, lockedAmount },
  });

  res.json(await broadcastState(tid));
});

// GET private organizer-only manual bid & correction history for the active lot
router.get("/tournaments/:tournamentId/auction/manual-bids", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const session = await getOrCreateSession(tid);
  if (!session.currentPlayerId || !session.manualBidRoundId) {
    res.json({
      manualBiddingStage: (session.manualBiddingStage as "bidding" | "closed" | null) ?? null,
      roundId: session.manualBidRoundId ?? null,
      playerId: session.currentPlayerId ?? null,
      currentBid: session.currentBid ?? null,
      hasRecordedBid: false,
      entries: [],
    });
    return;
  }

  const entries = await db
    .select()
    .from(auctionManualBidEntriesTable)
    .where(
      and(
        eq(auctionManualBidEntriesTable.tournamentId, tid),
        eq(auctionManualBidEntriesTable.playerId, session.currentPlayerId),
        eq(auctionManualBidEntriesTable.roundId, session.manualBidRoundId),
      ),
    )
    .orderBy(asc(auctionManualBidEntriesTable.sequenceNo));

  const hasRecordedBid = entries.some(
    (e) => e.action === "bid" || e.action === "correction",
  );

  res.json({
    manualBiddingStage: (session.manualBiddingStage as "bidding" | "closed" | null) ?? null,
    roundId: session.manualBidRoundId,
    playerId: session.currentPlayerId,
    currentBid: session.currentBid ?? null,
    hasRecordedBid,
    entries: entries.map(serializeManualBidEntry),
  });
});

router.post("/tournaments/:tournamentId/auction/manual-sell", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    teamId: z.number().int(),
    amount: z.number().int().min(0).optional(),
    expectedRevision: z.number().int().optional(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const reasonResult = resolveAuditReasonWithDefault(req.body, defaultManualSellReason());
  if (!reasonResult.ok) { res.status(400).json({ error: reasonResult.error }); return; }

  const { teamId, amount: requestedAmount, expectedRevision: bodyExpectedRevision } = parsed.data;
  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;

  if (!session.currentPlayerId) { res.status(400).json({ error: "No current player" }); return; }

  const isLockedManualStage =
    session.manualBiddingStage === "bidding" || session.manualBiddingStage === "closed";
  if (isLockedManualStage) {
    const lockedAmount = session.currentBid ?? 0;
    if (requestedAmount !== undefined && requestedAmount !== lockedAmount) {
      res.status(409).json({
        error: "Selling amount is locked to the current floor bid. Adjust the bid before confirming sale.",
        currentBid: lockedAmount,
        hint: "locked_amount_mismatch",
      });
      return;
    }
  } else if (requestedAmount === undefined) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }

  const amount = isLockedManualStage ? (session.currentBid ?? 0) : requestedAmount!;
  const expectedRevision = bodyExpectedRevision ?? (isLockedManualStage ? (session.revision ?? 0) : undefined);

  const playerId = session.currentPlayerId;
  const [playerBefore] = await db.select().from(playersTable).where(eq(playersTable.id, playerId));
  const teamBefore = await requireTeamInTournament(res, tid, teamId);
  if (!teamBefore) return;

  const playerStartedAt = session.currentPlayerStartedAt
    ? new Date(session.currentPlayerStartedAt)
    : null;
  const now = new Date();
  const effectiveStartedAt = playerStartedAt ?? now;

  // Inferred Contender Matrix (ICM) pre-sale evaluation
  const interestedTeamsCount = await computeInferredContenderCount(tid, {
    categoryId: playerBefore?.categoryId,
    finalAmount: amount,
  });

  // ── Conflict of Interest Controls (P0-C) ───────────────────────────────────
  const rawOrgDigits = tournament?.organizerMobile ? tournament.organizerMobile.replace(/\D/g, "").slice(-10) : "";
  const rawOwnerDigits = teamBefore.ownerMobile ? teamBefore.ownerMobile.replace(/\D/g, "").slice(-10) : "";
  const rawPlayerDigits = playerBefore?.mobileNumber ? playerBefore.mobileNumber.replace(/\D/g, "").slice(-10) : "";

  const isOrganizerTeam = Boolean(
    (rawOrgDigits && rawOwnerDigits && rawOrgDigits === rawOwnerDigits) ||
    (tournament?.organizerEmail && teamBefore.ownerEmail && tournament.organizerEmail.trim().toLowerCase() === teamBefore.ownerEmail.trim().toLowerCase())
  );

  const isSelfPurchase = Boolean(
    playerBefore && (
      ((playerBefore.playerTag === "owner" || playerBefore.playerTag === "co_owner") && playerBefore.playerTagTeamId === teamId) ||
      (rawOrgDigits && rawPlayerDigits && rawOrgDigits === rawPlayerDigits) ||
      (rawOwnerDigits && rawPlayerDigits && rawOwnerDigits === rawPlayerDigits)
    )
  );

  const tournamentFeatures = (tournament as any)?.featuresJson || {};
  if (tournamentFeatures.strictConflictPolicy && (isOrganizerTeam || isSelfPurchase)) {
    res.status(403).json({
      error: "CONFLICT_OF_INTEREST_PROHIBITED",
      message: "Manual sale to organizer's own team or player profile is prohibited under strict tournament policy.",
    });
    return;
  }

  if ((isOrganizerTeam || isSelfPurchase) && req.body.confirmSelfDeal !== true) {
    res.status(400).json({
      error: "CONFLICT_OF_INTEREST_CONFIRMATION_REQUIRED",
      message: "Manual sale to organizer's own team or player profile requires explicit confirmation (confirmSelfDeal: true).",
      requiresConfirmation: true,
      conflictType: isOrganizerTeam ? "organizer_team" : "self_purchase",
    });
    return;
  }

  const manualSellTournament = tournament;
  if (!(await assertTeamAllowedInTrialAuction(res, manualSellTournament, tid, teamId))) return;

  // ── Capacity and Purse validation (SEC-2026-02) ───────────────────────────
  const protection = await computeTeamPurseProtection(tid, teamId);
  const { maxAllowedBid, maximumSquadSize } = protection;

  if (maximumSquadSize > 0) {
    const allPlayers = await db
      .select({ id: playersTable.id, status: playersTable.status, teamId: playersTable.teamId, isNonPlayingMember: playersTable.isNonPlayingMember })
      .from(playersTable)
      .where(eq(playersTable.tournamentId, tid));
    const playersBought = allPlayers.filter(
      (p) => p.teamId === teamId && (p.status === "sold" || p.status === "retained") && !p.isNonPlayingMember
    ).length;
    if (playersBought >= maximumSquadSize) {
      res.status(400).json({
        error: `Maximum squad size reached — this team already has ${playersBought} player${playersBought !== 1 ? "s" : ""} (limit: ${maximumSquadSize})`,
      });
      return;
    }
  }

  // Category max players check
  if (playerBefore?.categoryId) {
    const [cat] = await db
      .select({ maxPlayers: categoriesTable.maxPlayers, name: categoriesTable.name })
      .from(categoriesTable)
      .where(eq(categoriesTable.id, playerBefore.categoryId));
    if (cat?.maxPlayers && cat.maxPlayers > 0) {
      const catPlayers = await db
        .select({ id: playersTable.id, isNonPlayingMember: playersTable.isNonPlayingMember })
        .from(playersTable)
        .where(
          and(
            eq(playersTable.tournamentId, tid),
            eq(playersTable.teamId, teamId),
            eq(playersTable.categoryId, playerBefore.categoryId),
            inArray(playersTable.status, ["sold", "retained"])
          )
        );
      const catPlayerCount = catPlayers.filter((p) => !p.isNonPlayingMember).length;
      if (catPlayerCount >= cat.maxPlayers) {
        res.status(400).json({
          error: `Category limit reached — your team already has the maximum ${cat.maxPlayers} player${cat.maxPlayers !== 1 ? "s" : ""} in the "${cat.name}" category`,
        });
        return;
      }
    }
  }

  if (amount > 0 && amount > maxAllowedBid) {
    res.status(400).json({ error: formatPurseProtectionBidError(protection, "Insufficient purse for this team") });
    return;
  }

  class ManualSellTransactionAbortError extends Error {
    constructor(public reason: "player_not_available" | "squad_full" | "category_full" | "stale_sell") {
      super(`Manual sell transaction aborted: ${reason}`);
      this.name = "ManualSellTransactionAbortError";
    }
  }

  // All four table writes are atomic — no partial state on failure.
  let sellResult: { soldPlayer: any; team: any; teamAfter: any };
  try {
    sellResult = await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);

      if (isLockedManualStage || expectedRevision !== undefined) {
        const [txSession] = await tx
          .select()
          .from(auctionSessionsTable)
          .where(eq(auctionSessionsTable.tournamentId, tid))
          .for("update");
        if (!txSession || txSession.currentPlayerId !== playerId) {
          throw new ManualSellTransactionAbortError("stale_sell");
        }
        if (expectedRevision !== undefined && (txSession.revision ?? 0) !== expectedRevision) {
          throw new ManualSellTransactionAbortError("stale_sell");
        }
        if (
          isLockedManualStage &&
          ((txSession.manualBiddingStage !== "bidding" && txSession.manualBiddingStage !== "closed") ||
            (txSession.currentBid ?? 0) !== amount)
        ) {
          throw new ManualSellTransactionAbortError("stale_sell");
        }
      }

      // Concurrency check on player status: player must be 'available' (SEC-2026-02)
      const updatedPlayers = await tx
        .update(playersTable)
        .set({ status: "sold", teamId, soldPrice: amount })
        .where(and(
          eq(playersTable.id, playerId),
          eq(playersTable.status, "available"),
        ))
        .returning();

      if (updatedPlayers.length === 0) {
        throw new ManualSellTransactionAbortError("player_not_available");
      }
      const txSoldPlayer = updatedPlayers[0];

      // In-transaction squad limit enforcement (SEC-2026-02)
      if (maximumSquadSize > 0) {
        const txSquadPlayers = await tx
          .select({ id: playersTable.id, isNonPlayingMember: playersTable.isNonPlayingMember })
          .from(playersTable)
          .where(
            and(
              eq(playersTable.tournamentId, tid),
              eq(playersTable.teamId, teamId),
              inArray(playersTable.status, ["sold", "retained"]),
            ),
          );
        const boughtCount = txSquadPlayers.filter((p) => !p.isNonPlayingMember).length;
        if (boughtCount > maximumSquadSize) {
          throw new ManualSellTransactionAbortError("squad_full");
        }
      }

      // In-transaction category limit enforcement
      if (txSoldPlayer?.categoryId) {
        const [txCat] = await tx
          .select({ maxPlayers: categoriesTable.maxPlayers })
          .from(categoriesTable)
          .where(eq(categoriesTable.id, txSoldPlayer.categoryId));
        if (txCat?.maxPlayers && txCat.maxPlayers > 0) {
          const txCatPlayers = await tx
            .select({ id: playersTable.id, isNonPlayingMember: playersTable.isNonPlayingMember })
            .from(playersTable)
            .where(
              and(
                eq(playersTable.tournamentId, tid),
                eq(playersTable.teamId, teamId),
                eq(playersTable.categoryId, txSoldPlayer.categoryId),
                inArray(playersTable.status, ["sold", "retained"]),
              ),
            );
          const txCatCount = txCatPlayers.filter((p) => !p.isNonPlayingMember).length;
          if (txCatCount > txCat.maxPlayers) {
            throw new ManualSellTransactionAbortError("category_full");
          }
        }
      }

      // Phase 6: atomic purse increment — no read-modify-write, no lost update
      if (amount > 0) {
        await tx
          .update(teamsTable)
          .set({ purseUsed: sql`COALESCE(purse_used, 0) + ${amount}` })
          .where(eq(teamsTable.id, teamId));
      }

      // Phase 2 / SEC-2026-03: Always record sale in bidsTable (including amount = 0)
      // so undo stack ordering is strictly preserved and ₹0 manual sales are undoable.
      await tx.insert(bidsTable).values({ tournamentId: tid, playerId, teamId, amount });

      const [txTeam] = await tx.select().from(teamsTable).where(eq(teamsTable.id, teamId));
      const txTeamAfter = txTeam; // same row post-update, re-used for audit snapshot

      await tx
        .update(auctionSessionsTable)
        .set({
          currentPlayerId: null,
          currentPlayerStartedAt: null,
          currentBid: null,
          currentBidTeamId: null,
          timerEndsAt: null,
          timerType: null,
          pausedTimeRemaining: null,
          manualBiddingStage: null,
          manualBidRoundId: null,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: `SOLD: ${txSoldPlayer?.name ?? "Player"} to ${txTeam?.name ?? "Team"} for ₹${amount.toLocaleString("en-IN")} (manual)`,
          lastOutcome: JSON.stringify({
            type: "sold",
            playerId,
            playerName: txSoldPlayer?.name ?? "Player",
            photoUrl: txSoldPlayer?.photoUrl ?? null,
            teamId,
            teamName: txTeam?.name ?? null,
            teamColor: txTeam?.color ?? null,
            teamLogoUrl: txTeam?.logoUrl ?? null,
            amount,
            isManual: true,
          }),
        })
        .where(eq(auctionSessionsTable.tournamentId, tid));

      return { soldPlayer: txSoldPlayer, team: txTeam, teamAfter: txTeamAfter };
    });
  } catch (err: any) {
    if (err instanceof ManualSellTransactionAbortError || err?.name === "ManualSellTransactionAbortError") {
      if (err.reason === "squad_full") {
        res.status(400).json({ error: "Maximum squad size reached for this team." });
        return;
      }
      if (err.reason === "category_full") {
        res.status(400).json({ error: "Category limit reached for this team in this player's category." });
        return;
      }
      if (err.reason === "stale_sell") {
        res.status(409).json({
          error: "Auction state changed before your sale confirmation. Please refresh.",
          hint: "stale_sell",
        });
        return;
      }
      res.status(409).json({
        error: "This player has already been sold or is no longer available.",
        hint: "already_sold",
      });
      return;
    }
    throw err;
  }
  const { soldPlayer, team, teamAfter } = sellResult;

  // Tournament already loaded for trial gate; reuse for notifications/audit.
  const manualTournament = manualSellTournament;

  if (manualTournament?.officialActivatedAt) {
    void notifyPlayerSold({
      mobile: soldPlayer?.mobileNumber ?? null,
      tournamentId: tid,
      playerId: soldPlayer?.id ?? playerId,
      playerName: soldPlayer?.name ?? "Player",
      playerPhotoUrl: soldPlayer?.photoUrl ?? null,
      playerRole: soldPlayer?.role ?? null,
      teamId: team?.id ?? teamId,
      teamName: team?.name ?? "Team",
      teamLogoUrl: team?.logoUrl ?? null,
      teamShortCode: team?.shortCode ?? null,
      teamColor: team?.color ?? null,
      amount,
      tournamentName: manualTournament?.name ?? "the tournament",
      tournamentSport: manualTournament?.sport ?? "cricket",
      auctionUnit: (manualTournament?.auctionUnit ?? "points") as any,
      whatsappConsent: soldPlayer?.whatsappConsent,
    });

    enqueuePlayerSoldEmailAsync({
      playerId,
      teamId,
      amount,
      tournamentId: tid,
    });
  } else {
    logger.info({
      tournamentId: tid,
      playerId,
      licenseStatus: manualTournament?.licenseStatus,
    }, "Manual sell player sold communications suppressed — Activate Live not completed");
  }

  // Synthetic Boundary Bid Logging in manual sell (P0)
  await logManualSellBoundaryEvents({
    tournamentId: tid,
    playerId,
    globalPlayerId: (soldPlayer as any)?.globalPlayerId ?? null,
    winnerTeamId: teamId,
    sport: manualTournament?.sport ?? "cricket",
    basePrice: soldPlayer?.basePrice ?? 0,
    finalAmount: amount,
    playerStartedAt: effectiveStartedAt,
    now,
  });

  // Log player auction end for manual sell (fire-and-forget)
  logPlayerAuctionEnd({
    tournamentId: tid,
    playerId,
    globalPlayerId: (soldPlayer as any)?.globalPlayerId ?? null,
    categoryId: soldPlayer?.categoryId,
    sport: manualTournament?.sport ?? "cricket",
    playerName: soldPlayer?.name ?? "Player",
    playerRole: soldPlayer?.role,
    playerAge: soldPlayer?.age,
    playerCity: soldPlayer?.city,
    basePrice: soldPlayer?.basePrice,
    playerSnapshotJson: JSON.stringify(soldPlayer),
    outcome: "sold",
    finalAmount: amount,
    soldToTeamId: teamId,
    soldToTeamName: team?.name,
    auctionStartedAt: effectiveStartedAt,
    interestedTeamsCount,
  });

  auditLog(req, {
    category: "auction",
    action: "auction.manual_sell",
    summary: `Manual sell: ${soldPlayer?.name ?? "Player"} to ${team?.name ?? "Team"} for ₹${amount.toLocaleString("en-IN")}`,
    severity: "critical",
    reason: reasonResult.reason,
    tournamentId: tid,
    playerId,
    teamId,
    resource: { type: "player", id: playerId },
    before: {
      player: playerBefore ? snapshotPlayer(playerBefore) : null,
      team: teamBefore ? snapshotTeam(teamBefore) : null,
    },
    after: {
      player: soldPlayer ? snapshotPlayer(soldPlayer) : null,
      team: teamAfter ? snapshotTeam(teamAfter) : null,
    },
    metadata: {
      amount,
      teamId,
      isManual: true,
      conflict_of_interest: isOrganizerTeam || isSelfPurchase,
      isSelfDeal: isOrganizerTeam || isSelfPurchase,
      isOrganizerTeam,
      isSelfPurchase,
    },
    alertKey: "auction_manual_sell",
  });

  if (soldPlayer && team) {
    onAuctionPlayerSoldAsync(soldPlayer, team, tid);
  }

  afterPlayerDataChanged(tid, req.log);
  bumpTournamentInsights(tid);
  res.json(await broadcastSoldDelta(tid, { playerId, teamId, amount }, ["bids", "players"]));
});

// POST mark unsold
router.post("/tournaments/:tournamentId/auction/unsold", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const unsoldBodySchema = z.object({
    expectedRevision: z.number().int({ message: "expectedRevision must be an integer" }),
  });
  const unsoldBody = unsoldBodySchema.safeParse(req.body);
  if (!unsoldBody.success) {
    res.status(400).json({
      error: "expectedRevision is required and must be an integer",
      details: unsoldBody.error.flatten(),
    });
    return;
  }
  const unsoldConfirmation = unsoldBody.data;

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;
  if (!session.currentPlayerId) { res.status(400).json({ error: "No current player" }); return; }

  const unsoldStartedAt = session.currentPlayerStartedAt
    ? new Date(session.currentPlayerStartedAt)
    : null;

  if (session.currentBidTeamId !== null) {
    res.status(409).json({
      error: "Cannot mark player unsold: an active bid has been placed.",
      currentBid: session.currentBid,
      currentBidTeamId: session.currentBidTeamId,
      hint: "bid_in_progress",
    });
    return;
  }

  if (session.manualBiddingStage === "closed") {
    res.status(409).json({
      error: "Cannot mark player unsold while manual bidding is closed for winning team selection.",
      currentBid: session.currentBid,
      hint: "manual_bidding_closed",
    });
    return;
  }

  if (session.manualBiddingStage === "bidding" && session.manualBidRoundId) {
    const manualRoundEntries = await db
      .select({ action: auctionManualBidEntriesTable.action })
      .from(auctionManualBidEntriesTable)
      .where(
        and(
          eq(auctionManualBidEntriesTable.tournamentId, tid),
          eq(auctionManualBidEntriesTable.playerId, session.currentPlayerId),
          eq(auctionManualBidEntriesTable.roundId, session.manualBidRoundId),
        ),
      );
    if (manualRoundEntries.some((e) => e.action === "bid" || e.action === "correction")) {
      res.status(409).json({
        error: "Cannot mark player unsold: a floor bid has been recorded.",
        currentBid: session.currentBid,
        hint: "bid_in_progress",
      });
      return;
    }
  }

  if (
    session.revision !== null &&
    session.revision !== undefined &&
    unsoldConfirmation.expectedRevision !== session.revision
  ) {
    res.status(409).json({
      error: "Auction state changed — a new action occurred before your unsold request. Please refresh.",
      currentRevision: session.revision,
      hint: "stale_unsold",
    });
    return;
  }

  const [player] = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, session.currentPlayerId));

  class UnsoldTransactionAbortError extends Error {
    constructor(public reason: "stale_unsold" | "bid_in_progress" | "player_not_available") {
      super(`Unsold transaction aborted: ${reason}`);
      this.name = "UnsoldTransactionAbortError";
    }
  }

  // Atomic: player status and session cleared together — no partial state.
  const currentPlayerId = session.currentPlayerId;
  try {
    await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);

      const [currentSession] = await tx
        .select()
        .from(auctionSessionsTable)
        .where(eq(auctionSessionsTable.tournamentId, tid))
        .for("update");

      if (!currentSession || currentSession.currentPlayerId !== currentPlayerId) {
        throw new UnsoldTransactionAbortError("stale_unsold");
      }

      if (currentSession.currentBidTeamId !== null) {
        throw new UnsoldTransactionAbortError("bid_in_progress");
      }

      if ((currentSession.revision ?? 0) !== unsoldConfirmation.expectedRevision) {
        throw new UnsoldTransactionAbortError("stale_unsold");
      }

      const expectedRevision = unsoldConfirmation.expectedRevision;

      const updatedSessions = await tx
        .update(auctionSessionsTable)
        .set({
          currentPlayerId: null,
          currentPlayerStartedAt: null,
          currentBid: null,
          currentBidTeamId: null,
          timerEndsAt: null,
          timerType: null,
          pausedTimeRemaining: null,
          manualBiddingStage: null,
          manualBidRoundId: null,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: `UNSOLD: ${player?.name ?? "Player"}`,
          lastOutcome: JSON.stringify({
            type: "unsold",
            playerId: player?.id ?? null,
            playerName: player?.name ?? "Player",
            photoUrl: player?.photoUrl ?? null,
          }),
        })
        .where(
          and(
            eq(auctionSessionsTable.tournamentId, tid),
            eq(auctionSessionsTable.currentPlayerId, currentPlayerId),
            isNull(auctionSessionsTable.currentBidTeamId),
            sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${expectedRevision}`,
          ),
        )
        .returning();

      if (updatedSessions.length === 0) {
        throw new UnsoldTransactionAbortError("stale_unsold");
      }

      const updatedPlayers = await tx
        .update(playersTable)
        .set({ status: "unsold" })
        .where(
          and(
            eq(playersTable.id, currentPlayerId),
            eq(playersTable.status, "available"),
          ),
        )
        .returning();

      if (updatedPlayers.length === 0) {
        throw new UnsoldTransactionAbortError("player_not_available");
      }
    });
  } catch (err: any) {
    if (err instanceof UnsoldTransactionAbortError || err?.name === "UnsoldTransactionAbortError") {
      if (err.reason === "bid_in_progress") {
        res.status(409).json({
          error: "Cannot mark player unsold: an active bid has been placed.",
          hint: "bid_in_progress",
        });
        return;
      }
      if (err.reason === "player_not_available") {
        res.status(409).json({
          error: "This player is no longer available to be marked unsold.",
          hint: "player_not_available",
        });
        return;
      }
      res.status(409).json({
        error: "Auction state changed — a new action occurred before your unsold request. Please refresh.",
        hint: "stale_unsold",
      });
      return;
    }
    throw err;
  }

  // Tournament fetch is read-only; after commit so logging uses fresh data.
  const unsoldTournament = tournament;

  // Log player auction end as unsold (fire-and-forget)
  logPlayerAuctionEnd({
    tournamentId: tid,
    playerId: player!.id,
    globalPlayerId: (player as any)?.globalPlayerId ?? null,
    categoryId: player?.categoryId,
    sport: unsoldTournament?.sport ?? "cricket",
    playerName: player?.name ?? "Player",
    playerRole: player?.role,
    playerAge: player?.age,
    playerCity: player?.city,
    basePrice: player?.basePrice,
    playerSnapshotJson: JSON.stringify(player),
    outcome: "unsold",
    finalAmount: null,
    soldToTeamId: null,
    soldToTeamName: null,
    auctionStartedAt: unsoldStartedAt,
  });

  afterPlayerDataChanged(tid, req.log);
  bumpTournamentInsights(tid);
  res.json(await broadcastPostCommitSafely(tid, "unsold", () => broadcastState(tid, ["players"])));
});

// POST re-auction a previously sold/unsold player
router.post("/tournaments/:tournamentId/auction/re-auction", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    playerId: z.number().int(),
    startFromBase: z.boolean().optional().default(true),
    startingBid: z.number().int().optional(),
    reason: z.string().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  if (parsed.data.expectedRevision === undefined) {
    res.status(426).json({ error: UPGRADE_REQUIRED_MSG, code: "upgrade_required" });
    return;
  }
  const expectedRevision = parsed.data.expectedRevision;

  const reasonResult = parseAuditReason(req.body, false);
  if (!reasonResult.ok) { res.status(400).json({ error: reasonResult.error }); return; }

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;

  const { playerId, startFromBase, startingBid: customStartingBid } = parsed.data;
  if (session.currentPlayerId && session.currentPlayerId !== playerId) {
    res.status(400).json({ error: "A player is currently on the block. Conclude or defer them before re-auctioning another player." });
    return;
  }

  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));

  if (!player) { res.status(404).json({ error: "Player not found" }); return; }

  // Fetch read-only data before the transaction so they are available both
  // inside (for writes) and outside (for notifications/audit).
  const reTournament = tournament;
  const resolvedBid = resolveSinglePlayerReAuctionBid({
    startFromBase,
    startingBid: customStartingBid,
    playerBasePrice: player.basePrice,
    playerSoldPrice: player.soldPrice,
    tournamentMinBid: reTournament?.minBid ?? 0,
  });
  if (!resolvedBid.ok) {
    res.status(400).json({ error: resolvedBid.error });
    return;
  }
  const startingBid = resolvedBid.startingBid;
  const timerSecs = reTournament?.timerSeconds ?? 30;

  let deferredIds: number[] = [];
  try { if (session.deferredPlayerIds) deferredIds = JSON.parse(session.deferredPlayerIds); } catch { /* ignore */ }
  const nextDeferredIds = deferredIds.filter((id) => id !== playerId);

  // Atomic: purse reversal + bid deletion + player reset + session update + mark superseded.
  let returnToLive = liveAuctionSessionWrite(session.obsContextJson);
  class ReAuctionStaleError extends Error {}
  try {
    await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);
      const [freshSession] = await tx
        .select({ obsContextJson: auctionSessionsTable.obsContextJson })
        .from(auctionSessionsTable)
        .where(eq(auctionSessionsTable.tournamentId, tid))
        .for("update")
        .limit(1);
      returnToLive = liveAuctionSessionWrite(freshSession?.obsContextJson ?? session.obsContextJson);

      // Mark previous auction player events as superseded
      await tx
        .update(auctionPlayerEventsTable)
        .set({ isSuperseded: true })
        .where(
          and(
            eq(auctionPlayerEventsTable.tournamentId, tid),
            eq(auctionPlayerEventsTable.playerId, playerId),
          ),
        );

      // If player was sold, reverse purse usage (Phase 6: atomic decrement, clamped at 0)
      if (player.status === "sold" && player.teamId && player.soldPrice) {
        await tx
          .update(teamsTable)
          .set({ purseUsed: sql`GREATEST(0, COALESCE(purse_used, 0) - ${player.soldPrice})` })
          .where(eq(teamsTable.id, player.teamId));
        await tx
          .delete(bidsTable)
          .where(and(eq(bidsTable.playerId, playerId), eq(bidsTable.tournamentId, tid)));
      }

      await tx
        .update(playersTable)
        .set({ status: "available", teamId: null, soldPrice: null })
        .where(eq(playersTable.id, playerId));

      const updatedReAuction = await tx
        .update(auctionSessionsTable)
        .set({
          status: "active",
          currentPlayerId: playerId,
          currentPlayerStartedAt: new Date(),
          currentBid: startingBid,
          currentBidTeamId: null,
          timerSeconds: timerSecs,
          timerEndsAt: null,
          timerType: null,
          manualBiddingStage: null,
          manualBidRoundId: null,
          deferredPlayerIds: nextDeferredIds.length > 0 ? JSON.stringify(nextDeferredIds) : null,
          randomDrawQueue: null,
          revision: sql`COALESCE(revision, 0) + 1`,
          lastAction: `RE-AUCTION: ${player.name}`,
          lastOutcome: null,
          ...returnToLive,
        })
        .where(
          and(
            eq(auctionSessionsTable.tournamentId, tid),
            sql`COALESCE(${auctionSessionsTable.revision}, 0) = ${expectedRevision}`,
          ),
        )
        .returning({ id: auctionSessionsTable.id });
      if (updatedReAuction.length === 0) {
        throw new ReAuctionStaleError();
      }
    });
  } catch (err) {
    if (err instanceof ReAuctionStaleError) {
      res.status(409).json({
        error: "Auction state changed — a new action occurred before your re-auction request. Please refresh.",
        hint: "stale_reauction",
      });
      return;
    }
    throw err;
  }
  rememberLedOverlayPatch(tid, returnToLive);

  logPlayerAuctionStart({
    tournamentId: tid,
    playerId: player.id,
    globalPlayerId: (player as any).globalPlayerId ?? null,
    categoryId: player.categoryId,
    sport: reTournament?.sport ?? "cricket",
    playerName: player.name,
    playerRole: player.role,
    playerAge: player.age,
    playerCity: player.city,
    basePrice: startingBid,
    playerSnapshotJson: JSON.stringify(player),
  });

  const [playerAfter] = await db.select().from(playersTable).where(eq(playersTable.id, playerId));
  auditLog(req, {
    category: "auction",
    action: "auction.reauction",
    summary: `Re-auction: ${player.name} returned to pool`,
    severity: "critical",
    reason: reasonResult.reason,
    tournamentId: tid,
    playerId,
    teamId: player.teamId ?? undefined,
    resource: { type: "player", id: playerId },
    before: { player: snapshotPlayer(player) },
    after: { player: playerAfter ? snapshotPlayer(playerAfter) : null },
    metadata: { startFromBase, priorStatus: player.status, priorSoldPrice: player.soldPrice },
    alertKey: "auction_reauction",
  });

  afterPlayerDataChanged(tid, req.log);
  res.json(await broadcastPostCommitSafely(tid, "re-auction", () => broadcastState(tid, ["bids", "purses", "players"])));
});

// POST re-auction all unsold — reset all unsold players back to available for another round
router.post("/tournaments/:tournamentId/auction/re-auction-unsold", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const reasonResult = parseAuditReason(req.body, false);
  if (!reasonResult.ok) { res.status(400).json({ error: reasonResult.error }); return; }

  const bodySchema = z.object({
    strategy: z.enum(["keep_existing", "reset_defaults", "fixed"]).optional(),
    fixedAmount: z.number().int().optional(),
  });
  const bodyParsed = bodySchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const strategyResult = parseReAuctionStrategyFromRequest(bodyParsed.data);
  if (!strategyResult.ok) { res.status(400).json({ error: strategyResult.error }); return; }

  const tournamentForStrategy = tournament;

  if (strategyResult.strategy.mode === "fixed") {
    const fixedValidation = validateFixedReAuctionAmount(
      strategyResult.strategy.fixedAmount ?? 0,
      tournamentForStrategy?.minBid ?? 0,
    );
    if (!fixedValidation.ok) {
      res.status(400).json({ error: fixedValidation.error });
      return;
    }
    strategyResult.strategy.fixedAmount = fixedValidation.amount;
  }

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;

  const unsoldPlayers = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.tournamentId, tid), eq(playersTable.status, "unsold")));

  if (unsoldPlayers.length === 0) {
    res.status(400).json({ error: "No unsold players to re-auction" });
    return;
  }

  // Atomic: all player resets, mark superseded, and session update succeed together.
  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);

    const unsoldIds = unsoldPlayers.map((p) => p.id);
    if (unsoldIds.length > 0) {
      await tx
        .update(auctionPlayerEventsTable)
        .set({ isSuperseded: true })
        .where(
          and(
            eq(auctionPlayerEventsTable.tournamentId, tid),
            inArray(auctionPlayerEventsTable.playerId, unsoldIds),
          ),
        );
    }

    for (const p of unsoldPlayers) {
      await tx
        .update(playersTable)
        .set({ status: "available" })
        .where(eq(playersTable.id, p.id));
    }

    await tx
      .update(auctionSessionsTable)
      .set({
        randomDrawQueue: null,
        reAuctionStrategyJson: serializeReAuctionStrategy(strategyResult.strategy),
        revision: sql`COALESCE(revision, 0) + 1`,
        lastAction: `RE-AUCTION ROUND: ${unsoldPlayers.length} unsold players returned to queue`,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
  });

  auditLog(req, {
    category: "auction",
    action: "auction.reauction_all_unsold",
    summary: `Re-auction round: ${unsoldPlayers.length} unsold players returned to queue`,
    severity: "critical",
    reason: reasonResult.reason,
    tournamentId: tid,
    resource: { type: "auction_session", id: tid },
    metadata: {
      playerCount: unsoldPlayers.length,
      playerIds: unsoldPlayers.map((p) => p.id),
      reAuctionStrategy: strategyResult.strategy,
    },
    alertKey: "auction_reauction_bulk",
  });

  afterPlayerDataChanged(tid, req.log);
  res.json(await broadcastState(tid, ["players"]));
});

router.get("/tournaments/:tournamentId/auction/demo-session", async (req, res) => {
  const tid = parseInt(req.params.tournamentId as string);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (tournament?.licenseStatus !== "trial") {
    res.json({ loaded: false, eligible: false });
    return;
  }
  const demoReset = await import("../lib/auction-demo-reset");
  const loaded = await demoReset.findLoadedDemoSession(tid);
  if (!loaded) {
    res.json({ loaded: false, eligible: true });
    return;
  }
  const counts = await demoReset.getDemoSessionCounts(loaded.id);
  res.json({
    loaded: true,
    eligible: true,
    sessionId: loaded.id,
    createdAt: loaded.createdAt,
    ...counts,
  });
});

const demoLoadSchema = z.object({
  settingsApplied: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  teams: z.array(z.object({
    name: z.string().min(1),
    shortCode: z.string().min(1),
    ownerName: z.string().min(1),
    ownerMobile: z.string(),
    accessCode: z.string().nullable().optional(),
    logoUrl: z.string().nullable().optional(),
    color: z.string().nullable().optional(),
    purse: z.number().int().optional(),
    purseUsed: z.number().int().optional(),
  })).optional(),
  players: z.array(z.object({
    name: z.string().min(1),
    photoUrl: z.string().nullable().optional(),
    role: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    battingStyle: z.string().nullable().optional(),
    bowlingStyle: z.string().nullable().optional(),
    age: z.number().int().nullable().optional(),
    basePrice: z.number().int().nullable().optional(),
    teamIndex: z.number().int().nullable().optional(),
    categoryIndex: z.number().int().nullable().optional(),
    status: z.string().optional(),
    soldPrice: z.number().int().nullable().optional(),
    retainedPrice: z.number().int().nullable().optional(),
  })).optional(),
  sponsors: z.array(z.object({
    demoSponsorId: z.string().min(1),
    name: z.string().optional(),
    url: z.string().min(1),
    tier: z.string().optional(),
  })).optional(),
  categories: z.array(z.object({
    name: z.string().min(1),
    minBid: z.number().int().optional(),
    bidIncrement: z.number().int().optional(),
    colorCode: z.string().optional(),
  })).optional(),
  ownerSessions: z.array(z.object({
    id: z.string().min(1),
    teamIndex: z.number().int(),
  })).optional(),
  retentions: z.array(z.object({
    auctionPlayerIndex: z.number().int(),
    auctionTeamIndex: z.number().int(),
  })).optional(),
  masterSponsors: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    logoUrl: z.string().nullable().optional(),
  })).optional(),
});

router.post("/tournaments/:tournamentId/auction/demo-session", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  if (tournament?.licenseStatus !== "trial") {
    res.status(403).json({ error: "Demo data can only be loaded while the tournament license is a trial. Licensed tournaments cannot load trial demo data." });
    return;
  }
  const parsed = demoLoadSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Invalid demo load" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  const demoReset = await import("../lib/auction-demo-reset");
  try {
    const created = await demoReset.loadOrganizerDemoSession({
      tournamentId: tid,
      organizerId: tournament.organizerId ?? -1,
      ...parsed.data,
    });
    auditLog(req, {
      category: "auction",
      action: "auction.demo_load",
      summary: `Demo session ${created.sessionId} loaded`,
      severity: "warning",
      outcome: "success",
      tournamentId: tid,
      resource: { type: "tournament", id: tid },
      metadata: { demoSessionId: created.sessionId, organizerId: tournament.organizerId, ...created },
      alertKey: "auction_demo_load",
    });
    invalidateIntelCacheForTournament(tid);
    invalidateStateCache(tid);
    bumpTournamentInsights(tid);
    afterPlayerDataChanged(tid, req.log);
    res.status(201).json(created);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Demo load failed";
    const status = message.includes("permission") || message.includes("trial") ? 403 : message.includes("already loaded") ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

// POST reset trial auction — reset all non-retained players to available, clear bids and intelligence logs.
// When a demo session is loaded, only that session's owned records are removed.
// Operator panel: tournament organizer password. Admin panel: super admin password (ADMIN_PASSWORD).
router.post("/tournaments/:tournamentId/auction/reset-trial", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const body = z.object({
    password: z.string().optional(),
    reason: z.string().optional(),
    resetContext: z.enum(["organizer", "admin"]).optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request" }); return; }
  const submittedPw = (body.data.password ?? "").trim();
  const resetContext = body.data.resetContext ?? (req.jwtUser?.isAdmin ? "admin" : "organizer");
  const reasonResult = parseAuditReason(req.body, resetContext === "admin");
  if (!reasonResult.ok) { res.status(400).json({ error: reasonResult.error }); return; }
  const auditReason =
    reasonResult.reason ??
    `Organizer cleared practice auction data on ${new Date().toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    })} (IST)`;

  const safeCompare = (a: string, b: string) => {
    if (a.length !== b.length) return false;
    let r = 0;
    for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  };

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }
  if (!requireAuctionModule(res, tournament)) return;

  if (tournament.officialActivatedAt) {
    res.status(403).json({
      error: "Tournament is officially activated for live production. Reset is permanently locked.",
      code: "RESET_AFTER_ACTIVATION_LOCKED",
    });
    return;
  }

  if (resetContext === "organizer" && tournament.status === "completed") {
    res.status(403).json({
      error: "This tournament is completed. Auction reset is no longer available from the organizer panel.",
    });
    return;
  }

  const masterPw = getAdminPassword();
  const isMasterMatch = !!masterPw && safeCompare(submittedPw, masterPw);
  const isOperatorMatch = !!tournament.organizerPassword && safeCompare(submittedPw, tournament.organizerPassword);
  const previousResetCount = tournament.resetCount ?? 0;

  const authenticatedOrganizer = isTournamentOrganizer(req, tid, tournament.organizerId);

  let resetActor: "operator" | "super_admin";
  if (resetContext === "organizer") {
    if (authenticatedOrganizer) {
      resetActor = "operator";
    } else if (submittedPw && tournament.organizerPassword) {
      if (!isOperatorMatch) {
        res.status(401).json({ error: "Incorrect organizer password" });
        return;
      }
      resetActor = "operator";
    } else if (req.jwtUser?.organizerAccountId || req.jwtUser?.organizer?.[String(tid)]) {
      // Signed-in organizer account or tournament session present but not authorized
      // for this tournament (e.g. stale JWT or unlinked tournament).
      res.status(403).json({ error: "You do not have permission to reset this tournament." });
      return;
    } else if (!tournament.organizerPassword) {
      res.status(401).json({
        error: "Organizer sign-in required. Open the organizer portal, sign in with your account, then try again.",
      });
      return;
    } else {
      res.status(401).json({ error: "Organizer password required to reset this tournament." });
      return;
    }
  } else if (isMasterMatch) {
    resetActor = "super_admin";
  } else {
    res.status(401).json({ error: "Incorrect super admin password" });
    return;
  }

  const cleanupLock = tryBeginAuctionCleanup(tid);
  if (!cleanupLock) {
    res.status(409).json({ error: "A reset is already running for this tournament." });
    return;
  }

  try {
  const demoReset = await import("../lib/auction-demo-reset");
  const loadedDemo = await demoReset.findLoadedDemoSession(tid);
  if (loadedDemo) {
    try {
      const outcome = await demoReset.commitLoadedDemoReset({
        tournamentId: tid,
        actorOrganizerId: tournament.organizerId ?? -1,
        actorLabel: resetActor,
      });
      if (outcome.mode === "demo") {
        invalidateIntelCacheForTournament(tid);
        bumpTournamentInsights(tid);
        auditLog(req, {
          category: "auction",
          action: "auction.reset_demo",
          summary: `Demo session ${loadedDemo.id} removed by ${resetActor}`,
          severity: "critical",
          outcome: "success",
          reason: auditReason,
          tournamentId: tid,
          resource: { type: "tournament", id: tid },
          metadata: {
            resetActor,
            demoSessionId: loadedDemo.id,
            organizerId: tournament.organizerId,
            removedMediaUrls: outcome.removedMediaUrls,
            deletedPlayers: outcome.plan.deletePlayerIds.length,
            deletedTeams: outcome.plan.deleteTeamIds.length,
            deletedMasterSponsors: outcome.plan.deleteMasterSponsorIds.length,
            deletedCategories: outcome.plan.deleteCategoryIds.length,
          },
          alertKey: "auction_reset_demo",
        });
        afterPlayerDataChanged(tid, req.log);
        const state = await broadcastState(tid, ["bids", "purses", "players", "teams"]);
        res.json({ ...state, resetMode: "demo", removedMediaUrls: outcome.removedMediaUrls });
        return;
      }
    } catch (err) {
      if (err instanceof demoReset.DemoResetConflictError) {
        auditLog(req, {
          category: "auction",
          action: "auction.reset_demo",
          summary: `Demo reset blocked for session ${loadedDemo.id}`,
          severity: "critical",
          outcome: "failure",
          reason: err.message,
          tournamentId: tid,
          resource: { type: "tournament", id: tid },
          metadata: {
            resetActor,
            demoSessionId: loadedDemo.id,
            organizerId: tournament.organizerId,
            conflicts: err.conflicts,
          },
          alertKey: "auction_reset_demo",
        });
        res.status(409).json({ error: err.message, conflicts: err.conflicts });
        return;
      }
      if (err instanceof demoReset.DemoResetForbiddenError) {
        auditLog(req, {
          category: "auction",
          action: "auction.reset_demo",
          summary: `Demo reset denied for tournament ${tid}`,
          severity: "warning",
          outcome: "denied",
          reason: err.message,
          tournamentId: tid,
          resource: { type: "tournament", id: tid },
          metadata: { resetActor, demoSessionId: loadedDemo.id, organizerId: tournament.organizerId },
          alertKey: "auction_reset_demo",
        });
        res.status(403).json({ error: err.message });
        return;
      }
      throw err;
    }
  }

  const allPlayers = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tid));

  // Fetch teams before the transaction (read-only; used to compute retained purse cost).
  const teams = await db
    .select()
    .from(teamsTable)
    .where(eq(teamsTable.tournamentId, tid));

  const practicePlan = planPracticeReset(allPlayers, teams);

  // Atomic: practice reset either succeeds together or is fully rolled back.
  // invalidateIntelCacheForTournament (in-memory) runs after commit.
  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    if (practicePlan.clearPlayerIds.length > 0) {
      await tx
        .update(playersTable)
        .set({ status: "available", teamId: null, soldPrice: null })
        .where(inArray(playersTable.id, practicePlan.clearPlayerIds));
    }

    for (const team of teams) {
      await tx
        .update(teamsTable)
        .set({ purseUsed: practicePlan.purseByTeamId[team.id] ?? 0 })
        .where(eq(teamsTable.id, team.id));
    }

    const resetBoosterCancelReason = `Cancelled during auction reset: ${auditReason}`;
    await tx
      .update(purseBoostersTable)
      .set({
        status: "cancelled",
        cancelledByType: resetActor === "super_admin" ? "super_admin" : "tournament_organizer",
        cancelledByLabel: resetActor === "super_admin" ? "Super Admin" : "Organizer",
        cancelledAt: new Date(),
        cancelReason: resetBoosterCancelReason,
      })
      .where(
        and(
          eq(purseBoostersTable.tournamentId, tid),
          eq(purseBoostersTable.status, "active"),
        ),
      );

    await tx.delete(bidsTable).where(eq(bidsTable.tournamentId, tid));

    // Trial resets must not leave behavioral intelligence — it would pollute live analytics.
    await tx.delete(auctionBidEventsTable).where(eq(auctionBidEventsTable.tournamentId, tid));
    await tx
      .delete(auctionPlayerEventsTable)
      .where(eq(auctionPlayerEventsTable.tournamentId, tid));
    await tx
      .delete(auctionTimerEventsTable)
      .where(eq(auctionTimerEventsTable.tournamentId, tid));
    if (auctionManualBidEntriesTable) {
      await tx
        .delete(auctionManualBidEntriesTable)
        .where(eq(auctionManualBidEntriesTable.tournamentId, tid));
    }

    await tx
      .update(auctionSessionsTable)
      .set({
        status: "idle",
        currentPlayerId: null,
        currentPlayerStartedAt: null,
        currentBid: null,
        currentBidTeamId: null,
        timerEndsAt: null,
        manualBiddingStage: null,
        manualBidRoundId: null,
        deferredPlayerIds: null,
        randomDrawQueue: null,
        reAuctionStrategyJson: null,
        soldPlayersCount: 0,
        unsoldPlayersCount: 0,
        lastAction: "Reset complete — ready for live auction",
        lastOutcome: null,
        fortuneWheelActive: false,
        wheelSpinning: false,
        wheelWinner: null,
        lastPurseBoosterJson: null,
        lastLedToastJson: null,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));

    await tx
      .update(tournamentsTable)
      .set({
        status: "setup",
        resetCount: previousResetCount + 1,
        lastResetAt: new Date(),
        lastResetBy: resetActor,
        // A reset always clears the admin lock — the act of resetting implies the
        // tournament is being prepared for another live run.
        adminLocked: false,
        adminLockedAt: null,
      })
      .where(eq(tournamentsTable.id, tid));
  });

  // In-memory cache invalidation — runs after the DB transaction commits.
  invalidateIntelCacheForTournament(tid);
  bumpTournamentInsights(tid);

  auditLog(req, {
    category: "auction",
    action: "auction.reset_trial",
    summary: `Trial auction reset by ${resetActor}`,
    severity: "critical",
    reason: auditReason,
    tournamentId: tid,
    resource: { type: "tournament", id: tid },
    metadata: {
      resetActor,
      previousResetCount,
      newResetCount: previousResetCount + 1,
      playerCount: allPlayers.length,
      teamCount: teams.length,
    },
    alertKey: "auction_reset_trial",
  });

  afterPlayerDataChanged(tid, req.log);
  const practiceState = await broadcastState(tid, ["bids", "purses", "players"]);
  res.json({ ...practiceState, resetMode: "practice" });
  } finally {
    cleanupLock.release();
  }
});

// POST defer current player — send to deferred queue; operator loads next via Next Player
router.post("/tournaments/:tournamentId/auction/defer-player", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;
  if (!session.currentPlayerId) {
    res.status(400).json({ error: "No player currently on the block" });
    return;
  }

  const deferredId = session.currentPlayerId;
  const deferredStartedAt = session.currentPlayerStartedAt
    ? new Date(session.currentPlayerStartedAt)
    : null;

  const [deferredPlayer] = await db
    .select({
      id: playersTable.id,
      name: playersTable.name,
      photoUrl: playersTable.photoUrl,
      basePrice: playersTable.basePrice,
    })
    .from(playersTable)
    .where(eq(playersTable.id, deferredId));

  let deferredIds: number[] = [];
  try { if (session.deferredPlayerIds) deferredIds = JSON.parse(session.deferredPlayerIds); } catch { /* ignore */ }
  if (!deferredIds.includes(deferredId)) deferredIds.push(deferredId);

  const timerSecs = tournament?.timerSeconds ?? 30;

  await db
    .update(auctionSessionsTable)
    .set({
      status: "active",
      currentPlayerId: null,
      currentPlayerStartedAt: null,
      currentBid: null,
      currentBidTeamId: null,
      timerSeconds: timerSecs,
      timerEndsAt: null,
      timerType: null,
      pausedTimeRemaining: null,
      manualBiddingStage: null,
      manualBidRoundId: null,
      deferredPlayerIds: deferredIds.length > 0 ? JSON.stringify(deferredIds) : null,
      revision: sql`COALESCE(revision, 0) + 1`,
      lastAction: `Brought later: ${deferredPlayer?.name ?? "Player"} — select next player`,
      lastOutcome: JSON.stringify({
        type: "deferred",
        playerId: deferredPlayer?.id ?? deferredId,
        playerName: deferredPlayer?.name ?? "Player",
        photoUrl: deferredPlayer?.photoUrl ?? null,
        amount: deferredPlayer?.basePrice ?? null,
      }),
    })
    .where(eq(auctionSessionsTable.tournamentId, tid));

  logPlayerAuctionEnd({
    tournamentId: tid,
    playerId: deferredId,
    globalPlayerId: null,
    categoryId: null,
    sport: tournament?.sport ?? "cricket",
    playerName: deferredPlayer?.name ?? "Player",
    playerRole: null,
    playerAge: null,
    playerCity: null,
    basePrice: null,
    playerSnapshotJson: "{}",
    outcome: "deferred",
    finalAmount: null,
    soldToTeamId: null,
    soldToTeamName: null,
    auctionStartedAt: deferredStartedAt,
  });

  res.json(await broadcastState(tid, ["players"]));
});

// POST undo last action
router.post("/tournaments/:tournamentId/auction/undo", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (rejectIfAuctionCleanupInProgress(tid, res)) return;
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const reasonResult = parseAuditReason(req.body, true);
  if (!reasonResult.ok) { res.status(400).json({ error: reasonResult.error }); return; }

  const lastBid = await db
    .select()
    .from(bidsTable)
    .where(eq(bidsTable.tournamentId, tid))
    .orderBy(desc(bidsTable.timestamp))
    .limit(1);

  if (lastBid.length > 0) {
    const bid = lastBid[0];
    const [playerBefore] = await db.select().from(playersTable).where(eq(playersTable.id, bid.playerId));
    const [teamBefore] = await db.select().from(teamsTable).where(eq(teamsTable.id, bid.teamId));
    const [sessionBefore] = await db
      .select()
      .from(auctionSessionsTable)
      .where(eq(auctionSessionsTable.tournamentId, tid));

    const purseUsedBefore = teamBefore?.purseUsed ?? 0;
    const purseUsedAfter = Math.max(0, purseUsedBefore - bid.amount); // kept for audit metadata

    // Atomic: player reset + purse reversal + bid deletion + session update + mark superseded.
    const { player, teamAfter } = await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
      // Mark undone player events as superseded so phantom sales do not corrupt intelligence analytics
      await tx
        .update(auctionPlayerEventsTable)
        .set({ isSuperseded: true })
        .where(
          and(
            eq(auctionPlayerEventsTable.tournamentId, tid),
            eq(auctionPlayerEventsTable.playerId, bid.playerId),
          ),
        );

      await tx
        .update(playersTable)
        .set({ status: "available", teamId: null, soldPrice: null })
        .where(eq(playersTable.id, bid.playerId));

      // Phase 6: atomic decrement — GREATEST(0, …) prevents negative purse
      if (teamBefore) {
        await tx
          .update(teamsTable)
          .set({ purseUsed: sql`GREATEST(0, COALESCE(purse_used, 0) - ${bid.amount})` })
          .where(eq(teamsTable.id, bid.teamId));
      }

      await tx.delete(bidsTable).where(eq(bidsTable.id, bid.id));

      await tx
        .update(auctionSessionsTable)
        .set({
          lastAction: `Undone: ${playerBefore?.name ?? "Player"} returned to pool`,
          randomDrawQueue: null,
          revision: sql`COALESCE(revision, 0) + 1`,
        })
        .where(eq(auctionSessionsTable.tournamentId, tid));

      // Re-fetch post-transaction state for the audit "after" snapshot.
      const [txPlayer] = await tx.select().from(playersTable).where(eq(playersTable.id, bid.playerId));
      const [txTeamAfter] = await tx.select().from(teamsTable).where(eq(teamsTable.id, bid.teamId));
      return { player: txPlayer, teamAfter: txTeamAfter };
    });

    auditLog(req, {
      category: "auction",
      action: "auction.undo",
      summary: `Undo: ${playerBefore?.name ?? "Player"} sale to ${teamBefore?.name ?? "team"} reversed (₹${bid.amount.toLocaleString("en-IN")})`,
      severity: "critical",
      reason: reasonResult.reason,
      tournamentId: tid,
      playerId: bid.playerId,
      teamId: bid.teamId,
      resource: { type: "bid", id: bid.id },
      related: { table: "bids", id: bid.id },
      before: {
        player: playerBefore ? snapshotPlayer(playerBefore) : null,
        team: teamBefore ? snapshotTeam(teamBefore) : null,
        bid: {
          id: bid.id,
          amount: bid.amount,
          timestamp: bid.timestamp?.toISOString?.() ?? null,
          playerId: bid.playerId,
          teamId: bid.teamId,
        },
        session: sessionBefore
          ? { status: sessionBefore.status, currentPlayerId: sessionBefore.currentPlayerId, currentBid: sessionBefore.currentBid }
          : null,
      },
      after: {
        player: player ? snapshotPlayer(player) : null,
        team: teamAfter ? snapshotTeam(teamAfter) : null,
        bid: null,
      },
      metadata: {
        undoType: "last_bid_sale",
        bidId: bid.id,
        amount: bid.amount,
        purseDelta: -bid.amount,
        purseUsedBefore,
        purseUsedAfter,
        playerName: playerBefore?.name ?? null,
        teamName: teamBefore?.name ?? null,
        teamShortCode: teamBefore?.shortCode ?? null,
        bidTimestamp: bid.timestamp?.toISOString?.() ?? null,
        saleReversed: true,
      },
      alertKey: "auction_undo",
    });
  } else {
    await db
      .update(auctionSessionsTable)
      .set({
        lastAction: "Nothing to undo",
        revision: sql`COALESCE(revision, 0) + 1`,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    auditLog(req, {
      category: "auction",
      action: "auction.undo",
      summary: "Undo attempted — nothing to undo",
      outcome: "partial",
      reason: reasonResult.reason,
      tournamentId: tid,
    });
  }

  afterPlayerDataChanged(tid, req.log);
  res.json(await broadcastPostCommitSafely(tid, "undo", () => broadcastState(tid, ["bids", "purses", "players"])));
});

// POST set LED display overlay mode (off | team | player | top5 | banner)
router.post("/tournaments/:tournamentId/auction/display-overlay", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({
    mode: z.enum(["off", "team", "player", "top5", "banner"]),
    expectedRevision: z.number().int().nonnegative().optional(),
    bannerVariant: z.enum(["default", "custom"]).optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  await getOrCreateSession(tid);
  const overlayPatch = ledOverlaySessionPatch(body.data.mode);
  const committed = await commitPresentationContext(db, {
    tournamentId: tid,
    expectedRevision: body.data.expectedRevision,
    ...(body.data.mode === "off"
      ? { context: "auction" as const, preserveSelectedTeamId: true }
      : { preserveContextAndSelection: true }),
    bannerVariant: body.data.bannerVariant,
    overlayPatch,
  });
  if (!committed.ok) {
    const failure = presentationWriteFailure(committed.code);
    res.status(failure.status).json({ error: failure.error, code: failure.code });
    return;
  }
  res.json(
    await broadcastPostCommitSafely(tid, "display-overlay", () =>
      broadcastLedOverlayPatch(tid, overlayPatch, { presentationContext: committed.presentation }),
    ),
  );
});

// POST set explicit on-air presentation context (OBS / future displays)
router.post("/tournaments/:tournamentId/auction/presentation-context", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const globalBrandingSchema = z.union([
    z.object({
      kind: z.literal("sponsor"),
      sponsorId: z.string().trim().max(120).nullable().optional(),
      sponsorIndex: z.number().int().nonnegative().nullable().optional(),
      name: z.string().trim().max(120),
      logoUrl: z.string().trim().max(2000),
      tier: z.string().trim().max(80).nullable().optional(),
      heading: z.string().trim().max(140).nullable().optional(),
      details: z.string().trim().max(280).nullable().optional(),
    }).strict(),
    z.object({
      kind: z.literal("bidwar"),
      heading: z.string().trim().max(140).nullable().optional(),
      info: z.string().trim().max(280).nullable().optional(),
    }).strict(),
  ]);

  const body = z.object({
    context: z.enum(["auction", "top5", "team"]).optional(),
    selectedTeamId: z.number().int().nullable().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    prize: z.object({
      line1: z.string().trim().min(1).max(100),
      line2: z.string().trim().min(1).max(180),
    }).strict().nullable().optional(),
    sponsorMode: z.enum(["ticker", "showcase", "parade", "team", "tournament"]).nullable().optional(),
    triggerRibbonBrand: z.boolean().optional(),
    bannerVariant: z.enum(["default", "custom"]).nullable().optional(),
    globalBranding: globalBrandingSchema.nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  await getOrCreateSession(tid);
  const [session] = await db
    .select({ obsContextJson: auctionSessionsTable.obsContextJson })
    .from(auctionSessionsTable)
    .where(eq(auctionSessionsTable.tournamentId, tid))
    .limit(1);
  const current = parsePersistedPresentationContext(session?.obsContextJson);
  const nextContext = body.data.context ?? current.context;
  const sceneWrite = body.data.context !== undefined || body.data.selectedTeamId !== undefined;
  const overlayPatch = sceneWrite
    ? ledOverlaySessionPatch(overlayModeFromPresentationContext(nextContext))
    : undefined;
  const committed = await commitPresentationContext(db, {
    tournamentId: tid,
    expectedRevision: body.data.expectedRevision,
    context: nextContext,
    selectedTeamId: body.data.selectedTeamId,
    overlayPatch,
    prize: body.data.prize,
    sponsorMode: body.data.sponsorMode,
    triggerRibbonBrand: body.data.triggerRibbonBrand,
    bannerVariant: body.data.bannerVariant,
    globalBranding: body.data.globalBranding,
  });
  if (!committed.ok) {
    const failure = presentationWriteFailure(committed.code);
    res.status(failure.status).json({ error: failure.error, code: failure.code });
    return;
  }
  if (!overlayPatch) {
    const emitted = await broadcastPostCommitSafely(tid, "presentation-context", () =>
      serializeAuctionBroadcast(tid, async () => {
        const buildWithPresentation = async (): Promise<AuctionState> => {
          const dbRevs = await readLatestDbRevisions(tid);
          const cached = peekAuctionStateCache(tid);
          const cachedRevs = cached ? extractAuctionAndPresRevisions(cached) : null;
          const base =
            cached &&
            cachedRevs &&
            cachedRevs.auctionRev >= dbRevs.auctionRev &&
            cachedRevs.presRev >= dbRevs.presRev
              ? cached
              : await (async () => {
                  invalidateStateCache(tid);
                  return getCachedOrBuildState(tid);
                })();
          const nextState = { ...base, presentationContext: committed.presentation } as AuctionState;
          writeAuctionStateCache(tid, nextState);
          return nextState;
        };
        const initialState = await buildWithPresentation();
        return emitFreshStateWithRetry(
          tid,
          initialState,
          async () => {
            invalidateStateCache(tid);
            return getCachedOrBuildState(tid);
          },
          [],
        );
      }),
    );
    res.json(emitted);
    return;
  }
  res.json(
    await broadcastPostCommitSafely(tid, "presentation-context-overlay", () =>
      broadcastLedOverlayPatch(tid, overlayPatch, { presentationContext: committed.presentation }),
    ),
  );
});

// POST set Player View filter (status/category/team) shown on LED display
router.post("/tournaments/:tournamentId/auction/display-player-filter", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({
    status: z.enum(["all", "sold", "unsold", "available", "retained"]),
    categoryId: z.number().int().nullable().optional(),
    teamId: z.number().int().nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  await getOrCreateSession(tid);
  const filter = {
    status: body.data.status,
    categoryId: body.data.categoryId ?? null,
    teamId: body.data.teamId ?? null,
  };
  await db
    .update(auctionSessionsTable)
    .set({ displayPlayerFilter: JSON.stringify(filter) })
    .where(eq(auctionSessionsTable.tournamentId, tid));
  res.json(await broadcastState(tid));
});

// POST fortune wheel sync (active, items, winner)
// When spinning=true the server picks a random winner from the current pool —
// the operator cannot choose or influence which item wins.
router.post("/tournaments/:tournamentId/auction/fortune-wheel", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({
    active: z.boolean().optional(),
    spinning: z.boolean().optional(),
    items: z.array(z.object({ label: z.string(), color: z.string() })).optional(),
    // winner field is intentionally ignored when spinning=true (server picks)
    winner: z.string().nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  const session = await getOrCreateSession(tid);
  const patch: Record<string, unknown> = {};
  if (body.data.active !== undefined) patch.fortuneWheelActive = body.data.active;
  if (body.data.spinning !== undefined) patch.wheelSpinning = body.data.spinning;
  // Re-broadcasting clears a stale in-progress spin unless this request starts one.
  if (body.data.active === true && body.data.spinning !== true) {
    patch.wheelSpinning = false;
  }
  if (body.data.items !== undefined) patch.wheelItemsJson = JSON.stringify(body.data.items);
  if ("winner" in body.data && body.data.spinning !== true) patch.wheelWinner = body.data.winner ?? null;
  // Server-side random draw: when spinning starts, pick a winner from the pool
  if (body.data.spinning === true) {
    // Use items from request if provided, otherwise fall back to session
    const poolJson = body.data.items !== undefined
      ? JSON.stringify(body.data.items)
      : (session.wheelItemsJson ?? "[]");
    let pool: { label: string; color: string }[] = [];
    try { pool = JSON.parse(poolJson); } catch { pool = []; }
    if (pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      patch.wheelWinner = pool[idx].label;
    } else {
      patch.wheelWinner = null;
    }
  }
  if (body.data.active === false) {
    patch.wheelSpinning = false;
    patch.wheelWinner = null;
    clearWheelSpinStop(tid);
  }
  if (body.data.spinning === false) clearWheelSpinStop(tid);
  if (Object.keys(patch).length > 0) {
    await db
      .update(auctionSessionsTable)
      .set(patch)
      .where(eq(auctionSessionsTable.tournamentId, tid));
  }
  if (body.data.spinning === true) scheduleWheelSpinStop(tid);
  invalidateStateCache(tid);
  const state = await getCachedOrBuildState(tid);
  await emitAuctionStateEvent(tid, state, []);
  // Operator HTTP response may include the picked winner while spin is in progress.
  if (body.data.spinning === true && patch.wheelWinner) {
    res.json({ ...state, wheelWinner: patch.wheelWinner as string });
    return;
  }
  res.json(state);
});

// POST set active category filter
router.post("/tournaments/:tournamentId/auction/category-filter", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({
    categoryIds: z.array(z.number().int()).nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  await getOrCreateSession(tid);
  const ids = body.data.categoryIds;
  const activeCategoryIds = ids && ids.length > 0 ? JSON.stringify(ids) : null;
  await db
    .update(auctionSessionsTable)
    .set({ activeCategoryIds, randomDrawQueue: null })
    .where(eq(auctionSessionsTable.tournamentId, tid));
  res.json(await broadcastState(tid));
});

// POST stop timer — immediately ends the current bid window
// (re-enables conclude actions: SOLD / UNSOLD / DEFER / NEXT PLAYER)
router.post("/tournaments/:tournamentId/auction/stop-timer", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const session = await getOrCreateSession(tid);
  await db
    .update(auctionSessionsTable)
    .set({
      timerEndsAt: null,
      timerType: null,
      pausedTimeRemaining: null,
      revision: sql`COALESCE(revision, 0) + 1`,
    })
    .where(eq(auctionSessionsTable.tournamentId, tid));

  // Log timer stop event (fire-and-forget)
  logTimerEvent({
    tournamentId: tid,
    playerId: session.currentPlayerId,
    action: "stop",
    timerType: session.timerType,
    timerSeconds: 0,
    triggeredBy: "operator",
  });

  res.json(await broadcastState(tid));
});

// POST start timer
router.post("/tournaments/:tournamentId/auction/start-timer", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({ seconds: z.number().int().min(5).max(300) }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  const session = await getOrCreateSession(tid);
  if (rejectIfAuctionPaused(session, res)) return;
  if (session.manualBiddingStage != null) {
    res.status(409).json({
      error: "Manual floor bidding is active. Complete or cancel manual bidding before starting the automatic timer.",
      hint: "manual_bidding_active",
    });
    return;
  }
  const timerType = resolveTimerPhase(session);
  clearRandomPlayerReveal(tid);
  const endsAt = new Date(Date.now() + body.data.seconds * 1000).toISOString();
  await db
    .update(auctionSessionsTable)
    .set({
      timerEndsAt: endsAt,
      timerType,
      revision: sql`COALESCE(revision, 0) + 1`,
    })
    .where(eq(auctionSessionsTable.tournamentId, tid));

  // Log timer start/extend event (fire-and-forget)
  const action = session.timerEndsAt ? "extend" : "start";
  logTimerEvent({
    tournamentId: tid,
    playerId: session.currentPlayerId,
    action,
    timerType,
    timerSeconds: body.data.seconds,
    triggeredBy: "operator",
  });

  res.json(await broadcastState(tid));
});

// POST conclude auction — operator explicitly ends the auction
router.post("/tournaments/:tournamentId/auction/conclude", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({ force: z.boolean().optional().default(false) }).safeParse(req.body ?? {});
  if (!body.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const session = await getOrCreateSession(tid);
  const allPlayers = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tid));
  const soldCount = allPlayers.filter((p) => p.status === "sold").length;
  const unsoldCount = allPlayers.filter((p) => p.status === "unsold").length;

  if (unsoldCount > 0 && !body.data.force) {
    res.status(409).json({
      error: "Unsold players remain",
      requiresConfirmation: true,
      soldPlayersCount: soldCount,
      unsoldPlayersCount: unsoldCount,
    });
    return;
  }

  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    await tx
      .update(auctionSessionsTable)
      .set({
        status: "completed",
        currentPlayerId: null,
        currentPlayerStartedAt: null,
        currentBid: null,
        currentBidTeamId: null,
        timerEndsAt: null,
        timerType: null,
        manualBiddingStage: null,
        manualBidRoundId: null,
        deferredPlayerIds: null,
        randomDrawQueue: null,
        reAuctionStrategyJson: null,
        displayCountdown: null,
        revision: sql`COALESCE(revision, 0) + 1`,
        lastAction:
          unsoldCount > 0
            ? `Auction concluded by operator — ${unsoldCount} unsold player${unsoldCount !== 1 ? "s" : ""} remain`
            : "Auction concluded by operator",
        lastOutcome: null,
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    // Concluding the auction must not prematurely complete a tournament whose sports scoring is active
    const [tRow] = await tx
      .select({
        scoringEnabled: tournamentsTable.scoringEnabled,
        scoringPhase: tournamentsTable.scoringPhase,
      })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tid))
      .for("update");

    const isScoringPending = (tRow?.scoringEnabled ?? false) && tRow?.scoringPhase !== "completed";
    if (!isScoringPending) {
      await tx.update(tournamentsTable).set({ status: "completed" }).where(eq(tournamentsTable.id, tid));
    }
  });

  auditLog(req, {
    category: "auction",
    action: "auction.concluded",
    summary: "Auction concluded by operator",
    tournamentId: tid,
    resource: { type: "auction_session", id: tid },
    metadata: { soldPlayersCount: soldCount, unsoldPlayersCount: unsoldCount, forced: body.data.force },
  });

  // Full Auction → Sports participant handoff (PTA + teams), not identity-only.
  handoffAuctionParticipantsToSportsAsync(tid);

  bumpTournamentInsights(tid);
  res.json(await broadcastState(tid, ["players"]));
});

/**
 * Organiser retry / Sports-triggered handoff.
 * Idempotent Auction → Sports participant availability (no scoring / UI coupling).
 */
router.post("/tournaments/:tournamentId/auction/handoff-to-sports", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  try {
    const result = await handoffAuctionParticipantsToSports(tid);
    auditLog(req, {
      category: "auction",
      action: "auction.handoff_to_sports",
      summary: "Auction participants made available for Sports",
      tournamentId: tid,
      resource: { type: "tournament", id: tid },
      metadata: result,
    });
    res.json({
      teamsReady: result.teamsReady,
      playersReady: result.playersReady,
      readyForMatches: result.readyForMatches,
      message: result.readyForMatches
        ? `${result.playersReady} players ready across ${result.teamsReady} teams.`
        : result.playersReady === 0
          ? "Assign players to at least two franchise teams, then try again."
          : "Need players on at least two franchise teams before matches can start.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Handoff failed";
    res.status(400).json({ error: message, code: "HANDOFF_FAILED" });
  }
});

// POST break-timer (start, extend, or cancel a break countdown on the LED display)
router.post("/tournaments/:tournamentId/auction/break-timer", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const body = z.object({
    action: z.enum(["start", "cancel", "extend", "mute_music", "unmute_music"]),
    durationSeconds: z.number().int().min(10).max(3600).optional(),
    message: z.string().max(60).optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  const session = await getOrCreateSession(tid);

  type StoredCountdown = {
    type: string;
    endsAt: string;
    message: string | null;
    musicMuted?: boolean;
  };

  function parseStoredCountdown(raw: string | null | undefined): StoredCountdown | null {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredCountdown;
    } catch {
      return null;
    }
  }

  const existingCountdown = parseStoredCountdown(session.displayCountdown);

  if (body.data.action === "mute_music" || body.data.action === "unmute_music") {
    if (!existingCountdown || existingCountdown.type !== "break") {
      res.status(400).json({ error: "mute_music is only valid for an active break countdown" });
      return;
    }
    if (new Date(existingCountdown.endsAt).getTime() <= Date.now()) {
      res.status(400).json({ error: "Break countdown has already expired" });
      return;
    }
    const musicMuted = body.data.action === "mute_music";
    await db
      .update(auctionSessionsTable)
      .set({
        displayCountdown: JSON.stringify({ ...existingCountdown, musicMuted }),
      })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    res.json(await broadcastState(tid));
    return;
  }
  // Auto-pause live bidding when a break starts so all displays can show the countdown
  if (body.data.action === "start" && session.status === "active") {
    let pausedTimeRemaining: number | null = null;
    if (session.timerEndsAt) {
      const remaining = Math.ceil((new Date(session.timerEndsAt).getTime() - Date.now()) / 1000);
      pausedTimeRemaining = remaining > 0 ? remaining : null;
    }
    await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
      await tx
        .update(auctionSessionsTable)
        .set({
          status: "paused",
          lastAction: "Auction paused for break",
          timerEndsAt: null,
          pausedTimeRemaining,
          revision: sql`COALESCE(revision, 0) + 1`,
        })
        .where(eq(auctionSessionsTable.tournamentId, tid));
      await tx.update(tournamentsTable).set({ status: "paused" }).where(eq(tournamentsTable.id, tid));
    });
    auditLog(req, {
      category: "auction",
      action: "auction.paused",
      summary: "Auction auto-paused to start break timer",
      tournamentId: tid,
      resource: { type: "auction_session", id: tid },
      metadata: { pausedTimeRemaining, reason: "break_timer" },
    });
  }
  if (body.data.action === "start" && !body.data.durationSeconds) {
    res.status(400).json({ error: "durationSeconds is required when action is start" });
    return;
  }
  let countdown: string | null = null;
  const sessionPatch: Record<string, unknown> = {};

  if (body.data.action === "start" && body.data.durationSeconds) {
    const endsAt = new Date(Date.now() + body.data.durationSeconds * 1000).toISOString();
    countdown = JSON.stringify({
      type: "break",
      endsAt,
      message: body.data.message ?? null,
      musicMuted: false,
    });
    sessionPatch.displayCountdown = countdown;
    sessionPatch.displayOverlay = null;
    sessionPatch.isBreak = true;
    sessionPatch.breakEndsAt = endsAt;
    sessionPatch.teamPurseViewActive = false;
    rememberLedOverlayPatch(tid, { displayOverlay: null, teamPurseViewActive: false });
  } else if (body.data.action === "extend") {
    // extend is only valid for an active break countdown.
    if (!existingCountdown || existingCountdown.type !== "break") {
      res.status(400).json({ error: "extend is only valid for an active break countdown" });
      return;
    }
    const extendSecs = body.data.durationSeconds ?? 300;
    const baseTime = new Date(existingCountdown.endsAt).getTime() > Date.now()
      ? new Date(existingCountdown.endsAt).getTime()
      : Date.now();
    const endsAt = new Date(baseTime + extendSecs * 1000).toISOString();
    countdown = JSON.stringify({
      type: "break",
      endsAt,
      message: existingCountdown.message,
      musicMuted: existingCountdown.musicMuted ?? false,
    });
    sessionPatch.displayCountdown = countdown;
  }

  // cancel: clear countdown, reset break/overlay flags, and auto-resume session back to active
  if (body.data.action === "cancel") {
    sessionPatch.displayCountdown = null;
    sessionPatch.isBreak = false;
    sessionPatch.breakEndsAt = null;
    sessionPatch.displayOverlay = null;
    sessionPatch.teamPurseViewActive = false;
    rememberLedOverlayPatch(tid, { displayOverlay: null, teamPurseViewActive: false });

    if (session.status === "paused") {
      sessionPatch.status = "active";
      sessionPatch.lastAction = "Break cancelled — auction resumed";
      if (session.pausedTimeRemaining && session.pausedTimeRemaining > 0 && session.currentPlayerId) {
        sessionPatch.timerEndsAt = new Date(Date.now() + session.pausedTimeRemaining * 1000).toISOString();
        sessionPatch.pausedTimeRemaining = null;
      }
      await db.update(tournamentsTable).set({ status: "active" }).where(eq(tournamentsTable.id, tid));
      auditLog(req, {
        category: "auction",
        action: "auction.resumed",
        summary: "Auction resumed after break timer cancelled",
        tournamentId: tid,
        resource: { type: "auction_session", id: tid },
        metadata: { reason: "break_timer_cancelled" },
      });
    }
  }

  await db
    .update(auctionSessionsTable)
    .set(sessionPatch)
    .where(eq(auctionSessionsTable.tournamentId, tid));
  res.json(await broadcastState(tid));
});

// GET bid history — live bids from auction_bid_events (not sold-only bids table)
router.get("/tournaments/:tournamentId/auction/bids", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const bids = await db
    .select()
    .from(auctionBidEventsTable)
    .where(eq(auctionBidEventsTable.tournamentId, tid))
    .orderBy(desc(auctionBidEventsTable.timestamp));

  const result = await Promise.all(
    bids.map(async (bid) => {
      const [player] = await db.select().from(playersTable).where(eq(playersTable.id, bid.playerId));
      const [team] = await db.select().from(teamsTable).where(eq(teamsTable.id, bid.teamId));
      return {
        id: bid.id,
        tournamentId: bid.tournamentId,
        playerId: bid.playerId,
        teamId: bid.teamId,
        amount: bid.bidAmount,
        timestamp: bid.timestamp.toISOString(),
        playerName: player?.name ?? null,
        teamName: team?.name ?? null,
        teamColor: team?.color ?? null,
      };
    })
  );

  res.json(result);
});

// ── Cheer messages ────────────────────────────────────────────────────────────

// Per-IP cooldown tracker (cleaned up every minute)
const cheerRateLimiter = new Map<string, number>();
setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [ip, ts] of cheerRateLimiter) {
    if (ts < cutoff) cheerRateLimiter.delete(ip);
  }
}, 60_000);

// Fan battle: per-tournament, per-team cheer counts (in-memory, resets on server restart)
const fanBattleCounters = new Map<number, Map<number, number>>();

// Heat tracker: per-tournament sliding window of recent cheer timestamps
const recentCheerTimestamps = new Map<number, number[]>();

function getHeatLevel(tournamentId: number): string {
  const timestamps = recentCheerTimestamps.get(tournamentId) ?? [];
  const cutoff = Date.now() - 30_000;
  const recent = timestamps.filter((t) => t > cutoff).length;
  if (recent >= 13) return "WAR MODE";
  if (recent >= 7) return "HEATED";
  if (recent >= 3) return "ACTIVE";
  return "CALM";
}

// Cheer is the only auction-adjacent route with a rate limit — 30/min is
// generous for audience interaction but prevents simple spam loops.
router.post("/tournaments/:tournamentId/cheer", cheerLimiter, async (req, res) => {
  const tid = parseInt(String(req.params.tournamentId));
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }

  const bodySchema = z.object({
    teamId: z.number().int().positive(),
    reactionId: z.number().int().min(0).max(9),
  });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }
  const { teamId, reactionId } = parsed.data;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;
  if (!tournament.cheerMessagesEnabled) {
    res.status(403).json({ error: "Cheer messages are disabled for this tournament" });
    return;
  }

  // Per-IP cooldown — uses tournament's configured value (default 2s)
  const cooldownMs = (tournament.cheerCooldownSeconds ?? 2) * 1000;
  const ip = (req.ip ?? req.socket.remoteAddress ?? "unknown").replace("::ffff:", "");
  const now = Date.now();
  const last = cheerRateLimiter.get(ip) ?? 0;
  if (now - last < cooldownMs) {
    res.status(429).json({
      error: "Too many requests",
      cooldownSeconds: tournament.cheerCooldownSeconds ?? 2,
    });
    return;
  }
  cheerRateLimiter.set(ip, now);

  // Validate team belongs to this tournament
  const [team] = await db
    .select()
    .from(teamsTable)
    .where(and(eq(teamsTable.id, teamId), eq(teamsTable.tournamentId, tid)));
  if (!team) {
    res.status(400).json({ error: "Team not found in this tournament" });
    return;
  }

  // Resolve preset message
  let presets: string[] = CHEER_DEFAULT_PRESETS;
  if (tournament.cheerMessagePresets) {
    try {
      const p = JSON.parse(tournament.cheerMessagePresets) as unknown;
      if (Array.isArray(p) && p.length > 0) presets = p as string[];
    } catch {
      // use defaults
    }
  }
  const message = presets[reactionId];
  if (!message) {
    res.status(400).json({ error: "Invalid reaction ID" });
    return;
  }

  // Build supporter label: shortCode + " FANS"
  const supporterLabel = `${(team.shortCode ?? team.name.slice(0, 4)).toUpperCase()} FANS`;

  // Update fan battle counter
  if (!fanBattleCounters.has(tid)) fanBattleCounters.set(tid, new Map());
  const tmap = fanBattleCounters.get(tid)!;
  tmap.set(teamId, (tmap.get(teamId) ?? 0) + 1);
  const fanBattle: Record<string, number> = {};
  for (const [k, v] of tmap) fanBattle[String(k)] = v;

  // Update heat timestamps
  if (!recentCheerTimestamps.has(tid)) recentCheerTimestamps.set(tid, []);
  const tsArr = recentCheerTimestamps.get(tid)!;
  tsArr.push(now);
  // Keep only the last 5 minutes
  recentCheerTimestamps.set(tid, tsArr.filter((t) => t > now - 300_000));
  const heatLevel = getHeatLevel(tid);

  await publishAuctionEvent(tid, {
    type: "cheer_message",
    supporterLabel,
    message,
    teamColor: team.color ?? null,
    teamId,
    timestamp: now,
    heatLevel,
    fanBattle,
  });
  res.json({ ok: true });
});

// POST /tournaments/:id/auction/mirror — receive live auction state from a BidWar Local instance
router.post("/tournaments/:id/auction/mirror", async (req, res) => {
  const tid = parseInt(req.params.id);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  // Timing-safe token validation with clock-drift tolerance (shared helper)
  const tokenCheck = validateExportToken(
    req.headers["x-export-token"],
    tournament.exportToken,
    tournament.exportTokenExpiresAt,
  );
  if (!tokenCheck.valid) {
    req.log.warn({ tournamentId: tid, reason: tokenCheck.reason, ip: req.ip }, "Mirror: export token validation rejected");
    res.status(tokenCheck.status).json({ error: tokenCheck.error }); return;
  }

  const bodySchema = z.object({
    status: z.string(),
    currentPlayerCloudId: z.number().int().nullable().optional(),
    currentBidTeamCloudId: z.number().int().nullable().optional(),
    currentBid: z.number().int().nullable().optional(),
    timerEndsAt: z.string().nullable().optional(),
    lastAction: z.string().nullable().optional(),
    fortuneWheelActive: z.boolean().optional().default(false),
    wheelSpinning: z.boolean().optional().default(false),
    teamPurseViewActive: z.boolean().optional().default(false),
    isBreak: z.boolean().optional().default(false),
    breakEndsAt: z.string().nullable().optional(),
    displayCountdown: z.string().nullable().optional(),
    wheelItemsJson: z.string().nullable().optional(),
    wheelWinner: z.string().nullable().optional(),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid mirror payload" }); return; }
  const d = parsed.data;

  const session = await getOrCreateSession(tid);
  await db.update(auctionSessionsTable).set({
    status: d.status,
    currentPlayerId: d.currentPlayerCloudId ?? null,
    currentBidTeamId: d.currentBidTeamCloudId ?? null,
    currentBid: d.currentBid ?? null,
    timerEndsAt: d.timerEndsAt ?? null,
    lastAction: d.lastAction ?? null,
    fortuneWheelActive: d.fortuneWheelActive ?? false,
    wheelSpinning: d.wheelSpinning ?? false,
    teamPurseViewActive: d.teamPurseViewActive ?? false,
    isBreak: d.isBreak ?? false,
    breakEndsAt: d.breakEndsAt ?? null,
    displayCountdown: d.displayCountdown ?? null,
    wheelItemsJson: d.wheelItemsJson ?? null,
    wheelWinner: d.wheelWinner ?? null,
  }).where(eq(auctionSessionsTable.id, session.id));

  // Track last successful mirror for operational visibility (non-blocking)
  void db.update(tournamentsTable)
    .set({ exportTokenLastMirrorAt: new Date() })
    .where(eq(tournamentsTable.id, tid));

  // Broadcast to cloud display and Broadcast Overlay screens so they update live
  invalidateStateCache(tid);
  const fullState = await getCachedOrBuildState(tid);
  await emitAuctionStateEvent(tid, fullState, []);

  res.json({ ok: true });
});

router.use((err: unknown, _req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  if (err instanceof AuctionStateConsistencyError && !res.headersSent) {
    res.status(503).json({ error: err.message, code: err.code });
    return;
  }
  next(err);
});

export default router;
export { broadcastState, getOrCreateSession, invalidateStateCache, invalidateAuctionBuildCache, resetAuctionStateCacheForTests };
