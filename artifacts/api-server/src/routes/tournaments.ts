import { Router } from "express";
import {
  DEFAULT_NEW_TOURNAMENT_BID_TIERS_JSON,
  DEFAULT_NEW_TOURNAMENT_BID_TIMER_SECONDS,
  DEFAULT_NEW_TOURNAMENT_PLAYER_SELECTION_MODE,
  DEFAULT_NEW_TOURNAMENT_TIMER_SECONDS,
} from "@workspace/api-base/auction-readiness";
import { parseBidValueOptions, serializeBidValueOptions } from "@workspace/api-base/bid-value";
import {
  PLAYER_REGISTRATION_MODES,
  REGISTRATION_CATEGORY_MODES,
  isScoringPlayerRegistration,
  parsePlayerRegistrationMode,
  resolveEffectivePlayerRegistrationMode,
} from "@workspace/api-base/player-registration-mode";
import {
  REGISTRATION_CONFIGURABLE_FIELD_KEYS,
  REGISTRATION_OPTIONAL_FIELD_KEYS,
  serializeRegistrationFieldsConfig,
  parseRegistrationFieldsConfig,
  validateCustomQuestionsDefinition,
  validateRegistrationFieldsUpdate,
} from "@workspace/api-base/registration-fields";
import { randomBytes, randomInt } from "crypto";
import { isAccountOrAdmin, requireTournamentOrganizer, canAccessPrivateTournamentData } from "../middleware/require-organizer";
import { isAuctionModuleAllowed } from "../middleware/require-module";
import { publicTournamentSerializer, privateTournamentSerializer } from "../lib/serializers/tournament";
import { db } from "@workspace/db";
import { tournamentsTable, teamsTable, playersTable, categoriesTable, bidsTable, organizersTable, purseBoostersTable, brandingSettingsTable, auctionSessionsTable, tournamentLicenseRequestsTable, adminNotificationsTable } from "@workspace/db";
import { requireAdmin } from "../middleware/require-admin.js";
import { isKnownActiveSportSlug, resolveSportIdBySlug } from "./sports";
import {
  isScoringSupportedSport,
  TOURNAMENT_LIFECYCLE_STATUSES,
} from "../lib/tournament-lifecycle";
import { isPlaceholderOrganizerMobile } from "@workspace/api-base/mobile";
import { eq, and, sql, inArray, desc } from "drizzle-orm";
import { z } from "zod";
import { exportLimiter } from "../lib/rate-limiters";
import { broadcastToTournament } from "../lib/broadcast";
import { invalidateAuctionBuildCache } from "../lib/auction-state-build-cache";
import { bumpAuctionRevisionInTx, lockAuctionMutation } from "../lib/auction-mutation-lock";
import { invalidateIntelCacheForTournament } from "../lib/intelligence-cache";
import { invalidateTournamentInsightsCache } from "../lib/tournament-insights";
import { validateExportToken } from "../lib/export-token";
import { DISPLAY_COOKIE_NAME, setDisplaySessionCookie, verifyDisplaySessionJwt } from "../lib/jwt";
import { buildPublicUrl, getPublicOrigin } from "../lib/runtime-env";
import { notifyAsync } from "../lib/notifications";
import { notifyAdminTournamentCreated, notifyAdminLicenseRequested } from "../lib/admin-notifications/triggers.js";
import { auditLog } from "../lib/audit-service";
import {
  parseAuditReason,
  tournamentConfigFieldsChanged,
  defaultTournamentPatchReason,
  resolveAuditReasonWithDefault,
} from "../lib/audit-reason";
import { snapshotTournament } from "../lib/audit-snapshots";
import {
  PAYMENT_COLLECTION_MODES,
  PAYMENT_VERIFICATION_METHODS,
} from "@workspace/api-base/registration-payment";
import { validateTournamentPaymentSettings } from "../lib/registration-payment";
import { evaluateVenueAuctionGuard } from "@workspace/api-base/venue-auction-guard";
import { resolveTeamIdsForBasePurseUpdate } from "@workspace/api-base/sync-team-purse";
import { parseValidatedSponsorLogos } from "../lib/sponsor-validation";
import { commitBatchCloudinaryImageWrites, destroyRemovedCloudinaryImages } from "../lib/cloudinary-media-service";
import {
  listRemovedSponsorLogos,
  parseSponsorLogosJson,
} from "../lib/sponsor-logo-cleanup";
import {
  resolveCatalogBindingsForCreate,
  tournamentCatalogBindingSchema,
} from "../lib/tournament-catalog-bindings";
import { CatalogRegistry } from "@workspace/platform-core/catalog";
import { validatePrizePlatePresetsInput } from "@workspace/platform-core";
import {
  queueImageFieldChange,
  type ImageFieldChange,
} from "../lib/cloudinary-image-fields";
import { getPlatformDefaultAudioCached } from "../lib/platform-audio-defaults";
import { brandingService } from "../lib/branding-service.js";
import {
  resolveBroadcastAudioUrl,
  type PlatformAudioDefaults,
} from "@workspace/api-base/platform-audio";

