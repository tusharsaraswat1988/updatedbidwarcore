import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbState, makeMockDb } = vi.hoisted(() => {
  const dbState = {
    tournament: {
      id: 25,
      name: "BidWar Premier League",
      sport: "cricket",
      minBid: 10000,
      auctionUnit: "points",
      auctionEnabled: true,
      scoringEnabled: false,
      status: "setup",
      bidValueMode: "system",
      bidValueOptions: null,
      playerRegistrationMode: "organizer",
      registrationCategoryMode: "organizer",
      registrationDeadline: null,
      registrationLimit: null,
      enableRegistrationPayment: false,
      registrationFee: null,
      upiId: null,
      paymentVerificationMethod: null,
      enableRegistrationDeclaration: false,
      registrationDeclarationText: null,
      registrationFieldsJson: null,
      matchDates: null,
      organizerId: 7,
      logoUrl: null,
    },
    sourceTournament: {
      id: 12,
      name: "Previous League",
      sport: "cricket",
      minBid: 10000,
    },
    categories: [] as Array<Record<string, any>>,
    teams: [] as Array<Record<string, any>>,
    players: [] as Array<Record<string, any>>,
    nextPlayerId: 100,
    nextSerialNo: 1,
  };

  function extractConditionNumbers(cond: unknown): number[] {
    const nums: number[] = [];
    const seen = new Set<unknown>();
    function walk(node: unknown) {
      if (node == null || seen.has(node)) return;
      if (typeof node === "number") {
        nums.push(node);
        return;
      }
      if (typeof node !== "object") return;
      seen.add(node);
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (typeof obj.value === "number") nums.push(obj.value);
      if (typeof obj.right === "number") nums.push(obj.right);
      if (Array.isArray(obj.queryChunks)) {
        for (const chunk of obj.queryChunks) walk(chunk);
      }
    }
    walk(cond);
    return nums;
  }

  function makeMockDb(tables: Record<string, unknown>) {
    function selectRows(table: unknown, whereCond?: unknown): any[] {
      if (table === tables.tournamentsTable) return [dbState.tournament];
      if (table === tables.categoriesTable) return dbState.categories;
      if (table === tables.teamsTable) return dbState.teams;
      if (table === tables.organizersTable) return [];
      if (table === tables.globalPlayersTable) return [];
      if (table === tables.playersTable) {
        const nums = extractConditionNumbers(whereCond);
        // Filter by tournamentId when present, and also by id when querying a single player
        let filtered = dbState.players;
        if (nums.includes(dbState.sourceTournament.id) && !nums.includes(dbState.tournament.id)) {
          filtered = filtered.filter((p) => p.tournamentId === dbState.sourceTournament.id);
        } else if (nums.includes(dbState.tournament.id)) {
          filtered = filtered.filter((p) => p.tournamentId === dbState.tournament.id);
        }
        const playerIdMatch = nums.find((n) => n >= 100 && filtered.some((p) => p.id === n));
        if (playerIdMatch !== undefined) {
          filtered = filtered.filter((p) => p.id === playerIdMatch);
        }
        return filtered;
      }
      return [];
    }

    return {
      select: vi.fn((fields?: Record<string, unknown>) => ({
        from: vi.fn((table: unknown) => {
          const project = (rows: any[]) => {
            if (!fields || typeof fields !== "object") return rows;
            return rows.map((row) => {
              const out: Record<string, unknown> = {};
              for (const [alias, col] of Object.entries(fields)) {
                if (col === (tables.playersTable as Record<string, unknown>).mobileNumber) out[alias] = row.mobileNumber;
                else if (col === (tables.playersTable as Record<string, unknown>).name) out[alias] = row.name;
                else if (col === (tables.playersTable as Record<string, unknown>).id) out[alias] = row.id;
                else if (col === (tables.playersTable as Record<string, unknown>).tournamentId) out[alias] = row.tournamentId;
                else if (typeof col === "string" && col in row) out[alias] = row[col];
              }
              return out;
            });
          };
          let currentRows = project(selectRows(table));
          const makeChain = (): any => {
            const p: any = Promise.resolve(currentRows);
            p.where = vi.fn((cond: unknown) => {
              currentRows = project(selectRows(table, cond));
              return makeChain();
            });
            p.orderBy = vi.fn(() => Promise.resolve(currentRows));
            p.limit = vi.fn(async (n: number) => currentRows.slice(0, n));
            return p;
          };
          return makeChain();
        }),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: any) => {
          const inserted =
            table === tables.playersTable
              ? (() => {
                  const row = {
                    id: dbState.nextPlayerId++,
                    serialNo: vals.serialNo ?? dbState.nextSerialNo++,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                    ...vals,
                  };
                  dbState.players.push(row);
                  return [row];
                })()
              : [vals];
          const returning = vi.fn(async () => inserted);
          const p: any = Promise.resolve(inserted);
          p.returning = returning;
          return p;
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Record<string, unknown>) => ({
          where: vi.fn((cond: unknown) => {
            let updated: any[] = [];
            if (table === tables.playersTable) {
              const nums = extractConditionNumbers(cond);
              const pid = nums.find((n) => n >= 100 && dbState.players.some((p) => p.id === n));
              if (pid !== undefined) {
                const idx = dbState.players.findIndex((p) => p.id === pid);
                if (idx !== -1) {
                  dbState.players[idx] = { ...dbState.players[idx], ...patch, updatedAt: new Date() };
                  updated = [dbState.players[idx]];
                }
              }
            }
            const returning = vi.fn(async () => updated);
            const p: any = Promise.resolve(updated);
            p.returning = returning;
            return p;
          }),
        })),
      })),
    };
  }

  return { dbState, makeMockDb };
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

