import { beforeEach, describe, expect, it, vi } from "vitest";
import { CricketEventType, type CricketMatchSummary } from "@workspace/scoring-core";

const { store, resetStore, makeMockDb } = vi.hoisted(() => {
  type Row = Record<string, any>;
  const store = {
    tournament: {
      id: 10,
      organizerId: 1,
      sport: "cricket",
      auctionEnabled: false,
      scoringEnabled: true,
    },
    draws: [] as Row[],
    groups: [] as Row[],
    groupMembers: [] as Row[],
    fixtures: [] as Row[],
    matches: [] as Row[],
    sessions: [] as Row[],
    events: [] as Row[],
    squads: [] as Row[],
    standings: [] as Row[],
    assignments: [] as Row[],
    matchPlayerStats: [] as Row[],
    playerStatistics: [] as Row[],
    leaderboardSnapshots: [] as Row[],
    awards: [] as Row[],
    nextId: 1000,
  };

  function resetStore() {
    store.draws = [];
    store.groups = [];
    store.groupMembers = [];
    store.fixtures = [];
    store.matches = [];
    store.sessions = [];
    store.events = [];
    store.squads = [];
    store.standings = [];
    store.assignments = [];
    store.matchPlayerStats = [];
    store.playerStatistics = [];
    store.leaderboardSnapshots = [];
    store.awards = [];
    store.nextId = 1000;
  }

  function mapColName(col: string): string {
    const map: Record<string, string> = {
      tournament_id: "tournamentId",
      draw_id: "drawId",
      group_id: "groupId",
      fixture_id: "fixtureId",
      match_id: "matchId",
      team_id: "teamId",
      player_id: "playerId",
      auction_player_id: "auctionPlayerId",
      sport_slug: "sportSlug",
      event_type: "eventType",
      is_active: "isActive",
      assigned_at: "assignedAt",
      home_team_id: "homeTeamId",
      away_team_id: "awayTeamId",
      winner_team_id: "winnerTeamId",
      round_name: "roundName",
      sort_order: "sortOrder",
      config_json: "configJson",
      summary_json: "summaryJson",
      rules_json: "rulesJson",
      state_json: "stateJson",
      last_event_seq: "lastEventSeq",
      squad_json: "squadJson",
      payload_json: "payloadJson",
      event_version: "eventVersion",
      occurred_at: "occurredAt",
      actor_type: "actorType",
      actor_id: "actorId",
      correlation_id: "correlationId",
      causation_id: "causationId",
      batting_json: "battingJson",
      bowling_json: "bowlingJson",
      fielding_json: "fieldingJson",
      master_player_id: "masterPlayerId",
      matches_played: "matchesPlayed",
      points_scored: "pointsScored",
      stats_json: "statsJson",
      bracket_round: "bracketRound",
      bracket_slot: "bracketSlot",
      format_json: "formatJson",
    };
    return map[col] ?? col;
  }

  // Recursive Drizzle AST evaluator supporting eq, and, or, isNull, isNotNull, inArray
  function evalCond(row: Row, cond: any): boolean {
    if (!cond || typeof cond !== "object" || !Array.isArray(cond.queryChunks)) return true;
    const chunks = cond.queryChunks;
    const rawSql = chunks
      .filter((c: any) => c && Array.isArray(c.value))
      .map((c: any) => c.value.join(""))
      .join("?");

    // Handle `and(...)` / `or(...)` wrapper chunks cleanly
    if (
      chunks.length >= 2 &&
      chunks.some((c: any) => c && typeof c === "object" && "queryChunks" in c && !Array.isArray(c.value)) &&
      !chunks.some((c: any) => c && "name" in c && typeof c.name === "string")
    ) {
      const isOr = rawSql.includes(" or ");
      const subConds = chunks.filter((c: any) => c && typeof c === "object" && "queryChunks" in c);
      if (subConds.length === 0) return true;
      return isOr ? subConds.some((c: any) => evalCond(row, c)) : subConds.every((c: any) => evalCond(row, c));
    }

    // Handle leaf expressions: `col = val`, `col in (v1, v2)`, `col is null`, `col is not null`
    const colChunk = chunks.find((c: any) => c && typeof c === "object" && "name" in c && typeof c.name === "string");
    if (!colChunk) {
      const subConds = chunks.filter((c: any) => c && typeof c === "object" && "queryChunks" in c);
      if (subConds.length > 0) {
        const isOr = rawSql.includes(" or ");
        return isOr ? subConds.some((c: any) => evalCond(row, c)) : subConds.every((c: any) => evalCond(row, c));
      }
      return true;
    }

    const prop = mapColName(colChunk.name);
    const val = row[prop];
    const upper = rawSql.toUpperCase();

    if (upper.includes("IS NOT NULL")) return val != null;
    if (upper.includes("IS NULL")) return val == null;

    // Extract literal params or Param wrapper values
    const params: unknown[] = [];
    for (const c of chunks) {
      if (c && typeof c === "object" && "value" in c && !Array.isArray(c.value)) {
        if (Array.isArray(c.value)) params.push(...c.value);
        else params.push(c.value);
      } else if (Array.isArray(c)) {
        for (const inner of c) {
          if (inner && typeof inner === "object" && "value" in inner && !Array.isArray(inner.value)) {
            params.push(inner.value);
          } else {
            params.push(inner);
          }
        }
      }
    }

    if (upper.includes(" IN ")) {
      const allowed = params.flat();
      return allowed.includes(val);
    }
    if (upper.includes(" > ")) {
      return Number(val) > Number(params[0] ?? 0);
    }
    if (params.length > 0) {
      return val === params[0];
    }
    return true;
  }

  function makeMockDb(tables: Record<string, any>) {
    resetStore();

    function rowsForTable(table: unknown): Row[] {
      if (table === tables.tournamentsTable) return [store.tournament];
      if (table === tables.scoringDrawsTable) return store.draws;
      if (table === tables.scoringGroupsTable) return store.groups;
      if (table === tables.scoringGroupMembersTable) return store.groupMembers;
      if (table === tables.scoringFixturesTable) return store.fixtures;
      if (table === tables.scoringMatchesTable) return store.matches;
      if (table === tables.scoringSessionsTable) return store.sessions;
      if (table === tables.scoringEventsTable) return store.events;
      if (table === tables.scoringMatchSquadsTable) return store.squads;
      if (table === tables.scoringStandingsTable) return store.standings;
      if (table === tables.playerTeamAssignmentsTable) return store.assignments;
      if (table === tables.scoringMatchPlayerStatsTable) return store.matchPlayerStats;
      if (table === tables.playerStatisticsTable) return store.playerStatistics;
      if (table === tables.scoringLeaderboardSnapshotsTable) return store.leaderboardSnapshots;
      if (table === tables.scoringPlayerAwardsTable) return store.awards;
      return [];
    }

    function setTableRows(table: unknown, next: Row[]) {
      if (table === tables.scoringStandingsTable) store.standings = next;
      else if (table === tables.scoringMatchPlayerStatsTable) store.matchPlayerStats = next;
      else if (table === tables.playerStatisticsTable) store.playerStatistics = next;
      else if (table === tables.scoringLeaderboardSnapshotsTable) store.leaderboardSnapshots = next;
      else if (table === tables.scoringPlayerAwardsTable) store.awards = next;
    }

    const exec = (): any => ({
      transaction: async (fn: (tx: any) => Promise<any>) => fn(exec()),
      execute: vi.fn(async () => ({ rows: [] })),
      select: vi.fn((cols?: Record<string, any>) => ({
        from: vi.fn((table: unknown) => {
          let rows = [...rowsForTable(table)];
          const project = (list: Row[]) => {
            if (!cols) return list;
            return list.map((r) => {
              const obj: Row = {};
              for (const [alias, colRef] of Object.entries(cols)) {
                const name = colRef && typeof colRef === "object" && "name" in colRef ? mapColName(colRef.name) : alias;
                obj[alias] = r[name] ?? r[alias];
              }
              return obj;
            });
          };
          const chain: any = {
            innerJoin: vi.fn((joinTable: unknown, _on: any) => {
              if (table === tables.scoringMatchPlayerStatsTable && joinTable === tables.scoringMatchesTable) {
                rows = rows.flatMap((stat) => {
                  const match = store.matches.find((m) => m.id === stat.matchId);
                  if (!match) return [];
                  return [{
                    ...stat,
                    status: match.status,
                    sportSlug: match.sportSlug,
                  }];
                });
              }
              return chain;
            }),
            where: vi.fn((cond: any) => {
              rows = rows.filter((r) => evalCond(r, cond));
              return chain;
            }),
            orderBy: vi.fn(() => {
              const sorted = [...rows].sort((a, b) => (a.sequence ?? a.sortOrder ?? a.id ?? 0) - (b.sequence ?? b.sortOrder ?? b.id ?? 0));
              const p: any = Promise.resolve(project(sorted));
              p.limit = vi.fn(async (n: number) => project(sorted).slice(0, n));
              return p;
            }),
            limit: vi.fn((n: number) => {
              const sliced = project(rows).slice(0, n);
              const p: any = Promise.resolve(sliced);
              p.for = vi.fn(async () => sliced);
              return p;
            }),
            for: vi.fn(async () => project(rows)),
            then: (resolve: any, reject: any) => Promise.resolve(project(rows)).then(resolve, reject),
          };
          return chain;
        }),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: Row | Row[]) => {
          const arr = Array.isArray(vals) ? vals : [vals];
          const target = rowsForTable(table);
          const inserted = arr.map((v) => {
            const row = { id: store.nextId++, ...v };
            target.push(row);
            return row;
          });
          return {
            returning: vi.fn(async () => inserted),
            then: (resolve: any, reject: any) => Promise.resolve(inserted).then(resolve, reject),
          };
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Row) => ({
          where: vi.fn((cond: any) => {
            const target = rowsForTable(table);
            const matched = target.filter((r) => evalCond(r, cond));
            for (const r of matched) Object.assign(r, patch);
            return {
              returning: vi.fn(async () => matched),
              then: (resolve: any, reject: any) => Promise.resolve(matched).then(resolve, reject),
            };
          }),
        })),
      })),
      delete: vi.fn((table: unknown) => ({
        where: vi.fn((cond: any) => {
          const target = rowsForTable(table);
          const remaining = target.filter((r) => !evalCond(r, cond));
          setTableRows(table, remaining);
          return Promise.resolve([]);
        }),
      })),
    });
    return exec();
  }

  return { store, resetStore, makeMockDb };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeMockDb(actual as unknown as Record<string, any>),
  };
});

