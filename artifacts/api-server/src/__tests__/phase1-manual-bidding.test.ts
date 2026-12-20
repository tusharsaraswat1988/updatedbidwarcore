import { vi, describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import type { Request } from "express";

const TOURNAMENT_ID = 305;
const ORGANIZER_ID = 88;

type MockSession = Record<string, any>;
type MockEntry = Record<string, any>;

let activeSession: MockSession;
let mockTournament: Record<string, any>;
let mockTeams: Record<string, any>[];
let mockPlayers: Record<string, any>[];
let mockBids: Record<string, any>[];
let mockManualEntries: MockEntry[];
let mockCategories: Record<string, any>[];

const {
  mockEmitAuctionStateEvent,
  mockEmitManualBidEvent,
  mockEmitSoldEvent,
  tournamentsTableMock,
  playersTableMock,
  teamsTableMock,
  bidsTableMock,
  purseBoostersTableMock,
  auctionSessionsTableMock,
  auctionManualBidEntriesTableMock,
  categoriesTableMock,
} = vi.hoisted(() => ({
  mockEmitAuctionStateEvent: vi.fn(async (_tid: number, state: any) => ({
    ...state,
    serverTimeMs: Date.now(),
    eventVersion: state.revision ?? 1,
  })),
  mockEmitManualBidEvent: vi.fn(async (_tid: number, delta: any) => delta.revision ?? 1),
  mockEmitSoldEvent: vi.fn().mockResolvedValue(undefined),
  tournamentsTableMock: {
    id: "tournaments.id",
    organizerId: "tournaments.organizerId",
    minBid: "tournaments.minBid",
  },
  playersTableMock: {
    id: "players.id",
    tournamentId: "players.tournamentId",
    status: "players.status",
    teamId: "players.teamId",
    categoryId: "players.categoryId",
    basePrice: "players.basePrice",
  },
  teamsTableMock: { id: "teams.id", tournamentId: "teams.tournamentId" },
  bidsTableMock: {
    id: "bids.id",
    tournamentId: "bids.tournamentId",
    playerId: "bids.playerId",
    timestamp: "bids.timestamp",
  },
  purseBoostersTableMock: { id: "pb.id", tournamentId: "pb.tournamentId", status: "pb.status" },
  auctionSessionsTableMock: {
    id: "as.id",
    tournamentId: "as.tournamentId",
    currentPlayerId: "as.currentPlayerId",
    currentBidTeamId: "as.currentBidTeamId",
    manualBiddingStage: "as.manualBiddingStage",
    manualBidRoundId: "as.manualBidRoundId",
    revision: "as.revision",
  },
  auctionManualBidEntriesTableMock: {
    id: "ambe.id",
    tournamentId: "ambe.tournamentId",
    playerId: "ambe.playerId",
    roundId: "ambe.roundId",
    sequenceNo: "ambe.sequenceNo",
    clientRequestId: "ambe.clientRequestId",
    action: "ambe.action",
    amount: "ambe.amount",
  },
  categoriesTableMock: {
    id: "cat.id",
    bidTiers: "cat.bidTiers",
    bidIncrement: "cat.bidIncrement",
    maxPlayers: "cat.maxPlayers",
    name: "cat.name",
    minBid: "cat.minBid",
  },
}));

function extractSqlHints(node: any, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
    out.push(String(node));
    return out;
  }
  if (typeof node !== "object") return out;
  if (typeof node.value === "string" || typeof node.value === "number" || typeof node.value === "boolean") {
    out.push(String(node.value));
  }
  if (Array.isArray(node.value)) node.value.forEach((v: any) => out.push(String(v)));
  if (Array.isArray(node.queryChunks)) {
    for (const chunk of node.queryChunks) {
      if (typeof chunk === "string" || typeof chunk === "number" || typeof chunk === "boolean") {
        out.push(String(chunk));
      } else if (chunk && typeof chunk === "object") {
        if ("name" in chunk && typeof chunk.name === "string") out.push(chunk.name);
        extractSqlHints(chunk, out);
      }
    }
  }
  return out;
}

