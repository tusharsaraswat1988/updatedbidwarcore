import { Router } from "express";
import { canAccessPrivateTournamentData, requireTournamentOrganizer } from "../middleware/require-organizer";
import {
  hasAuthorizedTournamentDisplaySession,
  hasAuthorizedTournamentOwnerSession,
  isTournamentAuctionPubliclyVisible,
  sanitizePreActivationPublicPlayers,
} from "../lib/public-auction-visibility";
import { publicPlayerSerializer, privatePlayerSerializer } from "../lib/serializers/player";
import { validateTeamBelongsToTournament } from "../lib/team-tournament-guard";
import { validateCategoryBelongsToTournament } from "../lib/category-tournament-guard";
import {
  deletePlayerRegistrationData,
  validatePlayerDeletable,
} from "../lib/player-delete-guard";
import { recalcTeamPurseUsed } from "../lib/player-purse";
import { db } from "@workspace/db";
import { playersTable, teamsTable, tournamentsTable, categoriesTable, playerImportLogsTable, waConsentEventsTable, organizersTable, sportsTable, sportRolesTable, globalPlayersTable } from "@workspace/db";
import { buildPlayerTemplateExcel, buildPlayerTemplateCsv } from "../lib/bulk-import/player-template-builder";
import { CURRENT_CONSENT_NOTICE_VERSION } from "@workspace/api-base";
import { recordConsentGranted, recordConsentWithdrawal, handlePhoneNumberChange } from "../lib/communication/consent-service";
import { eq, and, or, ne, inArray, desc, asc, sql } from "drizzle-orm";
import { z } from "zod";
import { parseIndianMobile, mobilesMatch } from "@workspace/api-base/mobile";
import { parseOptionalEmail } from "@workspace/api-base/email";
import { JERSEY_SIZE_VALUES } from "@workspace/api-base/jersey-size";
import { LOWER_SIZE_VALUES } from "@workspace/api-base/lower-size";
import { parseRegistrationDeclarationPoints } from "@workspace/api-base/registration-declaration";
import {
  validateMandatoryRegistrationFields,
  validatePlayerRegistrationRequirements,
  parseRegistrationFieldsConfig,
  validateCustomAnswers,
} from "@workspace/api-base/registration-fields";
import { playerGenderSchema } from "../lib/player-gender-schema";
import { auditLog } from "../lib/audit-service";
import { isCriticalPlayerPatch, defaultPlayerPatchReason, resolveAuditReasonWithDefault } from "../lib/audit-reason";
import { snapshotPlayer } from "../lib/audit-snapshots";
import { syncAuctionPlayerToMasterAsync } from "../lib/master-sports/sync";
import { onAuctionPlayerRosterChangedAsync } from "../lib/master-sports/cricket-roster";
import {
  PAYMENT_COLLECTION_MODES,
  PAYMENT_VERIFICATION_METHODS,
  REGISTRATION_PAYMENT_STATUSES,
} from "@workspace/api-base/registration-payment";
import {
  resolveOrganizerPaymentStatus,
  resolvePublicPaymentStatus,
  tournamentPaymentSettingsFromRow,
  validatePlayerPaymentProof,
} from "../lib/registration-payment";
import { notifyAsync } from "../lib/notifications";
import { recoverJobsForPlayerEmailUpdate } from "../lib/communication/recovery.js";
import { allocateNextPlayerSerialNo, compactTournamentPlayerSerialNos } from "../lib/player-serial";
import {
  canEditPlayerBidValue,
  parseBidValueOptions,
  resolvePlayerBidFields,
  serializeBidValueOptions,
} from "@workspace/api-base/bid-value";
import {
  coerceScoringModePlayerStatus,
  isScoringPlayerRegistration,
  parsePlayerRegistrationMode,
  parseRegistrationCategoryMode,
  resolveEffectivePlayerRegistrationMode,
  resolvePlayerRosterAssignmentType,
  resolvePublicRegistrationBidFields,
  shouldAcceptPublicRegistrationCategoryId,
  shouldShowPublicCategorySelect,
} from "@workspace/api-base/player-registration-mode";
import { afterScoringPlayerRegistered } from "../lib/scoring-registration-handoff";
import { resolveRetainedPriceForSave } from "@workspace/api-base/retained-price";
import { findTournamentIdByRegistrationCode } from "../lib/registration-code";
import { loadTournamentByRegistrationCode } from "../lib/registration-context-service.js";
import { publicTournamentSerializer } from "../lib/serializers/tournament";
import { commitBatchCloudinaryImageWrites } from "../lib/cloudinary-media-service";
import {
  queueImageFieldChange,
  type ImageFieldChange,
} from "../lib/cloudinary-image-fields";
import { getPlatformDefaultAudioCached } from "../lib/platform-audio-defaults";
import {
  persistPlayerSpecificationsDualWrite,
  resolveLegacyFieldsForInsert,
  serializePlayerWithSpecifications,
  serializePlayersWithSpecifications,
} from "../lib/player-spec-response";
import { copyPlayerSpecifications, validateRequiredRoleSpecifications } from "../lib/player-specification-service";
import {
  resolveRegistrationFieldVisibilityFromTournament,
  resolveRegistrationFieldRequirementsFromTournament,
  sanitizeRegistrationInputByVisibility,
} from "../lib/registration-field-validation";
import {
  countActiveRegistrations,
  reinstateTournamentPlayer,
  withdrawTournamentPlayer,
  applyPublicWithdrawnReRegistration,
} from "../lib/player-withdrawal";
import {
  buildClosedPublicRegistrationProfileUpdates,
  profileUpdatesAllowedForTournamentStatus,
} from "../lib/public-registration-closed-update";
import type { Request, Response } from "express";
import { otpSendLimiter, otpVerifyLimiter } from "../lib/rate-limiters";
import {
  sendOtp as bulkSmsOtpSend,
  verifyOtp as bulkSmsOtpVerify,
  resendOtp as bulkSmsOtpResend,
} from "../lib/bulksms-otp";
import {
  signPlayerSelfUpdateJwt,
  verifyPlayerSelfUpdateJwt,
  verifyPlayerOtpChallengeJwt,
  setMemberSessionCookie,
} from "../lib/jwt";
import { resolveAuthenticatedMember } from "../lib/member-session";
import { createVerifiedNewPlayerIdentity } from "../lib/player-identity-service";
import { googleSheetsOwnerKey } from "../lib/google-sheets-oauth.js";
import {
  GoogleSheetsNotConnectedError,
} from "../lib/google-sheets-service.js";
import {
  connectAndSyncTournamentGoogleSheet,
} from "../lib/google-sheets-sync-service.js";
import { scheduleGoogleSheetSync } from "../lib/google-sheets-sync-queue.js";
import { isAuctionEnabled } from "@workspace/platform-core";
import { broadcastState, invalidateAuctionBuildCache, invalidateStateCache } from "./auction";
import { bumpAuctionRevisionInTx, lockAuctionMutation } from "../lib/auction-mutation-lock";
import {
  getPlayerAuctionPerformanceHistory,
  getPlayerAuctionPerformanceSummary,
  type PlayerAuctionHistorySummary,
} from "../lib/player-auction-history-service";

async function afterPlayerDataChanged(
  tournamentId: number,
  log?: import("pino").Logger,
  tournamentObj?: { auctionEnabled?: boolean | null } | null,
) {
  scheduleGoogleSheetSync(tournamentId, log);
  try {
    let t = tournamentObj;
    if (!t) {
      const [found] = await db
        .select({ auctionEnabled: tournamentsTable.auctionEnabled })
        .from(tournamentsTable)
        .where(eq(tournamentsTable.id, tournamentId));
      t = found;
    }
    if (t && isAuctionEnabled(t)) {
      await db.transaction(async (tx) => {
        await lockAuctionMutation(tx, tournamentId);
        await bumpAuctionRevisionInTx(tx, tournamentId);
      });
      invalidateAuctionBuildCache(tournamentId, "all");
      invalidateStateCache(tournamentId);
      void broadcastState(tournamentId, ["players", "purses"]).catch((err) => {
        log?.warn({ err, tournamentId }, "broadcastState failed in afterPlayerDataChanged");
      });
    }
  } catch (err) {
    log?.warn({ err, tournamentId }, "afterPlayerDataChanged auction invalidation failed");
  }
}

async function resolveSheetOrganizerId(req: Request, tournamentId: number): Promise<number | null> {
  if (req.jwtUser?.organizerAccountId) return req.jwtUser.organizerAccountId;
  const [tournament] = await db
    .select({ organizerId: tournamentsTable.organizerId })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId));
  return tournament?.organizerId ?? null;
}

async function fetchTournamentBidConfig(tid: number) {
  const [tournament] = await db
    .select({
      sport: tournamentsTable.sport,
      bidValueMode: tournamentsTable.bidValueMode,
      minBid: tournamentsTable.minBid,
      bidValueOptions: tournamentsTable.bidValueOptions,
      status: tournamentsTable.status,
      auctionEnabled: tournamentsTable.auctionEnabled,
      playerRegistrationMode: tournamentsTable.playerRegistrationMode,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  return tournament ?? null;
}

async function completeScoringHandoffOrFail(
  res: Response,
  playerId: number,
  tournamentId: number,
  sport: string | null | undefined,
): Promise<boolean> {
  try {
    await afterScoringPlayerRegistered(playerId, tournamentId, sport);
    return true;
  } catch (err) {
    console.error("[scoring-registration] handoff failed:", err);
    res.status(500).json({
      error: "Player could not be prepared for scoring. Please try again or contact the organizer.",
      code: "SCORING_HANDOFF_FAILED",
    });
    return false;
  }
}

async function computeRegistrationStatus(tid: number) {
  const [tournament] = await db
    .select({
      deadline: tournamentsTable.registrationDeadline,
      limit: tournamentsTable.registrationLimit,
      status: tournamentsTable.status,
      enableRegistrationPayment: tournamentsTable.enableRegistrationPayment,
      registrationFee: tournamentsTable.registrationFee,
      upiId: tournamentsTable.upiId,
      paymentVerificationMethod: tournamentsTable.paymentVerificationMethod,
      enableRegistrationDeclaration: tournamentsTable.enableRegistrationDeclaration,
      registrationDeclarationText: tournamentsTable.registrationDeclarationText,
      bidValueMode: tournamentsTable.bidValueMode,
      bidValueOptions: tournamentsTable.bidValueOptions,
      registrationFieldsJson: tournamentsTable.registrationFieldsJson,
      sport: tournamentsTable.sport,
      auctionEnabled: tournamentsTable.auctionEnabled,
      playerRegistrationMode: tournamentsTable.playerRegistrationMode,
      registrationCategoryMode: tournamentsTable.registrationCategoryMode,
      matchDates: tournamentsTable.matchDates,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!tournament) return null;
  const count = await countActiveRegistrations(tid);
  const deadline = tournament.deadline ?? null;
  const limit = tournament.limit ?? null;
  const tournamentStatus = tournament.status ?? "setup";
  const playerRegistrationMode = resolveEffectivePlayerRegistrationMode(
    tournament.playerRegistrationMode,
    tournament.auctionEnabled,
  );
  const registrationCategoryMode = parseRegistrationCategoryMode(tournament.registrationCategoryMode);
  const scoring = playerRegistrationMode === "scoring";
  let reason: string | null = null;
  let open = true;
  if (deadline) {
    const today = new Date().toISOString().slice(0, 10);
    if (today > deadline) {
      open = false;
      reason = "deadline_passed";
    }
  }
  if (open && limit !== null && count >= limit) {
    open = false;
    reason = "limit_reached";
  }
  const categories = shouldShowPublicCategorySelect(registrationCategoryMode)
    ? (await db
        .select({
          id: categoriesTable.id,
          name: categoriesTable.name,
          colorCode: categoriesTable.colorCode,
          sortOrder: categoriesTable.sortOrder,
        })
        .from(categoriesTable)
        .where(eq(categoriesTable.tournamentId, tid))
        .orderBy(asc(categoriesTable.sortOrder), asc(categoriesTable.id)))
        .map((c) => ({
          id: c.id,
          name: c.name,
          colorCode: c.colorCode ?? null,
          sortOrder: c.sortOrder,
        }))
    : [];
  const teams = (await db
    .select({
      id: teamsTable.id,
      name: teamsTable.name,
      shortName: teamsTable.shortCode,
      logoUrl: teamsTable.logoUrl,
    })
    .from(teamsTable)
    .where(eq(teamsTable.tournamentId, tid))
    .orderBy(asc(teamsTable.name)))
    .map((t) => ({
      id: t.id,
      name: t.name,
      shortName: t.shortName ?? null,
      logoUrl: t.logoUrl ?? null,
    }));
  return {
    open,
    reason,
    currentCount: count,
    limit,
    deadline,
    tournamentStatus,
    profileUpdatesAllowed: profileUpdatesAllowedForTournamentStatus(tournamentStatus),
    playerRegistrationMode,
    registrationCategoryMode,
    categories,
    teams,
    sport: tournament.sport,
    enableRegistrationPayment: scoring ? false : (tournament.enableRegistrationPayment ?? false),
    registrationFee: scoring ? null : (tournament.registrationFee ?? null),
    upiId: scoring ? null : (tournament.upiId ?? null),
    paymentVerificationMethod: scoring ? null : (tournament.paymentVerificationMethod ?? null),
    enableRegistrationDeclaration: tournament.enableRegistrationDeclaration ?? false,
    registrationDeclarationText: tournament.registrationDeclarationText ?? null,
    registrationDeclarationPoints:
      tournament.enableRegistrationDeclaration && tournament.registrationDeclarationText
        ? parseRegistrationDeclarationPoints(tournament.registrationDeclarationText)
        : [],
    bidValueMode: scoring ? "system" : (tournament.bidValueMode ?? "system"),
    bidValueOptions: scoring ? [] : parseBidValueOptions(tournament.bidValueOptions),
    matchDates: tournament.matchDates ?? null,
    registrationFieldVisibility: resolveRegistrationFieldVisibilityFromTournament(
      tournament.registrationFieldsJson,
      tournament.sport,
    ),
    registrationFieldRequirements: resolveRegistrationFieldRequirementsFromTournament(
      tournament.registrationFieldsJson,
      tournament.sport,
    ),
    registrationFields: parseRegistrationFieldsConfig(tournament.registrationFieldsJson),
    customQuestions: parseRegistrationFieldsConfig(tournament.registrationFieldsJson).customQuestions ?? [],
  };
}

const router = Router();

async function findDuplicatePlayerMobile(
  tournamentId: number,
  normalizedMobile: string,
  excludePlayerId?: number,
) {
  const players = await db
    .select({ id: playersTable.id, name: playersTable.name, mobileNumber: playersTable.mobileNumber })
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tournamentId));

  for (const player of players) {
    if (!player.mobileNumber) continue;
    if (excludePlayerId !== undefined && player.id === excludePlayerId) continue;
    const other = parseIndianMobile(player.mobileNumber);
    if (other.ok && other.normalized === normalizedMobile) return player;
  }
  return null;
}

async function rejectInvalidCategory(
  res: Response,
  tournamentId: number,
  categoryId: number | null | undefined,
): Promise<boolean> {
  if (categoryId == null) return true;
  const result = await validateCategoryBelongsToTournament(tournamentId, categoryId);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return false;
  }
  return true;
}

