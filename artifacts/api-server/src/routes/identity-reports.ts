import { Router, type Request, type Response } from "express";
import { and, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  globalPlayersTable,
  memberAuthIdentitiesTable,
  membersTable,
  platformAuditEventsTable,
  playerIdentityReportsTable,
  playersTable,
  tournamentsTable,
  IDENTITY_REPORT_CATEGORIES,
  IDENTITY_REPORT_STATUSES,
  type IdentityReportHistoryEntry,
} from "@workspace/db";
import { revokeAllMemberSessions } from "@workspace/db/member-auth";
import { parseIndianMobile } from "@workspace/api-base/mobile";
import { requireAdmin, requireMasterAdmin } from "../middleware/require-admin";
import { requireTournamentOrganizer } from "../middleware/require-organizer";
import { identityReportLimiter } from "../lib/rate-limiters";
import { resolveAuthenticatedMember } from "../lib/member-session";
import { findTournamentIdByRegistrationCode } from "../lib/registration-code";
import { auditLog } from "../lib/audit-service";

const router = Router();

function clientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0]?.trim() ?? null;
  if (Array.isArray(forwarded)) return forwarded[0] ?? null;
  return req.socket?.remoteAddress ?? null;
}

function generateReportCode(): string {
  return `PIR-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.random().toString(36).toUpperCase().slice(2, 5)}`;
}

/**
 * Submit a Player Identity Report (from public registration form, authenticated player, or organizer).
 * Never grants an identity change on its own.
 */
