import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CricketEventType,
  RUNTIME_EXECUTION_POLICY_SOURCE,
  replayCricketEvents,
  type CricketScoreboardState,
  type ScoringEventEnvelope,
} from "@workspace/scoring-core";

const { store, resetStore, makeDbMock } = vi.hoisted(() => {
  type Row = Record<string, any>;
  const store = {
    tournament: {
      id: 10,
      sport: "cricket",
      auctionEnabled: false,
      scoringEnabled: true,
    },
    match: null as Row | null,
    session: null as Row | null,
    events: [] as Row[],
    nextEventId: 1,
  };

  function resetStore() {
    store.match = {
      id: 77,
      tournamentId: 10,
      fixtureId: null,
      sportSlug: "cricket",
      matchKind: "team_match",
      homeTeamId: 1,
      awayTeamId: 2,
      status: "scheduled",
      oversLimit: 5,
      startedAt: null,
      completedAt: null,
      winnerTeamId: null,
      resultSummary: null,
      summaryJson: null,
      currentProjectionVersion: 0,
      currentRuntimeVersion: 1,
      matchTypeId: "group",
      runtimePrepMetadataJson: {
        ruleResolution: {
          resolutionId: "res-1",
          rulesHash: "hash-1",
          runtimeRulesVersion: "1.0.0",
          snapshotVersion: 1,
        },
        presentationResolution: {
          presentationResolutionId: "pres-1",
          presentationHash: "phash-1",
          presentationVersion: "1.0.0",
          snapshotVersion: 1,
        },
      },
      rulesJson: {
        source: "runtime_execution_policy",
        overs: 5,
        maxWickets: 10,
        playingSquadSize: 11,
        benchSize: 2,
        ballsPerOver: 6,
        lbwEnabled: false,
        freeHitEnabled: true,
        playingXiEnforced: false,
        tiesAllowed: true,
      },
      createdAt: new Date(),
    };
    store.session = {
      id: 1,
      matchId: 77,
      tournamentId: 10,
      status: "idle",
      stateJson: null,
      lastEventSeq: 0,
    };
    store.events = [];
    store.nextEventId = 1;
  }

  function makeDbMock(tables: {
    tournamentsTable: unknown;
    scoringMatchesTable: unknown;
    scoringSessionsTable: unknown;
  }) {
    resetStore();
    const makeExecutor = (): any => ({
      transaction: async (fn: (tx: any) => Promise<any>) => fn(makeExecutor()),
      execute: vi.fn(async () => ({ rows: [] })),
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          let rows: any[] = [];
          if (table === tables.tournamentsTable) rows = [store.tournament];
          else if (table === tables.scoringMatchesTable) rows = store.match ? [store.match] : [];
          else if (table === tables.scoringSessionsTable) rows = store.session ? [store.session] : [];
          return {
            where: vi.fn(() => {
              const p = Promise.resolve(rows) as Promise<any[]> & {
                limit: (n: number) => Promise<any[]>;
              };
              p.limit = vi.fn(async () => rows.slice(0, 1));
              return p;
            }),
          };
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Row) => ({
          where: vi.fn(() => {
            if (table === tables.scoringMatchesTable && store.match) {
              Object.assign(store.match, patch);
            } else if (table === tables.scoringSessionsTable && store.session) {
              Object.assign(store.session, patch);
            }
            return {
              returning: vi.fn(async () =>
                table === tables.scoringMatchesTable && store.match ? [store.match] : [],
              ),
            };
          }),
        })),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: Row) => {
          if (table === tables.scoringSessionsTable) {
            store.session = { id: 1, ...vals };
          }
          return {
            returning: vi.fn(async () => [vals]),
          };
        }),
      })),
    });
    return makeExecutor();
  }

  return { store, resetStore, makeDbMock };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeDbMock({
      tournamentsTable: actual.tournamentsTable,
      scoringMatchesTable: actual.scoringMatchesTable,
      scoringSessionsTable: actual.scoringSessionsTable,
    }),
  };
});

