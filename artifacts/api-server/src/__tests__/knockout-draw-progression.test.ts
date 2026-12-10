import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * End-to-end service integration test for Knockout Draw generation +
 * bye advancement + multi-round winner progression (`advanceTournamentProgression`).
 * Uses a faithful in-memory relational store for @workspace/db.
 */

type Row = Record<string, any>;

const { store, resetStore, makeDbHandle } = vi.hoisted(() => {
  const store = {
    failOnFixtureInsertIndex: null as number | null,
    nextId: {
      draws: 1,
      groups: 1,
      groupMembers: 1,
      fixtures: 100,
      matches: 1000,
      sessions: 5000,
    },
    tournaments: [{ id: 1, sport: "cricket", scoringEnabled: true }] as Row[],
    teams: Array.from({ length: 8 }, (_, i) => ({
      id: (i + 1) * 10,
      tournamentId: 1,
      name: `Team ${(i + 1) * 10}`,
    })) as Row[],
    draws: [] as Row[],
    groups: [] as Row[],
    groupMembers: [] as Row[],
    fixtures: [] as Row[],
    matches: [] as Row[],
    sessions: [] as Row[],
  };

  function resetStore() {
    store.failOnFixtureInsertIndex = null;
    store.nextId = {
      draws: 1,
      groups: 1,
      groupMembers: 1,
      fixtures: 100,
      matches: 1000,
      sessions: 5000,
    };
    store.draws = [];
    store.groups = [];
    store.groupMembers = [];
    store.fixtures = [];
    store.matches = [];
    store.sessions = [];
  }

  function clone<T>(v: T): T {
    return JSON.parse(JSON.stringify(v));
  }

  function tableNameOf(t: any): keyof typeof store | null {
    return t?.__name ?? null;
  }

  function matchesCond(row: Row, cond: any): boolean {
    if (!cond) return true;
    if (cond.type === "eq") return row[cond.col] === cond.val;
    if (cond.type === "inArray") return (cond.vals as unknown[]).includes(row[cond.col]);
    if (cond.type === "isNull") return row[cond.col] == null;
    if (cond.type === "isNotNull") return row[cond.col] != null;
    if (cond.type === "and") return (cond.args as any[]).every((c) => matchesCond(row, c));
    if (cond.__rawSql) {
      return row.winnerTeamId != null && Number(row.winnerTeamId) > 0;
    }
    return true;
  }

  function makeDbHandle(backing: typeof store) {
    const handle: any = {
      select: (fields?: Record<string, any>) => ({
        from: (table: any) => {
          const name = tableNameOf(table);
          let rows = clone((name ? (backing[name] as Row[]) : []) ?? []);
          const chain: any = {
            where: (cond: any) => {
              rows = rows.filter((r) => matchesCond(r, cond));
              if (fields) {
                rows = rows.map((r) => {
                  const projected: Row = {};
                  for (const [k, col] of Object.entries(fields)) {
                    const colKey = typeof col === "object" && col?.col ? col.col : k;
                    projected[k] = r[colKey];
                  }
                  return projected;
                });
              }
              return chain;
            },
            orderBy: () => chain,
            for: () => Promise.resolve(rows),
            limit: (n: number) => Promise.resolve(rows.slice(0, n)),
            then: (resolve: any, reject: any) => Promise.resolve(rows).then(resolve, reject),
          };
          return chain;
        },
      }),
      insert: (table: any) => ({
        values: (val: Row) => ({
          returning: async () => {
            const name = tableNameOf(table)!;
            if (name === "fixtures" && backing.failOnFixtureInsertIndex != null) {
              if (backing.fixtures.length >= backing.failOnFixtureInsertIndex) {
                throw new Error("Simulated fixture insert failure");
              }
            }
            const idKey =
              name === "draws"
                ? "draws"
                : name === "groups"
                  ? "groups"
                  : name === "groupMembers"
                    ? "groupMembers"
                    : name === "fixtures"
                      ? "fixtures"
                      : name === "matches"
                        ? "matches"
                        : "sessions";
            const row = clone({ id: backing.nextId[idKey]++, ...val });
            (backing[name] as Row[]).push(row);
            return [clone(row)];
          },
          then: async (resolve: any, reject: any) => {
            try {
              const name = tableNameOf(table)!;
              const idKey =
                name === "draws"
                  ? "draws"
                  : name === "groups"
                    ? "groups"
                    : name === "groupMembers"
                      ? "groupMembers"
                      : name === "fixtures"
                        ? "fixtures"
                        : name === "matches"
                          ? "matches"
                          : "sessions";
              const row = clone({ id: backing.nextId[idKey]++, ...val });
              (backing[name] as Row[]).push(row);
              return resolve([clone(row)]);
            } catch (err) {
              return reject(err);
            }
          },
        }),
      }),
      update: (table: any) => ({
        set: (patch: Row) => ({
          where: async (cond: any) => {
            const name = tableNameOf(table)!;
            const rows = backing[name] as Row[];
            const updated: Row[] = [];
            for (const row of rows) {
              if (matchesCond(row, cond)) {
                Object.assign(row, clone(patch));
                updated.push(clone(row));
              }
            }
            return updated;
          },
        }),
      }),
      transaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
        const snapshot = clone(store);
        try {
          const res = await fn(makeDbHandle(store));
          return res;
        } catch (err) {
          store.draws = snapshot.draws;
          store.groups = snapshot.groups;
          store.groupMembers = snapshot.groupMembers;
          store.fixtures = snapshot.fixtures;
          store.matches = snapshot.matches;
          store.sessions = snapshot.sessions;
          store.nextId = snapshot.nextId;
          throw err;
        }
      },
    };
    return handle;
  }

  return { store, resetStore, makeDbHandle };
});