router.post("/identity-reports", identityReportLimiter, async (req: Request, res: Response) => {
  const schema = z.object({
    issueCategory: z.enum(IDENTITY_REPORT_CATEGORIES),
    description: z.string().trim().min(10, "Please provide at least 10 characters explaining the issue.").max(2000),
    supportingInfo: z.string().trim().max(1000).optional(),
    submittedMobile: z.string().trim().max(25).optional(),
    code: z.string().trim().optional(),
    tournamentId: z.number().int().positive().optional(),
    playerId: z.number().int().positive().optional(),
    globalPlayerId: z.string().trim().max(80).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid report input" });
    return;
  }
  const d = parsed.data;

  let normalizedMobile: string | null = null;
  if (d.submittedMobile) {
    const m = parseIndianMobile(d.submittedMobile);
    normalizedMobile = m.ok ? m.normalized : d.submittedMobile;
  }

  let tournamentId: number | null = d.tournamentId ?? null;
  if (!tournamentId && d.code) {
    tournamentId = await findTournamentIdByRegistrationCode(d.code);
  }

  const memberAuth = await resolveAuthenticatedMember(req);
  let reporterActorType: "admin" | "organizer" | "player" | "public" = "public";
  if (req.jwtUser?.isAdmin) reporterActorType = "admin";
  else if (req.jwtUser?.organizerAccountId || (tournamentId && req.jwtUser?.organizer?.[String(tournamentId)])) {
    reporterActorType = "organizer";
  } else if (memberAuth) {
    reporterActorType = "player";
  }

  const now = new Date();
  const initialHistory: IdentityReportHistoryEntry[] = [
    {
      action: "submitted",
      actor: reporterActorType,
      note: `Report submitted (${d.issueCategory})`,
      at: now.toISOString(),
    },
  ];

  const [created] = await db
    .insert(playerIdentityReportsTable)
    .values({
      reportCode: generateReportCode(),
      reporterActorType,
      reporterMemberId: memberAuth?.member.id ?? null,
      reporterOrganizerId: req.jwtUser?.organizerAccountId ?? null,
      reporterIp: clientIp(req),
      tournamentId,
      playerId: d.playerId ?? null,
      globalPlayerId: d.globalPlayerId ?? null,
      submittedMobile: normalizedMobile,
      issueCategory: d.issueCategory,
      description: d.description,
      supportingInfo: d.supportingInfo ?? null,
      status: "pending",
      resolutionHistoryJson: initialHistory,
    })
    .returning();

  auditLog(req, {
    category: "security",
    action: "identity_report.submitted",
    summary: `Identity report ${created!.reportCode} submitted (${d.issueCategory})`,
    tournamentId,
    playerId: d.playerId ?? null,
    resource: { type: "identity_report", id: created!.id },
    metadata: {
      reportCode: created!.reportCode,
      issueCategory: d.issueCategory,
      reporterActorType,
      globalPlayerId: d.globalPlayerId ?? null,
    },
  });

  res.status(201).json({
    ok: true,
    report: {
      id: created!.id,
      reportCode: created!.reportCode,
      status: created!.status,
      issueCategory: created!.issueCategory,
      createdAt: created!.createdAt,
    },
  });
});

/**
 * Organizer-scoped Identity Reports for their tournament.
 */
router.get("/tournaments/:tournamentId/identity-reports", async (req: Request, res: Response) => {
  const tid = parseInt(String(req.params.tournamentId), 10);
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const rows = await db
    .select({
      id: playerIdentityReportsTable.id,
      reportCode: playerIdentityReportsTable.reportCode,
      reporterActorType: playerIdentityReportsTable.reporterActorType,
      tournamentId: playerIdentityReportsTable.tournamentId,
      playerId: playerIdentityReportsTable.playerId,
      globalPlayerId: playerIdentityReportsTable.globalPlayerId,
      submittedMobile: playerIdentityReportsTable.submittedMobile,
      issueCategory: playerIdentityReportsTable.issueCategory,
      description: playerIdentityReportsTable.description,
      supportingInfo: playerIdentityReportsTable.supportingInfo,
      status: playerIdentityReportsTable.status,
      resolutionSummary: playerIdentityReportsTable.resolutionSummary,
      createdAt: playerIdentityReportsTable.createdAt,
      updatedAt: playerIdentityReportsTable.updatedAt,
    })
    .from(playerIdentityReportsTable)
    .where(eq(playerIdentityReportsTable.tournamentId, tid))
    .orderBy(desc(playerIdentityReportsTable.createdAt))
    .limit(200);

  res.json(rows);
});

/**
 * Admin: List all identity reports with filters.
 */
router.get("/auth/admin/identity-reports", requireAdmin, async (req: Request, res: Response) => {
  const status = String(req.query.status ?? "").trim();
  const tournamentId = req.query.tournamentId ? parseInt(String(req.query.tournamentId), 10) : NaN;
  const q = String(req.query.q ?? "").trim();
  const from = String(req.query.from ?? "").trim();
  const to = String(req.query.to ?? "").trim();

  const conditions = [];
  if (status && status !== "all") conditions.push(eq(playerIdentityReportsTable.status, status));
  if (!isNaN(tournamentId)) conditions.push(eq(playerIdentityReportsTable.tournamentId, tournamentId));
  if (from) {
    const d = new Date(from);
    if (!isNaN(d.getTime())) conditions.push(gte(playerIdentityReportsTable.createdAt, d));
  }
  if (to) {
    const d = new Date(to);
    if (!isNaN(d.getTime())) conditions.push(lte(playerIdentityReportsTable.createdAt, d));
  }
  if (q) {
    conditions.push(
      or(
        ilike(playerIdentityReportsTable.reportCode, `%${q}%`),
        ilike(playerIdentityReportsTable.submittedMobile, `%${q}%`),
        ilike(playerIdentityReportsTable.globalPlayerId, `%${q}%`),
        ilike(playerIdentityReportsTable.description, `%${q}%`),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(playerIdentityReportsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(playerIdentityReportsTable.createdAt))
    .limit(200);

  res.json(rows);
});

/**
 * Admin: Inspect an identity report with related Global Player, Member, and historical tournament registrations.
 * Never returns PIN hashes, OTPs, or session tokens.
 */
router.get("/auth/admin/identity-reports/:id", requireAdmin, async (req: Request, res: Response) => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid report ID" });
    return;
  }

  const [report] = await db
    .select()
    .from(playerIdentityReportsTable)
    .where(eq(playerIdentityReportsTable.id, id))
    .limit(1);

  if (!report) {
    res.status(404).json({ error: "Report not found" });
    return;
  }

  const gpConditions = [];
  if (report.globalPlayerId) gpConditions.push(eq(globalPlayersTable.id, report.globalPlayerId));
  if (report.submittedMobile) gpConditions.push(eq(globalPlayersTable.mobileNumber, report.submittedMobile));

  const matchingGlobalPlayers = gpConditions.length > 0
    ? await db.select().from(globalPlayersTable).where(or(...gpConditions)!).limit(10)
    : [];

  const memberConditions = [];
  if (report.submittedMobile) memberConditions.push(eq(membersTable.primaryMobile, report.submittedMobile));
  if (report.targetMemberId) memberConditions.push(eq(membersTable.id, report.targetMemberId));
  for (const gp of matchingGlobalPlayers) {
    if (gp.ownerMemberId) memberConditions.push(eq(membersTable.id, gp.ownerMemberId));
  }

  const matchingMembers = memberConditions.length > 0
    ? await db
        .select({
          id: membersTable.id,
          displayName: membersTable.displayName,
          primaryMobile: membersTable.primaryMobile,
          isMobileVerified: membersTable.isMobileVerified,
          primaryEmail: membersTable.primaryEmail,
          accountStatus: membersTable.accountStatus,
          createdAt: membersTable.createdAt,
        })
        .from(membersTable)
        .where(or(...memberConditions)!)
        .limit(10)
    : [];

  const playerConditions = [];
  if (report.playerId) playerConditions.push(eq(playersTable.id, report.playerId));
  if (report.globalPlayerId) playerConditions.push(eq(playersTable.globalPlayerId, report.globalPlayerId));
  if (report.submittedMobile) {
    const ten = report.submittedMobile.startsWith("91") ? report.submittedMobile.slice(2) : report.submittedMobile;
    playerConditions.push(inArray(playersTable.mobileNumber, [report.submittedMobile, ten]));
  }

  const historicalRegistrations = playerConditions.length > 0
    ? await db
        .select({
          id: playersTable.id,
          tournamentId: playersTable.tournamentId,
          tournamentName: tournamentsTable.name,
          name: playersTable.name,
          mobileNumber: playersTable.mobileNumber,
          email: playersTable.email,
          city: playersTable.city,
          role: playersTable.role,
          globalPlayerId: playersTable.globalPlayerId,
          status: playersTable.status,
          createdAt: playersTable.createdAt,
        })
        .from(playersTable)
        .leftJoin(tournamentsTable, eq(tournamentsTable.id, playersTable.tournamentId))
        .where(or(...playerConditions)!)
        .orderBy(desc(playersTable.createdAt))
        .limit(50)
    : [];

  res.json({
    report,
    matchingGlobalPlayers,
    matchingMembers,
    historicalRegistrations,
  });
});

/**
 * Admin: Update identity report status, notes, or resolution.
 */
router.patch("/auth/admin/identity-reports/:id", requireAdmin, async (req: Request, res: Response) => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid report ID" });
    return;
  }

  const schema = z.object({
    status: z.enum(IDENTITY_REPORT_STATUSES).optional(),
    adminNotes: z.string().max(2000).nullable().optional(),
    resolutionSummary: z.string().max(1000).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid update payload" });
    return;
  }
  const d = parsed.data;

  const [existing] = await db
    .select()
    .from(playerIdentityReportsTable)
    .where(eq(playerIdentityReportsTable.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Report not found" });
    return;
  }

  const now = new Date();
  const adminLabel = req.jwtUser?.adminLevel === "data_entry" ? "data_entry_admin" : "master_admin";
  const history = Array.isArray(existing.resolutionHistoryJson) ? [...existing.resolutionHistoryJson] : [];
  history.push({
    action: d.status ? `status:${d.status}` : "note_updated",
    actor: adminLabel,
    note: d.resolutionSummary ?? d.adminNotes ?? undefined,
    at: now.toISOString(),
  });

  const isTerminal = d.status === "resolved" || d.status === "rejected";
  const [updated] = await db
    .update(playerIdentityReportsTable)
    .set({
      ...(d.status !== undefined ? { status: d.status } : {}),
      ...(d.adminNotes !== undefined ? { adminNotes: d.adminNotes } : {}),
      ...(d.resolutionSummary !== undefined ? { resolutionSummary: d.resolutionSummary } : {}),
      assignedAdminId: adminLabel,
      resolutionHistoryJson: history,
      ...(isTerminal ? { resolvedBy: adminLabel, resolvedAt: now } : {}),
      updatedAt: now,
    })
    .where(eq(playerIdentityReportsTable.id, id))
    .returning();

  auditLog(req, {
    category: "security",
    action: "identity_report.updated",
    summary: `Identity report ${existing.reportCode} updated to ${updated!.status}`,
    tournamentId: existing.tournamentId ?? null,
    playerId: existing.playerId ?? null,
    resource: { type: "identity_report", id },
    before: { status: existing.status, adminNotes: existing.adminNotes },
    after: { status: updated!.status, adminNotes: updated!.adminNotes },
  });

  res.json(updated);
});

/**
 * Super-Admin ONLY: Canonical mobile-number correction.
 * - Requires mandatory reason.
 * - Blocks overwriting another claimed/verified identity.
 * - Updates members, member_auth_identities, global_players, and optionally tournament players.
 * - Revokes all active member sessions for the affected member.
 * - Emits immutable critical audit event.
 */
router.post(
  "/auth/admin/identity/correct-mobile",
  requireMasterAdmin,
  async (req: Request, res: Response) => {
    const schema = z.object({
      globalPlayerId: z.string().min(1),
      newMobileNumber: z.string().min(1),
      reason: z.string().trim().min(5, "A detailed reason (min 5 characters) is mandatory."),
      reportId: z.number().int().positive().optional(),
      updateTournamentPlayers: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
      return;
    }

    const mobileParsed = parseIndianMobile(parsed.data.newMobileNumber);
    if (!mobileParsed.ok) {
      res.status(400).json({ error: mobileParsed.error, field: "newMobileNumber" });
      return;
    }
    const newMobile = mobileParsed.normalized;

    const [gp] = await db
      .select()
      .from(globalPlayersTable)
      .where(eq(globalPlayersTable.id, parsed.data.globalPlayerId))
      .limit(1);

    if (!gp) {
      res.status(404).json({ error: "Global Player not found" });
      return;
    }

    // Conflict check: is newMobile already claimed/owned by a DIFFERENT global_player or verified member?
    const [conflictingGp] = await db
      .select()
      .from(globalPlayersTable)
      .where(and(eq(globalPlayersTable.mobileNumber, newMobile), ne(globalPlayersTable.id, gp.id)))
      .limit(1);

    if (conflictingGp) {
      res.status(409).json({
        error: `Mobile ${newMobile} is already assigned to Global Player ${conflictingGp.id} (${conflictingGp.canonicalName}). Duplicate-resolution review is required before reassignment.`,
        code: "MOBILE_CONFLICT_GLOBAL_PLAYER",
        conflictingGlobalPlayerId: conflictingGp.id,
      });
      return;
    }

    const [conflictingMember] = await db
      .select()
      .from(membersTable)
      .where(
        and(
          eq(membersTable.primaryMobile, newMobile),
          eq(membersTable.isMobileVerified, true),
          ...(gp.ownerMemberId ? [ne(membersTable.id, gp.ownerMemberId)] : []),
        ),
      )
      .limit(1);

    if (conflictingMember) {
      res.status(409).json({
        error: `Mobile ${newMobile} is already verified and claimed by Member ${conflictingMember.id}. Direct reassignment is blocked.`,
        code: "MOBILE_ALREADY_CLAIMED",
        conflictingMemberId: conflictingMember.id,
      });
      return;
    }

    const previousMobile = gp.mobileNumber;
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(globalPlayersTable)
        .set({ mobileNumber: newMobile, updatedAt: now })
        .where(eq(globalPlayersTable.id, gp.id));

      if (gp.ownerMemberId) {
        await tx
          .update(membersTable)
          .set({ primaryMobile: newMobile, isMobileVerified: true, updatedAt: now })
          .where(eq(membersTable.id, gp.ownerMemberId));

        await tx
          .update(memberAuthIdentitiesTable)
          .set({ normalizedIdentifier: newMobile, updatedAt: now })
          .where(
            and(
              eq(memberAuthIdentitiesTable.memberId, gp.ownerMemberId),
              inArray(memberAuthIdentitiesTable.provider, ["phone_otp", "pin"]),
            ),
          );

        await revokeAllMemberSessions(tx, gp.ownerMemberId);
      }

      if (parsed.data.updateTournamentPlayers) {
        await tx
          .update(playersTable)
          .set({ mobileNumber: newMobile })
          .where(eq(playersTable.globalPlayerId, gp.id));
      }

      if (parsed.data.reportId) {
        const [rep] = await tx
          .select()
          .from(playerIdentityReportsTable)
          .where(eq(playerIdentityReportsTable.id, parsed.data.reportId))
          .limit(1);
        if (rep) {
          const hist = Array.isArray(rep.resolutionHistoryJson) ? [...rep.resolutionHistoryJson] : [];
          hist.push({
            action: "mobile_corrected",
            actor: "master_admin",
            note: `Canonical mobile changed for ${gp.id}: ${parsed.data.reason}`,
            at: now.toISOString(),
          });
          await tx
            .update(playerIdentityReportsTable)
            .set({
              status: "resolved",
              resolutionSummary: `Canonical mobile updated to ${newMobile}`,
              resolutionHistoryJson: hist,
              resolvedBy: "master_admin",
              resolvedAt: now,
              updatedAt: now,
            })
            .where(eq(playerIdentityReportsTable.id, rep.id));
        }
      }
    });

    auditLog(req, {
      category: "security",
      action: "player_identity.mobile_corrected",
      severity: "critical",
      reason: parsed.data.reason,
      summary: `Canonical mobile corrected for Global Player ${gp.id}`,
      resource: { type: "global_player", id: gp.id },
      before: { mobileNumber: previousMobile, ownerMemberId: gp.ownerMemberId },
      after: { mobileNumber: newMobile, ownerMemberId: gp.ownerMemberId },
      metadata: {
        reportId: parsed.data.reportId ?? null,
        sessionsRevoked: Boolean(gp.ownerMemberId),
      },
    });

    res.json({
      ok: true,
      globalPlayerId: gp.id,
      previousMobile,
      newMobile,
      sessionsRevoked: Boolean(gp.ownerMemberId),
    });
  },
);

/**
 * Admin: List Global Player identities with ownership & verification status.
 */
router.get("/auth/admin/player-identities", requireAdmin, async (req: Request, res: Response) => {
  const ownershipStatus = String(req.query.ownershipStatus ?? "").trim();
  const q = String(req.query.q ?? "").trim();

  const conditions = [];
  if (ownershipStatus && ownershipStatus !== "all") {
    conditions.push(eq(globalPlayersTable.ownershipStatus, ownershipStatus));
  }
  if (q) {
    conditions.push(
      or(
        ilike(globalPlayersTable.canonicalName, `%${q}%`),
        ilike(globalPlayersTable.mobileNumber, `%${q}%`),
        ilike(globalPlayersTable.id, `%${q}%`),
      )!,
    );
  }

  const rows = await db
    .select({
      id: globalPlayersTable.id,
      canonicalName: globalPlayersTable.canonicalName,
      mobileNumber: globalPlayersTable.mobileNumber,
      email: globalPlayersTable.email,
      city: globalPlayersTable.city,
      sport: globalPlayersTable.sport,
      defaultRole: globalPlayersTable.defaultRole,
      ownershipStatus: globalPlayersTable.ownershipStatus,
      ownerMemberId: globalPlayersTable.ownerMemberId,
      claimedAt: globalPlayersTable.claimedAt,
      verifiedAt: globalPlayersTable.verifiedAt,
      createdAt: globalPlayersTable.createdAt,
    })
    .from(globalPlayersTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(globalPlayersTable.updatedAt))
    .limit(200);

  res.json(rows);
});

/**
 * Admin: Identity & PIN audit history (secrets never logged).
 */
router.get("/auth/admin/identity-audit-history", requireAdmin, async (req: Request, res: Response) => {
  const tournamentId = req.query.tournamentId ? parseInt(String(req.query.tournamentId), 10) : NaN;
  const conditions = [
    or(
      sql`${platformAuditEventsTable.eventAction} LIKE 'player_identity.%'`,
      sql`${platformAuditEventsTable.eventAction} LIKE 'player_pin.%'`,
      sql`${platformAuditEventsTable.eventAction} LIKE 'identity_report.%'`,
      eq(platformAuditEventsTable.eventAction, "player.self_updated"),
      eq(platformAuditEventsTable.eventAction, "player.self_updated_closed"),
    )!,
  ];
  if (!isNaN(tournamentId)) {
    conditions.push(eq(platformAuditEventsTable.tournamentId, tournamentId));
  }

  const rows = await db
    .select()
    .from(platformAuditEventsTable)
    .where(and(...conditions))
    .orderBy(desc(platformAuditEventsTable.occurredAt))
    .limit(150);

  res.json(rows);
});

export default router;