vi.mock("../lib/master-sports/cricket-franchise-registry", () => ({
  resolveCricketFranchiseTeamsByIds: vi.fn(async (_tid: number, ids: number[]) =>
    new Map(ids.map((id) => [id, { teamId: id, name: `Team ${id}`, shortCode: `T${id}`, color: null }])),
  ),
  resolveCricketFranchisePlayersByIds: vi.fn(async (_tid: number, ids: number[]) =>
    new Map(ids.map((id) => [id, { id, displayName: `Player ${id}` }])),
  ),
  listCricketFranchiseTeams: vi.fn(async () => []),
  listCricketFranchisePlayers: vi.fn(async () => []),
}));

function makeBallEvent(
  matchId: number,
  seq: number,
  params: {
    innings: number;
    over: number;
    ball: number;
    strikerId: number;
    nonStrikerId: number;
    bowlerId: number;
    runsOffBat: number;
    extrasType?: "wide" | "no_ball" | "bye" | "leg_bye" | null;
    extrasRuns?: number;
    isLegalDelivery?: boolean;
    wicket?: { type: string; dismissedPlayerId: number; fielderId?: number } | null;
  },
) {
  return {
    id: seq,
    matchId,
    tournamentId: 10,
    fixtureId: null,
    sportSlug: "cricket",
    eventType: CricketEventType.BALL_RECORDED,
    eventVersion: 1,
    sequence: seq,
    occurredAt: new Date(),
    actorType: "scorer",
    actorId: "501",
    correlationId: null,
    causationId: null,
    payloadJson: {
      innings: params.innings,
      over: params.over,
      ball: params.ball,
      strikerId: params.strikerId,
      nonStrikerId: params.nonStrikerId,
      bowlerId: params.bowlerId,
      runsOffBat: params.runsOffBat,
      extras: { type: params.extrasType ?? null, runs: params.extrasRuns ?? 0 },
      wicket: params.wicket ?? null,
      isLegalDelivery: params.isLegalDelivery ?? true,
    },
  };
}

