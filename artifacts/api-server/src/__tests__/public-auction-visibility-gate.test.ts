import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";

vi.mock("../lib/runtime-env", () => ({
  getSessionSecret: () => "test-session-secret-minimum-32-characters-long",
  getRuntimeConfig: () => ({ isProduction: false, appHosts: [] }),
}));

vi.mock("../lib/redis", () => ({
  isRedisEnabled: () => false,
  getRedisCommandClient: () => null,
  getRedisSubscriberClient: () => null,
  markRedisUnavailable: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async () => [],
      }),
    }),
  },
  tournamentsTable: {},
  auctionSessionsTable: {},
}));
import {
  buildPublicGatedAuctionState,
  canViewUnactivatedAuctionState,
  hasAuthorizedTournamentDisplaySession,
  isTournamentAuctionPubliclyVisible,
  sanitizePreActivationPublicPlayers,
  sanitizePreActivationPublicTeams,
} from "../lib/public-auction-visibility";
import { DISPLAY_COOKIE_NAME, signDisplaySessionJwt } from "../lib/jwt";
import {
  addSseClient,
  removeSseClient,
  writeSseToLocalClients,
} from "../lib/broadcast";
import {
  getEventsAfter,
  publishAuctionEvent,
  resetLocalEventStateForTests,
} from "../lib/auction-events";

function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    jwtUser: {},
    cookies: {},
    headers: {},
    ...overrides,
  } as unknown as Request;
}

function createMockSseResponse() {
  const frames: string[] = [];
  const res = {
    write: vi.fn((chunk: string) => {
      frames.push(chunk);
      return true;
    }),
  } as unknown as Response & { frames: string[] };
  (res as any).frames = frames;
  return res;
}

