import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";

const state = vi.hoisted(() => {
  const tid = 805;
  return {
  tid,
  mode: "normal" as "normal" | "always_advancing_rev" | "fail_second_booster",
  revisionReads: 0,
  session: {
    id: 1,
    tournamentId: tid,
    status: "active",
    currentPlayerId: null as number | null,
    currentPlayerStartedAt: null as Date | null,
    currentBid: null as number | null,
    currentBidTeamId: null as number | null,
    timerSeconds: 30,
    timerEndsAt: null as string | null,
    timerType: null as string | null,
    pausedTimeRemaining: null as number | null,
    manualBiddingStage: null as string | null,
    manualBidRoundId: null as string | null,
    activeCategoryIds: null as string | null,
    deferredPlayerIds: null as string | null,
    randomDrawQueue: null as string | null,
    reAuctionStrategyJson: null as string | null,
    displayOverlay: null as string | null,
    displayPlayerFilter: null as string | null,
    teamPurseViewActive: false,
    fortuneWheelActive: false,
    wheelSpinning: false,
    wheelWinner: null as string | null,
    lastAction: null as string | null,
    lastOutcome: null as string | null,
    lastSoldPlayerJson: null as string | null,
    lastPurseBoosterJson: null as string | null,
    lastLedToastJson: null as string | null,
    obsContextJson: JSON.stringify({ context: "auction", selectedTeamId: null, revision: 1 }),
    soldPlayersCount: 0,
    unsoldPlayersCount: 0,
    revision: 1,
  },
  teams: [
    { id: 10, tournamentId: tid, name: "Alpha", shortCode: "ALP", color: "#111", logoUrl: null, purse: 100_000, purseUsed: 0 },
    { id: 11, tournamentId: tid, name: "Beta", shortCode: "BET", color: "#222", logoUrl: null, purse: 100_000, purseUsed: 0 },
  ],
  players: [
    { id: 100, tournamentId: tid, serialNo: 1, name: "Player One", status: "available", basePrice: 5_000, role: "Batsman", categoryId: null, teamId: null, soldPrice: null, retainedPrice: null, isNonPlayingMember: false, specificationsJson: null, createdAt: new Date(), updatedAt: new Date() },
  ],
  boosters: [] as Array<Record<string, any>>,
  nextBoosterId: 1,
  insertCountInTx: 0,
}; });
const TID = state.tid;

const {
  mockEmitAuctionStateEvent,
  tournamentsTableMock,
  auctionSessionsTableMock,
  playersTableMock,
  teamsTableMock,
  purseBoostersTableMock,
  bidsTableMock,
  categoriesTableMock,
  auctionManualBidEntriesTableMock,
  auctionPlayerEventsTableMock,
} = vi.hoisted(() => ({
  mockEmitAuctionStateEvent: vi.fn(),
  tournamentsTableMock: { id: "tournaments.id", organizerId: "tournaments.organizerId", timerSeconds: "tournaments.timerSeconds", auctionEnabled: "tournaments.auctionEnabled" },
  auctionSessionsTableMock: { id: "as.id", tournamentId: "as.tournamentId", revision: "as.revision", obsContextJson: "as.obsContextJson" },
  playersTableMock: { id: "p.id", tournamentId: "p.tournamentId", status: "p.status", teamId: "p.teamId", categoryId: "p.categoryId" },
  teamsTableMock: { id: "tm.id", tournamentId: "tm.tournamentId" },
  purseBoostersTableMock: { id: "pb.id", tournamentId: "pb.tournamentId", teamId: "pb.teamId", status: "pb.status", localUuid: "pb.localUuid" },
  bidsTableMock: { id: "b.id", tournamentId: "b.tournamentId", playerId: "b.playerId", timestamp: "b.timestamp" },
  categoriesTableMock: { id: "c.id", tournamentId: "c.tournamentId" },
  auctionManualBidEntriesTableMock: { id: "m.id", tournamentId: "m.tournamentId", playerId: "m.playerId", roundId: "m.roundId", sequenceNo: "m.sequenceNo" },
  auctionPlayerEventsTableMock: { id: "ape.id", tournamentId: "ape.tournamentId", playerId: "ape.playerId" },
}));