function makeSummary(
  homeTeamId: number,
  awayTeamId: number,
  winnerTeamId: number | null,
  status: "completed" | "no_result" | "abandoned" = "completed",
  runs1 = 40,
  runs2 = 30,
): CricketMatchSummary {
  return {
    homeTeamId,
    awayTeamId,
    oversLimit: 5,
    currentInnings: 2,
    matchStatus: status,
    target: runs1 + 1,
    winnerTeamId,
    resultText: status === "no_result" ? "No Result" : winnerTeamId ? `Team ${winnerTeamId} won` : "Match Tied",
    innings: [
      { innings: 1, battingTeamId: homeTeamId, bowlingTeamId: awayTeamId, runs: runs1, wickets: 2, overs: "5.0", phase: "completed" },
      { innings: 2, battingTeamId: awayTeamId, bowlingTeamId: homeTeamId, runs: runs2, wickets: 4, overs: "5.0", phase: "completed" },
    ],
  };
}

describe("Phase 7 P1-3 — Cricket Player Statistics, Appearances, Rebuild Parity & Exclusions", () => {
  beforeEach(() => {
    resetStore();
  });

  it("derives non-batting/non-bowling Playing XI appearances from authoritative LINEUP_SET ahead of stale squads cache", async () => {
    const {
      syncCricketMatchStatistics,
      aggregateCompletedTournamentPlayers,
      rebuildCricketPlayerStatistics,
      loadCanonicalCricketStats,
    } = await import("../lib/cricket-player-statistics");

    store.assignments = [
      { tournamentId: 10, sport: "cricket", auctionPlayerId: 101, playerId: "mem_101", isActive: true, assignedAt: new Date("2026-01-01") },
      { tournamentId: 10, sport: "cricket", auctionPlayerId: 102, playerId: "mem_102", isActive: true, assignedAt: new Date("2026-01-01") },
      { tournamentId: 10, sport: "cricket", auctionPlayerId: 103, playerId: "mem_103", isActive: true, assignedAt: new Date("2026-01-01") }, // XI specialist who never bats/bowls/fields
      { tournamentId: 10, sport: "cricket", auctionPlayerId: 201, playerId: "mem_201", isActive: true, assignedAt: new Date("2026-01-01") },
    ];

    // Match 1: Completed. LINEUP_SET includes 101, 102, 103. Stale scoringMatchSquads does NOT include 103!
    store.matches.push({
      id: 1,
      tournamentId: 10,
      fixtureId: null,
      sportSlug: "cricket",
      homeTeamId: 1,
      awayTeamId: 2,
      status: "completed",
      rulesJson: { overs: 5, ballsPerOver: 6 },
    });
    store.squads.push({
      id: 1,
      matchId: 1,
      teamId: 1,
      squadJson: { playingXi: [101, 102], bench: [103] },
    });
    store.events.push(
      {
        id: 1,
        matchId: 1,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        eventType: CricketEventType.MATCH_STARTED,
        eventVersion: 1,
        sequence: 1,
        occurredAt: new Date(),
        actorType: "scorer",
        actorId: "1",
        correlationId: null,
        causationId: null,
        payloadJson: { tossWinnerTeamId: 1, electedTo: "bat", oversLimit: 5 },
      },
      {
        id: 2,
        matchId: 1,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        eventType: CricketEventType.LINEUP_SET,
        eventVersion: 1,
        sequence: 2,
        occurredAt: new Date(),
        actorType: "scorer",
        actorId: "1",
        correlationId: null,
        causationId: null,
        payloadJson: { teamId: 1, playerIds: [101, 102, 103] },
      },
      makeBallEvent(1, 3, {
        innings: 1,
        over: 0,
        ball: 1,
        strikerId: 101,
        nonStrikerId: 102,
        bowlerId: 201,
        runsOffBat: 4,
      }),
      makeBallEvent(1, 4, {
        innings: 1,
        over: 0,
        ball: 2,
        strikerId: 101,
        nonStrikerId: 102,
        bowlerId: 201,
        runsOffBat: 6,
        wicket: { type: "caught", dismissedPlayerId: 102, fielderId: 201 },
      }),
    );

    // Match 2: Abandoned! Must be completely excluded from stats and appearances.
    store.matches.push({
      id: 2,
      tournamentId: 10,
      fixtureId: null,
      sportSlug: "cricket",
      homeTeamId: 1,
      awayTeamId: 2,
      status: "abandoned",
      rulesJson: { overs: 5, ballsPerOver: 6 },
    });
    store.events.push(
      {
        id: 5,
        matchId: 2,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        eventType: CricketEventType.LINEUP_SET,
        eventVersion: 1,
        sequence: 1,
        occurredAt: new Date(),
        actorType: "scorer",
        actorId: "1",
        correlationId: null,
        causationId: null,
        payloadJson: { teamId: 1, playerIds: [101, 102, 103] },
      },
      makeBallEvent(2, 2, {
        innings: 1,
        over: 0,
        ball: 1,
        strikerId: 101,
        nonStrikerId: 102,
        bowlerId: 201,
        runsOffBat: 6,
      }),
    );

    // Incremental sync for both matches (repeating sync for Match 1 must NOT double-count)
    await syncCricketMatchStatistics(1);
    await syncCricketMatchStatistics(1);
    await syncCricketMatchStatistics(2);

    const { aggregates } = await aggregateCompletedTournamentPlayers(10);
    // 103 never batted/bowled/fielded, still gets 1 match played from LINEUP_SET, 0 from abandoned match 2
    expect(aggregates.get(103)?.matches).toBe(1);
    expect(aggregates.get(103)?.innings).toBe(0);

    // 101 batted 1 completed match only (10 runs, 2 balls, 1 four, 1 six -> not abandoned match 2's 6)
    expect(aggregates.get(101)?.matches).toBe(1);
    expect(aggregates.get(101)?.runs).toBe(10);
    expect(aggregates.get(101)?.balls).toBe(2);
    expect(aggregates.get(101)?.fours).toBe(1);
    expect(aggregates.get(101)?.sixes).toBe(1);

    // Bowler + fielder 201 got 1 wicket, 1 catch, 10 runs conceded
    expect(aggregates.get(201)?.wickets).toBe(1);
    expect(aggregates.get(201)?.catches).toBe(1);
    expect(aggregates.get(201)?.runsConceded).toBe(10);

    const incrementalSnapshot = store.playerStatistics.map((r) => ({
      playerId: r.playerId,
      tournamentId: r.tournamentId,
      matchesPlayed: r.matchesPlayed,
      pointsScored: r.pointsScored,
      statsJson: r.statsJson,
    }));

    // Full rebuild must produce exact parity with incremental aggregation
    await rebuildCricketPlayerStatistics();
    const rebuildSnapshot = store.playerStatistics.map((r) => ({
      playerId: r.playerId,
      tournamentId: r.tournamentId,
      matchesPlayed: r.matchesPlayed,
      pointsScored: r.pointsScored,
      statsJson: r.statsJson,
    }));
    expect(rebuildSnapshot).toEqual(incrementalSnapshot);

    const canonical103 = await loadCanonicalCricketStats("mem_103");
    expect(canonical103.career?.matches).toBe(1);
    expect(canonical103.career?.innings).toBe(0);
  });

  it("aggregates multi-match batting/bowling/fielding rates accurately without double counting", async () => {
    const { syncCricketMatchStatistics, aggregateCompletedTournamentPlayers } = await import(
      "../lib/cricket-player-statistics"
    );
    const { derivedCricketStats } = await import("@workspace/scoring-core");

    store.assignments = [
      { tournamentId: 10, sport: "cricket", auctionPlayerId: 101, playerId: "mem_101", isActive: true, assignedAt: new Date() },
      { tournamentId: 10, sport: "cricket", auctionPlayerId: 201, playerId: "mem_201", isActive: true, assignedAt: new Date() },
    ];

    // Match 10: Batter 101 scores 50 off 25 balls (out), Bowler 201 bowls 6 balls, concedes 12, takes 1 wicket
    // Match 11: Batter 101 scores 30* off 15 balls (not out), Bowler 201 bowls 6 balls, concedes 6, takes 2 wickets
    for (const [mId, batRuns, balls, out, bowlWickets] of [
      [10, 50, 25, true, 1],
      [11, 30, 15, false, 2],
    ] as const) {
      store.matches.push({
        id: mId,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        homeTeamId: 1,
        awayTeamId: 2,
        status: "completed",
        rulesJson: { overs: 5, ballsPerOver: 6 },
      });
      store.events.push({
        id: store.events.length + 1,
        matchId: mId,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        eventType: CricketEventType.MATCH_STARTED,
        eventVersion: 1,
        sequence: 1,
        occurredAt: new Date(),
        actorType: "scorer",
        actorId: "1",
        correlationId: null,
        causationId: null,
        payloadJson: { tossWinnerTeamId: 1, electedTo: "bat", oversLimit: 5 },
      });
      let seq = 2;
      const runsPerBall = Math.floor(batRuns / balls);
      let remaining = batRuns;
      for (let b = 0; b < balls; b++) {
        const isLast = b === balls - 1;
        const r = isLast ? remaining : runsPerBall;
        remaining -= r;
        store.events.push(
          makeBallEvent(mId, seq++, {
            innings: 1,
            over: Math.floor(b / 6),
            ball: (b % 6) + 1,
            strikerId: 101,
            nonStrikerId: 102,
            bowlerId: 201,
            runsOffBat: r,
            wicket: isLast && out ? { type: "bowled", dismissedPlayerId: 101 } : null,
          }),
        );
      }
      // Second spell bowler credit on match 11 so we have 2 wickets
      if (bowlWickets === 2) {
        store.events.push(
          makeBallEvent(mId, seq++, {
            innings: 1,
            over: 4,
            ball: 2,
            strikerId: 102,
            nonStrikerId: 103,
            bowlerId: 201,
            runsOffBat: 0,
            wicket: { type: "caught", dismissedPlayerId: 102, fielderId: 201 },
          }),
          makeBallEvent(mId, seq++, {
            innings: 1,
            over: 4,
            ball: 3,
            strikerId: 103,
            nonStrikerId: 104,
            bowlerId: 201,
            runsOffBat: 0,
            wicket: { type: "stumped", dismissedPlayerId: 103, fielderId: 202 },
          }),
        );
      }
      await syncCricketMatchStatistics(mId);
    }

    const { aggregates } = await aggregateCompletedTournamentPlayers(10);
    const batStats = derivedCricketStats(aggregates.get(101)!);
    expect(batStats.matches).toBe(2);
    expect(batStats.innings).toBe(2);
    expect(batStats.runs).toBe(80);
    expect(batStats.balls).toBe(40);
    expect(batStats.highestScore).toBe(50);
    expect(batStats.strikeRate).toBe(200);
    expect(batStats.battingAverage).toBe(80); // 1 dismissal (80 / 1)

    const bowlStats = derivedCricketStats(aggregates.get(201)!);
    expect(bowlStats.wickets).toBe(3);
    expect(bowlStats.catches).toBe(1);
    expect(bowlStats.bestBowlingWickets).toBe(2);
    expect(bowlStats.bowlingAverage).toBe(26.67); // 80 / 3
    expect(aggregates.get(202)?.stumpings).toBe(1);
  });
});

