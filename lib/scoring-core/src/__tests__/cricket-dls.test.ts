import { describe, expect, it } from "vitest";
import {
  STANDARD_BALLS_PER_OVER,
  expectedNextBall,
  isOversComplete,
} from "../cricket/ball";
import {
  calculateDlsChaseTarget,
  calculateDlsMidChasePar,
  oversToLegalBalls,
  resourceRemainingPercent,
} from "../cricket/dls";
import { reduceCricket, replayCricketEvents } from "../cricket/reducer";
import {
  deriveCricketMatchResult,
  isCricketMatchTerminalState,
} from "../cricket/result";
import { createInitialCricketState } from "../cricket/state";
import { CricketEventType, parseCricketEventPayload } from "../events/cricket";
import { createEventEnvelope } from "../events/envelope";

describe("DLS calculations", () => {
  it("converts overs to legal balls", () => {
    expect(oversToLegalBalls("14.3")).toBe(87);
    expect(oversToLegalBalls("20.0")).toBe(120);
    expect(oversToLegalBalls(15)).toBe(90);
  });

  it("reduces resource with wickets lost", () => {
    const full = resourceRemainingPercent(20, "0.0", 0);
    const threeDown = resourceRemainingPercent(20, "0.0", 3);
    expect(threeDown).toBeLessThan(full);
  });

  it("lowers chase target when overs are reduced", () => {
    const full = calculateDlsChaseTarget({
      scheduledOvers: 20,
      firstInningsRuns: 180,
      firstInningsOvers: "20.0",
      firstInningsWickets: 6,
      revisedOvers: 20,
    });
    const shortened = calculateDlsChaseTarget({
      scheduledOvers: 20,
      firstInningsRuns: 180,
      firstInningsOvers: "20.0",
      firstInningsWickets: 6,
      revisedOvers: 15,
    });
    expect(shortened.target).toBeLessThan(full.target);
    expect(shortened.target).toBe(136);
  });

  it("computes mid-chase par when overs reduced during chase", () => {
    const result = calculateDlsMidChasePar({
      scheduledOvers: 20,
      firstInningsRuns: 160,
      firstInningsOvers: "20.0",
      firstInningsWickets: 5,
      secondInningsRuns: 80,
      secondInningsOvers: "10.0",
      secondInningsWickets: 2,
      revisedOvers: 12,
    });
    expect(result.target).toBeGreaterThan(80);
    expect(result.parScore).toBeGreaterThan(0);
  });

  it("applies DLS successfully even before 2nd innings is created in state", () => {
    const state = createInitialCricketState({
      matchId: 1,
      tournamentId: 1,
      homeTeamId: 10,
      awayTeamId: 20,
      oversLimit: 20,
    });

    const started = reduceCricket(state, {
      sequence: 1,
      matchId: 1,
      tournamentId: 1,
      sportSlug: "cricket",
      actorType: "scorer_pin",
      eventType: CricketEventType.MATCH_STARTED,
      eventVersion: 1,
      payload: {
        tossWinnerTeamId: 10,
        electedTo: "bat",
        oversLimit: 20,
      },
    });

    // Innings 1 is in progress; DLS applied with revised overs 15 & target 130 for innings 2
    const dlsApplied = reduceCricket(started, {
      sequence: 2,
      matchId: 1,
      tournamentId: 1,
      sportSlug: "cricket",
      actorType: "scorer_pin",
      eventType: CricketEventType.DLS_APPLIED,
      eventVersion: 1,
      payload: {
        innings: 2,
        revisedOvers: 15,
        parScore: 129.5,
        target: 130,
        reason: "Rain — DLS",
      },
    });

    expect(dlsApplied.target).toBe(130);
    expect(dlsApplied.revisedOversLimit).toBe(15);
    expect(dlsApplied.oversLimit).toBe(15);
  });
});

