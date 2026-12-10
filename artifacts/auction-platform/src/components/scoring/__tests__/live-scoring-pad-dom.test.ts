import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createInitialCricketState, CricketEventType, type CricketScoreboardState } from "@workspace/scoring-core";
import { LiveScoringPad } from "@/components/scoring/live-scoring-pad";
import { resolveCricketPadLifecycle } from "@/lib/scoring-match-logic";
import type { CricketScorerPlayer, CricketScorerTeam } from "@/lib/scoring-squad";
import type { ScoringMatchRulesJson } from "@/lib/scoring-api";

/**
 * Lightweight in-memory DOM shim sufficient for React 19 `react-dom/client`
 * (`createRoot`) and `LiveScoringPad` DOM mounting, prop updates, and button clicks
 * in Vitest's `node` environment without external DOM packages.
 */
class MiniEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  target: unknown = null;
  currentTarget: unknown = null;
  propagationStopped = false;

  constructor(type: string, init?: { bubbles?: boolean; cancelable?: boolean }) {
    this.type = type;
    this.bubbles = Boolean(init?.bubbles);
    this.cancelable = Boolean(init?.cancelable);
  }

  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }

  stopPropagation() {
    this.propagationStopped = true;
  }
}

class MiniNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: MiniDocument | null;
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  nodeValue: string | null = null;
  private listeners = new Map<string, Set<(ev: MiniEvent) => void>>();

  constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument | null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): MiniNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  get parentElement(): MiniElement | null {
    return this.parentNode instanceof MiniElement ? this.parentNode : null;
  }

  get isConnected(): boolean {
    let cur: MiniNode | null = this;
    while (cur) {
      if (cur === this.ownerDocument) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) return this.nodeValue ?? "";
    return this.childNodes.map((c) => c.textContent).join("");
  }

  set textContent(val: string) {
    if (this.nodeType === 3 || this.nodeType === 8) {
      this.nodeValue = String(val ?? "");
      return;
    }
    for (const child of this.childNodes) {
      child.parentNode = null;
    }
    this.childNodes = [];
    if (val) {
      this.appendChild(this.ownerDocument!.createTextNode(String(val)));
    }
  }

  appendChild<T extends MiniNode>(node: T): T {
    if (node.nodeType === 11) {
      const items = [...node.childNodes];
      for (const item of items) this.appendChild(item);
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }

  insertBefore<T extends MiniNode>(node: T, refNode: MiniNode | null): T {
    if (!refNode) return this.appendChild(node);
    if (node.nodeType === 11) {
      const items = [...node.childNodes];
      for (const item of items) this.insertBefore(item, refNode);
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    const idx = this.childNodes.indexOf(refNode);
    if (idx === -1) return this.appendChild(node);
    node.parentNode = this;
    this.childNodes.splice(idx, 0, node);
    return node;
  }

  removeChild<T extends MiniNode>(node: T): T {
    const idx = this.childNodes.indexOf(node);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }

  addEventListener(type: string, cb: (ev: MiniEvent) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
  }

  removeEventListener(type: string, cb: (ev: MiniEvent) => void) {
    this.listeners.get(type)?.delete(cb);
  }

  dispatchEvent(ev: MiniEvent): boolean {
    if (!ev.target) ev.target = this;
    let cur: MiniNode | null = this;
    while (cur) {
      ev.currentTarget = cur;
      const cbs = cur.listeners.get(ev.type);
      if (cbs) {
        for (const cb of [...cbs]) {
          cb(ev);
        }
      }
      if (!ev.bubbles || ev.propagationStopped) break;
      cur = cur.parentNode;
    }
    return !ev.defaultPrevented;
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  attributesMap = new Map<string, string>();
  style: Record<string, string> = {};
  disabled = false;
  type = "";
  value = "";
  classList = {
    contains: (token: string) => this.className.split(/\s+/).includes(token),
    add: (...tokens: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const t of tokens) set.add(t);
      this.className = [...set].join(" ");
    },
    remove: (...tokens: string[]) => {
      const drop = new Set(tokens);
      this.className = this.className
        .split(/\s+/)
        .filter((t) => t && !drop.has(t))
        .join(" ");
    },
    toggle: (token: string) => {
      if (this.classList.contains(token)) this.classList.remove(token);
      else this.classList.add(token);
    },
  };

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  get className(): string {
    return this.attributesMap.get("class") ?? "";
  }

  set className(val: string) {
    this.attributesMap.set("class", val);
  }

  setAttribute(name: string, value: string) {
    const val = String(value);
    this.attributesMap.set(name, val);
    if (name === "disabled") this.disabled = true;
    if (name === "type") this.type = val;
  }

  getAttribute(name: string): string | null {
    return this.attributesMap.get(name) ?? null;
  }

  removeAttribute(name: string) {
    this.attributesMap.delete(name);
    if (name === "disabled") this.disabled = false;
  }

  hasAttribute(name: string): boolean {
    return this.attributesMap.has(name);
  }

  get children(): MiniElement[] {
    return this.childNodes.filter((c): c is MiniElement => c instanceof MiniElement);
  }

  querySelectorAll(selector: string): MiniElement[] {
    const tag = selector.toUpperCase();
    const out: MiniElement[] = [];
    const walk = (el: MiniNode) => {
      for (const child of el.childNodes) {
        if (child instanceof MiniElement) {
          if (child.tagName === tag) out.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }

  focus() {}
  blur() {}

  click() {
    if (this.disabled) return;
    this.dispatchEvent(new MiniEvent("click", { bubbles: true, cancelable: true }));
  }
}

class MiniDocument extends MiniNode {
  documentElement: MiniElement;
  head: MiniElement;
  body: MiniElement;
  defaultView: unknown;
  activeElement: MiniElement | null = null;

  constructor(defaultView: unknown) {
    super(9, "#document", null);
    this.ownerDocument = this;
    this.defaultView = defaultView;
    this.documentElement = new MiniElement("html", this);
    this.head = new MiniElement("head", this);
    this.body = new MiniElement("body", this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string) {
    return new MiniElement(tag, this);
  }

  createElementNS(ns: string, tag: string) {
    const el = new MiniElement(tag, this);
    el.namespaceURI = ns;
    return el;
  }

  createTextNode(text: string) {
    const node = new MiniNode(3, "#text", this);
    node.nodeValue = String(text ?? "");
    return node;
  }

  createComment(text: string) {
    const node = new MiniNode(8, "#comment", this);
    node.nodeValue = String(text ?? "");
    return node;
  }

  createDocumentFragment() {
    return new MiniNode(11, "#document-fragment", this);
  }

  querySelector(_selector: string): MiniElement | null {
    return null;
  }

  getElementById(_id: string): MiniElement | null {
    return null;
  }
}

const TEAMS: CricketScorerTeam[] = [
  { id: 1, name: "Royal Riders", shortCode: "RR", color: "#e11d48" },
  { id: 2, name: "Mumbai Icons", shortCode: "MI", color: "#2563eb" },
];

const PLAYERS: CricketScorerPlayer[] = [
  { id: 101, name: "Virat Sharma", teamId: 1, role: "Batsman" },
  { id: 102, name: "Rohit Verma", teamId: 1, role: "Batsman" },
  { id: 103, name: "KL Rahul", teamId: 1, role: "Wicket Keeper" },
  { id: 201, name: "Jasprit Bumrah", teamId: 2, role: "Bowler" },
  { id: 202, name: "Hardik Pandya", teamId: 2, role: "All Rounder" },
];

const RULES: ScoringMatchRulesJson = {
  oversLimit: 10,
  ballsPerOver: 6,
  maxWickets: 10,
  superBallEnabled: false,
  superOverEnabled: true,
  lbwEnabled: true,
  legByeEnabled: true,
  freeHitEnabled: true,
};

function makeLiveState(overrides?: Partial<CricketScoreboardState>): CricketScoreboardState {
  const base = createInitialCricketState({
    matchId: 58,
    tournamentId: 25,
    homeTeamId: 1,
    awayTeamId: 2,
    oversLimit: 10,
    ballsPerOver: 6,
    maxWickets: 10,
  });

  return {
    ...base,
    matchStatus: "live",
    tossWinnerTeamId: 1,
    electedTo: "bat",
    battingTeamId: 1,
    bowlingTeamId: 2,
    currentInnings: 1,
    strikerId: 101,
    nonStrikerId: 102,
    bowlerId: 201,
    lastSequence: 5,
    lineups: {
      1: [101, 102, 103],
      2: [201, 202],
    },
    innings: [
      {
        innings: 1,
        kind: "regulation",
        battingTeamId: 1,
        bowlingTeamId: 2,
        runs: 36,
        wickets: 0,
        over: 3,
        ball: 2,
        oversLimit: 10,
        extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
        phase: "in_progress",
      },
    ],
    ...overrides,
  };
}

describe("LiveScoringPad real React DOM smoke test", () => {
  const savedGlobals: Record<string, unknown> = {};
  let container: MiniElement;
  let root: Root | null = null;

  beforeEach(() => {
    const keys = [
      "window",
      "document",
      "Node",
      "Element",
      "HTMLElement",
      "HTMLIFrameElement",
      "HTMLInputElement",
      "HTMLButtonElement",
      "HTMLTextAreaElement",
      "HTMLSelectElement",
      "SVGElement",
      "Event",
      "CustomEvent",
      "IS_REACT_ACT_ENVIRONMENT",
    ] as const;
    for (const k of keys) {
      savedGlobals[k] = (globalThis as Record<string, unknown>)[k];
    }

    const loc = {
      pathname: "/cricket/58/score",
      search: "?tid=25",
      origin: "http://localhost",
      href: "http://localhost/cricket/58/score?tid=25",
    };
    const win: Record<string, unknown> = {
      location: loc,
      Node: MiniNode,
      Element: MiniElement,
      HTMLElement: MiniElement,
      HTMLIFrameElement: MiniElement,
      HTMLInputElement: MiniElement,
      HTMLButtonElement: MiniElement,
      HTMLTextAreaElement: MiniElement,
      HTMLSelectElement: MiniElement,
      SVGElement: MiniElement,
      Event: MiniEvent,
      CustomEvent: MiniEvent,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      matchMedia: () => ({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    };
    const doc = new MiniDocument(win);
    win.document = doc;

    Object.assign(globalThis, {
      window: win,
      document: doc,
      Node: MiniNode,
      Element: MiniElement,
      HTMLElement: MiniElement,
      HTMLIFrameElement: MiniElement,
      HTMLInputElement: MiniElement,
      HTMLButtonElement: MiniElement,
      HTMLTextAreaElement: MiniElement,
      HTMLSelectElement: MiniElement,
      SVGElement: MiniElement,
      Event: MiniEvent,
      CustomEvent: MiniEvent,
      IS_REACT_ACT_ENVIRONMENT: true,
    });

    container = doc.createElement("div");
    doc.body.appendChild(container);
    root = createRoot(container as unknown as HTMLElement);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    for (const [k, v] of Object.entries(savedGlobals)) {
      if (v === undefined) {
        delete (globalThis as Record<string, unknown>)[k];
      } else {
        (globalThis as Record<string, unknown>)[k] = v;
      }
    }
  });

  function renderPad(props: Partial<React.ComponentProps<typeof LiveScoringPad>>) {
    const element = React.createElement(LiveScoringPad, {
      state: makeLiveState(),
      teams: TEAMS,
      players: PLAYERS,
      rules: RULES,
      bowlerId: 201,
      busy: false,
      onBall: async () => {},
      onEvent: async () => {},
      onUndo: async () => {},
      onInningsEnd: async () => {},
      onMatchComplete: async () => {},
      onBowlerChange: () => {},
      onNewBatsman: () => {},
      pendingNewBatsman: false,
      localStrikerId: 101,
      localNonStrikerId: 102,
      initialBatterRuns: { 101: 24, 102: 12 },
      ...props,
    });
    return act(async () => {
      root!.render(element);
    });
  }

  it("mounts without ReferenceError and initializes striker runs from initialBatterRuns", async () => {
    await renderPad({});

    const text = container.textContent;
    expect(text).toContain("Virat Sharma");
    expect(text).toContain("24r");
    expect(text).toContain("36/0");
    expect(text).toContain("3.2");
  });

  it("mounts cleanly when initialBatterRuns is omitted", async () => {
    await renderPad({ initialBatterRuns: undefined });

    const text = container.textContent;
    expect(text).toContain("Virat Sharma");
    expect(text).not.toContain("undefinedr");
  });

  it("preserves scored runs when state.lastSequence advances with stale initialBatterRuns and merges newer authoritative runs", async () => {
    const onBall = vi.fn(async () => {});
    const state1 = makeLiveState({ lastSequence: 5 });

    await renderPad({
      state: state1,
      initialBatterRuns: { 101: 24, 102: 12 },
      onBall,
    });
    expect(container.textContent).toContain("24r");

    // Click the "4" run button
    const fourBtn = container
      .querySelectorAll("button")
      .find((b) => b.textContent.trim().toLowerCase() === "4four" || b.textContent.trim() === "4");
    expect(fourBtn).toBeDefined();

    await act(async () => {
      fourBtn!.click();
      await Promise.resolve();
    });
    expect(onBall).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("28r");

    // Advance state.lastSequence BEFORE scorecard query refreshes (initialBatterRuns still 24)
    const state2 = makeLiveState({
      lastSequence: 6,
      innings: [
        {
          ...state1.innings[0]!,
          runs: 40,
          over: 3,
          ball: 3,
        },
      ],
    });
    await renderPad({
      state: state2,
      initialBatterRuns: { 101: 24, 102: 12 },
      onBall,
    });
    expect(container.textContent).toContain("28r");

    // Even if a fresh object ref with lower stale runs arrives without a rollback, 28r is preserved
    await renderPad({
      state: state2,
      initialBatterRuns: { 101: 20, 102: 12 },
      onBall,
    });
    expect(container.textContent).toContain("28r");

    // Newer authoritative runs (> 28) update cleanly
    await renderPad({
      state: state2,
      initialBatterRuns: { 101: 31, 102: 12 },
      onBall,
    });
    expect(container.textContent).toContain("31r");
  });

  it("reconciles downward when an undo rollback reduces innings runs and scorecard refreshes", async () => {
    const state1 = makeLiveState({
      lastSequence: 6,
      innings: [
        {
          ...makeLiveState().innings[0]!,
          runs: 40,
          over: 3,
          ball: 3,
        },
      ],
    });
    await renderPad({
      state: state1,
      initialBatterRuns: { 101: 28, 102: 12 },
    });
    expect(container.textContent).toContain("28r");

    // Simulate Undo event where lastSequence increments to 7 and innings.runs drops 40 -> 36
    const rolledBackState = makeLiveState({
      lastSequence: 7,
      innings: [
        {
          ...makeLiveState().innings[0]!,
          runs: 36,
          over: 3,
          ball: 2,
        },
      ],
    });
    await renderPad({
      state: rolledBackState,
      initialBatterRuns: { 101: 28, 102: 12 },
    });

    // Now authoritative scorecard refreshes after undo to 24 runs
    await renderPad({
      state: rolledBackState,
      initialBatterRuns: { 101: 24, 102: 12 },
    });
    expect(container.textContent).toContain("24r");
    expect(container.textContent).not.toContain("28r");
  });

  it("renders innings-break screen on Super Over innings 3 completion and starts innings 4 chase", async () => {
    const onInningsEnd = vi.fn(async () => {});
    const onEvent = vi.fn(async () => {});
    const so3Done = makeLiveState({
      currentInnings: 3,
      oversLimit: 1,
      maxWickets: 2,
      target: null,
      innings: [
        {
          innings: 1,
          kind: "regulation",
          battingTeamId: 1,
          bowlingTeamId: 2,
          runs: 100,
          wickets: 5,
          over: 10,
          ball: 0,
          oversLimit: 10,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "completed",
        },
        {
          innings: 2,
          kind: "regulation",
          battingTeamId: 2,
          bowlingTeamId: 1,
          runs: 100,
          wickets: 6,
          over: 10,
          ball: 0,
          oversLimit: 10,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "completed",
        },
        {
          innings: 3,
          kind: "super_over",
          battingTeamId: 2,
          bowlingTeamId: 1,
          runs: 12,
          wickets: 1,
          over: 1,
          ball: 0,
          oversLimit: 1,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "in_progress",
        },
      ],
    });

    await renderPad({ state: so3Done, onInningsEnd, onEvent });

    expect(container.textContent).toContain("Super Over 1");
    expect(container.textContent).toContain("Target for Super Over Chase");
    expect(container.textContent).toContain("13 runs");
    expect(container.textContent).not.toContain("Complete Match Now");

    const startChaseBtn = container
      .querySelectorAll("button")
      .find((b) => b.textContent.includes("Start Super Over Chase"));
    expect(startChaseBtn).toBeDefined();

    await act(async () => {
      startChaseBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onInningsEnd).toHaveBeenCalledWith(
      expect.objectContaining({ innings: 3, runs: 12, wickets: 1 }),
    );
    expect(onEvent).toHaveBeenCalledWith(CricketEventType.SUPER_OVER_STARTED, {
      innings: 4,
      battingTeamId: 1,
      bowlingTeamId: 2,
      oversLimit: 1,
    });
  });

  it("blocks match completion when Super Over pair is tied and offers Start Super Over 2", async () => {
    const onInningsEnd = vi.fn(async () => {});
    const onEvent = vi.fn(async () => {});
    const onMatchComplete = vi.fn(async () => {});
    const so4Tie = makeLiveState({
      currentInnings: 4,
      oversLimit: 1,
      maxWickets: 2,
      target: 13,
      innings: [
        {
          innings: 1,
          kind: "regulation",
          battingTeamId: 1,
          bowlingTeamId: 2,
          runs: 100,
          wickets: 5,
          over: 10,
          ball: 0,
          oversLimit: 10,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "completed",
        },
        {
          innings: 2,
          kind: "regulation",
          battingTeamId: 2,
          bowlingTeamId: 1,
          runs: 100,
          wickets: 6,
          over: 10,
          ball: 0,
          oversLimit: 10,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "completed",
        },
        {
          innings: 3,
          kind: "super_over",
          battingTeamId: 2,
          bowlingTeamId: 1,
          runs: 12,
          wickets: 1,
          over: 1,
          ball: 0,
          oversLimit: 1,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "completed",
        },
        {
          innings: 4,
          kind: "super_over",
          battingTeamId: 1,
          bowlingTeamId: 2,
          runs: 12,
          wickets: 1,
          over: 1,
          ball: 0,
          oversLimit: 1,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          phase: "in_progress",
        },
      ],
    });

    await renderPad({ state: so4Tie, onInningsEnd, onEvent, onMatchComplete });

    const completeBtn = container
      .querySelectorAll("button")
      .find((b) => b.textContent.includes("Super Over Tied"));
    expect(completeBtn?.disabled).toBe(true);

    const nextSoBtn = container
      .querySelectorAll("button")
      .find((b) => b.textContent.includes("Start Super Over 2"));
    expect(nextSoBtn).toBeDefined();

    await act(async () => {
      nextSoBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onInningsEnd).toHaveBeenCalledWith(
      expect.objectContaining({ innings: 4, runs: 12, wickets: 1 }),
    );
    expect(onEvent).toHaveBeenCalledWith(CricketEventType.SUPER_OVER_STARTED, {
      innings: 5,
      battingTeamId: 1,
      bowlingTeamId: 2,
      oversLimit: 1,
    });
    expect(onMatchComplete).not.toHaveBeenCalled();
  });
});

describe("resolveCricketPadLifecycle UI selectors", () => {
  it("distinguishes odd innings breaks (1, 3, 5) from even match-complete / Super Over tie states (2, 4, 6)", () => {
    const mkInn = (
      innings: number,
      battingTeamId: number,
      bowlingTeamId: number,
      runs: number,
      over: number,
      oversLimit: number,
      phase: "in_progress" | "completed" = "in_progress",
      kind: "regulation" | "super_over" = "regulation",
    ) => ({
      innings,
      kind,
      battingTeamId,
      bowlingTeamId,
      runs,
      wickets: 0,
      over,
      ball: 0,
      oversLimit,
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
      phase,
    });

    // Regulation innings 1 overs complete -> innings break, NOT match complete
    const reg1Done = makeLiveState({
      currentInnings: 1,
      oversLimit: 10,
      innings: [mkInn(1, 1, 2, 100, 10, 10, "in_progress", "regulation")],
    });
    expect(resolveCricketPadLifecycle(reg1Done)).toMatchObject({
      isFirstHalfInningsFinished: true,
      isSecondHalfInningsFinished: false,
      isMatchCompleteState: false,
      isSuperOver: false,
    });

    // Super Over innings 3 overs complete -> innings break, NOT match complete
    const so3Done = makeLiveState({
      currentInnings: 3,
      oversLimit: 1,
      maxWickets: 2,
      target: null,
      innings: [
        mkInn(1, 1, 2, 100, 10, 10, "completed", "regulation"),
        mkInn(2, 2, 1, 100, 10, 10, "completed", "regulation"),
        mkInn(3, 2, 1, 11, 1, 1, "in_progress", "super_over"),
      ],
    });
    expect(resolveCricketPadLifecycle(so3Done)).toMatchObject({
      isFirstHalfInningsFinished: true,
      isSecondHalfInningsFinished: false,
      isMatchCompleteState: false,
      isSuperOver: true,
      isSuperOverTie: false,
      superOverPair: 1,
    });

    // Super Over innings 4 chase target reached -> match complete, NOT tied
    const so4Win = makeLiveState({
      currentInnings: 4,
      oversLimit: 1,
      maxWickets: 2,
      target: 12,
      innings: [
        mkInn(1, 1, 2, 100, 10, 10, "completed", "regulation"),
        mkInn(2, 2, 1, 100, 10, 10, "completed", "regulation"),
        mkInn(3, 2, 1, 11, 1, 1, "completed", "super_over"),
        mkInn(4, 1, 2, 12, 0, 1, "in_progress", "super_over"),
      ],
    });
    expect(resolveCricketPadLifecycle(so4Win)).toMatchObject({
      isFirstHalfInningsFinished: false,
      isSecondHalfInningsFinished: true,
      isTargetReached: true,
      isMatchCompleteState: true,
      isSuperOver: true,
      isSuperOverTie: false,
      superOverPair: 1,
    });

    // Super Over innings 4 overs complete tied -> match-complete screen shows tied Super Over guard
    const so4Tie = makeLiveState({
      currentInnings: 4,
      oversLimit: 1,
      maxWickets: 2,
      target: 12,
      innings: [
        mkInn(1, 1, 2, 100, 10, 10, "completed", "regulation"),
        mkInn(2, 2, 1, 100, 10, 10, "completed", "regulation"),
        mkInn(3, 2, 1, 11, 1, 1, "completed", "super_over"),
        mkInn(4, 1, 2, 11, 1, 1, "in_progress", "super_over"),
      ],
    });
    expect(resolveCricketPadLifecycle(so4Tie)).toMatchObject({
      isFirstHalfInningsFinished: false,
      isSecondHalfInningsFinished: true,
      isTargetReached: false,
      isMatchCompleteState: true,
      isSuperOver: true,
      isSuperOverTie: true,
      superOverPair: 1,
    });

    // Second Super Over innings 5 overs complete -> innings break, NOT match complete
    const so5Done = makeLiveState({
      currentInnings: 5,
      oversLimit: 1,
      maxWickets: 2,
      target: null,
      innings: [
        mkInn(1, 1, 2, 100, 10, 10, "completed", "regulation"),
        mkInn(2, 2, 1, 100, 10, 10, "completed", "regulation"),
        mkInn(3, 2, 1, 11, 1, 1, "completed", "super_over"),
        mkInn(4, 1, 2, 11, 1, 1, "completed", "super_over"),
        mkInn(5, 1, 2, 8, 1, 1, "in_progress", "super_over"),
      ],
    });
    expect(resolveCricketPadLifecycle(so5Done)).toMatchObject({
      isFirstHalfInningsFinished: true,
      isSecondHalfInningsFinished: false,
      isMatchCompleteState: false,
      isSuperOver: true,
      superOverPair: 2,
    });
  });
});