function makeSelectBuilder() {
  let table: any = null;
  let whereNode: any = null;
  let limitVal: number | null = null;

  const resolveRows = () => {
    if (table === tournamentsTableMock) return [mockTournament];
    if (table === auctionSessionsTableMock) return [activeSession];
    if (table === purseBoostersTableMock) return [];
    if (table === categoriesTableMock) {
      const hints = extractSqlHints(whereNode);
      const matched = mockCategories.filter((c) => hints.includes(String(c.id)));
      return matched.length > 0 ? matched : [];
    }
    if (table === teamsTableMock) {
      const hints = extractSqlHints(whereNode).join(" ");
      const matched = mockTeams.filter((t) => hints.includes(String(t.id)) && !hints.includes("tournaments"));
      if (matched.length === 1 && !hints.includes("teams.tournamentId")) return matched;
      return mockTeams;
    }
    if (table === playersTableMock) {
      const hints = extractSqlHints(whereNode).join(" ");
      if (hints.includes("count(*)")) {
        const counts = new Map<string, number>();
        for (const p of mockPlayers) {
          counts.set(p.status, (counts.get(p.status) ?? 0) + 1);
        }
        return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
      }
      if (hints.includes("sold") && hints.includes("retained")) {
        return mockPlayers.filter((p) => p.status === "sold" || p.status === "retained");
      }
      const byId = mockPlayers.filter((p) => whereNode && extractSqlHints(whereNode).some((h) => h === String(p.id)));
      if (byId.length > 0 && hints.includes("players.id")) {
        if (hints.includes("players.status") && hints.includes("available")) {
          return byId.filter((p) => p.status === "available");
        }
        return byId;
      }
      if (hints.includes("players.status") && hints.includes("unsold")) {
        return mockPlayers.filter((p) => p.status === "unsold");
      }
      if (hints.includes("players.status") && hints.includes("available")) {
        return mockPlayers.filter((p) => p.status === "available");
      }
      return mockPlayers;
    }
    if (table === bidsTableMock) {
      const sorted = [...mockBids].sort((a, b) => b.id - a.id);
      return limitVal != null ? sorted.slice(0, limitVal) : sorted;
    }
    if (table === auctionManualBidEntriesTableMock) {
      const hints = extractSqlHints(whereNode);
      if (hints.includes("ambe.clientRequestId")) {
        return mockManualEntries.filter(
          (e) => e.tournamentId === TOURNAMENT_ID && e.clientRequestId && hints.includes(e.clientRequestId),
        );
      }
      if (hints.includes("ambe.roundId")) {
        const rows = mockManualEntries
          .filter(
            (e) =>
              e.tournamentId === TOURNAMENT_ID &&
              e.playerId === activeSession.currentPlayerId &&
              e.roundId === activeSession.manualBidRoundId,
          )
          .sort((a, b) => a.sequenceNo - b.sequenceNo);
        return limitVal != null ? rows.slice(0, limitVal) : rows;
      }
      const all = [...mockManualEntries].sort((a, b) => a.sequenceNo - b.sequenceNo);
      return limitVal != null ? all.slice(0, limitVal) : all;
    }
    return [];
  };

  const chain: any = {
    from: (t: any) => {
      table = t;
      return chain;
    },
    where: (w: any) => {
      whereNode = w;
      return chain;
    },
    orderBy: () => chain,
    groupBy: () => chain,
    limit: (n: number) => {
      limitVal = n;
      return chain;
    },
    for: () => chain,
    then: (resolve: (v: any) => void) => Promise.resolve(resolveRows()).then(resolve),
  };
  return chain;
}

function makeUpdateBuilder(table: any) {
  let updates: Record<string, any> = {};
  let whereNode: any = null;

  const apply = () => {
    const resolved: Record<string, any> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (v && typeof v === "object" && "queryChunks" in v) {
        const sqlText = extractSqlHints(v).join(" ");
        if (k === "revision" && sqlText.includes("+ 1")) {
          resolved[k] = (activeSession.revision ?? 0) + 1;
        } else if (k === "purseUsed" && sqlText.includes("GREATEST")) {
          const decMatch = extractSqlHints(v).find((s) => /^\d+$/.test(s) && Number(s) > 0);
          const dec = Number(decMatch ?? 0);
          const targetTeam = mockTeams[0];
          resolved[k] = Math.max(0, (targetTeam?.purseUsed ?? 0) - dec);
        } else if (k === "purseUsed") {
          const incMatch = extractSqlHints(v).find((s) => /^\d+$/.test(s) && Number(s) > 0);
          const inc = Number(incMatch ?? 0);
          const targetTeam = mockTeams[0];
          resolved[k] = (targetTeam?.purseUsed ?? 0) + inc;
        } else {
          resolved[k] = v;
        }
      } else {
        resolved[k] = v;
      }
    }

    if (table === auctionSessionsTableMock) {
      const hints = extractSqlHints(whereNode);
      if (hints.includes("as.manualBiddingStage") && activeSession.manualBiddingStage === null && hints.includes("bidding")) {
        return [];
      }
      if (hints.includes("as.revision")) {
        const expectedInWhere = hints.filter((h) => /^\d+$/.test(h)).map(Number);
        const revMatches = expectedInWhere.some((n) => n === (activeSession.revision ?? 0));
        if (!revMatches && expectedInWhere.length > 0) {
          return [];
        }
      }
      Object.assign(activeSession, resolved);
      return [activeSession];
    }
    if (table === playersTableMock) {
      const hints = extractSqlHints(whereNode);
      const target = mockPlayers.find((p) => hints.includes(String(p.id))) ?? mockPlayers[0];
      if (!target) return [];
      if (hints.includes("available") && target.status !== "available") {
        return [];
      }
      Object.assign(target, resolved);
      return [target];
    }
    if (table === teamsTableMock) {
      const hints = extractSqlHints(whereNode);
      const target = mockTeams.find((t) => hints.includes(String(t.id))) ?? mockTeams[0];
      if (!target) return [];
      if ("purseUsed" in updates && typeof updates.purseUsed === "object" && "queryChunks" in updates.purseUsed) {
        const sqlText = extractSqlHints(updates.purseUsed).join(" ");
        const amt = Number(extractSqlHints(updates.purseUsed).find((s) => /^\d+$/.test(s) && Number(s) > 0) ?? 0);
        target.purseUsed = sqlText.includes("GREATEST")
          ? Math.max(0, target.purseUsed - amt)
          : target.purseUsed + amt;
      } else {
        Object.assign(target, resolved);
      }
      return [target];
    }
    if (table === tournamentsTableMock) {
      Object.assign(mockTournament, resolved);
      return [mockTournament];
    }
    return [];
  };

  const chain: any = {
    set: (u: Record<string, any>) => {
      updates = u;
      return chain;
    },
    where: (w: any) => {
      whereNode = w;
      return chain;
    },
    returning: () => Promise.resolve(apply()),
    then: (resolve: (v: any) => void) => Promise.resolve(apply()).then(resolve),
  };
  return chain;
}

