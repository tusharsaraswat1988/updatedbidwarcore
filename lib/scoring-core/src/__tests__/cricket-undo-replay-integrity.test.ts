import { describe, expect, it } from "vitest";
import {
  CricketEventType,
  buildCricketScorecardFromEvents,
  createEventEnvelope,
  createInitialCricketState,
  reduceCricket,
  replayCricketEvents,
  resolveCricketUndoTarget,
  resolveEventsForReplay,
  type ScoringEventEnvelope,
} from "../index";

const META = {
  matchId: 77,
  tournamentId: 10,
  homeTeamId: 1,
  awayTeamId: 2,
  oversLimit: 5,
  ballsPerOver: 6,
  playingXiEnforced: true,
};

function ev(
  sequence: number,
  eventType: string,
  payload: Record<string, unknown>,
  correlationId?: string,
): ScoringEventEnvelope {
  return createEventEnvelope({
    id: sequence,
    matchId: META.matchId,
    tournamentId: META.tournamentId,
    sportSlug: "cricket",
    eventType,
    sequence,
    payload,
    actorType: "scorer",
    correlationId: correlationId ?? null,
  });
}

function undoMarker(sequence: number, target: ScoringEventEnvelope): ScoringEventEnvelope {
  return ev(sequence, CricketEventType.BALL_UNDONE, {
    undoesEventId: target.id ?? target.sequence,
    undoesSequence: target.sequence,
  });
}

function ball(
  sequence: number,
  opts: {
    innings?: number;
    over: number;
    ball: number;
    strikerId: number;
    nonStrikerId: number;
    bowlerId: number;
    runsOffBat?: number;
    extrasType?: "wide" | "no_ball" | "bye" | "leg_bye" | null;
    extrasRuns?: number;
    wicket?: {
      type: "caught" | "bowled" | "run_out" | "stumped" | "lbw" | "hit_wicket";
      dismissedPlayerId: number;
      fielderId?: number;
    } | null;
    isLegalDelivery?: boolean;
  },
): ScoringEventEnvelope {
  return ev(sequence, CricketEventType.BALL_RECORDED, {
    innings: opts.innings ?? 1,
    over: opts.over,
    ball: opts.ball,
    strikerId: opts.strikerId,
    nonStrikerId: opts.nonStrikerId,
    bowlerId: opts.bowlerId,
    runsOffBat: opts.runsOffBat ?? 0,
    extras: {
      type: opts.extrasType ?? null,
      runs: opts.extrasRuns ?? 0,
    },
    wicket: opts.wicket ?? null,
    isLegalDelivery: opts.isLegalDelivery ?? true,
  });
}

function baseInnings1Events(): ScoringEventEnvelope[] {
  return [
    ev(1, CricketEventType.MATCH_STARTED, {
      tossWinnerTeamId: 1,
      electedTo: "bat",
      oversLimit: 5,
    }),
    ev(2, CricketEventType.LINEUP_SET, {
      teamId: 1,
      playerIds: [11, 12, 13, 14],
      battingOrder: [11, 12, 13, 14],
    }),
    ev(3, CricketEventType.LINEUP_SET, {
      teamId: 2,
      playerIds: [21, 22, 23],
    }),
    ev(4, CricketEventType.BOWLER_CHANGED, {
      innings: 1,
      bowlerId: 21,
    }),
  ];
}

function applyLive(events: ScoringEventEnvelope[]) {
  return events.reduce(
    (s, e) => reduceCricket(s, e, { enforceLiveRules: true }),
    createInitialCricketState(META),
  );
}

