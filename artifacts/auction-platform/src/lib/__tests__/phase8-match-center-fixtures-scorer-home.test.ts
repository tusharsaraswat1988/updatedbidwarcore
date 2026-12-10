import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  canDeleteCricketMatch,
  resolveCricketMatchScorerPin,
} from "@/lib/cricket-match-center";
import { filterAndSortCricketFixtures } from "@/lib/cricket-fixtures-filter";
import {
  cricketTerminalStatusLabel,
  getCricketMatchEffectiveStatus,
  sortScorerHomeMatches,
  splitScorerHomeMatches,
} from "@/lib/cricket-scorer-home-logic";
import { isTerminalCricketMatchStatus, type ScoringMatchJson } from "@/lib/scoring-api";
import {
  clearScorerAuthSession,
  scorerAuthHeaders,
  setScorerAuthSession,
} from "@/lib/badminton-scorer-session";
import { getMatchSquads, setMatchSquad } from "@/lib/scoring-foundation-api";
import * as apiFetchModule from "@workspace/api-base/api-fetch";

function makeMatch(
  overrides: Partial<ScoringMatchJson> & { id: number },
): ScoringMatchJson {
  return {
    tournamentId: 10,
    fixtureId: null,
    sportSlug: "cricket",
    matchKind: "team_match",
    homeTeamId: 1,
    awayTeamId: 2,
    status: "scheduled",
    winnerTeamId: null,
    resultSummary: null,
    roundName: null,
    tournamentMatchNumber: overrides.id,
    venue: "Ground 1",
    scheduledAt: "2026-12-10T10:00:00.000Z",
    startedAt: null,
    completedAt: null,
    rules: { overs: 20, maxWickets: 10 },
    summaryJson: null,
    stateJson: null,
    ...overrides,
  };
}

describe("Phase 8 — 1. Match Center PIN security & walkover deletion safety", () => {
  it("never falls back to fake PIN '0000' when scorerPin is null, undefined, or blank", () => {
    expect(resolveCricketMatchScorerPin(null)).toBeNull();
    expect(resolveCricketMatchScorerPin(undefined)).toBeNull();
    expect(resolveCricketMatchScorerPin("")).toBeNull();
    expect(resolveCricketMatchScorerPin("   ")).toBeNull();
    expect(resolveCricketMatchScorerPin(" 4829 ")).toBe("4829");
  });

  it("disallows match deletion for walkover, no_result, completed, abandoned, live, started, and tossed matches", () => {
    expect(canDeleteCricketMatch(makeMatch({ id: 1, status: "scheduled" }))).toBe(true);
    expect(
      canDeleteCricketMatch(
        makeMatch({ id: 2, status: "scheduled", startedAt: "2026-12-10T10:00:00.000Z" }),
      ),
    ).toBe(false);
    expect(
      canDeleteCricketMatch(makeMatch({ id: 3, status: "scheduled" }), {
        tossWinnerTeamId: 1,
      }),
    ).toBe(false);
    expect(canDeleteCricketMatch(makeMatch({ id: 4, status: "live" }))).toBe(false);
    expect(canDeleteCricketMatch(makeMatch({ id: 5, status: "walkover" }))).toBe(false);
    expect(canDeleteCricketMatch(makeMatch({ id: 6, status: "no_result" }))).toBe(false);
    expect(canDeleteCricketMatch(makeMatch({ id: 7, status: "completed" }))).toBe(false);
    expect(canDeleteCricketMatch(makeMatch({ id: 8, status: "abandoned" }))).toBe(false);
    expect(canDeleteCricketMatch(null)).toBe(false);
  });

  it("removes hardcoded '0000' PIN and enforces canDeleteCricketMatch across cricket match surfaces", () => {
    const matchCenterSrc = readFileSync(
      path.resolve(__dirname, "../../pages/cricket/match-center.tsx"),
      "utf8",
    );
    const matchListSrc = readFileSync(
      path.resolve(__dirname, "../../pages/scoring-match-list.tsx"),
      "utf8",
    );

    expect(matchCenterSrc).not.toContain('"0000"');
    expect(matchCenterSrc).not.toContain("'0000'");
    expect(matchCenterSrc).toContain("resolveCricketMatchScorerPin");
    expect(matchCenterSrc).toContain("canDeleteCricketMatch");
    expect(matchCenterSrc).toContain("Mobile + Personal PIN");
    expect(matchListSrc).toContain("canDeleteCricketMatch(m)");
  });
});

