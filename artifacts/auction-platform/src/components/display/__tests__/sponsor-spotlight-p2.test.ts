import { describe, expect, it } from "vitest";
import {
  buildAuctionSpotlightSnapshot,
  buildSpotlightKpis,
  chunkTeamsForCarousel,
  getLiveViewerQrTarget,
  getStageBeaconMessages,
} from "../v1/SponsorSpotlight";
import type { LedView } from "@/lib/led-view/types";

function makeMinimalLedView(overrides: Partial<LedView> = {}): LedView {
  return {
    state: {
      currentBid: 0,
      isBidding: false,
      countdown: 30,
      teams: [
        {
          id: "1",
          name: "Alpha Strikers",
          short: "ALS",
          color: "#ff0000",
          purse: 1_000_000,
          totalPurse: 1_000_000,
          purseUsed: 0,
          logoUrl: null,
          playersBought: 0,
          playersSold: 0,
          retainedCount: 0,
          reservedAmount: 0,
          maxBidAllowed: 1_000_000,
          slotsRemaining: 10,
          minimumSquadSize: 10,
          maximumSquadSize: 12,
          squadCap: 12,
          lastPurchase: null,
        },
        {
          id: "2",
          name: "Beta Kings",
          short: "BTK",
          color: "#00ff00",
          purse: 800_000,
          totalPurse: 1_000_000,
          purseUsed: 200_000,
          logoUrl: null,
          playersBought: 1,
          playersSold: 1,
          retainedCount: 0,
          reservedAmount: 0,
          maxBidAllowed: 800_000,
          slotsRemaining: 9,
          minimumSquadSize: 10,
          maximumSquadSize: 12,
          squadCap: 12,
          lastPurchase: null,
        },
      ],
      players: [],
      log: [],
      lastSold: null,
    },
    currentPlayer: null,
    leadingTeam: null,
    hasTeamBid: false,
    remaining: 83,
    totalPlayers: 83,
    derivedState: "idle",
    currentBidLabel: "0",
    basePriceLabel: "0",
    nextMinLabel: "0",
    incrementLabel: "0",
    ladder: [],
    uniqueBidders: 0,
    tournament: {
      id: 42,
      name: "Vyapari Network Cricket League 4.0",
      organizer: "Vyapari Network",
      venue: "Surat Arena",
      date: "Dec 2026",
      logoUrl: null,
      auctionUnit: "inr_lakh",
      isTrial: false,
    },
    roleLabel: "Player",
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
    auctionStatus: "draft",
    teamPurseViewActive: false,
    displayOverlay: null,
    displayPlayerFilter: null,
    playerFilterLabel: "All Players",
    teamSquads: [],
    filteredPlayers: [],
    topSoldPlayers: [],
    timerCeiling: 30,
    minimumBid: 1000,
    loading: false,
    error: null,
    connectionStatus: "connected",
    ...overrides,
  };
}

describe("SponsorSpotlight P2 auction snapshot & KPI bar", () => {
  it("computes pre-auction KPIs (Player Pool, Franchises, Total Purse)", () => {
    const view = makeMinimalLedView();
    const snapshot = buildAuctionSpotlightSnapshot(view);
    const kpis = buildSpotlightKpis(snapshot);

    expect(snapshot.tournamentId).toBe(42);
    expect(snapshot.venue).toBe("Surat Arena");
    expect(snapshot.teams?.map((t) => t.short)).toEqual(["ALS", "BTK"]);
    expect(kpis.map((k) => k.label)).toEqual([
      "Player Pool",
      "Franchises",
      "Total Purse",
    ]);
    expect(kpis[0]?.value).toBe("83");
    expect(kpis[1]?.value).toBe("2");
  });

  it("switches to live auction KPIs (Players Sold, Purse Left, Top Bid) once players are sold", () => {
    const view = makeMinimalLedView({
      remaining: 80,
      state: {
        ...makeMinimalLedView().state,
        players: [
          {
            id: "101",
            name: "Virat Sharma",
            roleRaw: "Batsman",
            specs: [],
            basePrice: 50_000,
            city: "Surat",
            age: 24,
            serialNo: 1,
            portrait: "",
            gender: "male",
            status: "sold",
            soldToTeamId: "2",
            soldPrice: 200_000,
            achievements: "",
            categoryName: "Marquee",
            playerTag: null,
          },
        ],
      },
      topSoldPlayers: [
        {
          id: "101",
          name: "Virat Sharma",
          roleRaw: "Batsman",
          portrait: "",
          soldPrice: 200_000,
          soldPriceLabel: "2L",
          team: null,
        },
      ],
    });

    const snapshot = buildAuctionSpotlightSnapshot(view);
    const kpis = buildSpotlightKpis(snapshot);

    expect(kpis.map((k) => k.label)).toEqual([
      "Players Sold",
      "Franchises",
      "Purse Left",
      "Top Bid",
    ]);
    expect(kpis[0]).toMatchObject({ value: "1 / 83", sublabel: "80 Left" });
    expect(kpis[3]).toMatchObject({ sublabel: "Virat Sharma", highlight: true });
  });

  it("chunks competing franchises for animated carousel and generates stage beacon messages", () => {
    const view = makeMinimalLedView();
    const snapshot = buildAuctionSpotlightSnapshot(view);
    expect(getStageBeaconMessages(snapshot)[0]).toBe("Pre-Auction · Starting Soon");

    const teams = Array.from({ length: 6 }, (_, i) => ({
      id: String(i + 1),
      name: `Franchise ${i + 1}`,
      short: `F${i + 1}`,
      color: "#F7DF8A",
      logoUrl: null,
    }));
    const pages = chunkTeamsForCarousel(teams, 3);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toHaveLength(3);
    expect(pages[1]).toHaveLength(3);
  });

  it("builds fan.bidwar.in QR URL using auctionCode when present and numeric ID fallback", () => {
    expect(getLiveViewerQrTarget(undefined)).toBeNull();
    expect(getLiveViewerQrTarget(0)).toBeNull();

    const byCode = getLiveViewerQrTarget(42, "ISPCL2026");
    expect(byCode?.url).toBe("https://fan.bidwar.in/ISPCL2026");
    expect(byCode?.displayLabel).toBe("fan.bidwar.in/ISPCL2026");

    const byId = getLiveViewerQrTarget(42, null);
    expect(byId?.url).toBe("https://fan.bidwar.in/42");
    expect(byId?.displayLabel).toBe("fan.bidwar.in/42");
  });
});
