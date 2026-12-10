/**
 * BidWar Master Workbook (BMW) — universal import/export service.
 * Single engine for all tournament data exchange operations.
 */

import { eq, and, desc } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  tournamentsTable,
  categoriesTable,
  teamsTable,
  playersTable,
  tournamentPlayerProfilesTable,
  bulkImportJobsTable,
  workbookVersionsTable,
} from "@workspace/db";
import {
  parseWorkbookFromRaw,
  validateWorkbook,
  buildValidationReportCsv,
  bmwPlayerRowToLegacyAuctionRow,
  buildFieldLabelMap,
  resolvePlayerIdentity,
  findPlayersMissingFromWorkbook,
  assessReplaceIdentityCoverage,
  getReplaceDataSafetyError,
  computeHealthScore,
  getWorkbookSport,
  type ParsedWorkbook,
  type WorkbookImportMode,
  type WorkbookValidationResult,
} from "@workspace/api-base/tournament-workbook";
import { normalizeBooleanInput } from "@workspace/api-base/auction-data";
import { normalizeMobile } from "@workspace/api-base/tournament-workbook";
import { getOrganizerBidOptions } from "@workspace/api-base/bid-value";
import { parseWorkbookGenderLabel, inferGenderFromCategoryName } from "@workspace/api-base/player-gender";
import type { SponsorLogo } from "@workspace/api-base/sponsor-priority";
import { buildTournamentWorkbookExcel } from "./workbook-excel-builder";
import {
  parseExcelBufferToRawWorkbook,
  readWorkbookFromGoogleSheetUrl,
} from "./google-sheet-workbook-reader";
import {
  isPhotoUrl,
  validatePhotoLinks,
  type PhotoValidationSummary,
  type PhotoLinkValidation,
} from "./photo-import-service";
import {
  applyImmediateCloudinaryPhotos,
  getPhotoImportSummary,
  getPhotoJobProgress,
  listPhotoJobItems,
  lookupExistingPlayerPhotos,
  queuePhotosForJob,
  retryFailedPhotos,
  startPhotoJobProcessing,
  DEFAULT_PHOTO_IMPORT_MODE,
  type PhotoImportMode,
  type PhotoImportSummary,
  type PhotoJobProgress,
} from "./photo-queue-service";
import {
  commitAuctionImport,
  validateAuctionImport,
  parseExcelBuffer as parseLegacyExcelBuffer,
} from "./auction-data-service";
import { parseWorkbookFromZip, applyLocalMediaToPlayers, cleanupZipExtract } from "./zip-import-service";
import { importAssetsFromWorkbook, applyAssetResultsToWorkbook } from "./asset-import-service";
import { writeEntityAuditLogs } from "./entity-audit-service";
import {
  deletePlayerRegistrationData,
  validatePlayerDeletable,
} from "../player-delete-guard";
import { compactTournamentPlayerSerialNos, allocateNextPlayerSerialNo } from "../player-serial";
export { buildWorkbookExportFilename } from "./workbook-export-filename";

function getReplaceDataMissingPlayerIds(
  workbook: ParsedWorkbook,
  ctx: Awaited<ReturnType<typeof buildWorkbookValidationContext>>,
): Set<number> {
  if (ctx.mode !== "replace_data") return new Set();
  const playerRows = workbook.sheets["03_Players"] ?? [];
  if (playerRows.length === 0) return new Set();
  return new Set(
    findPlayersMissingFromWorkbook(playerRows, ctx.existingPlayers, ctx.auctionCode).map(
      (player) => player.id,
    ),
  );
}

function buildLegacyAuctionRowsFromWorkbook(
  playerRows: Record<string, unknown>[],
  ctx: Awaited<ReturnType<typeof buildWorkbookValidationContext>>,
): Record<string, unknown>[] {
  const legacyRows: Record<string, unknown>[] = [];
  for (const row of playerRows) {
    const identity = resolvePlayerIdentity(row, ctx.existingPlayers, ctx.auctionCode);
    if (!identity.isNew && identity.playerId) {
      legacyRows.push(bmwPlayerRowToLegacyAuctionRow(row, identity.playerId));
    }
  }
  return legacyRows;
}