/** Profile-only fields players may update via public self-registration when mobile already exists. */
function buildPublicRegistrationProfileUpdates(
  d: {
    name: string;
    city?: string | null;
    role?: string | null;
    battingStyle?: string | null;
    bowlingStyle?: string | null;
    specialization?: string | null;
    age?: number | null;
    gender?: string | null;
    photoUrl?: string | null;
    photoPublicId?: string | null;
    jerseyNumber?: string | null;
    jerseySize?: string | null;
    lowerSize?: string | null;
    achievements?: string | null;
    cricheroUrl?: string | null;
    availabilityDates?: string | null;
    whatsappConsent?: boolean | null;
    teamId?: number | null;
  },
  email: string | null,
  paymentConfig: ReturnType<typeof tournamentPaymentSettingsFromRow> | null,
  paymentFields: ReturnType<typeof buildPaymentInsertFields>,
  existing: typeof playersTable.$inferSelect,
) {
  const updates: Record<string, unknown> = {
    name: d.name,
    city: d.city ?? null,
    role: d.role ?? null,
    battingStyle: d.battingStyle ?? null,
    bowlingStyle: d.bowlingStyle ?? null,
    specialization: d.specialization ?? null,
    age: d.age ?? null,
    gender: d.gender ?? null,
    photoUrl: d.photoUrl ?? null,
    photoPublicId: d.photoPublicId !== undefined ? d.photoPublicId : existing.photoPublicId,
    jerseyNumber: d.jerseyNumber ?? null,
    jerseySize: d.jerseySize ?? null,
    lowerSize: d.lowerSize ?? null,
    achievements: d.achievements ?? null,
    email,
    cricheroUrl: d.cricheroUrl ?? null,
    availabilityDates: d.availabilityDates !== undefined ? d.availabilityDates : existing.availabilityDates,
  };

  if (d.whatsappConsent === false && existing.whatsappConsent) {
    updates.whatsappConsent = false;
  } else if (d.whatsappConsent && !existing.whatsappConsent) {
    updates.whatsappConsent = true;
    updates.whatsappConsentAt = new Date();
    updates.whatsappConsentMethod = "web_checkbox";
  }

  if (
    paymentConfig?.enableRegistrationPayment &&
    existing.registrationPaymentStatus !== "approved"
  ) {
    Object.assign(updates, paymentFields);
  }

  return updates;
}

async function fetchTournamentPaymentConfig(tid: number) {
  const [row] = await db
    .select({
      enableRegistrationPayment: tournamentsTable.enableRegistrationPayment,
      registrationFee: tournamentsTable.registrationFee,
      upiId: tournamentsTable.upiId,
      paymentVerificationMethod: tournamentsTable.paymentVerificationMethod,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  return row ? tournamentPaymentSettingsFromRow(row) : null;
}

function buildPaymentInsertFields(
  paymentConfig: ReturnType<typeof tournamentPaymentSettingsFromRow> | null,
  input: {
    utrNumber?: string | null;
    paymentScreenshotUrl?: string | null;
    paymentScreenshotPublicId?: string | null;
    markPaymentCompleted?: boolean;
  },
  mode: "organizer" | "public",
) {
  const enabled = paymentConfig?.enableRegistrationPayment ?? false;
  if (!enabled) {
    return {
      registrationPaymentStatus: null as string | null,
      utrNumber: null as string | null,
      paymentScreenshotUrl: null as string | null,
      paymentScreenshotPublicId: null as string | null,
      paymentSubmittedAt: null as Date | null,
    };
  }

  const status =
    mode === "organizer"
      ? resolveOrganizerPaymentStatus(true, input.markPaymentCompleted)
      : resolvePublicPaymentStatus(true);

  return {
    registrationPaymentStatus: status,
    utrNumber: input.utrNumber?.trim() || null,
    paymentScreenshotUrl: input.paymentScreenshotUrl?.trim() || null,
    paymentScreenshotPublicId: input.paymentScreenshotPublicId?.trim() || null,
    paymentSubmittedAt: new Date(),
  };
}

const playerToJson = privatePlayerSerializer;
const playerToPublicJson = publicPlayerSerializer;

const cloudinaryImageUrl = z
  .string()
  .optional()
  .refine(
    (v) => !v || v.startsWith("https://"),
    "Image URL must be a valid HTTPS URL",
  );

const PLAYER_TAG_VALUES = ["captain", "vice_captain", "owner", "co_owner", "booster", "icon", "star_player"] as const;
const jerseySizeSchema = z.enum(JERSEY_SIZE_VALUES);
const lowerSizeSchema = z.enum(LOWER_SIZE_VALUES);

const playerSpecificationInputSchema = z.object({
  specGroupId: z.number().int().positive(),
  value: z.string().min(1),
});

const playerInputSchema = z.object({
  serialNo: z.number().int().positive().optional(),
  categoryId: z.number().int().nullable().optional(),
  teamId: z.number().int().nullable().optional(),
  name: z.string().min(1),
  city: z.string().optional(),
  role: z.string().optional(),
  canBat: z.boolean().nullable().optional(),
  canBowl: z.boolean().nullable().optional(),
  canKeep: z.boolean().nullable().optional(),
  battingHand: z.string().nullable().optional(),
  battingSpecialization: z.string().nullable().optional(),
  bowlingArm: z.string().nullable().optional(),
  bowlingSpecialization: z.string().nullable().optional(),
  battingStyle: z.string().optional(),
  bowlingStyle: z.string().optional(),
  specialization: z.string().optional(),
  age: z.number().int().optional(),
  gender: playerGenderSchema.nullable().optional(),
  photoUrl: cloudinaryImageUrl,
  photoPublicId: z.string().optional().nullable(),
  basePrice: z.number().int().optional(),
  selectedBidValue: z.number().int().optional(),
  jerseyNumber: z.string().optional(),
  jerseySize: jerseySizeSchema.optional(),
  lowerSize: lowerSizeSchema.optional(),
  achievements: z.string().optional(),
  mobileNumber: z.string().min(1, "Mobile number is required for communication features"),
  email: z.string().optional(),
  cricheroUrl: z.string().optional(),
  availabilityDates: z.string().optional(),
  retainedPrice: z.number().int().optional(),
  status: z.string().optional(),
  whatsappConsent: z.boolean().optional(),
  playerTag: z.enum(PLAYER_TAG_VALUES).nullable().optional(),
  playerTagTeamId: z.number().int().nullable().optional(),
  isNonPlayingMember: z.boolean().optional(),
  utrNumber: z.string().optional(),
  paymentScreenshotUrl: cloudinaryImageUrl,
  paymentScreenshotPublicId: z.string().optional().nullable(),
  markPaymentCompleted: z.boolean().optional(),
  registrationDeclarationAccepted: z.boolean().optional(),
  specifications: z.array(playerSpecificationInputSchema).optional(),
  customAnswers: z.record(z.string(), z.unknown()).optional(),
});

router.get("/tournaments/:tournamentId/players", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const isOrganizer = await canAccessPrivateTournamentData(req, tid);
  const players = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tid))
    .orderBy(asc(playersTable.serialNo));
  const serialized = await serializePlayersWithSpecifications(players, isOrganizer ? "private" : "public");
  if (
    !isOrganizer &&
    !hasAuthorizedTournamentOwnerSession(req, tid) &&
    !hasAuthorizedTournamentDisplaySession(req, tid)
  ) {
    const [tournament] = await db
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
      .where(eq(tournamentsTable.id, tid));
    if (tournament && isAuctionEnabled(tournament) && !isTournamentAuctionPubliclyVisible(tournament)) {
      res.json(sanitizePreActivationPublicPlayers(serialized));
      return;
    }
  }
  res.json(serialized);
});

