import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  CricketEventType,
  RUNTIME_EXECUTION_POLICY_SOURCE,
  replayCricketEvents,
  type ScoringEventEnvelope,
} from "@workspace/scoring-core";

const { store, authState, resetStore, makeMockDb } = vi.hoisted(() => {
  type Row = Record<string, any>;
  const authState = {
    isOrganizer: false,
    scorerAuth: {
      scorerId: 501,
      sessionId: "sess-1",
      canScore: true,
      profile: { id: 501, name: "Scorer One", mobile: "9876543210", isActive: true },
    } as any,
    assignedTournaments: new Set<number>([10]),
    lockOwnerSessionId: "sess-1" as string | null,
  };

  const store = {
    tournament: {
      id: 10,
      organizerId: 1,
      sport: "cricket",
      auctionEnabled: false,
      scoringEnabled: true,
    },
    teams: [
      { id: 100, tournamentId: 10, name: "Team A", shortCode: "TMA", color: "#111" },
      { id: 200, tournamentId: 10, name: "Team B", shortCode: "TMB", color: "#222" },
    ],
    matches: [] as Row[],
    sessions: [] as Row[],
    events: [] as Row[],
    squads: [] as Row[],
    locks: [] as Row[],
    nextEventId: 1,
    nextSquadId: 1,
  };

  function resetStore() {
    authState.isOrganizer = false;
    authState.scorerAuth = {
      scorerId: 501,
      sessionId: "sess-1",
      canScore: true,
      profile: { id: 501, name: "Scorer One", mobile: "9876543210", isActive: true },
    };
    authState.assignedTournaments = new Set([10]);
    authState.lockOwnerSessionId = "sess-1";
    store.matches = [
      {
        id: 77,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        matchKind: "team_match",
        homeTeamId: 100,
        awayTeamId: 200,
        status: "scheduled",
        oversLimit: 20,
        startedAt: null,
        completedAt: null,
        winnerTeamId: null,
        resultSummary: null,
        summaryJson: null,
        currentProjectionVersion: 0,
        currentRuntimeVersion: 1,
        matchTypeId: "group",
        rulesJson: {
          source: "runtime_execution_policy",
          overs: 20,
          maxWickets: 10,
          playingSquadSize: 11,
          benchSize: 4,
          ballsPerOver: 6,
          lbwEnabled: false,
          freeHitEnabled: true,
          playingXiEnforced: false,
          tiesAllowed: true,
        },
        createdAt: new Date(),
      },
    ];
    store.sessions = [
      {
        id: 1,
        matchId: 77,
        tournamentId: 10,
        status: "idle",
        stateJson: {
          sportSlug: "cricket",
          matchId: 77,
          tournamentId: 10,
          homeTeamId: 100,
          awayTeamId: 200,
          matchStatus: "scheduled",
          sessionStatus: "idle",
          oversLimit: 20,
          maxWickets: 10,
          ballsPerOver: 6,
          currentInnings: 1,
          innings: [],
          lineups: {},
          lastSequence: 0,
        },
        lastEventSeq: 0,
      },
    ];
    store.events = [];
    store.squads = [];
    store.locks = [
      {
        matchId: 77,
        scorerId: 501,
        sessionId: "sess-1",
        leaseId: "lease-1",
        leaseVersion: 1,
        lockedAt: new Date(),
        lastHeartbeatAt: new Date(),
        expiresAt: new Date(Date.now() + 180_000),
      },
    ];
    store.nextEventId = 1;
    store.nextSquadId = 1;
  }

  function mapColName(col: string): string {
    const clean = col.replace(/"/g, "").split(".").pop() ?? col;
    return clean.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
  }

  function evalWhereSql(row: Row, sql: string, params: unknown[]): boolean {
    const src = sql.trim();
    if (!src) return true;
    const tokens = src.match(/\(|\)|"[^"]+"(?:\."[^"]+")?|\$\d+|is not null|is null|in|and|or|=|>|<|!=|,/gi) ?? [];
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr(): boolean {
      let left = parseAnd();
      while (peek()?.toLowerCase() === "or") {
        consume();
        const right = parseAnd();
        left = left || right;
      }
      return left;
    }
    function parseAnd(): boolean {
      let left = parseAtom();
      while (peek()?.toLowerCase() === "and") {
        consume();
        const right = parseAtom();
        left = left && right;
      }
      return left;
    }
    function parseAtom(): boolean {
      if (peek() === "(") {
        consume();
        const val = parseExpr();
        if (peek() === ")") consume();
        return val;
      }
      const colTok = consume() ?? "";
      const prop = mapColName(colTok);
      const val = row[prop];
      const op = (consume() ?? "").toLowerCase();
      if (op === "is null") return val == null;
      if (op === "is not null") return val != null;
      if (op === "in") {
        const set: unknown[] = [];
        if (peek() === "(") consume();
        while (peek() && peek() !== ")") {
          const t = consume()!;
          if (t === ",") continue;
          if (t.startsWith("$")) set.push(params[Number(t.slice(1)) - 1]);
        }
        if (peek() === ")") consume();
        return set.includes(val);
      }
      const rhsTok = consume() ?? "";
      const rhs = rhsTok.startsWith("$") ? params[Number(rhsTok.slice(1)) - 1] : rhsTok;
      if (op === "=") return val === rhs;
      if (op === "!=") return val !== rhs;
      if (op === ">") return Number(val) > Number(rhs);
      if (op === "<") return Number(val) < Number(rhs);
      return true;
    }
    return parseExpr();
  }

  function makeMockDb(tables: Record<string, any>, dialect: any) {
    resetStore();
    const filterRows = (rows: Row[], cond: any): Row[] => {
      if (!cond) return rows;
      const { sql, params } = dialect.sqlToQuery(cond);
      return rows.filter((r) => evalWhereSql(r, sql, params));
    };
    const exec = (): any => ({
      transaction: async (fn: (tx: any) => Promise<any>) => fn(exec()),
      execute: vi.fn(async () => ({ rows: [] })),
      select: vi.fn((cols?: Record<string, any>) => ({
        from: vi.fn((table: unknown) => {
          let base: Row[] = [];
          if (table === tables.tournamentsTable) base = [store.tournament];
          else if (table === tables.teamsTable) base = store.teams;
          else if (table === tables.scoringMatchesTable) base = store.matches;
          else if (table === tables.scoringSessionsTable) base = store.sessions;
          else if (table === tables.scoringEventsTable) base = store.events;
          else if (table === tables.scoringMatchSquadsTable) base = store.squads;
          else if (table === tables.scorerMatchLocksTable) base = store.locks;

          let filtered = base;
          const project = (rows: Row[]) => {
            if (!cols) return rows;
            return rows.map((r) => {
              const obj: Row = {};
              for (const [alias, colRef] of Object.entries(cols)) {
                const name = colRef && typeof colRef === "object" && "name" in colRef ? mapColName(colRef.name) : alias;
                obj[alias] = r[name] ?? r[alias];
              }
              return obj;
            });
          };
          const chain: any = {
            where: vi.fn((cond: any) => {
              filtered = filterRows(base, cond);
              return chain;
            }),
            orderBy: vi.fn(() => {
              const sorted = [...filtered].sort((a, b) => (b.sequence ?? 0) - (a.sequence ?? 0));
              const p: any = Promise.resolve(project(sorted));
              p.limit = vi.fn(async (n: number) => project(sorted).slice(0, n));
              return p;
            }),
            limit: vi.fn(async (n: number) => project(filtered).slice(0, n)),
            for: vi.fn(async () => project(filtered)),
            then: (resolve: any, reject: any) =>
              Promise.resolve(project(filtered)).then(resolve, reject),
          };
          return chain;
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Row) => ({
          where: vi.fn((cond: any) => {
            let target: Row[] = [];
            if (table === tables.scoringMatchesTable) target = store.matches;
            else if (table === tables.scoringSessionsTable) target = store.sessions;
            else if (table === tables.scoringMatchSquadsTable) target = store.squads;
            const matched = filterRows(target, cond);
            for (const row of matched) Object.assign(row, patch);
            return {
              returning: vi.fn(async () => matched),
              then: (resolve: any, reject: any) => Promise.resolve(matched).then(resolve, reject),
            };
          }),
        })),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: Row) => {
          const rows = Array.isArray(vals) ? vals : [vals];
          const inserted: Row[] = [];
          for (const row of rows) {
            if (table === tables.scoringSessionsTable) {
              const s = { id: store.sessions.length + 1, ...row };
              store.sessions.push(s);
              inserted.push(s);
            } else if (table === tables.scoringMatchSquadsTable) {
              const sq = {
                id: store.nextSquadId++,
                createdAt: new Date(),
                updatedAt: new Date(),
                ...row,
              };
              store.squads.push(sq);
              inserted.push(sq);
            } else {
              inserted.push(row);
            }
          }
          return {
            returning: vi.fn(async () => inserted),
            then: (resolve: any, reject: any) => Promise.resolve(inserted).then(resolve, reject),
          };
        }),
      })),
    });
    return exec();
  }

  return { store, authState, resetStore, makeMockDb };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeMockDb(actual as unknown as Record<string, any>, new PgDialect()),
  };
});