function makeInsertBuilder(table: any) {
  let payload: any = null;
  const commit = () => {
    const rows = Array.isArray(payload) ? payload : [payload];
    if (table === auctionManualBidEntriesTableMock) {
      const inserted: any[] = [];
      for (const r of rows) {
        const nextId = mockManualEntries.length + 1;
        const rowWithId = {
          id: nextId,
          createdAt: new Date(),
          ...r,
        };
        mockManualEntries.push(rowWithId);
        inserted.push(rowWithId);
      }
      return inserted;
    }
    if (table === bidsTableMock) {
      const inserted: any[] = [];
      for (const r of rows) {
        const rowWithId = {
          id: mockBids.length + 1,
          timestamp: new Date(),
          ...r,
        };
        mockBids.push(rowWithId);
        inserted.push(rowWithId);
      }
      return inserted;
    }
    return rows;
  };
  const chain: any = {
    values: (v: any) => {
      payload = v;
      return chain;
    },
    onConflictDoNothing: () => chain,
    returning: () => Promise.resolve(commit()),
    then: (resolve: (v: any) => void) => Promise.resolve(commit()).then(resolve),
  };
  return chain;
}

function makeDeleteBuilder(table: any) {
  let whereNode: any = null;
  const run = () => {
    if (table === bidsTableMock) {
      const hints = extractSqlHints(whereNode);
      const idToRemove = mockBids.find((b) => hints.includes(String(b.id)))?.id;
      if (idToRemove != null) {
        mockBids = mockBids.filter((b) => b.id !== idToRemove);
      } else {
        mockBids = [];
      }
    }
    if (table === auctionManualBidEntriesTableMock) {
      mockManualEntries = [];
    }
    return [];
  };
  const chain: any = {
    where: (w: any) => {
      whereNode = w;
      return chain;
    },
    then: (resolve: (v: any) => void) => Promise.resolve(run()).then(resolve),
  };
  return chain;
}

vi.mock("@workspace/db", () => ({
  db: {
    select: () => makeSelectBuilder(),
    update: (t: any) => makeUpdateBuilder(t),
    insert: (t: any) => makeInsertBuilder(t),
    delete: (t: any) => makeDeleteBuilder(t),
    transaction: async (cb: (tx: any) => Promise<any>) => {
      const snapshot = {
        session: { ...activeSession },
        players: mockPlayers.map((p) => ({ ...p })),
        teams: mockTeams.map((t) => ({ ...t })),
        bids: mockBids.map((b) => ({ ...b })),
        entries: mockManualEntries.map((e) => ({ ...e })),
      };
      const tx = {
        select: () => makeSelectBuilder(),
        update: (t: any) => makeUpdateBuilder(t),
        insert: (t: any) => makeInsertBuilder(t),
        delete: (t: any) => makeDeleteBuilder(t),
      };
      try {
        return await cb(tx);
      } catch (err) {
        activeSession = snapshot.session;
        mockPlayers = snapshot.players;
        mockTeams = snapshot.teams;
        mockBids = snapshot.bids;
        mockManualEntries = snapshot.entries;
        throw err;
      }
    },
  },
  tournamentsTable: tournamentsTableMock,
  playersTable: playersTableMock,
  teamsTable: teamsTableMock,
  bidsTable: bidsTableMock,
  purseBoostersTable: purseBoostersTableMock,
  auctionSessionsTable: auctionSessionsTableMock,
  auctionManualBidEntriesTable: auctionManualBidEntriesTableMock,
  auctionBidEventsTable: { tournamentId: {} },
  auctionPlayerEventsTable: { tournamentId: {} },
  auctionTimerEventsTable: { tournamentId: {} },
  playerSpecValuesTable: { tournamentId: {}, playerId: {} },
  categoriesTable: categoriesTableMock,
  organizersTable: { id: {} },
  ownerSessionsTable: { id: {}, tournamentId: {}, teamId: {}, expiresAt: {} },
  bidIdempotencyKeysTable: { tournamentId: {}, teamId: {}, idempotencyKey: {} },
  auctionDemoSessionsTable: { tournamentId: {} },
  smsNotificationSettingsTable: {},
}));

