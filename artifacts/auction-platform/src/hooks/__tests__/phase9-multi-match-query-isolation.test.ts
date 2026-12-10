import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  formatLiveMatchScoreline,
  preferNewerLiveDisplay,
  scoringEventsQueryKey,
  scoringLiveQueryKey,
  scoringMatchQueryKey,
  scoringMatchesQueryKey,
  scoringScorecardQueryKey,
  scoringStandingsQueryKey,
  shareNewerMatchDetail,
  useLiveScorelinesByMatch,
} from "@/hooks/use-scoring-match";
import { useScoringSocket } from "@/hooks/use-scoring-socket";
import type { ScoringLiveDisplay, ScoringMatchDetail } from "@/lib/scoring-api";

/** Minimal in-memory DOM shim matching React 19 createRoot in Vitest node env. */
class MiniEvent {
  type: string;
  detail: unknown;
  constructor(type: string, init?: { detail?: unknown }) {
    this.type = type;
    this.detail = init?.detail;
  }
}

class MiniNode {
  childNodes: MiniNode[] = [];
  nodeType = 1;
  tagName = "DIV";
  nodeName = "DIV";
  ownerDocument: unknown = null;
  addEventListener() {}
  removeEventListener() {}
  appendChild(child: MiniNode) {
    this.childNodes.push(child);
    return child;
  }
  removeChild(child: MiniNode) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    return child;
  }
}

type Listener = (ev: { data?: string; lastEventId?: string }) => void;

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onmessage: Listener | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  listeners = new Map<string, Set<Listener>>();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: Listener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(fn);
    this.listeners.set(type, set);
  }
  emit(type: string, payload: unknown, lastEventId?: string) {
    if (this.closed) return;
    const ev = { data: JSON.stringify(payload), lastEventId };
    if (type === "open") {
      this.onopen?.();
      return;
    }
    if (type === "error") {
      this.onerror?.();
      return;
    }
    const set = this.listeners.get(type);
    set?.forEach((fn) => fn(ev));
  }
  close() {
    this.closed = true;
  }
}

function makeLive(matchId: number, runs: number, seq: number, status = "live"): ScoringLiveDisplay {
  return {
    match: {
      id: matchId,
      tournamentId: 10,
      fixtureId: null,
      sportSlug: "cricket",
      status,
      homeTeamId: 1,
      awayTeamId: 2,
      roundName: null,
      scheduledAt: null,
      venue: null,
      rules: null,
      winnerTeamId: status === "completed" ? 1 : null,
      resultSummary: status === "abandoned" ? "Abandoned" : status === "completed" ? "Won" : null,
      startedAt: null,
      completedAt: status === "live" ? null : "2026-04-01T12:00:00.000Z",
      createdAt: "2026-04-01T09:00:00.000Z",
    },
    state: {
      matchId,
      lastSequence: seq,
      innings: [{ runs, wickets: 0, over: 0, ball: 0 }],
    } as unknown as ScoringLiveDisplay["state"],
    summary: null,
  };
}

function makeDetail(matchId: number, runs: number, seq: number): ScoringMatchDetail {
  const live = makeLive(matchId, runs, seq);
  return {
    match: live.match!,
    state: live.state!,
    summary: null,
    eventCount: seq,
    lastSequence: seq,
  };
}

