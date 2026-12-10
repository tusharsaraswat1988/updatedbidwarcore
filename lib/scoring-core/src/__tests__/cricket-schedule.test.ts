import { describe, expect, it } from "vitest";
import {
  generateGroupStageSchedules,
  generateKnockoutSchedule,
  generateRoundRobinSchedule,
  resolveCompetitionParticipant,
  type DrawFixtureRef,
} from "../cricket";

function simulateKnockoutBracket(teamIds: number[]) {
  const fixtures = generateKnockoutSchedule(teamIds);
  const byId = fixtures.map((f, idx) => ({
    ...f,
    id: idx + 1,
    drawId: 100,
    homeTeamId: f.homeTeamId,
    awayTeamId: f.awayTeamId,
  }));

  const byCoord = new Map<string, (typeof byId)[number]>();
  for (const f of byId) {
    byCoord.set(`${f.bracketRound}:${f.bracketSlot}`, f);
  }

  // Wire fixtureId on winner_of edges (just as persistence does)
  for (const f of byId) {
    for (const side of ["homeSource", "awaySource"] as const) {
      const src = f[side];
      if (src?.type === "winner_of" && src.bracketRound != null && src.bracketSlot != null) {
        const feeder = byCoord.get(`${src.bracketRound}:${src.bracketSlot}`);
        if (feeder) src.fixtureId = feeder.id;
      }
    }
  }

  const drawFixtureRefs: DrawFixtureRef[] = byId.map((f) => ({
    id: f.id,
    drawId: f.drawId,
    roundName: f.roundName,
    bracketRound: f.bracketRound,
    bracketSlot: f.bracketSlot,
  }));

  const winnersByFixtureId: Record<number, number> = {};
  const maxRound = Math.max(...byId.map((f) => f.roundIndex));

  for (let r = 0; r <= maxRound; r++) {
    const roundFixtures = byId.filter((f) => f.roundIndex === r);
    for (const f of roundFixtures) {
      if (f.homeSource?.type === "winner_of" && f.homeTeamId === 0) {
        const res = resolveCompetitionParticipant({
          source: f.homeSource,
          drawId: 100,
          groups: [],
          fixtures: drawFixtureRefs,
          qualifiersBySlotKey: {},
          winnersByFixtureId,
        });
        expect(res.resolved).toBe(true);
        f.homeTeamId = res.teamId;
      }
      if (f.awaySource?.type === "winner_of" && f.awayTeamId === 0) {
        const res = resolveCompetitionParticipant({
          source: f.awaySource,
          drawId: 100,
          groups: [],
          fixtures: drawFixtureRefs,
          qualifiersBySlotKey: {},
          winnersByFixtureId,
        });
        expect(res.resolved).toBe(true);
        f.awayTeamId = res.teamId;
      }

      expect(f.homeTeamId).toBeGreaterThan(0);
      expect(f.awayTeamId).toBeGreaterThan(0);
      expect(f.homeTeamId).not.toBe(f.awayTeamId);

      // Pick lower numeric ID (higher seed) as winner
      winnersByFixtureId[f.id] = Math.min(f.homeTeamId, f.awayTeamId);
    }
  }

  return { fixtures: byId, winnersByFixtureId };
}

