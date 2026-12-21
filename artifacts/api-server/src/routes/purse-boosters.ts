import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db } from "@workspace/db";
import {
  purseBoostersTable,
  teamsTable,
  tournamentsTable,
  auctionSessionsTable,
} from "@workspace/db";
import { and, desc, eq, like, or } from "drizzle-orm";
import { z } from "zod";
import { requireTournamentOrganizer, canAccessPrivateTournamentData } from "../middleware/require-organizer";
import { requireAuctionModule } from "../middleware/require-module";
import { validateTeamBelongsToTournament } from "../lib/team-tournament-guard";
import {
  defaultPurseBoosterApplyReason,
  parseAuditReason,
  resolveAuditReasonWithDefault,
} from "../lib/audit-reason";
import { auditLog, resolveActor } from "../lib/audit-service";
import {
  computeEffectiveCapacity,
  getActiveBoosterTotal,
  validateCancelBooster,
} from "../lib/purse-capacity";
import {
  createLedPurseBoosterOverlay,
  parseLedPurseBoosterOverlay,
  replayLedPurseBoosterOverlay,
  type LedPurseBoosterTeamLine,
} from "@workspace/api-base";
import { broadcastState } from "./auction";
import { bumpAuctionRevisionInTx, getOrCreateSessionInTx, lockAuctionMutation } from "../lib/auction-mutation-lock";
import { logger } from "../lib/logger";
import { invalidateTournamentInsightsCache } from "../lib/tournament-insights";

const router = Router();

function boosterToOrganizerJson(b: typeof purseBoostersTable.$inferSelect) {
  return {
    id: b.id,
    localUuid: b.localUuid,
    tournamentId: b.tournamentId,
    teamId: b.teamId,
    amount: b.amount,
    reason: b.reason,
    status: b.status,
    createdByLabel: b.createdByLabel,
    createdAt: b.createdAt.toISOString(),
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    cancelReason: b.cancelReason,
    previousCapacity: b.previousCapacity,
    newCapacity: b.newCapacity,
  };
}

function boosterToPublicJson(b: typeof purseBoostersTable.$inferSelect) {
  return {
    id: b.id,
    teamId: b.teamId,
    amount: b.amount,
    status: b.status,
    createdAt: b.createdAt.toISOString(),
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    previousCapacity: b.previousCapacity,
    newCapacity: b.newCapacity,
  };
}

function capacitySnapshot(originalPurse: number, boosterTotal: number, purseUsed: number) {
  const effectiveCapacity = computeEffectiveCapacity(originalPurse, boosterTotal);
  return {
    originalPurse,
    boosterTotal,
    effectiveCapacity,
    purseUsed,
    purseRemaining: effectiveCapacity - purseUsed,
  };
}

// GET all boosters (organizer — includes reason)
router.get("/tournaments/:tournamentId/purse-boosters", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const teamIdParam = req.query.teamId;
  const statusParam = typeof req.query.status === "string" ? req.query.status : undefined;

  const conditions = [eq(purseBoostersTable.tournamentId, tid)];
  if (teamIdParam != null && teamIdParam !== "") {
    const parsedTeamId = parseInt(String(teamIdParam));
    if (!isNaN(parsedTeamId)) {
      const teamCheck = await validateTeamBelongsToTournament(tid, parsedTeamId);
      if (!teamCheck.ok) {
        res.status(teamCheck.status).json({ error: teamCheck.error });
        return;
      }
      conditions.push(eq(purseBoostersTable.teamId, parsedTeamId));
    }
  }
  if (statusParam) conditions.push(eq(purseBoostersTable.status, statusParam));

  const rows = await db
    .select()
    .from(purseBoostersTable)
    .where(and(...conditions))
    .orderBy(desc(purseBoostersTable.createdAt));

  res.json(rows.map(boosterToOrganizerJson));
});

// GET team boosters — public/owner view (no reason)
router.get("/tournaments/:tournamentId/teams/:teamId/purse-boosters", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const teamId = parseInt(req.params.teamId);
  if (isNaN(tid) || isNaN(teamId)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const [team] = await db
    .select()
    .from(teamsTable)
    .where(and(eq(teamsTable.id, teamId), eq(teamsTable.tournamentId, tid)));
  if (!team) { res.status(404).json({ error: "Team not found" }); return; }

  const rows = await db
    .select()
    .from(purseBoostersTable)
    .where(and(eq(purseBoostersTable.tournamentId, tid), eq(purseBoostersTable.teamId, teamId)))
    .orderBy(desc(purseBoostersTable.createdAt));

  const isOrganizer = await canAccessPrivateTournamentData(req, tid);
  res.json(isOrganizer ? rows.map(boosterToOrganizerJson) : rows.map(boosterToPublicJson));
});

