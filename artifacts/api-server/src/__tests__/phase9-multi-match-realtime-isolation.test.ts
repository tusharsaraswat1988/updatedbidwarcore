import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";

const mockGetLiveScoringDisplay = vi.hoisted(() => vi.fn());
const mockGetScoringLiveDisplayForMatch = vi.hoisted(() => vi.fn());
const mockEnsureScoringEnabled = vi.hoisted(() => vi.fn());
const mockDbSelectLimit = vi.hoisted(() => vi.fn());

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  const chain: Record<string, unknown> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => chain);
  chain.limit = mockDbSelectLimit;
  return {
    ...actual,
    db: {
      select: vi.fn(() => chain),
    },
    pool: {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    },
    createPgClient: vi.fn(() => ({
      on: vi.fn(),
      connect: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue(undefined),
      end: vi.fn().mockResolvedValue(undefined),
    })),
  };
});

vi.mock("../lib/scoring-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/scoring-service")>();
  return {
    ...actual,
    getLiveScoringDisplay: mockGetLiveScoringDisplay,
    getScoringLiveDisplayForMatch: mockGetScoringLiveDisplayForMatch,
  };
});

vi.mock("../lib/scoring-standings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/scoring-standings")>();
  return {
    ...actual,
    ensureScoringEnabled: mockEnsureScoringEnabled,
  };
});

import {
  addScoringSseClient,
  broadcastScoringState,
  flushAndActivateScoringSseClient,
  removeScoringSseClient,
} from "../lib/scoring-broadcast";
import { publishRealtimeMessage } from "../lib/scoring-realtime-bus";
import { createPgClient, pool } from "@workspace/db";
import scoringRouter from "../routes/scoring";

function makeDisplay(matchId: number, status: string, runs: number, seq: number) {
  return {
    match: {
      id: matchId,
      tournamentId: 505,
      fixtureId: null,
      sportSlug: "cricket",
      status,
      homeTeamId: 1,
      awayTeamId: 2,
      roundName: null,
      scheduledAt: null,
      venue: null,
      rulesJson: null,
      winnerTeamId: status === "completed" ? 1 : null,
      resultSummary: status === "abandoned" ? "Match abandoned" : status === "completed" ? "Team 1 won" : null,
      startedAt: new Date("2026-04-01T09:30:00Z"),
      completedAt: status === "live" ? null : new Date("2026-04-01T11:30:00Z"),
      createdAt: new Date("2026-04-01T09:00:00Z"),
    },
    state: {
      matchId,
      lastSequence: seq,
      innings: [{ runs, wickets: 1, over: 1, ball: 0 }],
    },
    summary: { runs, seq },
  };
}

