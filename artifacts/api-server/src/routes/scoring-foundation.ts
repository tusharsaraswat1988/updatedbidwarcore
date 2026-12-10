import { Router } from "express";
import { z } from "zod";
import { requireTournamentOrganizer, isTournamentOrganizer } from "../middleware/require-organizer";
import {
  requireScorerFromRequest,
  assertScorerCanScore,
  assertScorerMayAccessTournament,
  ScorerAuthError,
} from "../lib/scorer-auth";
import {
  assertSessionOwnsMatchLock,
  ScorerLockError,
} from "../lib/scorer-match-locks";
import {
  createScoringOfficial,
  createScoringVenue,
  deleteScoringOfficial,
  deleteScoringVenue,
  generateScoringDraw,
  getMatchSquads,
  getPublicTournamentSchedule,
  listScoringDraws,
  listScoringFixtures,
  listScoringGroups,
  listScoringOfficials,
  listScoringVenues,
  setMatchSquad,
  updateScoringOfficial,
  updateScoringVenue,
} from "../lib/scoring-foundation-service";
import { ScoringServiceError } from "../lib/scoring-service";
import { scoringFeatureMiddleware } from "../lib/scoring-feature";
import { eq } from "drizzle-orm";
import { db, tournamentsTable } from "@workspace/db";
import { requireSportModule } from "../middleware/require-module";

const router = Router({ mergeParams: true });

router.use(scoringFeatureMiddleware);

function tid(req: { params: Record<string, any> }): number | null {
  const n = parseInt(String(req.params.tournamentId ?? req.params.id), 10);
  return Number.isNaN(n) ? null : n;
}

router.use(async (req, res, next) => {
  const tournamentId = tid(req);
  if (tournamentId == null) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }
  const [tournament] = await db
    .select({
      id: tournamentsTable.id,
      auctionEnabled: tournamentsTable.auctionEnabled,
      scoringEnabled: tournamentsTable.scoringEnabled,
      sport: tournamentsTable.sport,
    })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId))
    .limit(1);

  if (!requireSportModule(res, tournament, "cricket")) return;
  next();
});

function handleError(res: import("express").Response, err: unknown) {
  if (err instanceof ScoringServiceError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  throw err;
}

async function requireOrganizer(req: import("express").Request, res: import("express").Response, tournamentId: number) {
  return requireTournamentOrganizer(req, res, tournamentId);
}

// ─── Public ───────────────────────────────────────────────────────────────────

router.get("/public/schedule", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }
  try {
    const data = await getPublicTournamentSchedule(tournamentId);
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// ─── Venues ───────────────────────────────────────────────────────────────────

router.get("/venues", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;
  try {
    res.json(await listScoringVenues(tournamentId));
  } catch (err) {
    handleError(res, err);
  }
});

router.post("/venues", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  const schema = z.object({
    name: z.string().min(1),
    city: z.string().nullable().optional(),
    address: z.string().nullable().optional(),
    surfaceType: z.string().nullable().optional(),
    sortOrder: z.number().int().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });

  try {
    const row = await createScoringVenue(tournamentId, parsed.data);
    res.status(201).json(row);
  } catch (err) {
    handleError(res, err);
  }
});