router.post("/tournaments/:tournamentId/players", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const parsed = playerInputSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input", details: parsed.error.issues }); return; }
  const d = parsed.data;

  const mobileParsed = parseIndianMobile(d.mobileNumber);
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }
  const mobileNumber = mobileParsed.normalized;

  const emailParsed = parseOptionalEmail(d.email);
  if (!emailParsed.ok) {
    res.status(400).json({ error: emailParsed.error, field: "email" });
    return;
  }

  const trimmedName = d.name.trim();
  if (!trimmedName) {
    res.status(400).json({ error: "Player name is required.", field: "name" });
    return;
  }

  // Players in the same tournament are deduplicated by normalized mobile number,
  // never by name (different people can share the same name).
  const dupMobile = await findDuplicatePlayerMobile(tid, mobileNumber);
  if (dupMobile) {
    res.status(400).json({
      error: `Mobile number ${mobileNumber} is already registered for player "${dupMobile.name}" in this tournament.`,
      field: "mobileNumber",
      code: "DUPLICATE_MOBILE",
    });
    return;
  }

  // Block organizer from registering their own mobile as a player
  const orgAccountId = req.jwtUser?.organizerAccountId;
  if (orgAccountId) {
    const [org] = await db.select({ mobile: organizersTable.mobile }).from(organizersTable).where(eq(organizersTable.id, orgAccountId));
    if (org?.mobile && mobilesMatch(org.mobile, mobileNumber)) {
      res.status(400).json({ error: "You cannot register the organizer's own mobile number as a player.", field: "mobileNumber" }); return;
    }
  }

  if (d.teamId != null) {
    const teamCheck = await validateTeamBelongsToTournament(tid, d.teamId);
    if (!teamCheck.ok) {
      res.status(teamCheck.status).json({ error: teamCheck.error });
      return;
    }
  }

  if (!await rejectInvalidCategory(res, tid, d.categoryId)) return;

  const paymentConfig = await fetchTournamentPaymentConfig(tid);
  const paymentFields = buildPaymentInsertFields(paymentConfig, d, "organizer");

  const bidConfig = await fetchTournamentBidConfig(tid);
  if (!bidConfig) { res.status(404).json({ error: "Not found" }); return; }
  const scoringMode = resolveEffectivePlayerRegistrationMode(
    bidConfig.playerRegistrationMode,
    bidConfig.auctionEnabled,
  ) === "scoring";
  const bidResolved = scoringMode
    ? resolvePublicRegistrationBidFields("scoring", bidConfig, {})
    : resolvePlayerBidFields(bidConfig, d);
  if (!bidResolved.ok) {
    res.status(400).json({ error: bidResolved.error, field: bidResolved.field });
    return;
  }

  const legacySpecFields = await resolveLegacyFieldsForInsert(tid, d.role, d);

  const playerStatus = (scoringMode
    ? coerceScoringModePlayerStatus(d.status, "available")
    : (d.status ?? "available")) as "available" | "sold" | "unsold" | "retained";
  if (!scoringMode && playerStatus === "retained" && !d.teamId) {
    res.status(400).json({ error: "A retained player must be assigned to a team" });
    return;
  }
  const retainedPrice = scoringMode
    ? null
    : playerStatus === "retained"
      ? resolveRetainedPriceForSave(d.retainedPrice, bidResolved.fields.basePrice)
      : (d.retainedPrice ?? null);
  if (!scoringMode && playerStatus === "retained" && retainedPrice == null) {
    res.status(400).json({ error: "A retained player must have a retained price or base price" });
    return;
  }

  let targetSerialNo: number;
  if (d.serialNo !== undefined && d.serialNo !== null) {
    const [dupSerial] = await db
      .select({ id: playersTable.id, name: playersTable.name })
      .from(playersTable)
      .where(
        and(
          eq(playersTable.tournamentId, tid),
          eq(playersTable.serialNo, d.serialNo),
        ),
      );
    if (dupSerial) {
      res.status(400).json({
        error: `Tournament Serial #${d.serialNo} is already assigned to "${dupSerial.name}".`,
        field: "serialNo",
      });
      return;
    }
    targetSerialNo = d.serialNo;
  } else {
    targetSerialNo = await allocateNextPlayerSerialNo(tid);
  }

  const [tRowForCustom] = await db
    .select({ registrationFieldsJson: tournamentsTable.registrationFieldsJson })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  const customQuestionsForCreate = parseRegistrationFieldsConfig(tRowForCustom?.registrationFieldsJson).customQuestions ?? [];
  const customValForCreate = validateCustomAnswers(customQuestionsForCreate, d.customAnswers, { pruneUnknown: true });
  if (!customValForCreate.ok) {
    res.status(400).json({ error: customValForCreate.error, field: customValForCreate.field });
    return;
  }

  const hasConsent = d.whatsappConsent !== false;

  const [player] = await db
    .insert(playersTable)
    .values({
      tournamentId: tid,
      serialNo: targetSerialNo,
      customAnswersJson: customValForCreate.sanitizedAnswers,
      categoryId: d.categoryId ?? null,
      name: trimmedName,
      city: d.city ?? null,
      role: d.role ?? null,
      canBat: d.canBat ?? null,
      canBowl: d.canBowl ?? null,
      canKeep: d.canKeep ?? null,
      battingHand: d.battingHand ?? null,
      battingSpecialization: d.battingSpecialization ?? null,
      bowlingArm: d.bowlingArm ?? null,
      bowlingSpecialization: d.bowlingSpecialization ?? null,
      battingStyle: d.battingHand ?? legacySpecFields.battingStyle,
      bowlingStyle: d.bowlingStyle ?? legacySpecFields.bowlingStyle,
      specialization: d.battingSpecialization ?? d.bowlingSpecialization ?? legacySpecFields.specialization,
      age: d.age ?? null,
      gender: d.gender ?? null,
      photoUrl: d.photoUrl ?? null,
      photoPublicId: d.photoPublicId ?? null,
      basePrice: bidResolved.fields.basePrice,
      selectedBidValue: bidResolved.fields.selectedBidValue,
      bidValueSource: bidResolved.fields.bidValueSource,
      jerseyNumber: d.jerseyNumber ?? null,
      jerseySize: d.jerseySize ?? null,
      lowerSize: d.lowerSize ?? null,
      achievements: d.achievements ?? null,
      mobileNumber,
      email: emailParsed.email,
      cricheroUrl: d.cricheroUrl ?? null,
      availabilityDates: d.availabilityDates ?? null,
      retainedPrice,
      teamId: d.teamId ?? null,
      status: playerStatus,
      playerTag: (d.playerTag ?? null) as string | null,
      playerTagTeamId: d.playerTagTeamId ?? null,
      isNonPlayingMember: d.isNonPlayingMember ?? false,
      whatsappConsent: hasConsent,
      whatsappConsentAt: hasConsent ? new Date() : null,
      whatsappConsentMethod: hasConsent ? "organizer_declaration" : null,
      ...paymentFields,
    })
    .returning();

  if (hasConsent && mobileNumber) {
    await recordConsentGranted({
      recipientType: "player",
      recipientId: player.id,
      mobile: mobileNumber,
      tournamentId: tid,
      noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
      consentScope: "tournament_operational",
      source: "organizer_portal",
    });
  }

  // If newly retained, sync team.purseUsed
  if (player.status === "retained" && player.teamId) {
    await recalcTeamPurseUsed(tid, player.teamId);
  }

  auditLog(req, {
    category: "player",
    action: "player.created",
    summary: `Player "${player.name}" added`,
    tournamentId: tid,
    playerId: player.id,
    resource: { type: "player", id: player.id },
    after: snapshotPlayer(player),
  });

  syncAuctionPlayerToMasterAsync(player.id, tid);

  // Sports / manual create with a team must also write PTA — otherwise the franchise
  // never appears on master-teams / match Home–Away pickers until a later update/handoff.
  // teamId is enough (sold/retained or direct assign); handoff uses the same rule.
  if (player.teamId != null) {
    onAuctionPlayerRosterChangedAsync(
      player,
      null,
      tid,
      scoringMode ? "transfer" : undefined,
    );
  }

  await persistPlayerSpecificationsDualWrite(tid, player.id, player.role, d);

  afterPlayerDataChanged(tid, req.log);
  res.status(201).json(await serializePlayerWithSpecifications(player, "private"));
});

router.get("/tournaments/:tournamentId/registration-status", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const status = await computeRegistrationStatus(tid);
  if (!status) { res.status(404).json({ error: "Not found" }); return; }
  res.json(status);
});

function extractVerifiedPlayerUpdateClaims(
  req: Request,
  tid: number,
  playerId: number,
  mobileNumber: string,
): boolean {
  const rawToken =
    typeof req.body?.playerUpdateToken === "string"
      ? req.body.playerUpdateToken
      : typeof req.headers["x-player-update-token"] === "string"
        ? req.headers["x-player-update-token"]
        : null;
  if (!rawToken) return false;
  const claims = verifyPlayerSelfUpdateJwt(rawToken);
  if (!claims) return false;
  return (
    claims.purpose === "player_self_update" &&
    claims.tournamentId === tid &&
    claims.playerId === playerId &&
    claims.mobileNumber === mobileNumber
  );
}

async function handleRegisterLookup(tid: number, mobileRaw: string, req: Request, res: Response) {
  const mobileParsed = parseIndianMobile(mobileRaw);
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }

  const dup = await findDuplicatePlayerMobile(tid, mobileParsed.normalized);
  if (!dup) {
    res.json({ registered: false });
    return;
  }

  const isOrganizer = await canAccessPrivateTournamentData(req, tid);
  const isVerifiedOwner = extractVerifiedPlayerUpdateClaims(req, tid, dup.id, mobileParsed.normalized);
  if (!isOrganizer && !isVerifiedOwner) {
    const memberAuth = await resolveAuthenticatedMember(req);
    const isMemberOwner = Boolean(memberAuth?.member.primaryMobile && memberAuth.member.primaryMobile === mobileParsed.normalized);
    if (!isMemberOwner) {
      res.json({
        registered: true,
        verificationRequired: true,
      });
      return;
    }
  }

  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, dup.id), eq(playersTable.tournamentId, tid)));
  if (!player) {
    res.json({ registered: false });
    return;
  }

  const serialized = await serializePlayerWithSpecifications(player, "public");
  res.json({
    registered: true,
    verificationRequired: false,
    player: {
      ...serialized,
      mobileNumber: player.mobileNumber,
      email: player.email ?? null,
    },
  });
}

router.get("/register/:code/context", async (req, res) => {
  const tournament = await loadTournamentByRegistrationCode(req.params.code);
  if (!tournament) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }

  const status = await computeRegistrationStatus(tournament.id);
  if (!status) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }

  const platformDefaults = await getPlatformDefaultAudioCached();
  res.json({
    tournament: publicTournamentSerializer(tournament, { platformDefaults }),
    registration: status,
  });
});

router.get("/register/:code/lookup", async (req, res) => {
  const tid = await findTournamentIdByRegistrationCode(req.params.code);
  if (!tid) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }

  const mobileRaw = String(req.query.mobile || "").trim();
  await handleRegisterLookup(tid, mobileRaw, req, res);
});

router.post("/register/:code/otp/send", otpSendLimiter, async (req, res) => {
  const tid = await findTournamentIdByRegistrationCode(String(req.params.code));
  if (!tid) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }

  const mobileParsed = parseIndianMobile(String(req.body?.mobileNumber || ""));
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }

  const dup = await findDuplicatePlayerMobile(tid, mobileParsed.normalized);
  if (!dup) {
    res.status(404).json({ error: "No registration found for this mobile number in this tournament." });
    return;
  }

  const result = await bulkSmsOtpSend(mobileParsed.normalized, `player_self_update:${tid}`);
  if (!result.success) {
    res.status(503).json({ error: result.error ?? "Unable to send OTP right now. Please try again in a moment." });
    return;
  }

  res.json({ ok: true });
});

router.post("/register/:code/otp/resend", otpSendLimiter, async (req, res) => {
  const tid = await findTournamentIdByRegistrationCode(String(req.params.code));
  if (!tid) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }

  const mobileParsed = parseIndianMobile(String(req.body?.mobileNumber || ""));
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }

  const dup = await findDuplicatePlayerMobile(tid, mobileParsed.normalized);
  if (!dup) {
    res.status(404).json({ error: "No registration found for this mobile number in this tournament." });
    return;
  }

  const result = await bulkSmsOtpResend(mobileParsed.normalized, `player_self_update:${tid}`);
  if (!result.success) {
    res.status(503).json({ error: result.error ?? "Unable to resend OTP right now. Please try again in a moment." });
    return;
  }

  res.json({ ok: true });
});

router.post("/register/:code/otp/verify", otpVerifyLimiter, async (req, res) => {
  const tid = await findTournamentIdByRegistrationCode(String(req.params.code));
  if (!tid) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }

  const schema = z.object({
    mobileNumber: z.string().min(1),
    otp: z.string().length(6).regex(/^\d{6}$/, "OTP must be 6 digits"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "OTP must be 6 digits" });
    return;
  }

  const mobileParsed = parseIndianMobile(parsed.data.mobileNumber);
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }

  const dup = await findDuplicatePlayerMobile(tid, mobileParsed.normalized);
  if (!dup) {
    res.status(404).json({ error: "No registration found for this mobile number in this tournament." });
    return;
  }

  const otpResult = await bulkSmsOtpVerify(
    mobileParsed.normalized,
    parsed.data.otp,
    `player_self_update:${tid}`,
  );
  if (!otpResult.success) {
    res.status(400).json({ error: otpResult.error ?? "Invalid or expired OTP" });
    return;
  }

  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, dup.id), eq(playersTable.tournamentId, tid)));
  if (!player) {
    res.status(404).json({ error: "Player registration not found." });
    return;
  }

  const playerUpdateToken = signPlayerSelfUpdateJwt({
    tournamentId: tid,
    playerId: player.id,
    mobileNumber: mobileParsed.normalized,
  });

  const serialized = await serializePlayerWithSpecifications(player, "public");
  res.json({
    ok: true,
    playerUpdateToken,
    player: {
      ...serialized,
      mobileNumber: player.mobileNumber,
      email: player.email ?? null,
      utrNumber: player.utrNumber ?? null,
      paymentScreenshotUrl: player.paymentScreenshotUrl ?? null,
      paymentScreenshotPublicId: player.paymentScreenshotPublicId ?? null,
      registrationPaymentStatus: player.registrationPaymentStatus ?? null,
      whatsappConsent: player.whatsappConsent ?? false,
      selectedBidValue: player.selectedBidValue ?? null,
      photoPublicId: player.photoPublicId ?? null,
      customAnswers: (player.customAnswersJson as Record<string, unknown> | null) ?? {},
    },
  });
});

router.get("/tournaments/:tournamentId/register/lookup", async (_req, res) => {
  res.status(410).json({
    error: "This registration URL is no longer valid. Use the link shared by your organizer (contains the tournament code).",
  });
});

router.post("/register/:code", async (req, res) => {
  const tid = await findTournamentIdByRegistrationCode(req.params.code);
  if (!tid) {
    res.status(404).json({ error: "Registration link not found" });
    return;
  }
  await handlePublicPlayerRegistration(req, res, tid);
});

