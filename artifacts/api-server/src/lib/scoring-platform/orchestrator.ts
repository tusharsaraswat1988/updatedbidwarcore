import { db } from "@workspace/db";
import {
  playersTable,
  scoringDlsCalculationsTable,
  scoringFixturesTable,
  scoringMatchSquadsTable,
  scoringMatchesTable,
  scoringSessionsTable,
  scorerMatchLocksTable,
  teamsTable,
} from "@workspace/db";
import {
  CricketEventType,
  buildCricketMatchSummary,
  resolveCricketUndoTarget,
  buildAuthoritativeCricketBroadcastEvent,
  type CricketAuthoritativeBroadcastEvent,
  assertExpectedSequence,
  getCurrentSequence,
  nextSequence,
  InvalidEventPayloadError,
  type ScoringEventEnvelope,
  type ScoringSportSlug,
  type CricketScoreboardState,
  buildMatchMetaFromRules,
  isCricketMatchTerminalState,
  deriveCricketMatchResult,
} from "@workspace/scoring-core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { broadcastScoringState } from "../scoring-broadcast";
import { ScoringPlatformError } from "./errors";
import { logger } from "../logger";
import {
  findMatchEventByCorrelationId,
  getNextEventSequence,
  loadMatchEvents,
  persistScoringEvent,
  persistScoringEventBatch,
  type PersistEventInput,
  rowToEnvelope,
} from "./event-store";
import { getScoringAdapter, runPostMatchProjectionPipeline } from "./projections";
import { parseScoringEvent, replayScoringMatchState } from "../scoring-platform";
import { isTerminalScoringMatchStatus } from "../scoring-match-terminal";
import {
  assertAuthoritativeScorerLease,
  isScorerLockHeartbeatFresh,
  ScorerLockError,
} from "../scorer-match-locks";
import {
  cricketLiveSlotsConflict,
  incompleteLiveMatchBlocksStart,
} from "../cricket-competition-scope";
import {
  lockTournamentLifecycleShared,
  lockCricketMatchExclusive,
  lockBadmintonMatchExclusive,
} from "../tournament-locks";

export type ScoringActor = {
  /** 'scorer' = dedicated Empire scorer acting on a locked match. */
  type: "organizer" | "admin" | "scorer_pin" | "scorer" | "system";
  id?: string | null;
};

export type AppendSingleEventInput = {
  tournamentId: number;
  matchId: number;
  sportSlug: ScoringSportSlug;
  eventType: string;
  payload: Record<string, unknown>;
  expectedSequence: number;
  actor: ScoringActor;
  correlationId?: string | null;
  matchMeta: unknown;
  lease?: {
    scorerId: number;
    sessionId: string;
    leaseId?: string | null;
    leaseVersion?: number | null;
  };
};

export type AppendEventBatchInput = {
  tournamentId: number;
  matchId: number;
  sportSlug: ScoringSportSlug;
  fixtureId?: number | null;
  actor: ScoringActor;
  events: Array<{ eventType: string; payload: Record<string, unknown> }>;
  /** incremental = processEvent chain from priorState; replay = full replay after persist */
  projectionMode: "incremental" | "replay";
  priorState?: unknown;
  matchMeta: unknown;
  lease?: {
    scorerId: number;
    sessionId: string;
    leaseId?: string | null;
    leaseVersion?: number | null;
  };
};

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === "23505";
}

async function persistDlsCalculation(
  matchId: number,
  tournamentId: number,
  payload: Record<string, unknown>,
): Promise<void> {
  const existing = await db
    .select({ id: scoringDlsCalculationsTable.id })
    .from(scoringDlsCalculationsTable)
    .where(eq(scoringDlsCalculationsTable.matchId, matchId));

  await db.insert(scoringDlsCalculationsTable).values({
    matchId,
    tournamentId,
    revision: existing.length + 1,
    inputsJson: payload,
    outputsJson: {
      parScore: payload.parScore,
      target: payload.target,
      revisedOvers: payload.revisedOvers,
    },
    reason: typeof payload.reason === "string" ? payload.reason : null,
  });
}

