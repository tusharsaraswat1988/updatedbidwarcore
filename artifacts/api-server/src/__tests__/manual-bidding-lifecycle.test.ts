import { vi, describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import type { Request } from "express";

const TOURNAMENT_ID = 205;
const ORGANIZER_ID = 77;

type MockSession = Record<string, any>;
type MockEntry = Record<string, any>;

let activeSession: MockSession;
let mockTournament: Record<string, any>;
let mockTeams: Record<string, any>[];
let mockPlayers: Record<string, any>[];
let mockBids: Record<string, any>[];
let mockManualEntries: MockEntry[];
let mockRequestIsOrganizer = true;
let mockCategories: Record<string, any>[];

const {
  mockEmitAuctionStateEvent,
  mockEmitSoldEvent,
  mockAuditLog,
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
  mockEmitSoldEvent: vi.fn().mockResolvedValue(undefined),
  mockAuditLog: vi.fn(),
  tournamentsTableMock: { id: "tournaments.id", organizerId: "tournaments.organizerId" },
  playersTableMock: {
    id: "players.id",
    tournamentId: "players.tournamentId",
    status: "players.status",
    teamId: "players.teamId",
    categoryId: "players.categoryId",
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
  },
  categoriesTableMock: {
    id: "cat.id",
    bidTiers: "cat.bidTiers",
    bidIncrement: "cat.bidIncrement",
    maxPlayers: "cat.maxPlayers",
    name: "cat.name",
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
    if (table === categoriesTableMock) return mockCategories;
    if (table === teamsTableMock) {
      const hints = extractSqlHints(whereNode).join(" ");
      // Match specific team ID when querying a single team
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
      if (byId.length > 0 && hints.includes("players.id")) return byId;
      return mockPlayers;
    }
    if (table === bidsTableMock) {
      const sorted = [...mockBids].sort((a, b) => b.id - a.id);
      return limitVal != null ? sorted.slice(0, limitVal) : sorted;
    }
    if (table === auctionManualBidEntriesTableMock) {
      const hints = extractSqlHints(whereNode);
      if (hints.includes("ambe.clientRequestId")) {
        // Find matching clientRequestId from string chunks
        const matched = mockManualEntries.filter(
          (e) => e.tournamentId === TOURNAMENT_ID && e.clientRequestId && hints.includes(e.clientRequestId),
        );
        return matched;
      }
      if (hints.includes("ambe.roundId")) {
        return mockManualEntries
          .filter(
            (e) =>
              e.tournamentId === TOURNAMENT_ID &&
              e.playerId === activeSession.currentPlayerId &&
              e.roundId === activeSession.manualBidRoundId,
          )
          .sort((a, b) => a.sequenceNo - b.sequenceNo);
      }
      return [...mockManualEntries].sort((a, b) => a.sequenceNo - b.sequenceNo);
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
          // undo decrement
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
      for (const r of rows) {
        const nextId = mockManualEntries.length + 1;
        mockManualEntries.push({
          id: nextId,
          createdAt: new Date(),
          ...r,
        });
      }
      return rows;
    }
    if (table === bidsTableMock) {
      for (const r of rows) {
        mockBids.push({
          id: mockBids.length + 1,
          timestamp: new Date(),
          ...r,
        });
      }
      return rows;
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
      // Snapshot for transactional rollback on thrown error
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
  smsNotificationSettingsTable: {},
}));

vi.mock("../middleware/require-organizer", () => ({
  isTournamentOrganizer: () => mockRequestIsOrganizer,
  requireTournamentOrganizer: async (_req: any, res: any) => {
    if (!mockRequestIsOrganizer) {
      res.status(403).json({ error: "Organizer access required" });
      return false;
    }
    return true;
  },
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
  emitSoldEvent: mockEmitSoldEvent,
}));

vi.mock("../lib/audit-service", () => ({
  auditLog: mockAuditLog,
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

vi.mock("../lib/auction-contenders", () => ({
  computeInferredContenderCount: vi.fn().mockResolvedValue(2),
}));

import auctionRouter, { resetAuctionStateCacheForTests } from "../routes/auction";
import { resetAuctionBuildCacheForTests } from "../lib/auction-state-build-cache";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as Request & { jwtUser?: unknown }).jwtUser = mockRequestIsOrganizer
      ? { isAdmin: false, userId: ORGANIZER_ID, organizerAccountId: ORGANIZER_ID, name: "Floor Op" }
      : undefined;
    next();
  });
  app.use("/api", auctionRouter);
  return app;
}