vi.mock("../middleware/require-organizer", () => ({
  requireTournamentOrganizer: vi.fn(async () => authState.isOrganizer),
  isTournamentOrganizer: vi.fn(() => authState.isOrganizer),
}));

vi.mock("../lib/scorer-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/scorer-auth")>();
  return {
    ...actual,
    requireScorerFromRequest: vi.fn(async (req: any) => {
      if (!req.headers.authorization) {
        throw new actual.ScorerAuthError("Authentication required", "AUTH_REQUIRED", 401);
      }
      return authState.scorerAuth;
    }),
    assertScorerMayAccessTournament: vi.fn(async (_scorerId: number, tid: number) => {
      if (!authState.assignedTournaments.has(tid)) {
        throw new actual.ScorerAuthError("Not assigned", "NOT_ASSIGNED", 403);
      }
    }),
  };
});

vi.mock("../lib/scorer-match-locks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/scorer-match-locks")>();
  return {
    ...actual,
    assertSessionOwnsMatchLock: vi.fn(async ({ sessionId }: { matchId: number; sessionId: string }) => {
      if (!authState.lockOwnerSessionId) {
        throw new actual.ScorerLockError("Match is not locked", "LOCK_NOT_FOUND", 409);
      }
      if (authState.lockOwnerSessionId !== sessionId) {
        throw new actual.ScorerLockError("Match locked by another session", "MATCH_LOCKED", 409);
      }
      return store.locks[0];
    }),
    assertAuthoritativeScorerLease: vi.fn(async (_tx: any, lease: { sessionId: string }) => {
      if (!authState.lockOwnerSessionId || authState.lockOwnerSessionId !== lease.sessionId) {
        throw new actual.ScorerLockError("Lease not active", "LOCK_NOT_FOUND", 409);
      }
      return store.locks[0];
    }),
  };
});