describe("DLS target & result derivation (P0-6)", () => {
  it("sets revised target = floor(parScore) + 1 when chasing score is below par", () => {
    const mid = calculateDlsMidChasePar({
      scheduledOvers: 20,
      firstInningsRuns: 160,
      firstInningsOvers: "20.0",
      firstInningsWickets: 5,
      secondInningsRuns: 70,
      secondInningsOvers: "10.0",
      secondInningsWickets: 2,
      revisedOvers: 12,
    });
    expect(mid.parScore).toBeGreaterThan(70);
    expect(mid.target).toBe(Math.max(1, Math.floor(mid.parScore) + 1));
  });

  it("sets revised target = floor(parScore) + 1 without inflation when chasing score equals or exceeds par", () => {
    const atOrAbove = calculateDlsMidChasePar({
      scheduledOvers: 20,
      firstInningsRuns: 120,
      firstInningsOvers: "20.0",
      firstInningsWickets: 6,
      secondInningsRuns: 110,
      secondInningsOvers: "10.0",
      secondInningsWickets: 1,
      revisedOvers: 12,
    });
    const expectedTarget = Math.max(1, Math.floor(atOrAbove.parScore) + 1);
    expect(atOrAbove.parScore).toBeLessThan(110);
    expect(atOrAbove.target).toBe(expectedTarget);
    // Target must NOT jump to secondInningsRuns + 1 (111)
    expect(atOrAbove.target).toBeLessThanOrEqual(110);

    const exactFloorScore = Math.floor(atOrAbove.parScore);
    const exactFloor = calculateDlsMidChasePar({
      scheduledOvers: 20,
      firstInningsRuns: 120,
      firstInningsOvers: "20.0",
      firstInningsWickets: 6,
      secondInningsRuns: exactFloorScore,
      secondInningsOvers: "10.0",
      secondInningsWickets: 1,
      revisedOvers: 12,
    });
    expect(exactFloor.target).toBe(exactFloorScore + 1);
  });

  it("recognizes chase win immediately when DLS_APPLIED yields a target already exceeded", () => {
    let state = createInitialCricketState({
      matchId: 501,
      tournamentId: 1,
      homeTeamId: 10,
      awayTeamId: 20,
      oversLimit: 20,
    });
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 501,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 1,
        eventType: CricketEventType.MATCH_STARTED,
        payload: { tossWinnerTeamId: 10, electedTo: "bat", oversLimit: 20 },
        actorType: "organizer",
      }),
    );
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 501,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 2,
        eventType: CricketEventType.INNINGS_ENDED,
        payload: { innings: 1, reason: "overs_complete", runs: 120, wickets: 6, overs: "20.0" },
        actorType: "organizer",
      }),
    );
    const chaseBase = {
      ...state,
      innings: state.innings.map((inn) =>
        inn.innings === 2
          ? { ...inn, runs: 110, wickets: 1, over: 10, ball: 0 }
          : inn,
      ),
    };

    const mid = calculateDlsMidChasePar({
      scheduledOvers: 20,
      firstInningsRuns: 120,
      firstInningsOvers: "20.0",
      firstInningsWickets: 6,
      secondInningsRuns: 110,
      secondInningsOvers: "10.0",
      secondInningsWickets: 1,
      revisedOvers: 12,
    });
    expect(mid.target).toBeLessThanOrEqual(110);

    const afterDls = reduceCricket(
      chaseBase,
      createEventEnvelope({
        matchId: 501,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 3,
        eventType: CricketEventType.DLS_APPLIED,
        payload: {
          innings: 2,
          revisedOvers: 12,
          parScore: mid.parScore,
          target: mid.target,
          reason: "Rain — DLS",
        },
        actorType: "organizer",
      }),
      { enforceLiveRules: true },
    );

    expect(afterDls.target).toBe(mid.target);
    expect(afterDls.revisedOversLimit).toBe(12);
    expect(isCricketMatchTerminalState(afterDls)).toEqual({ valid: true });

    const result = deriveCricketMatchResult(afterDls);
    expect(result.winnerTeamId).toBe(20);
    expect(result.isTie).toBe(false);
    expect(result.resultText).toContain("Won by 9 wickets");

    expect(() =>
      reduceCricket(
        afterDls,
        createEventEnvelope({
          matchId: 501,
          tournamentId: 1,
          sportSlug: "cricket",
          sequence: 4,
          eventType: CricketEventType.BALL_RECORDED,
          payload: {
            innings: 2,
            over: 10,
            ball: 1,
            strikerId: 1,
            nonStrikerId: 2,
            bowlerId: 3,
            runsOffBat: 1,
            extras: { type: null, runs: 0 },
            wicket: null,
            isLegalDelivery: true,
          },
          actorType: "organizer",
        }),
        { enforceLiveRules: true },
      ),
    ).toThrow(/target already reached/i);
  });

  it("recognizes match completion when DLS revised overs equal bowled overs while trailing", () => {
    let state = createInitialCricketState({
      matchId: 502,
      tournamentId: 1,
      homeTeamId: 10,
      awayTeamId: 20,
      oversLimit: 20,
    });
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 502,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 1,
        eventType: CricketEventType.MATCH_STARTED,
        payload: { tossWinnerTeamId: 10, electedTo: "bat", oversLimit: 20 },
        actorType: "organizer",
      }),
    );
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 502,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 2,
        eventType: CricketEventType.INNINGS_ENDED,
        payload: { innings: 1, reason: "overs_complete", runs: 180, wickets: 3, overs: "20.0" },
        actorType: "organizer",
      }),
    );
    const trailing = {
      ...state,
      innings: state.innings.map((inn) =>
        inn.innings === 2
          ? { ...inn, runs: 45, wickets: 4, over: 10, ball: 0 }
          : inn,
      ),
    };

    const mid = calculateDlsMidChasePar({
      scheduledOvers: 20,
      firstInningsRuns: 180,
      firstInningsOvers: "20.0",
      firstInningsWickets: 3,
      secondInningsRuns: 45,
      secondInningsOvers: "10.0",
      secondInningsWickets: 4,
      revisedOvers: 10,
    });
    expect(mid.target).toBeGreaterThan(45);

    const afterDls = reduceCricket(
      trailing,
      createEventEnvelope({
        matchId: 502,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 3,
        eventType: CricketEventType.DLS_APPLIED,
        payload: {
          innings: 2,
          revisedOvers: 10,
          parScore: mid.parScore,
          target: mid.target,
          reason: "Rain cut short",
        },
        actorType: "organizer",
      }),
      { enforceLiveRules: true },
    );

    expect(isOversComplete(afterDls.innings[1], afterDls.oversLimit)).toBe(true);
    expect(isCricketMatchTerminalState(afterDls)).toEqual({ valid: true });
    const result = deriveCricketMatchResult(afterDls);
    expect(result.winnerTeamId).toBe(10);
    expect(result.isTie).toBe(false);
  });
});