describe("Phase 8 — 2. Fixtures page filtering & sorting without early-return bypass", () => {
  const refDate = new Date("2026-12-10T12:00:00.000Z");
  const fixtureById = new Map([
    [101, { id: 101, groupId: 1 }],
    [102, { id: 102, groupId: 1 }],
    [103, { id: 103, groupId: 2 }],
    [104, { id: 104, groupId: null }], // Knockout / unassigned
  ]);

  const sampleMatches = [
    // Upcoming Group 1 (later)
    makeMatch({
      id: 1,
      fixtureId: 101,
      status: "scheduled",
      scheduledAt: "2026-12-10T16:00:00.000Z",
      tournamentMatchNumber: 5,
    }),
    // Upcoming Group 1 (earlier -> should sort before id 1 under 'upcoming' + 'group:1')
    makeMatch({
      id: 2,
      fixtureId: 102,
      status: "scheduled",
      scheduledAt: "2026-12-10T09:00:00.000Z",
      tournamentMatchNumber: 2,
    }),
    // Live Group 2
    makeMatch({
      id: 3,
      fixtureId: 103,
      status: "live",
      scheduledAt: "2026-12-10T08:00:00.000Z",
      tournamentMatchNumber: 3,
    }),
    // Walkover completed today in Group 1
    makeMatch({
      id: 4,
      fixtureId: 101,
      status: "walkover",
      scheduledAt: "2026-12-10T07:00:00.000Z",
      completedAt: "2026-12-10T07:30:00.000Z",
      tournamentMatchNumber: 4,
    }),
    // No Result completed later today in Group 1 (should sort BEFORE older walkover under 'completed' + 'group:1')
    makeMatch({
      id: 5,
      fixtureId: 102,
      status: "no_result",
      scheduledAt: "2026-12-10T08:30:00.000Z",
      completedAt: "2026-12-10T09:30:00.000Z",
      tournamentMatchNumber: 1,
    }),
    // Knockout fixture (groupId = null)
    makeMatch({
      id: 6,
      fixtureId: 104,
      status: "scheduled",
      roundName: "Final",
      scheduledAt: "2026-12-12T15:00:00.000Z",
      tournamentMatchNumber: 6,
    }),
    // Standalone fixture (fixtureId = null)
    makeMatch({
      id: 7,
      fixtureId: null,
      status: "completed",
      completedAt: "2026-12-09T18:00:00.000Z",
      scheduledAt: "2026-12-09T14:00:00.000Z",
      tournamentMatchNumber: 7,
    }),
  ];

  it("applies BOTH group filter and sorting even when status tab is 'upcoming', 'today', 'live', or 'completed'", () => {
    const upcomingGroup1 = filterAndSortCricketFixtures({
      matches: sampleMatches,
      filter: "upcoming",
      selectedGroup: "group:1",
      fixtureById,
      referenceDate: refDate,
    });
    expect(upcomingGroup1.map((m) => m.id)).toEqual([2, 1]);

    const todayGroup1 = filterAndSortCricketFixtures({
      matches: sampleMatches,
      filter: "today",
      selectedGroup: "group:1",
      fixtureById,
      referenceDate: refDate,
    });
    // Today + Group 1 includes upcoming (2, 1) and terminal (5, 4) — not Group 2 (3), not Dec 12 knockout (6), not Dec 09 standalone (7).
    expect(todayGroup1.map((m) => m.id)).toEqual([5, 4, 2, 1]);

    const liveGroup1 = filterAndSortCricketFixtures({
      matches: sampleMatches,
      filter: "live",
      selectedGroup: "group:1",
      fixtureById,
      referenceDate: refDate,
    });
    // Live match #3 is in Group 2, so Group 1 live filter must be empty.
    expect(liveGroup1).toEqual([]);

    const completedGroup1 = filterAndSortCricketFixtures({
      matches: sampleMatches,
      filter: "completed",
      selectedGroup: "group:1",
      fixtureById,
      referenceDate: refDate,
    });
    // Includes no_result (#5) and walkover (#4), sorted latest completed first.
    expect(completedGroup1.map((m) => m.id)).toEqual([5, 4]);
  });

  it("handles empty groups, unassigned/knockout fixtures, and 'all' sorting rules cleanly", () => {
    const emptyGroup = filterAndSortCricketFixtures({
      matches: sampleMatches,
      filter: "all",
      selectedGroup: "group:999",
      fixtureById,
      referenceDate: refDate,
    });
    expect(emptyGroup).toEqual([]);

    const allMatches = filterAndSortCricketFixtures({
      matches: sampleMatches,
      filter: "all",
      selectedGroup: "all",
      fixtureById,
      referenceDate: refDate,
    });
    // Live (#3) first, then knockout & standalone & scheduled & terminal ordered consistently
    expect(allMatches[0]?.id).toBe(3);
    expect(allMatches.some((m) => m.id === 6)).toBe(true); // Knockout visible under All
    expect(allMatches.some((m) => m.id === 7)).toBe(true); // Standalone visible under All

    const fixturesPageSrc = readFileSync(
      path.resolve(__dirname, "../../pages/cricket/fixtures.tsx"),
      "utf8",
    );
    expect(fixturesPageSrc).toContain("filterAndSortCricketFixtures");
  });
});