vi.mock("../lib/master-sports/cricket-franchise-registry", () => ({
  cricketFranchiseTeamExists: vi.fn(async () => true),
  listCricketFranchiseTeams: vi.fn(async () => []),
}));

vi.mock("../lib/scoring-broadcast", () => ({
  broadcastScoringState: vi.fn(),
}));

vi.mock("../lib/tournament-locks", () => ({
  lockTournamentLifecycleShared: vi.fn(async () => {}),
  lockCricketMatchExclusive: vi.fn(async () => {}),
  lockBadmintonMatchExclusive: vi.fn(async () => {}),
}));

vi.mock("../lib/scoring-platform/projections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/scoring-platform/projections")>();
  return {
    ...actual,
    runPostMatchProjectionPipeline: vi.fn(async () => {}),
  };
});

vi.mock("../lib/scoring-platform/event-store", () => ({
  rowToEnvelope: (row: any): ScoringEventEnvelope => ({
    ...row,
    payload: row.payloadJson ?? row.payload ?? {},
  }),
  loadMatchEvents: vi.fn(async (matchId: number) =>
    store.events
      .filter((e) => e.matchId === matchId)
      .sort((a, b) => a.sequence - b.sequence)
      .map((e) => ({ ...e, payload: e.payloadJson ?? {} })),
  ),
  findMatchEventByCorrelationId: vi.fn(
    async (matchId: number, correlationId: string) => {
      const found = store.events.find(
        (e) => e.matchId === matchId && e.correlationId === correlationId,
      );
      return found ? { ...found, payload: found.payloadJson ?? {} } : null;
    },
  ),
  getNextEventSequence: vi.fn(async (matchId: number) => {
    const matchEvs = store.events.filter((e) => e.matchId === matchId);
    const last = matchEvs[matchEvs.length - 1];
    return (last?.sequence ?? 0) + 1;
  }),
  persistScoringEvent: vi.fn(async (input: any) => {
    const row = {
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
      payloadJson: input.payload,
    };
    store.events.push(row);
    return { ...row, payload: row.payloadJson };
  }),
  persistScoringEventBatch: vi.fn(),
}));