vi.mock("drizzle-orm", () => ({
  and: (...args: any[]) => ({ type: "and", args }),
  asc: (col: any) => col,
  desc: (col: any) => col,
  eq: (col: any, val: unknown) => ({ type: "eq", col: col.col, val }),
  inArray: (col: any, vals: unknown[]) => ({ type: "inArray", col: col.col, vals }),
  isNull: (col: any) => ({ type: "isNull", col: col.col }),
  isNotNull: (col: any) => ({ type: "isNotNull", col: col.col }),
  sql: (strings: TemplateStringsArray) => ({ __rawSql: strings.join("") }),
}));

vi.mock("@workspace/db", () => {
  const mkTable = (name: string, cols: string[]) => {
    const t: Record<string, any> = { __name: name };
    for (const c of cols) t[c] = { col: c };
    return t;
  };
  return {
    createPgClient: () => ({
      connect: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      end: vi.fn().mockResolvedValue(undefined),
    }),
    db: makeDbHandle(store),
    tournamentsTable: mkTable("tournaments", ["id", "sport", "scoringEnabled"]),
    teamsTable: mkTable("teams", ["id", "tournamentId", "name"]),
    scoringDrawsTable: mkTable("draws", ["id", "tournamentId", "name", "format", "configJson", "status"]),
    scoringGroupsTable: mkTable("groups", ["id", "tournamentId", "drawId", "name", "sortOrder"]),
    scoringGroupMembersTable: mkTable("groupMembers", ["id", "groupId", "teamId", "seed"]),
    scoringFixturesTable: mkTable("fixtures", [
      "id",
      "tournamentId",
      "drawId",
      "groupId",
      "bracketRound",
      "bracketSlot",
      "fixtureNumber",
      "roundName",
      "homeTeamId",
      "awayTeamId",
      "winnerTeamId",
      "status",
      "formatJson",
    ]),
    scoringMatchesTable: mkTable("matches", [
      "id",
      "tournamentId",
      "fixtureId",
      "sportSlug",
      "homeTeamId",
      "awayTeamId",
      "winnerTeamId",
      "status",
      "roundName",
      "rulesJson",
      "homeSideJson",
      "awaySideJson",
    ]),
    scoringSessionsTable: mkTable("sessions", [
      "id",
      "matchId",
      "tournamentId",
      "status",
      "stateJson",
      "lastEventSeq",
    ]),
    scoringVenuesTable: mkTable("venues", ["id", "tournamentId", "name"]),
    scoringOfficialsTable: mkTable("officials", ["id", "tournamentId"]),
    scoringMatchSquadsTable: mkTable("matchSquads", ["id", "matchId"]),
    scorerAccountsTable: mkTable("scorerAccounts", ["id"]),
    scoringEventsTable: mkTable("events", ["id", "matchId", "eventType", "payloadJson"]),
    scoringStandingsTable: mkTable("standings", ["id", "tournamentId", "drawId"]),
  };
});

vi.mock("../lib/master-sports/cricket-franchise-registry", () => ({
  cricketFranchiseTeamExists: vi.fn().mockResolvedValue(true),
  listCricketFranchiseTeams: vi.fn().mockResolvedValue([]),
  resolveCricketFranchiseTeamsByIds: vi.fn().mockResolvedValue(new Map()),
}));