async function commitWorkbookNewPlayers(
  tournamentId: number,
  playerRows: Record<string, unknown>[],
  ctx: Awaited<ReturnType<typeof buildWorkbookValidationContext>>,
): Promise<number> {
  const [tournament] = await db
    .select({ minBid: tournamentsTable.minBid })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId))
    .limit(1);
  const minBid = (tournament?.minBid as number | null) ?? 100000;

  let created = 0;
  for (const row of playerRows) {
    const identity = resolvePlayerIdentity(row, ctx.existingPlayers, ctx.auctionCode);
    if (!identity.isNew) continue;

    const name = String(row["Player Name"] ?? "").trim();
    if (!name) continue;

    const mobile = normalizeMobile(row["Mobile"]);
    const baseRaw = parseInt(String(row["Base Value"] ?? minBid), 10);
    const basePrice = Number.isFinite(baseRaw) && baseRaw > 0 ? baseRaw : minBid;
    let gender = parseWorkbookGenderLabel(row["Gender"]);
    if (gender === undefined || gender === null) {
      const categoryName = String(row["Category"] ?? "").trim();
      const inferred = inferGenderFromCategoryName(categoryName);
      if (inferred === "male") gender = "M";
      else if (inferred === "female") gender = "F";
    }

    const hasMobileConsent = mobile.length >= 10;
    const [inserted] = await db
      .insert(playersTable)
      .values({
        tournamentId,
        serialNo: await allocateNextPlayerSerialNo(tournamentId),
        name,
        mobileNumber: mobile.length >= 10 ? mobile : "0000000000",
        email: String(row["Email"] ?? "").trim() || null,
        basePrice,
        status: "available",
        gender: gender ?? null,
        role: String(row["Role"] ?? "").trim() || null,
        city: String(row["City"] ?? "").trim() || null,
        whatsappConsent: hasMobileConsent,
        whatsappConsentAt: hasMobileConsent ? new Date() : null,
        whatsappConsentMethod: hasMobileConsent ? "organizer_declaration" : null,
      })
      .returning();

    if (!inserted) continue;

    ctx.existingPlayers.push({
      id: inserted.id,
      name: inserted.name,
      mobileNumber: inserted.mobileNumber ?? "",
      email: inserted.email,
      age: inserted.age,
    });
    created++;
  }

  return created;
}

export async function loadTournamentExportContext(tournamentId: number) {
  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId))
    .limit(1);
  if (!tournament) throw new Error("Tournament not found");

  const [categories, teams, playerRows, profileRows] = await Promise.all([
    db.select().from(categoriesTable).where(eq(categoriesTable.tournamentId, tournamentId)),
    db.select().from(teamsTable).where(eq(teamsTable.tournamentId, tournamentId)),
    db.select().from(playersTable).where(eq(playersTable.tournamentId, tournamentId)),
    db.select().from(tournamentPlayerProfilesTable).where(eq(tournamentPlayerProfilesTable.tournamentId, tournamentId)),
  ]);

  let sponsors: Record<string, unknown>[] = [];
  try {
    sponsors = tournament.sponsorLogos ? JSON.parse(tournament.sponsorLogos) as Record<string, unknown>[] : [];
  } catch {
    sponsors = [];
  }

  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t.name]));
  const profiles = new Map(profileRows.map((p) => [p.masterPlayerId, p as Record<string, unknown>]));

  return {
    tournament: tournament as Record<string, unknown>,
    categories: categories as Record<string, unknown>[],
    teams: teams as Record<string, unknown>[],
    players: playerRows as Record<string, unknown>[],
    profiles,
    sponsors,
    categoryMap,
    teamMap,
  };
}

export async function exportTournamentWorkbook(tournamentId: number): Promise<Buffer> {
  const ctx = await loadTournamentExportContext(tournamentId);
  return buildTournamentWorkbookExcel(ctx);
}

