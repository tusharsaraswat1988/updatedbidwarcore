import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbState, broadcastCalls, makeMockDb } = vi.hoisted(() => {
  const dbState = {
    tournament: {
      id: 42,
      name: "Premier League",
      sport: "cricket",
      minBid: 100000,
      auctionUnit: "rupee",
      auctionEnabled: true,
      scoringEnabled: true,
    },
    categories: [{ id: 1, tournamentId: 42, name: "Marquee", minBid: 200000, sortOrder: 1 }],
    teams: [{ id: 10, tournamentId: 42, name: "Lions", shortCode: "LIO", color: "#f59e0b" }],
    players: [] as Array<Record<string, any>>,
    sports: [{ id: 1, slug: "cricket", active: true }],
    sportRoles: [{ id: 1, sportId: 1, roleName: "Batsman", active: true, displayOrder: 1 }],
  };

  const broadcastCalls: Array<{ tournamentId: number; payload: unknown }> = [];

  function makeMockDb(tables: Record<string, unknown>) {
    return {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          let rows: any[] = [];
          if (table === tables.tournamentsTable) rows = [dbState.tournament];
          else if (table === tables.categoriesTable) rows = dbState.categories;
          else if (table === tables.teamsTable) rows = dbState.teams;
          else if (table === tables.playersTable) rows = dbState.players;
          else if (table === tables.sportsTable) rows = dbState.sports;
          else if (table === tables.sportRolesTable) rows = dbState.sportRoles;
          const makeChain = (): any => {
            const p: any = Promise.resolve(rows);
            p.where = vi.fn(() => makeChain());
            p.orderBy = vi.fn(() => Promise.resolve(rows));
            p.limit = vi.fn(async () => rows.slice(0, 1));
            return p;
          };
          return makeChain();
        }),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn(async (vals: any) => {
          if (table === tables.playersTable) {
            dbState.players.push({ id: 500 + dbState.players.length, ...vals });
          }
          return [vals];
        }),
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(async () => []),
        })),
      })),
    };
  }

  return { dbState, broadcastCalls, makeMockDb };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeMockDb(actual as unknown as Record<string, unknown>),
  };
});

vi.mock("../middleware/require-organizer", () => ({
  canAccessPrivateTournamentData: async () => true,
  requireTournamentOrganizer: async () => true,
}));

vi.mock("../lib/master-sports/cricket-roster", () => ({
  listCricketMasterTeams: vi.fn(async () => []),
  listCricketMasterPlayers: vi.fn(async () => []),
  listCricketSquadPlayers: vi.fn(async () => []),
  syncCricketRosterFromAuction: vi.fn(async () => {}),
  invalidateCricketRosterCache: vi.fn(),
  onAuctionPlayerRosterChangedAsync: vi.fn(async () => {}),
}));

vi.mock("../lib/scoring-broadcast", () => ({
  broadcastScoringState: vi.fn((tournamentId: number, payload: unknown) => {
    broadcastCalls.push({ tournamentId, payload });
  }),
}));

vi.mock("../lib/player-serial", () => ({
  allocateNextPlayerSerialNo: vi.fn(async () => 1),
}));

import playersRouter from "../routes/players";
import cricketMasterSportsRouter from "../routes/cricket-master-sports";
import {
  getLocalInstanceId,
  publishRealtimeMessage,
  subscribeRealtimeBus,
  type RealtimeMessage,
} from "../lib/scoring-realtime-bus";

async function requestApp(
  router: express.Router,
  mountPath: string,
  method: "GET" | "POST",
  urlPath: string,
  body?: Record<string, unknown>,
) {
  const app = express();
  app.use(express.json());
  app.use(mountPath, router);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const contentType = res.headers.get("content-type") ?? "";
    const text = await res.text();
    return { status: res.status, contentType, text };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("Phase 6 API TypeScript & Functional Verification (P1-4)", () => {
  beforeEach(() => {
    dbState.players = [];
    broadcastCalls.length = 0;
  });

  it("GET /tournaments/:id/players/template exports CSV and XLSX without nonexistent currency column", async () => {
    const csvRes = await requestApp(
      playersRouter,
      "/",
      "GET",
      "/tournaments/42/players/template?format=csv",
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.contentType).toContain("text/csv");

    const xlsxRes = await requestApp(
      playersRouter,
      "/",
      "GET",
      "/tournaments/42/players/template?format=xlsx",
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.contentType).toContain("spreadsheetml.sheet");
  });

  it("POST /tournaments/:id/cricket-master/bulk-roster-import broadcasts structured { type: 'roster_synced' } object", async () => {
    const res = await requestApp(
      cricketMasterSportsRouter,
      "/tournaments/:id/cricket-master",
      "POST",
      "/tournaments/42/cricket-master/bulk-roster-import",
      {
        players: [{ name: "Virat Sharma", teamId: 10, role: "Batsman" }],
      },
    );

    expect(res.status).toBe(200);
    expect(JSON.parse(res.text)).toMatchObject({
      ok: true,
      createdCount: 1,
    });
    expect(broadcastCalls).toEqual([
      { tournamentId: 42, payload: { type: "roster_synced" } },
    ]);
  });

  it("scoring-realtime-bus local publish & subscribe delivers structured payloads cleanly", () => {
    const received: RealtimeMessage[] = [];
    const unsubscribe = subscribeRealtimeBus((msg) => {
      if (msg.tournamentId === 42) received.push(msg);
    });
    try {
      publishRealtimeMessage(42, "scoring", { type: "roster_synced" }, 12);
      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({
        channel: "scoring",
        tournamentId: 42,
        instanceId: getLocalInstanceId(),
        payload: { type: "roster_synced" },
        sequence: 12,
      });
    } finally {
      unsubscribe();
    }
  });
});