describe("Phase 9: Multi-match query key & socket isolation", () => {
  let root: Root | null = null;
  let qc: QueryClient;
  let dispatchedBroadcastEvents: unknown[] = [];
  let docListeners = new Map<string, Set<() => void>>();

  beforeEach(() => {
    MockEventSource.instances = [];
    dispatchedBroadcastEvents = [];
    docListeners = new Map();

    const bodyNode = new MiniNode();
    const doc: Record<string, unknown> = {
      visibilityState: "visible",
      activeElement: null,
      body: bodyNode,
      createElement: () => {
        const n = new MiniNode();
        n.ownerDocument = doc;
        return n;
      },
      addEventListener: (t: string, fn: () => void) => {
        const s = docListeners.get(t) ?? new Set();
        s.add(fn);
        docListeners.set(t, s);
      },
      removeEventListener: (t: string, fn: () => void) => {
        docListeners.get(t)?.delete(fn);
      },
    };
    bodyNode.ownerDocument = doc;
    const win = {
      document: doc,
      Node: MiniNode,
      Element: MiniNode,
      HTMLElement: MiniNode,
      HTMLIFrameElement: MiniNode,
      dispatchEvent: (ev: MiniEvent) => {
        if (ev.type === "cricket_scoring_broadcast_event") {
          dispatchedBroadcastEvents.push(ev.detail);
        }
        return true;
      },
      CustomEvent: MiniEvent,
    };
    Object.assign(globalThis, {
      window: win,
      document: doc,
      Node: MiniNode,
      Element: MiniNode,
      HTMLElement: MiniNode,
      HTMLIFrameElement: MiniNode,
      CustomEvent: MiniEvent,
      EventSource: MockEventSource,
      IS_REACT_ACT_ENVIRONMENT: true,
    });

    qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    qc.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("assigns distinct match-specific keys while preserving shared tournament keys", () => {
    expect(scoringLiveQueryKey(10, 101)).toEqual(["scoring-live", 10, 101]);
    expect(scoringLiveQueryKey(10, 202)).toEqual(["scoring-live", 10, 202]);
    expect(scoringLiveQueryKey(10)).toEqual(["scoring-live", 10]);

    expect(scoringMatchQueryKey(10, 101)).not.toEqual(scoringMatchQueryKey(10, 202));
    expect(scoringScorecardQueryKey(10, 101)).toEqual(["scoring-scorecard", 10, 101]);
    expect(scoringScorecardQueryKey(10, 202)).toEqual(["scoring-scorecard", 10, 202]);
    expect(scoringEventsQueryKey(10, 101)).toEqual(["scoring-events", 10, 101]);
    expect(scoringEventsQueryKey(10, 202)).toEqual(["scoring-events", 10, 202]);

    expect(scoringStandingsQueryKey(10)).toEqual(["scoring-standings", 10]);
    expect(scoringMatchesQueryKey(10)).toEqual(["scoring-matches", 10]);
  });

  it("preferNewerLiveDisplay and shareNewerMatchDetail prevent cross-match overwrite", () => {
    const cachedA = makeLive(101, 40, 8);
    const incomingB = makeLive(202, 95, 12);
    expect(preferNewerLiveDisplay(cachedA, incomingB, 101)).toBe(cachedA);

    const detailA = makeDetail(101, 40, 8);
    const detailB = makeDetail(202, 95, 12);
    expect(shareNewerMatchDetail(detailA, detailB, 101)).toBe(detailA);
    expect(shareNewerMatchDetail(detailA, detailB)).toBe(detailA);
  });

  it("isolates simultaneous match streams, per-match sequences, duplicate notifications, oversized invalidations, reconnects, and terminal cleanup", async () => {
    const container = document.createElement("div");
    root = createRoot(container as unknown as HTMLElement);

    // Seed initial caches for Match 101 and Match 202
    qc.setQueryData(scoringMatchQueryKey(10, 101), makeDetail(101, 10, 2));
    qc.setQueryData(scoringMatchQueryKey(10, 202), makeDetail(202, 5, 1));
    qc.setQueryData(scoringLiveQueryKey(10, 101), makeLive(101, 10, 2));
    qc.setQueryData(scoringLiveQueryKey(10, 202), makeLive(202, 5, 1));

    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    function DualMatchHarness() {
      useScoringSocket(10, true, { matchId: 101 });
      useScoringSocket(10, true, { matchId: 202 });
      return React.createElement("div");
    }

    await act(async () => {
      root!.render(
        React.createElement(QueryClientProvider, { client: qc }, React.createElement(DualMatchHarness)),
      );
    });

    expect(MockEventSource.instances).toHaveLength(2);
    const esA = MockEventSource.instances.find((i) => i.url.includes("matchId=101"))!;
    const esB = MockEventSource.instances.find((i) => i.url.includes("matchId=202"))!;
    expect(esA).toBeDefined();
    expect(esB).toBeDefined();

    // 1. Update Match 101 up to seq 15 with SIX broadcast -> Match 202 must remain untouched
    await act(async () => {
      esA.emit(
        "scoring_state",
        {
          type: "scoring_state",
          matchId: 101,
          sequence: 15,
          ...makeLive(101, 66, 15),
          broadcastEvent: { id: "evt-a-15", type: "cricket_six", sequence: 15 },
        },
        "15",
      );
    });

    expect(qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(10, 101))?.state?.lastSequence).toBe(15);
    expect(qc.getQueryData<ScoringMatchDetail>(scoringMatchQueryKey(10, 101))?.lastSequence).toBe(15);
    // Match 202 remained completely untouched at seq 1
    expect(qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(10, 202))?.state?.lastSequence).toBe(1);
    expect(qc.getQueryData<ScoringMatchDetail>(scoringMatchQueryKey(10, 202))?.lastSequence).toBe(1);
    expect(dispatchedBroadcastEvents).toHaveLength(1);

    // 2. Match 202 emits seq 2 (< Match 101's seq 15!) -> MUST NOT be dropped or blocked by Match 101!
    // Also inject Match 202 event mistakenly onto esA to verify scoped socket drops foreign frames.
    await act(async () => {
      esA.emit(
        "scoring_state",
        {
          type: "scoring_state",
          matchId: 202,
          sequence: 99,
          ...makeLive(202, 999, 99),
        },
        "99",
      );
      esB.emit(
        "scoring_state",
        {
          type: "scoring_state",
          matchId: 202,
          sequence: 2,
          ...makeLive(202, 11, 2),
          broadcastEvent: { id: "evt-b-2", type: "cricket_four", sequence: 2 },
        },
        "2",
      );
    });

    expect(qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(10, 101))?.state?.lastSequence).toBe(15);
    expect(qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(10, 202))?.state?.lastSequence).toBe(2);
    expect(dispatchedBroadcastEvents).toHaveLength(2);

    // 3. Duplicate notification for Match 202 seq 2 -> must NOT duplicate score or broadcast event
    await act(async () => {
      esB.emit(
        "scoring_state",
        {
          type: "scoring_state",
          matchId: 202,
          sequence: 2,
          ...makeLive(202, 11, 2),
          broadcastEvent: { id: "evt-b-2", type: "cricket_four", sequence: 2 },
        },
        "2",
      );
    });
    expect(dispatchedBroadcastEvents).toHaveLength(2);

    // 4. Oversized notification on Match 101 invalidates ONLY Match 101 queries
    invalidateSpy.mockClear();
    await act(async () => {
      esA.emit(
        "scoring_state",
        {
          type: "scoring_state",
          matchId: 101,
          sequence: 16,
          isOversized: true,
          state: { matchId: 101, lastSequence: 16 },
        },
        "16",
      );
    });
    const invalidatedKeys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(invalidatedKeys).toContain(JSON.stringify(["scoring-live", 10, 101]));
    expect(invalidatedKeys).toContain(JSON.stringify(["scoring-match", 10, 101]));
    expect(invalidatedKeys).toContain(JSON.stringify(["scoring-scorecard", 10, 101]));
    expect(invalidatedKeys).toContain(JSON.stringify(["scoring-events", 10, 101]));
    expect(invalidatedKeys.some((k) => k.includes(",202]"))).toBe(false);

    // 5. Completion / abandonment updates Match 101 status cleanly, invalidates tournament standings/matches & clears live leakage
    invalidateSpy.mockClear();
    await act(async () => {
      esA.emit(
        "scoring_state",
        {
          type: "scoring_state",
          matchId: 101,
          sequence: 17,
          ...makeLive(101, 70, 17, "abandoned"),
        },
        "17",
      );
    });
    expect(qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(10, 101))?.match?.status).toBe("abandoned");
    expect(qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(10, 202))?.match?.status).toBe("live");
    const postTerminalInvalidations = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(postTerminalInvalidations).toContain(JSON.stringify(scoringStandingsQueryKey(10)));
    expect(postTerminalInvalidations).toContain(JSON.stringify(scoringMatchesQueryKey(10)));

    // 6. Reconnect after visibilitychange uses per-match lastProcessedSequence without cross-match collision
    await act(async () => {
      docListeners.get("visibilitychange")?.forEach((fn) => fn());
    });
    const latestA = MockEventSource.instances.filter((i) => i.url.includes("matchId=101")).at(-1)!;
    const latestB = MockEventSource.instances.filter((i) => i.url.includes("matchId=202")).at(-1)!;
    expect(latestA.url).toContain("matchId=101");
    expect(latestA.url).toContain("lastEventId=17");
    expect(latestB.url).toContain("matchId=202");
    expect(latestB.url).toContain("lastEventId=2");
  });

  it("provides independent match-isolated inline live scorelines across simultaneous live matches", async () => {
    const teams = [
      { id: 1, name: "Tigers", shortCode: "TIG" },
      { id: 2, name: "Lions", shortCode: "LIO" },
      { id: 3, name: "Eagles", shortCode: "EGL" },
      { id: 4, name: "Hawks", shortCode: "HWK" },
    ];
    const matchA = { id: 101, homeTeamId: 1, awayTeamId: 2 };
    const matchB = { id: 202, homeTeamId: 3, awayTeamId: 4 };

    // Mismatched display returns null rather than bleeding Match B's score into Match A
    expect(formatLiveMatchScoreline(makeLive(202, 88, 12), matchA, teams)).toBeNull();

    // Seed independent caches and verify useLiveScorelinesByMatch isolates both simultaneous matches
    qc.setQueryData(scoringLiveQueryKey(10, 101), makeLive(101, 45, 8));
    qc.setQueryData(scoringLiveQueryKey(10, 202), makeLive(202, 88, 12));

    const container = document.createElement("div");
    root = createRoot(container as unknown as HTMLElement);
    let capturedMap: Map<number, string> = new Map();
    const liveMatches = [matchA, matchB];

    function MultiLiveFanHarness() {
      capturedMap = useLiveScorelinesByMatch(10, liveMatches, teams, false);
      return React.createElement("div");
    }

    await act(async () => {
      root!.render(
        React.createElement(QueryClientProvider, { client: qc }, React.createElement(MultiLiveFanHarness)),
      );
    });

    expect(capturedMap.get(101)).toBe("45/0 (0.0)");
    expect(capturedMap.get(202)).toBe("88/0 (0.0)");
  });
});