describe("Phase 7 — Standings (Draw + Standalone) & no_result Progression", () => {
  beforeEach(() => {
    resetStore();
  });

  it("supports standalone matches (fixtureId = null) both solo and alongside draw-based standings without double counting", async () => {
    const { rebuildTournamentStandings, getScoringStandings } = await import("../lib/scoring-standings");

    // 1. Standalone-only tournament (no draws)
    store.matches = [
      {
        id: 301,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        homeTeamId: 1,
        awayTeamId: 2,
        status: "completed",
        winnerTeamId: 1,
        roundName: null,
        matchTypeId: "league",
        summaryJson: makeSummary(1, 2, 1, "completed", 50, 40),
      },
      {
        id: 302,
        tournamentId: 10,
        fixtureId: null,
        sportSlug: "cricket",
        homeTeamId: 1,
        awayTeamId: 2,
        status: "no_result",
        winnerTeamId: null,
        roundName: null,
        matchTypeId: "league",
        summaryJson: makeSummary(1, 2, null, "no_result", 12, 0),
      },
    ];

    await rebuildTournamentStandings(10);
    await rebuildTournamentStandings(10); // Repeated rebuild must NOT double count

    const soloStandings = await getScoringStandings(10, { bypassCache: true });
    expect(soloStandings).toHaveLength(2);
    const t1 = soloStandings.find((r) => r.teamId === 1)!;
    const t2 = soloStandings.find((r) => r.teamId === 2)!;
    expect(t1.drawId).toBeNull();
    expect(t1.played).toBe(2);
    expect(t1.won).toBe(1);
    expect(t1.noResult).toBe(1);
    expect(t1.points).toBe(3); // 2 + 1
    expect(t2.played).toBe(2);
    expect(t2.points).toBe(1); // 0 + 1

    // 2. Add a draw with draw-scoped matches: BOTH draw and standalone rows appear separately, zero double counting
    store.draws.push({ id: 5, tournamentId: 10, name: "League Draw", configJson: { knockoutTeamsPerGroup: 1 } });
    store.groups.push({ id: 50, tournamentId: 10, drawId: 5, name: "Group A", sortOrder: 1 });
    store.groupMembers.push(
      { id: 1, groupId: 50, teamId: 3, seed: 1 },
      { id: 2, groupId: 50, teamId: 4, seed: 2 },
    );
    store.fixtures.push({
      id: 500,
      tournamentId: 10,
      drawId: 5,
      groupId: 50,
      homeTeamId: 3,
      awayTeamId: 4,
      roundName: "Group A — Match 1",
      status: "completed",
    });
    store.matches.push({
      id: 303,
      tournamentId: 10,
      fixtureId: 500,
      sportSlug: "cricket",
      homeTeamId: 3,
      awayTeamId: 4,
      status: "completed",
      winnerTeamId: 3,
      roundName: "Group A — Match 1",
      matchTypeId: "league",
      summaryJson: makeSummary(3, 4, 3, "completed", 60, 45),
    });

    await rebuildTournamentStandings(10);
    const mixedStandings = await getScoringStandings(10, { bypassCache: true });
    const drawTeam3 = mixedStandings.find((r) => r.drawId === 5 && r.teamId === 3)!;
    const standaloneTeam1 = mixedStandings.find((r) => r.drawId === null && r.teamId === 1)!;
    expect(drawTeam3.played).toBe(1);
    expect(drawTeam3.points).toBe(2);
    expect(standaloneTeam1.played).toBe(2);
    expect(standaloneTeam1.points).toBe(3);
  });

  it("treats no_result as terminal for group-stage completion and qualifies teams into knockout slots", async () => {
    const { advanceTournamentProgression } = await import("../lib/tournament-progression-service");

    store.draws.push({
      id: 9,
      tournamentId: 10,
      name: "Cup Draw",
      configJson: { knockoutTeamsPerGroup: 1 },
    });
    store.groups.push(
      { id: 91, tournamentId: 10, drawId: 9, name: "Group A", sortOrder: 1 },
      { id: 92, tournamentId: 10, drawId: 9, name: "Group B", sortOrder: 2 },
    );
    store.groupMembers.push(
      { id: 1, groupId: 91, teamId: 11, seed: 1 },
      { id: 2, groupId: 91, teamId: 12, seed: 2 },
      { id: 3, groupId: 92, teamId: 13, seed: 1 },
      { id: 4, groupId: 92, teamId: 14, seed: 2 },
    );
    store.fixtures.push(
      // Group A fixture 1 completed, fixture 2 ended in no_result!
      { id: 901, tournamentId: 10, drawId: 9, groupId: 91, homeTeamId: 11, awayTeamId: 12, roundName: "Group A", status: "completed", winnerTeamId: 11 },
      { id: 902, tournamentId: 10, drawId: 9, groupId: 91, homeTeamId: 12, awayTeamId: 11, roundName: "Group A", status: "no_result", winnerTeamId: null },
      // Group B completed
      { id: 903, tournamentId: 10, drawId: 9, groupId: 92, homeTeamId: 13, awayTeamId: 14, roundName: "Group B", status: "completed", winnerTeamId: 14 },
      // Final waiting on group qualifiers
      {
        id: 904,
        tournamentId: 10,
        drawId: 9,
        groupId: null,
        homeTeamId: 0,
        awayTeamId: 0,
        roundName: "Final",
        bracketRound: 1,
        bracketSlot: 1,
        status: "scheduled",
        formatJson: {
          bracketRound: 1,
          bracketSlot: 1,
          homeSource: { type: "group_rank", groupId: 91, groupName: "Group A", rank: 1 },
          awaySource: { type: "group_rank", groupId: 92, groupName: "Group B", rank: 1 },
        },
      },
    );
    store.matches.push(
      {
        id: 801,
        tournamentId: 10,
        fixtureId: 901,
        sportSlug: "cricket",
        homeTeamId: 11,
        awayTeamId: 12,
        status: "completed",
        winnerTeamId: 11,
        summaryJson: makeSummary(11, 12, 11, "completed", 50, 40),
      },
      {
        id: 802,
        tournamentId: 10,
        fixtureId: 902,
        sportSlug: "cricket",
        homeTeamId: 12,
        awayTeamId: 11,
        status: "no_result",
        winnerTeamId: null,
        summaryJson: makeSummary(12, 11, null, "no_result", 10, 0),
      },
      {
        id: 803,
        tournamentId: 10,
        fixtureId: 903,
        sportSlug: "cricket",
        homeTeamId: 13,
        awayTeamId: 14,
        status: "completed",
        winnerTeamId: 14,
        summaryJson: makeSummary(13, 14, 14, "completed", 40, 41),
      },
      {
        id: 804,
        tournamentId: 10,
        fixtureId: 904,
        sportSlug: "cricket",
        homeTeamId: 0,
        awayTeamId: 0,
        status: "scheduled",
        rulesJson: { overs: 5, maxWickets: 10 },
      },
    );

    const result = await advanceTournamentProgression(10);
    expect(result.qualificationsResolved).toBe(true);
    expect(result.advancedCount).toBe(1);

    const finalFixture = store.fixtures.find((f) => f.id === 904)!;
    // Group A winner: team 11 (2 pts win + 1 pt NR = 3 pts), Group B winner: team 14
    expect(finalFixture.homeTeamId).toBe(11);
    expect(finalFixture.awayTeamId).toBe(14);
  });
});