vi.mock("../lib/runtime-match-service", () => ({
  prepareRuntimeMatch: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("../lib/cricket-rule-presets-service", () => ({
  getCricketRulePreset: vi.fn().mockResolvedValue(null),
  resolveCricketRulePresetSummary: vi.fn().mockReturnValue(null),
}));

import { generateScoringDraw } from "../lib/scoring-foundation-service";
import { advanceTournamentProgression } from "../lib/tournament-progression-service";

async function playAndProgressWholeBracket(teamIds: number[]) {
  const result = await generateScoringDraw({
    tournamentId: 1,
    name: "Knockout Cup",
    format: "knockout",
    teamIds,
    oversLimit: 10,
    createMatches: true,
  });

  expect(result.fixtureCount).toBe(teamIds.length - 1);
  expect(store.fixtures).toHaveLength(teamIds.length - 1);
  expect(store.matches).toHaveLength(teamIds.length - 1);
  expect(store.sessions).toHaveLength(teamIds.length - 1);

  const sortedByRound = [...store.fixtures].sort(
    (a, b) => (a.bracketRound ?? 0) - (b.bracketRound ?? 0) || (a.bracketSlot ?? 0) - (b.bracketSlot ?? 0),
  );
  const maxRound = Math.max(...sortedByRound.map((f) => f.bracketRound ?? 0));

  for (let round = 0; round <= maxRound; round++) {
    const roundFixtures = sortedByRound.filter((f) => (f.bracketRound ?? 0) === round);
    for (const f of roundFixtures) {
      const m = store.matches.find((row) => row.fixtureId === f.id)!;
      expect(m).toBeDefined();
      expect(f.homeTeamId).toBeGreaterThan(0);
      expect(f.awayTeamId).toBeGreaterThan(0);
      expect(m.homeTeamId).toBe(f.homeTeamId);
      expect(m.awayTeamId).toBe(f.awayTeamId);

      // Lower seed ID wins (teamIds[0] wins tournament)
      const winner = Math.min(m.homeTeamId, m.awayTeamId);
      m.status = "completed";
      m.winnerTeamId = winner;
      f.status = "completed";
      f.winnerTeamId = winner;

      await advanceTournamentProgression(1, m.id);
    }
  }

  // Idempotency check: running progression again creates no changes or duplicate matches
  const replay = await advanceTournamentProgression(1);
  expect(replay.advancedCount).toBe(0);
  expect(replay.winnersAdvanced).toBe(0);
  expect(store.fixtures).toHaveLength(teamIds.length - 1);
  expect(store.matches).toHaveLength(teamIds.length - 1);

  const finalFixture = store.fixtures.find((f) => String(f.roundName).endsWith("Final"))!;
  const finalMatch = store.matches.find((m) => m.fixtureId === finalFixture.id)!;
  expect(finalMatch.winnerTeamId).toBe(Math.min(...teamIds));
}

describe("knockout draw generation & progression integration", () => {
  beforeEach(() => {
    resetStore();
    vi.clearAllMocks();
  });

  it.each([2, 3, 4, 5, 8])(
    "creates N - 1 fixtures & matches and progresses %i-team knockout through the Final",
    async (count) => {
      const teamIds = Array.from({ length: count }, (_, i) => (i + 1) * 10);
      await playAndProgressWholeBracket(teamIds);
    },
  );

  it("wires 3-team bye team directly into Final home slot and advances Semi Final winner to away slot", async () => {
    await generateScoringDraw({
      tournamentId: 1,
      name: "Mini Cup",
      format: "knockout",
      teamIds: [10, 20, 30],
      oversLimit: 10,
      createMatches: true,
    });

    const sf = store.fixtures.find((f) => String(f.roundName).includes("Semi Final"))!;
    const finalFix = store.fixtures.find((f) => String(f.roundName).endsWith("Final"))!;
    expect(finalFix.homeTeamId).toBe(10);
    expect(finalFix.awayTeamId).toBe(0);
    expect(sf.formatJson.winnerAdvancesToFixtureId).toBe(finalFix.id);

    const sfMatch = store.matches.find((m) => m.fixtureId === sf.id)!;
    sfMatch.status = "completed";
    sfMatch.winnerTeamId = 20;

    const prog = await advanceTournamentProgression(1, sfMatch.id);
    expect(prog.winnersAdvanced).toBe(1);
    expect(finalFix.homeTeamId).toBe(10);
    expect(finalFix.awayTeamId).toBe(20);

    const finalMatch = store.matches.find((m) => m.fixtureId === finalFix.id)!;
    expect(finalMatch.homeTeamId).toBe(10);
    expect(finalMatch.awayTeamId).toBe(20);

    const finalSession = store.sessions.find((s) => s.matchId === finalMatch.id)!;
    expect(finalSession.stateJson.homeTeamId).toBe(10);
    expect(finalSession.stateJson.awayTeamId).toBe(20);
  });

  it("rejects duplicate team IDs and rolls back partial draw/fixture inserts atomically", async () => {
    await expect(
      generateScoringDraw({
        tournamentId: 1,
        name: "Invalid",
        format: "knockout",
        teamIds: [10, 10, 20],
        createMatches: true,
      }),
    ).rejects.toThrow();

    store.failOnFixtureInsertIndex = 1;
    await expect(
      generateScoringDraw({
        tournamentId: 1,
        name: "Rollback Cup",
        format: "knockout",
        teamIds: [10, 20, 30, 40],
        createMatches: true,
      }),
    ).rejects.toThrow("Simulated fixture insert failure");

    expect(store.draws).toHaveLength(0);
    expect(store.fixtures).toHaveLength(0);
    expect(store.matches).toHaveLength(0);
    expect(store.sessions).toHaveLength(0);
  });
});