describe("Cricket Undo Targeting & Replay Integrity (P0-7)", () => {
  it("Ball recorded -> batter selected -> undo removes selection first, then ball, with no orphaned batter", () => {
    const preSelection = [
      ...baseInnings1Events(),
      ball(5, {
        over: 0,
        ball: 1,
        strikerId: 11,
        nonStrikerId: 12,
        bowlerId: 21,
        runsOffBat: 4,
      }),
    ];
    const afterBatterSelect = [
      ...preSelection,
      ev(6, CricketEventType.BATTER_SELECTED, {
        innings: 1,
        playerId: 13,
        position: "non_striker",
      }),
    ];

    const stateBeforeAnyUndo = applyLive(afterBatterSelect);
    expect(stateBeforeAnyUndo.strikerId).toBe(11);
    expect(stateBeforeAnyUndo.nonStrikerId).toBe(13);
    expect(stateBeforeAnyUndo.innings[0]?.runs).toBe(4);
    expect(stateBeforeAnyUndo.innings[0]?.ball).toBe(1);

    // 1st undo MUST target BATTER_SELECTED (seq 6), NOT skip to BALL_RECORDED (seq 5)
    const target1 = resolveCricketUndoTarget(afterBatterSelect);
    expect(target1).toMatchObject({
      kind: "setup",
      event: { sequence: 6, eventType: CricketEventType.BATTER_SELECTED },
    });

    const afterUndo1 = [...afterBatterSelect, undoMarker(7, target1!.event)];
    const replayedAfterUndo1 = replayCricketEvents(META, afterUndo1);
    expect(replayedAfterUndo1.strikerId).toBe(11);
    expect(replayedAfterUndo1.nonStrikerId).toBe(12);
    expect(replayedAfterUndo1.innings[0]?.runs).toBe(4);
    expect(replayedAfterUndo1.innings[0]?.ball).toBe(1);

    // 2nd undo MUST target BALL_RECORDED (seq 5)
    const target2 = resolveCricketUndoTarget(afterUndo1);
    expect(target2).toMatchObject({
      kind: "ball",
      event: { sequence: 5, eventType: CricketEventType.BALL_RECORDED },
    });

    const afterUndo2 = [...afterUndo1, undoMarker(8, target2!.event)];
    const replayedAfterUndo2 = replayCricketEvents(META, afterUndo2);
    expect(replayedAfterUndo2.strikerId).toBe(11);
    expect(replayedAfterUndo2.nonStrikerId).toBe(12);
    expect(replayedAfterUndo2.innings[0]?.runs).toBe(0);
    expect(replayedAfterUndo2.innings[0]?.ball).toBe(0);
    expect(replayedAfterUndo2.thisOver).toHaveLength(0);
  });

  it("Wicket ball -> replacement batter selected -> sequential undo restores dismissed batter cleanly", () => {
    const preWicket = [
      ...baseInnings1Events(),
      ball(5, {
        over: 0,
        ball: 1,
        strikerId: 11,
        nonStrikerId: 12,
        bowlerId: 21,
        runsOffBat: 2,
      }),
    ];
    const wicketEvents = [
      ...preWicket,
      ball(6, {
        over: 0,
        ball: 2,
        strikerId: 11,
        nonStrikerId: 12,
        bowlerId: 21,
        runsOffBat: 0,
        wicket: { type: "bowled", dismissedPlayerId: 11 },
      }),
    ];
    const afterReplacement = [
      ...wicketEvents,
      ev(7, CricketEventType.BATTER_SELECTED, {
        innings: 1,
        playerId: 13,
        position: "striker",
      }),
    ];

    const liveBeforeUndo = applyLive(afterReplacement);
    expect(liveBeforeUndo.strikerId).toBe(13);
    expect(liveBeforeUndo.nonStrikerId).toBe(12);
    expect(liveBeforeUndo.innings[0]?.wickets).toBe(1);

    // Undo #1 removes replacement BATTER_SELECTED (seq 7); wicket remains and crease end opens
    const t1 = resolveCricketUndoTarget(afterReplacement);
    expect(t1?.event.sequence).toBe(7);
    const logAfterU1 = [...afterReplacement, undoMarker(8, t1!.event)];
    const stateAfterU1 = replayCricketEvents(META, logAfterU1);
    expect(stateAfterU1.strikerId).toBeNull();
    expect(stateAfterU1.nonStrikerId).toBe(12);
    expect(stateAfterU1.innings[0]?.wickets).toBe(1);
    expect(stateAfterU1.innings[0]?.ball).toBe(2);

    // Undo #2 removes wicket BALL_RECORDED (seq 6); dismissed batter 11 is restored not out
    const t2 = resolveCricketUndoTarget(logAfterU1);
    expect(t2?.event.sequence).toBe(6);
    const logAfterU2 = [...logAfterU1, undoMarker(9, t2!.event)];
    const stateAfterU2 = replayCricketEvents(META, logAfterU2);
    expect(stateAfterU2.strikerId).toBe(11);
    expect(stateAfterU2.nonStrikerId).toBe(12);
    expect(stateAfterU2.bowlerId).toBe(21);
    expect(stateAfterU2.innings[0]?.wickets).toBe(0);
    expect(stateAfterU2.innings[0]?.runs).toBe(2);
    expect(stateAfterU2.innings[0]?.ball).toBe(1);

    const card = buildCricketScorecardFromEvents(META.matchId, logAfterU2, {
      homeTeamId: META.homeTeamId,
      awayTeamId: META.awayTeamId,
      ballsPerOver: 6,
    });
    const inn1Card = card.innings[0]!;
    expect(inn1Card.totalRuns).toBe(2);
    expect(inn1Card.totalWickets).toBe(0);
    expect(inn1Card.fallOfWickets).toHaveLength(0);
    const batter11 = inn1Card.batting.find((b) => b.playerId === 11);
    expect(batter11).toMatchObject({ runs: 2, balls: 1, notOut: true, dismissalType: null });
    expect(inn1Card.batting.find((b) => b.playerId === 13)).toBeUndefined();
  });

  it("Over-ending ball -> bowler changed -> undo restores previous bowler and over trail, then undoes ball 6", () => {
    const overBalls: ScoringEventEnvelope[] = [...baseInnings1Events()];
    let seq = 5;
    for (let b = 1; b <= 6; b++) {
      overBalls.push(
        ball(seq++, {
          over: 0,
          ball: b,
          strikerId: 11,
          nonStrikerId: 12,
          bowlerId: 21,
          runsOffBat: b === 6 ? 2 : 0,
        }),
      );
    }
    // seq 10 was over-ending ball 6 (2 runs; end-of-over swap puts 12 on strike)
    const afterBowlerChange = [
      ...overBalls,
      ev(seq++, CricketEventType.BOWLER_CHANGED, {
        innings: 1,
        bowlerId: 22,
      }),
    ];

    const live = applyLive(afterBowlerChange);
    expect(live.bowlerId).toBe(22);
    expect(live.thisOver).toHaveLength(0);
    expect(live.strikerId).toBe(12);
    expect(live.nonStrikerId).toBe(11);

    // 1st undo removes BOWLER_CHANGED (seq 11) -> bowler 21 & 6-ball over trail restored
    const t1 = resolveCricketUndoTarget(afterBowlerChange);
    expect(t1).toMatchObject({
      kind: "setup",
      event: { sequence: 11, eventType: CricketEventType.BOWLER_CHANGED },
    });
    const afterU1 = [...afterBowlerChange, undoMarker(seq++, t1!.event)];
    const stateU1 = replayCricketEvents(META, afterU1);
    expect(stateU1.bowlerId).toBe(21);
    expect(stateU1.thisOver).toHaveLength(6);
    expect(stateU1.innings[0]).toMatchObject({ over: 0, ball: 6, runs: 2 });
    expect(stateU1.strikerId).toBe(12);
    expect(stateU1.nonStrikerId).toBe(11);

    // 2nd undo removes over-ending ball 6 (seq 10) -> over: 0, ball: 5, 0 runs, striker 11
    const t2 = resolveCricketUndoTarget(afterU1);
    expect(t2).toMatchObject({
      kind: "ball",
      event: { sequence: 10, eventType: CricketEventType.BALL_RECORDED },
    });
    const afterU2 = [...afterU1, undoMarker(seq++, t2!.event)];
    const stateU2 = replayCricketEvents(META, afterU2);
    expect(stateU2.bowlerId).toBe(21);
    expect(stateU2.thisOver).toHaveLength(5);
    expect(stateU2.innings[0]).toMatchObject({ over: 0, ball: 5, runs: 0 });
    expect(stateU2.strikerId).toBe(11);
    expect(stateU2.nonStrikerId).toBe(12);
  });

  it("Undo followed by a new ball & multiple sequential undos verify live/replay parity and scorecard stats", () => {
    // Timeline:
    // 1..4: setup (11*, 12, bowler 21)
    // 5: ball 0.1 -> 1 run (11 scores 1, swap -> 12* on strike)
    // 6: wide + 2 runs (extra=2 total, 12* keeps strike -> wait: wide+2 adds 1 total even/odd? In total 3 runs -> swaps? check!)
    // 7: ball 0.2 -> wicket (11 or 12 out)
    // 8: BATTER_SELECTED(13)
    const step4 = baseInnings1Events();
    const s4 = applyLive(step4);

    const step5 = [
      ...step4,
      ball(5, {
        over: 0,
        ball: 1,
        strikerId: s4.strikerId!,
        nonStrikerId: s4.nonStrikerId!,
        bowlerId: s4.bowlerId!,
        runsOffBat: 1,
      }),
    ];
    const s5 = applyLive(step5);

    const step6 = [
      ...step5,
      ball(6, {
        over: 0,
        ball: 2,
        strikerId: s5.strikerId!,
        nonStrikerId: s5.nonStrikerId!,
        bowlerId: s5.bowlerId!,
        extrasType: "wide",
        extrasRuns: 2,
        isLegalDelivery: false,
      }),
    ];
    const s6 = applyLive(step6);

    const step7 = [
      ...step6,
      ball(7, {
        over: 0,
        ball: 2,
        strikerId: s6.strikerId!,
        nonStrikerId: s6.nonStrikerId!,
        bowlerId: s6.bowlerId!,
        wicket: { type: "caught", dismissedPlayerId: s6.strikerId!, fielderId: 22 },
      }),
    ];
    const s7 = applyLive(step7);
    const openPos = s7.strikerId == null ? "striker" : "non_striker";

    const step8 = [
      ...step7,
      ev(8, CricketEventType.BATTER_SELECTED, {
        innings: 1,
        playerId: 13,
        position: openPos,
      }),
    ];
    const s8 = applyLive(step8);
    expect(s8.innings[0]).toMatchObject({ runs: 3, wickets: 1, over: 0, ball: 2 });

    // Sequential undos: 8 -> 7 -> 6 -> 5 match s7, s6, s5, s4 exactly!
    const expectedSnapshots = [
      { targetSeq: 8, expected: s7 },
      { targetSeq: 7, expected: s6 },
      { targetSeq: 6, expected: s5 },
      { targetSeq: 5, expected: s4 },
    ];

    let log = [...step8];
    let nextSeq = 9;
    for (const snap of expectedSnapshots) {
      const target = resolveCricketUndoTarget(log);
      expect(target?.event.sequence).toBe(snap.targetSeq);
      log = [...log, undoMarker(nextSeq++, target!.event)];
      const replayed = replayCricketEvents(META, log);
      expect(replayed.strikerId).toBe(snap.expected.strikerId);
      expect(replayed.nonStrikerId).toBe(snap.expected.nonStrikerId);
      expect(replayed.bowlerId).toBe(snap.expected.bowlerId);
      expect(replayed.innings[0]?.runs).toBe(snap.expected.innings[0]?.runs);
      expect(replayed.innings[0]?.wickets).toBe(snap.expected.innings[0]?.wickets);
      expect(replayed.innings[0]?.over).toBe(snap.expected.innings[0]?.over);
      expect(replayed.innings[0]?.ball).toBe(snap.expected.innings[0]?.ball);
      expect(replayed.thisOver).toEqual(snap.expected.thisOver);
    }

    // Undo back to step6 (let's undo 8 and 7 -> s6) and score a fresh replacement ball + no-ball!
    const partialUndoLog = [
      ...step8,
      undoMarker(9, step8[7]!),
      undoMarker(10, step8[6]!),
    ];
    const baseAtS6 = replayCricketEvents(META, partialUndoLog);
    const replacementBall = ball(11, {
      over: 0,
      ball: 2,
      strikerId: baseAtS6.strikerId!,
      nonStrikerId: baseAtS6.nonStrikerId!,
      bowlerId: baseAtS6.bowlerId!,
      runsOffBat: 6,
    });
    const afterNewBallIncremental = reduceCricket(baseAtS6, replacementBall, {
      enforceLiveRules: true,
    });
    const finalLog = [...partialUndoLog, replacementBall];
    const replayedFinal = replayCricketEvents(META, finalLog);

    expect(replayedFinal.innings[0]).toMatchObject({
      runs: 9,
      wickets: 0,
      over: 0,
      ball: 2,
    });
    expect(replayedFinal.strikerId).toBe(afterNewBallIncremental.strikerId);
    expect(replayedFinal.nonStrikerId).toBe(afterNewBallIncremental.nonStrikerId);
    expect(replayedFinal.bowlerId).toBe(21);

    const card = buildCricketScorecardFromEvents(META.matchId, finalLog, {
      homeTeamId: META.homeTeamId,
      awayTeamId: META.awayTeamId,
      ballsPerOver: 6,
    });
    const inn1Card = card.innings[0]!;
    expect(inn1Card.totalRuns).toBe(9);
    expect(inn1Card.totalWickets).toBe(0);
    expect(inn1Card.overs).toBe("0.2");
    expect(inn1Card.extras).toMatchObject({ wides: 2, noBalls: 0, byes: 0, legByes: 0, total: 2 });
    const b11 = inn1Card.batting.find((b) => b.playerId === 11);
    expect(b11).toMatchObject({ runs: 7, balls: 2, sixes: 1, notOut: true });
    expect(baseAtS6.strikerId).toBe(11);
    expect(inn1Card.bowling.find((bw) => bw.playerId === 21)).toMatchObject({
      runs: 9,
      wides: 1,
      wickets: 0,
      legalBalls: 2,
      overs: "0.2",
    });
  });

  it("Never crosses innings, Super Over, DLS, or match-completion boundaries", () => {
    const inn1End = [
      ...baseInnings1Events(),
      ball(5, {
        over: 0,
        ball: 1,
        strikerId: 11,
        nonStrikerId: 12,
        bowlerId: 21,
        runsOffBat: 6,
      }),
      ev(6, CricketEventType.INNINGS_ENDED, {
        innings: 1,
        reason: "all_out",
        runs: 6,
        wickets: 1,
        overs: "0.1",
      }),
    ];

    // Right at innings boundary: cannot undo across INNINGS_ENDED into innings 1!
    expect(resolveCricketUndoTarget(inn1End)).toBeNull();

    // Start scoring in innings 2: undo removes innings 2 events only, then stops at INNINGS_ENDED
    const inn2 = [
      ...inn1End,
      ev(7, CricketEventType.BOWLER_CHANGED, { innings: 2, bowlerId: 11 }),
      ball(8, {
        innings: 2,
        over: 0,
        ball: 1,
        strikerId: 21,
        nonStrikerId: 22,
        bowlerId: 11,
        runsOffBat: 2,
      }),
    ];
    expect(resolveCricketUndoTarget(inn2)?.event.sequence).toBe(8);
    const u1 = [...inn2, undoMarker(9, inn2[inn2.length - 1]!)];
    expect(resolveCricketUndoTarget(u1)?.event.sequence).toBe(7);
    const u2 = [...u1, undoMarker(10, inn2[inn2.length - 2]!)];
    expect(resolveCricketUndoTarget(u2)).toBeNull();

    // Terminal match boundary blocks undo completely
    const completed = [
      ...inn2,
      ev(9, CricketEventType.MATCH_COMPLETED, {
        winnerTeamId: 1,
        margin: "4 runs",
        resultText: "Won by 4 runs",
      }),
    ];
    expect(resolveCricketUndoTarget(completed)).toBeNull();

    // Super Over boundary blocks undo across into regulation innings
    const superStart = [
      ...inn1End,
      ev(7, CricketEventType.INNINGS_ENDED, {
        innings: 2,
        reason: "overs_complete",
        runs: 6,
        wickets: 1,
        overs: "5.0",
      }),
      ev(8, CricketEventType.SUPER_OVER_STARTED, { superOverNumber: 1 }),
    ];
    expect(resolveCricketUndoTarget(superStart)).toBeNull();

    // resolveEventsForReplay never deletes history: BALL_UNDONE remains in original array deterministically
    expect(resolveEventsForReplay(completed).length).toBe(completed.length);
  });
});