// ─── Auction Code Generation ──────────────────────────────────────────────────
// Format: TT + NN + DDMM
//   TT   = first letter of first two words (or first 2 chars of single word), uppercase
//   NN   = random 2-digit number 10–99
//   DDMM = zero-padded day + month from auctionDate (today if omitted)
function buildAuctionCode(name: string, auctionDate?: string | null): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const tt = words.length >= 2
    ? (words[0][0] + words[1][0]).toUpperCase()
    : (words[0]?.substring(0, 2) ?? "XX").toUpperCase();
  const nn = String(Math.floor(Math.random() * 90) + 10);
  const d = auctionDate ? new Date(auctionDate) : new Date();
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${tt}${nn}${dd}${mm}`;
}

async function generateUniqueAuctionCode(name: string, auctionDate?: string | null): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const code = buildAuctionCode(name, auctionDate);
    const existing = await db
      .select({ id: tournamentsTable.id })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.auctionCode, code))
      .limit(1);
    if (existing.length === 0) return code;
  }
  // Fallback: append random 2-digit suffix to guarantee uniqueness
  return buildAuctionCode(name, auctionDate) + String(Math.floor(Math.random() * 90) + 10);
}

const cloudinaryLogoUrl = z
  .string()
  .optional()
  .refine(
    (v) => !v || v.startsWith("https://res.cloudinary.com/"),
    "Logo URL must be a Cloudinary HTTPS URL (https://res.cloudinary.com/...)",
  );

const router = Router();

const tournamentToJson = privateTournamentSerializer;
const tournamentToPublicJson = publicTournamentSerializer;

router.get("/tournaments", async (req, res) => {
  const tournaments = await db.select().from(tournamentsTable).orderBy(tournamentsTable.createdAt);
  const isPrivate = isAccountOrAdmin(req) || !!req.jwtUser?.isAdmin;
  res.json(tournaments.map((t) => (isPrivate ? tournamentToJson(t) : tournamentToPublicJson(t))));
});

const tournamentInputSchema = z.object({
  name: z.string().min(1),
  season: z.string().trim().nullable().optional(),
  sport: z.string().default("cricket"),
  city: z.string().trim().min(1, "City is required"),
  venue: z.string().optional(),
  auctionVenue: z.string().optional(),
  tournamentVenue: z.string().optional(),
  auctionDate: z.string().optional(),
  auctionTime: z.string().nullable().optional(),
  organizerName: z.string().optional(),
  organizerMobile: z.string().optional(),
  organizerEmail: z.string().optional(),
  logoUrl: cloudinaryLogoUrl,
  logoPublicId: z.string().optional().nullable(),
  sponsorLogos: z.string().optional(),
  basePurse: z.number().int().optional(),
  minBid: z.number().int().optional(),
  bidIncrement: z.number().int().optional(),
  bidTiers: z.string().optional(),
  timerSeconds: z.number().int().optional(),
  bidTimerSeconds: z.number().int().optional(),
  playerSelectionMode: z.enum(["sequential", "random", "manual"]).optional(),
  minimumSquadSize: z.number().int().min(0).optional(),
  maximumSquadSize: z.number().int().min(0).optional(),
  audioEnabled: z.boolean().optional(),
  masterVolume: z.number().int().min(0).max(100).optional(),
  countdownSoundEnabled: z.boolean().optional(),
  countdownSoundUrl: z.string().optional(),
  countdownSoundVolume: z.number().int().min(0).max(100).optional(),
  soldSoundEnabled: z.boolean().optional(),
  soldSoundUrl: z.string().optional(),
  soldSoundVolume: z.number().int().min(0).max(100).optional(),
  breakEndMusicEnabled: z.boolean().optional(),
  breakEndMusicUrl: z.string().optional(),
  breakEndMusicVolume: z.number().int().min(0).max(100).optional(),
  matchDates: z.string().nullable().optional(),
  auctionUnit: z.string().optional(),
  registrationDeadline: z.string().nullable().optional(),
  registrationLimit: z.number().int().min(0).nullable().optional(),
  enableRegistrationPayment: z.boolean().optional(),
  registrationFee: z.number().int().min(0).nullable().optional(),
  auctionEnabled: z.boolean().optional(),
  scoringEnabled: z.boolean().optional(),
  playerRegistrationMode: z.enum(["auction", "scoring"]).optional(),
}).merge(tournamentCatalogBindingSchema);

export const AUCTION_SPECIFIC_UPDATE_FIELDS = [
  "auctionDate",
  "auctionTime",
  "auctionUnit",
  "basePurse",
  "minBid",
  "bidIncrement",
  "bidTier1UpTo",
  "bidTier1Increment",
  "bidTier2UpTo",
  "bidTier2Increment",
  "bidTier3Increment",
  "bidTiers",
  "timerSeconds",
  "bidTimerSeconds",
  "bidExtensionEnabled",
  "bidExtensionThresholdSeconds",
  "bidExtensionSeconds",
  "ownerBiddingEnabled",
  "playerSelectionMode",
  "minimumSquadSize",
  "maximumSquadSize",
  "bidValueMode",
  "bidValueOptions",
  "audioEnabled",
  "masterVolume",
  "countdownSoundEnabled",
  "countdownSoundUrl",
  "countdownSoundVolume",
  "soldSoundEnabled",
  "soldSoundUrl",
  "soldSoundVolume",
  "breakEndMusicEnabled",
  "breakEndMusicUrl",
  "breakEndMusicVolume",
  "mainBannerUrl",
  "mainBannerPublicId",
  "mainBannerEnabled",
  "mainBannerFit",
] as const;

router.post("/tournaments", async (req, res) => {
  if (!isAccountOrAdmin(req)) { res.status(401).json({ error: "Authentication required" }); return; }
  const parsed = tournamentInputSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }
  const d = parsed.data;

  const auctionEnabled = d.auctionEnabled !== undefined ? d.auctionEnabled : true;
  const scoringEnabled = d.scoringEnabled !== undefined ? d.scoringEnabled : false;

  if (!auctionEnabled && !scoringEnabled) {
    res.status(400).json({ error: "A tournament must have at least one enabled product module (auction or scoring)." });
    return;
  }

  if (!await isKnownActiveSportSlug(d.sport)) {
    res.status(400).json({ error: "Unknown or inactive sport" });
    return;
  }

  if (scoringEnabled && !isScoringSupportedSport(d.sport)) {
    res.status(400).json({ error: "Match scoring is only supported for cricket and badminton." });
    return;
  }

  const catalogBindings = resolveCatalogBindingsForCreate(d.sport, d);
  if (!catalogBindings.ok) {
    res.status(400).json({ error: catalogBindings.error });
    return;
  }

  if (
    auctionEnabled &&
    catalogBindings.columns.competitionTypeId &&
    CatalogRegistry.requiresAuctionEconomics(catalogBindings.columns.competitionTypeId)
  ) {
    if (d.basePurse != null && d.basePurse < 1) {
      res.status(400).json({ error: "basePurse is required for auction/hybrid competitions" });
      return;
    }
  }

  let validatedSponsorLogos: string | null | undefined;
  if (d.sponsorLogos !== undefined) {
    const sponsorCheck = parseValidatedSponsorLogos(d.sponsorLogos);
    if (!sponsorCheck.ok) {
      res.status(400).json({ error: sponsorCheck.error });
      return;
    }
    validatedSponsorLogos = sponsorCheck.value ?? null;
  }

  const auctionCode = await generateUniqueAuctionCode(d.name, d.auctionDate);

  let organizerId: number | null = null;
  let organizerName = d.organizerName ?? null;
  let organizerMobile = d.organizerMobile ?? null;
  let organizerEmail = d.organizerEmail ?? null;

  // Auto-fill organiser contact from logged-in account (form has no email field)
  if (req.jwtUser?.organizerAccountId) {
    const [account] = await db
      .select()
      .from(organizersTable)
      .where(eq(organizersTable.id, req.jwtUser.organizerAccountId))
      .limit(1);
    if (account) {
      organizerId = account.id;
      organizerName = organizerName || account.name;
      organizerEmail = organizerEmail || account.email;
      if (!organizerMobile && !isPlaceholderOrganizerMobile(account.mobile)) {
        organizerMobile = account.mobile;
      }
    }
  }

  const [tournament] = await db
    .insert(tournamentsTable)
    .values({
      name: d.name,
      sport: d.sport,
      sportId: await resolveSportIdBySlug(d.sport),
      auctionCode,
      season: d.season ? d.season.trim() : null,
      city: d.city,
      venue: (d.tournamentVenue ?? d.venue ?? d.auctionVenue ?? null)?.trim() || null,
      tournamentVenue: (d.tournamentVenue ?? d.venue ?? null)?.trim() || null,
      auctionVenue: (d.auctionVenue ?? (auctionEnabled && !scoringEnabled ? (d.venue ?? null) : null))?.trim() || null,
      auctionDate: d.auctionDate ?? null,
      auctionTime: d.auctionTime ?? null,
      organizerId,
      organizerName,
      organizerMobile,
      organizerEmail,
      logoUrl: d.logoUrl ?? null,
      logoPublicId: d.logoPublicId ?? null,
      sponsorLogos: validatedSponsorLogos ?? null,
      auctionUnit: d.auctionUnit ?? "points",
      basePurse: d.basePurse ?? 10000000,
      minBid: d.minBid ?? 100000,
      bidIncrement: d.bidIncrement ?? 100000,
      bidTiers: d.bidTiers ?? DEFAULT_NEW_TOURNAMENT_BID_TIERS_JSON,
      timerSeconds: d.timerSeconds ?? DEFAULT_NEW_TOURNAMENT_TIMER_SECONDS,
      bidTimerSeconds: d.bidTimerSeconds ?? DEFAULT_NEW_TOURNAMENT_BID_TIMER_SECONDS,
      playerSelectionMode: d.playerSelectionMode ?? DEFAULT_NEW_TOURNAMENT_PLAYER_SELECTION_MODE,
      minimumSquadSize: d.minimumSquadSize ?? 0,
      maximumSquadSize: d.maximumSquadSize ?? 0,
      matchDates: d.matchDates ?? null,
      registrationDeadline: d.registrationDeadline ?? null,
      registrationLimit: d.registrationLimit ?? null,
      enableRegistrationPayment: d.enableRegistrationPayment ?? false,
      registrationFee: d.registrationFee ?? null,
      auctionEnabled,
      scoringEnabled,
      scoringPhase: scoringEnabled ? "active" : "disabled",
      playerRegistrationMode: d.playerRegistrationMode ?? (scoringEnabled && !auctionEnabled ? "scoring" : "auction"),
      status: "setup",
      variantId: catalogBindings.columns.variantId,
      competitionTypeId: catalogBindings.columns.competitionTypeId,
      ruleProfileId: catalogBindings.columns.ruleProfileId,
      ruleProfileVersion: catalogBindings.columns.ruleProfileVersion,
      presentationProfileId: catalogBindings.columns.presentationProfileId,
      presentationProfileVersion: catalogBindings.columns.presentationProfileVersion,
      registrationModeId: catalogBindings.columns.registrationModeId,
      teamFormationStrategyId: catalogBindings.columns.teamFormationStrategyId,
      squadRulesJson: catalogBindings.columns.squadRulesJson,
      businessStageId: "registration_planning",
    })
    .returning();

  notifyAsync("TOURNAMENT_CREATED", {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    sport: tournament.sport,
    auctionCode: tournament.auctionCode,
    auctionDate: tournament.auctionDate,
    auctionTime: tournament.auctionTime,
    city: tournament.city,
    venue: tournament.venue,
    auctionVenue: tournament.auctionVenue,
    tournamentVenue: tournament.tournamentVenue,
    organizerName: tournament.organizerName,
    organizerEmail: tournament.organizerEmail,
    organizerMobile: tournament.organizerMobile,
    organizerId: tournament.organizerId,
  });
  notifyAdminTournamentCreated(tournament);

  res.status(201).json(tournamentToJson(tournament));
});

router.get("/tournaments/:tournamentId", async (req, res) => {
  const id = parseInt(req.params.tournamentId);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!tournament) { res.status(404).json({ error: "Not found" }); return; }
  const platformDefaults = await getPlatformDefaultAudioCached();
  const isOrganizer = await canAccessPrivateTournamentData(req, id);
  const serializer = isOrganizer ? tournamentToJson : tournamentToPublicJson;
  res.json(serializer(tournament, {
    includeScoringPin: isOrganizer,
    platformDefaults,
  }));
});

router.post("/tournaments/:tournamentId/display-session", async (req, res) => {
  const id = parseInt(req.params.tournamentId);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const schema = z.object({
    code: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid payload" });
    return;
  }

  const [tournament] = await db
    .select({
      id: tournamentsTable.id,
      auctionCode: tournamentsTable.auctionCode,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, id));
  if (!tournament) { res.status(404).json({ error: "Not found" }); return; }

  const expectedCode = tournament.auctionCode?.trim().toUpperCase() ?? "";
  if (expectedCode) {
    const submittedCode = (parsed.data.code ?? "").trim().toUpperCase();
    if (!submittedCode || submittedCode !== expectedCode) {
      res.status(403).json({
        error: "Invalid tournament code",
        code: "INVALID_TOURNAMENT_CODE",
      });
      return;
    }
  }

  const existingToken = req.cookies?.[DISPLAY_COOKIE_NAME];
  const existingClaims =
    typeof existingToken === "string" && existingToken.length > 0
      ? verifyDisplaySessionJwt(existingToken)
      : null;

  setDisplaySessionCookie(res, {
    tournaments: {
      ...(existingClaims?.tournaments ?? {}),
      [String(id)]: true,
    },
  });

  res.json({ ok: true, tournamentId: id });
});

router.patch("/tournaments/:tournamentId", async (req, res) => {
  const id = parseInt(req.params.tournamentId);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, id))) return;
  const schema = z.object({
    name: z.string().optional(),
    season: z.string().trim().nullable().optional(),
    sport: z.string().optional(),
    city: z.string().trim().min(1).optional(),
    venue: z.string().optional(),
    auctionVenue: z.string().optional(),
    tournamentVenue: z.string().optional(),
    auctionDate: z.string().optional(),
    auctionTime: z.string().nullable().optional(),
    organizerName: z.string().optional(),
    organizerMobile: z.string().optional(),
    organizerEmail: z.string().optional(),
    logoUrl: cloudinaryLogoUrl,
    logoPublicId: z.string().optional().nullable(),
    sponsorLogos: z.string().optional(),
    auctionUnit: z.enum(["rupee", "points"]).optional(),
    basePurse: z.number().int().optional(),
    minBid: z.number().int().optional(),
    bidIncrement: z.number().int().optional(),
    bidTier1UpTo: z.number().int().optional(),
    bidTier1Increment: z.number().int().optional(),
    bidTier2UpTo: z.number().int().optional(),
    bidTier2Increment: z.number().int().optional(),
    bidTier3Increment: z.number().int().optional(),
    bidTiers: z.string().optional(),
    timerSeconds: z.number().int().optional(),
    bidTimerSeconds: z.number().int().optional(),
    bidExtensionEnabled: z.boolean().optional(),
    bidExtensionThresholdSeconds: z.number().int().min(1).max(60).optional(),
    bidExtensionSeconds: z.number().int().min(1).max(120).optional(),
    ownerBiddingEnabled: z.boolean().optional(),
    playerSelectionMode: z.enum(["sequential", "random", "manual"]).optional(),
    status: z.enum(TOURNAMENT_LIFECYCLE_STATUSES).optional(),
    registrationDeadline: z.string().nullable().optional(),
    registrationLimit: z.number().int().nullable().optional(),
    autoApproveWithdrawnReRegistration: z.boolean().optional(),
    enableRegistrationPayment: z.boolean().optional(),
    registrationFee: z.number().int().min(1).nullable().optional(),
    upiId: z.string().nullable().optional(),
    paymentVerificationMethod: z.enum(PAYMENT_VERIFICATION_METHODS).nullable().optional(),
    paymentCollectionMode: z.enum(PAYMENT_COLLECTION_MODES).optional(),
    enableRegistrationDeclaration: z.boolean().optional(),
    registrationDeclarationText: z.string().nullable().optional(),
    bidValueMode: z.enum(["system", "player"]).optional(),
    bidValueOptions: z.array(z.number().int().positive()).optional(),
    playerRegistrationMode: z.enum(PLAYER_REGISTRATION_MODES).optional(),
    registrationCategoryMode: z.enum(REGISTRATION_CATEGORY_MODES).optional(),
    registrationFields: z
      .object({
        hidden: z.array(z.string()).optional(),
        required: z.array(z.string()).optional(),
        customQuestions: z.array(z.any()).optional(),
      })
      .optional(),
    minimumSquadSize: z.number().int().min(0).nullable().optional(),
    maximumSquadSize: z.number().int().min(0).nullable().optional(),
    audioEnabled: z.boolean().optional(),
    masterVolume: z.number().int().min(0).max(100).optional(),
    countdownSoundEnabled: z.boolean().optional(),
    countdownSoundUrl: z.string().nullable().optional(),
    countdownSoundVolume: z.number().int().min(0).max(100).optional(),
    soldSoundEnabled: z.boolean().optional(),
    soldSoundUrl: z.string().nullable().optional(),
    soldSoundVolume: z.number().int().min(0).max(100).optional(),
    breakEndMusicEnabled: z.boolean().optional(),
    breakEndMusicUrl: z.string().nullable().optional(),
    breakEndMusicVolume: z.number().int().min(0).max(100).optional(),
    mainBannerUrl: z.string().nullable().optional(),
    mainBannerPublicId: z.string().optional().nullable(),
    mainBannerEnabled: z.boolean().optional(),
    mainBannerFit: z.enum(["cover", "contain"]).optional(),
    matchDates: z.string().nullable().optional(),
    prizePlates: z.unknown().optional(),
    features: z.object({
        ownerApp: z.boolean().optional(),
        scoring: z.boolean().optional(),
        sponsorshipHub: z.boolean().optional(),
        analytics: z.boolean().optional(),
        whatsappNotifications: z.boolean().optional(),
        weddingBroadcast: z.boolean().optional(),
        liveAuctionHistory: z.boolean().optional(),
        ownerAppHistory: z.boolean().optional(),
        obsHistory: z.boolean().optional(),
        ledHistory: z.boolean().optional(),
        allowOwnerSelfBidding: z.boolean().optional(),
        strictConflictPolicy: z.boolean().optional(),
        featuredEnabled: z.boolean().optional(),
        featuredStartDate: z.string().nullable().optional(),
        featuredEndDate: z.string().nullable().optional(),
        featuredPriority: z.number().optional(),
        liveStreamEnabled: z.boolean().optional(),
        liveStreamUrl: z
          .string()
          .trim()
          .refine(
            (val) => !val || /^https?:\/\/.+/i.test(val),
            { message: "Live stream URL must be a valid HTTP or HTTPS link" }
          )
          .nullable()
          .optional(),
        ledDesignSystem: z
          .enum(["standard", "ipl-style"])
          .nullable()
          .optional(),
        ledTheme: z
          .enum(["stadium-gold", "royal-sapphire", "emerald-cup", "crimson-final", "custom"])
          .nullable()
          .optional(),
        ledCustomAccent: z
          .string()
          .trim()
          .regex(/^#[0-9a-fA-F]{6}$/, "Custom LED accent must be a 6-digit hex color")
          .nullable()
          .optional(),
        obsTheme: z
          .enum(["premium-dark", "gold", "crimson", "ipl-style"])
          .nullable()
          .optional(),
    }).optional(),
    auctionEnabled: z.boolean().optional(),
    scoringEnabled: z.boolean().optional(),
    scoringPhase: z.enum(["disabled", "setup", "active", "completed"]).optional(),
    scoringPin: z.string().min(4).max(12).nullable().optional(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }
  const d = parsed.data;
  const configFields = tournamentConfigFieldsChanged(d as Record<string, unknown>);
  const defaultReason = defaultTournamentPatchReason(configFields);
  const reasonResult = resolveAuditReasonWithDefault(req.body, defaultReason);
  if (!reasonResult.ok) { res.status(400).json({ error: reasonResult.error }); return; }
  const [beforeTournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!beforeTournament) { res.status(404).json({ error: "Tournament not found" }); return; }
  const isAdminCaller = req.jwtUser?.isAdmin === true;

  const nextSport = d.sport ?? beforeTournament.sport;
  const nextAuctionEnabled =
    isAdminCaller && d.auctionEnabled !== undefined
      ? d.auctionEnabled
      : beforeTournament.auctionEnabled;
  const nextScoringEnabled =
    isAdminCaller && d.scoringEnabled !== undefined
      ? d.scoringEnabled
      : beforeTournament.scoringEnabled;

  if (!nextAuctionEnabled && !nextScoringEnabled) {
    res.status(400).json({
      error: "A tournament must have at least one enabled product module (auction or scoring).",
      code: "INVALID_MODULE_STATE",
    });
    return;
  }

  if (nextScoringEnabled && !isScoringSupportedSport(nextSport)) {
    res.status(400).json({
      error: "Match scoring can only be enabled for cricket or badminton tournaments.",
      code: "UNSUPPORTED_SPORT",
    });
    return;
  }

  const hasAuctionMutations = AUCTION_SPECIFIC_UPDATE_FIELDS.some(
    (field) => (d as Record<string, unknown>)[field] !== undefined,
  );
  if (hasAuctionMutations && !nextAuctionEnabled) {
    res.status(403).json({
      error: "Auction module is not enabled for this tournament",
      code: "AUCTION_DISABLED",
    });
    return;
  }

  const nextMinimumSquadSize = d.minimumSquadSize !== undefined ? (d.minimumSquadSize ?? 0) : beforeTournament.minimumSquadSize;
  const nextMaximumSquadSize = d.maximumSquadSize !== undefined ? (d.maximumSquadSize ?? 0) : beforeTournament.maximumSquadSize;
  if (nextMinimumSquadSize > 0 && nextMaximumSquadSize > 0 && nextMaximumSquadSize < nextMinimumSquadSize) {
    res.status(400).json({ error: "Maximum players cannot be less than minimum players." });
    return;
  }

  const nextBidValueMode = d.bidValueMode ?? beforeTournament.bidValueMode ?? "system";
  const nextBidValueOptionsRaw = d.bidValueOptions !== undefined
    ? serializeBidValueOptions(d.bidValueOptions)
    : beforeTournament.bidValueOptions;
  const nextPlayerRegistrationMode = resolveEffectivePlayerRegistrationMode(
    d.playerRegistrationMode ?? beforeTournament.playerRegistrationMode,
    beforeTournament.auctionEnabled,
  );
  if (
    !isScoringPlayerRegistration(nextPlayerRegistrationMode)
    && nextBidValueMode === "player"
    && parseBidValueOptions(nextBidValueOptionsRaw).length === 0
  ) {
    res.status(400).json({ error: "Add at least one allowed bid value when using Player Selected mode." });
    return;
  }

  if (d.sport !== undefined) {
    if (!await isKnownActiveSportSlug(d.sport)) {
      res.status(400).json({ error: "Unknown or inactive sport" });
      return;
    }
    if (d.sport !== beforeTournament.sport) {
      const [playerCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(playersTable)
        .where(eq(playersTable.tournamentId, id));
      if ((playerCountRow?.count ?? 0) > 0) {
        res.status(400).json({ error: "Sport cannot be changed while players exist in the pool." });
        return;
      }
    }
  }

  const updates: Record<string, unknown> = {};
  const imageChanges: ImageFieldChange[] = [];
  let removedSponsorLogos: ReturnType<typeof listRemovedSponsorLogos> = [];
  if (d.name !== undefined) updates.name = d.name;
  if (d.season !== undefined) {
    updates.season = d.season === "" || d.season === null ? null : d.season;
  }
  if (d.sport !== undefined) {
    updates.sport = d.sport;
    updates.sportId = await resolveSportIdBySlug(d.sport);
  }
  if (d.tournamentVenue !== undefined) {
    const val = d.tournamentVenue ? d.tournamentVenue.trim() : null;
    updates.tournamentVenue = val;
    updates.venue = val;
  }
  if (d.auctionVenue !== undefined) {
    updates.auctionVenue = d.auctionVenue ? d.auctionVenue.trim() : null;
  }
  if (d.venue !== undefined) {
    const val = d.venue ? d.venue.trim() : null;
    updates.venue = val;
    if (d.tournamentVenue === undefined) {
      updates.tournamentVenue = val;
    }
  }
  if (d.city !== undefined) updates.city = d.city;
  if (d.auctionDate !== undefined) updates.auctionDate = d.auctionDate;
  if (d.auctionTime !== undefined) updates.auctionTime = d.auctionTime;
  if (d.organizerName !== undefined) updates.organizerName = d.organizerName;
  if (d.organizerMobile !== undefined) updates.organizerMobile = d.organizerMobile;
  if (d.organizerEmail !== undefined) updates.organizerEmail = d.organizerEmail;
  queueImageFieldChange(imageChanges, updates, {
    label: "logoUrl",
    urlKey: "logoUrl",
    publicIdKey: "logoPublicId",
    existing: { url: beforeTournament.logoUrl, publicId: beforeTournament.logoPublicId },
    nextUrl: d.logoUrl,
    nextPublicId: d.logoPublicId,
  });
  if (d.sponsorLogos !== undefined) {
    const sponsorCheck = parseValidatedSponsorLogos(d.sponsorLogos);
    if (!sponsorCheck.ok) {
      res.status(400).json({ error: sponsorCheck.error });
      return;
    }
    removedSponsorLogos = listRemovedSponsorLogos(
      parseSponsorLogosJson(beforeTournament.sponsorLogos),
      parseSponsorLogosJson(sponsorCheck.value ?? null),
    );
    updates.sponsorLogos = sponsorCheck.value ?? null;
  }
  if (d.auctionUnit !== undefined) updates.auctionUnit = d.auctionUnit;
  if (d.basePurse !== undefined) updates.basePurse = d.basePurse;
  if (d.minBid !== undefined) updates.minBid = d.minBid;
  if (d.bidIncrement !== undefined) updates.bidIncrement = d.bidIncrement;
  if (d.bidTier1UpTo !== undefined) updates.bidTier1UpTo = d.bidTier1UpTo;
  if (d.bidTier1Increment !== undefined) updates.bidTier1Increment = d.bidTier1Increment;
  if (d.bidTier2UpTo !== undefined) updates.bidTier2UpTo = d.bidTier2UpTo;
  if (d.bidTier2Increment !== undefined) updates.bidTier2Increment = d.bidTier2Increment;
  if (d.bidTier3Increment !== undefined) updates.bidTier3Increment = d.bidTier3Increment;
  if (d.bidTiers !== undefined) updates.bidTiers = d.bidTiers;
  if (d.timerSeconds !== undefined) updates.timerSeconds = d.timerSeconds;
  if (d.bidTimerSeconds !== undefined) updates.bidTimerSeconds = d.bidTimerSeconds;
  if (d.bidExtensionEnabled !== undefined) updates.bidExtensionEnabled = d.bidExtensionEnabled;
  if (d.bidExtensionThresholdSeconds !== undefined) updates.bidExtensionThresholdSeconds = d.bidExtensionThresholdSeconds;
  if (d.bidExtensionSeconds !== undefined) updates.bidExtensionSeconds = d.bidExtensionSeconds;
  if (d.ownerBiddingEnabled !== undefined) updates.ownerBiddingEnabled = d.ownerBiddingEnabled;
  if (d.playerSelectionMode !== undefined) updates.playerSelectionMode = d.playerSelectionMode;
  if (d.status !== undefined) updates.status = d.status;
  if (d.registrationDeadline !== undefined)
    updates.registrationDeadline = d.registrationDeadline === "" ? null : d.registrationDeadline;
  if (d.registrationLimit !== undefined) updates.registrationLimit = d.registrationLimit;
  if (d.autoApproveWithdrawnReRegistration !== undefined) {
    updates.autoApproveWithdrawnReRegistration = d.autoApproveWithdrawnReRegistration;
  }
  if (d.enableRegistrationPayment !== undefined) updates.enableRegistrationPayment = d.enableRegistrationPayment;
  if (d.registrationFee !== undefined) updates.registrationFee = d.registrationFee;
  if (d.upiId !== undefined) updates.upiId = d.upiId === "" ? null : d.upiId;
  if (d.paymentVerificationMethod !== undefined) updates.paymentVerificationMethod = d.paymentVerificationMethod;
  if (d.paymentCollectionMode !== undefined) updates.paymentCollectionMode = d.paymentCollectionMode;
  if (d.enableRegistrationDeclaration !== undefined) updates.enableRegistrationDeclaration = d.enableRegistrationDeclaration;
  if (d.registrationDeclarationText !== undefined) {
    updates.registrationDeclarationText = d.registrationDeclarationText === "" ? null : d.registrationDeclarationText;
  }
  if (d.bidValueMode !== undefined) updates.bidValueMode = d.bidValueMode;
  if (d.bidValueOptions !== undefined) {
    updates.bidValueOptions = serializeBidValueOptions(d.bidValueOptions);
  }
  if (d.playerRegistrationMode !== undefined) {
    updates.playerRegistrationMode = resolveEffectivePlayerRegistrationMode(
      d.playerRegistrationMode,
      beforeTournament.auctionEnabled,
    );
  }
  if (d.registrationCategoryMode !== undefined) updates.registrationCategoryMode = d.registrationCategoryMode;
  if (d.registrationFields !== undefined) {
    const existingConfig = parseRegistrationFieldsConfig(beforeTournament.registrationFieldsJson);
    let customQuestions = existingConfig.customQuestions;
    if (d.registrationFields.customQuestions !== undefined) {
      const qVal = validateCustomQuestionsDefinition(d.registrationFields.customQuestions);
      if (!qVal.ok) {
        res.status(400).json({ error: qVal.error });
        return;
      }
      customQuestions = qVal.questions;
    }
    const hidden = d.registrationFields.hidden !== undefined
      ? d.registrationFields.hidden
      : (existingConfig.hidden ?? []);
    const required = d.registrationFields.required !== undefined
      ? d.registrationFields.required
      : existingConfig.required;

    const validatedConfig = validateRegistrationFieldsUpdate({
      hidden,
      required,
      customQuestions,
    });
    if (!validatedConfig.ok) {
      res.status(400).json({ error: validatedConfig.error });
      return;
    }

    updates.registrationFieldsJson = serializeRegistrationFieldsConfig(
      validatedConfig.config.hidden ?? [],
      validatedConfig.config.required,
      validatedConfig.config.customQuestions,
    );
  }
  if (d.minimumSquadSize !== undefined) updates.minimumSquadSize = d.minimumSquadSize ?? 0;
  if (d.maximumSquadSize !== undefined) updates.maximumSquadSize = d.maximumSquadSize ?? 0;
  if (d.audioEnabled !== undefined) updates.audioEnabled = d.audioEnabled;
  if (d.masterVolume !== undefined) updates.masterVolume = d.masterVolume;
  if (d.countdownSoundEnabled !== undefined) updates.countdownSoundEnabled = d.countdownSoundEnabled;
  if (d.countdownSoundUrl !== undefined) updates.countdownSoundUrl = d.countdownSoundUrl === "" ? null : d.countdownSoundUrl;
  if (d.countdownSoundVolume !== undefined) updates.countdownSoundVolume = d.countdownSoundVolume;
  if (d.soldSoundEnabled !== undefined) updates.soldSoundEnabled = d.soldSoundEnabled;
  if (d.soldSoundUrl !== undefined) updates.soldSoundUrl = d.soldSoundUrl === "" ? null : d.soldSoundUrl;
  if (d.soldSoundVolume !== undefined) updates.soldSoundVolume = d.soldSoundVolume;
  if (d.breakEndMusicEnabled !== undefined) updates.breakEndMusicEnabled = d.breakEndMusicEnabled;
  if (d.breakEndMusicUrl !== undefined) updates.breakEndMusicUrl = d.breakEndMusicUrl === "" ? null : d.breakEndMusicUrl;
  if (d.breakEndMusicVolume !== undefined) updates.breakEndMusicVolume = d.breakEndMusicVolume;
  queueImageFieldChange(imageChanges, updates, {
    label: "mainBannerUrl",
    urlKey: "mainBannerUrl",
    publicIdKey: "mainBannerPublicId",
    existing: { url: beforeTournament.mainBannerUrl, publicId: beforeTournament.mainBannerPublicId },
    nextUrl: d.mainBannerUrl,
    nextPublicId: d.mainBannerPublicId,
  });
  if (d.mainBannerEnabled !== undefined) updates.mainBannerEnabled = d.mainBannerEnabled;
  if (d.mainBannerFit !== undefined) updates.mainBannerFit = d.mainBannerFit;
  if (d.prizePlates !== undefined) {
    const prizePlatesCheck = validatePrizePlatePresetsInput(d.prizePlates);
    if (!prizePlatesCheck.ok) {
      res.status(400).json({ error: prizePlatesCheck.error });
      return;
    }
    updates.prizePlatesJson = prizePlatesCheck.value;
  }
  if (d.features !== undefined) {
    updates.featuresJson = {
      ...(beforeTournament.featuresJson as Record<string, unknown> ?? {}),
      ...d.features
    };
  }
  if (d.matchDates !== undefined) updates.matchDates = d.matchDates;
  if (isAdminCaller) {
    if (d.auctionEnabled !== undefined) {
      updates.auctionEnabled = d.auctionEnabled;
    }
    if (d.scoringEnabled !== undefined) {
      updates.scoringEnabled = d.scoringEnabled;
    }
    if (d.scoringPhase !== undefined) {
      updates.scoringPhase = d.scoringPhase;
    } else if (d.scoringEnabled !== undefined) {
      if (!d.scoringEnabled) {
        updates.scoringPhase = "disabled";
      } else if (beforeTournament?.scoringPhase === "disabled" || !beforeTournament?.scoringPhase) {
        updates.scoringPhase = "active";
      }
    }
    if (d.scoringPin !== undefined) updates.scoringPin = d.scoringPin === "" ? null : d.scoringPin;
  }
  const mergedPaymentSettings = {
    enableRegistrationPayment:
      d.enableRegistrationPayment ?? beforeTournament?.enableRegistrationPayment ?? false,
    registrationFee:
      d.registrationFee !== undefined ? d.registrationFee : (beforeTournament?.registrationFee ?? null),
    upiId: d.upiId !== undefined ? d.upiId : (beforeTournament?.upiId ?? null),
    paymentVerificationMethod:
      d.paymentVerificationMethod !== undefined
        ? d.paymentVerificationMethod
        : (beforeTournament?.paymentVerificationMethod ?? null),
  };
  const paymentSettingsValidation = isScoringPlayerRegistration(nextPlayerRegistrationMode)
    ? { ok: true as const }
    : validateTournamentPaymentSettings(mergedPaymentSettings);
  if (!paymentSettingsValidation.ok) {
    res.status(400).json({ error: paymentSettingsValidation.error, field: paymentSettingsValidation.field });
    return;
  }
  let tournament!: typeof tournamentsTable.$inferSelect;
  const persistTournamentUpdate = async () => {
    const [updated] = await db
      .update(tournamentsTable)
      .set(updates)
      .where(eq(tournamentsTable.id, id))
      .returning();
    if (!updated) throw new Error("TOURNAMENT_NOT_FOUND");
    tournament = updated;
  };

  try {
    if (imageChanges.length > 0) {
      await commitBatchCloudinaryImageWrites({
        changes: imageChanges,
        persist: persistTournamentUpdate,
        logger: req.log,
        context: { route: "tournaments.patch", tournamentId: id },
      });
    } else {
      await persistTournamentUpdate();
    }
  } catch (err) {
    if ((err as Error).message === "TOURNAMENT_NOT_FOUND") {
      res.status(404).json({ error: "Not found" });
      return;
    }
    throw err;
  }

  if (d.basePurse !== undefined && beforeTournament) {
    const tournamentTeams = await db
      .select({ id: teamsTable.id, purse: teamsTable.purse, purseUsed: teamsTable.purseUsed })
      .from(teamsTable)
      .where(eq(teamsTable.tournamentId, id));
    const teamIdsToSync = resolveTeamIdsForBasePurseUpdate(
      tournamentTeams,
      d.basePurse,
      d.basePurse !== beforeTournament.basePurse ? beforeTournament.basePurse : null,
    );
    if (teamIdsToSync.length > 0) {
      await db
        .update(teamsTable)
        .set({ purse: d.basePurse })
        .where(and(eq(teamsTable.tournamentId, id), inArray(teamsTable.id, teamIdsToSync)));
    }
  }

  if (removedSponsorLogos.length > 0) {
    await destroyRemovedCloudinaryImages(removedSponsorLogos, req.log, {
      route: "tournaments.patch.sponsorLogos",
      tournamentId: id,
    });
  }
  auditLog(req, {
    category: "tournament",
    action: configFields.length > 0 ? "tournament.config_updated" : "tournament.updated",
    summary: `Tournament "${tournament.name}" settings updated`,
    severity: configFields.length > 0 ? "critical" : "info",
    reason: reasonResult.reason,
    tournamentId: id,
    resource: { type: "tournament", id: id },
    before: beforeTournament ? snapshotTournament(beforeTournament) : null,
    after: snapshotTournament(tournament),
    metadata: { configFields },
    alertKey: configFields.length > 0 ? "tournament_config_changed" : null,
  });
  if (
    d.minBid !== undefined ||
    d.minimumSquadSize !== undefined ||
    d.maximumSquadSize !== undefined ||
    d.basePurse !== undefined ||
    d.ownerBiddingEnabled !== undefined ||
    d.playerSelectionMode !== undefined ||
    d.timerSeconds !== undefined ||
    d.bidTimerSeconds !== undefined ||
    d.bidExtensionEnabled !== undefined ||
    d.bidExtensionThresholdSeconds !== undefined ||
    d.bidExtensionSeconds !== undefined ||
    d.bidTiers !== undefined ||
    d.bidTier1UpTo !== undefined ||
    d.bidTier1Increment !== undefined ||
    d.bidTier2UpTo !== undefined ||
    d.bidTier2Increment !== undefined ||
    d.bidTier3Increment !== undefined
  ) {
    await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, id);
      await bumpAuctionRevisionInTx(tx, id);
    });
    invalidateAuctionBuildCache(id, "all");
  }
  // Broadcast settings change after invalidating caches so immediate refetches see fresh state
  broadcastToTournament(id, { type: "settings_changed" });
  const platformDefaults = await getPlatformDefaultAudioCached();
  res.json(tournamentToJson(tournament, { includeScoringPin: true, platformDefaults }));
});

router.delete("/tournaments/:tournamentId", async (req, res) => {
  const id = parseInt(req.params.tournamentId);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, id))) return;
  const [before] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!before) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const { adminDeleteTournamentCascade } = await import("../lib/admin-delete-tournament");
  const deleted = await adminDeleteTournamentCascade(id);
  if (!deleted) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  auditLog(req, {
    category: "tournament",
    action: "tournament.deleted",
    summary: `Tournament "${before.name}" deleted`,
    severity: "critical",
    tournamentId: id,
    resource: { type: "tournament", id: id },
    before: snapshotTournament(before),
    alertKey: "tournament_deleted",
  });
  res.status(204).send();
});

// Venue auction guard — used by BidWar Local before starting a LAN auction.
router.get("/tournaments/:tournamentId/venue-auction-guard", async (req, res) => {
  const id = parseInt(String(req.params.tournamentId));
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!tournament) { res.status(404).json({ error: "Not found" }); return; }

  const tokenCheck = validateExportToken(
    req.headers["x-export-token"],
    tournament.exportToken,
    tournament.exportTokenExpiresAt,
  );
  if (!tokenCheck.valid) {
    res.status(tokenCheck.status).json({ error: tokenCheck.error });
    return;
  }

  const [session] = await db
    .select({ status: auctionSessionsTable.status })
    .from(auctionSessionsTable)
    .where(eq(auctionSessionsTable.tournamentId, id));

  const guard = evaluateVenueAuctionGuard({
    localModeEnabled: !!tournament.localModeEnabled,
    cloudSessionStatus: session?.status ?? "idle",
    lastMirrorAt: tournament.exportTokenLastMirrorAt,
  });

  res.json({
    blockLocalStart: guard.blockLocalStart,
    blockLocalStartReason: guard.blockLocalStartReason,
    blockCloudStart: guard.blockCloudStart,
    blockCloudStartReason: guard.blockCloudStartReason,
    recentMirror: guard.recentMirror,
    cloudLive: guard.cloudLive,
  });
});

// Clear venue mirror heartbeat after local auction concludes.
router.post("/tournaments/:tournamentId/venue-auction-release", async (req, res) => {
  const id = parseInt(String(req.params.tournamentId));
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!tournament) { res.status(404).json({ error: "Not found" }); return; }

  const tokenCheck = validateExportToken(
    req.headers["x-export-token"],
    tournament.exportToken,
    tournament.exportTokenExpiresAt,
  );
  if (!tokenCheck.valid) {
    res.status(tokenCheck.status).json({ error: tokenCheck.error });
    return;
  }

  await db
    .update(tournamentsTable)
    .set({ exportTokenLastMirrorAt: null })
    .where(eq(tournamentsTable.id, id));

  res.json({ ok: true });
});

// GET export full tournament snapshot for local/offline mode
// Requires organizer or admin session — token issuance is a privileged action
router.get("/tournaments/:tournamentId/export", exportLimiter, async (req, res) => {
  const id = parseInt(String(req.params.tournamentId));
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  // Auth check: must be an admin, or an organizer authenticated specifically for this tournament.
  // Broad organizerAccountId is intentionally excluded — it allows any org-account holder to
  // access any tournament, which would let them mint export tokens for unrelated tournaments.
  const isAdmin = !!req.jwtUser.isAdmin;
  const isOrgForTournament = !!(req.jwtUser.organizer as Record<string, boolean> | undefined)?.[String(id)];
  if (!isAdmin && !isOrgForTournament) {
    res.status(401).json({ error: "Authentication required to export tournament" });
    return;
  }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!tournament) { res.status(404).json({ error: "Not found" }); return; }

  if (!tournament.localModeEnabled) {
    res.status(403).json({ error: "Local mode is not enabled for this tournament" });
    return;
  }

  // Generate a fresh 48-hour export token and venue operator PIN for this download
  const exportToken = randomBytes(32).toString("hex");
  const exportTokenExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const operatorPin = String(randomInt(1000, 10000));
  await db.update(tournamentsTable).set({ exportToken, exportTokenExpiresAt }).where(eq(tournamentsTable.id, id));

  // Derive the cloud base URL so the local app knows where to mirror back
  const cloudBaseUrl = getPublicOrigin();

  const teams = await db.select().from(teamsTable).where(eq(teamsTable.tournamentId, id));
  const players = await db.select().from(playersTable).where(eq(playersTable.tournamentId, id));
  const categories = await db.select().from(categoriesTable).where(eq(categoriesTable.tournamentId, id));

  const [brandingRow] = await db.select().from(brandingSettingsTable).limit(1);
  const assetsMap = await brandingService.getAssetsMap();
  const brandingPayload = brandingService.mergeLegacyAssetFields(
    brandingRow ? { ...brandingRow, createdAt: brandingRow.createdAt.toISOString(), updatedAt: brandingRow.updatedAt.toISOString() } : {},
    assetsMap,
  );
  const brandingAssets: Record<string, string> = {};
  for (const [type, asset] of Object.entries(assetsMap)) {
    if (asset?.fileUrl) brandingAssets[type] = asset.fileUrl;
  }
  if (Object.keys(brandingAssets).length > 0) {
    (brandingPayload as Record<string, unknown>).assets = brandingAssets;
  }

  const playerToJson = (p: typeof playersTable.$inferSelect) => ({
    id: p.id, tournamentId: p.tournamentId, categoryId: p.categoryId, teamId: p.teamId,
    name: p.name, city: p.city, role: p.role, battingStyle: p.battingStyle,
    bowlingStyle: p.bowlingStyle, specialization: p.specialization, age: p.age,
    photoUrl: p.photoUrl, basePrice: p.basePrice, soldPrice: p.soldPrice,
    retainedPrice: p.retainedPrice, status: p.status, jerseyNumber: p.jerseyNumber,
    achievements: p.achievements, mobileNumber: p.mobileNumber, cricheroUrl: p.cricheroUrl,
    availabilityDates: p.availabilityDates, createdAt: p.createdAt.toISOString(),
  });

  res.json({
    version: 1,
    exportedAt: new Date().toISOString(),
    exportToken,
    operatorPin,
    cloudBaseUrl,
    tournament: {
      ...tournamentToJson(tournament),
      // Offline venue login only — included in local export snapshot, not public tournament APIs.
      organizerPassword: tournament.organizerPassword ?? null,
    },
    teams: teams.map(t => ({
      id: t.id, tournamentId: t.tournamentId, name: t.name, shortCode: t.shortCode,
      ownerName: t.ownerName, ownerMobile: t.ownerMobile, color: t.color,
      logoUrl: t.logoUrl, purse: t.purse, purseUsed: t.purseUsed,
      isBiddingEnabled: t.isBiddingEnabled, accessCode: t.accessCode,
      createdAt: t.createdAt.toISOString(),
    })),
    players: players.map(playerToJson),
    categories: categories.map(c => ({
      id: c.id, tournamentId: c.tournamentId, name: c.name, minBid: c.minBid,
      bidIncrement: c.bidIncrement, maxPlayers: c.maxPlayers, colorCode: c.colorCode,
      sortOrder: c.sortOrder, createdAt: c.createdAt.toISOString(),
    })),
    branding: brandingPayload,
  });
});

// POST sync local offline auction results back to cloud
router.post("/tournaments/:tournamentId/sync", async (req, res) => {
  const id = parseInt(req.params.tournamentId);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id));
  if (!tournament) { res.status(404).json({ error: "Not found" }); return; }

  // Timing-safe token validation with clock-drift tolerance
  const tokenCheck = validateExportToken(
    req.headers["x-export-token"],
    tournament.exportToken,
    tournament.exportTokenExpiresAt,
  );
  if (!tokenCheck.valid) {
    req.log.warn({ tournamentId: id, reason: tokenCheck.reason, ip: req.ip }, "Sync: export token validation rejected");
    res.status(tokenCheck.status).json({ error: tokenCheck.error }); return;
  }

  // Replay prevention: reject a second sync with the same token.
  // Once results are synced, a new export (and fresh token) is required.
  if (tournament.exportTokenSyncedAt) {
    req.log.warn({ tournamentId: id, syncedAt: tournament.exportTokenSyncedAt.toISOString(), ip: req.ip }, "Sync: token replay attempt blocked");
    res.status(409).json({
      error: "This export token has already been used for sync. Re-export from cloud to sync again.",
      syncedAt: tournament.exportTokenSyncedAt.toISOString(),
    });
    return;
  }

  const schema = z.object({
    playerResults: z.array(z.object({
      cloudId: z.number().int(),
      status: z.string(),
      teamCloudId: z.number().int().nullable().optional(),
      soldPrice: z.number().int().nullable().optional(),
    })),
    teamPurses: z.array(z.object({
      cloudId: z.number().int(),
      purseUsed: z.number().int(),
    })),
    bids: z.array(z.object({
      playerCloudId: z.number().int(),
      teamCloudId: z.number().int(),
      amount: z.number().int(),
      timestamp: z.string(),
    })).optional().default([]),
    purseBoosters: z.array(z.object({
      localUuid: z.string(),
      teamCloudId: z.number().int(),
      amount: z.number().int().positive(),
      reason: z.string(),
      status: z.enum(["active", "cancelled"]),
      createdAt: z.string(),
      createdByLabel: z.string().nullable().optional(),
      cancelledAt: z.string().nullable().optional(),
      cancelReason: z.string().nullable().optional(),
      previousCapacity: z.number().int(),
      newCapacity: z.number().int(),
    })).optional().default([]),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid sync payload" }); return; }

  const { playerResults, teamPurses, bids, purseBoosters } = parsed.data;

  try {
    const { lockTournamentLifecycleShared, lockAuctionLotExclusive } = await import("../lib/tournament-locks");
    const { auctionSessionsTable } = await import("@workspace/db");

    const result = await db.transaction(async (tx) => {
      // 1. Acquire Tier 1 Shared lock to coordinate with lifecycle transitions (Reset Data / Activate Live)
      await lockTournamentLifecycleShared(tx, id);

      // 2. Acquire Tier 2 Auction Lot lock to coordinate with active auction mutations
      await lockAuctionLotExclusive(tx, id);

      // 3. Row lock and re-validate inside transaction to prevent race conditions
      const [lockedTournament] = await tx
        .select()
        .from(tournamentsTable)
        .where(eq(tournamentsTable.id, id))
        .for("update");

      if (!lockedTournament) {
        const notFoundErr: any = new Error("Tournament not found");
        notFoundErr.status = 404;
        throw notFoundErr;
      }

      if (lockedTournament.exportTokenSyncedAt) {
        const replayErr: any = new Error("This export token has already been used for sync. Re-export from cloud to sync again.");
        replayErr.status = 409;
        replayErr.syncedAt = lockedTournament.exportTokenSyncedAt.toISOString();
        throw replayErr;
      }

      let playersUpdated = 0;
      for (const p of playerResults) {
        await tx.update(playersTable).set({
          status: p.status,
          teamId: p.teamCloudId ?? null,
          soldPrice: p.soldPrice ?? null,
        }).where(and(eq(playersTable.id, p.cloudId), eq(playersTable.tournamentId, id)));
        playersUpdated++;
      }

      let teamsUpdated = 0;
      for (const t of teamPurses) {
        await tx.update(teamsTable).set({ purseUsed: t.purseUsed })
          .where(and(eq(teamsTable.id, t.cloudId), eq(teamsTable.tournamentId, id)));
        teamsUpdated++;
      }

      let bidsInserted = 0;
      for (const b of bids) {
        await tx.insert(bidsTable).values({
          tournamentId: id,
          playerId: b.playerCloudId,
          teamId: b.teamCloudId,
          amount: b.amount,
        });
        bidsInserted++;
      }

      let boostersSynced = 0;
      for (const b of purseBoosters) {
        const [team] = await tx
          .select({ id: teamsTable.id })
          .from(teamsTable)
          .where(and(eq(teamsTable.id, b.teamCloudId), eq(teamsTable.tournamentId, id)));
        if (!team) continue;

        await tx
          .insert(purseBoostersTable)
          .values({
            localUuid: b.localUuid,
            tournamentId: id,
            teamId: team.id,
            amount: b.amount,
            reason: b.reason,
            status: b.status,
            createdByType: "system",
            createdByLabel: b.createdByLabel ?? "Local Sync",
            createdAt: new Date(b.createdAt),
            cancelledAt: b.cancelledAt ? new Date(b.cancelledAt) : null,
            cancelReason: b.cancelReason ?? null,
            previousCapacity: b.previousCapacity,
            newCapacity: b.newCapacity,
            origin: "local",
            syncState: "synced",
          })
          .onConflictDoUpdate({
            target: purseBoostersTable.localUuid,
            set: {
              status: b.status,
              cancelledAt: b.cancelledAt ? new Date(b.cancelledAt) : null,
              cancelReason: b.cancelReason ?? null,
              syncState: "synced",
            },
          });
        boostersSynced++;
      }

      // Mark tournament complete and stamp the token as used — prevents replay sync
      const isScoringPending = (lockedTournament.scoringEnabled ?? false) && lockedTournament.scoringPhase !== "completed";
      await tx.update(tournamentsTable).set({
        ...(isScoringPending ? {} : { status: "completed" }),
        exportTokenSyncedAt: new Date(),
      }).where(eq(tournamentsTable.id, id));

      await tx
        .update(auctionSessionsTable)
        .set({
          status: "completed",
          currentPlayerId: null,
          lastAction: "Auction concluded via local offline sync",
        })
        .where(eq(auctionSessionsTable.tournamentId, id));
      await lockAuctionMutation(tx, id);
      await bumpAuctionRevisionInTx(tx, id);

      return { ok: true, playersUpdated, teamsUpdated, bidsInserted, boostersSynced };
    });

    invalidateAuctionBuildCache(id);
    res.json(result);
  } catch (err: any) {
    req.log.error({ err, tournamentId: id }, "Sync: failed to sync offline auction results");
    const status = typeof err?.status === "number" ? err.status : 500;
    res.status(status).json({
      error: err?.message || "Internal server error during sync",
      ...(err?.syncedAt ? { syncedAt: err.syncedAt } : {}),
    });
  }
});

// ─── Share viewer link — fire DLT SMS to organizer ───────────────────────────

router.post("/tournaments/:id/share-viewer-link", async (req, res) => {
  const tid = Number(req.params.id);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid tournament id" }); return; }

  const tidStr = String(tid);
  // Auth: admin OR organizer with explicit access to this specific tournament.
  // Broad organizerAccountId is intentionally excluded — it would allow any org-account
  // holder to trigger SMS sends (including viewer URLs) for tournaments they don't own.
  const isAdmin = !!req.jwtUser?.isAdmin;
  const isOrgForTournament = !!(req.jwtUser?.organizer as Record<string, boolean> | undefined)?.[tidStr];
  if (!isAdmin && !isOrgForTournament) { res.status(401).json({ error: "Not authorised" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }

  const viewerUrl = buildPublicUrl(`/tournament/${tid}/display`);

  const orgId = tournament.organizerId;
  const canSendSms = Boolean(tournament.officialActivatedAt) && !tournament.adminLocked;
  if (orgId != null && canSendSms) {
    void (async () => {
      try {
        const { smsNotificationSettingsTable, organizersTable: orgsTable } = await import("@workspace/db");
        const { sendDltSms, viewerLinkTemplateId } = await import("../lib/fast2sms");
        const [settings] = await db.select().from(smsNotificationSettingsTable).limit(1);
        const templateId = viewerLinkTemplateId() || settings?.viewerLinkTemplateId;
        if (settings?.dltEnabled && settings.viewerLinkEnabled && templateId) {
          const [organizer] = await db.select({ mobile: orgsTable.mobile }).from(orgsTable).where(eq(orgsTable.id, orgId));
          const mobile = organizer?.mobile;
          if (mobile && !mobile.startsWith("gid_")) {
            await sendDltSms([mobile], templateId, [tournament.name, viewerUrl]);
          }
        }
      } catch (err) {
        const { logger } = await import("../lib/logger");
        logger.error({ err, tournamentId: tid }, "DLT viewer-link SMS failed");
      }
    })();
  }

  res.json({ success: true, viewerUrl, smsSent: canSendSms });
});

// ─── Tournament License Requests ──────────────────────────────────────────────

const licenseRequestSchema = z.object({
  requestedModules: z.enum(["auction", "scoring", "both"]).default("auction"),
  organizerMobile: z.string().trim().max(32).optional(),
  notes: z.string().trim().max(1000).optional(),
});

router.get("/tournaments/:id/license-request", async (req, res) => {
  const tid = Number(req.params.id);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament id" });
    return;
  }

  const tidStr = String(tid);
  const isAdmin = !!req.jwtUser?.isAdmin;
  const isOrgForTournament = !!(req.jwtUser?.organizer as Record<string, boolean> | undefined)?.[tidStr];
  const orgAccountId = req.jwtUser?.organizerAccountId;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid))
    .limit(1);

  if (!tournament) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }

  const isOwner = orgAccountId != null && tournament.organizerId === orgAccountId;
  if (!isAdmin && !isOrgForTournament && !isOwner) {
    res.status(401).json({ error: "Not authorised" });
    return;
  }

  const [request] = await db
    .select()
    .from(tournamentLicenseRequestsTable)
    .where(eq(tournamentLicenseRequestsTable.tournamentId, tid))
    .orderBy(desc(tournamentLicenseRequestsTable.createdAt))
    .limit(1);

  res.json({ request: request ?? null });
});

router.post("/tournaments/:id/license-request", async (req, res) => {
  const tid = Number(req.params.id);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament id" });
    return;
  }

  const parsed = licenseRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body", details: parsed.error.issues });
    return;
  }

  const tidStr = String(tid);
  const isAdmin = !!req.jwtUser?.isAdmin;
  const isOrgForTournament = !!(req.jwtUser?.organizer as Record<string, boolean> | undefined)?.[tidStr];
  const orgAccountId = req.jwtUser?.organizerAccountId;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid))
    .limit(1);

  if (!tournament) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }

  const isOwner = orgAccountId != null && tournament.organizerId === orgAccountId;
  if (!isAdmin && !isOrgForTournament && !isOwner) {
    res.status(401).json({ error: "Not authorised" });
    return;
  }

  const organizerId = tournament.organizerId || orgAccountId || 1;
  const [organizer] = await db
    .select()
    .from(organizersTable)
    .where(eq(organizersTable.id, organizerId))
    .limit(1);

  const organizerMobile =
    parsed.data.organizerMobile ||
    tournament.organizerMobile ||
    organizer?.mobile ||
    "";

  // Check if a pending request already exists
  const [existingPending] = await db
    .select()
    .from(tournamentLicenseRequestsTable)
    .where(
      and(
        eq(tournamentLicenseRequestsTable.tournamentId, tid),
        eq(tournamentLicenseRequestsTable.status, "pending"),
      ),
    )
    .limit(1);

  let requestId: number;
  let record: typeof tournamentLicenseRequestsTable.$inferSelect;

  if (existingPending) {
    const [updated] = await db
      .update(tournamentLicenseRequestsTable)
      .set({
        requestedModules: parsed.data.requestedModules,
        organizerMobile,
        notes: parsed.data.notes ?? existingPending.notes,
        updatedAt: new Date(),
      })
      .where(eq(tournamentLicenseRequestsTable.id, existingPending.id))
      .returning();
    requestId = updated.id;
    record = updated;
  } else {
    const [created] = await db
      .insert(tournamentLicenseRequestsTable)
      .values({
        tournamentId: tid,
        organizerId,
        requestedModules: parsed.data.requestedModules,
        status: "pending",
        organizerMobile,
        notes: parsed.data.notes ?? null,
      })
      .returning();
    requestId = created.id;
    record = created;
  }

  // Trigger high priority admin notification
  notifyAdminLicenseRequested({
    requestId,
    tournamentId: tid,
    tournamentName: tournament.name,
    sport: tournament.sport,
    organizerId,
    organizerName: tournament.organizerName || organizer?.name || "Organizer",
    organizerMobile,
    requestedModules: parsed.data.requestedModules,
    notes: parsed.data.notes ?? null,
    requestedAt: new Date().toISOString(),
  });

  res.json({ success: true, request: record });
});

// ─── Admin Verify Payment & Grant License ──────────────────────────────────────

const verifyAndGrantLicenseSchema = z.object({
  requestId: z.number().int().optional(),
  paymentAmount: z.number().int().min(0).optional(),
  paymentMode: z.string().trim().max(64).default("upi"),
  paymentRef: z.string().trim().max(128).optional(),
  notes: z.string().trim().max(500).optional(),
  reason: z.string().optional(),
});

router.post("/auth/admin/tournaments/:id/verify-and-grant-license", requireAdmin, async (req, res) => {
  if (req.jwtUser?.adminLevel !== "master") {
    res.status(403).json({ error: "Only the master admin can verify payments and grant licenses" });
    return;
  }

  const tid = Number(req.params.id);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament id" });
    return;
  }

  const parsed = verifyAndGrantLicenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const reasonResult = parseAuditReason(req.body, true);
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid))
    .limit(1);

  if (!tournament) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }

  const adminIdentifier = req.jwtUser?.email || req.jwtUser?.adminLevel || "Super Admin";
  const { paymentAmount, paymentMode, paymentRef, notes, requestId } = parsed.data;

  // Retrieve license request: must belong to tournament and be pending (or auto-provision for direct grant)
  let reqRow: typeof tournamentLicenseRequestsTable.$inferSelect | undefined;
  if (requestId) {
    const [row] = await db
      .select()
      .from(tournamentLicenseRequestsTable)
      .where(
        and(
          eq(tournamentLicenseRequestsTable.id, requestId),
          eq(tournamentLicenseRequestsTable.tournamentId, tid),
        ),
      )
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "License request not found for this tournament" });
      return;
    }
    reqRow = row;
  } else {
    const [row] = await db
      .select()
      .from(tournamentLicenseRequestsTable)
      .where(
        and(
          eq(tournamentLicenseRequestsTable.tournamentId, tid),
          eq(tournamentLicenseRequestsTable.status, "pending"),
        ),
      )
      .orderBy(desc(tournamentLicenseRequestsTable.createdAt))
      .limit(1);
    if (row) {
      reqRow = row;
    } else {
      // Direct grant by Super Admin: auto-provision a license request record
      let targetOrganizerId = tournament.organizerId;
      if (!targetOrganizerId) {
        if (tournament.organizerEmail) {
          const [org] = await db
            .select({ id: organizersTable.id })
            .from(organizersTable)
            .where(eq(organizersTable.email, tournament.organizerEmail.trim()))
            .limit(1);
          if (org) targetOrganizerId = org.id;
        }
        if (!targetOrganizerId && tournament.organizerMobile) {
          const [org] = await db
            .select({ id: organizersTable.id })
            .from(organizersTable)
            .where(eq(organizersTable.mobile, tournament.organizerMobile.trim()))
            .limit(1);
          if (org) targetOrganizerId = org.id;
        }
        if (!targetOrganizerId) {
          const [firstOrg] = await db
            .select({ id: organizersTable.id })
            .from(organizersTable)
            .orderBy(organizersTable.id)
            .limit(1);
          if (firstOrg) targetOrganizerId = firstOrg.id;
        }
      }

      const requestedModules =
        tournament.auctionEnabled && tournament.scoringEnabled
          ? "both"
          : tournament.scoringEnabled
            ? "scoring"
            : "auction";

      const [newRow] = await db
        .insert(tournamentLicenseRequestsTable)
        .values({
          tournamentId: tid,
          organizerId: targetOrganizerId as number,
          requestedModules,
          status: "pending",
          organizerMobile: tournament.organizerMobile || null,
          notes: notes ? `Direct Admin Grant: ${notes}` : "Direct license grant by Super Admin",
          paymentAmount: paymentAmount ?? null,
          paymentMode: paymentMode ?? "upi",
          paymentRef: paymentRef ?? null,
        })
        .returning();
      reqRow = newRow;
    }
  }

  if (reqRow.status !== "pending") {
    res.status(400).json({ error: `License request has already been ${reqRow.status}` });
    return;
  }

  // Validate payment evidence
  const finalAmount = paymentAmount !== undefined ? paymentAmount : reqRow.paymentAmount;
  if (finalAmount === null || finalAmount === undefined || finalAmount < 0) {
    res.status(400).json({ error: "Valid payment amount is required" });
    return;
  }
  const finalMode = (paymentMode ?? reqRow.paymentMode ?? "upi").trim();
  let finalRef = (paymentRef !== undefined ? paymentRef : reqRow.paymentRef ?? "").trim();
  const normalizedMode = finalMode.toLowerCase();
  const isCashOrWaiver =
    normalizedMode === "cash" ||
    normalizedMode === "waiver" ||
    normalizedMode === "admin_waiver" ||
    normalizedMode === "offline";

  if (!isCashOrWaiver && !finalRef) {
    res.status(400).json({ error: "Payment reference / UTR is required for verification" });
    return;
  }
  if (isCashOrWaiver && !finalRef) {
    finalRef = normalizedMode === "cash" || normalizedMode === "offline" ? "CASH" : "WAIVER";
  }

  const requestedModules = (reqRow.requestedModules || "auction") as "auction" | "scoring" | "both";
  const shouldEnableScoring =
    requestedModules === "scoring" || requestedModules === "both" || tournament.scoringEnabled;

  const targetRequestId = reqRow.id;
  const { commitAdminLicenseTransition } = await import("../lib/auction-license-activation");
  const result = await commitAdminLicenseTransition(req, {
    tournamentId: tid,
    nextStatus: "active",
    grantedBy: adminIdentifier,
    recordGrant: true,
    scoringEnabled: shouldEnableScoring,
    touchUpdatedAt: true,
    reason: reasonResult.reason,
    auditAction: "tournament.license_granted",
    auditSummary: (name) => `Payment verified and live license granted for "${name}"`,
    alertKey: "license_granted",
    afterWrite: async (tx) => {
      await tx
        .update(tournamentLicenseRequestsTable)
        .set({
          status: "granted",
          paymentVerified: true,
          paymentAmount: finalAmount,
          paymentMode: finalMode,
          paymentRef: finalRef,
          verifiedBy: adminIdentifier,
          verifiedAt: new Date(),
          notes: notes
            ? reqRow.notes && !reqRow.notes.includes(notes)
              ? `${reqRow.notes}\nAdmin: ${notes}`
              : reqRow.notes || `Admin: ${notes}`
            : reqRow.notes,
        })
        .where(eq(tournamentLicenseRequestsTable.id, targetRequestId));

      const pendingNotifs = await tx
        .select()
        .from(adminNotificationsTable)
        .where(
          and(
            eq(adminNotificationsTable.type, "LICENSE_REQUESTED"),
            eq(adminNotificationsTable.entityId, tid),
            eq(adminNotificationsTable.resolutionStatus, "pending"),
          ),
        );
      for (const notif of pendingNotifs) {
        await tx
          .update(adminNotificationsTable)
          .set({
            resolutionStatus: "resolved",
            resolvedAt: new Date(),
            resolvedBy: adminIdentifier,
            isRead: true,
            actionMetadata: {
              ...((notif.actionMetadata as Record<string, unknown>) || {}),
              paymentVerified: true,
              paymentAmount: finalAmount,
              paymentMode: finalMode,
              paymentRef: finalRef,
              verifiedBy: adminIdentifier,
              verifiedAt: new Date().toISOString(),
            },
          })
          .where(eq(adminNotificationsTable.id, notif.id));
      }
    },
  });
  if (!result.ok) {
    res.status(result.status).json(result.body);
    return;
  }

  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    await bumpAuctionRevisionInTx(tx, tid);
  });
  invalidateAuctionBuildCache(tid);

  res.json({
    success: true,
    message: "Payment verified and license successfully activated",
    demoRemoved: result.demoRemoved,
    tournament: privateTournamentSerializer(result.tournament),
  });
});

async function broadcastAuctionResetStateIfEnabled(tid: number): Promise<void> {
  const [tModule] = await db
    .select({
      auctionEnabled: tournamentsTable.auctionEnabled,
      scoringEnabled: tournamentsTable.scoringEnabled,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (isAuctionModuleAllowed(tModule)) {
    const { broadcastState } = await import("./auction");
    await broadcastState(tid, ["bids", "purses", "players"]);
  }
}

// ─── POST /tournaments/:tournamentId/reset-data ─────────────────────────────
// Unified Reset Data: resets practice/trial operational data across Auction,
// Cricket, and Badminton while preserving permanent tournament configuration.
// Available unlimited times during testing/trial; permanently disabled after official activation.
router.post("/tournaments/:tournamentId/reset-data", async (req, res) => {
  const tid = parseInt(String(req.params.tournamentId), 10);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  // 1. Authorization: tournament organizer or admin
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const isAdminCaller = req.jwtUser?.isAdmin === true;
  const actorType = isAdminCaller ? "super_admin" : "organizer";
  const actorLabel = isAdminCaller
    ? (req.jwtUser?.email || "super_admin")
    : (req.jwtUser?.organizerAccountId ? `org_acc_${req.jwtUser.organizerAccountId}` : `organizer_t${tid}`);

  const bodySchema = z.object({
    password: z.string().optional(),
    reason: z.string().optional(),
  });
  const parsed = bodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  try {
    const { executeUnifiedResetData } = await import("../lib/tournament-lifecycle-service");
    const result = await executeUnifiedResetData({
      tournamentId: tid,
      actorLabel,
      actorType,
      reason: parsed.data.reason,
    });

    auditLog(req, {
      category: "tournament",
      action: "tournament.reset_data",
      summary: `Operational trial data reset by ${actorLabel}`,
      severity: "warning",
      outcome: "success",
      reason: parsed.data.reason || "Organizer reset trial operational data",
      tournamentId: tid,
      resource: { type: "tournament", id: tid },
      metadata: { ...result.counts, actorType, actorLabel },
      alertKey: "tournament_reset_data",
    });

    invalidateAuctionBuildCache(tid);
    invalidateIntelCacheForTournament(tid);
    invalidateTournamentInsightsCache(tid);
    await broadcastAuctionResetStateIfEnabled(tid);
    broadcastToTournament(tid, {
      type: "reset_data_completed",
      tournamentId: tid,
      resetAt: result.resetAt,
    });

    res.json(result);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Reset Data failed";
    const code = err?.code || "RESET_DATA_FAILED";
    res.status(status).json({ error: message, code });
  }
});

// ─── POST /tournaments/:tournamentId/activate-live ──────────────────────────
// One-time official live activation: verifies licensing readiness, executes
// final automated trial data cleanup, and permanently seals officialActivatedAt.
// Safe and idempotent against duplicate clicks and retries.
router.post("/tournaments/:tournamentId/activate-live", async (req, res) => {
  const tid = parseInt(String(req.params.tournamentId), 10);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  // 1. Authorization: tournament organizer or admin
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const isAdminCaller = req.jwtUser?.isAdmin === true;
  const actorType = isAdminCaller ? "super_admin" : "organizer";
  const actorLabel = isAdminCaller
    ? (req.jwtUser?.email || "super_admin")
    : (req.jwtUser?.organizerAccountId ? `org_acc_${req.jwtUser.organizerAccountId}` : `organizer_t${tid}`);

  const bodySchema = z.object({
    confirmation: z.boolean().optional(),
    reason: z.string().optional(),
  });
  const parsed = bodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  try {
    const { executeActivateLive } = await import("../lib/tournament-lifecycle-service");
    const result = await executeActivateLive({
      tournamentId: tid,
      actorLabel,
      actorType,
      reason: parsed.data.reason,
    });

    auditLog(req, {
      category: "tournament",
      action: "tournament.activate_live",
      summary: `Tournament officially activated for live production by ${actorLabel}`,
      severity: "critical",
      outcome: "success",
      reason: parsed.data.reason || "Organizer officially activated tournament for live production",
      tournamentId: tid,
      resource: { type: "tournament", id: tid },
      metadata: {
        officialActivatedAt: result.officialActivatedAt,
        alreadyActivated: result.alreadyActivated,
        actorType,
        actorLabel,
      },
      alertKey: "tournament_activate_live",
    });

    invalidateAuctionBuildCache(tid);
    invalidateIntelCacheForTournament(tid);
    invalidateTournamentInsightsCache(tid);
    if (!result.alreadyActivated) {
      await broadcastAuctionResetStateIfEnabled(tid);
    }
    broadcastToTournament(tid, {
      type: "tournament_activated_live",
      tournamentId: tid,
      officialActivatedAt: result.officialActivatedAt,
    });

    res.json(result);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Activate Live failed";
    const code = err?.code || "ACTIVATE_LIVE_FAILED";
    res.status(status).json({ error: message, code });
  }
});

export default router;