vi.mock("../lib/scoring-platform/event-store", () => ({
  rowToEnvelope: (row: any): ScoringEventEnvelope => row,
  loadMatchEvents: vi.fn(async (matchId: number) =>
    store.events
      .filter((e) => e.matchId === matchId)
      .sort((a, b) => a.sequence - b.sequence),
  ),
  findMatchEventByCorrelationId: vi.fn(
    async (matchId: number, correlationId: string) =>
      store.events.find(
        (e) => e.matchId === matchId && e.correlationId === correlationId,
      ) ?? null,
  ),
  getNextEventSequence: vi.fn(async () => {
    const last = store.events[store.events.length - 1];
    return (last?.sequence ?? 0) + 1;
  }),
  persistScoringEvent: vi.fn(async (input: any) => {
    if (
      input.correlationId &&
      store.events.some(
        (e) =>
          e.matchId === input.matchId && e.correlationId === input.correlationId,
      )
    ) {
      const err: any = new Error("duplicate correlation_id");
      err.code = "23505";
      throw err;
    }
    const envelope: ScoringEventEnvelope = {
      id: store.nextEventId++,
      matchId: input.matchId,
      tournamentId: input.tournamentId,
      fixtureId: input.fixtureId ?? null,
      sportSlug: input.sportSlug,
      eventType: input.eventType,
      eventVersion: 1,
      sequence: input.sequence,
      occurredAt: new Date(),
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      correlationId: input.correlationId ?? null,
      causationId: null,
      payload: input.payload,
    };
    store.events.push(envelope);
    return envelope;
  }),
  persistScoringEventBatch: vi.fn(),
}));

// Match-start contract checks run cleanly against prepared store.match metadata.

vi.mock("../lib/tournament-locks", () => ({
  lockTournamentLifecycleShared: vi.fn(async () => {}),
  lockCricketMatchExclusive: vi.fn(async () => {}),
  lockBadmintonMatchExclusive: vi.fn(async () => {}),
}));

vi.mock("../lib/scoring-broadcast", () => ({
  broadcastScoringState: vi.fn(),
}));

vi.mock("../lib/scoring-platform/projections", () => {
  return {
    getScoringAdapter: vi.fn(() => {
      // Delegate dynamically to actual adapter via module import below
      return adapterProxy;
    }),
    runPostMatchProjectionPipeline: vi.fn(async () => {}),
  };
});

import { scoringAdapterRegistry } from "@workspace/scoring-core";
import {
  appendScoringEvent,
  undoLastScoringEvent,
} from "../lib/scoring-service";

const adapterProxy = scoringAdapterRegistry.get("cricket");

const ACTOR = { type: "scorer" as const, id: "501" };

async function append(
  seq: number,
  eventType: string,
  payload: Record<string, unknown>,
  correlationId?: string,
) {
  return appendScoringEvent(10, 77, {
    eventType,
    payload,
    expectedSequence: seq,
    actor: ACTOR,
    correlationId,
  });
}

async function setupStartedMatch() {
  await append(0, CricketEventType.MATCH_STARTED, {
    tossWinnerTeamId: 1,
    electedTo: "bat",
    oversLimit: 5,
  });
  await append(1, CricketEventType.LINEUP_SET, {
    teamId: 1,
    playerIds: [11, 12, 13],
    battingOrder: [11, 12, 13],
  });
  await append(2, CricketEventType.LINEUP_SET, {
    teamId: 2,
    playerIds: [21, 22],
  });
  await append(3, CricketEventType.BOWLER_CHANGED, {
    innings: 1,
    bowlerId: 21,
  });
}