function makeDb(s: typeof state) {
  const selectFrom = (table: any) => {
    const rowsFor = (): any[] => {
      if (table === tournamentsTableMock) {
        return [{
          id: TID,
          organizerId: 77,
          name: "Caveat Audit",
          sport: "cricket",
          status: "active",
          auctionEnabled: true,
          licenseStatus: "active",
          officialActivatedAt: new Date(),
          timerSeconds: 30,
          bidTimerSeconds: 15,
          minBid: 5_000,
          minimumSquadSize: 1,
          maximumSquadSize: 15,
          playerSelectionMode: "sequential",
          ownerBiddingEnabled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        }];
      }
      if (table === auctionSessionsTableMock) {
        if (s.mode === "always_advancing_rev") {
          s.revisionReads += 1;
          return [{ ...s.session, revision: s.revisionReads }];
        }
        return [{ ...s.session }];
      }
      if (table === teamsTableMock) return s.teams.map((t) => ({ ...t }));
      if (table === playersTableMock) return s.players.map((p) => ({ ...p }));
      if (table === purseBoostersTableMock) return s.boosters.map((b) => ({ ...b }));
      return [];
    };

    let isGroupBy = false;
    const chain: any = {
      where: (_cond?: any) => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      groupBy: () => {
        isGroupBy = true;
        return chain;
      },
      orderBy: () => chain,
      limit: () => chain,
      for: () => chain,
      then: (resolve: (v: any) => void, reject?: (e: any) => void) =>
        Promise.resolve(isGroupBy ? [] : rowsFor()).then(resolve, reject),
    };
    return chain;
  };

  return {
    select: () => ({ from: selectFrom }),
    insert: (table: any) => ({
      values: (vals: any) => ({
        onConflictDoNothing: () => Promise.resolve([]),
        returning: async () => {
          if (table === purseBoostersTableMock) {
            s.insertCountInTx += 1;
            if (s.mode === "fail_second_booster" && s.insertCountInTx === 2) {
              throw new Error("Simulated mid-batch DB failure");
            }
            const row = { id: s.nextBoosterId++, ...vals, createdAt: new Date() };
            s.boosters.push(row);
            return [row];
          }
          return [vals];
        },
      }),
    }),
    update: (table: any) => ({
      set: (patch: any) => ({
        where: () => ({
          returning: async () => {
            if (table === auctionSessionsTableMock) {
              const nextRev =
                typeof patch.revision === "number"
                  ? patch.revision
                  : patch.revision
                    ? (s.session.revision ?? 0) + 1
                    : s.session.revision;
              s.session = { ...s.session, ...patch, revision: nextRev };
              return [{ ...s.session }];
            }
            return [];
          },
          then: (resolve: (v: any) => void, reject?: (e: any) => void) => {
            if (table === auctionSessionsTableMock) {
              const nextRev =
                typeof patch.revision === "number"
                  ? patch.revision
                  : patch.revision
                    ? (s.session.revision ?? 0) + 1
                    : s.session.revision;
              s.session = { ...s.session, ...patch, revision: nextRev };
            }
            return Promise.resolve([]).then(resolve, reject);
          },
        }),
      }),
    }),
    execute: async () => [],
    transaction: async (fn: (tx: any) => Promise<any>) => {
      const snapSession = { ...s.session };
      const snapBoosters = s.boosters.map((b) => ({ ...b }));
      const snapNextId = s.nextBoosterId;
      s.insertCountInTx = 0;
      try {
        return await fn(makeDb(s));
      } catch (err) {
        // Real Postgres transaction rollback
        s.session = snapSession;
        s.boosters = snapBoosters;
        s.nextBoosterId = snapNextId;
        throw err;
      }
    },
  };
}

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeDb(state),
    tournamentsTable: tournamentsTableMock,
    auctionSessionsTable: auctionSessionsTableMock,
    playersTable: playersTableMock,
    teamsTable: teamsTableMock,
    purseBoostersTable: purseBoostersTableMock,
    bidsTable: bidsTableMock,
    categoriesTable: categoriesTableMock,
    auctionManualBidEntriesTable: auctionManualBidEntriesTableMock,
    auctionPlayerEventsTable: auctionPlayerEventsTableMock,
  };
});

vi.mock("../middleware/require-organizer", () => ({
  requireTournamentOrganizer: async () => true,
  canAccessPrivateTournamentData: async () => true,
  isTournamentOrganizer: () => true,
}));

vi.mock("../lib/auction-broadcast", () => ({
  emitAuctionStateEvent: mockEmitAuctionStateEvent,
  emitBidEvent: vi.fn(),
  emitManualBidEvent: vi.fn(),
  emitSoldEvent: vi.fn(),
}));

vi.mock("../lib/auction-events", () => ({
  EVENT_BUFFER_MAX: 500,
  formatSseFrame: (v: number, p: any) => `id: ${v}\ndata: ${JSON.stringify(p)}\n\n`,
  getCurrentEventVersion: async () => state.session.revision,
  getEventsAfter: async () => [],
  getLastAuctionActivityAt: async () => null,
  registerAuctionCacheInvalidator: vi.fn(),
}));

vi.mock("../lib/redis", () => ({
  isRedisEnabled: () => false,
  registerRedisReconnectHook: vi.fn(),
  getRedisCommandClient: () => null,
  getRedisSubscriberClient: () => null,
}));

vi.mock("../lib/audit-service", () => ({
  auditLog: vi.fn(),
  resolveActor: () => ({ type: "organizer", id: "77", label: "Op" }),
}));