router.post("/tournaments/:tournamentId/register", async (_req, res) => {
  res.status(410).json({
    error: "This registration URL is no longer valid. Use the link shared by your organizer (contains the tournament code).",
  });
});

async function handlePublicPlayerRegistration(req: Request, res: Response, tid: number) {
  const status = await computeRegistrationStatus(tid);
  if (!status) { res.status(404).json({ error: "Not found" }); return; }

  const parsed = playerInputSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input", details: parsed.error.issues }); return; }
  const visibility = status.registrationFieldVisibility
    ?? resolveRegistrationFieldVisibilityFromTournament(null);
  const sanitizedBody = sanitizeRegistrationInputByVisibility(parsed.data, visibility);
  const d = { ...parsed.data, ...sanitizedBody };

  const regConfig = status.registrationFields
    ?? parseRegistrationFieldsConfig((status as any).registrationFieldsJson);

  const fieldValidation = validatePlayerRegistrationRequirements(
    d,
    regConfig,
    {
      sportId: status.sport,
      hasMatchDates: Boolean(status.matchDates),
      isClosedUpdate: !status.open,
    },
  );
  if (!fieldValidation.ok) {
    res.status(400).json({ error: fieldValidation.error, field: fieldValidation.field });
    return;
  }

  const customAnswersValidation = validateCustomAnswers(status.customQuestions, d.customAnswers);
  if (!customAnswersValidation.ok) {
    res.status(400).json({ error: customAnswersValidation.error, field: customAnswersValidation.field });
    return;
  }

  const requiredSpecs = await validateRequiredRoleSpecifications(tid, d.role, d);
  if (!requiredSpecs.ok) {
    res.status(400).json({ error: requiredSpecs.error });
    return;
  }

  const mobileParsed = parseIndianMobile(d.mobileNumber);
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }
  const mobileNumber = mobileParsed.normalized;

  const emailParsed = parseOptionalEmail(d.email);
  if (!emailParsed.ok) {
    res.status(400).json({ error: emailParsed.error, field: "email" });
    return;
  }

  const scoring = isScoringPlayerRegistration(status.playerRegistrationMode);
  const categoryMode = parseRegistrationCategoryMode(status.registrationCategoryMode);

  const existingDup = await findDuplicatePlayerMobile(tid, mobileNumber);
  if (existingDup) {
    // SEC-2026-04: Existing player profiles must not be overwritten by unauthenticated
    // public callers based solely on a matching mobile number.
    // Allow either an authenticated tournament organizer or a player who verified mobile ownership via OTP.
    const isOrganizer = await canAccessPrivateTournamentData(req, tid);
    const memberAuth = await resolveAuthenticatedMember(req);
    const isMemberOwner = Boolean(memberAuth?.member.primaryMobile && memberAuth.member.primaryMobile === mobileNumber);
    const isVerifiedPlayerOwner = extractVerifiedPlayerUpdateClaims(req, tid, existingDup.id, mobileNumber) || isMemberOwner;
    if (!isOrganizer && !isVerifiedPlayerOwner) {
      res.status(409).json({
        error: "This mobile number is already registered in this tournament. Please verify with your Security PIN or OTP to update your details.",
        code: "PLAYER_ALREADY_REGISTERED",
        field: "mobileNumber",
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(playersTable)
      .where(and(eq(playersTable.id, existingDup.id), eq(playersTable.tournamentId, tid)));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const paymentConfig = !scoring && status.open ? await fetchTournamentPaymentConfig(tid) : null;
    const effectiveUtr = d.utrNumber?.trim() || existing.utrNumber || undefined;
    const effectiveScreenshotUrl = d.paymentScreenshotUrl?.trim() || existing.paymentScreenshotUrl || undefined;
    const effectiveScreenshotPublicId = d.paymentScreenshotPublicId?.trim() || existing.paymentScreenshotPublicId || undefined;

    if (
      status.open &&
      paymentConfig?.enableRegistrationPayment &&
      existing.registrationPaymentStatus !== "approved"
    ) {
      const method = paymentConfig.paymentVerificationMethod;
      if (!method) {
        res.status(400).json({ error: "Tournament payment settings are incomplete. Contact the organizer." });
        return;
      }
      const proofResult = validatePlayerPaymentProof(method as typeof PAYMENT_VERIFICATION_METHODS[number], {
        utrNumber: effectiveUtr,
        paymentScreenshotUrl: effectiveScreenshotUrl,
      });
      if (!proofResult.ok) {
        res.status(400).json({ error: proofResult.error, field: proofResult.field });
        return;
      }
    }

    const declarationRequired =
      status.open
      && status.enableRegistrationDeclaration === true
      && parseRegistrationDeclarationPoints(status.registrationDeclarationText).length > 0;
    if (declarationRequired && d.registrationDeclarationAccepted !== true) {
      res.status(400).json({
        error: "You must accept the registration declaration to continue.",
        field: "registrationDeclarationAccepted",
      });
      return;
    }

    const paymentFields = buildPaymentInsertFields(
      paymentConfig,
      {
        utrNumber: effectiveUtr,
        paymentScreenshotUrl: effectiveScreenshotUrl,
        paymentScreenshotPublicId: effectiveScreenshotPublicId,
      },
      "public",
    );

    // After registration closes: only photo + role/specs, and only while auction is in setup.
    if (!status.open) {
      if (!status.profileUpdatesAllowed) {
        res.status(403).json({
          error: scoring
            ? "Profile updates are locked. Contact your organiser."
            : "Profile updates are locked because the auction has started. Contact your organiser.",
          code: "PROFILE_UPDATES_LOCKED",
          ...status,
        });
        return;
      }

      const legacySpecFields = await resolveLegacyFieldsForInsert(tid, d.role, d);
      const updates = buildClosedPublicRegistrationProfileUpdates(
        {
          role: d.role,
          canBat: d.canBat,
          canBowl: d.canBowl,
          canKeep: d.canKeep,
          battingHand: d.battingHand,
          battingSpecialization: d.battingSpecialization,
          bowlingArm: d.bowlingArm,
          bowlingSpecialization: d.bowlingSpecialization,
          photoUrl: d.photoUrl,
          photoPublicId: d.photoPublicId,
        },
        legacySpecFields,
      );

      const imageChanges: ImageFieldChange[] = [{
        label: "photoUrl",
        previous: { url: existing.photoUrl, publicId: existing.photoPublicId },
        next: { url: d.photoUrl ?? null, publicId: d.photoPublicId ?? null },
      }];

      let player!: typeof playersTable.$inferSelect;
      await commitBatchCloudinaryImageWrites({
        changes: imageChanges,
        persist: async () => {
          const [updated] = await db
            .update(playersTable)
            .set(updates)
            .where(and(eq(playersTable.id, existing.id), eq(playersTable.tournamentId, tid)))
            .returning();
          if (!updated) throw new Error("PLAYER_NOT_FOUND");
          player = updated;
        },
        logger: req.log,
        context: {
          route: "players.publicRegistrationClosedUpdate",
          tournamentId: tid,
          playerId: existing.id,
        },
      });

      if (scoring) {
        const handoffOk = await completeScoringHandoffOrFail(res, player.id, tid, status.sport);
        if (!handoffOk) return;
      } else {
        syncAuctionPlayerToMasterAsync(player.id, tid);
      }
      await persistPlayerSpecificationsDualWrite(tid, player.id, player.role, d);

      auditLog(req, {
        category: "player",
        action: "player.self_updated_closed",
        summary: `Player "${player.name}" updated profile (closed registration)`,
        tournamentId: tid,
        playerId: player.id,
        resource: { type: "player", id: player.id },
        before: snapshotPlayer(existing),
        after: snapshotPlayer(player),
        ...(memberAuth ? { actor: { type: "player_member", id: memberAuth.member.id, label: memberAuth.member.displayName, sessionId: memberAuth.session.id } } : {}),
      });

      res.status(200).json({
        ...(await serializePlayerWithSpecifications(player, "public")),
        updated: true,
        closedRegistrationUpdate: true,
      });
      return;
    }

    const legacySpecFields = await resolveLegacyFieldsForInsert(tid, d.role, d);
    const categoryIdForUpdate = shouldAcceptPublicRegistrationCategoryId(
      parsePlayerRegistrationMode(status.playerRegistrationMode),
      categoryMode,
    )
      ? d.categoryId
      : undefined;
    const updates = {
      ...buildPublicRegistrationProfileUpdates(
        d,
        emailParsed.email,
        paymentConfig,
        paymentFields,
        existing,
      ),
      ...(d.canBat !== undefined ? { canBat: d.canBat } : {}),
      ...(d.canBowl !== undefined ? { canBowl: d.canBowl } : {}),
      ...(d.canKeep !== undefined ? { canKeep: d.canKeep } : {}),
      ...(d.battingHand !== undefined ? { battingHand: d.battingHand } : {}),
      ...(d.battingSpecialization !== undefined ? { battingSpecialization: d.battingSpecialization } : {}),
      ...(d.bowlingArm !== undefined ? { bowlingArm: d.bowlingArm } : {}),
      ...(d.bowlingSpecialization !== undefined ? { bowlingSpecialization: d.bowlingSpecialization } : {}),
      battingStyle: (d.battingHand !== undefined ? d.battingHand : null) ?? legacySpecFields.battingStyle,
      bowlingStyle: legacySpecFields.bowlingStyle,
      specialization:
        (d.battingSpecialization !== undefined ? d.battingSpecialization : null) ??
        (d.bowlingSpecialization !== undefined ? d.bowlingSpecialization : null) ??
        legacySpecFields.specialization,
      ...(categoryIdForUpdate !== undefined ? { categoryId: categoryIdForUpdate } : {}),
      customAnswersJson: customAnswersValidation.sanitizedAnswers,
    };

    const imageChanges: ImageFieldChange[] = [{
      label: "photoUrl",
      previous: { url: existing.photoUrl, publicId: existing.photoPublicId },
      next: { url: d.photoUrl ?? null, publicId: d.photoPublicId ?? null },
    }];
    if (
      paymentConfig?.enableRegistrationPayment
      && existing.registrationPaymentStatus !== "approved"
      && (d.paymentScreenshotUrl !== undefined || d.paymentScreenshotPublicId !== undefined)
    ) {
      imageChanges.push({
        label: "paymentScreenshotUrl",
        previous: {
          url: existing.paymentScreenshotUrl,
          publicId: existing.paymentScreenshotPublicId,
        },
        next: {
          url: d.paymentScreenshotUrl ?? null,
          publicId: d.paymentScreenshotPublicId ?? null,
        },
      });
    }

    let player!: typeof playersTable.$inferSelect;
    await commitBatchCloudinaryImageWrites({
      changes: imageChanges,
      persist: async () => {
        const [updated] = await db
          .update(playersTable)
          .set(updates)
          .where(and(eq(playersTable.id, existing.id), eq(playersTable.tournamentId, tid)))
          .returning();
        if (!updated) throw new Error("PLAYER_NOT_FOUND");
        player = updated;
      },
      logger: req.log,
      context: { route: "players.publicRegistrationUpdate", tournamentId: tid, playerId: existing.id },
    });

    let finalPlayer = player;
    let publicReRegistrationMeta: {
      requiresOrganizerApproval?: boolean;
      reinstated?: boolean;
      reinstateBlockedCode?: string;
    } = {};

    if (existing.status === "withdrawn") {
      const [tournamentRow] = await db
        .select({
          autoApproveWithdrawnReRegistration: tournamentsTable.autoApproveWithdrawnReRegistration,
        })
        .from(tournamentsTable)
        .where(eq(tournamentsTable.id, tid))
        .limit(1);

      const reinstateOutcome = await applyPublicWithdrawnReRegistration(
        tid,
        player,
        tournamentRow?.autoApproveWithdrawnReRegistration ?? false,
      );
      finalPlayer = reinstateOutcome.player;
      publicReRegistrationMeta = {
        requiresOrganizerApproval: reinstateOutcome.requiresOrganizerApproval,
        reinstated: reinstateOutcome.reinstated,
        ...(reinstateOutcome.reinstateBlockedCode
          ? { reinstateBlockedCode: reinstateOutcome.reinstateBlockedCode }
          : {}),
      };
    }

    if (d.whatsappConsent && mobileNumber && !existing.whatsappConsent) {
      await recordConsentGranted({
        recipientType: "player",
        recipientId: finalPlayer.id,
        mobile: mobileNumber,
        tournamentId: tid,
        noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
        consentScope: "tournament_operational",
        source: "profile_web",
      });
    } else if (d.whatsappConsent === false && mobileNumber && existing.whatsappConsent) {
      await recordConsentWithdrawal({
        mobile: mobileNumber,
        recipientType: "player",
        recipientId: finalPlayer.id,
        tournamentId: tid,
        reason: "PROFILE_UNCHECKED",
        source: "profile_web",
      });
    }

    if (scoring) {
      const handoffOk = await completeScoringHandoffOrFail(res, finalPlayer.id, tid, status.sport);
      if (!handoffOk) return;
    } else {
      syncAuctionPlayerToMasterAsync(finalPlayer.id, tid);
    }
    await persistPlayerSpecificationsDualWrite(tid, finalPlayer.id, finalPlayer.role, d);

    auditLog(req, {
      category: "player",
      action: "player.self_updated",
      summary: `Player "${finalPlayer.name}" updated registration profile`,
      tournamentId: tid,
      playerId: finalPlayer.id,
      resource: { type: "player", id: finalPlayer.id },
      before: snapshotPlayer(existing),
      after: snapshotPlayer(finalPlayer),
      ...(memberAuth ? { actor: { type: "player_member", id: memberAuth.member.id, label: memberAuth.member.displayName, sessionId: memberAuth.session.id } } : {}),
    });

    res.status(200).json({
      ...(await serializePlayerWithSpecifications(finalPlayer, "public")),
      updated: true,
      ...publicReRegistrationMeta,
    });
    return;
  }

  if (!status.open) { res.status(403).json(status); return; }

  const isOrganizerForNew = await canAccessPrivateTournamentData(req, tid);
  const memberAuthForNew = await resolveAuthenticatedMember(req);
  let verifiedGlobalPlayerId: string | null = null;

  if (!isOrganizerForNew) {
    if (memberAuthForNew?.member.primaryMobile === mobileNumber) {
      const [gp] = await db
        .select({ id: globalPlayersTable.id })
        .from(globalPlayersTable)
        .where(eq(globalPlayersTable.ownerMemberId, memberAuthForNew.member.id))
        .limit(1);
      verifiedGlobalPlayerId = gp?.id ?? null;
    } else {
      const rawOtpChallenge = typeof req.body?.otpChallengeToken === "string" ? req.body.otpChallengeToken : "";
      const rawPin = typeof req.body?.pin === "string" ? req.body.pin : "";
      const challenge = rawOtpChallenge ? verifyPlayerOtpChallengeJwt(rawOtpChallenge, "player_signup") : null;
      if (!challenge || challenge.mobileNumber !== mobileNumber || !/^\d{4}$/.test(rawPin)) {
        res.status(401).json({
          error: "Mobile verification (OTP + 4-digit Security PIN, or existing PIN session) is required to register.",
          code: "MOBILE_VERIFICATION_REQUIRED",
        });
        return;
      }
      const identityOutcome = await createVerifiedNewPlayerIdentity({
        normalizedMobile: mobileNumber,
        name: d.name.trim() || d.name,
        city: d.city ?? null,
        age: d.age ?? null,
        gender: d.gender ?? null,
        email: emailParsed.email,
        photoUrl: d.photoUrl ?? null,
        photoPublicId: d.photoPublicId ?? null,
        sport: status.sport ?? "cricket",
        role: d.role ?? null,
        pin: rawPin,
        ipAddress: req.ip ?? null,
        userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
      });
      if (!identityOutcome.ok) {
        res.status(identityOutcome.status).json({ error: identityOutcome.error, code: identityOutcome.code });
        return;
      }
      verifiedGlobalPlayerId = identityOutcome.globalPlayer.id;
      setMemberSessionCookie(res, {
        memberId: identityOutcome.member.id,
        sessionId: identityOutcome.session.id,
      });
      auditLog(req, {
        category: "auth",
        action: "player_identity.created",
        summary: `New verified player identity ${identityOutcome.globalPlayer.id} created via registration`,
        tournamentId: tid,
        resource: { type: "global_player", id: identityOutcome.globalPlayer.id },
        actor: {
          type: "player_member",
          id: identityOutcome.member.id,
          label: identityOutcome.member.displayName,
          sessionId: identityOutcome.session.id,
        },
      });
    }
  }

  const paymentConfig = !scoring ? await fetchTournamentPaymentConfig(tid) : null;
  if (paymentConfig?.enableRegistrationPayment) {
    const method = paymentConfig.paymentVerificationMethod;
    if (!method) {
      res.status(400).json({ error: "Tournament payment settings are incomplete. Contact the organizer." });
      return;
    }
    const proofResult = validatePlayerPaymentProof(method as typeof PAYMENT_VERIFICATION_METHODS[number], {
      utrNumber: d.utrNumber,
      paymentScreenshotUrl: d.paymentScreenshotUrl,
    });
    if (!proofResult.ok) {
      res.status(400).json({ error: proofResult.error, field: proofResult.field });
      return;
    }
  }

  const paymentFields = buildPaymentInsertFields(paymentConfig, d, "public");

  const declarationRequired =
    status.enableRegistrationDeclaration === true
    && parseRegistrationDeclarationPoints(status.registrationDeclarationText).length > 0;
  if (declarationRequired && d.registrationDeclarationAccepted !== true) {
    res.status(400).json({
      error: "You must accept the registration declaration to continue.",
      field: "registrationDeclarationAccepted",
    });
    return;
  }

  const publicCategoryId = shouldAcceptPublicRegistrationCategoryId(
    parsePlayerRegistrationMode(status.playerRegistrationMode),
    categoryMode,
  )
    ? (d.categoryId ?? null)
    : null;
  if (!await rejectInvalidCategory(res, tid, publicCategoryId)) return;

  // Public registration must never self-assign a teamId (mass-assignment protection).
  const validatedTeamId: number | null = null;

  const bidConfig = await fetchTournamentBidConfig(tid);
  if (!bidConfig) { res.status(404).json({ error: "Not found" }); return; }
  const bidResolved = resolvePublicRegistrationBidFields(
    parsePlayerRegistrationMode(status.playerRegistrationMode),
    bidConfig,
    scoring ? {} : d,
  );
  if (!bidResolved.ok) {
    res.status(400).json({ error: bidResolved.error, field: bidResolved.field });
    return;
  }

  const publicLegacySpecFields = await resolveLegacyFieldsForInsert(tid, d.role, d);

  const [player] = await db
    .insert(playersTable)
    .values({
      tournamentId: tid,
      serialNo: await allocateNextPlayerSerialNo(tid),
      categoryId: publicCategoryId,
      teamId: validatedTeamId,
      name: d.name.trim() || d.name,
      city: d.city ?? null,
      role: d.role ?? null,
      canBat: d.canBat ?? null,
      canBowl: d.canBowl ?? null,
      canKeep: d.canKeep ?? null,
      battingHand: d.battingHand ?? null,
      battingSpecialization: d.battingSpecialization ?? null,
      bowlingArm: d.bowlingArm ?? null,
      bowlingSpecialization: d.bowlingSpecialization ?? null,
      battingStyle: d.battingHand ?? publicLegacySpecFields.battingStyle,
      bowlingStyle: publicLegacySpecFields.bowlingStyle,
      specialization: d.battingSpecialization ?? d.bowlingSpecialization ?? publicLegacySpecFields.specialization,
      age: d.age ?? null,
      gender: d.gender ?? null,
      photoUrl: d.photoUrl ?? null,
      photoPublicId: d.photoPublicId ?? null,
      basePrice: bidResolved.fields.basePrice,
      selectedBidValue: bidResolved.fields.selectedBidValue,
      bidValueSource: bidResolved.fields.bidValueSource,
      jerseyNumber: d.jerseyNumber ?? null,
      jerseySize: d.jerseySize ?? null,
      lowerSize: d.lowerSize ?? null,
      achievements: d.achievements ?? null,
      mobileNumber,
      email: emailParsed.email,
      cricheroUrl: d.cricheroUrl ?? null,
      availabilityDates: d.availabilityDates ?? null,
      retainedPrice: scoring ? null : (d.retainedPrice ?? null),
      status: "available" as const,
      whatsappConsent: d.whatsappConsent ?? false,
      whatsappConsentAt: d.whatsappConsent ? new Date() : null,
      whatsappConsentMethod: d.whatsappConsent ? "web_checkbox" : null,
      customAnswersJson: customAnswersValidation.sanitizedAnswers,
      ...paymentFields,
    })
    .returning();

  if (d.whatsappConsent && mobileNumber) {
    await recordConsentGranted({
      recipientType: "player",
      recipientId: player.id,
      mobile: mobileNumber,
      tournamentId: tid,
      noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
      consentScope: "tournament_operational",
      source: "registration_web",
    });
  }

  if (validatedTeamId != null) {
    onAuctionPlayerRosterChangedAsync(
      player,
      null,
      tid,
      scoring ? "transfer" : undefined,
    );
  }

  if (scoring) {
    const handoffOk = await completeScoringHandoffOrFail(
      res,
      player.id,
      tid,
      status.sport ?? bidConfig.sport,
    );
    if (!handoffOk) return;
  } else {
    syncAuctionPlayerToMasterAsync(player.id, tid);
  }
  await persistPlayerSpecificationsDualWrite(tid, player.id, player.role, d);

  const [tournamentInfo] = await db
    .select({
      name: tournamentsTable.name,
      logoUrl: tournamentsTable.logoUrl,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid))
    .limit(1);

  notifyAsync("PLAYER_REGISTERED", {
    playerId: player.id,
    playerName: player.name,
    email: emailParsed.email ?? "",
    photoUrl: player.photoUrl,
    tournamentId: tid,
    tournamentName: tournamentInfo?.name ?? "Tournament",
    tournamentLogoUrl: tournamentInfo?.logoUrl ?? null,
    paymentPending: paymentConfig?.enableRegistrationPayment === true,
  });

  afterPlayerDataChanged(tid, req.log);
  res.status(201).json({
    ...(await serializePlayerWithSpecifications(player, "public")),
    updated: false,
  });
}

router.post("/tournaments/:tournamentId/players/bulk", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const schema = z.object({
    players: z.array(playerInputSchema).min(1).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }

  const bidConfig = await fetchTournamentBidConfig(tid);
  if (!bidConfig) { res.status(404).json({ error: "Not found" }); return; }
  const isCricketTournament = (bidConfig.sport ?? "cricket") === "cricket";

  let created = 0;
  let failed = 0;
  const errors: string[] = [];
  const batchMobiles = new Set<string>();
  let nextSerial = await allocateNextPlayerSerialNo(tid);

  for (const pd of parsed.data.players) {
    try {
      const trimmedBulkName = pd.name.trim();
      if (!trimmedBulkName) {
        failed++;
        errors.push("Player name is required.");
        continue;
      }
      const bulkMobileParsed = parseIndianMobile(pd.mobileNumber);
      if (!bulkMobileParsed.ok) {
        failed++;
        errors.push(`${pd.name}: ${bulkMobileParsed.error}`);
        continue;
      }
      const bulkMobile = bulkMobileParsed.normalized;
      if (batchMobiles.has(bulkMobile)) {
        failed++;
        errors.push(`${pd.name}: Duplicate mobile number ${bulkMobile} in upload file.`);
        continue;
      }
      const bulkEmailParsed = parseOptionalEmail(pd.email);
      if (!bulkEmailParsed.ok) {
        failed++;
        errors.push(`${pd.name}: ${bulkEmailParsed.error}`);
        continue;
      }
      const dupMobile = await findDuplicatePlayerMobile(tid, bulkMobile);
      if (dupMobile) {
        failed++;
        errors.push(`${pd.name}: Mobile number ${bulkMobile} is already registered for player "${dupMobile.name}".`);
        continue;
      }
      const bidResolved = resolvePlayerBidFields(bidConfig, pd);
      if (!bidResolved.ok) {
        failed++;
        errors.push(`${pd.name}: ${bidResolved.error}`);
        continue;
      }
      if (pd.categoryId != null) {
        const catCheck = await validateCategoryBelongsToTournament(tid, pd.categoryId);
        if (!catCheck.ok) {
          failed++;
          errors.push(`${pd.name}: ${catCheck.error}`);
          continue;
        }
      }
      let validatedTeamId: number | null = null;
      if (pd.teamId != null) {
        const teamCheck = await validateTeamBelongsToTournament(tid, pd.teamId);
        if (!teamCheck.ok) {
          failed++;
          errors.push(`${pd.name}: ${teamCheck.error}`);
          continue;
        }
        validatedTeamId = pd.teamId;
      }
      const bulkLegacySpecFields = await resolveLegacyFieldsForInsert(tid, pd.role, pd);
      const bulkConsent = pd.whatsappConsent !== false;
      const [inserted] = await db.insert(playersTable).values({
        tournamentId: tid,
        serialNo: nextSerial++,
        categoryId: pd.categoryId ?? null,
        teamId: validatedTeamId,
        name: trimmedBulkName,
        city: pd.city ?? null,
        role: pd.role ?? null,
        battingStyle: bulkLegacySpecFields.battingStyle,
        bowlingStyle: bulkLegacySpecFields.bowlingStyle,
        specialization: bulkLegacySpecFields.specialization,
        age: pd.age ?? null,
        gender: pd.gender ?? null,
        photoUrl: pd.photoUrl ?? null,
        basePrice: bidResolved.fields.basePrice,
        selectedBidValue: bidResolved.fields.selectedBidValue,
        bidValueSource: bidResolved.fields.bidValueSource,
        jerseyNumber: pd.jerseyNumber ?? null,
        jerseySize: pd.jerseySize ?? null,
        lowerSize: pd.lowerSize ?? null,
        achievements: pd.achievements ?? null,
        mobileNumber: bulkMobile,
        email: bulkEmailParsed.email,
        cricheroUrl: isCricketTournament ? (pd.cricheroUrl ?? null) : null,
        availabilityDates: pd.availabilityDates ?? null,
        retainedPrice: pd.retainedPrice ?? null,
        status: (pd.status ?? "available") as "available" | "sold" | "unsold" | "retained",
        playerTag: pd.playerTag ?? null,
        playerTagTeamId: pd.playerTagTeamId ?? validatedTeamId ?? null,
        isNonPlayingMember: pd.isNonPlayingMember ?? false,
        whatsappConsent: bulkConsent,
        whatsappConsentAt: bulkConsent ? new Date() : null,
        whatsappConsentMethod: bulkConsent ? "organizer_declaration" : null,
      }).returning({ id: playersTable.id });
      if (inserted) {
        await persistPlayerSpecificationsDualWrite(tid, inserted.id, pd.role, pd);
        syncAuctionPlayerToMasterAsync(inserted.id, tid);
        if (pd.status === "retained" && validatedTeamId) {
          await recalcTeamPurseUsed(tid, validatedTeamId);
        }
        if (bulkConsent && bulkMobile) {
          await recordConsentGranted({
            recipientType: "player",
            recipientId: inserted.id,
            mobile: bulkMobile,
            tournamentId: tid,
            noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
            consentScope: "tournament_operational",
            source: "organizer_portal",
          });
        }
      }
      batchMobiles.add(bulkMobile);
      created++;
    } catch (err) {
      failed++;
      errors.push(`${pd.name}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  if (created > 0) afterPlayerDataChanged(tid, req.log);
  res.json({ created, failed, errors });
});

router.get("/tournaments/:tournamentId/players/template", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db
    .select({
      id: tournamentsTable.id,
      name: tournamentsTable.name,
      sport: tournamentsTable.sport,
      minBid: tournamentsTable.minBid,
      auctionUnit: tournamentsTable.auctionUnit,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));

  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }

  const categories = await db
    .select({
      id: categoriesTable.id,
      name: categoriesTable.name,
      minBid: categoriesTable.minBid,
    })
    .from(categoriesTable)
    .where(eq(categoriesTable.tournamentId, tid))
    .orderBy(asc(categoriesTable.sortOrder), asc(categoriesTable.name));

  const teams = await db
    .select({
      id: teamsTable.id,
      name: teamsTable.name,
      shortCode: teamsTable.shortCode,
    })
    .from(teamsTable)
    .where(eq(teamsTable.tournamentId, tid))
    .orderBy(asc(teamsTable.name));

  const sportSlug = (tournament.sport || "cricket").toLowerCase();
  const [sport] = await db
    .select()
    .from(sportsTable)
    .where(and(eq(sportsTable.slug, sportSlug), eq(sportsTable.active, true)));

  let sportRoles: Array<{ id: number; roleName: string }> = [];
  if (sport) {
    sportRoles = await db
      .select({ id: sportRolesTable.id, roleName: sportRolesTable.roleName })
      .from(sportRolesTable)
      .where(and(eq(sportRolesTable.sportId, sport.id), eq(sportRolesTable.active, true)))
      .orderBy(sportRolesTable.displayOrder, sportRolesTable.roleName);
  }
  if (sportRoles.length === 0) {
    if (sportSlug === "cricket") {
      sportRoles = [
        { id: 1, roleName: "Batsman" },
        { id: 2, roleName: "Bowler" },
        { id: 3, roleName: "All Rounder" },
        { id: 4, roleName: "Wicket Keeper" },
      ];
    } else {
      sportRoles = [{ id: 0, roleName: "Player" }];
    }
  }

  const format = String(req.query.format || "xlsx").toLowerCase();
  const safeName = tournament.name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const templateTournament = {
    ...tournament,
    currency: tournament.auctionUnit === "rupee" ? "INR" : tournament.auctionUnit,
  };

  if (format === "csv") {
    const csvContent = buildPlayerTemplateCsv({
      tournament: templateTournament,
      categories,
      teams,
      sportRoles,
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="BidWar_Players_${safeName}.csv"`);
    res.send(csvContent);
    return;
  }

  const excelBuffer = await buildPlayerTemplateExcel({
    tournament: templateTournament,
    categories,
    teams,
    sportRoles,
  });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="BidWar_Players_Template_${safeName}.xlsx"`);
  res.send(excelBuffer);
});

router.get("/tournaments/:tournamentId/players/:playerId", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const isOrganizer = await canAccessPrivateTournamentData(req, tid);
  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));
  if (!player) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await serializePlayerWithSpecifications(player, isOrganizer ? "private" : "public"));
});

router.get("/tournaments/:tournamentId/players/:playerId/auction-history", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db
    .select({ id: tournamentsTable.id, organizerId: tournamentsTable.organizerId })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!tournament) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }

  const summary = await getPlayerAuctionPerformanceSummary({
    currentTournamentId: tid,
    playerId,
  });

  if (summary === null) {
    res.status(404).json({ error: "Player not found" });
    return;
  }

  res.json(summary);
});

router.get("/tournaments/:tournamentId/player-auction-history", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const mobile = req.query.mobile ? String(req.query.mobile).trim() : undefined;
  const globalPlayerId = req.query.globalPlayerId ? String(req.query.globalPlayerId).trim() : undefined;
  const playerIdParam = req.query.playerId ? parseInt(String(req.query.playerId)) : undefined;

  const summary = await getPlayerAuctionPerformanceSummary({
    currentTournamentId: tid,
    playerId: !isNaN(Number(playerIdParam)) ? playerIdParam : undefined,
    globalPlayerId,
    mobileNumber: mobile,
  });

  res.json(summary ?? {
    records: [],
    totalSoldAppearances: 0,
    bestSoldRecord: null,
    lastSoldRecord: null,
    hasTop5Badge: false,
    isBestTop5: false,
  });
});

router.patch("/tournaments/:tournamentId/players/:playerId", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const schema = z.object({
    serialNo: z.number().int().positive().nullable().optional(),
    categoryId: z.number().int().nullable().optional(),
    name: z.string().optional(),
    city: z.string().optional(),
    role: z.string().optional(),
    canBat: z.boolean().nullable().optional(),
    canBowl: z.boolean().nullable().optional(),
    canKeep: z.boolean().nullable().optional(),
    battingHand: z.string().nullable().optional(),
    battingSpecialization: z.string().nullable().optional(),
    bowlingArm: z.string().nullable().optional(),
    bowlingSpecialization: z.string().nullable().optional(),
    battingStyle: z.string().optional(),
    bowlingStyle: z.string().optional(),
    specialization: z.string().optional(),
    age: z.number().int().optional(),
    gender: playerGenderSchema.nullable().optional(),
    photoUrl: cloudinaryImageUrl,
    photoPublicId: z.string().optional().nullable(),
    basePrice: z.number().int().optional(),
    selectedBidValue: z.number().int().nullable().optional(),
    jerseyNumber: z.string().optional(),
    jerseySize: jerseySizeSchema.nullable().optional(),
    lowerSize: lowerSizeSchema.nullable().optional(),
    achievements: z.string().optional(),
    mobileNumber: z.string().min(1).optional(),
    email: z.string().optional(),
    cricheroUrl: z.string().optional(),
    availabilityDates: z.string().optional(),
    retainedPrice: z.number().int().nullable().optional(),
    soldPrice: z.number().int().nullable().optional(),
    status: z.string().optional(),
    teamId: z.number().int().nullable().optional(),
    playerTag: z.enum(PLAYER_TAG_VALUES).nullable().optional(),
    playerTagTeamId: z.number().int().nullable().optional(),
    isNonPlayingMember: z.boolean().optional(),
    whatsappConsent: z.boolean().optional(),
    reason: z.string().optional(),
    registrationPaymentStatus: z.enum(REGISTRATION_PAYMENT_STATUSES).optional(),
    specifications: z.array(playerSpecificationInputSchema).optional(),
    customAnswers: z.record(z.string(), z.unknown()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }
  const d = parsed.data;

  const [existing] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }

  const bidConfig = await fetchTournamentBidConfig(tid);
  if (!bidConfig) { res.status(404).json({ error: "Not found" }); return; }
  const scoringMode = resolveEffectivePlayerRegistrationMode(
    bidConfig.playerRegistrationMode,
    bidConfig.auctionEnabled,
  ) === "scoring";

  if (
    !scoringMode
    && (d.basePrice !== undefined || d.selectedBidValue !== undefined)
    && !canEditPlayerBidValue(bidConfig.status)
  ) {
    res.status(409).json({ error: "Bid value cannot be changed after the auction has started." });
    return;
  }

  let normalizedMobile: string | undefined;
  if (d.mobileNumber !== undefined) {
    const mobileParsed = parseIndianMobile(d.mobileNumber);
    if (!mobileParsed.ok) {
      res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
      return;
    }
    normalizedMobile = mobileParsed.normalized;
    const dupMobile = await findDuplicatePlayerMobile(tid, normalizedMobile, playerId);
    if (dupMobile) {
      res.status(400).json({
        error: `Mobile number ${normalizedMobile} is already registered for player "${dupMobile.name}" in this tournament.`,
        field: "mobileNumber",
      });
      return;
    }
  }

  let normalizedEmail: string | null | undefined;
  if (d.email !== undefined) {
    const emailParsed = parseOptionalEmail(d.email);
    if (!emailParsed.ok) {
      res.status(400).json({ error: emailParsed.error, field: "email" });
      return;
    }
    normalizedEmail = emailParsed.email;
  }

  if (d.status !== undefined && d.status === "withdrawn") {
    res.status(400).json({
      error: "Use the withdraw endpoint to mark a player as withdrawn.",
      code: "USE_WITHDRAW_ENDPOINT",
    });
    return;
  }

  if (d.categoryId !== undefined && d.categoryId != null) {
    if (!await rejectInvalidCategory(res, tid, d.categoryId)) return;
  }

  // Validate: retained status requires a team + price
  const newStatus = scoringMode
    ? coerceScoringModePlayerStatus(d.status, existing.status)
    : (d.status ?? existing.status);
  const newTeamId = d.teamId !== undefined ? d.teamId : existing.teamId;
  if (!scoringMode && newStatus === "retained") {
    if (!newTeamId) { res.status(400).json({ error: "A retained player must be assigned to a team" }); return; }
  }
  if (newTeamId != null) {
    const teamCheck = await validateTeamBelongsToTournament(tid, newTeamId);
    if (!teamCheck.ok) {
      res.status(teamCheck.status).json({ error: teamCheck.error });
      return;
    }
  }

  const updates: Record<string, unknown> = {};
  const imageChanges: ImageFieldChange[] = [];
  if (d.categoryId !== undefined) updates.categoryId = d.categoryId;
  if (d.name !== undefined) {
    const trimmedName = d.name.trim();
    if (!trimmedName) {
      res.status(400).json({ error: "Player name cannot be empty.", field: "name" });
      return;
    }
    updates.name = trimmedName;
  }
  if (d.city !== undefined) updates.city = d.city;
  if (d.role !== undefined) updates.role = d.role;
  if (d.battingStyle !== undefined) updates.battingStyle = d.battingStyle;
  if (d.bowlingStyle !== undefined) updates.bowlingStyle = d.bowlingStyle;
  if (d.specialization !== undefined) updates.specialization = d.specialization;

  const specFieldsChanged =
    d.battingStyle !== undefined
    || d.bowlingStyle !== undefined
    || d.specialization !== undefined
    || d.specifications !== undefined
    || d.role !== undefined;

  if (specFieldsChanged) {
    const legacySpecFields = await resolveLegacyFieldsForInsert(tid, d.role ?? existing.role, {
      battingStyle: d.battingStyle ?? existing.battingStyle,
      bowlingStyle: d.bowlingStyle ?? existing.bowlingStyle,
      specialization: d.specialization ?? existing.specialization,
      specifications: d.specifications,
    });
    updates.battingStyle = d.battingHand !== undefined ? d.battingHand : legacySpecFields.battingStyle;
    updates.bowlingStyle = legacySpecFields.bowlingStyle;
    updates.specialization =
      d.battingSpecialization !== undefined
        ? d.battingSpecialization
        : d.bowlingSpecialization !== undefined
          ? d.bowlingSpecialization
          : legacySpecFields.specialization;
  }
  if (d.canBat !== undefined) updates.canBat = d.canBat;
  if (d.canBowl !== undefined) updates.canBowl = d.canBowl;
  if (d.canKeep !== undefined) updates.canKeep = d.canKeep;
  if (d.battingHand !== undefined) {
    updates.battingHand = d.battingHand;
    if (updates.battingStyle === undefined) updates.battingStyle = d.battingHand;
  }
  if (d.battingSpecialization !== undefined) {
    updates.battingSpecialization = d.battingSpecialization;
  }
  if (d.bowlingArm !== undefined) updates.bowlingArm = d.bowlingArm;
  if (d.bowlingSpecialization !== undefined) {
    updates.bowlingSpecialization = d.bowlingSpecialization;
  }

  if (d.age !== undefined) updates.age = d.age;
  if (d.gender !== undefined) updates.gender = d.gender;
  queueImageFieldChange(imageChanges, updates, {
    label: "photoUrl",
    urlKey: "photoUrl",
    publicIdKey: "photoPublicId",
    existing: { url: existing.photoUrl, publicId: existing.photoPublicId },
    nextUrl: d.photoUrl,
    nextPublicId: d.photoPublicId,
  });

  if (!scoringMode && (d.selectedBidValue !== undefined || d.basePrice !== undefined)) {
    const bidResolved = resolvePlayerBidFields(bidConfig, {
      basePrice: d.basePrice ?? existing.basePrice,
      selectedBidValue: d.selectedBidValue ?? undefined,
    });
    if (!bidResolved.ok) {
      res.status(400).json({ error: bidResolved.error, field: bidResolved.field });
      return;
    }
    updates.basePrice = bidResolved.fields.basePrice;
    updates.selectedBidValue = bidResolved.fields.selectedBidValue;
    updates.bidValueSource = bidResolved.fields.bidValueSource;
  }

  if (d.serialNo !== undefined && d.serialNo !== null && d.serialNo !== existing.serialNo) {
    const [dupSerial] = await db
      .select({ id: playersTable.id, name: playersTable.name })
      .from(playersTable)
      .where(
        and(
          eq(playersTable.tournamentId, tid),
          eq(playersTable.serialNo, d.serialNo),
          ne(playersTable.id, playerId),
        ),
      );
    if (dupSerial) {
      res.status(400).json({
        error: `Tournament Serial #${d.serialNo} is already assigned to "${dupSerial.name}".`,
        field: "serialNo",
      });
      return;
    }
    updates.serialNo = d.serialNo;
  }

  if (d.jerseyNumber !== undefined) updates.jerseyNumber = d.jerseyNumber;
  if (d.jerseySize !== undefined) updates.jerseySize = d.jerseySize;
  if (d.lowerSize !== undefined) updates.lowerSize = d.lowerSize;
  if (d.achievements !== undefined) updates.achievements = d.achievements;
  if (normalizedMobile !== undefined) {
    if (existing.mobileNumber && normalizedMobile !== existing.mobileNumber) {
      await handlePhoneNumberChange({
        entityType: "player",
        entityId: playerId,
        oldMobile: existing.mobileNumber,
        newMobile: normalizedMobile,
        tournamentId: tid,
      });
      updates.whatsappConsent = false;
      updates.whatsappConsentAt = null;
      updates.whatsappConsentMethod = null;
    }
    updates.mobileNumber = normalizedMobile;
  }
  if (d.whatsappConsent !== undefined) {
    const targetMobile = normalizedMobile ?? existing.mobileNumber;
    if (d.whatsappConsent && !existing.whatsappConsent && targetMobile) {
      await recordConsentGranted({
        recipientType: "player",
        recipientId: playerId,
        mobile: targetMobile,
        tournamentId: tid,
        noticeVersion: CURRENT_CONSENT_NOTICE_VERSION,
        consentScope: "tournament_operational",
        source: "organizer_portal",
      });
      updates.whatsappConsent = true;
      updates.whatsappConsentAt = new Date();
      updates.whatsappConsentMethod = "organizer_declaration";
    } else if (!d.whatsappConsent && existing.whatsappConsent && targetMobile) {
      await recordConsentWithdrawal({
        mobile: targetMobile,
        recipientType: "player",
        recipientId: playerId,
        tournamentId: tid,
        reason: "ORGANIZER_MANUAL_WITHDRAWAL",
        source: "organizer_portal",
      });
      updates.whatsappConsent = false;
      updates.whatsappConsentAt = null;
      updates.whatsappConsentMethod = null;
    }
  }
  if (normalizedEmail !== undefined) updates.email = normalizedEmail;
  if (d.cricheroUrl !== undefined) updates.cricheroUrl = d.cricheroUrl;
  if (d.availabilityDates !== undefined) updates.availabilityDates = d.availabilityDates;
  if (d.retainedPrice !== undefined && !scoringMode) updates.retainedPrice = d.retainedPrice;
  if (scoringMode && (d.status !== undefined || d.teamId !== undefined)) {
    updates.status = coerceScoringModePlayerStatus(d.status, existing.status);
  } else if (d.status !== undefined) {
    updates.status = d.status;
  }
  if (d.teamId !== undefined) updates.teamId = d.teamId;
  if (d.playerTag !== undefined) updates.playerTag = d.playerTag;
  if (d.playerTagTeamId !== undefined) updates.playerTagTeamId = d.playerTagTeamId;
  if (d.isNonPlayingMember !== undefined) updates.isNonPlayingMember = d.isNonPlayingMember;
  if (d.customAnswers !== undefined) {
    const [tRow] = await db
      .select({ registrationFieldsJson: tournamentsTable.registrationFieldsJson })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tid));
    const customQuestions = parseRegistrationFieldsConfig(tRow?.registrationFieldsJson).customQuestions ?? [];
    const customVal = validateCustomAnswers(customQuestions, d.customAnswers, { pruneUnknown: true });
    if (!customVal.ok) {
      res.status(400).json({ error: customVal.error, field: customVal.field });
      return;
    }
    updates.customAnswersJson = customVal.sanitizedAnswers;
  }

  const finalStatus = (updates.status as string | undefined) ?? existing.status;
  const finalBasePrice = (updates.basePrice as number | undefined) ?? existing.basePrice;
  if (!scoringMode && finalStatus === "retained") {
    const explicitRetained = d.retainedPrice !== undefined
      ? d.retainedPrice
      : existing.retainedPrice;
    const becomingRetained = existing.status !== "retained";
    const missingRetainedPrice = explicitRetained == null || explicitRetained <= 0;
    if (becomingRetained || missingRetainedPrice || d.retainedPrice !== undefined) {
      const resolvedRetained = resolveRetainedPriceForSave(
        d.retainedPrice !== undefined ? d.retainedPrice : missingRetainedPrice ? undefined : explicitRetained,
        finalBasePrice,
      );
      if (resolvedRetained == null) {
        res.status(400).json({ error: "A retained player must have a retained price or base price" });
        return;
      }
      updates.retainedPrice = resolvedRetained;
    }
  } else if (!scoringMode && (existing.status === "retained" || existing.status === "sold")) {
    // Leaving roster — clear team assignment and acquisition prices.
    updates.teamId = null;
    if (existing.status === "retained") updates.retainedPrice = null;
    if (existing.status === "sold") updates.soldPrice = null;

    // FIX: When releasing a retained/sold player back to "available", also clear
    // the playerTag and playerTagTeamId if they link this player to the same team
    // they are being released from.  Without this, the manual-sell Conflict-of-Interest
    // check fires even after the organizer explicitly removed the retention, because
    // playerTag="owner" (or "co_owner") + playerTagTeamId still match the target team
    // and the mobile-number fallback may also still match.
    // Rule: only auto-clear when the tag's team exactly matches the team being vacated.
    const releasedFromTeamId = existing.teamId;
    if (
      releasedFromTeamId !== null &&
      releasedFromTeamId !== undefined &&
      (existing.playerTag === "owner" || existing.playerTag === "co_owner") &&
      existing.playerTagTeamId === releasedFromTeamId
    ) {
      updates.playerTag = null;
      updates.playerTagTeamId = null;
    }
  }

  if (d.registrationPaymentStatus !== undefined) {
    const paymentConfig = await fetchTournamentPaymentConfig(tid);
    if (!paymentConfig?.enableRegistrationPayment) {
      res.status(400).json({ error: "Registration payment is not enabled for this tournament." });
      return;
    }
    updates.registrationPaymentStatus = d.registrationPaymentStatus;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No valid fields to update" });
    return;
  }

  let player!: typeof playersTable.$inferSelect;
  const persistPlayerUpdate = async () => {
    const [updated] = await db
      .update(playersTable)
      .set(updates)
      .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)))
      .returning();
    if (!updated) throw new Error("PLAYER_NOT_FOUND");
    player = updated;
  };

  if (imageChanges.length > 0) {
    await commitBatchCloudinaryImageWrites({
      changes: imageChanges,
      persist: persistPlayerUpdate,
      logger: req.log,
      context: { route: "players.patch", tournamentId: tid, playerId },
    });
  } else {
    await persistPlayerUpdate();
  }

  if (normalizedEmail !== undefined) {
    void recoverJobsForPlayerEmailUpdate(playerId, player.email).catch(() => {});
  }

  // Recalc purseUsed for any team affected by a roster/purse change
  const purseAffectingStatus = (status: string) => status === "sold" || status === "retained";
  const teamsToRecalc = new Set<number>();
  if (existing.teamId) teamsToRecalc.add(existing.teamId);
  if (player.teamId) teamsToRecalc.add(player.teamId);
  const shouldRecalcPurse =
    purseAffectingStatus(existing.status)
    || purseAffectingStatus(player.status)
    || d.retainedPrice !== undefined
    || d.soldPrice !== undefined
    || d.teamId !== undefined
    || d.status !== undefined;
  if (shouldRecalcPurse) {
    for (const teamId of teamsToRecalc) {
      await recalcTeamPurseUsed(tid, teamId);
    }
  }

  const reasonResult = resolveAuditReasonWithDefault(
    req.body,
    defaultPlayerPatchReason(d, existing),
  );
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }
  let action = "player.updated";
  if (d.status === "retained" || (d.teamId !== undefined && d.retainedPrice !== undefined)) {
    action = "player.retained_set";
  }
  auditLog(req, {
    category: "player",
    action,
    summary: `Player "${player.name}" updated`,
    severity: isCriticalPlayerPatch(d) ? "critical" : "info",
    reason: reasonResult.reason,
    tournamentId: tid,
    playerId: player.id,
    teamId: player.teamId ?? undefined,
    resource: { type: "player", id: player.id },
    before: snapshotPlayer(existing),
    after: snapshotPlayer(player),
    alertKey: isCriticalPlayerPatch(d) ? "player_critical_edit" : null,
  });

  if (scoringMode) {
    const handoffOk = await completeScoringHandoffOrFail(res, player.id, tid, bidConfig.sport);
    if (!handoffOk) return;
  } else {
    syncAuctionPlayerToMasterAsync(player.id, tid);
  }

  if (specFieldsChanged) {
    await persistPlayerSpecificationsDualWrite(tid, player.id, player.role, {
      battingStyle: player.battingStyle,
      bowlingStyle: player.bowlingStyle,
      specialization: player.specialization,
      specifications: d.specifications,
    });
  }

  if (d.teamId !== undefined || d.status !== undefined) {
    const assignmentType = resolvePlayerRosterAssignmentType({
      registrationMode: scoringMode ? "scoring" : "auction",
      requestedStatus: d.status,
      existingStatus: existing.status,
      existingTeamId: existing.teamId,
      nextTeamId: d.teamId,
    });
    onAuctionPlayerRosterChangedAsync(
      player,
      existing.teamId,
      tid,
      assignmentType,
    );
  }

  afterPlayerDataChanged(tid, req.log);
  res.json(await serializePlayerWithSpecifications(player, "private"));
});