describe("cricket schedule generators", () => {
  it("generates round-robin for 4 teams", () => {
    const fixtures = generateRoundRobinSchedule([1, 2, 3, 4]);
    expect(fixtures).toHaveLength(6);
    const pairs = new Set(fixtures.map((f) => [f.homeTeamId, f.awayTeamId].sort().join("-")));
    expect(pairs.size).toBe(6);
  });

  it.each([2, 3, 4, 5, 8])("generates complete knockout bracket of N - 1 fixtures for %i teams", (n) => {
    const teamIds = Array.from({ length: n }, (_, i) => (i + 1) * 10);
    const fixtures = generateKnockoutSchedule(teamIds);

    expect(fixtures).toHaveLength(n - 1);

    // Every initial direct entrant appears exactly once across starting slots (no lost/duplicated teams)
    const directEntrants: number[] = [];
    for (const f of fixtures) {
      if (f.homeTeamId > 0) directEntrants.push(f.homeTeamId);
      if (f.awayTeamId > 0) directEntrants.push(f.awayTeamId);
    }
    expect(directEntrants.sort((a, b) => a - b)).toEqual([...teamIds].sort((a, b) => a - b));

    // Unique (bracketRound, bracketSlot) coordinates — no duplicate fixtures
    const coordKeys = new Set(fixtures.map((f) => `${f.bracketRound}:${f.bracketSlot}`));
    expect(coordKeys.size).toBe(n - 1);

    // Final fixture exists once
    const finals = fixtures.filter((f) => f.roundName === "Final");
    expect(finals).toHaveLength(1);

    // End-to-end simulation resolves every round cleanly through the Final
    const { fixtures: simulated, winnersByFixtureId } = simulateKnockoutBracket(teamIds);
    const finalMatch = simulated.find((f) => f.roundName === "Final")!;
    expect(winnersByFixtureId[finalMatch.id]).toBe(teamIds[0]);
  });

  it("advances bye teams automatically in 3-team and 5-team brackets without dummy matches", () => {
    // 3 teams: [10, 20, 30] -> 10 gets bye straight to Final home; Semi Final (30 vs 20) feeds Final away
    const three = generateKnockoutSchedule([10, 20, 30]);
    expect(three).toHaveLength(2);
    const threeSemi = three.find((f) => f.roundName.startsWith("Semi Final"))!;
    const threeFinal = three.find((f) => f.roundName === "Final")!;
    expect([threeSemi.homeTeamId, threeSemi.awayTeamId].sort((a, b) => a - b)).toEqual([20, 30]);
    expect(threeSemi.targetRoundName).toBe("Final");
    expect(threeSemi.winnerAdvancesToSlot).toBe("away");
    expect(threeFinal.homeTeamId).toBe(10);
    expect(threeFinal.awayTeamId).toBe(0);
    expect(threeFinal.awaySource).toEqual({
      type: "winner_of",
      roundName: threeSemi.roundName,
      bracketRound: threeSemi.bracketRound,
      bracketSlot: threeSemi.bracketSlot,
    });

    // 5 teams: [10, 20, 30, 40, 50] -> QF (50 vs 40); SF1 (10 vs winner QF); SF2 (30 vs 20); Final (TBD vs TBD)
    const five = generateKnockoutSchedule([10, 20, 30, 40, 50]);
    expect(five).toHaveLength(4);
    const qfs = five.filter((f) => f.roundName.startsWith("Quarter Final"));
    const sfs = five.filter((f) => f.roundName.startsWith("Semi Final"));
    const final5 = five.find((f) => f.roundName === "Final")!;
    expect(qfs).toHaveLength(1);
    expect([qfs[0]!.homeTeamId, qfs[0]!.awayTeamId].sort((a, b) => a - b)).toEqual([40, 50]);
    expect(sfs).toHaveLength(2);
    expect(sfs[0]!.homeTeamId).toBe(10);
    expect(sfs[0]!.awayTeamId).toBe(0);
    expect([sfs[1]!.homeTeamId, sfs[1]!.awayTeamId].sort((a, b) => a - b)).toEqual([20, 30]);
    expect(final5.homeTeamId).toBe(0);
    expect(final5.awayTeamId).toBe(0);
  });

  it("wires 4-team semi-finals into final and 8-team quarters -> semis -> final", () => {
    const four = generateKnockoutSchedule([1, 2, 3, 4]);
    expect(four).toHaveLength(3);
    expect(four.filter((f) => f.roundName.startsWith("Semi Final"))).toHaveLength(2);
    expect(four.filter((f) => f.roundName === "Final")).toHaveLength(1);

    const eight = generateKnockoutSchedule([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(eight).toHaveLength(7);
    expect(eight.filter((f) => f.roundName.startsWith("Quarter Final"))).toHaveLength(4);
    expect(eight.filter((f) => f.roundName.startsWith("Semi Final"))).toHaveLength(2);
    expect(eight.filter((f) => f.roundName === "Final")).toHaveLength(1);
  });

  it("generates group stage schedules", () => {
    const fixtures = generateGroupStageSchedules([
      { name: "A", teamIds: [1, 2] },
      { name: "B", teamIds: [3, 4] },
    ]);
    expect(fixtures).toHaveLength(2);
    expect(fixtures.every((f) => f.roundName.startsWith("A") || f.roundName.startsWith("B"))).toBe(
      true,
    );
  });
});
