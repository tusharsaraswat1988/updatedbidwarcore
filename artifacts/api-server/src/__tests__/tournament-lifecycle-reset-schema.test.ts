import { beforeEach, describe, expect, it, vi } from "vitest";

const { store, resetStore, makeDbMock } = vi.hoisted(() => {
  type Row = Record<string, any>;

  const ALLOWED_COLUMNS: Record<string, Set<string>> = {
    players: new Set([
      "id",
      "tournamentId",
      "serialNo",
      "teamId",
      "name",
      "status",
      "soldPrice",
      "retainedPrice",
      "updatedAt",
    ]),
    auction_sessions: new Set([
      "id",
      "tournamentId",
      "status",
      "currentPlayerId",
      "currentPlayerStartedAt",
      "currentBid",
      "currentBidTeamId",
      "timerSeconds",
      "timerEndsAt",
      "timerType",
      "pausedTimeRemaining",
      "manualBiddingStage",
      "manualBidRoundId",
      "deferredPlayerIds",
      "randomDrawQueue",
      "reAuctionStrategyJson",
      "displayCountdown",
      "soldPlayersCount",
      "unsoldPlayersCount",
      "fortuneWheelActive",
      "wheelSpinning",
      "wheelWinner",
      "lastPurseBoosterJson",
      "lastLedToastJson",
      "lastOutcome",
      "lastAction",
      "revision",
      "updatedAt",
    ]),
    scoring_matches: new Set([
      "id",
      "tournamentId",
      "fixtureId",
      "sportSlug",
      "status",
      "homeTeamId",
      "awayTeamId",
      "rulesJson",
      "runtimePrepMetadataJson",
      "matchTypeId",
      "winnerTeamId",
      "resultSummary",
      "summaryJson",
      "currentProjectionVersion",
      "startedAt",
      "completedAt",
      "updatedAt",
    ]),
    scoring_fixtures: new Set([
      "id",
      "tournamentId",
      "sportSlug",
      "status",
      "resultSummary",
      "winnerTeamId",
      "updatedAt",
    ]),
    scoring_sessions: new Set([
      "id",
      "matchId",
      "tournamentId",
      "status",
      "stateJson",
      "displayOverlay",
      "displayOverlayJson",
      "lastEventSeq",
      "updatedAt",
    ]),
    scoring_standings: new Set([
      "id",
      "tournamentId",
      "drawId",
      "teamId",
      "played",
      "won",
      "lost",
      "tied",
      "noResult",
      "points",
      "netRunRate",
      "extrasJson",
      "updatedAt",
    ]),
    purse_boosters: new Set([
      "status",
      "cancelledByType",
      "cancelledByLabel",
      "cancelledAt",
      "cancelReason",
    ]),
  };

  function cloneState(s: typeof store) {
    return structuredClone({
      tournaments: s.tournaments,
      teams: s.teams,
      players: s.players,
      bids: s.bids,
      auctionBidEvents: s.auctionBidEvents,
      auctionPlayerEvents: s.auctionPlayerEvents,
      auctionTimerEvents: s.auctionTimerEvents,
      auctionManualBidEntries: s.auctionManualBidEntries,
      auctionSessions: s.auctionSessions,
      purseBoosters: s.purseBoosters,
      auctionDemoSessions: s.auctionDemoSessions,
      auctionDemoOwnedRecords: s.auctionDemoOwnedRecords,
      scoringMatches: s.scoringMatches,
      scoringFixtures: s.scoringFixtures,
      scoringSessions: s.scoringSessions,
      scoringEvents: s.scoringEvents,
      scoringDlsCalculations: s.scoringDlsCalculations,
      scoringMatchPlayerStats: s.scoringMatchPlayerStats,
      scoringPlayerAwards: s.scoringPlayerAwards,
      scoringMatchSquads: s.scoringMatchSquads,
      scoringLeaderboardSnapshots: s.scoringLeaderboardSnapshots,
      scorerMatchLocks: s.scorerMatchLocks,
      scoringStandings: s.scoringStandings,
      badmintonAnalytics: s.badmintonAnalytics,
      badmintonFixtures: s.badmintonFixtures,
      badmintonMatchDetails: s.badmintonMatchDetails,
      badmintonPairStandings: s.badmintonPairStandings,
    });
  }

  const store = {
    failOnTableUpdate: null as string | null,
    tournaments: [] as Row[],
    teams: [] as Row[],
    players: [] as Row[],
    bids: [] as Row[],
    auctionBidEvents: [] as Row[],
    auctionPlayerEvents: [] as Row[],
    auctionTimerEvents: [] as Row[],
    auctionManualBidEntries: [] as Row[],
    auctionSessions: [] as Row[],
    purseBoosters: [] as Row[],
    auctionDemoSessions: [] as Row[],
    auctionDemoOwnedRecords: [] as Row[],
    scoringMatches: [] as Row[],
    scoringFixtures: [] as Row[],
    scoringSessions: [] as Row[],
    scoringEvents: [] as Row[],
    scoringDlsCalculations: [] as Row[],
    scoringMatchPlayerStats: [] as Row[],
    scoringPlayerAwards: [] as Row[],
    scoringMatchSquads: [] as Row[],
    scoringLeaderboardSnapshots: [] as Row[],
    scorerMatchLocks: [] as Row[],
    scoringStandings: [] as Row[],
    badmintonAnalytics: [] as Row[],
    badmintonFixtures: [] as Row[],
    badmintonMatchDetails: [] as Row[],
    badmintonPairStandings: [] as Row[],
  };

  function resetStore() {
    store.failOnTableUpdate = null;
    store.tournaments = [
      {
        id: 1,
        name: "Trial Cup",
        sport: "cricket",
        status: "live",
        timerSeconds: 30,
        resetCount: 0,
        lastResetAt: null,
        lastResetBy: null,
        officialActivatedAt: null,
        licenseStatus: "active",
        adminLocked: false,
      },
      {
        id: 2,
        name: "Other Tournament",
        sport: "cricket",
        status: "live",
        timerSeconds: 30,
        resetCount: 0,
        officialActivatedAt: null,
        licenseStatus: "trial",
        adminLocked: false,
      },
    ];
    store.teams = [
      { id: 10, tournamentId: 1, name: "Tigers", purseUsed: 50000 },
      { id: 20, tournamentId: 1, name: "Eagles", purseUsed: 30000 },
    ];
    store.players = [
      {
        id: 101,
        tournamentId: 1,
        serialNo: 1,
        teamId: 10,
        name: "Sold Batter",
        status: "sold",
        soldPrice: 50000,
        retainedPrice: null,
      },
      {
        id: 102,
        tournamentId: 1,
        serialNo: 2,
        teamId: 20,
        name: "Retained Captain",
        status: "retained",
        soldPrice: null,
        retainedPrice: 30000,
      },
      {
        id: 201,
        tournamentId: 2,
        serialNo: 1,
        teamId: 99,
        name: "Other Tournament Sold",
        status: "sold",
        soldPrice: 70000,
      },
    ];
    store.bids = [{ id: 1, tournamentId: 1, playerId: 101, amount: 50000 }];
    store.auctionBidEvents = [{ id: 1, tournamentId: 1 }];
    store.auctionPlayerEvents = [{ id: 1, tournamentId: 1 }];
    store.auctionTimerEvents = [{ id: 1, tournamentId: 1 }];
    store.auctionManualBidEntries = [{ id: 1, tournamentId: 1, playerId: 101 }];
    store.auctionSessions = [{ id: 1, tournamentId: 1, status: "bidding", soldPlayersCount: 1, manualBiddingStage: "bidding", manualBidRoundId: "round-1" }];
    store.purseBoosters = [
      { id: 1, tournamentId: 1, teamId: 10, amount: 10000, status: "active", cancelReason: null },
      { id: 2, tournamentId: 1, teamId: 20, amount: 5000, status: "cancelled", cancelReason: "Manual cancel" },
      { id: 3, tournamentId: 2, teamId: 99, amount: 10000, status: "active", cancelReason: null },
    ];
    store.auctionDemoSessions = [];
    store.auctionDemoOwnedRecords = [];
    store.scoringMatches = [
      {
        id: 500,
        tournamentId: 1,
        fixtureId: 600,
        sportSlug: "cricket",
        status: "completed",
        homeTeamId: 10,
        awayTeamId: 20,
        rulesJson: { overs: 6, maxWickets: 10, ballsPerOver: 6 },
        runtimePrepMetadataJson: null,
        matchTypeId: "league",
        winnerTeamId: 10,
        resultSummary: "Tigers won by 10 runs",
        summaryJson: { runs: 72 },
        currentProjectionVersion: 18,
        startedAt: new Date("2026-12-01T10:00:00Z"),
        completedAt: new Date("2026-12-01T11:00:00Z"),
      },
      {
        id: 599,
        tournamentId: 2,
        fixtureId: 699,
        sportSlug: "cricket",
        status: "completed",
        homeTeamId: 98,
        awayTeamId: 99,
        rulesJson: { overs: 6, maxWickets: 10 },
        winnerTeamId: 99,
        resultSummary: "Untouched match",
        summaryJson: { runs: 90 },
        currentProjectionVersion: 22,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    ];
    store.scoringFixtures = [
      {
        id: 600,
        tournamentId: 1,
        sportSlug: "cricket",
        status: "completed",
        winnerTeamId: 10,
        resultSummary: "Tigers won by 10 runs",
      },
    ];
    store.scoringSessions = [
      {
        id: 700,
        matchId: 500,
        tournamentId: 1,
        status: "completed",
        stateJson: { currentInnings: 2, innings: [{ runs: 72 }] },
        displayOverlay: "result",
        displayOverlayJson: { banner: "Winner" },
        lastEventSeq: 18,
      },
    ];
    store.scoringEvents = [
      { id: 1, matchId: 500, tournamentId: 1, sportSlug: "cricket", sequence: 1 },
      { id: 2, matchId: 500, tournamentId: 1, sportSlug: "cricket", sequence: 2 },
      { id: 3, matchId: 599, tournamentId: 2, sportSlug: "cricket", sequence: 1 },
    ];
    store.scoringDlsCalculations = [{ id: 1, matchId: 500, tournamentId: 1 }];
    store.scoringMatchPlayerStats = [{ id: 1, matchId: 500, tournamentId: 1 }];
    store.scoringPlayerAwards = [{ id: 1, matchId: 500, tournamentId: 1 }];
    store.scoringMatchSquads = [{ id: 1, matchId: 500, teamId: 10 }];
    store.scoringLeaderboardSnapshots = [{ id: 1, tournamentId: 1, category: "top_scorers" }];
    store.scorerMatchLocks = [{ matchId: 500, scorerId: 9 }];
    store.scoringStandings = [
      {
        id: 1,
        tournamentId: 1,
        teamId: 10,
        played: 1,
        won: 1,
        lost: 0,
        tied: 0,
        noResult: 0,
        points: 2,
        netRunRate: "1.667",
        extrasJson: { runsScored: 72 },
      },
    ];
    store.badmintonAnalytics = [];
    store.badmintonFixtures = [];
    store.badmintonMatchDetails = [];
    store.badmintonPairStandings = [];
  }

  function makeDbMock(tableMap: Map<unknown, { name: string; rowsKey: keyof typeof store }>) {
    resetStore();

    const makeExec = (working: typeof store): any => {
      const tableRows = (table: unknown): { name: string; rows: Row[]; rowsKey: keyof typeof store } => {
        const meta = tableMap.get(table);
        if (!meta) throw new Error("Unmapped table in lifecycle test mock");
        return { name: meta.name, rows: working[meta.rowsKey] as Row[], rowsKey: meta.rowsKey };
      };

      const extractNumbersFromExpr = (expr: unknown): number[] => {
        const nums: number[] = [];
        const seen = new Set<unknown>();
        const walk = (node: unknown) => {
          if (!node || typeof node !== "object" || seen.has(node)) return;
          seen.add(node);
          const rec = node as Record<string, unknown>;
          if (typeof rec.value === "number") nums.push(rec.value);
          if (Array.isArray(rec.queryChunks)) {
            for (const c of rec.queryChunks) walk(c);
          }
          for (const v of Object.values(rec)) {
            if (v && typeof v === "object") walk(v);
          }
        };
        walk(expr);
        return nums;
      };

      const filterByTid = (rows: Row[], name: string): Row[] => {
        if (name === "scoring_events" || name === "scoring_dls_calculations" || name === "scoring_match_player_stats" || name === "scoring_player_awards" || name === "scoring_match_squads" || name === "scorer_match_locks" || name === "scoring_sessions") {
          return rows.filter((r) => r.matchId === 500 || r.tournamentId === 1);
        }
        return rows.filter((r) => ("tournamentId" in r ? r.tournamentId === 1 : r.id === 1));
      };

      return {
        transaction: async (fn: (tx: any) => Promise<any>) => {
          const snapshot = cloneState(working);
          try {
            return await fn(makeExec(working));
          } catch (err) {
            Object.assign(working, snapshot);
            throw err;
          }
        },
        execute: vi.fn(async () => ({ rows: [] })),
        select: vi.fn(() => ({
          from: vi.fn((table: unknown) => {
            const { name, rows } = tableRows(table);
            const matchedAll = name === "tournaments"
              ? rows.filter((r) => r.id === 1)
              : rows.filter((r) =>
                  r.tournamentId === 1 &&
                  (name !== "players" || r.status === "retained") &&
                  (name !== "scoring_matches" || r.sportSlug === "cricket"),
                );
            const promise: any = Promise.resolve(matchedAll);
            promise.where = vi.fn((expr: unknown) => {
              let matched = matchedAll;
              if (name === "players") {
                const nums = extractNumbersFromExpr(expr);
                const teamIdFilter = nums.find((n) => n === 10 || n === 20);
                if (teamIdFilter != null) {
                  matched = matchedAll.filter((r) => r.teamId === teamIdFilter);
                }
              }
              const inner: any = Promise.resolve(matched);
              inner.for = vi.fn(async () => matched);
              return inner;
            });
            return promise;
          }),
        })),
        update: vi.fn((table: unknown) => {
          const { name, rows } = tableRows(table);
          return {
            set: vi.fn((patch: Row) => {
              // Enforce real schema columns (reject currentScoreJson, matchResultJson, startedAt on scoring_fixtures, unsoldCount, phase, etc.)
              const allowed = ALLOWED_COLUMNS[name];
              if (allowed) {
                for (const key of Object.keys(patch)) {
                  if (!allowed.has(key)) {
                    throw new Error(`Invalid schema column "${key}" on table "${name}"`);
                  }
                }
              }
              if (store.failOnTableUpdate === name) {
                throw new Error(`Simulated DB failure updating ${name}`);
              }
              return {
                where: vi.fn((expr: unknown) => {
                  const updated: Row[] = [];
                  const teamNums = name === "teams" ? extractNumbersFromExpr(expr) : [];
                  for (const row of rows) {
                      const belongs =
                      name === "tournaments"
                        ? row.id === 1
                        : name === "teams"
                          ? teamNums.includes(row.id)
                          : name === "scoring_sessions"
                            ? row.matchId === 500
                            : name === "purse_boosters"
                              ? row.tournamentId === 1 && row.status === "active"
                              : row.tournamentId === 1 &&
                                !(name === "players" && row.status === "retained");
                    if (belongs) {
                      Object.assign(row, patch);
                      updated.push(row);
                    }
                  }
                  const p: any = Promise.resolve(updated);
                  p.returning = vi.fn(async () => updated);
                  return p;
                }),
              };
            }),
          };
        }),
        delete: vi.fn((table: unknown) => {
          const { name, rowsKey } = tableRows(table);
          return {
            where: vi.fn(() => {
              const allRows = working[rowsKey] as Row[];
              const toRemove = filterByTid(allRows, name);
              const removedSet = new Set(toRemove);
              (working[rowsKey] as Row[]) = allRows.filter((r) => !removedSet.has(r));
              const p: any = Promise.resolve(toRemove);
              p.returning = vi.fn(async () => toRemove);
              return p;
            }),
          };
        }),
      };
    };

    return makeExec(store);
  }

  return { store, resetStore, makeDbMock };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  const map = new Map<unknown, { name: string; rowsKey: keyof typeof store }>([
    [actual.tournamentsTable, { name: "tournaments", rowsKey: "tournaments" }],
    [actual.teamsTable, { name: "teams", rowsKey: "teams" }],
    [actual.playersTable, { name: "players", rowsKey: "players" }],
    [actual.bidsTable, { name: "bids", rowsKey: "bids" }],
    [actual.auctionBidEventsTable, { name: "auction_bid_events", rowsKey: "auctionBidEvents" }],
    [actual.auctionPlayerEventsTable, { name: "auction_player_events", rowsKey: "auctionPlayerEvents" }],
    [actual.auctionTimerEventsTable, { name: "auction_timer_events", rowsKey: "auctionTimerEvents" }],
    [actual.auctionManualBidEntriesTable, { name: "auction_manual_bid_entries", rowsKey: "auctionManualBidEntries" }],
    [actual.auctionSessionsTable, { name: "auction_sessions", rowsKey: "auctionSessions" }],
    [actual.purseBoostersTable, { name: "purse_boosters", rowsKey: "purseBoosters" }],
    [actual.auctionDemoSessionsTable, { name: "auction_demo_sessions", rowsKey: "auctionDemoSessions" }],
    [actual.auctionDemoOwnedRecordsTable, { name: "auction_demo_owned_records", rowsKey: "auctionDemoOwnedRecords" }],
    [actual.scoringMatchesTable, { name: "scoring_matches", rowsKey: "scoringMatches" }],
    [actual.scoringFixturesTable, { name: "scoring_fixtures", rowsKey: "scoringFixtures" }],
    [actual.scoringSessionsTable, { name: "scoring_sessions", rowsKey: "scoringSessions" }],
    [actual.scoringEventsTable, { name: "scoring_events", rowsKey: "scoringEvents" }],
    [actual.scoringDlsCalculationsTable, { name: "scoring_dls_calculations", rowsKey: "scoringDlsCalculations" }],
    [actual.scoringMatchPlayerStatsTable, { name: "scoring_match_player_stats", rowsKey: "scoringMatchPlayerStats" }],
    [actual.scoringPlayerAwardsTable, { name: "scoring_player_awards", rowsKey: "scoringPlayerAwards" }],
    [actual.scoringMatchSquadsTable, { name: "scoring_match_squads", rowsKey: "scoringMatchSquads" }],
    [actual.scoringLeaderboardSnapshotsTable, { name: "scoring_leaderboard_snapshots", rowsKey: "scoringLeaderboardSnapshots" }],
    [actual.scorerMatchLocksTable, { name: "scorer_match_locks", rowsKey: "scorerMatchLocks" }],
    [actual.scoringStandingsTable, { name: "scoring_standings", rowsKey: "scoringStandings" }],
    [actual.badmintonAnalyticsTable, { name: "badminton_analytics", rowsKey: "badmintonAnalytics" }],
    [actual.badmintonFixturesTable, { name: "badminton_fixtures", rowsKey: "badmintonFixtures" }],
    [actual.badmintonMatchDetailsTable, { name: "badminton_match_details", rowsKey: "badmintonMatchDetails" }],
    [actual.badmintonPairStandingsTable, { name: "badminton_pair_standings", rowsKey: "badmintonPairStandings" }],
  ]);
  return {
    ...actual,
    db: makeDbMock(map),
  };
});

vi.mock("../lib/tournament-locks", () => ({
  lockTournamentLifecycleExclusive: vi.fn(async () => {}),
}));

import {
  executeActivateLive,
  executeUnifiedResetData,
} from "../lib/tournament-lifecycle-service";

describe("Tournament Lifecycle Reset Schema & Atomicity (P0-4)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("resets auction & scoring operational data using real Drizzle schema columns while preserving teams, retained players, config, and other tournaments", async () => {
    const result = await executeUnifiedResetData({
      tournamentId: 1,
      actorLabel: "org-1",
      actorType: "organizer",
    });

    expect(result.ok).toBe(true);
    expect(result.counts).toMatchObject({
      playersReset: 1,
      bidsDeleted: 1,
      auctionEventsDeleted: 3,
      boostersCancelled: 1,
      cricketEventsDeleted: 2,
      cricketMatchesReset: 1,
    });

    // Active purse boosters for tournament 1 are cancelled; already-cancelled and other tournaments' boosters are untouched
    expect(store.purseBoosters.find((b) => b.id === 1)).toMatchObject({
      status: "cancelled",
      cancelledByType: "tournament_organizer",
      cancelledByLabel: "org-1",
      cancelReason: "Cancelled during tournament Reset Data",
    });
    expect(store.purseBoosters.find((b) => b.id === 2)).toMatchObject({
      status: "cancelled",
      cancelReason: "Manual cancel",
    });
    expect(store.purseBoosters.find((b) => b.id === 3)?.status).toBe("active");
    expect(store.auctionManualBidEntries).toHaveLength(0);
    expect(store.auctionSessions[0]).toMatchObject({
      manualBiddingStage: null,
      manualBidRoundId: null,
    });

    // Auction players reset cleanly, retained player & team purse preserved
    const soldPlayer = store.players.find((p) => p.id === 101)!;
    expect(soldPlayer).toMatchObject({ status: "available", soldPrice: null, teamId: null });
    const retainedPlayer = store.players.find((p) => p.id === 102)!;
    expect(retainedPlayer).toMatchObject({ status: "retained", retainedPrice: 30000, teamId: 20 });
    expect(store.teams.find((t) => t.id === 20)?.purseUsed).toBe(30000);
    expect(store.teams.find((t) => t.id === 10)?.purseUsed).toBe(0);
    expect(store.teams).toHaveLength(2);

    // Scoring child projections deleted, match/fixture/session/standings reset cleanly
    expect(store.scoringEvents.filter((e) => e.tournamentId === 1)).toHaveLength(0);
    expect(store.scoringDlsCalculations).toHaveLength(0);
    expect(store.scoringMatchPlayerStats).toHaveLength(0);
    expect(store.scoringPlayerAwards).toHaveLength(0);
    expect(store.scoringMatchSquads).toHaveLength(0);
    expect(store.scoringLeaderboardSnapshots).toHaveLength(0);
    expect(store.scorerMatchLocks).toHaveLength(0);

    const resetMatch = store.scoringMatches.find((m) => m.id === 500)!;
    expect(resetMatch).toMatchObject({
      status: "scheduled",
      homeTeamId: 10,
      awayTeamId: 20,
      winnerTeamId: null,
      resultSummary: null,
      summaryJson: null,
      currentProjectionVersion: 0,
      startedAt: null,
      completedAt: null,
    });

    const resetFixture = store.scoringFixtures.find((f) => f.id === 600)!;
    expect(resetFixture).toMatchObject({
      status: "scheduled",
      winnerTeamId: null,
      resultSummary: null,
    });

    const resetSession = store.scoringSessions.find((s) => s.matchId === 500)!;
    expect(resetSession).toMatchObject({
      status: "idle",
      displayOverlay: null,
      displayOverlayJson: null,
      lastEventSeq: 0,
    });
    expect((resetSession.stateJson as any)?.matchStatus).toBe("scheduled");

    const standing = store.scoringStandings.find((s) => s.tournamentId === 1)!;
    expect(standing).toMatchObject({
      played: 0,
      won: 0,
      lost: 0,
      points: 0,
      netRunRate: "0.000",
      extrasJson: null,
    });

    // Tournament #2 untouched
    expect(store.players.find((p) => p.id === 201)?.status).toBe("sold");
    expect(store.scoringMatches.find((m) => m.id === 599)?.status).toBe("completed");
    expect(store.scoringEvents.find((e) => e.id === 3)).toBeDefined();
    expect(store.tournaments.find((t) => t.id === 1)?.resetCount).toBe(1);
  });

  it("rolls back the entire reset atomically if a mid-reset update fails (no partial reset)", async () => {
    store.failOnTableUpdate = "scoring_fixtures";

    await expect(
      executeUnifiedResetData({
        tournamentId: 1,
        actorLabel: "org-1",
        actorType: "organizer",
      }),
    ).rejects.toThrow(/Simulated DB failure updating scoring_fixtures/);

    // Every single table MUST be rolled back to its pre-reset snapshot
    expect(store.players.find((p) => p.id === 101)?.status).toBe("sold");
    expect(store.bids).toHaveLength(1);
    expect(store.scoringEvents.filter((e) => e.tournamentId === 1)).toHaveLength(2);
    expect(store.scoringMatchSquads).toHaveLength(1);
    expect(store.scoringMatchPlayerStats).toHaveLength(1);
    expect(store.scoringMatches.find((m) => m.id === 500)?.status).toBe("completed");
    expect(store.scoringSessions.find((s) => s.matchId === 500)?.lastEventSeq).toBe(18);
    expect(store.scoringStandings.find((s) => s.tournamentId === 1)?.points).toBe(2);
    expect(store.tournaments.find((t) => t.id === 1)?.resetCount).toBe(0);
  });

  it("executes atomic trial purge and stamps officialActivatedAt in executeActivateLive", async () => {
    const res = await executeActivateLive({
      tournamentId: 1,
      actorLabel: "org-1",
      actorType: "organizer",
    });
    expect(res.ok).toBe(true);
    expect(store.tournaments.find((t) => t.id === 1)?.officialActivatedAt).toBeInstanceOf(Date);
    expect(store.purseBoosters.find((b) => b.id === 1)?.status).toBe("cancelled");
    expect(store.purseBoosters.find((b) => b.id === 3)?.status).toBe("active");
    expect(store.scoringEvents.filter((e) => e.tournamentId === 1)).toHaveLength(0);
    expect(store.scoringMatches.find((m) => m.id === 500)?.status).toBe("scheduled");
  });
});