vi.mock("../lib/purse-capacity", () => ({
  getActiveBoosterTotal: async (_tid: number, teamId: number) =>
    state.boosters
      .filter((b) => b.teamId === teamId && b.status === "active")
      .reduce((acc, b) => acc + b.amount, 0),
  getActiveBoosterTotalsForTeams: async () => new Map(),
  computeEffectiveCapacity: (purse: number, total: number) => purse + total,
  validateCancelBooster: async () => ({ ok: true }),
}));

import auctionRouter, {
  invalidateAuctionBuildCache,
  resetAuctionStateCacheForTests,
} from "../routes/auction";
import purseBoostersRouter from "../routes/purse-boosters";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api", auctionRouter);
  app.use("/api", purseBoostersRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    console.error("TEST_ERR:", err);
    res.status(500).json({ error: err?.message });
  });
  return app;
}

describe("Phase 3 Batch 1 — Caveat Closure Regression Tests", () => {
  const app = buildApp();

  beforeEach(() => {
    vi.clearAllMocks();
    resetAuctionStateCacheForTests();
    invalidateAuctionBuildCache(TID, "all");
    state.mode = "normal";
    state.revisionReads = 0;
    state.insertCountInTx = 0;
    state.boosters = [];
    state.nextBoosterId = 1;
    state.session = {
      ...state.session,
      status: "active",
      currentPlayerId: null,
      currentBid: null,
      currentBidTeamId: null,
      revision: 1,
      obsContextJson: JSON.stringify({ context: "auction", selectedTeamId: null, revision: 1 }),
    };
    mockEmitAuctionStateEvent.mockImplementation(async (_tid: number, st: any) => ({
      ...st,
      serverTimeMs: Date.now(),
      eventVersion: st.revision ?? 1,
    }));
  });

  it("A. returns HTTP 503 state_consistency_retry_exhausted when all 3 build attempts overlap concurrent commits", async () => {
    state.mode = "always_advancing_rev";
    const res = await request(app).get(`/api/tournaments/${TID}/auction`);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("state_consistency_retry_exhausted");
    expect(res.body.tournamentId).toBeUndefined();
    // 3 attempts * (dbRevsBefore + getOrCreateSession + dbRevsAfter) = 9 session reads
    expect(state.revisionReads).toBe(9);
  });

  it("B. returns 200 with broadcastDegraded=true on post-commit broadcast failure and rejects retry with 409", async () => {
    mockEmitAuctionStateEvent.mockRejectedValueOnce(
      new Error("Redis is required for multi-instance auction publication"),
    );

    const res = await request(app)
      .post(`/api/tournaments/${TID}/auction/next-player`)
      .send({ playerId: 100, expectedRevision: 1 });
    expect(res.status).toBe(200);
    expect(res.body.broadcastDegraded).toBe(true);
    expect(res.body.revision).toBe(2);
    expect(res.body.currentPlayer?.id).toBe(100);

    // Retrying with the original expectedRevision must be rejected (cannot duplicate mutation)
    const retry = await request(app)
      .post(`/api/tournaments/${TID}/auction/next-player`)
      .send({ playerId: 100, expectedRevision: 1 });
    expect(retry.status).toBe(409);
  });

  it("C. rolls back all-team purse booster batch on mid-batch failure and succeeds cleanly on fresh clientRequestId", async () => {
    state.mode = "fail_second_booster";
    const failedReqId = randomUUID();

    const failRes = await request(app)
      .post(`/api/tournaments/${TID}/purse-boosters`)
      .send({ target: "all", amount: 5_000, clientRequestId: failedReqId });

    expect(failRes.status).toBe(500);
    expect(state.boosters).toHaveLength(0);
    expect(state.session.revision).toBe(1);

    // Fresh clientRequestId succeeds atomically for both teams
    state.mode = "normal";
    const okReqId = randomUUID();
    const okRes = await request(app)
      .post(`/api/tournaments/${TID}/purse-boosters`)
      .send({ target: "all", amount: 5_000, clientRequestId: okReqId });

    expect(okRes.status).toBe(201);
    expect(okRes.body.totalTeamsAffected).toBe(2);
    expect(state.boosters).toHaveLength(2);
    expect(state.session.revision).toBe(2);

    // Exact replay returns 201 idempotentReplay without inserting more rows
    const replayRes = await request(app)
      .post(`/api/tournaments/${TID}/purse-boosters`)
      .send({ target: "all", amount: 5_000, clientRequestId: okReqId });
    expect(replayRes.status).toBe(201);
    expect(replayRes.body.idempotentReplay).toBe(true);
    expect(state.boosters).toHaveLength(2);

    // Conflicting replay returns 409
    const conflictRes = await request(app)
      .post(`/api/tournaments/${TID}/purse-boosters`)
      .send({ target: "all", amount: 9_000, clientRequestId: okReqId });
    expect(conflictRes.status).toBe(409);
  });
});