// POST apply purse booster(s)
router.post("/tournaments/:tournamentId/purse-boosters", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const schema = z.object({
    target: z.enum(["single", "all"]),
    teamId: z.number().int().optional(),
    amount: z.number().int().positive("Amount must be greater than zero"),
    reason: z.string().optional(),
    showOnLed: z.boolean().optional().default(true),
    clientRequestId: z.string().uuid().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    return;
  }

  if (!parsed.data.clientRequestId) {
    res.status(426).json({
      error: "A newer version of BidWar is live. Please refresh this page (Ctrl+R) before continuing.",
      code: "upgrade_required",
    });
    return;
  }

  const { target, amount, showOnLed, clientRequestId } = parsed.data;

  const reasonResult = resolveAuditReasonWithDefault(
    req.body,
    defaultPurseBoosterApplyReason(target),
  );
  if (!reasonResult.ok) {
    res.status(400).json({ error: reasonResult.error });
    return;
  }
  const auditReason = reasonResult.reason;
  if (target === "single" && !parsed.data.teamId) {
    res.status(400).json({ error: "teamId is required when target is single" });
    return;
  }

  let targetTeams: Array<typeof teamsTable.$inferSelect>;
  if (target === "all") {
    targetTeams = await db.select().from(teamsTable).where(eq(teamsTable.tournamentId, tid));
    if (targetTeams.length === 0) {
      res.status(400).json({ error: "No teams in tournament" });
      return;
    }
  } else {
    const [team] = await db
      .select()
      .from(teamsTable)
      .where(and(eq(teamsTable.id, parsed.data.teamId!), eq(teamsTable.tournamentId, tid)));
    if (!team) { res.status(404).json({ error: "Team not found" }); return; }
    targetTeams = [team];
  }

  const actor = resolveActor(req, tid)!;
  const applied: Array<{
    boosterId: number;
    teamId: number;
    teamName: string;
    amount: number;
    previousCapacity: number;
    newCapacity: number;
  }> = [];

  let lastNotification: {
    id: number;
    teamId: number;
    teamName: string;
    amount: number;
    previousCapacity: number;
    newCapacity: number;
    appliedAt: string;
  } | null = null;

  const batchId = randomUUID();
  type AppliedBooster = {
    boosterId: number;
    teamId: number;
    teamName: string;
    amount: number;
    previousCapacity: number;
    newCapacity: number;
  };

  class BoosterIdempotencyError extends Error {
    constructor(readonly code: "idempotency_payload_mismatch" | "idempotency_incomplete_or_conflict") {
      super("clientRequestId already used with conflicting or incomplete parameters");
    }
  }

  let txResult: { applied: AppliedBooster[]; replayed: boolean };
  try {
    txResult = await db.transaction(async (tx) => {
      await lockAuctionMutation(tx, tid);

      const existing = await tx
        .select()
        .from(purseBoostersTable)
        .where(
          or(
            eq(purseBoostersTable.localUuid, clientRequestId),
            like(purseBoostersTable.localUuid, `${clientRequestId}:%`),
          ),
        );

      if (existing.length > 0) {
        if (existing.some((row) => row.tournamentId !== tid)) {
          throw new BoosterIdempotencyError("idempotency_payload_mismatch");
        }
        const teamById = new Map(targetTeams.map((t) => [t.id, t]));
        if (target === "single") {
          const only = existing[0]!;
          if (
            existing.length !== 1 ||
            only.localUuid !== clientRequestId ||
            only.teamId !== targetTeams[0]!.id ||
            only.amount !== amount
          ) {
            throw new BoosterIdempotencyError("idempotency_payload_mismatch");
          }
          return {
            replayed: true,
            applied: [
              {
                boosterId: only.id,
                teamId: only.teamId,
                teamName: teamById.get(only.teamId)?.name ?? "Team",
                amount: only.amount,
                previousCapacity: only.previousCapacity,
                newCapacity: only.newCapacity,
              },
            ],
          };
        }

        // target === "all": require complete, exact match for every expected team
        const expectedByUuid = new Map(targetTeams.map((t) => [`${clientRequestId}:${t.id}`, t]));
        const allMatch =
          existing.length === targetTeams.length &&
          existing.every(
            (row) => expectedByUuid.has(row.localUuid) && row.amount === amount,
          );
        if (!allMatch) {
          throw new BoosterIdempotencyError("idempotency_incomplete_or_conflict");
        }
        return {
          replayed: true,
          applied: existing.map((row) => ({
            boosterId: row.id,
            teamId: row.teamId,
            teamName: teamById.get(row.teamId)?.name ?? "Team",
            amount: row.amount,
            previousCapacity: row.previousCapacity,
            newCapacity: row.newCapacity,
          })),
        };
      }

      const appliedTx: AppliedBooster[] = [];
      let lastNotificationTx: {
        id: number;
        teamId: number;
        teamName: string;
        amount: number;
        previousCapacity: number;
        newCapacity: number;
        appliedAt: string;
      } | null = null;

      for (const team of targetTeams) {
        const boosterTotal = await getActiveBoosterTotal(tid, team.id);
        const previousCapacity = computeEffectiveCapacity(team.purse, boosterTotal);
        const newCapacity = previousCapacity + amount;
        const beforeSnap = capacitySnapshot(team.purse, boosterTotal, team.purseUsed);
        const afterSnap = capacitySnapshot(team.purse, boosterTotal + amount, team.purseUsed);
        const rowLocalUuid = target === "single" ? clientRequestId : `${clientRequestId}:${team.id}`;

        const [inserted] = await tx
          .insert(purseBoostersTable)
          .values({
            localUuid: rowLocalUuid,
            tournamentId: tid,
            teamId: team.id,
            amount,
            reason: auditReason,
            status: "active",
            createdByType: actor.type,
            createdById: actor.id,
            createdByLabel: actor.label,
            previousCapacity,
            newCapacity,
            origin: "cloud",
            syncState: "synced",
          })
          .returning();

        auditLog(req, {
          category: "finance",
          action: "finance.purse_booster_added",
          summary: `Purse booster +₹${amount.toLocaleString("en-IN")} applied to ${team.name}`,
          severity: "critical",
          reason: auditReason,
          tournamentId: tid,
          teamId: team.id,
          resource: { type: "purse_booster", id: inserted.id },
          before: beforeSnap,
          after: afterSnap,
          metadata: { amount, target, localUuid: inserted.localUuid },
          alertKey: "purse_booster",
        });

        appliedTx.push({
          boosterId: inserted.id,
          teamId: team.id,
          teamName: team.name,
          amount,
          previousCapacity,
          newCapacity,
        });

        lastNotificationTx = {
          id: inserted.id,
          teamId: team.id,
          teamName: team.name,
          amount,
          previousCapacity,
          newCapacity,
          appliedAt: inserted.createdAt.toISOString(),
        };
      }

      let ledOverlayJsonTx: string | null = null;
      if (showOnLed && appliedTx.length > 0) {
        const teamById = new Map(targetTeams.map((team) => [team.id, team]));
        const overlayTeams: LedPurseBoosterTeamLine[] = appliedTx.map((entry) => {
          const team = teamById.get(entry.teamId);
          return {
            teamId: entry.teamId,
            teamName: entry.teamName,
            shortCode: team?.shortCode || entry.teamName.slice(0, 3).toUpperCase(),
            color: team?.color ?? "#3B82F6",
            logoUrl: team?.logoUrl ?? null,
            previousCapacity: entry.previousCapacity,
            boosterAmount: entry.amount,
            newCapacity: entry.newCapacity,
          };
        });
        ledOverlayJsonTx = JSON.stringify(
          createLedPurseBoosterOverlay(target, amount, overlayTeams, { batchId }),
        );
      }

      await getOrCreateSessionInTx(tx, tid);
      await tx
        .update(auctionSessionsTable)
        .set({
          lastPurseBoosterJson: lastNotificationTx ? JSON.stringify(lastNotificationTx) : null,
          lastLedToastJson: ledOverlayJsonTx,
        })
        .where(eq(auctionSessionsTable.tournamentId, tid));
      await bumpAuctionRevisionInTx(tx, tid);

      return { applied: appliedTx, replayed: false };
    });
  } catch (err) {
    if (err instanceof BoosterIdempotencyError) {
      res.status(409).json({
        error: "clientRequestId already used with conflicting or incomplete parameters.",
        code: err.code,
      });
      return;
    }
    throw err;
  }

  let broadcastDegraded = false;
  if (!txResult.replayed) {
    try {
      await broadcastState(tid, ["purses"]);
    } catch (err) {
      broadcastDegraded = true;
      logger.error({ err, tournamentId: tid }, "Post-commit purse-booster broadcast failed");
    }
  }
  invalidateTournamentInsightsCache(tid);

  res.status(201).json({
    applied: txResult.applied,
    totalTeamsAffected: txResult.applied.length,
    ...(txResult.replayed ? { idempotentReplay: true } : {}),
    ...(broadcastDegraded ? { broadcastDegraded: true } : {}),
  });
});