vi.mock("../lib/player-serial", () => ({
  allocateNextPlayerSerialNo: vi.fn(async () => dbState.nextSerialNo++),
  compactTournamentPlayerSerialNos: vi.fn(async () => ({ updated: 0 })),
}));

vi.mock("../lib/player-withdrawal", () => ({
  countActiveRegistrations: vi.fn(async () => dbState.players.filter((p) => p.tournamentId === 25).length),
  reinstateTournamentPlayer: vi.fn(),
  withdrawTournamentPlayer: vi.fn(),
  applyPublicWithdrawnReRegistration: vi.fn(),
}));

vi.mock("../lib/registration-code", () => ({
  findTournamentIdByRegistrationCode: vi.fn(async (code: string) => (code === "BPL25" ? 25 : null)),
}));

vi.mock("../lib/registration-context-service.js", () => ({
  loadTournamentByRegistrationCode: vi.fn(async () => null),
}));

vi.mock("../lib/communication/consent-service", () => ({
  recordConsentGranted: vi.fn(async () => {}),
  recordConsentWithdrawal: vi.fn(async () => {}),
  handlePhoneNumberChange: vi.fn(async () => {}),
}));

vi.mock("../lib/audit-service", () => ({
  auditLog: vi.fn(),
}));

vi.mock("../lib/master-sports/sync", () => ({
  syncAuctionPlayerToMasterAsync: vi.fn(),
}));

vi.mock("../lib/master-sports/cricket-roster", () => ({
  onAuctionPlayerRosterChangedAsync: vi.fn(async () => {}),
}));

vi.mock("../lib/google-sheets-sync-queue.js", () => ({
  scheduleGoogleSheetSync: vi.fn(),
}));

vi.mock("../lib/notifications", () => ({
  notifyAsync: vi.fn(),
}));

vi.mock("../routes/auction", () => ({
  broadcastState: vi.fn(async () => {}),
  invalidateAuctionBuildCache: vi.fn(),
  invalidateStateCache: vi.fn(),
}));

vi.mock("../lib/player-spec-response", () => ({
  persistPlayerSpecificationsDualWrite: vi.fn(async () => {}),
  resolveLegacyFieldsForInsert: vi.fn(async () => ({
    battingStyle: null,
    bowlingStyle: null,
    specialization: null,
  })),
  serializePlayerWithSpecifications: vi.fn(async (p: any) => ({ ...p, specifications: [] })),
  serializePlayersWithSpecifications: vi.fn(async (list: any[]) =>
    list.map((p) => ({ ...p, specifications: [] })),
  ),
}));

vi.mock("../lib/player-specification-service", () => ({
  copyPlayerSpecifications: vi.fn(async () => {}),
  validateRequiredRoleSpecifications: vi.fn(async () => ({ ok: true })),
}));

import playersRouter from "../routes/players";