function actingScorerIdFromEvent(input: {
  lease?: { scorerId: number } | null;
  actor: ScoringActor;
}): number | null {
  if (input.lease?.scorerId != null) return input.lease.scorerId;
  if (input.actor.type === "scorer" && input.actor.id) {
    const parsed = Number(input.actor.id);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

async function ensureNoOtherLiveCricketMatch(
  tournamentId: number,
  matchId: number,
  actingScorerId: number | null,
): Promise<void> {
  const liveRows = await db
    .select()
    .from(scoringMatchesTable)
    .where(
      and(
        eq(scoringMatchesTable.tournamentId, tournamentId),
        eq(scoringMatchesTable.sportSlug, "cricket"),
        eq(scoringMatchesTable.status, "live"),
      ),
    );

  const current = liveRows.find((match) => match.id === matchId) ?? (
    await db
      .select()
      .from(scoringMatchesTable)
      .where(eq(scoringMatchesTable.id, matchId))
      .limit(1)
  )[0];

  const others = liveRows.filter((match) => match.id !== matchId);
  if (!current || others.length === 0) return;

  const fixtureIds = [current.fixtureId, ...others.map((match) => match.fixtureId)].filter(
    (id): id is number => id != null,
  );
  const fixtures =
    fixtureIds.length === 0
      ? []
      : await db
          .select({
            id: scoringFixturesTable.id,
            drawId: scoringFixturesTable.drawId,
          })
          .from(scoringFixturesTable)
          .where(inArray(scoringFixturesTable.id, fixtureIds));
  const drawByFixture = new Map(fixtures.map((fixture) => [fixture.id, fixture.drawId]));
  const candidateDrawId =
    current.fixtureId != null ? (drawByFixture.get(current.fixtureId) ?? null) : null;

  const conflicting = others.filter((match) => {
    const otherDrawId = match.fixtureId != null ? (drawByFixture.get(match.fixtureId) ?? null) : null;
    return cricketLiveSlotsConflict(candidateDrawId, otherDrawId);
  });
  if (conflicting.length === 0) return;

  const conflictingIds = conflicting.map((match) => match.id);
  const sessions = await db
    .select({
      matchId: scoringSessionsTable.matchId,
      stateJson: scoringSessionsTable.stateJson,
    })
    .from(scoringSessionsTable)
    .where(inArray(scoringSessionsTable.matchId, conflictingIds));
  const locks = await db
    .select({
      matchId: scorerMatchLocksTable.matchId,
      scorerId: scorerMatchLocksTable.scorerId,
      lastHeartbeatAt: scorerMatchLocksTable.lastHeartbeatAt,
    })
    .from(scorerMatchLocksTable)
    .where(inArray(scorerMatchLocksTable.matchId, conflictingIds));
  const sessionByMatch = new Map(sessions.map((row) => [row.matchId, row]));
  const lockByMatch = new Map(locks.map((row) => [row.matchId, row]));

  for (const otherLive of conflicting) {
    const otherDrawId =
      otherLive.fixtureId != null ? (drawByFixture.get(otherLive.fixtureId) ?? null) : null;
    const session = sessionByMatch.get(otherLive.id);
    let isLogicallyComplete = false;

    if (session?.stateJson) {
      const otherState = session.stateJson as CricketScoreboardState;
      const terminalCheck = isCricketMatchTerminalState(otherState);
      if (terminalCheck.valid) {
        const derived = deriveCricketMatchResult(otherState);
        if (!derived.isTie) {
          try {
            const matchMeta = buildMatchMetaFromRules({
              matchId: otherLive.id,
              tournamentId: otherLive.tournamentId,
              homeTeamId: otherLive.homeTeamId,
              awayTeamId: otherLive.awayTeamId,
              rules: (otherLive.rulesJson ?? {}) as Record<string, unknown>,
              ruleResolution:
                ((otherLive.runtimePrepMetadataJson as Record<string, unknown> | null)
                  ?.ruleResolution as Record<string, unknown> | null) ?? null,
              matchTypeId: otherLive.matchTypeId,
            });

            await appendSingleMatchEvent(
              {
                tournamentId,
                matchId: otherLive.id,
                sportSlug: "cricket",
                eventType: CricketEventType.MATCH_COMPLETED,
                payload: {
                  winnerTeamId: derived.winnerTeamId,
                  margin: derived.margin,
                  resultText: derived.resultText,
                  isTie: derived.isTie,
                },
                expectedSequence: otherState.lastSequence,
                actor: { type: "system", id: "auto_completion" },
                matchMeta,
              },
              otherLive,
            );
            continue;
          } catch (autoErr) {
            logger.warn(
              { err: autoErr, otherLiveMatchId: otherLive.id },
              "Auto-completion of logically finished match encountered error, falling back to operator recovery",
            );
            isLogicallyComplete = true;
          }
        } else {
          isLogicallyComplete = true;
        }
      }
    }

    if (!isLogicallyComplete) {
      const lock = lockByMatch.get(otherLive.id);
      const sessionStatus =
        session?.stateJson &&
        typeof (session.stateJson as { sessionStatus?: unknown }).sessionStatus === "string"
          ? ((session.stateJson as { sessionStatus: string }).sessionStatus)
          : null;
      const blocks = incompleteLiveMatchBlocksStart({
        sessionStatus,
        lockScorerId: lock?.scorerId ?? null,
        lockFresh: lock ? isScorerLockHeartbeatFresh(lock.lastHeartbeatAt) : false,
        actingScorerId,
      });
      if (!blocks) continue;
    }

    const scope =
      candidateDrawId != null && otherDrawId === candidateDrawId ? "competition" : "tournament";
    throw new ScoringPlatformError(
      `Match #${otherLive.id}${otherLive.matchLabel ? ` (${otherLive.matchLabel})` : ""} is still being scored in this ${scope}. Leave that match, or finish it, before starting another. An incomplete match you already left does not block you.`,
      409,
      "LIVE_MATCH_EXISTS",
      {
        liveMatchId: otherLive.id,
        matchLabel: otherLive.matchLabel,
        roundName: otherLive.roundName,
        homeTeamId: otherLive.homeTeamId,
        awayTeamId: otherLive.awayTeamId,
        isLogicallyComplete,
      },
    );
  }
}

type MatchProjection = {
  matchStatus: string;
  sessionStatus?: string;
  winnerTeamId?: number | null;
  resultSummary?: string | null;
  summaryJson?: Record<string, unknown> | null;
  setStartedAt?: boolean;
  setCompletedAt?: boolean;
  lastEventSeq?: number;
};

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function updateCricketMatchAndSession(
  match: typeof scoringMatchesTable.$inferSelect,
  state: unknown,
  projection: MatchProjection,
  tx: DbTx | typeof db = db,
) {
  const matchPatch: Partial<typeof scoringMatchesTable.$inferInsert> = {
    status: projection.matchStatus,
    currentProjectionVersion: projection.lastEventSeq ?? match.currentProjectionVersion,
  };

  if (projection.setStartedAt && !match.startedAt) {
    matchPatch.startedAt = new Date();
  }
  if (projection.matchStatus === "scheduled" || projection.matchStatus === "draft") {
    matchPatch.startedAt = null;
    matchPatch.completedAt = null;
    matchPatch.winnerTeamId = null;
    matchPatch.resultSummary = null;
    matchPatch.summaryJson = null;
  }
  if (projection.setCompletedAt) {
    matchPatch.completedAt = new Date();
    matchPatch.winnerTeamId = projection.winnerTeamId ?? null;
    matchPatch.resultSummary = projection.resultSummary ?? null;
    matchPatch.summaryJson = projection.summaryJson ?? null;
  }

  const [updatedMatch] = await tx
    .update(scoringMatchesTable)
    .set(matchPatch)
    .where(eq(scoringMatchesTable.id, match.id))
    .returning();

  if (match.fixtureId != null) {
    const fixturePatch: Record<string, unknown> = {};
    if (matchPatch.status) {
      fixturePatch.status = matchPatch.status;
    }
    if (projection.setCompletedAt) {
      fixturePatch.winnerTeamId = projection.winnerTeamId ?? null;
      fixturePatch.resultSummary = projection.resultSummary ?? null;
    }
    if (projection.matchStatus === "scheduled" || projection.matchStatus === "draft") {
      fixturePatch.winnerTeamId = null;
      fixturePatch.resultSummary = null;
    }
    if (Object.keys(fixturePatch).length > 0) {
      await tx
        .update(scoringFixturesTable)
        .set(fixturePatch)
        .where(eq(scoringFixturesTable.id, match.fixtureId));
    }
  }

  const [sessionRow] = await tx
    .select({ id: scoringSessionsTable.id })
    .from(scoringSessionsTable)
    .where(eq(scoringSessionsTable.matchId, match.id))
    .limit(1);

  if (sessionRow) {
    await tx
      .update(scoringSessionsTable)
      .set({
        status: projection.sessionStatus ?? "idle",
        stateJson: state as Record<string, unknown>,
        lastEventSeq: projection.lastEventSeq ?? 0,
      })
      .where(eq(scoringSessionsTable.matchId, match.id));
  } else {
    await tx.insert(scoringSessionsTable).values({
      matchId: match.id,
      tournamentId: match.tournamentId,
      status: projection.sessionStatus ?? "idle",
      stateJson: state as Record<string, unknown>,
      lastEventSeq: projection.lastEventSeq ?? 0,
    });
  }

  return updatedMatch;
}

/** Keep `scoring_match_squads` synchronized as a derived cache of authoritative `LINEUP_SET` / session state. */
async function syncCricketMatchSquadCache(
  matchId: number,
  eventType: string,
  payload: Record<string, unknown>,
  replayedState: unknown,
  tx: DbTx | typeof db,
): Promise<void> {
  if (
    eventType !== CricketEventType.LINEUP_SET &&
    eventType !== CricketEventType.BALL_UNDONE
  ) {
    return;
  }
  const lineups = (replayedState as CricketScoreboardState | null | undefined)?.lineups ?? {};

  if (eventType === CricketEventType.LINEUP_SET) {
    const teamId = Number(payload.teamId);
    if (!Number.isInteger(teamId) || teamId <= 0) return;
    const playingXi = Array.isArray(lineups[teamId]) ? lineups[teamId]! : [];
    const battingOrder = Array.isArray(payload.battingOrder)
      ? (payload.battingOrder as number[])
      : undefined;

    const [existing] = await tx
      .select()
      .from(scoringMatchSquadsTable)
      .where(
        and(
          eq(scoringMatchSquadsTable.matchId, matchId),
          eq(scoringMatchSquadsTable.teamId, teamId),
        ),
      )
      .limit(1);

    if (existing) {
      await tx
        .update(scoringMatchSquadsTable)
        .set({
          squadJson: {
            ...existing.squadJson,
            playingXi,
            ...(battingOrder !== undefined ? { battingOrder } : {}),
          },
        })
        .where(eq(scoringMatchSquadsTable.id, existing.id));
    } else {
      await tx.insert(scoringMatchSquadsTable).values({
        matchId,
        teamId,
        squadJson: {
          playingXi,
          bench: [],
          ...(battingOrder !== undefined ? { battingOrder } : {}),
          captainId: null,
          wicketKeeperId: null,
        },
      });
    }
    return;
  }

  // Undo may have tombstoned a LINEUP_SET; bring every cached team row into sync with replayed lineups.
  const existingRows = await tx
    .select()
    .from(scoringMatchSquadsTable)
    .where(eq(scoringMatchSquadsTable.matchId, matchId));

  for (const row of existingRows) {
    const nextXi = Array.isArray(lineups[row.teamId]) ? lineups[row.teamId]! : [];
    await tx
      .update(scoringMatchSquadsTable)
      .set({
        squadJson: {
          ...row.squadJson,
          playingXi: nextXi,
        },
      })
      .where(eq(scoringMatchSquadsTable.id, row.id));
  }
}

function publishCricketState(
  tournamentId: number,
  match: typeof scoringMatchesTable.$inferSelect,
  state: unknown,
  summary: unknown,
  broadcastEvent?: CricketAuthoritativeBroadcastEvent | null,
) {
  broadcastScoringState(tournamentId, {
    type: "scoring_state",
    matchId: match.id,
    match: {
      id: match.id,
      status: match.status,
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      winnerTeamId: match.winnerTeamId,
      resultSummary: match.resultSummary,
    },
    state,
    summary,
    broadcastEvent: broadcastEvent ?? null,
  });
}

/**
 * Generic single-event append — cricket optimistic sequence path.
 * Event insert + match/session projection commit atomically.
 */
export async function appendSingleMatchEvent(
  input: AppendSingleEventInput,
  match: typeof scoringMatchesTable.$inferSelect,
) {
  const adapter = getScoringAdapter(input.sportSlug);
  const { processEvent, projectMatchFromState } = adapter;
  if (!processEvent || !projectMatchFromState) {
    throw new ScoringPlatformError("Adapter does not support event append", 500, "ADAPTER_UNSUPPORTED");
  }

  const parsed = parseScoringEvent(input.sportSlug, input.eventType, input.payload);
  if (!parsed.ok) {
    throw new ScoringPlatformError(parsed.error, 400, "INVALID_PAYLOAD");
  }

  if (isTerminalScoringMatchStatus(match.status)) {
    throw new ScoringPlatformError("Match is no longer live", 409, "MATCH_CLOSED");
  }

  const adapterValidation = adapter.validateBeforeAppend?.({
    tournamentId: input.tournamentId,
    matchId: input.matchId,
    eventType: input.eventType,
    payload: parsed.payload,
    matchStatus: match.status,
  });
  if (adapterValidation && !adapterValidation.ok) {
    throw new ScoringPlatformError(adapterValidation.error, 409, adapterValidation.code);
  }

  if (
    input.eventType === CricketEventType.MATCH_STARTED ||
    input.eventType === CricketEventType.MATCH_RESUMED
  ) {
    await ensureNoOtherLiveCricketMatch(
      input.tournamentId,
      input.matchId,
      actingScorerIdFromEvent(input),
    );
  }

  let eventRow: ScoringEventEnvelope;
  let state: Record<string, unknown>;
  let updatedMatch: typeof scoringMatchesTable.$inferSelect;
  let projection: MatchProjection;
  let broadcastEvent: CricketAuthoritativeBroadcastEvent | null = null;

  try {
    const committed = await db.transaction(async (tx) => {
      // 0. Enforce two-tier advisory lock hierarchy:
      // Tier 1 Shared Lifecycle Lock (coexists with auction bids/other scoring, blocks maintenance)
      await lockTournamentLifecycleShared(tx, input.tournamentId);
      // Tier 2 Cricket Match Exclusive Lock
      await lockCricketMatchExclusive(tx, input.matchId);

      // 1. Authoritative lease fencing at the transaction write boundary.
      // Row is locked FOR UPDATE in Postgres to prevent TOCTOU takeover races.
      if (input.lease) {
        await assertAuthoritativeScorerLease(tx, {
          matchId: input.matchId,
          scorerId: input.lease.scorerId,
          sessionId: input.lease.sessionId,
          leaseId: input.lease.leaseId,
          leaseVersion: input.lease.leaseVersion,
        });
      }

      // 2. Serialize concurrent appends for this match before the idempotency read,
      // so two requests cannot both miss the same correlationId and both insert.
      await tx.execute(
        sql`SELECT id FROM scoring_sessions WHERE match_id = ${input.matchId} FOR UPDATE`,
      );

      // 3. Idempotent replay of offline-queued events (same correlationId).
      // Checked AFTER the lease and the session lock.
      if (input.correlationId) {
        const existing = await findMatchEventByCorrelationId(input.matchId, input.correlationId, tx);
        if (existing) {
          const events = await loadMatchEvents(input.matchId, undefined, tx);
          const replayedState = replayScoringMatchState(input.sportSlug, input.matchMeta, events);
          const lastSeq = events.length > 0 ? events[events.length - 1]!.sequence : 0;
          const replayState = {
            ...(replayedState as Record<string, unknown>),
            lastSequence: lastSeq,
          };
          const [session] = await tx
            .select()
            .from(scoringSessionsTable)
            .where(eq(scoringSessionsTable.matchId, input.matchId))
            .limit(1);
          const [freshMatch] = await tx
            .select()
            .from(scoringMatchesTable)
            .where(eq(scoringMatchesTable.id, input.matchId))
            .limit(1);
          return {
            event: existing,
            state: session?.stateJson ?? replayState,
            match: freshMatch ?? match,
            idempotentReplay: true as const,
          };
        }
      }

      const [session] = await tx
        .select()
        .from(scoringSessionsTable)
        .where(eq(scoringSessionsTable.matchId, input.matchId))
        .limit(1);

      const events = await loadMatchEvents(input.matchId, undefined, tx);
      const currentSeq =
        events.length > 0
          ? events[events.length - 1]!.sequence
          : getCurrentSequence(session?.lastEventSeq);

      try {
        assertExpectedSequence(input.expectedSequence, currentSeq);
      } catch {
        throw new ScoringPlatformError(
          `Sequence conflict: expected ${input.expectedSequence}, current is ${currentSeq}`,
          409,
          "SEQUENCE_CONFLICT",
        );
      }

      const currentState = replayScoringMatchState(input.sportSlug, input.matchMeta, events);
      const newSeq = nextSequence(currentSeq);

      const trialEvent: ScoringEventEnvelope = {
        matchId: input.matchId,
        tournamentId: input.tournamentId,
        fixtureId: match.fixtureId,
        sportSlug: input.sportSlug,
        eventType: input.eventType,
        eventVersion: 1,
        sequence: newSeq,
        actorType: input.actor.type as ScoringEventEnvelope["actorType"],
        actorId: input.actor.id ?? null,
        correlationId: input.correlationId ?? null,
        causationId: null,
        payload: parsed.payload,
      };

      if (input.eventType === CricketEventType.BALL_UNDONE) {
        const target = resolveCricketUndoTarget(events);
        if (!target) {
          throw new ScoringPlatformError("No ball to undo", 400, "NOTHING_TO_UNDO");
        }

        const undoPayload = parsed.payload as { undoesSequence: number; undoesEventId?: number };
        if (undoPayload.undoesSequence !== target.event.sequence) {
          throw new ScoringPlatformError(
            `Target sequence ${undoPayload.undoesSequence} does not match last undoable event ${target.event.sequence}`,
            409,
            "UNDO_TARGET_MISMATCH",
          );
        }
      } else {
        try {
          processEvent(currentState, trialEvent, { enforceLiveRules: true });
        } catch (err) {
          if (err instanceof InvalidEventPayloadError) {
            throw new ScoringPlatformError(err.message, 400, "INVALID_PAYLOAD");
          }
          throw err;
        }
      }

      const persisted = await persistScoringEvent(
        {
          matchId: input.matchId,
          tournamentId: input.tournamentId,
          fixtureId: match.fixtureId,
          sportSlug: input.sportSlug,
          eventType: input.eventType,
          sequence: newSeq,
          actorType: input.actor.type,
          actorId: input.actor.id,
          correlationId: input.correlationId,
          payload: parsed.payload,
        },
        tx,
      );

      const allEvents = await loadMatchEvents(input.matchId, undefined, tx);
      const replayedState = replayScoringMatchState(input.sportSlug, input.matchMeta, allEvents);
      const nextState = {
        ...(replayedState as Record<string, unknown>),
        lastSequence: newSeq,
      };
      const nextProjection = projectMatchFromState(replayedState);
      nextProjection.lastEventSeq = newSeq;

      const nextMatch = await updateCricketMatchAndSession(match, nextState, nextProjection, tx);
      if (input.sportSlug === "cricket") {
        await syncCricketMatchSquadCache(
          input.matchId,
          input.eventType,
          parsed.payload as Record<string, unknown>,
          replayedState,
          tx,
        );
      }

      let batterName: string | undefined;
      let bowlerName: string | undefined;
      let battingTeamName: string | undefined;
      let winnerTeamName: string | undefined;
      const eventPayload = parsed.payload as Record<string, unknown>;
      const pIds: number[] = [];
      if (typeof eventPayload.strikerId === "number") pIds.push(eventPayload.strikerId);
      if (typeof eventPayload.bowlerId === "number") pIds.push(eventPayload.bowlerId);
      if (typeof eventPayload.playerId === "number") pIds.push(eventPayload.playerId);
      if (pIds.length > 0) {
        try {
          const pRows = await tx
            .select({ id: playersTable.id, name: playersTable.name })
            .from(playersTable)
            .where(inArray(playersTable.id, pIds));
          for (const pr of pRows) {
            if (pr.id === eventPayload.strikerId || pr.id === eventPayload.playerId) batterName = pr.name;
            if (pr.id === eventPayload.bowlerId) bowlerName = pr.name;
          }
        } catch {
          // ignore lookup failure in test environments
        }
      }

      // Resolve team names for innings complete / match won presentation events
      const tIds: number[] = [];
      const currentInn = (nextState as unknown as CricketScoreboardState)?.innings?.find(
        (i) => i.innings === (nextState as unknown as CricketScoreboardState)?.currentInnings,
      );
      if (currentInn?.battingTeamId) tIds.push(currentInn.battingTeamId);
      if (typeof eventPayload.winnerTeamId === "number") tIds.push(eventPayload.winnerTeamId);
      if (tIds.length > 0) {
        try {
          const tRows = await tx
            .select({ id: teamsTable.id, name: teamsTable.name })
            .from(teamsTable)
            .where(inArray(teamsTable.id, tIds));
          for (const tr of tRows) {
            if (tr.id === currentInn?.battingTeamId) battingTeamName = tr.name;
            if (tr.id === eventPayload.winnerTeamId) winnerTeamName = tr.name;
          }
        } catch {
          // ignore lookup failure in test environments
        }
      }

      const authoritativeBroadcastEvent = buildAuthoritativeCricketBroadcastEvent({
        matchId: input.matchId,
        sequence: newSeq,
        eventType: input.eventType,
        payload: parsed.payload,
        state: nextState as unknown as CricketScoreboardState,
        batterName,
        bowlerName,
        battingTeamName,
        winnerTeamName,
      });

      if (authoritativeBroadcastEvent) {
        console.log(
          `[PRESENTATION_EVENT] matchId=${input.matchId} sequence=${newSeq} eventId=${authoritativeBroadcastEvent.id} type=${authoritativeBroadcastEvent.type} source=authoritative_scoring_event`,
        );
      }

      return {
        eventRow: persisted,
        state: nextState,
        updatedMatch: nextMatch,
        projection: nextProjection,
        broadcastEvent: authoritativeBroadcastEvent,
      };
    });

    if ("idempotentReplay" in committed && committed.idempotentReplay) {
      return committed;
    }

    eventRow = committed.eventRow;
    state = committed.state;
    updatedMatch = committed.updatedMatch;
    projection = committed.projection;
    broadcastEvent = committed.broadcastEvent ?? null;
  } catch (err) {
    if (err instanceof ScoringPlatformError) throw err;
    if (isUniqueViolation(err)) {
      throw new ScoringPlatformError(
        `Sequence conflict: expected ${input.expectedSequence}`,
        409,
        "SEQUENCE_CONFLICT",
      );
    }
    throw err;
  }

  const summary =
    projection.summaryJson ??
    (updatedMatch.summaryJson && typeof updatedMatch.summaryJson === "object"
      ? updatedMatch.summaryJson
      : buildCricketMatchSummary(state as CricketScoreboardState));

  if (process.env.NODE_ENV !== "production" || process.env.DEBUG_SCORING === "true") {
    if (broadcastEvent) {
      console.log(`[SERVER] broadcastEvent=${broadcastEvent.type} seq=${broadcastEvent.sequence}`);
    }
  }

  publishCricketState(input.tournamentId, updatedMatch, state, summary, broadcastEvent);

  if (input.eventType === CricketEventType.DLS_APPLIED) {
    await persistDlsCalculation(input.matchId, input.tournamentId, parsed.payload);
  }

  try {
    await runPostMatchProjectionPipeline(
      input.sportSlug,
      input.tournamentId,
      input.matchId,
      projection.matchStatus,
    );
  } catch (err) {
    console.error(
      `[SCORING_MUTATION] Post-match projection pipeline failed for match ${input.matchId}:`,
      err,
    );
  }

  return {
    event: eventRow,
    state,
    match: updatedMatch,
  };
}

/**
 * Generic batch append — badminton command path (no per-event sequence token).
 */
export async function appendMatchEventBatch(input: AppendEventBatchInput) {
  const adapter = getScoringAdapter(input.sportSlug);
  if (!adapter.processEvent) {
    throw new ScoringPlatformError("Adapter does not support event processing", 500, "ADAPTER_UNSUPPORTED");
  }

  const persistInputs: PersistEventInput[] = [];

  for (const event of input.events) {
    const parsed = parseScoringEvent(input.sportSlug, event.eventType, event.payload);
    if (!parsed.ok) {
      throw new ScoringPlatformError(parsed.error, 400, "INVALID_PAYLOAD");
    }
    persistInputs.push({
      matchId: input.matchId,
      tournamentId: input.tournamentId,
      fixtureId: input.fixtureId,
      sportSlug: input.sportSlug,
      eventType: event.eventType,
      sequence: 0,
      actorType: input.actor.type,
      actorId: input.actor.id,
      payload: parsed.payload,
    });
  }

  const { startSequence, envelopes } = await db.transaction(async (tx) => {
    // 0. Enforce two-tier advisory lock hierarchy:
    // Tier 1 Shared Lifecycle Lock (coexists with auction bids/other scoring, blocks maintenance)
    await lockTournamentLifecycleShared(tx, input.tournamentId);
    // Tier 2 Match Exclusive Lock (Badminton or Cricket)
    if (input.sportSlug === "badminton") {
      await lockBadmintonMatchExclusive(tx, input.matchId);
    } else {
      await lockCricketMatchExclusive(tx, input.matchId);
    }

    // 1. Authoritative lease fencing inside transaction write boundary.
    // Row is locked FOR UPDATE in Postgres to prevent TOCTOU takeover races.
    if (input.lease) {
      await assertAuthoritativeScorerLease(tx, {
        matchId: input.matchId,
        scorerId: input.lease.scorerId,
        sessionId: input.lease.sessionId,
        leaseId: input.lease.leaseId,
        leaseVersion: input.lease.leaseVersion,
      });
    }

    // 2. Persist event batch inside the exact same database transaction
    return await persistScoringEventBatch(input.matchId, persistInputs, tx);
  });

  let state: unknown;

  if (input.projectionMode === "incremental" && input.priorState !== undefined) {
    state = input.priorState;
    let runningSeq = startSequence;
    for (const envelope of envelopes) {
      state = adapter.processEvent(state, { ...envelope, sequence: runningSeq });
      runningSeq += 1;
    }
  } else {
    const allEvents = await loadMatchEvents(input.matchId, input.sportSlug);
    state = replayScoringMatchState(input.sportSlug, input.matchMeta, allEvents);
  }

  // Client sync uses monotonic persisted tail — effective replay tail can lag after undo tombstones.
  if (envelopes.length > 0 && state !== null && typeof state === "object") {
    const persistedTail = startSequence + envelopes.length - 1;
    state = { ...(state as Record<string, unknown>), lastSequence: persistedTail };
  }

  return { state, startSequence, envelopes };
}

// Re-export for tests that may reference row mapping through orchestrator path.
export { rowToEnvelope };