vi.mock("../middleware/require-organizer", () => ({
  isTournamentOrganizer: () => true,
  requireTournamentOrganizer: async () => true,
}));

vi.mock("../lib/runtime-env", () => ({
  getAdminPassword: () => "admin-secret",
  getPublicOrigin: () => "http://localhost",
  getSessionSecret: () => "test-session-secret",
  getRuntimeConfig: () => ({ isProduction: false }),
}));

vi.mock("../lib/broadcast", () => ({
  broadcastToTournament: vi.fn(),
  addSseClient: vi.fn(),
  removeSseClient: vi.fn(),
  getSseClientCount: vi.fn().mockReturnValue(0),
}));

vi.mock("../lib/auction-broadcast", () => ({
  emitAuctionStateEvent: mockEmitAuctionStateEvent,
  emitBidEvent: vi.fn(),
  emitManualBidEvent: mockEmitManualBidEvent,
  emitSoldEvent: mockEmitSoldEvent,
}));

vi.mock("../lib/audit-service", () => ({
  auditLog: vi.fn(),
}));

vi.mock("../lib/whatsapp", () => ({
  notifyPlayerSold: vi.fn(),
  notifyPlayerUnsold: vi.fn(),
  notifyPlayerReAuction: vi.fn(),
}));

vi.mock("../lib/communication/player-sold-email-service.js", () => ({
  enqueuePlayerSoldEmailAsync: vi.fn(),
}));

vi.mock("../lib/master-sports/sync", () => ({
  onAuctionPlayerSoldAsync: vi.fn(),
}));

vi.mock("../lib/google-sheets-sync-queue.js", () => ({
  scheduleGoogleSheetSync: vi.fn(),
}));

vi.mock("../lib/tournament-insights", () => ({
  invalidateTournamentInsightsCache: vi.fn(),
}));

vi.mock("../lib/player-spec-response", () => ({
  serializePlayerWithSpecifications: (p: any) => p,
}));

vi.mock("../lib/auction-logger", () => ({
  logBidEvent: vi.fn(),
  logPlayerAuctionStart: vi.fn(),
  logPlayerAuctionEnd: vi.fn(),
  logTimerEvent: vi.fn(),
  logManualSellBoundaryEvents: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/auction-mutation-lock", () => ({
  lockAuctionMutation: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/auction-cleanup-lock", () => ({
  rejectIfAuctionCleanupInProgress: () => false,
  acquireTournamentCleanupLock: () => ({ release: () => {} }),
  tryBeginAuctionCleanup: () => ({ ok: true, release: () => {} }),
}));

vi.mock("../lib/auction-events", () => ({
  getCurrentEventVersion: vi.fn(async () => activeSession?.revision ?? 1),
  getEventsAfter: vi.fn().mockResolvedValue([]),
  getLastAuctionActivityAt: vi.fn().mockResolvedValue(null),
  publishAuctionEvent: vi.fn(async () => ({ version: (activeSession?.revision ?? 1) + 1 })),
}));

import auctionRouter, { resetAuctionStateCacheForTests } from "../routes/auction";
import { resetAuctionBuildCacheForTests } from "../lib/auction-state-build-cache";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req: Request, _res, next) => {
    (req as any).organizerId = ORGANIZER_ID;
    (req as Request & { jwtUser?: unknown }).jwtUser = {
      isAdmin: false,
      userId: ORGANIZER_ID,
      organizerAccountId: ORGANIZER_ID,
      name: "Floor Op",
    };
    next();
  });
  app.use("/api", auctionRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    console.error("TEST_ERR:", err?.stack ?? err);
    res.status(500).json({ error: String(err?.message ?? err) });
  });
  return app;
}

