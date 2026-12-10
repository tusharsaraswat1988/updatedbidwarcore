import { describe, it, expect } from "vitest";
import type { LedPlayer, LedTeam } from "@/lib/led-view/types";
import {
  computeTopSoldLayout,
  computeTopSoldLeaderboard,
} from "../ipl/IplTopSoldPlayersScreen";

const TEAMS: LedTeam[] = [
  {
    id: "1",
    name: "Lucknow Super Giants",
    short: "LSG",
    color: "#06B6D4",
    purse: 140000000,
    totalPurse: 200000000,
    purseUsed: 60000000,
    logoUrl: null,
    playersBought: 5,
    playersSold: 5,
    retainedCount: 0,
    reservedAmount: 10000000,
    maxBidAllowed: 40000000,
    slotsRemaining: 5,
    minimumSquadSize: 10,
    maximumSquadSize: 15,
    squadCap: 15,
    lastPurchase: null,
  },
  {
    id: "2",
    name: "Kashi Royals",
    short: "KRR",
    color: "#3B82F6",
    purse: 120000000,
    totalPurse: 200000000,
    purseUsed: 80000000,
    logoUrl: "https://example.com/krr.png",
    playersBought: 6,
    playersSold: 6,
    retainedCount: 0,
    reservedAmount: 8000000,
    maxBidAllowed: 35000000,
    slotsRemaining: 4,
    minimumSquadSize: 10,
    maximumSquadSize: 15,
    squadCap: 15,
    lastPurchase: null,
  },
];

function makePlayer(
  id: string,
  opts: Partial<LedPlayer> & { serialNo: number },
): LedPlayer {
  return {
    id,
    name: opts.name ?? `Player ${id}`,
    roleRaw: opts.roleRaw ?? "All-Rounder",
    specs: [],
    basePrice: opts.basePrice ?? 1000000,
    city: "Lucknow",
    age: 24,
    serialNo: opts.serialNo,
    portrait: "",
    gender: "male",
    status: opts.status ?? "sold",
    soldToTeamId: opts.soldToTeamId ?? "1",
    soldPrice: opts.soldPrice !== undefined ? opts.soldPrice : 10000000,
    achievements: "",
    categoryName: "Marquee",
    playerTag: null,
  };
}

