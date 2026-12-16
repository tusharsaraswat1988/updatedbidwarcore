import { describe, expect, it } from "vitest";
import type { LedTeam, LedView } from "@/lib/led-view/types";
import { buildAuctionSpotlightSnapshot } from "../v1/SponsorSpotlight";
import {
  FRANCHISE_PAGE_SIZE,
  FRANCHISE_TABLE_GRID_COLS,
  resolveIdleStageMetrics,
} from "../ipl/IplIdleStage";

function makeTeam(id: number, purseUsed = 0, playersBought = 0, retainedCount = 0): LedTeam {
  const totalPurse = 1_500_000;
  const purse = totalPurse - purseUsed;
  return {
    id: String(id),
    name: id === 2 ? "Metro-Sadhana Super Kings" : `Franchise ${id}`,
    short: `F${id}`,
    color: "#3B82F6",
    purse,
    totalPurse,
    purseUsed,
    logoUrl: null,
    playersBought,
    playersSold: Math.max(0, playersBought - retainedCount),
    retainedCount,
    reservedAmount: 0,
    maxBidAllowed: purse,
    slotsRemaining: Math.max(0, 14 - playersBought),
    minimumSquadSize: 14,
    maximumSquadSize: 14,
    squadCap: 14,
    lastPurchase: null,
  };
}

function makeView(overrides: Partial<LedView> = {}): LedView {
  return {
    state: {
      currentBid: 0,
      isBidding: false,
      countdown: 0,
      teams: Array.from({ length: 7 }, (_, i) => makeTeam(i + 1)),
      players: [],
      log: [],
      lastSold: null,
    },
    currentPlayer: null,
    leadingTeam: null,
    hasTeamBid: false,
    remaining: 98,
    totalPlayers: 98,
    soldPlayersCount: 0,
    derivedState: "idle",
    currentBidLabel: "—",
    basePriceLabel: "—",
    nextMinLabel: "—",
    incrementLabel: "",
    ladder: [],
    uniqueBidders: 0,
    tournament: {
      id: 99,
      auctionCode: "VN561411",
      name: "Vyapari Network Cricket League 4.0",
      organizer: "Vyapari Network",
      venue: "Sigra Stadium",
      date: "2026-12-17",
      logoUrl: null,
      auctionUnit: "points",
      isTrial: false,
      featuresJson: { ledDesignSystem: "ipl-style" },
    },
    roleLabel: "",
    sponsors: [],
    branding: null,
    banner: { enabled: false, url: null, fit: "contain" },
    lastOutcome: null,
    toast: null,
    purseBooster: null,
    purseBoosterOverlay: null,
    wheel: { active: false, spinning: false, items: [], winner: null },
    breakInfo: { active: false, endsAt: null, secondsLeft: 0, type: "break", message: null },
    pausedSeconds: null,
    auctionStatus: "idle",
    teamPurseViewActive: false,
    displayOverlay: null,
    displayPlayerFilter: null,
    playerFilterLabel: "All Players",
    teamSquads: [],
    filteredPlayers: [],
    topSoldPlayers: [],
    timerCeiling: 30,
    minimumBid: 10_000,
    loading: false,
    error: null,
    connectionStatus: "connected",
    ...overrides,
  };
}

describe("IplIdleStage metrics and franchise table layout", () => {
  it("shows pre-auction totals when no players are sold or retained", () => {
    const view = makeView();
    const snapshot = buildAuctionSpotlightSnapshot(view);
    const metrics = resolveIdleStageMetrics(snapshot, view.state.teams, "points");

    expect(metrics.statusLabel).toBe("Player Auction · On Deck");
    expect(metrics.poolKpiValue).toBe("98");
    expect(metrics.poolKpiLabel).toBe("Player Pool");
    expect(metrics.purseKpiValue).toBe("1,05,00,000 Pt.");
    expect(metrics.purseKpiLabel).toBe("Total Purse");
  });

  it("aligns Remaining / Pool and Purse Remaining with Top Rail and table when players are retained pre-auction", () => {
    const teams = [
      makeTeam(1, 100_000, 1, 1),
      makeTeam(2, 200_000, 2, 2),
      makeTeam(3, 100_000, 1, 1),
      makeTeam(4, 200_000, 2, 2),
      makeTeam(5, 100_000, 1, 1),
      makeTeam(6, 200_000, 2, 2),
      makeTeam(7, 100_000, 1, 1),
    ];
    const retainedPlayers = Array.from({ length: 10 }, (_, idx) => ({
      id: String(idx + 1),
      name: `Retained ${idx + 1}`,
      roleRaw: "Player",
      specs: [],
      basePrice: 100_000,
      city: "",
      age: 25,
      serialNo: idx + 1,
      portrait: "",
      gender: "male" as const,
      status: "retained" as const,
      soldToTeamId: String((idx % 7) + 1),
      soldPrice: 100_000,
      achievements: "",
      categoryName: null,
      playerTag: null,
    }));

    const view = makeView({
      remaining: 88,
      totalPlayers: 98,
      soldPlayersCount: 0,
      state: {
        ...makeView().state,
        teams,
        players: retainedPlayers,
      },
    });
    const snapshot = buildAuctionSpotlightSnapshot(view);
    const metrics = resolveIdleStageMetrics(snapshot, teams, "points");

    expect(snapshot.retainedPlayers).toBe(10);
    expect(metrics.statusLabel).toBe("Player Auction · On Deck");
    expect(metrics.poolKpiValue).toBe("88 / 98");
    expect(metrics.poolKpiLabel).toBe("Remaining / Pool");
    expect(metrics.purseKpiValue).toBe("95,00,000 Pt.");
    expect(metrics.purseKpiLabel).toBe("Purse Remaining");
  });

  it("uses soldPlayersCount fallback when players list is not yet loaded mid-auction", () => {
    const teams = Array.from({ length: 7 }, (_, i) => makeTeam(i + 1, 100_000, 1, 0));
    const view = makeView({
      auctionStatus: "active",
      remaining: 91,
      totalPlayers: 98,
      soldPlayersCount: 7,
      state: {
        ...makeView().state,
        teams,
        players: [],
      },
    });
    const snapshot = buildAuctionSpotlightSnapshot(view);
    const metrics = resolveIdleStageMetrics(snapshot, teams, "points");

    expect(snapshot.soldPlayers).toBe(7);
    expect(metrics.statusLabel).toBe("Live Auction · Franchise Standings");
    expect(metrics.poolKpiValue).toBe("91 / 98");
    expect(metrics.purseKpiValue).toBe("98,00,000 Pt.");
    expect(metrics.purseKpiLabel).toBe("Purse Remaining");
  });

  it("displays 0 Pt. Purse Remaining when all purse is exhausted", () => {
    const teams = [makeTeam(1, 1_500_000, 14, 0)];
    const view = makeView({
      auctionStatus: "active",
      remaining: 0,
      totalPlayers: 14,
      soldPlayersCount: 14,
      state: {
        ...makeView().state,
        teams,
        players: [],
      },
    });
    const snapshot = buildAuctionSpotlightSnapshot(view);
    const metrics = resolveIdleStageMetrics(snapshot, teams, "points");

    expect(metrics.purseKpiValue).toBe("0 Pt.");
    expect(metrics.purseKpiLabel).toBe("Purse Remaining");
  });

  it("fits up to 8 franchises on a single page and allocates wide name column", () => {
    expect(FRANCHISE_PAGE_SIZE).toBe(8);
    expect(FRANCHISE_TABLE_GRID_COLS).toContain("minmax(0,3.15fr)");
  });
});