export async function parseWorkbookBuffer(buffer: Buffer): Promise<ParsedWorkbook> {
  const raw = await parseExcelBufferToRawWorkbook(buffer);
  return parseWorkbookFromRaw(raw);
}

export async function parseWorkbookFromGoogleUrl(url: string): Promise<ParsedWorkbook> {
  const raw = await readWorkbookFromGoogleSheetUrl(url);
  return parseWorkbookFromRaw(raw);
}

export async function parseWorkbookFromZipBuffer(buffer: Buffer): Promise<ParsedWorkbook> {
  const workbook = await parseWorkbookFromZip(buffer);
  await applyLocalMediaToPlayers(workbook);
  return workbook;
}

export async function buildWorkbookValidationContext(
  tournamentId: number,
  mode: WorkbookImportMode,
) {
  const ctx = await loadTournamentExportContext(tournamentId);
  const tournament = ctx.tournament;

  const existingPlayerFields = new Map<number, Record<string, unknown>>();
  for (const p of ctx.players) {
    existingPlayerFields.set(p.id as number, {
      "Player Name": p.name,
      Mobile: p.mobileNumber,
      Email: p.email,
      "Base Value": p.basePrice,
      Role: p.role,
      Status: p.status,
    });
  }

  return {
    tournamentId,
    auctionCode: tournament.auctionCode as string | null,
    minBid: (tournament.minBid as number) ?? 100000,
    bidValueMode: (tournament.bidValueMode as string) ?? "system",
    bidValueOptions: getOrganizerBidOptions(tournament as Parameters<typeof getOrganizerBidOptions>[0]),
    categoryNames: new Map(ctx.categories.map((c) => [String(c.name).toLowerCase(), c.id as number])),
    teamNames: new Map(ctx.teams.map((t) => [String(t.name).toLowerCase(), t.id as number])),
    existingPlayers: ctx.players.map((p) => ({
      id: p.id as number,
      name: String(p.name),
      mobileNumber: String(p.mobileNumber ?? ""),
      email: p.email as string | null,
      age: p.age as number | null,
    })),
    existingPlayerFields,
    mode,
    sport: String(tournament.sport ?? "cricket"),
  };
}

async function validateReplaceDataPlayerDeletions(
  tournamentId: number,
  workbook: ParsedWorkbook,
  result: WorkbookValidationResult,
  ctx: Awaited<ReturnType<typeof buildWorkbookValidationContext>>,
): Promise<WorkbookValidationResult> {
  if (result.mode !== "replace_data") return result;

  const playerRows = workbook.sheets["03_Players"] ?? [];
  if (playerRows.length === 0) return result;

  const missingPlayers = findPlayersMissingFromWorkbook(
    playerRows,
    ctx.existingPlayers,
    ctx.auctionCode,
  );

  for (const summary of missingPlayers) {
    const [player] = await db
      .select({
        id: playersTable.id,
        status: playersTable.status,
        teamId: playersTable.teamId,
        name: playersTable.name,
      })
      .from(playersTable)
      .where(and(eq(playersTable.id, summary.id), eq(playersTable.tournamentId, tournamentId)))
      .limit(1);

    if (!player) continue;

    const guard = await validatePlayerDeletable(tournamentId, player);
    if (!guard.ok) {
      result.issues.push({
        sheet: "03_Players",
        row: 0,
        identity: player.name,
        severity: "error",
        message: `${guard.error} (${player.name})`,
        code: guard.code,
      });
      result.summary.errors++;
    }
  }

  return result;
}