async function callRoute(
  method: "GET" | "POST" | "PATCH",
  urlPath: string,
  body?: Record<string, unknown>,
) {
  const app = express();
  app.use(express.json());
  app.use("/api", playersRouter);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/api${urlPath}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as Record<string, any>;
    return { status: res.status, body: json };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("BUG 1: Player Registration & Mobile Deduplication Consistency", () => {
  beforeEach(() => {
    dbState.players = [];
    dbState.nextPlayerId = 100;
    dbState.nextSerialNo = 1;
  });

  it("allows adding two players with the same name and different mobile numbers via POST", async () => {
    const first = await callRoute("POST", "/tournaments/25/players", {
      name: "Tushar Saraswat",
      mobileNumber: "7054007733",
      role: "Batsman",
    });
    expect(first.status).toBe(201);
    expect(first.body.name).toBe("Tushar Saraswat");
    expect(first.body.mobileNumber).toBe("7054007733");

    const second = await callRoute("POST", "/tournaments/25/players", {
      name: "Tushar Saraswat",
      mobileNumber: "8707488250",
      role: "Batsman",
    });
    expect(second.status).toBe(201);
    expect(second.body.name).toBe("Tushar Saraswat");
    expect(second.body.mobileNumber).toBe("8707488250");
    expect(dbState.players.filter((p) => p.tournamentId === 25)).toHaveLength(2);
  });

  it("blocks duplicate normalized mobile number even when player name is different", async () => {
    await callRoute("POST", "/tournaments/25/players", {
      name: "Tushar Saraswat",
      mobileNumber: "7054007733",
    });

    const dupDifferentName = await callRoute("POST", "/tournaments/25/players", {
      name: "Different Person",
      mobileNumber: "7054007733",
    });
    expect(dupDifferentName.status).toBe(400);
    expect(dupDifferentName.body.field).toBe("mobileNumber");
    expect(dupDifferentName.body.code).toBe("DUPLICATE_MOBILE");
  });

  it("blocks duplicate when both name and mobile match, and normalizes +91 / 91 / 0 / spaces", async () => {
    await callRoute("POST", "/tournaments/25/players", {
      name: "Tushar Saraswat",
      mobileNumber: "+91 70540-07733",
    });

    for (const variant of ["7054007733", "917054007733", "07054007733", "+917054007733"]) {
      const res = await callRoute("POST", "/tournaments/25/players", {
        name: "Tushar Saraswat",
        mobileNumber: variant,
      });
      expect(res.status).toBe(400);
      expect(res.body.field).toBe("mobileNumber");
    }
    expect(dbState.players).toHaveLength(1);
  });

  it("enforces the same mobile-only deduplication across PATCH, bulk upload, import-candidates, and public register", async () => {
    const p1 = await callRoute("POST", "/tournaments/25/players", {
      name: "Tushar Saraswat",
      mobileNumber: "7054007733",
    });
    const p2 = await callRoute("POST", "/tournaments/25/players", {
      name: "Rohit Sharma",
      mobileNumber: "8707488250",
    });
    expect(p1.status).toBe(201);
    expect(p2.status).toBe(201);

    // PATCH: renaming p2 to match p1's name is allowed
    const patchSameName = await callRoute("PATCH", `/tournaments/25/players/${p2.body.id}`, {
      name: "Tushar Saraswat",
    });
    expect(patchSameName.status).toBe(200);
    expect(patchSameName.body.name).toBe("Tushar Saraswat");

    // PATCH: changing p2's mobile to p1's formatted mobile is blocked
    const patchDupMobile = await callRoute("PATCH", `/tournaments/25/players/${p2.body.id}`, {
      mobileNumber: "+91 7054007733",
    });
    expect(patchDupMobile.status).toBe(400);
    expect(patchDupMobile.body.field).toBe("mobileNumber");

    // Bulk upload: same name + different mobile succeeds; +91 duplicate mobile is rejected
    const bulkRes = await callRoute("POST", "/tournaments/25/players/bulk", {
      players: [
        { name: "Tushar Saraswat", mobileNumber: "9876543210" },
        { name: "Another Name", mobileNumber: "+91 7054007733" },
      ],
    });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.created).toBe(1);
    expect(bulkRes.body.failed).toBe(1);
    expect(bulkRes.body.errors[0]).toContain("already registered");

    // Public registration: same name + different mobile succeeds
    const pubNew = await callRoute("POST", "/register/BPL25", {
      name: "Tushar Saraswat",
      mobileNumber: "9988776655",
      role: "Batsman",
      city: "Delhi",
      age: 26,
      gender: "M",
      photoUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
      whatsappConsent: true,
    });
    expect(pubNew.status, JSON.stringify(pubNew.body)).toBe(201);

    // Import candidates: same name + different mobile is NOT flagged as duplicate; same mobile IS
    dbState.players.push(
      {
        id: 901,
        tournamentId: 12,
        serialNo: 1,
        name: "Tushar Saraswat",
        mobileNumber: "9123456789",
        basePrice: 10000,
        status: "available",
        createdAt: new Date(),
      },
      {
        id: 902,
        tournamentId: 12,
        serialNo: 2,
        name: "Different Source Name",
        mobileNumber: "+91 7054007733",
        basePrice: 10000,
        status: "available",
        createdAt: new Date(),
      },
    );
    const importRes = await callRoute(
      "GET",
      "/tournaments/25/import-candidates?sourceTournamentId=12",
    );
    expect(importRes.status).toBe(200);
    const candidates = importRes.body as unknown as Array<{ id: number; isDuplicate: boolean }>;
    expect(candidates.find((c) => c.id === 901)?.isDuplicate).toBe(false);
    expect(candidates.find((c) => c.id === 902)?.isDuplicate).toBe(true);
  });
});
