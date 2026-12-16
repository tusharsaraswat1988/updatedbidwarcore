import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const {
  mockBroadcastState,
  mockBroadcastToTournament,
  mockInvalidateBuildCache,
  mockExecuteUnifiedResetData,
  mockExecuteActivateLive,
  mockRequireTournamentOrganizer,
  mockModuleRow,
} = vi.hoisted(() => ({
  mockBroadcastState: vi.fn().mockResolvedValue({ status: "idle" }),
  mockBroadcastToTournament: vi.fn(),
  mockInvalidateBuildCache: vi.fn(),
  mockExecuteUnifiedResetData: vi.fn(),
  mockExecuteActivateLive: vi.fn(),
  mockRequireTournamentOrganizer: vi.fn().mockResolvedValue(true),
  mockModuleRow: { auctionEnabled: true, scoringEnabled: false },
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve([{ ...mockModuleRow }]),
      }),
    }),
  },
  tournamentsTable: {
    id: "tournaments.id",
    auctionEnabled: "tournaments.auctionEnabled",
    scoringEnabled: "tournaments.scoringEnabled",
  },
  teamsTable: {},
  playersTable: {},
  categoriesTable: {},
  bidsTable: {},
  organizersTable: {},
  purseBoostersTable: {},
  brandingSettingsTable: {},
  auctionSessionsTable: {},
  tournamentLicenseRequestsTable: {},
  adminNotificationsTable: {},
}));

vi.mock("../middleware/require-organizer", () => ({
  isAccountOrAdmin: vi.fn().mockReturnValue(true),
  requireTournamentOrganizer: mockRequireTournamentOrganizer,
  canAccessPrivateTournamentData: vi.fn().mockResolvedValue(true),
}));

vi.mock("../middleware/require-admin.js", () => ({
  requireAdmin: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../lib/broadcast", () => ({
  broadcastToTournament: mockBroadcastToTournament,
}));

vi.mock("../lib/auction-state-build-cache", () => ({
  invalidateAuctionBuildCache: mockInvalidateBuildCache,
}));

vi.mock("../lib/intelligence-cache", () => ({
  invalidateIntelCacheForTournament: vi.fn(),
}));

vi.mock("../lib/tournament-insights", () => ({
  invalidateTournamentInsightsCache: vi.fn(),
}));

vi.mock("../lib/tournament-lifecycle-service", () => ({
  executeUnifiedResetData: mockExecuteUnifiedResetData,
  executeActivateLive: mockExecuteActivateLive,
}));

vi.mock("../routes/auction", () => ({
  broadcastState: mockBroadcastState,
}));

vi.mock("../lib/audit-service", () => ({
  auditLog: vi.fn(),
}));

vi.mock("../lib/runtime-env", () => ({
  getPublicOrigin: () => "http://localhost",
  buildPublicUrl: (p: string) => `http://localhost${p}`,
}));

vi.mock("../lib/notifications", () => ({
  notifyAsync: vi.fn(),
}));

vi.mock("../lib/admin-notifications/triggers.js", () => ({
  notifyAdminTournamentCreated: vi.fn(),
  notifyAdminLicenseRequested: vi.fn(),
}));

import tournamentsRouter from "../routes/tournaments";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).jwtUser = { isAdmin: false, organizerAccountId: 10 };
    next();
  });
  app.use(tournamentsRouter);
  return app;
}

describe("reset-data and activate-live auction broadcast parity", () => {
  const app = buildApp();

  beforeEach(() => {
    vi.clearAllMocks();
    mockModuleRow.auctionEnabled = true;
    mockModuleRow.scoringEnabled = false;
    mockExecuteUnifiedResetData.mockResolvedValue({
      ok: true,
      tournamentId: 12,
      resetMode: "operational_data_reset",
      resetAt: "2026-12-06T17:00:00.000Z",
      counts: {
        playersReset: 0,
        bidsDeleted: 0,
        auctionEventsDeleted: 0,
        cricketEventsDeleted: 0,
        cricketMatchesReset: 0,
        badmintonEventsDeleted: 0,
        badmintonMatchesReset: 0,
        badmintonAnalyticsDeleted: 0,
      },
    });
    mockExecuteActivateLive.mockResolvedValue({
      ok: true,
      tournamentId: 12,
      officialActivatedAt: "2026-12-06T17:05:00.000Z",
      alreadyActivated: false,
      message: "Tournament officially activated for live production.",
    });
  });

  it("broadcasts fresh auction_state with bids/purses/players invalidations after reset-data when auction is enabled", async () => {
    const res = await request(app)
      .post("/tournaments/12/reset-data")
      .send({ reason: "Organizer reset" });

    expect(res.status).toBe(200);
    expect(mockInvalidateBuildCache).toHaveBeenCalledWith(12);
    expect(mockBroadcastState).toHaveBeenCalledWith(12, ["bids", "purses", "players"]);
    expect(mockBroadcastToTournament).toHaveBeenCalledWith(12, {
      type: "reset_data_completed",
      tournamentId: 12,
      resetAt: "2026-12-06T17:00:00.000Z",
    });
  });

  it("skips auction broadcastState after reset-data for scoring-only tournaments", async () => {
    mockModuleRow.auctionEnabled = false;
    mockModuleRow.scoringEnabled = true;

    const res = await request(app)
      .post("/tournaments/12/reset-data")
      .send({ reason: "Scoring reset" });

    expect(res.status).toBe(200);
    expect(mockInvalidateBuildCache).toHaveBeenCalledWith(12);
    expect(mockBroadcastState).not.toHaveBeenCalled();
    expect(mockBroadcastToTournament).toHaveBeenCalledWith(12, {
      type: "reset_data_completed",
      tournamentId: 12,
      resetAt: "2026-12-06T17:00:00.000Z",
    });
  });

  it("broadcasts fresh auction_state after first-time activate-live and skips on idempotent retry", async () => {
    const first = await request(app)
      .post("/tournaments/12/activate-live")
      .send({ confirmation: true });

    expect(first.status).toBe(200);
    expect(mockBroadcastState).toHaveBeenCalledWith(12, ["bids", "purses", "players"]);

    vi.clearAllMocks();
    mockExecuteActivateLive.mockResolvedValueOnce({
      ok: true,
      tournamentId: 12,
      officialActivatedAt: "2026-12-06T17:05:00.000Z",
      alreadyActivated: true,
      message: "Tournament is already officially activated.",
    });

    const retry = await request(app)
      .post("/tournaments/12/activate-live")
      .send({ confirmation: true });

    expect(retry.status).toBe(200);
    expect(mockBroadcastState).not.toHaveBeenCalled();
  });
});