describe("Orchestrator & scoring-service undo integrity (P0-7)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("blocks direct out-of-order BALL_UNDONE targeting a ball underneath BATTER_SELECTED, then undoes in LIFO order", async () => {
    await setupStartedMatch(); // seq 1..4
    // seq 5: wicket ball
    await append(4, CricketEventType.BALL_RECORDED, {
      innings: 1,
      over: 0,
      ball: 1,
      strikerId: 11,
      nonStrikerId: 12,
      bowlerId: 21,
      runsOffBat: 0,
      extras: { type: null, runs: 0 },
      wicket: { type: "bowled", dismissedPlayerId: 11 },
      isLegalDelivery: true,
    });
    // seq 6: replacement batter selected
    await append(5, CricketEventType.BATTER_SELECTED, {
      innings: 1,
      playerId: 13,
      position: "striker",
    });

    // Attempting to bypass seq 6 and tombstone ball seq 5 directly MUST fail with UNDO_TARGET_MISMATCH
    await expect(
      append(6, CricketEventType.BALL_UNDONE, {
        undoesEventId: 5,
        undoesSequence: 5,
      }),
    ).rejects.toMatchObject({ status: 409, code: "UNDO_TARGET_MISMATCH" });

    // Undo #1 removes BATTER_SELECTED (seq 6) -> crease re-opens (strikerId: null), wicket still 1
    const u1 = await undoLastScoringEvent(10, 77, {
      expectedSequence: 6,
      actor: ACTOR,
      correlationId: "undo-step-1",
    });
    const s1 = u1.state as unknown as CricketScoreboardState;
    expect(u1.event.payload).toMatchObject({ undoesSequence: 6 });
    expect(s1.strikerId).toBeNull();
    expect(s1.nonStrikerId).toBe(12);
    expect(s1.innings[0]?.wickets).toBe(1);

    // Undo #2 removes wicket ball (seq 5) -> dismissed batter 11 back at crease, wickets 0
    const u2 = await undoLastScoringEvent(10, 77, {
      expectedSequence: 7,
      actor: ACTOR,
      correlationId: "undo-step-2",
    });
    const s2 = u2.state as unknown as CricketScoreboardState;
    expect(u2.event.payload).toMatchObject({ undoesSequence: 5 });
    expect(s2.strikerId).toBe(11);
    expect(s2.nonStrikerId).toBe(12);
    expect(s2.bowlerId).toBe(21);
    expect(s2.innings[0]?.wickets).toBe(0);
    expect(s2.innings[0]?.ball).toBe(0);

    // Follow-up new ball succeeds cleanly on seq 8
    const afterNewBall = await append(8, CricketEventType.BALL_RECORDED, {
      innings: 1,
      over: 0,
      ball: 1,
      strikerId: 11,
      nonStrikerId: 12,
      bowlerId: 21,
      runsOffBat: 4,
      extras: { type: null, runs: 0 },
      wicket: null,
      isLegalDelivery: true,
    });
    const finalState = afterNewBall.state as unknown as CricketScoreboardState;
    expect(finalState.innings[0]).toMatchObject({ runs: 4, wickets: 0, over: 0, ball: 1 });
    // Historical rows preserved append-only (1..9 present)
    expect(store.events.map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("handles duplicate undo request idempotently via correlationId even on the last undoable event, and rejects stale replays without correlationId", async () => {
    // Only 1 event: MATCH_STARTED at seq 1
    await append(0, CricketEventType.MATCH_STARTED, {
      tossWinnerTeamId: 1,
      electedTo: "bat",
      oversLimit: 5,
    });

    const first = await undoLastScoringEvent(10, 77, {
      expectedSequence: 1,
      actor: ACTOR,
      correlationId: "undo-final-action",
    });
    expect(first.event.sequence).toBe(2);
    expect(first.event.payload).toMatchObject({ undoesSequence: 1 });
    expect((first.state as unknown as CricketScoreboardState).matchStatus).toBe("scheduled");

    // Duplicate network retry with the SAME correlationId & stale expectedSequence=1
    // succeeds idempotently WITHOUT throwing NOTHING_TO_UNDO or adding a 3rd event!
    const retry = await undoLastScoringEvent(10, 77, {
      expectedSequence: 1,
      actor: ACTOR,
      correlationId: "undo-final-action",
    });
    expect(retry.event.id).toBe(first.event.id);
    expect(retry.event.sequence).toBe(2);
    expect(store.events).toHaveLength(2);

    // Duplicate retry WITHOUT correlationId sees no target left -> 400 NOTHING_TO_UNDO
    await expect(
      undoLastScoringEvent(10, 77, {
        expectedSequence: 2,
        actor: ACTOR,
      }),
    ).rejects.toMatchObject({ status: 400, code: "NOTHING_TO_UNDO" });
  });

  it("stops cleanly at innings boundary and rejects undo once match is completed", async () => {
    await setupStartedMatch(); // seq 1..4
    await append(4, CricketEventType.BALL_RECORDED, {
      innings: 1,
      over: 0,
      ball: 1,
      strikerId: 11,
      nonStrikerId: 12,
      bowlerId: 21,
      runsOffBat: 6,
      extras: { type: null, runs: 0 },
      wicket: null,
      isLegalDelivery: true,
    });
    await append(5, CricketEventType.INNINGS_ENDED, {
      innings: 1,
      reason: "all_out",
      runs: 6,
      wickets: 0,
      overs: "0.1",
    });

    // At innings boundary (seq 6 INNINGS_ENDED), undo MUST stop cleanly
    await expect(
      undoLastScoringEvent(10, 77, { expectedSequence: 6, actor: ACTOR }),
    ).rejects.toMatchObject({ status: 400, code: "NOTHING_TO_UNDO" });

    // Record openers, bowler & balls in innings 2, complete match, verify completed match blocks undo
    await append(6, CricketEventType.BATTER_SELECTED, {
      innings: 2,
      playerId: 21,
      position: "striker",
    });
    await append(7, CricketEventType.BATTER_SELECTED, {
      innings: 2,
      playerId: 22,
      position: "non_striker",
    });
    await append(8, CricketEventType.BOWLER_CHANGED, { innings: 2, bowlerId: 11 });
    await append(9, CricketEventType.BALL_RECORDED, {
      innings: 2,
      over: 0,
      ball: 1,
      strikerId: 21,
      nonStrikerId: 22,
      bowlerId: 11,
      runsOffBat: 6,
      extras: { type: null, runs: 0 },
      wicket: null,
      isLegalDelivery: true,
    });
    // One more ball winning target=7
    await append(10, CricketEventType.BALL_RECORDED, {
      innings: 2,
      over: 0,
      ball: 2,
      strikerId: 21,
      nonStrikerId: 22,
      bowlerId: 11,
      runsOffBat: 1,
      extras: { type: null, runs: 0 },
      wicket: null,
      isLegalDelivery: true,
    });
    await append(11, CricketEventType.MATCH_COMPLETED, {
      winnerTeamId: 2,
      margin: "10 wkts",
      resultText: "Won by 10 wickets",
    });

    await expect(
      undoLastScoringEvent(10, 77, { expectedSequence: 12, actor: ACTOR }),
    ).rejects.toMatchObject({ status: 400, code: "NOTHING_TO_UNDO" });

    // Replay from full event log reproduces exact authoritative match result
    const replayed = replayCricketEvents(
      {
        matchId: 77,
        tournamentId: 10,
        homeTeamId: 1,
        awayTeamId: 2,
        oversLimit: 5,
        rules: { source: RUNTIME_EXECUTION_POLICY_SOURCE, overs: 5, maxWickets: 10 },
      },
      store.events as ScoringEventEnvelope[],
    );
    expect(replayed.matchStatus).toBe("completed");
    expect(replayed.winnerTeamId).toBe(2);
  });
});
