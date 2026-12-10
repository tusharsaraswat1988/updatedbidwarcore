import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STANDARD_BALLS_PER_OVER,
  createInitialCricketState,
  isOversComplete,
} from "@workspace/scoring-core";
import {
  assertStandardBallsPerOver,
  expectedNextBall,
  inspectBallsPerOverConfig,
  nextCreaseAfterBall,
  oversText,
  requiredRate,
  runRate,
} from "../scoring-ball";

describe("Six-ball consistency & frontend validation (P0-5 / P2-1)", () => {
  it("computes 6-ball over positions, oversText, runRate, and requiredRate", () => {
    const inn = {
      innings: 1,
      battingTeamId: 1,
      bowlingTeamId: 2,
      runs: 18,
      wickets: 1,
      over: 1,
      ball: 3,
      phase: "in_progress" as const,
      kind: "normal" as const,
      oversLimit: 6,
    };
    expect(expectedNextBall(inn)).toEqual({ over: 1, ball: 4 });
    expect(
      expectedNextBall({ ...inn, over: 1, ball: STANDARD_BALLS_PER_OVER }),
    ).toEqual({ over: 2, ball: 1 });
    expect(isOversComplete({ ...inn, over: 5, ball: 6 }, 6)).toBe(true);
    expect(isOversComplete({ ...inn, over: 5, ball: 5 }, 6)).toBe(false);

    expect(oversText(0, 5)).toBe("0.5");
    expect(oversText(0, 6)).toBe("1");
    expect(oversText(2, 6)).toBe("3");

    // 1.3 overs = 1.5 overs -> 18 / 1.5 = 12.00
    expect(runRate(18, 1, 3)).toBe("12.00");
    // Target 48, current 18 in 1.3 ov (4.5 ov left of 6): 30 / 4.5 = 6.67
    expect(requiredRate(48, 18, 6, 1, 3)).toBe("6.67");
  });

  it("handles over-end strike rotation on the 6th legal ball vs extra deliveries", () => {
    // Ball 6 with 1 run: odd run swaps, over-end swaps back -> same striker
    const endOverSingle = nextCreaseAfterBall({
      over: 0,
      ball: 6,
      strikerId: 101,
      nonStrikerId: 102,
      runsOffBat: 1,
      extras: { type: null, runs: 0 },
      isLegalDelivery: true,
    });
    expect(endOverSingle).toEqual({ strikerId: 101, nonStrikerId: 102 });

    // Wide with 1 total run on 6th slot does NOT trigger end-of-over swap
    const wideEndSlot = nextCreaseAfterBall({
      over: 0,
      ball: 6,
      strikerId: 101,
      nonStrikerId: 102,
      runsOffBat: 0,
      extras: { type: "wide", runs: 1 },
      isLegalDelivery: false,
    });
    expect(wideEndSlot).toEqual({ strikerId: 101, nonStrikerId: 102 });
  });

  it("rejects non-6 values in assertStandardBallsPerOver and flags legacy non-6 configs", () => {
    expect(() => assertStandardBallsPerOver(6)).not.toThrow();
    for (const invalid of [0, 4, 5, 7, 8, 6.5]) {
      expect(() => assertStandardBallsPerOver(invalid)).toThrow(
        /Balls per over must be 6/i,
      );
    }

    expect(inspectBallsPerOverConfig(6)).toEqual({
      enforced: 6,
      legacyNonSixValue: null,
    });
    expect(inspectBallsPerOverConfig(undefined)).toEqual({
      enforced: 6,
      legacyNonSixValue: null,
    });
    expect(inspectBallsPerOverConfig(8)).toEqual({
      enforced: 6,
      legacyNonSixValue: 8,
    });
    expect(inspectBallsPerOverConfig("5")).toEqual({
      enforced: 6,
      legacyNonSixValue: 5,
    });
  });

  it("locks the Rules UI #rule-balls-per-over control to 6 and surfaces legacy config notice", () => {
    const rulesSrc = readFileSync(
      resolve(__dirname, "../../pages/cricket/rules.tsx"),
      "utf8",
    );
    expect(rulesSrc).toContain('id="rule-balls-per-over"');
    expect(rulesSrc).toContain("value={String(STANDARD_BALLS_PER_OVER)}");
    expect(rulesSrc).toContain("assertStandardBallsPerOver(ballsPerOver)");
    expect(rulesSrc).toContain('data-testid="legacy-balls-per-over-notice"');
    expect(rulesSrc).not.toContain("Balls per over must be between 1 and 10");

    // Initial state created cleanly with standard 6 balls per over
    const state = createInitialCricketState({
      matchId: 1,
      tournamentId: 1,
      homeTeamId: 10,
      awayTeamId: 20,
      oversLimit: 6,
    });
    expect(state.ballsPerOver).toBe(6);
  });
});