router.post("/tournaments/:tournamentId/players/:playerId/withdraw", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const schema = z.object({ reason: z.string().max(500).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const [existing] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const result = await withdrawTournamentPlayer(tid, existing);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }

  const reasonResult = resolveAuditReasonWithDefault(
    parsed.data.reason,
    defaultPlayerPatchReason({}, existing),
  );
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }
  auditLog(req, {
    category: "player",
    action: "player.withdrawn",
    summary: `Player "${result.player.name}" withdrawn from registration`,
    severity: "warning",
    reason: reasonResult.reason,
    tournamentId: tid,
    playerId,
    resource: { type: "player", id: playerId },
    before: snapshotPlayer(existing),
    after: snapshotPlayer(result.player),
  });

  syncAuctionPlayerToMasterAsync(result.player.id, tid);

  afterPlayerDataChanged(tid, req.log);
  res.json(await serializePlayerWithSpecifications(result.player, "private"));
});

router.post("/tournaments/:tournamentId/players/:playerId/reinstate", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const schema = z.object({ reason: z.string().max(500).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const [existing] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const result = await reinstateTournamentPlayer(tid, existing);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }

  const reasonResult = resolveAuditReasonWithDefault(
    parsed.data.reason,
    defaultPlayerPatchReason({}, existing),
  );
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }
  auditLog(req, {
    category: "player",
    action: "player.reinstated",
    summary: `Player "${result.player.name}" reinstated to available pool`,
    severity: "info",
    reason: reasonResult.reason,
    tournamentId: tid,
    playerId,
    resource: { type: "player", id: playerId },
    before: snapshotPlayer(existing),
    after: snapshotPlayer(result.player),
  });

  syncAuctionPlayerToMasterAsync(result.player.id, tid);

  afterPlayerDataChanged(tid, req.log);
  res.json(await serializePlayerWithSpecifications(result.player, "private"));
});