async function deletePlayersMissingFromWorkbook(
  tournamentId: number,
  workbook: ParsedWorkbook,
  ctx: Awaited<ReturnType<typeof buildWorkbookValidationContext>>,
  meta: {
    performedBy: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    jobId?: number;
  },
): Promise<number> {
  const playerRows = workbook.sheets["03_Players"] ?? [];
  if (playerRows.length === 0) return 0;

  const missingPlayers = findPlayersMissingFromWorkbook(
    playerRows,
    ctx.existingPlayers,
    ctx.auctionCode,
  );
  if (missingPlayers.length === 0) return 0;

  const playersToDelete: Array<{
    id: number;
    status: string;
    teamId: number | null;
    name: string;
  }> = [];

  for (const summary of missingPlayers) {
    const [player] = await db
      .select({
        id: playersTable.id,
        status: playersTable.status,
        teamId: playersTable.teamId,
        name: playersTable.name,
      })
      .from(playersTable)
      .where(and(eq(playersTable.id, summary.id), eq(playersTable.tournamentId, tournamentId)))
      .limit(1);

    if (!player) continue;

    const guard = await validatePlayerDeletable(tournamentId, player);
    if (!guard.ok) {
      throw new Error(`${guard.error} (${player.name})`);
    }

    playersToDelete.push(player);
  }

  let deleted = 0;
  const auditEntries: Parameters<typeof writeEntityAuditLogs>[0] = [];

  for (const player of playersToDelete) {
    await deletePlayerRegistrationData(tournamentId, player.id, player.teamId);
    auditEntries.push({
      entityType: "player",
      entityId: String(player.id),
      fieldName: "player",
      oldValue: player.name,
      newValue: null,
      action: "bmw_import_delete",
      performedBy: meta.performedBy,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      jobId: meta.jobId,
      tournamentId,
    });
    deleted++;
  }

  if (auditEntries.length > 0) {
    await writeEntityAuditLogs(auditEntries);
  }

  return deleted;
}

export async function validateTournamentWorkbook(
  tournamentId: number,
  workbook: ParsedWorkbook,
  mode: WorkbookImportMode,
): Promise<WorkbookValidationResult & {
  photoValidation?: PhotoValidationSummary;
  photoQualityResults?: PhotoLinkValidation[];
}> {
  const ctx = await buildWorkbookValidationContext(tournamentId, mode);
  const result = validateWorkbook(workbook, ctx);

  const playerRows = workbook.sheets["03_Players"] ?? [];
  for (let i = 0; i < playerRows.length; i++) {
    const url = playerRows[i]?.["Photo URL"];
    if (url && !isPhotoUrl(url) && !String(url).startsWith("local://")) {
      result.issues.push({
        sheet: "03_Players",
        row: i + 2,
        column: "Photo URL",
        severity: "warning",
        message: "Photo URL format may not be downloadable",
        code: "BROKEN_URL",
      });
      result.summary.warnings++;
    }
  }

  const photoUrls = playerRows
    .map((row) => String(row["Photo URL"] ?? "").trim())
    .filter(Boolean);
  let photoValidation: PhotoValidationSummary | undefined;
  let photoQualityResults: PhotoLinkValidation[] | undefined;
  if (photoUrls.length > 0) {
    const { summary, results } = await validatePhotoLinks(photoUrls);
    photoValidation = summary;
    photoQualityResults = results.filter((r) => r.qualityWarnings?.length);

    for (const photoResult of results) {
      if (!photoResult.qualityWarnings?.length) continue;
      const rowIndex = playerRows.findIndex(
        (row) => String(row["Photo URL"] ?? "").trim() === photoResult.url,
      );
      for (const warning of photoResult.qualityWarnings) {
        result.issues.push({
          sheet: "03_Players",
          row: rowIndex >= 0 ? rowIndex + 2 : 0,
          column: "Photo URL",
          severity: "warning",
          message: `${warning}${photoResult.width && photoResult.height ? ` (${photoResult.width}×${photoResult.height})` : ""}`,
          code: "PHOTO_QUALITY",
        });
        result.summary.warnings++;
      }
    }
  }

  result.valid = result.issues.filter((x) => x.severity === "error").length === 0 && result.summary.rowsTotal > 0;
  await validateReplaceDataPlayerDeletions(tournamentId, workbook, result, ctx);
  result.valid = result.issues.filter((x) => x.severity === "error").length === 0 && result.summary.rowsTotal > 0;

  const legacyRows = buildLegacyAuctionRowsFromWorkbook(playerRows, ctx);
  if (legacyRows.length > 0) {
    const excludePlayerIds = getReplaceDataMissingPlayerIds(workbook, ctx);
    const legacyPreview = await validateAuctionImport(tournamentId, legacyRows, {
      excludePlayerIds: excludePlayerIds.size > 0 ? excludePlayerIds : undefined,
    });
    for (const issue of legacyPreview.issues) {
      result.issues.push({
        sheet: "03_Players",
        row: issue.row,
        column: issue.column,
        identity: issue.playerId != null ? String(issue.playerId) : undefined,
        severity: issue.severity,
        message: issue.message,
      });
      if (issue.severity === "error") result.summary.errors++;
      else result.summary.warnings++;
    }
    result.valid = result.issues.filter((x) => x.severity === "error").length === 0 && result.summary.rowsTotal > 0;
  }

  result.health = computeHealthScore(
    result.issues,
    result.summary,
    result.aiSuggestions?.map((s) => s.reason) ?? [],
  );
  return { ...result, photoValidation, photoQualityResults };
}