describe("Six-ball over enforcement & delivery handling (P0-5 / P2-1)", () => {
  it("enforces STANDARD_BALLS_PER_OVER === 6 across event validation, over rollover, and completion", () => {
    expect(STANDARD_BALLS_PER_OVER).toBe(6);

    const badBall = parseCricketEventPayload(CricketEventType.BALL_RECORDED, {
      innings: 1,
      over: 0,
      ball: 7,
      strikerId: 1,
      nonStrikerId: 2,
      bowlerId: 3,
      runsOffBat: 0,
      extras: { type: null, runs: 0 },
      wicket: null,
      isLegalDelivery: true,
    });
    expect(badBall.ok).toBe(false);

    let state = createInitialCricketState({
      matchId: 503,
      tournamentId: 1,
      homeTeamId: 10,
      awayTeamId: 20,
      oversLimit: 1,
    });
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 503,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 1,
        eventType: CricketEventType.MATCH_STARTED,
        payload: { tossWinnerTeamId: 10, electedTo: "bat", oversLimit: 1 },
        actorType: "organizer",
      }),
      { enforceLiveRules: true },
    );
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 503,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 2,
        eventType: CricketEventType.LINEUP_SET,
        payload: { teamId: 10, playerIds: [1, 2] },
        actorType: "organizer",
      }),
      { enforceLiveRules: true },
    );
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 503,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: 3,
        eventType: CricketEventType.BOWLER_CHANGED,
        payload: { innings: 1, bowlerId: 3 },
        actorType: "organizer",
      }),
      { enforceLiveRules: true },
    );
    let seq = 4;
    for (let ball = 1; ball <= 3; ball++) {
      state = reduceCricket(
        state,
        createEventEnvelope({
          matchId: 503,
          tournamentId: 1,
          sportSlug: "cricket",
          sequence: seq++,
          eventType: CricketEventType.BALL_RECORDED,
          payload: {
            innings: 1,
            over: 0,
            ball,
            strikerId: 1,
            nonStrikerId: 2,
            bowlerId: 3,
            runsOffBat: 1,
            extras: { type: null, runs: 0 },
            wicket: null,
            isLegalDelivery: true,
          },
          actorType: "organizer",
        }),
        { enforceLiveRules: true },
      );
    }
    // Wide delivery on ball 4 slot: runs count, legal ball counter remains at 3
    state = reduceCricket(
      state,
      createEventEnvelope({
        matchId: 503,
        tournamentId: 1,
        sportSlug: "cricket",
        sequence: seq++,
        eventType: CricketEventType.BALL_RECORDED,
        payload: {
          innings: 1,
          over: 0,
          ball: 4,
          strikerId: 2,
          nonStrikerId: 1,
          bowlerId: 3,
          runsOffBat: 0,
          extras: { type: "wide", runs: 1 },
          wicket: null,
          isLegalDelivery: false,
        },
        actorType: "organizer",
      }),
      { enforceLiveRules: true },
    );
    expect(state.innings[0]?.ball).toBe(3);
    expect(expectedNextBall(state.innings[0]!)).toEqual({ over: 0, ball: 4 });
    expect(isOversComplete(state.innings[0]!, 1)).toBe(false);

    for (let ball = 4; ball <= 6; ball++) {
      state = reduceCricket(
        state,
        createEventEnvelope({
          matchId: 503,
          tournamentId: 1,
          sportSlug: "cricket",
          sequence: seq++,
          eventType: CricketEventType.BALL_RECORDED,
          payload: {
            innings: 1,
            over: 0,
            ball,
            strikerId: 2,
            nonStrikerId: 1,
            bowlerId: 3,
            runsOffBat: 0,
            extras: { type: null, runs: 0 },
            wicket: null,
            isLegalDelivery: true,
          },
          actorType: "organizer",
        }),
        { enforceLiveRules: true },
      );
    }
    expect(state.innings[0]?.over).toBe(0);
    expect(state.innings[0]?.ball).toBe(6);
    expect(expectedNextBall(state.innings[0]!)).toEqual({ over: 1, ball: 1 });
    expect(isOversComplete(state.innings[0]!, 1)).toBe(true);
  });

  it("rejects live MATCH_STARTED for non-6 ballsPerOver while preserving historical replay", () => {
    const legacyMeta = {
      matchId: 504,
      tournamentId: 1,
      homeTeamId: 10,
      awayTeamId: 20,
      oversLimit: 5,
      ballsPerOver: 5,
    };
    const startEvt = createEventEnvelope({
      matchId: 504,
      tournamentId: 1,
      sportSlug: "cricket",
      sequence: 1,
      eventType: CricketEventType.MATCH_STARTED,
      payload: { tossWinnerTeamId: 10, electedTo: "bat", oversLimit: 5 },
      actorType: "organizer",
    });

    expect(() =>
      reduceCricket(createInitialCricketState(legacyMeta), startEvt, {
        enforceLiveRules: true,
      }),
    ).toThrow(/ballsPerOver must be 6/i);

    const replayed = replayCricketEvents(legacyMeta, [startEvt]);
    expect(replayed.ballsPerOver).toBe(5);
    expect(replayed.matchStatus).toBe("live");
  });
});