router.delete("/tournaments/:tournamentId/players/:playerId", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  const [before] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));
  if (!before) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const allowAuctionStatus =
    req.query.context === "scoring" || req.query.force === "true";
  const deleteGuard = await validatePlayerDeletable(tid, before, {
    allowAuctionStatus,
  });
  if (!deleteGuard.ok) {
    res.status(deleteGuard.status).json({ error: deleteGuard.error, code: deleteGuard.code });
    return;
  }

  await deletePlayerRegistrationData(tid, playerId, before.teamId);

  auditLog(req, {
    category: "player",
    action: "player.deleted",
    summary: `Player "${before.name}" deleted`,
    severity: "warning",
    tournamentId: tid,
    playerId,
    resource: { type: "player", id: playerId },
    before: snapshotPlayer(before),
  });
  afterPlayerDataChanged(tid, req.log);
  res.status(204).send();
});

router.get("/tournaments/:tournamentId/import-sources", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const organizerAccountId = req.jwtUser?.organizerAccountId;
  const isAdmin = !!req.jwtUser?.isAdmin;

  const baseQuery = db
    .select({
      id: tournamentsTable.id,
      name: tournamentsTable.name,
      sport: tournamentsTable.sport,
      auctionDate: tournamentsTable.auctionDate,
    })
    .from(tournamentsTable)
    .$dynamic();

  const sources = await (isAdmin
    ? baseQuery.where(ne(tournamentsTable.id, tid))
    : organizerAccountId
      ? baseQuery.where(and(ne(tournamentsTable.id, tid), eq(tournamentsTable.organizerId, organizerAccountId)))
      : baseQuery.where(sql`false`)
  ).orderBy(desc(tournamentsTable.createdAt));

  const result = await Promise.all(
    sources.map(async (s) => {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(playersTable)
        .where(eq(playersTable.tournamentId, s.id));
      return { ...s, playerCount: Number(count) };
    }),
  );

  res.json(result.filter((s) => s.playerCount > 0));
});