describe("P0 — Public Auction Visibility Gate (officialActivatedAt)", () => {
  beforeEach(() => {
    resetLocalEventStateForTests();
  });

  describe("1 & 3 & 4 & 5. isTournamentAuctionPubliclyVisible", () => {
    it("blocks pre-activation licensed auction (officialActivatedAt is null)", () => {
      expect(
        isTournamentAuctionPubliclyVisible({
          id: 101,
          auctionEnabled: true,
          scoringEnabled: false,
          licenseStatus: "active",
          adminLocked: false,
          officialActivatedAt: null,
          status: "active",
          name: "Premier League 2026",
        }),
      ).toBe(false);
    });

    it("blocks trial / unlicensed auction even if officialActivatedAt were set", () => {
      expect(
        isTournamentAuctionPubliclyVisible({
          id: 102,
          auctionEnabled: true,
          scoringEnabled: false,
          licenseStatus: "trial",
          adminLocked: false,
          officialActivatedAt: new Date("2026-12-01T10:00:00Z"),
          status: "active",
          name: "Trial Cup",
        }),
      ).toBe(false);
    });

    it("blocks emergency admin-locked tournament", () => {
      expect(
        isTournamentAuctionPubliclyVisible({
          id: 103,
          auctionEnabled: true,
          scoringEnabled: false,
          licenseStatus: "active",
          adminLocked: true,
          officialActivatedAt: new Date("2026-12-01T10:00:00Z"),
          status: "active",
          name: "Locked Cup",
        }),
      ).toBe(false);
    });

    it("blocks archived, private, and [test]/[demo] tournaments", () => {
      const base = {
        id: 104,
        auctionEnabled: true,
        scoringEnabled: false,
        licenseStatus: "active",
        adminLocked: false,
        officialActivatedAt: new Date("2026-12-01T10:00:00Z"),
        name: "Official Cup",
      };
      expect(isTournamentAuctionPubliclyVisible({ ...base, status: "archived" })).toBe(false);
      expect(
        isTournamentAuctionPubliclyVisible({
          ...base,
          status: "active",
          featuresJson: { visibility: "private" },
        }),
      ).toBe(false);
      expect(
        isTournamentAuctionPubliclyVisible({ ...base, status: "active", name: "[TEST] Rehearsal" }),
      ).toBe(false);
    });

    it("allows officially activated, licensed, unlocked live/paused/completed tournaments", () => {
      const base = {
        id: 105,
        auctionEnabled: true,
        scoringEnabled: false,
        licenseStatus: "active",
        adminLocked: false,
        officialActivatedAt: new Date("2026-12-01T10:00:00Z"),
        name: "BidWar Championship",
      };
      expect(isTournamentAuctionPubliclyVisible({ ...base, status: "active" })).toBe(true);
      expect(isTournamentAuctionPubliclyVisible({ ...base, status: "paused" })).toBe(true);
      expect(isTournamentAuctionPubliclyVisible({ ...base, status: "completed" })).toBe(true);
    });
  });

  describe("1. buildPublicGatedAuctionState", () => {
    it("returns an intentionally empty non-live state without leaking counters or players", () => {
      const gated = buildPublicGatedAuctionState(777);
      expect(gated.tournamentId).toBe(777);
      expect(gated.status).toBe("idle");
      expect(gated.revision).toBe(0);
      expect(gated.publicVisibilityGated).toBe(true);
      expect(gated.currentPlayer).toBeNull();
      expect(gated.currentBid).toBeNull();
      expect(gated.currentBidTeamId).toBeNull();
      expect(gated.soldPlayersCount).toBe(0);
      expect(gated.unsoldPlayersCount).toBe(0);
      expect(gated.remainingPlayersCount).toBe(0);
      expect(gated.teamPurses).toEqual([]);
      expect(gated.lastAction).toBeNull();
      expect(gated.outcome).toBeNull();
      expect(gated.lastSoldPlayer).toBeNull();
    });
  });

  describe("2 & 7. SSE live filtering and Last-Event-ID replay isolation", () => {
    it("delivers pre-activation events to authorized organizer clients but blocks public SSE clients", async () => {
      const publicRes = createMockSseResponse();
      const orgRes = createMockSseResponse();
      const pubClient = addSseClient(901, publicRes, { isAuthorized: false });
      const orgClient = addSseClient(901, orgRes, { isAuthorized: true });

      try {
        await publishAuctionEvent(
          901,
          {
            type: "bid",
            playerId: 55,
            currentBid: 250000,
            currentBidTeamId: 12,
          },
          { publicVisible: false },
        );

        expect(publicRes.frames).toHaveLength(0);
        expect(orgRes.frames).toHaveLength(1);
        expect(orgRes.frames[0]).toContain('"currentBid":250000');
        expect(orgRes.frames[0]).not.toContain('"publicVisible"');
      } finally {
        removeSseClient(pubClient);
        removeSseClient(orgClient);
      }
    });

    it("delivers officially activated events to both public and authorized SSE clients", async () => {
      const publicRes = createMockSseResponse();
      const orgRes = createMockSseResponse();
      const pubClient = addSseClient(902, publicRes, { isAuthorized: false });
      const orgClient = addSseClient(902, orgRes, { isAuthorized: true });

      try {
        await publishAuctionEvent(
          902,
          {
            type: "bid",
            playerId: 56,
            currentBid: 500000,
            currentBidTeamId: 14,
          },
          { publicVisible: true },
        );

        expect(publicRes.frames).toHaveLength(1);
        expect(orgRes.frames).toHaveLength(1);
        expect(publicRes.frames[0]).toContain('"currentBid":500000');
      } finally {
        removeSseClient(pubClient);
        removeSseClient(orgClient);
      }
    });

    it("does not replay pre-activation events to public Last-Event-ID reconnects", async () => {
      const ev1 = await publishAuctionEvent(
        903,
        { type: "bid", playerId: 10, currentBid: 100000 },
        { publicVisible: false },
      );
      const ev2 = await publishAuctionEvent(
        903,
        { type: "sold", playerId: 10, teamId: 2, amount: 100000 },
        { publicVisible: false },
      );
      const ev3 = await publishAuctionEvent(
        903,
        { type: "bid", playerId: 11, currentBid: 150000 },
        { publicVisible: true },
      );

      expect(ev1.version).toBeLessThan(ev2.version);
      expect(ev2.version).toBeLessThan(ev3.version);

      const publicReplay = await getEventsAfter(903, 0, { includePrivate: false });
      expect(publicReplay).toHaveLength(1);
      expect(publicReplay[0].version).toBe(ev3.version);
      expect(publicReplay[0].currentBid).toBe(150000);

      const orgReplay = await getEventsAfter(903, 0, { includePrivate: true });
      expect(orgReplay).toHaveLength(3);
    });

    it("handles direct writeSseToLocalClients filtering for private frames", () => {
      const publicRes = createMockSseResponse();
      const pubClient = addSseClient(904, publicRes, { isAuthorized: false });
      try {
        writeSseToLocalClients(904, 1, {
          version: 1,
          tournamentId: 904,
          type: "auction_state",
          publicVisible: false,
          state: { currentBid: 999 },
        });
        expect(publicRes.frames).toHaveLength(0);
      } finally {
        removeSseClient(pubClient);
      }
    });
  });

  describe("6. Authorized organizer & player/team sanitization", () => {
    it("allows tournament organizer and admin to view unactivated state", () => {
      const tournament = { id: 400, organizerId: 77 };
      expect(canViewUnactivatedAuctionState(createMockRequest(), tournament)).toBe(false);
      expect(
        canViewUnactivatedAuctionState(
          createMockRequest({ jwtUser: { isAdmin: true } }),
          tournament,
        ),
      ).toBe(true);
      expect(
        canViewUnactivatedAuctionState(
          createMockRequest({ jwtUser: { organizerAccountId: 77 } }),
          tournament,
        ),
      ).toBe(true);
    });

    it("sanitizes rehearsal sold/unsold outcomes from public players and teams", () => {
      const players = sanitizePreActivationPublicPlayers([
        { id: 1, name: "Virat", status: "sold", soldPrice: 500000, soldToTeamId: 10, soldAt: "2026-12-12", isRetained: true },
        { id: 2, name: "Rohit", status: "unsold", soldPrice: null, soldToTeamId: null, soldAt: null, isRetained: false },
      ]);
      expect(players[0]).toMatchObject({
        id: 1,
        status: "available",
        soldPrice: null,
        soldToTeamId: null,
        soldAt: null,
        isRetained: false,
      });
      expect(players[1].status).toBe("available");

      const teams = sanitizePreActivationPublicTeams([
        { id: 10, name: "Titans", totalPurse: 1000000, basePurse: 1000000, purseRemaining: 500000, playersCount: 3 },
      ]);
      expect(teams[0]).toMatchObject({
        id: 10,
        purseRemaining: 1000000,
        playersCount: 0,
      });
    });

    it("allows code-verified venue display session for its scoped tournament only", () => {
      const tournament = { id: 401, organizerId: 77 };
      const otherTournament = { id: 402, organizerId: 77 };
      const token = signDisplaySessionJwt({ tournaments: { "401": true } });

      const displayReq = createMockRequest({
        cookies: { [DISPLAY_COOKIE_NAME]: token },
      });

      expect(hasAuthorizedTournamentDisplaySession(displayReq, 401)).toBe(true);
      expect(hasAuthorizedTournamentDisplaySession(displayReq, 402)).toBe(false);
      expect(canViewUnactivatedAuctionState(displayReq, tournament)).toBe(true);
      expect(canViewUnactivatedAuctionState(displayReq, otherTournament)).toBe(false);

      const tamperedReq = createMockRequest({
        cookies: { [DISPLAY_COOKIE_NAME]: "invalid.jwt.token" },
      });
      expect(hasAuthorizedTournamentDisplaySession(tamperedReq, 401)).toBe(false);
      expect(canViewUnactivatedAuctionState(tamperedReq, tournament)).toBe(false);
    });
  });
});