router.patch("/venues/:venueId", async (req, res) => {
  const tournamentId = tid(req);
  const venueId = parseInt(req.params.venueId, 10);
  if (!tournamentId || Number.isNaN(venueId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  const schema = z.object({
    name: z.string().min(1).optional(),
    city: z.string().nullable().optional(),
    address: z.string().nullable().optional(),
    surfaceType: z.string().nullable().optional(),
    status: z.string().optional(),
    sortOrder: z.number().int().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });

  try {
    res.json(await updateScoringVenue(tournamentId, venueId, parsed.data));
  } catch (err) {
    handleError(res, err);
  }
});

router.delete("/venues/:venueId", async (req, res) => {
  const tournamentId = tid(req);
  const venueId = parseInt(req.params.venueId, 10);
  if (!tournamentId || Number.isNaN(venueId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;
  try {
    res.json(await deleteScoringVenue(tournamentId, venueId));
  } catch (err) {
    handleError(res, err);
  }
});

// ─── Officials ────────────────────────────────────────────────────────────────

router.get("/officials", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;
  try {
    res.json(await listScoringOfficials(tournamentId));
  } catch (err) {
    handleError(res, err);
  }
});

router.post("/officials", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  const schema = z.object({
    name: z.string().min(1),
    role: z.enum(["umpire", "scorer", "referee", "match_referee"]).optional(),
    mobile: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    pin: z.string().min(4).max(32).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });

  try {
    res.status(201).json(await createScoringOfficial(tournamentId, parsed.data));
  } catch (err) {
    handleError(res, err);
  }
});

router.patch("/officials/:officialId", async (req, res) => {
  const tournamentId = tid(req);
  const officialId = parseInt(req.params.officialId, 10);
  if (!tournamentId || Number.isNaN(officialId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  const schema = z.object({
    name: z.string().min(1).optional(),
    role: z.string().optional(),
    mobile: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    pin: z.string().min(4).max(32).nullable().optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });

  try {
    res.json(await updateScoringOfficial(tournamentId, officialId, parsed.data));
  } catch (err) {
    handleError(res, err);
  }
});

router.post("/officials/:officialId/reset-login-lockout", async (req, res) => {
  const tournamentId = tid(req);
  const officialId = parseInt(req.params.officialId, 10);
  if (!tournamentId || Number.isNaN(officialId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  try {
    const officials = await listScoringOfficials(tournamentId);
    const target = officials.find((o) => o.id === officialId);
    if (!target || !target.scorerAccountId) {
      return void res.status(404).json({ error: "Scorer not found" });
    }
    const { clearScorerLoginLockoutForTournament } = await import("../lib/scorer-auth");
    const result = await clearScorerLoginLockoutForTournament(tournamentId, target.scorerAccountId);
    res.json({ ok: true, cleared: result.cleared });
  } catch (err) {
    handleError(res, err);
  }
});

router.post("/officials/:officialId/unlock-scorer", async (req, res) => {
  const tournamentId = tid(req);
  const officialId = parseInt(req.params.officialId, 10);
  if (!tournamentId || Number.isNaN(officialId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  try {
    const { unlockScorerForTournament } = await import("../lib/scorer-auth");
    const actorId = String((req as any).user?.id || (req as any).session?.organizerId || "organizer");
    const result = await unlockScorerForTournament({
      tournamentId,
      officialId,
      actorId,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

router.delete("/officials/:officialId", async (req, res) => {
  const tournamentId = tid(req);
  const officialId = parseInt(req.params.officialId, 10);
  if (!tournamentId || Number.isNaN(officialId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;
  try {
    res.json(await deleteScoringOfficial(tournamentId, officialId));
  } catch (err) {
    handleError(res, err);
  }
});

// ─── Draws & fixtures ─────────────────────────────────────────────────────────

router.get("/draws", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;
  try {
    res.json(await listScoringDraws(tournamentId));
  } catch (err) {
    handleError(res, err);
  }
});

router.get("/fixtures", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  const drawIdRaw = req.query.drawId;
  const drawId = drawIdRaw != null ? parseInt(String(drawIdRaw), 10) : undefined;

  try {
    res.json(await listScoringFixtures(tournamentId, Number.isFinite(drawId) ? drawId : undefined));
  } catch (err) {
    handleError(res, err);
  }
});

router.get("/draws/:drawId/groups", async (req, res) => {
  const tournamentId = tid(req);
  const drawId = parseInt(req.params.drawId, 10);
  if (!tournamentId || Number.isNaN(drawId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }
  if (!(await requireOrganizer(req, res, tournamentId))) return;
  try {
    res.json(await listScoringGroups(tournamentId, drawId));
  } catch (err) {
    handleError(res, err);
  }
});

const groupSchema = z.object({
  name: z.string().min(1),
  teamIds: z.array(z.number().int().positive()).min(2),
});

router.post("/draws/generate", async (req, res) => {
  const tournamentId = tid(req);
  if (!tournamentId) return void res.status(400).json({ error: "Invalid tournament ID" });
  if (!(await requireOrganizer(req, res, tournamentId))) return;

  const schema = z.object({
    name: z.string().min(1),
    format: z.enum(["round_robin", "league", "knockout", "league_knockout"]),
    teamIds: z.array(z.number().int().positive()).min(2),
    groups: z.array(groupSchema).optional(),
    rulePresetId: z.number().int().positive().nullable().optional(),
    oversLimit: z.number().int().positive().max(50).optional(),
    venueId: z.number().int().positive().nullable().optional(),
    startDate: z.string().datetime().nullable().optional(),
    matchesPerDay: z.number().int().positive().max(20).optional(),
    createMatches: z.boolean().optional(),
    officials: z
      .object({
        scorers: z.array(z.number().int().positive()).optional(),
        matchReferee: z.number().int().positive().nullable().optional(),
      })
      .optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });

  try {
    const result = await generateScoringDraw({
      tournamentId,
      ...parsed.data,
      createMatches: parsed.data.createMatches ?? true,
    });
    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
});

// ─── Match squads ─────────────────────────────────────────────────────────────

router.get("/matches/:matchId/squads", async (req, res) => {
  const tournamentId = tid(req);
  const matchId = parseInt(req.params.matchId, 10);
  if (!tournamentId || Number.isNaN(matchId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }

  const [tournament] = await db
    .select({ organizerId: tournamentsTable.organizerId })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId))
    .limit(1);

  const isOrganizer = !!tournament && isTournamentOrganizer(req, tournamentId, tournament.organizerId);
  if (!isOrganizer) {
    try {
      const scorerAuth = await requireScorerFromRequest(req);
      assertScorerMayAccessTournament(scorerAuth.scorerId, tournamentId);
    } catch (e) {
      if (e instanceof ScorerAuthError) {
        return void res.status(e.status).json({ error: e.message, code: e.code });
      }
      return void res.status(401).json({ error: "Authentication required", code: "AUTH_REQUIRED" });
    }
  }

  try {
    res.json(await getMatchSquads(tournamentId, matchId));
  } catch (err) {
    handleError(res, err);
  }
});

router.put("/matches/:matchId/squads/:teamId", async (req, res) => {
  const tournamentId = tid(req);
  const matchId = parseInt(req.params.matchId, 10);
  const teamId = parseInt(req.params.teamId, 10);
  if (!tournamentId || Number.isNaN(matchId) || Number.isNaN(teamId)) {
    return void res.status(400).json({ error: "Invalid ID" });
  }

  const [tournament] = await db
    .select({ organizerId: tournamentsTable.organizerId })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId))
    .limit(1);

  const isOrganizer = !!tournament && isTournamentOrganizer(req, tournamentId, tournament.organizerId);
  let actor: { type: "organizer" | "scorer"; id?: string | null };
  let lease:
    | {
        scorerId: number;
        sessionId: string;
        leaseId?: string | null;
        leaseVersion?: number | null;
      }
    | undefined;

  if (isOrganizer) {
    actor = {
      type: "organizer",
      id: String((req as any).user?.id ?? tournament?.organizerId ?? "organizer"),
    };
  } else {
    try {
      const scorerAuth = await requireScorerFromRequest(req);
      assertScorerCanScore(scorerAuth);
      await assertScorerMayAccessTournament(scorerAuth.scorerId, tournamentId);
      await assertSessionOwnsMatchLock({ matchId, sessionId: scorerAuth.sessionId });
      actor = { type: "scorer", id: String(scorerAuth.scorerId) };
      lease = {
        scorerId: scorerAuth.scorerId,
        sessionId: scorerAuth.sessionId,
      };
    } catch (e) {
      if (e instanceof ScorerAuthError) {
        return void res.status(e.status).json({ error: e.message, code: e.code });
      }
      if (e instanceof ScorerLockError) {
        const code =
          e.code === "MATCH_LOCKED" || e.code === "SCORER_LEASE_REVOKED"
            ? "MATCH_LOCKED"
            : "MATCH_LOCK_REQUIRED";
        return void res.status(409).json({ error: e.message, code, message: e.message });
      }
      return void res.status(401).json({ error: "Authentication required", code: "AUTH_REQUIRED" });
    }
  }

  const schema = z.object({
    playingXi: z.array(z.number().int().positive()).min(1).max(20),
    bench: z.array(z.number().int().positive()).max(20).default([]),
    battingOrder: z.array(z.number().int().positive()).optional(),
    captainId: z.number().int().positive().nullable().optional(),
    wicketKeeperId: z.number().int().positive().nullable().optional(),
    expectedSequence: z.number().int().min(0).optional(),
    correlationId: z.string().uuid().optional(),
    leaseId: z.string().optional(),
    leaseVersion: z.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });

  const { expectedSequence, correlationId, leaseId, leaseVersion, ...squadData } = parsed.data;
  if (lease) {
    lease.leaseId = leaseId ?? null;
    lease.leaseVersion = leaseVersion ?? null;
  }

  try {
    res.json(
      await setMatchSquad(tournamentId, matchId, teamId, squadData, {
        actor,
        lease,
        expectedSequence,
        correlationId,
      }),
    );
  } catch (err) {
    if (err instanceof ScorerLockError) {
      const code =
        err.code === "MATCH_LOCKED" || err.code === "SCORER_LEASE_REVOKED"
          ? "MATCH_LOCKED"
          : "MATCH_LOCK_REQUIRED";
      return void res.status(409).json({ error: err.message, code, message: err.message });
    }
    handleError(res, err);
  }
});

export default router;