async function commitWorkbookEntities(
  tournamentId: number,
  workbook: ParsedWorkbook,
): Promise<number> {
  let created = 0;

  await db.transaction(async (tx) => {
    for (const row of workbook.sheets["02_Categories"] ?? []) {
      const name = String(row["Category Name"] ?? "").trim();
      if (!name) continue;
      const [existing] = await tx.select().from(categoriesTable)
        .where(and(eq(categoriesTable.tournamentId, tournamentId), eq(categoriesTable.name, name)))
        .limit(1);
      if (!existing) {
        await tx.insert(categoriesTable).values({
          tournamentId,
          name,
          maxPlayers: parseInt(String(row["Max Players"] ?? "0"), 10) || undefined,
          minBid: parseInt(String(row["Budget"] ?? "0"), 10) || undefined,
          sortOrder: parseInt(String(row["Priority"] ?? "0"), 10) || 0,
        });
        created++;
      }
    }

    for (const row of workbook.sheets["04_Teams"] ?? []) {
      const name = String(row["Team Name"] ?? "").trim();
      if (!name) continue;
      const budget = parseInt(String(row["Budget"] ?? "0"), 10);
      const [existing] = await tx.select().from(teamsTable)
        .where(and(eq(teamsTable.tournamentId, tournamentId), eq(teamsTable.name, name)))
        .limit(1);
      if (!existing) {
        await tx.insert(teamsTable).values({
          tournamentId,
          name,
          shortCode: name.slice(0, 3).toUpperCase(),
          ownerName: String(row["Owner Name"] ?? "") || "Owner",
          ownerMobile: String(row["Owner Mobile"] ?? "") || "0000000000",
          ownerEmail: String(row["Email"] ?? "") || null,
          color: String(row["Primary Color"] ?? "") || null,
          logoUrl: String(row["Logo URL"] ?? "") || null,
          purse: budget > 0 ? budget : 10000000,
          whatsappConsent: true,
          whatsappConsentAt: new Date(),
          whatsappConsentMethod: "organizer_declaration",
        });
        created++;
      } else {
        const teamUpdates: Partial<typeof teamsTable.$inferInsert> = {};
        if (budget > 0 && existing.purseUsed === 0 && existing.purse !== budget) {
          teamUpdates.purse = budget;
        }
        if (existing.whatsappConsent === null || existing.whatsappConsent === undefined) {
          teamUpdates.whatsappConsent = true;
          teamUpdates.whatsappConsentAt = new Date();
          teamUpdates.whatsappConsentMethod = "organizer_declaration";
        }
        if (Object.keys(teamUpdates).length > 0) {
          await tx.update(teamsTable).set(teamUpdates).where(eq(teamsTable.id, existing.id));
          created++;
        }
      }
    }

    const sponsorRows = workbook.sheets["05_Sponsors"] ?? [];
    if (sponsorRows.length > 0) {
      const [t] = await tx.select().from(tournamentsTable).where(eq(tournamentsTable.id, tournamentId)).limit(1);
      let existing: SponsorLogo[] = [];
      try {
        existing = t?.sponsorLogos ? JSON.parse(t.sponsorLogos) : [];
      } catch { existing = []; }

      for (const row of sponsorRows) {
        const name = String(row["Sponsor Name"] ?? "").trim();
        if (!name || existing.some((s) => s.name === name)) continue;
        existing.push({
          name,
          url: String(row["Logo URL"] ?? ""),
          type: String(row["Category"] ?? ""),
          sponsorPriority: parseInt(String(row["Priority"] ?? "0"), 10) || undefined,
        });
        created++;
      }
      await tx.update(tournamentsTable)
        .set({ sponsorLogos: JSON.stringify(existing) })
        .where(eq(tournamentsTable.id, tournamentId));
    }

    const tournamentUpdates: Record<string, unknown> = {};
    for (const sheetName of ["01_Tournament", "06_Auction_Settings", "07_Match_Settings"] as const) {
      const row = workbook.sheets[sheetName]?.[0];
      if (!row) continue;
      const fieldMap = buildFieldLabelMap(sheetName);
      for (const [header, val] of Object.entries(row)) {
        const field = fieldMap.get(header.trim().toLowerCase());
        if (field?.entity === "tournament" && field.column && val != null && val !== "") {
          tournamentUpdates[field.column] =
            field.type === "number" ? parseInt(String(val), 10)
            : field.type === "boolean" ? normalizeBooleanInput(val)
            : val;
        }
      }
    }
    if (Object.keys(tournamentUpdates).length > 0) {
      await tx.update(tournamentsTable).set(tournamentUpdates).where(eq(tournamentsTable.id, tournamentId));
    }

    const [tournament] = await tx
      .select({ auctionCode: tournamentsTable.auctionCode })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tournamentId))
      .limit(1);
    const existingPlayerRows = await tx
      .select({
        id: playersTable.id,
        name: playersTable.name,
        mobileNumber: playersTable.mobileNumber,
        email: playersTable.email,
        age: playersTable.age,
      })
      .from(playersTable)
      .where(eq(playersTable.tournamentId, tournamentId));
    const existingPlayers = existingPlayerRows.map((p) => ({
      id: p.id,
      name: String(p.name),
      mobileNumber: String(p.mobileNumber ?? ""),
      email: p.email,
      age: p.age,
    }));

    for (const row of workbook.sheets["03_Players"] ?? []) {
      const identity = resolvePlayerIdentity(row, existingPlayers, tournament?.auctionCode);
      if (!identity.playerId) continue;
      let gender = parseWorkbookGenderLabel(row["Gender"]);
      if (gender === undefined || gender === null) {
        const categoryName = String(row["Category"] ?? "").trim();
        const inferred = inferGenderFromCategoryName(categoryName);
        if (inferred === "male") gender = "M";
        else if (inferred === "female") gender = "F";
      }
      if (gender === undefined) continue;
      await tx
        .update(playersTable)
        .set({ gender })
        .where(eq(playersTable.id, identity.playerId));
    }
  });

  return created;
}