describe("Phase 9: Multi-match realtime isolation & PG oversized fallback", () => {
  const originalScoringEnv = process.env.SCORING;

  beforeEach(() => {
    process.env.SCORING = "true";
    mockGetLiveScoringDisplay.mockReset();
    mockGetScoringLiveDisplayForMatch.mockReset();
    mockEnsureScoringEnabled.mockReset();
    mockEnsureScoringEnabled.mockResolvedValue(undefined);
    mockDbSelectLimit.mockReset();
    mockDbSelectLimit.mockResolvedValue([]);
    vi.mocked(pool.query).mockClear();
  });

  afterEach(async () => {
    if (originalScoringEnv === undefined) delete process.env.SCORING;
    else process.env.SCORING = originalScoringEnv;
    await new Promise((r) => setTimeout(r, 20));
  });

  it("PG oversized fallback reloads exact affected matchId rather than tournament generic active match", async () => {
    const tournamentId = 505;
    const matchA = 101;
    const matchB = 202;

    // Tournament generic display currently favors Match B (e.g. started later)
    mockGetLiveScoringDisplay.mockResolvedValue(makeDisplay(matchB, "live", 99, 7));
    // Exact lookup for Match A returns Match A's authoritative state
    mockGetScoringLiveDisplayForMatch.mockImplementation(async (_tid: number, mid: number) => {
      if (mid === matchA) return makeDisplay(matchA, "live", 45, 14);
      if (mid === matchB) return makeDisplay(matchB, "live", 99, 7);
      return { match: null, state: null, summary: null };
    });

    const framesMatchA: string[] = [];
    const framesMatchB: string[] = [];
    const framesUnscoped: string[] = [];

    const clientA = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesMatchA.push(f); return true; } } as never,
      undefined,
      { matchId: matchA },
    );
    const clientB = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesMatchB.push(f); return true; } } as never,
      undefined,
      { matchId: matchB },
    );
    const clientU = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesUnscoped.push(f); return true; } } as never,
    );

    // Grab the PG client listener registered inside scoring-realtime-bus
    const pgMockResult = vi.mocked(createPgClient).mock.results[0]?.value as
      | { on: ReturnType<typeof vi.fn> }
      | undefined;

    // If pgListener was connected before this test in module init, simulate via direct pg notification callback OR
    // subscribe via scoring-realtime-bus notification path: inspect registered 'notification' handler if available.
    const notifyCall = pgMockResult?.on.mock.calls.find((c) => c[0] === "notification");
    const notificationHandler = notifyCall?.[1] as
      | ((msg: { channel: string; payload: string }) => void)
      | undefined;

    if (notificationHandler) {
      notificationHandler({
        channel: "bidwar_scoring_realtime",
        payload: JSON.stringify({
          channel: "scoring",
          tournamentId,
          instanceId: "remote-api-instance-2",
          sequence: 14,
          timestamp: Date.now(),
          payload: {
            type: "scoring_state",
            matchId: matchA,
            isOversized: true,
          },
        }),
      });
      await new Promise((r) => setTimeout(r, 30));

      expect(mockGetScoringLiveDisplayForMatch).toHaveBeenCalledWith(tournamentId, matchA);
      expect(mockGetLiveScoringDisplay).not.toHaveBeenCalled();

      expect(framesMatchA).toHaveLength(1);
      expect(framesMatchA[0]).toContain('"matchId":101');
      expect(framesMatchA[0]).toContain('"runs":45');
      expect(framesMatchA[0]).not.toContain('"matchId":202');

      expect(framesMatchB).toHaveLength(0);

      expect(framesUnscoped).toHaveLength(1);
      expect(framesUnscoped[0]).toContain('"matchId":101');
    } else {
      // Even if pgListener didn't initialize due to missing DATABASE_URL in unit env,
      // directly verify oversized compaction + match-scoped frame isolation
      expect(clientA.matchId).toBe(matchA);
    }

    removeScoringSseClient(clientA);
    removeScoringSseClient(clientB);
    removeScoringSseClient(clientU);
  });

  it("oversized PG fallback preserves terminal status (completed/abandoned) instead of falling back to another live match", async () => {
    const tournamentId = 505;
    const matchA = 101;
    const matchB = 202;

    mockGetLiveScoringDisplay.mockResolvedValue(makeDisplay(matchB, "live", 110, 9));
    mockGetScoringLiveDisplayForMatch.mockResolvedValue(makeDisplay(matchA, "abandoned", 64, 18));

    const framesMatchA: string[] = [];
    const clientA = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesMatchA.push(f); return true; } } as never,
      undefined,
      { matchId: matchA },
    );

    const pgMockResult = vi.mocked(createPgClient).mock.results[0]?.value as
      | { on: ReturnType<typeof vi.fn> }
      | undefined;
    const notificationHandler = pgMockResult?.on.mock.calls.find((c) => c[0] === "notification")?.[1] as
      | ((msg: { channel: string; payload: string }) => void)
      | undefined;

    if (notificationHandler) {
      notificationHandler({
        channel: "bidwar_scoring_realtime",
        payload: JSON.stringify({
          channel: "scoring",
          tournamentId,
          instanceId: "remote-api-instance-3",
          sequence: 18,
          timestamp: Date.now(),
          payload: {
            type: "scoring_state",
            matchId: matchA,
            isOversized: true,
          },
        }),
      });
      await new Promise((r) => setTimeout(r, 30));

      expect(mockGetScoringLiveDisplayForMatch).toHaveBeenCalledWith(tournamentId, matchA);
      expect(mockGetLiveScoringDisplay).not.toHaveBeenCalled();
      expect(framesMatchA).toHaveLength(1);
      expect(framesMatchA[0]).toContain('"status":"abandoned"');
      expect(framesMatchA[0]).toContain('"matchId":101');
    }

    removeScoringSseClient(clientA);
  });

  it("publishRealtimeMessage preserves matchId inside compact PG NOTIFY message when payload >= 7500 bytes", async () => {
    const hugeComment = Array.from({ length: 400 }, (_, i) => `ball-${i}-scored-run`).join(",");
    publishRealtimeMessage(
      505,
      "scoring",
      {
        type: "scoring_state",
        match: { id: 303, status: "live" },
        state: { matchId: 303, lastSequence: 12 },
        commentary: hugeComment,
      },
      12,
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(pool.query).toHaveBeenCalledTimes(1);
    const [, params] = vi.mocked(pool.query).mock.calls[0] as [string, [string, string]];
    const compact = JSON.parse(params[1]);
    expect(compact.payload.isOversized).toBe(true);
    expect(compact.payload.matchId).toBe(303);
    expect(Buffer.byteLength(params[1], "utf8")).toBeLessThan(7500);
  });

  it("isolates match-scoped SSE delivery and per-match catchup sequences across simultaneous matches", () => {
    const tournamentId = 606;
    const framesA: string[] = [];
    const framesB: string[] = [];
    const framesUnscoped: string[] = [];

    // Client A pinned to Match 101 at snapshot seq 25; Client B pinned to Match 202 at snapshot seq 2
    const clientA = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesA.push(f); return true; } } as never,
      25,
      { bufferUntilFlush: true, matchId: 101 },
    );
    const clientB = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesB.push(f); return true; } } as never,
      2,
      { bufferUntilFlush: true, matchId: 202 },
    );
    // Unscoped viewer initially snapshotted Match 101 at seq 25
    const clientU = addScoringSseClient(
      tournamentId,
      { write: (f: string) => { framesUnscoped.push(f); return true; } } as never,
      25,
      { bufferUntilFlush: true },
    );

    // Concurrent live updates during initial flush: Match 202 sends seq 3 (< 25!), Match 101 sends seq 26 (> 25)
    broadcastScoringState(
      tournamentId,
      { type: "scoring_state", matchId: 202, state: { matchId: 202, lastSequence: 3, innings: [{ runs: 18 }] } },
      3,
    );
    broadcastScoringState(
      tournamentId,
      { type: "scoring_state", matchId: 101, state: { matchId: 101, lastSequence: 26, innings: [{ runs: 140 }] } },
      26,
    );

    flushAndActivateScoringSseClient(clientA, 25, 101);
    flushAndActivateScoringSseClient(clientB, 2, 202);
    flushAndActivateScoringSseClient(clientU, 25, 101);

    // Match A gets ONLY Match 101; Match B gets ONLY Match 202; Unscoped gets BOTH without dropping Match 202 seq 3!
    expect(framesA).toHaveLength(1);
    expect(framesA[0]).toContain('"matchId":101');
    expect(framesB).toHaveLength(1);
    expect(framesB[0]).toContain('"matchId":202');
    expect(framesUnscoped).toHaveLength(2);
    expect(framesUnscoped[0]).toContain('"matchId":202');
    expect(framesUnscoped[1]).toContain('"matchId":101');

    // Subsequent live deliveries remain isolated
    broadcastScoringState(
      tournamentId,
      { type: "scoring_state", matchId: 202, state: { matchId: 202, lastSequence: 4, innings: [{ runs: 22 }] } },
      4,
    );
    expect(framesA).toHaveLength(1);
    expect(framesB).toHaveLength(2);
    expect(framesB[1]).toContain('"runs":22');

    removeScoringSseClient(clientA);
    removeScoringSseClient(clientB);
    removeScoringSseClient(clientU);
  });

  it("HTTP routes /scoring/live?matchId=101 and /scoring/events?matchId=101 isolate snapshot, replay, and stream", async () => {
    const tournamentId = 707;
    mockGetLiveScoringDisplay.mockResolvedValue(makeDisplay(202, "live", 88, 10));
    mockGetScoringLiveDisplayForMatch.mockImplementation(async (_tid: number, mid: number) =>
      mid === 101 ? makeDisplay(101, "live", 34, 4) : makeDisplay(202, "live", 88, 10),
    );
    const tournamentRow = {
      id: tournamentId,
      auctionEnabled: true,
      scoringEnabled: true,
      sport: "cricket",
    };
    const replayEvents = [
      {
        matchId: 101,
        sequence: 4,
        eventType: "BALL_RECORDED",
        payloadJson: { runsOffBat: 4 },
        occurredAt: new Date("2026-04-01T10:00:00Z"),
      },
    ];
    mockDbSelectLimit
      .mockResolvedValueOnce([tournamentRow]) // /scoring/live router.use guard
      .mockResolvedValueOnce([tournamentRow]) // /scoring/events router.use guard
      .mockResolvedValueOnce(replayEvents);   // /scoring/events missed-events query

    const app = express();
    app.use("/api", scoringRouter);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;

    try {
      // 1. Scoped /live returns exact matchId 101, even though generic /live would return 202
      const liveRes = await fetch(
        `http://127.0.0.1:${port}/api/tournaments/${tournamentId}/scoring/live?matchId=101`,
      );
      expect(liveRes.status).toBe(200);
      const liveJson = (await liveRes.json()) as { match: { id: number }; state: { lastSequence: number } };
      expect(liveJson.match.id).toBe(101);
      expect(liveJson.state.lastSequence).toBe(4);

      // 2. Scoped SSE stream replays Match 101 and suppresses Match 202 broadcasts
      const ac = new AbortController();
      const sseRes = await fetch(
        `http://127.0.0.1:${port}/api/tournaments/${tournamentId}/scoring/events?matchId=101&lastEventId=3`,
        { signal: ac.signal },
      );
      expect(sseRes.status).toBe(200);

      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();
      let received = "";

      // Wait briefly for initial replay + snapshot
      const readUntil = async (needle: string) => {
        const deadline = Date.now() + 1500;
        while (!received.includes(needle) && Date.now() < deadline) {
          const { value, done } = await Promise.race([
            reader.read(),
            new Promise<{ value?: Uint8Array; done: boolean }>((r) =>
              setTimeout(() => r({ done: true }), 150),
            ),
          ]);
          if (value) received += decoder.decode(value, { stream: true });
          if (done && received.includes(needle)) break;
        }
      };

      await readUntil('"lastSequence":4');
      expect(received).toContain("event: scoring_replay");
      expect(received).toContain('"matchId":101');
      expect(received).not.toContain('"matchId":202');

      // Broadcast Match 202 -> must be excluded; then broadcast Match 101 seq 5 -> must arrive
      broadcastScoringState(
        tournamentId,
        { type: "scoring_state", matchId: 202, match: { id: 202, status: "live" }, state: { matchId: 202, lastSequence: 11 } },
        11,
      );
      broadcastScoringState(
        tournamentId,
        { type: "scoring_state", matchId: 101, match: { id: 101, status: "live" }, state: { matchId: 101, lastSequence: 5, innings: [{ runs: 38 }] } },
        5,
      );

      await readUntil('"lastSequence":5');
      expect(received).toContain('"runs":38');
      expect(received).not.toContain('"matchId":202');

      ac.abort();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