describe("Phase 8 — 3. Scorer Home walkover & no_result terminal handling", () => {
  it("classifies walkover and no_result as terminal in both status and stateJson.matchStatus, never live/scheduled", () => {
    expect(isTerminalCricketMatchStatus("walkover")).toBe(true);
    expect(isTerminalCricketMatchStatus("no_result")).toBe(true);

    const live = makeMatch({ id: 1, status: "live" });
    const scheduled = makeMatch({ id: 2, status: "scheduled" });
    const walkover = makeMatch({
      id: 3,
      status: "walkover",
      completedAt: "2026-12-10T11:00:00.000Z",
    });
    const noResult = makeMatch({
      id: 4,
      status: "no_result",
      completedAt: "2026-12-10T12:00:00.000Z",
    });
    // Simulate lagging DB row status="live" while session stateJson already finalized to walkover
    const sessionWalkover = makeMatch({
      id: 5,
      status: "live",
      stateJson: { matchStatus: "walkover" },
      completedAt: "2026-12-10T13:00:00.000Z",
    });

    expect(getCricketMatchEffectiveStatus(walkover)).toBe("walkover");
    expect(getCricketMatchEffectiveStatus(noResult)).toBe("no_result");
    expect(getCricketMatchEffectiveStatus(sessionWalkover)).toBe("walkover");

    const split = splitScorerHomeMatches([
      live,
      scheduled,
      walkover,
      noResult,
      sessionWalkover,
    ]);
    expect(split.liveMatches.map((m) => m.id)).toEqual([1]);
    expect(split.scheduledMatches.map((m) => m.id)).toEqual([2]);
    expect(split.completedMatches.map((m) => m.id)).toEqual([3, 4, 5]);

    const sortedCompleted = sortScorerHomeMatches(split.completedMatches);
    expect(sortedCompleted.map((m) => m.id)).toEqual([5, 4, 3]);

    expect(cricketTerminalStatusLabel("walkover")).toBe("Walkover");
    expect(cricketTerminalStatusLabel("no_result")).toBe("No Result");
    expect(cricketTerminalStatusLabel("abandoned")).toBe("Abandoned");
    expect(cricketTerminalStatusLabel("completed")).toBe("Completed");
  });

  it("ensures Scorer Home renders Completed section on 'all' tab and routes terminal matches to public scorecard (not live console)", () => {
    const scorerHomeSrc = readFileSync(
      path.resolve(__dirname, "../../pages/cricket/scorer-home.tsx"),
      "utf8",
    );
    expect(scorerHomeSrc).toContain("isTerminalCricketMatchStatus(getMatchEffectiveStatus(match))");
    expect(scorerHomeSrc).toContain("cricketMatchPublicPath(tournamentId, match.id)");
    expect(scorerHomeSrc).toContain('{(activeTab === "all" || activeTab === "completed") && (');
    expect(scorerHomeSrc).toContain("cricketTerminalStatusLabel(effectiveStatus)");
  });
});

describe("Phase 8 — 4. Phase 7 integration check: getMatchSquads bearer token headers", () => {
  const fakeStorage: Record<string, string> = {};

  beforeEach(() => {
    const storageMock = {
      getItem: (k: string) => fakeStorage[k] ?? null,
      setItem: (k: string, v: string) => {
        fakeStorage[k] = v;
      },
      removeItem: (k: string) => {
        delete fakeStorage[k];
      },
      clear: () => {
        for (const k in fakeStorage) delete fakeStorage[k];
      },
    };
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: storageMock, sessionStorage: storageMock },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, "sessionStorage", {
      value: storageMock,
      writable: true,
      configurable: true,
    });
    storageMock.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("attaches scorer bearer token on getMatchSquads & setMatchSquad when signed in as scorer, and omits when signed out", async () => {
    const spy = vi.spyOn(apiFetchModule, "apiFetch").mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: 77 }, squads: [] }),
    } as unknown as Response);

    clearScorerAuthSession();
    expect(scorerAuthHeaders()).toEqual({});
    await getMatchSquads(10, 77);
    expect(spy).toHaveBeenLastCalledWith(
      "/tournaments/10/scoring/matches/77/squads",
      { headers: {} },
    );

    setScorerAuthSession({
      token: "scorer-jwt-xyz",
      scorer: { id: 501, name: "Scorer One", mobile: "9876543210", isActive: true },
      tournamentId: 10,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(scorerAuthHeaders()).toEqual({ Authorization: "Bearer scorer-jwt-xyz" });

    await getMatchSquads(10, 77);
    expect(spy).toHaveBeenLastCalledWith(
      "/tournaments/10/scoring/matches/77/squads",
      { headers: { Authorization: "Bearer scorer-jwt-xyz" } },
    );

    await setMatchSquad(10, 77, 1, {
      playingXi: [11, 12],
      bench: [],
    });
    expect(spy).toHaveBeenLastCalledWith(
      "/tournaments/10/scoring/matches/77/squads/1",
      expect.objectContaining({
        method: "PUT",
        headers: { Authorization: "Bearer scorer-jwt-xyz" },
      }),
    );
  });
});