router.get("/tournaments/:tournamentId/import-candidates", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const sourceTid = parseInt(String(req.query.sourceTournamentId || "0"));
  if (isNaN(tid) || isNaN(sourceTid) || sourceTid === 0) {
    res.status(400).json({ error: "sourceTournamentId is required" });
    return;
  }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;
  if (!(await requireTournamentOrganizer(req, res, sourceTid))) return;

  const q = String(req.query.q || "").trim();

  const existingInTarget = await db
    .select({ mobile: playersTable.mobileNumber, name: playersTable.name })
    .from(playersTable)
    .where(eq(playersTable.tournamentId, tid));

  const mobileSet = new Set<string>();
  for (const p of existingInTarget) {
    if (!p.mobile) continue;
    const parsed = parseIndianMobile(p.mobile);
    if (parsed.ok) mobileSet.add(parsed.normalized);
  }
  const nameSet = new Set(
    existingInTarget.map((p) => p.name.toLowerCase().trim()),
  );

  const conditions = [eq(playersTable.tournamentId, sourceTid)];
  if (q.length >= 2) {
    conditions.push(
      or(
        sql`${playersTable.name} ILIKE ${"%" + q + "%"}`,
        sql`${playersTable.mobileNumber} LIKE ${q + "%"}`,
      ) as ReturnType<typeof eq>,
    );
  }

  const sourcePlayers = await db
    .select()
    .from(playersTable)
    .where(and(...conditions))
    .orderBy(playersTable.name);

  const isOrganizer = await canAccessPrivateTournamentData(req, tid);

  const result = await Promise.all(
    sourcePlayers.map(async (p) => {
      let mobileDuplicate = false;
      if (p.mobileNumber) {
        const parsed = parseIndianMobile(p.mobileNumber);
        mobileDuplicate = parsed.ok && mobileSet.has(parsed.normalized);
      }
      const serialized = await serializePlayerWithSpecifications(
        p,
        isOrganizer ? "private" : "public",
      );
      return {
        ...serialized,
        isDuplicate: mobileDuplicate,
      };
    }),
  );

  res.json(result);
});