describe("Phase 1 — Effective Base Price, Fast Manual Bidding & Step Back Correction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuctionBuildCacheForTests();
    resetAuctionStateCacheForTests();
    mockCategories = [
      { id: 10, name: "Marquee", minBid: 50_000, bidIncrement: 10_000, bidTiers: null, maxPlayers: null },
    ];
    mockTournament = {
      id: TOURNAMENT_ID,
      organizerId: ORGANIZER_ID,
      name: "VNCL",
      sport: "cricket",
      status: "live",
      auctionEnabled: true,
      scoringEnabled: false,
      minBid: 10_000,
      bidIncrement: 10_000,
      timerSeconds: 30,
      bidTimerSeconds: 15,
      bidExtensionEnabled: false,
      bidExtensionThresholdSeconds: 3,
      bidExtensionSeconds: 5,
      bidTier1UpTo: 100_000,
      bidTier1Increment: 10_000,
      bidTier2UpTo: 500_000,
      bidTier2Increment: 25_000,
      bidTier3Increment: 50_000,
      bidTiers: null,
      licenseStatus: "active",
      minimumSquadSize: 0,
      maximumSquadSize: 15,
      playerSelectionMode: "sequential",
      ownerBiddingEnabled: true,
      sponsorLogos: null,
      resetCount: 0,
      featuresJson: {},
    };
    mockTeams = [
      {
        id: 1,
        tournamentId: TOURNAMENT_ID,
        name: "Titans",
        shortCode: "TIT",
        color: "#2563eb",
        logoUrl: null,
        purse: 1_000_000,
        purseUsed: 0,
        isBiddingEnabled: true,
      },
      {
        id: 2,
        tournamentId: TOURNAMENT_ID,
        name: "Royals",
        shortCode: "ROY",
        color: "#16a34a",
        logoUrl: null,
        purse: 1_000_000,
        purseUsed: 0,
        isBiddingEnabled: true,
      },
    ];
    mockPlayers = [
      {
        id: 101,
        tournamentId: TOURNAMENT_ID,
        name: "Player A",
        role: "All-Rounder",
        basePrice: 75_000,
        categoryId: null,
        status: "unsold",
        teamId: null,
        soldPrice: null,
      },
      {
        id: 102,
        tournamentId: TOURNAMENT_ID,
        name: "Player B",
        role: "Batsman",
        basePrice: 20_000,
        categoryId: 10,
        status: "available",
        teamId: null,
        soldPrice: null,
      },
    ];
    mockBids = [];
    mockManualEntries = [];
    activeSession = {
      id: 1,
      tournamentId: TOURNAMENT_ID,
      status: "active",
      currentPlayerId: null,
      currentPlayerStartedAt: null,
      currentBid: null,
      currentBidTeamId: null,
      timerSeconds: 30,
      timerEndsAt: null,
      timerType: null,
      pausedTimeRemaining: null,
      manualBiddingStage: null,
      manualBidRoundId: null,
      deferredPlayerIds: null,
      randomDrawQueue: null,
      reAuctionStrategyJson: null,
      soldPlayersCount: 0,
      unsoldPlayersCount: 1,
      lastAction: null,
      lastOutcome: null,
      fortuneWheelActive: false,
      wheelSpinning: false,
      wheelWinner: null,
      teamPurseViewActive: false,
      displayOverlay: null,
      displayPlayerFilter: null,
      displayCountdown: null,
      lastSoldPlayerJson: null,
      lastPurseBoosterJson: null,
      lastLedToastJson: null,
      obsContextJson: null,
      revision: 1,
    };
  });

  it("Issue 01: fixed ₹10,000 re-auction with ₹75,000 player.basePrice opens, starts manual bidding, bids, and enforces ₹10,000 floor without mutating players.basePrice", async () => {
    const app = buildApp();
    mockPlayers[1].status = "sold"; // only player 101 is unsold

    const bulkRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/re-auction-unsold`)
      .send({ strategy: "fixed", fixedAmount: 10_000 });
    expect(bulkRes.status).toBe(200);
    expect(mockPlayers[0].basePrice).toBe(75_000);

    const nextRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    expect(nextRes.status).toBe(200);
    expect(nextRes.body.currentBid).toBe(10_000);
    expect(nextRes.body.effectiveBasePrice).toBe(10_000);

    const startRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: activeSession.revision, clientRequestId: "start-fixed-10k" });
    expect(startRes.status).toBe(200);
    expect(startRes.body.currentBid).toBe(10_000);
    expect(startRes.body.effectiveBasePrice).toBe(10_000);
    expect(mockPlayers[0].basePrice).toBe(75_000);

    // First floor bid at ₹10,000 must succeed even though player.basePrice is ₹75,000
    const bidRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 10_000,
        action: "bid",
        expectedRevision: activeSession.revision,
        clientRequestId: "bid-fixed-10k",
      });
    expect(bidRes.status).toBe(200);
    expect(bidRes.body.manualBidAck).toBe(true);
    expect(bidRes.body.currentBid).toBe(10_000);

    // Raise to ₹20,000 then attempt correction below ₹10,000 -> rejected
    const raiseRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 20_000,
        action: "bid",
        expectedRevision: activeSession.revision,
        clientRequestId: "bid-fixed-20k",
      });
    expect(raiseRes.status).toBe(200);

    const invalidCorr = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 5_000,
        action: "correction",
        expectedRevision: activeSession.revision,
        clientRequestId: "corr-below-10k",
      });
    expect(invalidCorr.status).toBe(400);
    expect(mockPlayers[0].basePrice).toBe(75_000);
  });

  it("Issue 01: single-player re-auction with custom ₹10,000 startingBid & category minBid precedence", async () => {
    const app = buildApp();
    mockPlayers[0].status = "sold";
    mockPlayers[0].teamId = 1;
    mockPlayers[0].soldPrice = 90_000;

    // Single-player custom ₹10,000 startingBid (< ₹75,000 basePrice)
    const reRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/re-auction`)
      .send({ playerId: 101, startFromBase: false, startingBid: 10_000 });
    expect(reRes.status).toBe(200);
    expect(reRes.body.currentBid).toBe(10_000);
    expect(reRes.body.effectiveBasePrice).toBe(10_000);

    const startRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: activeSession.revision, clientRequestId: "start-single-10k" });
    expect(startRes.status).toBe(200);
    expect(startRes.body.currentBid).toBe(10_000);
    expect(startRes.body.effectiveBasePrice).toBe(10_000);

    // Clear current player before loading category player 102
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/defer-player`)
      .send({});

    // Category minimum bid (50,000 > player.basePrice 20,000)
    const nextCat = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 102 });
    expect(nextCat.status).toBe(200);
    expect(nextCat.body.currentBid).toBe(50_000);
    expect(nextCat.body.effectiveBasePrice).toBe(50_000);
  });

  it("Issue 01: bulk unsold keep_existing vs reset_defaults & reset-trial restores clean state", async () => {
    const app = buildApp();
    mockPlayers[0].status = "unsold";
    mockPlayers[1].status = "unsold";

    // reset_defaults respects category.minBid (50,000) before tournament.minBid (10,000)
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/re-auction-unsold`)
      .send({ strategy: "reset_defaults" });

    const catNext = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 102 });
    expect(catNext.body.effectiveBasePrice).toBe(50_000);

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/defer-player`)
      .send({});

    // Player without category uses tournament.minBid (10,000) under reset_defaults
    const noCatNext = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    expect(noCatNext.body.effectiveBasePrice).toBe(10_000);

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/defer-player`)
      .send({});

    // keep_existing preserves player.basePrice (75,000) when no category
    mockPlayers[0].status = "unsold";
    activeSession.deferredPlayerIds = null;
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/re-auction-unsold`)
      .send({ strategy: "keep_existing" });
    const keepNext = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    expect(keepNext.body.effectiveBasePrice).toBe(75_000);

    // reset-trial clears reAuctionStrategyJson while keeping players.basePrice intact
    const resetRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/reset-trial`)
      .send({ reason: "Test reset" });
    expect(resetRes.body.error).toBeUndefined();
    expect(resetRes.status).toBe(200);
    expect(activeSession.reAuctionStrategyJson).toBeNull();
    expect(mockPlayers[0].basePrice).toBe(75_000);
  });

  it("Issue 11 + Step 3: emits lightweight manual_bid delta on 5 rapid bids, rejects stale revisions, and fixes lost-ACK replay after round advances", async () => {
    const app = buildApp();
    mockPlayers[0].status = "available";
    mockPlayers[0].basePrice = 10_000;

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: activeSession.revision, clientRequestId: "start-rapid-1" });

    mockEmitAuctionStateEvent.mockClear();
    mockEmitManualBidEvent.mockClear();

    const amounts = [10_000, 20_000, 30_000, 40_000, 50_000];
    let rev = activeSession.revision;
    for (let i = 0; i < amounts.length; i++) {
      const res = await request(app)
        .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
        .send({
          amount: amounts[i],
          action: "bid",
          expectedRevision: rev,
          clientRequestId: `rapid-req-${i}`,
        });
      expect(res.status).toBe(200);
      expect(res.body.bidAck).toBe(true);
      expect(res.body.manualBidAck).toBe(true);
      expect(res.body.revision).toBe(rev + 1);
      expect(res.body.committedEntry.amount).toBe(amounts[i]);
      rev = res.body.revision;
    }

    // Must use manual_bid delta, NOT full auction_state broadcast
    expect(mockEmitManualBidEvent).toHaveBeenCalledTimes(5);
    expect(mockEmitAuctionStateEvent).not.toHaveBeenCalled();

    // Concurrent second operator with stale revision -> 409 stale_revision
    const staleRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 60_000,
        action: "bid",
        expectedRevision: rev - 2,
        clientRequestId: "concurrent-op-b",
      });
    expect(staleRes.status).toBe(409);
    expect(staleRes.body.hint).toBe("stale_revision");

    // Lost ACK retry with same clientRequestId in same round -> idempotentReplay
    const replaySameRound = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 50_000,
        action: "bid",
        expectedRevision: rev - 1,
        clientRequestId: "rapid-req-4",
      });
    expect(replaySameRound.status).toBe(200);
    expect(replaySameRound.body.idempotentReplay).toBe(true);
    expect(activeSession.revision).toBe(rev);

    // Different params with same clientRequestId -> genuine 409 idempotency_conflict
    const genuineConflict = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 60_000,
        action: "bid",
        expectedRevision: rev,
        clientRequestId: "rapid-req-4",
      });
    expect(genuineConflict.status).toBe(409);
    expect(genuineConflict.body.hint).toBe("idempotency_conflict");

    // Advance auction to Player B; retry of rapid-req-4 must NOT return false idempotency_conflict
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/defer-player`)
      .send({});
    const advanceRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 102 });
    expect(advanceRes.status).toBe(200);

    const replayAfterAdvance = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 50_000,
        action: "bid",
        expectedRevision: rev - 1,
        clientRequestId: "rapid-req-4",
      });
    expect(replayAfterAdvance.status).toBe(200);
    expect(replayAfterAdvance.body.idempotentReplay).toBe(true);
    expect(replayAfterAdvance.body.staleRoundAlreadyCommitted).toBe(true);
  });

  it("Issue 06: downward correction ₹90,000 → ₹70,000 preserves immutable history and sells at ₹70,000", async () => {
    const app = buildApp();
    mockPlayers[0].status = "available";
    mockPlayers[0].basePrice = 50_000;

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: activeSession.revision, clientRequestId: "start-corr-1" });

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 70_000,
        action: "bid",
        expectedRevision: activeSession.revision,
        clientRequestId: "bid-req-70k",
      });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 90_000,
        action: "bid",
        expectedRevision: activeSession.revision,
        clientRequestId: "bid-req-90k",
      });

    const corrRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 70_000,
        action: "correction",
        expectedRevision: activeSession.revision,
        clientRequestId: "stepback-70k",
        reason: "Operator step back to previous bid",
      });
    expect(corrRes.status).toBe(200);
    expect(corrRes.body.currentBid).toBe(70_000);
    expect(corrRes.body.action).toBe("correction");
    expect(corrRes.body.committedEntry.previousAmount).toBe(90_000);
    expect(corrRes.body.committedEntry.amount).toBe(70_000);

    // Immutable history retains start, 70k bid, 90k bid, and 70k correction
    const histRes = await request(app)
      .get(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bids`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.entries.map((e: any) => [e.action, e.amount])).toEqual([
      ["start", 50_000],
      ["bid", 70_000],
      ["bid", 90_000],
      ["correction", 70_000],
    ]);

    const sellRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-sell`)
      .send({
        teamId: 1,
        amount: 70_000,
        expectedRevision: activeSession.revision,
      });
    expect(sellRes.status).toBe(200);
    expect(mockPlayers[0].soldPrice).toBe(70_000);
    expect(mockTeams[0].purseUsed).toBe(70_000);
  });

  it("Benchmark: 10 consecutive rapid manual bids via delta ACK vs full state rebuild", async () => {
    const app = buildApp();
    mockPlayers[0].status = "available";
    mockPlayers[0].basePrice = 10_000;

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: activeSession.revision, clientRequestId: "bench-start-1" });

    mockEmitAuctionStateEvent.mockClear();
    mockEmitManualBidEvent.mockClear();

    const latencies: number[] = [];
    let rev = activeSession.revision;
    const tTotal0 = performance.now();
    for (let i = 1; i <= 10; i++) {
      const t0 = performance.now();
      const res = await request(app)
        .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
        .send({
          amount: i * 10_000,
          action: "bid",
          expectedRevision: rev,
          clientRequestId: `bench-bid-${i}`,
        });
      latencies.push(performance.now() - t0);
      expect(res.status).toBe(200);
      rev = res.body.revision;
    }
    const total10Ms = performance.now() - tTotal0;

    const tState0 = performance.now();
    const stateRes = await request(app)
      .get(`/api/tournaments/${TOURNAMENT_ID}/auction`);
    const fullStateMs = performance.now() - tState0;
    expect(stateRes.status).toBe(200);

    const sorted = [...latencies].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    console.info(
      `[PHASE1_BENCH] 10_bids_total_ms=${total10Ms.toFixed(2)} p50_ms=${p50.toFixed(2)} p95_ms=${p95.toFixed(2)} full_state_get_ms=${fullStateMs.toFixed(2)} emitManualBidEvent_calls=${mockEmitManualBidEvent.mock.calls.length} emitAuctionStateEvent_calls=${mockEmitAuctionStateEvent.mock.calls.length}`,
    );
    expect(mockEmitManualBidEvent).toHaveBeenCalledTimes(10);
    expect(mockEmitAuctionStateEvent).not.toHaveBeenCalled();
  });

  it("Part C edge cases: simultaneous operators, sell-vs-bid race, refresh recovery, correction->bid, Step Back network retry, retry after SOLD, and reset new round floor", async () => {
    const app = buildApp();
    mockPlayers[0].status = "available";
    mockPlayers[0].basePrice = 75_000;

    // 9. Effective base price under fixed 10k -> reset-trial -> new round uses original 75k base
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/re-auction`)
      .send({ playerId: 101, startFromBase: false, startingBid: 10_000 });
    expect(activeSession.currentBid).toBe(10_000);
    const resetRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/reset-trial`)
      .send({ reason: "Reset for Part C" });
    expect(resetRes.status).toBe(200);
    expect(mockPlayers[0].basePrice).toBe(75_000);

    const newRoundNext = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/next-player`)
      .send({ playerId: 101 });
    expect(newRoundNext.status).toBe(200);
    expect(newRoundNext.body.effectiveBasePrice).toBe(75_000);

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: activeSession.revision, clientRequestId: "partc-start-1" });

    // 1. Two operators bidding simultaneously with the same expectedRevision
    const sharedRev = activeSession.revision;
    const [opARes, opBRes] = await Promise.all([
      request(app)
        .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
        .send({ amount: 80_000, action: "bid", expectedRevision: sharedRev, clientRequestId: "partc-op-a-80k" }),
      request(app)
        .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
        .send({ amount: 85_000, action: "bid", expectedRevision: sharedRev, clientRequestId: "partc-op-b-85k" }),
    ]);
    const statuses = [opARes.status, opBRes.status].sort();
    expect(statuses).toEqual([200, 409]);
    const loser = opARes.status === 409 ? opARes : opBRes;
    expect(loser.body.hint).toBe("stale_revision");
    const winningBid = activeSession.currentBid;

    // 6. Raise to 100k, Step Back (correction) to winningBid, immediately raise to 95k
    const raise100 = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 100_000, action: "bid", expectedRevision: activeSession.revision, clientRequestId: "partc-raise-100k" });
    expect(raise100.status).toBe(200);

    const stepBackRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: winningBid,
        action: "correction",
        expectedRevision: activeSession.revision,
        clientRequestId: "partc-stepback-corr",
        reason: "Operator step back to previous bid",
      });
    expect(stepBackRes.status).toBe(200);
    expect(stepBackRes.body.currentBid).toBe(winningBid);

    // 7. Network loss retry of Step Back with identical clientRequestId -> idempotentReplay, zero duplicate row
    const countBeforeRetry = mockManualEntries.length;
    const stepBackRetry = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: winningBid,
        action: "correction",
        expectedRevision: stepBackRes.body.revision - 1,
        clientRequestId: "partc-stepback-corr",
        reason: "Operator step back to previous bid",
      });
    expect(stepBackRetry.status).toBe(200);
    expect(stepBackRetry.body.idempotentReplay).toBe(true);
    expect(mockManualEntries.length).toBe(countBeforeRetry);

    // Correction followed immediately by another bid
    const bidAfterCorr = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 95_000, action: "bid", expectedRevision: activeSession.revision, clientRequestId: "partc-after-corr-95k" });
    expect(bidAfterCorr.status).toBe(200);
    expect(bidAfterCorr.body.currentBid).toBe(95_000);

    // 4. Browser refresh recovery after server commit (before HTTP ACK received)
    const refreshState = await request(app).get(`/api/tournaments/${TOURNAMENT_ID}/auction`);
    const refreshHist = await request(app).get(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bids`);
    expect(refreshState.status).toBe(200);
    expect(refreshState.body.currentBid).toBe(95_000);
    expect(refreshHist.status).toBe(200);
    expect(refreshHist.body.entries.at(-1).amount).toBe(95_000);

    // 2. Sell succeeds; concurrent stale bid after sell is rejected without mutating sold player
    const preSellRev = activeSession.revision;
    const sellRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-sell`)
      .send({ teamId: 1, amount: 95_000, expectedRevision: preSellRev });
    expect(sellRes.status).toBe(200);
    expect(mockPlayers[0].status).toBe("sold");

    const lateBidAfterSell = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 110_000, action: "bid", expectedRevision: preSellRev, clientRequestId: "partc-late-after-sell" });
    expect(lateBidAfterSell.status).toBe(400);
    expect(lateBidAfterSell.body.error).toMatch(/No player/i);
    expect(mockPlayers[0].soldPrice).toBe(95_000);

    // 8. Retry of committed bid after player has been SOLD -> benign staleRoundAlreadyCommitted (NOT 409)
    const retryAfterSell = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 95_000, action: "bid", expectedRevision: preSellRev - 1, clientRequestId: "partc-after-corr-95k" });
    expect(retryAfterSell.status).toBe(200);
    expect(retryAfterSell.body.idempotentReplay).toBe(true);
    expect(retryAfterSell.body.staleRoundAlreadyCommitted).toBe(true);
  });
});