router.post("/tournaments/:tournamentId/purse-boosters/replay-led", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  if (isNaN(tid)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const [session] = await db
    .select()
    .from(auctionSessionsTable)
    .where(eq(auctionSessionsTable.tournamentId, tid));
  if (!session) { res.status(404).json({ error: "Auction session not found" }); return; }

  const existing = parseLedPurseBoosterOverlay(session.lastLedToastJson, { includeExpired: true });
  if (!existing) {
    res.status(404).json({ error: "No purse booster LED animation to replay" });
    return;
  }

  const replayed = replayLedPurseBoosterOverlay(existing);
  await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    await tx
      .update(auctionSessionsTable)
      .set({ lastLedToastJson: JSON.stringify(replayed) })
      .where(eq(auctionSessionsTable.tournamentId, tid));
    await bumpAuctionRevisionInTx(tx, tid);
  });

  try {
    await broadcastState(tid);
  } catch (err) {
    logger.error({ err, tournamentId: tid }, "Post-commit replay-led broadcast failed");
  }
  res.json({ ok: true, replayKey: replayed.replayKey, expiresAt: replayed.expiresAt });
});

// POST cancel booster
router.post("/tournaments/:tournamentId/purse-boosters/:boosterId/cancel", async (req, res) => {
  const tid = parseInt(req.params.tournamentId);
  const boosterId = parseInt(req.params.boosterId);
  if (isNaN(tid) || isNaN(boosterId)) { res.status(400).json({ error: "Invalid ID" }); return; }
  if (!(await requireTournamentOrganizer(req, res, tid))) return;

  const [tournament] = await db
    .select()
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tid));
  if (!requireAuctionModule(res, tournament)) return;

  const cancelReasonResult = parseAuditReason(req.body, true);
  if (!cancelReasonResult.ok) {
    res.status(400).json({ error: cancelReasonResult.error });
    return;
  }

  const [booster] = await db
    .select()
    .from(purseBoostersTable)
    .where(and(eq(purseBoostersTable.id, boosterId), eq(purseBoostersTable.tournamentId, tid)));
  if (!booster) { res.status(404).json({ error: "Booster not found" }); return; }
  if (booster.status !== "active") {
    res.status(400).json({ error: "Booster is already cancelled" });
    return;
  }

  const [team] = await db
    .select()
    .from(teamsTable)
    .where(and(eq(teamsTable.id, booster.teamId), eq(teamsTable.tournamentId, tid)));
  if (!team) { res.status(404).json({ error: "Team not found" }); return; }

  const validation = await validateCancelBooster(
    tid,
    team.id,
    team.purse,
    team.purseUsed,
    booster.amount,
  );
  if (!validation.ok) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const boosterTotal = await getActiveBoosterTotal(tid, team.id);
  const beforeSnap = capacitySnapshot(team.purse, boosterTotal, team.purseUsed);
  const afterSnap = capacitySnapshot(team.purse, boosterTotal - booster.amount, team.purseUsed);

  const actor = resolveActor(req, tid)!;
  const now = new Date();

  const updated = await db.transaction(async (tx) => {
    await lockAuctionMutation(tx, tid);
    const [cancelled] = await tx
      .update(purseBoostersTable)
      .set({
        status: "cancelled",
        cancelledByType: actor.type,
        cancelledById: actor.id,
        cancelledByLabel: actor.label,
        cancelledAt: now,
        cancelReason: cancelReasonResult.reason,
      })
      .where(and(eq(purseBoostersTable.id, boosterId), eq(purseBoostersTable.status, "active")))
      .returning();
    if (!cancelled) return null;
    await bumpAuctionRevisionInTx(tx, tid);
    return cancelled;
  });
  if (!updated) {
    res.status(400).json({ error: "Booster is already cancelled" });
    return;
  }

  auditLog(req, {
    category: "finance",
    action: "finance.purse_booster_cancelled",
    summary: `Purse booster +₹${booster.amount.toLocaleString("en-IN")} cancelled for ${team.name}`,
    severity: "critical",
    reason: cancelReasonResult.reason,
    tournamentId: tid,
    teamId: team.id,
    resource: { type: "purse_booster", id: boosterId },
    before: beforeSnap,
    after: afterSnap,
    metadata: { amount: booster.amount, localUuid: booster.localUuid },
    alertKey: "purse_booster",
  });

  try {
    await broadcastState(tid, ["purses"]);
  } catch (err) {
    logger.error({ err, tournamentId: tid }, "Post-commit cancel purse-booster broadcast failed");
  }

  res.json(boosterToOrganizerJson(updated));
});

export default router;