router.post("/tournaments/:tournamentId/import-players", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const schema = z.object({
    sourceTournamentId: z.number().int(),
    playerIds: z.array(z.number().int()).min(1).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input", details: parsed.error.issues }); return; }

  const { sourceTournamentId, playerIds } = parsed.data;
  if (!(await requireTournamentOrganizer(req, res, sourceTournamentId))) return;

  const [tournament] = await db
    .select({ minBid: tournamentsTable.minBid, bidValueMode: tournamentsTable.bidValueMode })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  const defaultBasePrice = tournament?.minBid ?? 100000;

  const sourcePlayers = await db
    .select()
    .from(playersTable)
    .where(
      and(
        eq(playersTable.tournamentId, sourceTournamentId),
        inArray(playersTable.id, playerIds),
      ),
    );

  let imported = 0;
  let skipped = 0;
  let nextImportSerial = await allocateNextPlayerSerialNo(tid);

  for (const p of sourcePlayers) {
    let normalizedMobile: string | null = p.mobileNumber;
    if (p.mobileNumber) {
      const parsed = parseIndianMobile(p.mobileNumber);
      if (parsed.ok) {
        const dup = await findDuplicatePlayerMobile(tid, parsed.normalized);
        if (dup) {
          skipped++;
          continue;
        }
        normalizedMobile = parsed.normalized;
      }
    }

    const [importedPlayer] = await db.insert(playersTable).values({
      tournamentId: tid,
      serialNo: nextImportSerial++,
      categoryId: null,
      name: p.name,
      city: p.city,
      role: p.role,
      battingStyle: p.battingStyle,
      bowlingStyle: p.bowlingStyle,
      specialization: p.specialization,
      age: p.age,
      gender: p.gender,
      photoUrl: p.photoUrl,
      basePrice: defaultBasePrice,
      selectedBidValue: null,
      bidValueSource: "system",
      jerseyNumber: p.jerseyNumber,
      jerseySize: p.jerseySize,
      lowerSize: p.lowerSize,
      achievements: p.achievements,
      mobileNumber: normalizedMobile,
      email: p.email,
      cricheroUrl: p.cricheroUrl,
      availabilityDates: p.availabilityDates,
      globalPlayerId: p.globalPlayerId,
      status: "available" as const,
      teamId: null,
      whatsappConsent: p.whatsappConsent,
      whatsappConsentAt: p.whatsappConsentAt,
      whatsappConsentMethod: p.whatsappConsentMethod,
    }).returning({ id: playersTable.id });

    if (importedPlayer) {
      await copyPlayerSpecifications(p.id, importedPlayer.id);
      syncAuctionPlayerToMasterAsync(importedPlayer.id, tid);
    }

    imported++;
  }

  let importLogId: number | null = null;
  if (imported > 0) {
    const [logRow] = await db.insert(playerImportLogsTable).values({
      sourceTournamentId,
      targetTournamentId: tid,
      organizerAccountId: req.jwtUser?.organizerAccountId ?? null,
      playerCount: imported,
    }).returning({ id: playerImportLogsTable.id });
    importLogId = logRow?.id ?? null;
  }

  auditLog(req, {
    category: "player",
    action: "player.imported",
    summary: `Imported ${imported} players from tournament #${sourceTournamentId}`,
    tournamentId: tid,
    resource: { type: "tournament", id: tid },
    metadata: { sourceTournamentId, playerIds, imported, skipped, total: sourcePlayers.length },
    related: importLogId ? { table: "player_import_logs", id: importLogId } : null,
  });

  if (imported > 0) afterPlayerDataChanged(tid, req.log);
  res.json({ imported, skipped, total: sourcePlayers.length });
});

async function updateRegistrationPaymentStatus(
  req: import("express").Request,
  res: import("express").Response,
  tid: number,
  playerId: number,
  status: (typeof REGISTRATION_PAYMENT_STATUSES)[number],
) {
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)));

  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }

  const paymentConfig = await fetchTournamentPaymentConfig(tid);
  if (!paymentConfig?.enableRegistrationPayment) {
    res.status(400).json({ error: "Registration payment is not enabled for this tournament." });
    return;
  }

  const [updated] = await db
    .update(playersTable)
    .set({ registrationPaymentStatus: status })
    .where(and(eq(playersTable.id, playerId), eq(playersTable.tournamentId, tid)))
    .returning();

  auditLog(req, {
    category: "player",
    action:
      status === "approved"
        ? "registration_payment.approved"
        : status === "rejected"
          ? "registration_payment.rejected"
          : "registration_payment.pending",
    summary: `Registration payment ${status} for "${player.name}"`,
    tournamentId: tid,
    playerId,
    resource: { type: "player", id: playerId },
    metadata: { registrationPaymentStatus: status },
  });

  res.json(playerToJson(updated));
}

router.post("/tournaments/:tournamentId/players/:playerId/registration-payment/approve", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  await updateRegistrationPaymentStatus(req, res, tid, playerId, "approved");
});

router.post("/tournaments/:tournamentId/players/:playerId/registration-payment/reject", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  await updateRegistrationPaymentStatus(req, res, tid, playerId, "rejected");
});

router.post("/tournaments/:tournamentId/players/:playerId/registration-payment/pending", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const playerId = parseInt(req.params.playerId);
  if (isNaN(tid) || isNaN(playerId)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  await updateRegistrationPaymentStatus(req, res, tid, playerId, "pending");
});

const exportGoogleSheetsSchema = z.object({
  playerIds: z.array(z.number().int().positive()).optional(),
}).optional();

/** Legacy alias — delegates to persistent sync (creates sheet once, reuses thereafter). */
router.post("/tournaments/:tournamentId/players/export/google-sheets", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  if (!googleSheetsOwnerKey(req.jwtUser?.organizerAccountId, !!req.jwtUser?.isAdmin)) {
    res.status(403).json({ error: "Organizer account required", needsGoogleAuth: true });
    return;
  }

  exportGoogleSheetsSchema.safeParse(req.body);

  const organizerId = await resolveSheetOrganizerId(req, tid);
  if (!organizerId) {
    res.status(403).json({ error: "Organizer account required", needsGoogleAuth: true });
    return;
  }

  try {
    const result = await connectAndSyncTournamentGoogleSheet(tid, organizerId, req.log);
    res.json({
      success: true,
      created: result.created,
      spreadsheetUrl: result.spreadsheetUrl,
      spreadsheetId: result.spreadsheetId,
      playerCount: result.playerCount,
    });
  } catch (err) {
    if (err instanceof GoogleSheetsNotConnectedError) {
      res.status(401).json({ error: "Google account not connected", needsGoogleAuth: true });
      return;
    }
    req.log.error({ err, tournamentId: tid }, "Google Sheets export failed");
    const message = err instanceof Error ? err.message : "Failed to sync Google Spreadsheet";
    res.status(502).json({ error: message });
  }
});

/** Renumber all tournament players to continuous auction order 1…n (preserves relative order). */
router.post("/tournaments/:tournamentId/players/compact-serial-numbers", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  try {
    const updated = await compactTournamentPlayerSerialNos(tid);
    auditLog(req, {
      category: "player",
      action: "players.serial_renumbered",
      summary: `Renumbered ${updated} player serial(s) for tournament ${tid}`,
      tournamentId: tid,
      metadata: { updated },
    });
    res.json({
      updated,
      message:
        updated > 0
          ? `Auction order updated for ${updated} player(s) — now continuous 1…n.`
          : "Auction order is already continuous — no changes needed.",
    });
  } catch (err) {
    req.log.error({ err, tournamentId: tid }, "compact-serial-numbers failed");
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to renumber players" });
  }
});

export default router;