describe("Step 2 — Two-Stage Live Manual Bidding Lifecycle & Safeguards", () => {
  const app = buildApp();

  beforeEach(() => {
    vi.clearAllMocks();
    resetAuctionBuildCacheForTests();
    resetAuctionStateCacheForTests();
    mockRequestIsOrganizer = true;

    mockTournament = {
      id: TOURNAMENT_ID,
      organizerId: ORGANIZER_ID,
      organizerName: "Floor Op",
      status: "active",
      auctionEnabled: true,
      licenseStatus: "active",
      officialActivatedAt: new Date(),
      name: "Premier League",
      sport: "cricket",
      timerSeconds: 30,
      bidTimerSeconds: 15,
      minBid: 10_000,
      bidIncrement: 10_000,
      bidTier1UpTo: 50_000,
      bidTier1Increment: 10_000,
      bidTier2UpTo: 150_000,
      bidTier2Increment: 25_000,
      bidTier3Increment: 50_000,
      bidTiers: JSON.stringify([
        { upTo: 50_000, increment: 10_000 },
        { upTo: 150_000, increment: 25_000 },
        { increment: 50_000 },
      ]),
      ownerBiddingEnabled: false,
      minimumSquadSize: 1,
      maximumSquadSize: 12,
      featuresJson: {},
    };

    mockTeams = [
      {
        id: 1,
        tournamentId: TOURNAMENT_ID,
        name: "Alpha Strikers",
        shortCode: "ALP",
        purse: 1_000_000,
        purseUsed: 0,
        isBiddingEnabled: true,
        accessCode: "ALP1",
        color: "#2563EB",
        logoUrl: null,
      },
      {
        id: 2,
        tournamentId: TOURNAMENT_ID,
        name: "Beta Blazers",
        shortCode: "BET",
        purse: 1_000_000,
        purseUsed: 0,
        isBiddingEnabled: true,
        accessCode: "BET2",
        color: "#DC2626",
        logoUrl: null,
      },
    ];

    mockPlayers = [
      {
        id: 10,
        tournamentId: TOURNAMENT_ID,
        name: "Rohan Verma",
        status: "available",
        teamId: null,
        soldPrice: null,
        retainedPrice: null,
        basePrice: 20_000,
        mobileNumber: "9111111111",
        photoUrl: null,
        categoryId: null,
        isNonPlayingMember: false,
      },
    ];

    mockCategories = [];
    mockBids = [];
    mockManualEntries = [];

    activeSession = {
      id: 1,
      tournamentId: TOURNAMENT_ID,
      status: "active",
      currentPlayerId: 10,
      currentPlayerStartedAt: new Date(),
      currentBid: 20_000,
      currentBidTeamId: null,
      timerSeconds: 30,
      timerEndsAt: null,
      timerType: null,
      pausedTimeRemaining: null,
      manualBiddingStage: null,
      manualBidRoundId: null,
      revision: 1,
      lastAction: "Now bidding: Rohan Verma",
      lastOutcome: null,
      soldPlayersCount: 0,
      unsoldPlayersCount: 0,
      isBreak: false,
      fortuneWheelActive: false,
      wheelSpinning: false,
      teamPurseViewActive: false,
    };
  });

  it("executes full happy path: start → opening bid at base → tiered/custom raises → close → locked Stage 2 sell → undo", async () => {
    // 1. Explicit Start Manual Bidding
    const startRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1, clientRequestId: "req-start-0001" });

    expect(startRes.status).toBe(200);
    expect(startRes.body.manualBiddingStage).toBe("bidding");
    expect(startRes.body.currentBid).toBe(20_000);
    expect(startRes.body.currentBidTeamId).toBeNull();
    expect(startRes.body.revision).toBe(2);
    // Public AuctionState MUST NOT leak private history or round ID
    expect(startRes.body.manualBidHistory).toBeUndefined();
    expect(startRes.body.manualBidRoundId).toBeUndefined();

    // 2. First bid must allow opening at basePrice (20,000)
    const bid1 = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-0001" });
    expect(bid1.status).toBe(200);
    expect(bid1.body.currentBid).toBe(20_000);
    expect(bid1.body.currentBidTeamId).toBeNull();
    expect(bid1.body.revision).toBe(3);

    // 3. Custom non-linear raise (20,000 -> 65,000)
    const bid2 = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 65_000, action: "bid", expectedRevision: 3, clientRequestId: "req-bid-0002" });
    expect(bid2.status).toBe(200);
    expect(bid2.body.currentBid).toBe(65_000);
    expect(bid2.body.currentBidTeamId).toBeNull();
    expect(bid2.body.revision).toBe(4);
    expect(mockPlayers[0].status).toBe("available"); // Not sold yet!

    // 4. Close Stage 1 bidding -> Stage 2
    const closeRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/stage`)
      .send({ stage: "closed", expectedRevision: 4, clientRequestId: "req-close-0001" });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.manualBiddingStage).toBe("closed");
    expect(closeRes.body.currentBid).toBe(65_000);
    expect(closeRes.body.currentBidTeamId).toBeNull();
    expect(closeRes.body.revision).toBe(5);

    // 5. Stage 2 manual-sell inherits locked amount (65,000) without trusting client amount override
    const overrideAttempt = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-sell`)
      .send({ teamId: 1, amount: 90_000, expectedRevision: 5 });
    expect(overrideAttempt.status).toBe(409);
    expect(overrideAttempt.body.hint).toBe("locked_amount_mismatch");
    expect(mockPlayers[0].status).toBe("available");

    const sellRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-sell`)
      .send({ teamId: 1, expectedRevision: 5 });
    expect(sellRes.status).toBe(200);
    expect(mockPlayers[0].status).toBe("sold");
    expect(mockPlayers[0].teamId).toBe(1);
    expect(mockPlayers[0].soldPrice).toBe(65_000);
    expect(mockTeams[0].purseUsed).toBe(65_000);
    expect(activeSession.manualBiddingStage).toBeNull();
    expect(activeSession.manualBidRoundId).toBeNull();
    expect(mockBids).toHaveLength(1);
    expect(mockBids[0].amount).toBe(65_000);

    // 6. Undo reverses the Stage 2 sale cleanly
    const undoRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/undo`)
      .send({ reason: "Testing undo reversal after Stage 2 manual sale" });
    expect(undoRes.status).toBe(200);
    expect(mockPlayers[0].status).toBe("available");
    expect(mockPlayers[0].teamId).toBeNull();
    expect(mockPlayers[0].soldPrice).toBeNull();
    expect(mockTeams[0].purseUsed).toBe(0);
    expect(mockBids).toHaveLength(0);
  });

  it("enforces base price on first bid, prevents downward normal bids, and requires audited reason for corrections", async () => {
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1, clientRequestId: "req-start-0010" });

    // Below basePrice (20,000) rejected
    const belowBase = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 15_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-low1" });
    expect(belowBase.status).toBe(400);

    // Cannot close bidding before a bid is recorded
    const prematureClose = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/stage`)
      .send({ stage: "closed", expectedRevision: 2 });
    expect(prematureClose.status).toBe(400);
    expect(prematureClose.body.hint).toBe("no_bid_recorded");

    // Valid first bid at 20,000, then raise to 50,000
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-open1" });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 50_000, action: "bid", expectedRevision: 3, clientRequestId: "req-bid-raise1" });

    // Equal or lower normal bid rejected
    const equalBid = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 50_000, action: "bid", expectedRevision: 4, clientRequestId: "req-bid-eq1" });
    expect(equalBid.status).toBe(400);

    const lowerBid = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 30_000, action: "bid", expectedRevision: 4, clientRequestId: "req-bid-down1" });
    expect(lowerBid.status).toBe(400);

    // Correction without reason rejected
    const corrNoReason = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 30_000, action: "correction", expectedRevision: 4, clientRequestId: "req-corr-noreason" });
    expect(corrNoReason.status).toBe(400);

    // Correction below basePrice rejected even with reason
    const corrBelowBase = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 10_000,
        action: "correction",
        expectedRevision: 4,
        clientRequestId: "req-corr-belowbase",
        reason: "Auctioneer corrected misheard paddle",
      });
    expect(corrBelowBase.status).toBe(400);

    // Valid audited downward correction (50,000 -> 30,000)
    const corrOk = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 30_000,
        action: "correction",
        expectedRevision: 4,
        clientRequestId: "req-corr-ok1",
        reason: "Typo: auctioneer announced 30,000 not 50,000",
      });
    expect(corrOk.status).toBe(200);
    expect(corrOk.body.currentBid).toBe(30_000);
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "auction.manual_bid_corrected",
        reason: "Typo: auctioneer announced 30,000 not 50,000",
      }),
    );
  });

  it("enforces durable clientRequestId idempotency for delayed retries and rejects payload mismatches", async () => {
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1, clientRequestId: "req-start-idem" });

    // Bid 1 (20k) and Bid 2 (30k)
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-idem-1" });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 30_000, action: "bid", expectedRevision: 3, clientRequestId: "req-bid-idem-2" });

    // Delayed retry of FIRST bid (NOT latest entry!) replays safely without regressing 30k or adding an entry
    const countBefore = mockManualEntries.length;
    const delayedRetry = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-idem-1" });
    expect(delayedRetry.status).toBe(200);
    expect(delayedRetry.body.idempotentReplay).toBe(true);
    expect(delayedRetry.body.currentBid).toBe(30_000);
    expect(mockManualEntries).toHaveLength(countBefore);

    // Reused clientRequestId with DIFFERENT amount rejected (409)
    const mismatchAmount = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 45_000, action: "bid", expectedRevision: 4, clientRequestId: "req-bid-idem-1" });
    expect(mismatchAmount.status).toBe(409);
    expect(mismatchAmount.body.hint).toBe("idempotency_conflict");

    // Reused clientRequestId with DIFFERENT action rejected (409)
    const mismatchAction = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 20_000,
        action: "correction",
        expectedRevision: 4,
        clientRequestId: "req-bid-idem-1",
        reason: "Attempting to reuse ID with correction",
      });
    expect(mismatchAction.status).toBe(409);
    expect(mismatchAction.body.hint).toBe("idempotency_conflict");
  });

  it("handles stale revisions, reopen transitions, and Stage 2 sell rollback cleanly", async () => {
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1, clientRequestId: "req-start-stale" });

    // Stale expectedRevision rejected
    const staleBid = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 1, clientRequestId: "req-bid-stale" });
    expect(staleBid.status).toBe(409);
    expect(staleBid.body.hint).toBe("stale_revision");

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-ok" });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/stage`)
      .send({ stage: "closed", expectedRevision: 3 });

    // Cannot sell while bidding is open, and after closing can reopen to raise further
    const reopenRes = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/stage`)
      .send({ stage: "bidding", expectedRevision: 4, reason: "Late paddle raised at 30,000" });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.manualBiddingStage).toBe("bidding");

    // Attempting manual-sell while stage === "bidding" fails 409
    const sellWhileOpen = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-sell`)
      .send({ teamId: 1, expectedRevision: 5 });
    expect(sellWhileOpen.status).toBe(409);
    expect(sellWhileOpen.body.hint).toBe("manual_bidding_open");

    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 30_000, action: "bid", expectedRevision: 5, clientRequestId: "req-bid-reopen" });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/stage`)
      .send({ stage: "closed", expectedRevision: 6 });

    // Simulate already-sold race -> tx rolls back cleanly (purse unchanged)
    mockPlayers[0].status = "sold";
    const rollbackSell = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-sell`)
      .send({ teamId: 1, expectedRevision: 7 });
    expect(rollbackSell.status).toBe(409);
    expect(mockTeams[0].purseUsed).toBe(0);
    expect(activeSession.manualBiddingStage).toBe("closed");
  });

  it("requires confirmation when overriding a previous automatic leader and resets opening bid to base price", async () => {
    activeSession.currentBid = 75_000;
    activeSession.currentBidTeamId = 2; // Previous automatic leader

    const unconfirmed = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1, clientRequestId: "req-start-override" });
    expect(unconfirmed.status).toBe(409);
    expect(unconfirmed.body.requiresConfirmation).toBe(true);
    expect(unconfirmed.body.hint).toBe("previous_leader_exists");
    expect(activeSession.currentBid).toBe(75_000);
    expect(activeSession.currentBidTeamId).toBe(2);

    const confirmed = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({
        expectedRevision: 1,
        clientRequestId: "req-start-override",
        confirmOverridePreviousLeader: true,
      });
    expect(confirmed.status).toBe(200);
    // Explicitly reset to base price (20,000), NEVER carried over 75,000!
    expect(confirmed.body.currentBid).toBe(20_000);
    expect(confirmed.body.currentBidTeamId).toBeNull();
    expect(confirmed.body.manualBiddingStage).toBe("bidding");
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "auction.manual_bidding_started_override",
      }),
    );
  });

  it("enforces mutual exclusion between automatic mode and manual floor bidding", async () => {
    // 1. Cannot start manual bidding while automatic timer is active
    activeSession.timerEndsAt = new Date(Date.now() + 30_000).toISOString();
    const blockedByTimer = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1 });
    expect(blockedByTimer.status).toBe(409);
    expect(blockedByTimer.body.hint).toBe("auto_timer_active");

    // 2. Start manual bidding when timer stopped -> blocks /bid, /start-timer, and /sell
    activeSession.timerEndsAt = null;
    mockTournament.ownerBiddingEnabled = true;
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1 });

    const autoBidBlocked = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/bid`)
      .send({ teamId: 1, amount: 20_000 });
    expect(autoBidBlocked.status).toBe(409);
    expect(autoBidBlocked.body.hint).toBe("manual_bidding_active");

    const startTimerBlocked = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/start-timer`)
      .send({ seconds: 15 });
    expect(startTimerBlocked.status).toBe(409);
    expect(startTimerBlocked.body.hint).toBe("manual_bidding_active");

    const autoSellBlocked = await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/sell`)
      .send({ expectedRevision: 2 });
    expect(autoSellBlocked.status).toBe(409);
    expect(autoSellBlocked.body.hint).toBe("manual_bidding_active");
  });

  it("keeps public auction state free of private bid history while allowing organizer-only refresh recovery", async () => {
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bidding/start`)
      .send({ expectedRevision: 1, clientRequestId: "req-start-priv" });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({ amount: 20_000, action: "bid", expectedRevision: 2, clientRequestId: "req-bid-priv1" });
    await request(app)
      .post(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bid`)
      .send({
        amount: 40_000,
        action: "correction",
        expectedRevision: 3,
        clientRequestId: "req-corr-priv2",
        reason: "Internal audit: corrected paddle jump",
      });

    // Public GET /auction must NOT expose private history, reasons, or operator identity
    mockRequestIsOrganizer = false;
    const publicStateRes = await request(app).get(`/api/tournaments/${TOURNAMENT_ID}/auction`);
    expect(publicStateRes.status).toBe(200);
    expect(publicStateRes.body.manualBiddingStage).toBe("bidding");
    expect(publicStateRes.body.currentBid).toBe(40_000);
    expect(publicStateRes.body.currentBidTeamId).toBeNull();
    expect(JSON.stringify(publicStateRes.body)).not.toContain("Internal audit");
    expect(JSON.stringify(publicStateRes.body)).not.toContain("Floor Op");
    expect(publicStateRes.body.manualBidHistory).toBeUndefined();
    expect(publicStateRes.body.manualBidRoundId).toBeUndefined();

    // Non-organizer cannot access GET /auction/manual-bids
    const unauthHist = await request(app).get(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bids`);
    expect(unauthHist.status).toBe(403);

    // Organizer refresh recovery via GET /auction/manual-bids returns full timeline
    mockRequestIsOrganizer = true;
    const orgHist = await request(app).get(`/api/tournaments/${TOURNAMENT_ID}/auction/manual-bids`);
    expect(orgHist.status).toBe(200);
    expect(orgHist.body.manualBiddingStage).toBe("bidding");
    expect(orgHist.body.hasRecordedBid).toBe(true);
    expect(orgHist.body.entries).toHaveLength(3);
    expect(orgHist.body.entries[2].reason).toBe("Internal audit: corrected paddle jump");
    expect(orgHist.body.entries[2].operatorActorLabel).toBe("Floor Op");
  });
});