export async function commitTournamentWorkbook(
  tournamentId: number,
  workbook: ParsedWorkbook,
  validation: WorkbookValidationResult,
  meta: {
    performedBy: string;
    fileName?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    importMode: WorkbookImportMode;
    existingJobId?: number;
    sourceType?: string;
    googleSheetUrl?: string;
    versionNotes?: string;
    photoImportMode?: PhotoImportMode;
  },
): Promise<{
  jobId: number;
  updatedRows: number;
  versionId?: number;
  photoQueued?: number;
  photoImportMode?: PhotoImportMode;
  playersDeleted?: number;
}> {
  if (validation.mode === "dry_run") {
    return { jobId: 0, updatedRows: 0 };
  }

  const extractDir = (workbook as ParsedWorkbook & { extractDir?: string }).extractDir;

  try {
    const assetResults = await importAssetsFromWorkbook(workbook);
    applyAssetResultsToWorkbook(workbook, assetResults);

    const playerRows = workbook.sheets["03_Players"] ?? [];

    const start = Date.now();
    const entitiesCreated = await commitWorkbookEntities(tournamentId, workbook);

    let valCtx = await buildWorkbookValidationContext(tournamentId, validation.mode);
    const playersCreated = await commitWorkbookNewPlayers(tournamentId, playerRows, valCtx);
    if (playersCreated > 0) {
      valCtx = await buildWorkbookValidationContext(tournamentId, validation.mode);
    }

    const legacyRows = buildLegacyAuctionRowsFromWorkbook(playerRows, valCtx);
    const excludePlayerIds = getReplaceDataMissingPlayerIds(workbook, valCtx);

    let playerUpdated = 0;
    let playersDeleted = 0;
    let serialRenumbered = 0;
    let jobId = meta.existingJobId ?? 0;

    const legacyPreview =
      legacyRows.length > 0
        ? await validateAuctionImport(tournamentId, legacyRows, {
            excludePlayerIds: excludePlayerIds.size > 0 ? excludePlayerIds : undefined,
          })
        : null;

    if (meta.importMode === "replace_data") {
      const coverage = assessReplaceIdentityCoverage(playerRows, valCtx.existingPlayers, valCtx.auctionCode);
      const safetyError = getReplaceDataSafetyError(coverage, valCtx.existingPlayers.length);
      if (safetyError) {
        throw new Error(safetyError);
      }

      playersDeleted = await deletePlayersMissingFromWorkbook(tournamentId, workbook, valCtx, {
        performedBy: meta.performedBy,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        jobId: jobId || undefined,
      });
    }

    if (legacyPreview?.valid) {
      const playerResult = await commitAuctionImport(tournamentId, legacyPreview.rows, {
        performedBy: meta.performedBy,
        fileName: meta.fileName,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        preview: legacyPreview,
        existingJobId: meta.existingJobId,
      });
      playerUpdated = playerResult.updatedRows;
      jobId = playerResult.jobId;
    } else if (!jobId && legacyRows.length === 0) {
      const [job] = await db.insert(bulkImportJobsTable).values({
        tournamentId,
        moduleType: "bidwar_master_workbook",
        importMode: meta.importMode,
        sourceType: meta.sourceType ?? "excel",
        googleSheetUrl: meta.googleSheetUrl ?? null,
        uploadedBy: meta.performedBy,
        fileName: meta.fileName ?? null,
        ipAddress: meta.ipAddress ?? null,
        browser: meta.userAgent ?? null,
        status: "committed",
        totalRows: validation.summary.rowsTotal,
        updatedRows: entitiesCreated,
        previewJson: validation.summary,
        processingTimeMs: Date.now() - start,
      }).returning();
      jobId = job!.id;
    }

    if (meta.importMode === "replace_data") {
      serialRenumbered = await compactTournamentPlayerSerialNos(tournamentId);
    }

    let photoQueued = 0;
    const photoImportMode = meta.photoImportMode ?? DEFAULT_PHOTO_IMPORT_MODE;
    if (jobId) {
      const photoItemCandidates = playerRows
        .map((row, index) => {
          const url = String(row["Photo URL"] ?? "").trim();
          if (!url) return null;
          const identity = resolvePlayerIdentity(row, valCtx.existingPlayers, valCtx.auctionCode);
          return {
            playerId: identity.playerId ?? null,
            playerName: String(row["Player Name"] ?? "").trim() || null,
            sheetRow: index + 2,
            sourceUrl: url,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item != null);

      const playerIds = photoItemCandidates
        .map((item) => item.playerId)
        .filter((id): id is number => id != null);
      const existingPhotoMap = await lookupExistingPlayerPhotos(playerIds);

      const photoItems = photoItemCandidates.map((item) => {
        const existing = item.playerId ? existingPhotoMap.get(item.playerId) : undefined;
        const hadExistingPhoto =
          photoImportMode === "skip_existing"
            ? existing?.hasAny ?? false
            : existing?.hasContent ?? false;
        return {
          ...item,
          hadExistingPhoto,
        };
      });

      photoQueued = await queuePhotosForJob(
        jobId,
        tournamentId,
        meta.performedBy,
        photoItems,
        photoImportMode,
      );
      await applyImmediateCloudinaryPhotos(jobId, tournamentId, photoImportMode, {
        performedBy: meta.performedBy,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      if (photoQueued > 0) {
        startPhotoJobProcessing(jobId, {
          performedBy: meta.performedBy,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
    }

    const sport = getWorkbookSport(workbook);
    const [version] = await db.insert(workbookVersionsTable).values({
      tournamentId,
      jobId: jobId || null,
      versionLabel: `BMW-${sport}-${new Date().toISOString().slice(0, 10)}-${Date.now()}`,
      versionNotes: meta.versionNotes ?? null,
      createdBy: meta.performedBy,
      snapshotMeta: { ...validation.summary, health: validation.health },
      manifestSnapshot: workbook.manifest ?? null,
    }).returning();

    if (jobId) {
      await db.update(bulkImportJobsTable).set({
        moduleType: "bidwar_master_workbook",
        importMode: meta.importMode,
        workbookVersionId: version?.id,
        updatedRows: playerUpdated + entitiesCreated + playersDeleted + serialRenumbered + playersCreated,
        processingTimeMs: Date.now() - start,
      }).where(eq(bulkImportJobsTable.id, jobId));
    }

    if (validation.diffs?.length) {
      await writeEntityAuditLogs(
        validation.diffs
          .filter((d) => d.changeType !== "unchanged")
          .map((d) => ({
            entityType: d.entityType ?? "workbook",
            entityId: d.entityId ?? d.identity ?? String(d.row),
            fieldName: d.field,
            oldValue: d.oldValue,
            newValue: d.newValue,
            action: "bmw_import",
            performedBy: meta.performedBy,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            jobId,
            tournamentId,
          })),
      );
    }

    return {
      jobId,
      updatedRows: playerUpdated + entitiesCreated + playersDeleted,
      versionId: version?.id,
      photoQueued,
      photoImportMode,
      playersDeleted,
    };
  } finally {
    if (extractDir) await cleanupZipExtract(extractDir);
  }
}

export async function listWorkbookHistory(tournamentId: number) {
  return db.select().from(bulkImportJobsTable).where(
    eq(bulkImportJobsTable.tournamentId, tournamentId),
  ).orderBy(desc(bulkImportJobsTable.uploadedAt));
}

export async function listWorkbookVersions(tournamentId: number) {
  return db.select().from(workbookVersionsTable)
    .where(eq(workbookVersionsTable.tournamentId, tournamentId))
    .orderBy(desc(workbookVersionsTable.createdAt));
}

export async function getWorkbookHealth(
  tournamentId: number,
  workbook: ParsedWorkbook,
  mode: WorkbookImportMode,
) {
  const validation = await validateTournamentWorkbook(tournamentId, workbook, mode);
  return {
    health: validation.health,
    valid: validation.valid,
    summary: validation.summary,
    issues: validation.issues,
  };
}

export { buildValidationReportCsv, parseLegacyExcelBuffer as parseLegacyAuctionExcelBuffer };
export {
  getPhotoImportSummary,
  getPhotoJobProgress,
  listPhotoJobItems,
  retryFailedPhotos,
  DEFAULT_PHOTO_IMPORT_MODE,
  type PhotoImportMode,
  type PhotoImportSummary,
  type PhotoJobProgress,
};
export type { PhotoValidationSummary, PhotoLinkValidation } from "./photo-import-service";

/** @deprecated Use bmwPlayerRowToLegacyAuctionRow */
export { bmwPlayerRowToLegacyAuctionRow as tmwPlayerRowToLegacyAuctionRow };