async function httpReq(
  app: express.Express,
  method: "GET" | "PUT",
  path: string,
  headers: Record<string, string> = {},
  body?: unknown,
) {
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json() };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("Phase 7 P1-2 — Authoritative Playing XI (LINEUP_SET + session state)", () => {
  beforeEach(() => {
    process.env.SCORING = "true";
    resetStore();
  });

  it("writes LINEUP_SET event through scoring pipeline, syncs cache, and preserves sequence + idempotency", async () => {
    const { setMatchSquad, getMatchSquads } = await import("../lib/scoring-foundation-service");

    const xi = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const corrId = "11111111-1111-4111-8111-111111111111";

    const row = await setMatchSquad(
      10,
      77,
      100,
      { playingXi: xi, bench: [12], battingOrder: xi, captainId: 1, wicketKeeperId: 2 },
      { actor: { type: "organizer", id: "1" }, expectedSequence: 0, correlationId: corrId },
    );

    expect(row.squadJson.playingXi).toEqual(xi);
    // Authoritative event log + session lineups both written
    expect(store.events).toHaveLength(1);
    expect(store.events[0]?.eventType).toBe(CricketEventType.LINEUP_SET);
    expect(store.events[0]?.payloadJson.playerIds).toEqual(xi);
    expect(store.sessions[0]?.stateJson.lineups[100]).toEqual(xi);
    expect(store.squads[0]?.squadJson.playingXi).toEqual(xi);

    // Idempotent retry with same correlationId does not append duplicate event
    await setMatchSquad(
      10,
      77,
      100,
      { playingXi: xi, bench: [12], battingOrder: xi, captainId: 1, wicketKeeperId: 2 },
      { actor: { type: "organizer", id: "1" }, expectedSequence: 99, correlationId: corrId },
    );
    expect(store.events).toHaveLength(1);

    // Sequence conflict rejected cleanly
    await expect(
      setMatchSquad(
        10,
        77,
        200,
        { playingXi: [21, 22], bench: [] },
        { actor: { type: "organizer", id: "1" }, expectedSequence: 0 },
      ),
    ).rejects.toThrow(/Sequence conflict/i);

    // Next sequence succeeds
    await setMatchSquad(
      10,
      77,
      200,
      { playingXi: [21, 22], bench: [] },
      { actor: { type: "organizer", id: "1" }, expectedSequence: 1 },
    );
    expect(store.events).toHaveLength(2);

    const view = await getMatchSquads(10, 77);
    expect(view.squads.find((s) => s.teamId === 100)?.squadJson.playingXi).toEqual(xi);
    expect(view.squads.find((s) => s.teamId === 200)?.squadJson.playingXi).toEqual([21, 22]);
  }, 15000);

  it("allows authorized scorer to GET squads, enforces scorer match lock on PUT, and rejects terminal matches", async () => {
    const { default: foundationRouter } = await import("../routes/scoring-foundation");

    const app = express();
    app.use(express.json());
    app.use("/tournaments/:tournamentId/scoring/foundation", foundationRouter);

    const scorerHeaders = { authorization: "Bearer token-501" };

    // PUT succeeds when scorer owns match lock
    const okPut = await httpReq(
      app,
      "PUT",
      "/tournaments/10/scoring/foundation/matches/77/squads/100",
      scorerHeaders,
      { playingXi: [1, 2, 3], bench: [] },
    );
    expect(okPut.status).toBe(200);
    expect(okPut.json.squadJson.playingXi).toEqual([1, 2, 3]);

    // GET succeeds for authorized tournament scorer (no organizer cookie required)
    const scorerGet = await httpReq(
      app,
      "GET",
      "/tournaments/10/scoring/foundation/matches/77/squads",
      scorerHeaders,
    );
    expect(scorerGet.status).toBe(200);
    expect(scorerGet.json.squads[0].squadJson.playingXi).toEqual([1, 2, 3]);

    // GET rejected when no auth at all
    const anonGet = await httpReq(
      app,
      "GET",
      "/tournaments/10/scoring/foundation/matches/77/squads",
    );
    expect(anonGet.status).toBe(401);

    // PUT rejected if scorer does NOT hold active match lock
    authState.lockOwnerSessionId = "other-session";
    const lockRejectedPut = await httpReq(
      app,
      "PUT",
      "/tournaments/10/scoring/foundation/matches/77/squads/200",
      scorerHeaders,
      { playingXi: [21, 22], bench: [] },
    );
    expect(lockRejectedPut.status).toBe(409);
    expect(lockRejectedPut.json.code).toBe("MATCH_LOCKED");

    // Restore lock; mark match terminal -> PUT rejected with MATCH_CLOSED
    authState.lockOwnerSessionId = "sess-1";
    store.matches[0]!.status = "completed";
    const closedPut = await httpReq(
      app,
      "PUT",
      "/tournaments/10/scoring/foundation/matches/77/squads/200",
      scorerHeaders,
      { playingXi: [21, 22], bench: [] },
    );
    expect(closedPut.status).toBe(409);
    expect(closedPut.json.code).toBe("MATCH_CLOSED");
  });

  it("reads authoritative session lineups ahead of stale squad cache and clears cache on LINEUP_SET undo", async () => {
    const { getMatchSquads } = await import("../lib/scoring-foundation-service");
    const { appendScoringEvent } = await import("../lib/scoring-service");

    // Seed stale cache row and authoritative LINEUP_SET via scoring event endpoint path
    store.squads.push({
      id: 99,
      matchId: 77,
      teamId: 100,
      squadJson: { playingXi: [999], bench: [888], captainId: null, wicketKeeperId: null },
    });

    await appendScoringEvent(10, 77, {
      eventType: CricketEventType.LINEUP_SET,
      payload: { teamId: 100, playerIds: [11, 12, 13] },
      expectedSequence: 0,
      actor: { type: "scorer", id: "501" },
      lease: { scorerId: 501, sessionId: "sess-1" },
    });

    // Session state + cache both reflect authoritative [11, 12, 13]
    expect(store.squads[0]?.squadJson.playingXi).toEqual([11, 12, 13]);
    expect(store.squads[0]?.squadJson.bench).toEqual([888]);
    const read1 = await getMatchSquads(10, 77);
    expect(read1.squads.find((s) => s.teamId === 100)?.squadJson.playingXi).toEqual([11, 12, 13]);

    // Even if cache becomes stale in DB, getMatchSquads derives authoritative lineup from session state
    store.squads[0]!.squadJson.playingXi = [777];
    const read2 = await getMatchSquads(10, 77);
    expect(read2.squads.find((s) => s.teamId === 100)?.squadJson.playingXi).toEqual([11, 12, 13]);

    // Undo the LINEUP_SET -> cache cleared to [] cleanly
    await appendScoringEvent(10, 77, {
      eventType: CricketEventType.BALL_UNDONE,
      payload: { undoesSequence: 1, undoesEventId: store.events[0]!.id },
      expectedSequence: 1,
      actor: { type: "scorer", id: "501" },
      lease: { scorerId: 501, sessionId: "sess-1" },
    });
    expect(store.squads[0]?.squadJson.playingXi).toEqual([]);
    const state = replayCricketEvents(
      { matchId: 77, tournamentId: 10, homeTeamId: 100, awayTeamId: 200, oversLimit: 20 },
      store.events.map((e) => ({ ...e, payload: e.payloadJson })) as ScoringEventEnvelope[],
    );
    expect(state.lineups[100]).toBeUndefined();
  });
});