describe("computeTopSoldLeaderboard", () => {
  it("handles no ties and sorts descending by soldPrice", () => {
    const players: LedPlayer[] = [
      makePlayer("p1", { serialNo: 1, soldPrice: 5000000 }),
      makePlayer("p2", { serialNo: 2, soldPrice: 20000000, soldToTeamId: "2" }),
      makePlayer("p3", { serialNo: 3, soldPrice: 12000000 }),
      makePlayer("p4", { serialNo: 4, soldPrice: 15000000 }),
      makePlayer("p5", { serialNo: 5, soldPrice: 9000000 }),
      makePlayer("p6", { serialNo: 6, soldPrice: 3000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result.map((e) => ({ id: e.player.id, rank: e.rank, price: e.soldPrice }))).toEqual([
      { id: "p2", rank: 1, price: 20000000 },
      { id: "p4", rank: 2, price: 15000000 },
      { id: "p3", rank: 3, price: 12000000 },
      { id: "p5", rank: 4, price: 9000000 },
      { id: "p1", rank: 5, price: 5000000 },
    ]);
    expect(result[0]?.team?.name).toBe("Kashi Royals");
  });

  it("handles tie at rank 1 using competition ranking (1, 1, 3, 4, 5)", () => {
    const players: LedPlayer[] = [
      makePlayer("p1", { serialNo: 15, soldPrice: 25000000 }),
      makePlayer("p2", { serialNo: 7, soldPrice: 25000000 }),
      makePlayer("p3", { serialNo: 3, soldPrice: 18000000 }),
      makePlayer("p4", { serialNo: 4, soldPrice: 14000000 }),
      makePlayer("p5", { serialNo: 5, soldPrice: 10000000 }),
      makePlayer("p6", { serialNo: 6, soldPrice: 8000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result.map((e) => ({ id: e.player.id, rank: e.rank }))).toEqual([
      { id: "p2", rank: 1 }, // deterministic secondary order by serialNo (7 < 15)
      { id: "p1", rank: 1 },
      { id: "p3", rank: 3 },
      { id: "p4", rank: 4 },
      { id: "p5", rank: 5 },
    ]);
  });

  it("handles tie at rank 2 using competition ranking (1, 2, 2, 4, 5)", () => {
    const players: LedPlayer[] = [
      makePlayer("p1", { serialNo: 1, soldPrice: 30000000 }),
      makePlayer("p2", { serialNo: 20, soldPrice: 20000000 }),
      makePlayer("p3", { serialNo: 10, soldPrice: 20000000 }),
      makePlayer("p4", { serialNo: 4, soldPrice: 15000000 }),
      makePlayer("p5", { serialNo: 5, soldPrice: 12000000 }),
      makePlayer("p6", { serialNo: 6, soldPrice: 9000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result.map((e) => ({ id: e.player.id, rank: e.rank }))).toEqual([
      { id: "p1", rank: 1 },
      { id: "p3", rank: 2 },
      { id: "p2", rank: 2 },
      { id: "p4", rank: 4 },
      { id: "p5", rank: 5 },
    ]);
  });

  it("includes all players tied at rank 5 without truncating to 5 rows", () => {
    const players: LedPlayer[] = [
      makePlayer("p1", { serialNo: 1, soldPrice: 30000000 }),
      makePlayer("p2", { serialNo: 2, soldPrice: 25000000 }),
      makePlayer("p3", { serialNo: 3, soldPrice: 20000000 }),
      makePlayer("p4", { serialNo: 4, soldPrice: 15000000 }),
      makePlayer("p5", { serialNo: 30, soldPrice: 10000000 }),
      makePlayer("p6", { serialNo: 10, soldPrice: 10000000 }),
      makePlayer("p7", { serialNo: 20, soldPrice: 10000000 }),
      makePlayer("p8", { serialNo: 8, soldPrice: 5000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result).toHaveLength(7);
    expect(result.map((e) => ({ id: e.player.id, rank: e.rank }))).toEqual([
      { id: "p1", rank: 1 },
      { id: "p2", rank: 2 },
      { id: "p3", rank: 3 },
      { id: "p4", rank: 4 },
      { id: "p6", rank: 5 },
      { id: "p7", rank: 5 },
      { id: "p5", rank: 5 },
    ]);
  });

  it("handles multiple ties (1, 2, 2, 4, 5, 5, 7) and excludes rank 7", () => {
    const players: LedPlayer[] = [
      makePlayer("p1", { serialNo: 1, soldPrice: 50000000 }),
      makePlayer("p2", { serialNo: 2, soldPrice: 40000000 }),
      makePlayer("p3", { serialNo: 3, soldPrice: 40000000 }),
      makePlayer("p4", { serialNo: 4, soldPrice: 30000000 }),
      makePlayer("p5", { serialNo: 5, soldPrice: 20000000 }),
      makePlayer("p6", { serialNo: 6, soldPrice: 20000000 }),
      makePlayer("p7", { serialNo: 7, soldPrice: 10000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result.map((e) => ({ id: e.player.id, rank: e.rank }))).toEqual([
      { id: "p1", rank: 1 },
      { id: "p2", rank: 2 },
      { id: "p3", rank: 2 },
      { id: "p4", rank: 4 },
      { id: "p5", rank: 5 },
      { id: "p6", rank: 5 },
    ]);
  });

  it("returns fewer than five rows when fewer than five sold players exist", () => {
    const players: LedPlayer[] = [
      makePlayer("p1", { serialNo: 1, soldPrice: 15000000 }),
      makePlayer("p2", { serialNo: 2, soldPrice: 8000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result).toHaveLength(2);
    expect(result.map((e) => e.rank)).toEqual([1, 2]);
  });

  it("returns empty array when no players are sold", () => {
    const result = computeTopSoldLeaderboard([], TEAMS);
    expect(result).toEqual([]);
  });

  it("excludes unsold, retained, queued, live, and zero-price players", () => {
    const players: LedPlayer[] = [
      makePlayer("p-retained", { serialNo: 1, status: "retained", soldPrice: 99000000 }),
      makePlayer("p-unsold", { serialNo: 2, status: "unsold", soldPrice: 88000000 }),
      makePlayer("p-queue", { serialNo: 3, status: "queue", soldPrice: 77000000 }),
      makePlayer("p-live", { serialNo: 4, status: "live", soldPrice: 66000000 }),
      makePlayer("p-zero", { serialNo: 5, status: "sold", soldPrice: 0 }),
      makePlayer("p-null", { serialNo: 6, status: "sold", soldPrice: null }),
      makePlayer("p-valid", { serialNo: 7, status: "sold", soldPrice: 12000000 }),
    ];

    const result = computeTopSoldLeaderboard(players, TEAMS);
    expect(result).toHaveLength(1);
    expect(result[0]?.player.id).toBe("p-valid");
    expect(result[0]?.rank).toBe(1);
  });

  it("updates leaderboard positions dynamically when live auction updates arrive", () => {
    const initial: LedPlayer[] = [
      makePlayer("p1", { serialNo: 1, soldPrice: 20000000 }),
      makePlayer("p2", { serialNo: 2, soldPrice: 15000000 }),
      makePlayer("p3", { serialNo: 3, status: "live", soldPrice: null }),
    ];

    expect(computeTopSoldLeaderboard(initial, TEAMS).map((e) => e.player.id)).toEqual(["p1", "p2"]);

    const updated: LedPlayer[] = [
      initial[0]!,
      initial[1]!,
      makePlayer("p3", { serialNo: 3, status: "sold", soldPrice: 28000000, soldToTeamId: "2" }),
    ];

    const afterSale = computeTopSoldLeaderboard(updated, TEAMS);
    expect(afterSale.map((e) => ({ id: e.player.id, rank: e.rank }))).toEqual([
      { id: "p3", rank: 1 },
      { id: "p1", rank: 2 },
      { id: "p2", rank: 3 },
    ]);
  });
});

describe("computeTopSoldLayout", () => {
  it("fits 5 rows cleanly on 1080p and 720p without pagination", () => {
    const fhd = computeTopSoldLayout(760, 5);
    expect(fhd.needsPagination).toBe(false);
    expect(fhd.pageSize).toBe(5);
    expect(fhd.rowHeightPx).toBeGreaterThanOrEqual(100);

    const hd = computeTopSoldLayout(480, 5);
    expect(hd.needsPagination).toBe(false);
    expect(hd.pageSize).toBe(5);
    expect(hd.rowHeightPx).toBeGreaterThanOrEqual(70);
  });

  it("fits 7 tied rows on one screen when legible, and paginates only for very large tie groups", () => {
    const sevenRowsFhd = computeTopSoldLayout(760, 7);
    expect(sevenRowsFhd.needsPagination).toBe(false);
    expect(sevenRowsFhd.pageSize).toBe(7);
    expect(sevenRowsFhd.rowHeightPx).toBeGreaterThanOrEqual(54);

    const hugeTieHd = computeTopSoldLayout(460, 15);
    expect(hugeTieHd.needsPagination).toBe(true);
    expect(hugeTieHd.pageSize).toBeGreaterThanOrEqual(5);
    expect(hugeTieHd.rowHeightPx).toBeGreaterThanOrEqual(54);
  });
});
