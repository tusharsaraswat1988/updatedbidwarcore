import { describe, expect, it } from "vitest";
import {
  buildAuctionSpotlightSnapshot,
  getStageBeaconMessages,
  isSpotlightAuctionLive,
} from "../v1/SponsorSpotlight";
import type { LedView } from "@/lib/led-view/types";

function makeBaseView(overrides: Partial<LedView> = {}): LedView {
  return {
    state: {
      currentBid: 0,
      isBidding: false,
      countdown: 0,
      teams: [],
      players: [],
      log: [],
      lastSold: null,
    },
    currentPlayer: null,
    leadingTeam: null,
    hasTeamBid: false,
    remaining: 20,
    totalPlayers: 20,
    derivedState: "idle",
    currentBidLabel: "—",
    basePriceLabel: "—",
    nextMinLabel: "—",
    incrementLabel: "",
    ladder: [],
    uniqueBidders: 0,
    tournament: {
      id: 1,
      name: "Premier League",
      organizer: "",
      venue: "",
      date: "",
      logoUrl: null,
      isTrial: false,
      featuresJson: null,
    },
    roleLabel: "",
    sponsors: [],
    branding: null,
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
    banner: { enabled: false, url: null, fit: "contain" },
    teamSquads: [],
    filteredPlayers: [],
    topSoldPlayers: [],
    timerCeiling: 30,
    minimumBid: 0,
    loading: false,
    error: null,
    connectionStatus: "connected",
    ...overrides,
  };
}

describe("SponsorSpotlight live transition after Start Auction", () => {
  it("reports pre-auction messages when auctionStatus is idle", () => {
    const snapshot = buildAuctionSpotlightSnapshot(makeBaseView({ auctionStatus: "idle" }));
    expect(isSpotlightAuctionLive(snapshot)).toBe(false);
    expect(getStageBeaconMessages(snapshot)).toEqual([
      "Pre-Auction · Starting Soon",
      "Franchises Ready in the Arena",
      "Bidding Begins Shortly",
    ]);
  });

  it("switches immediately to live starting messages when auctionStatus becomes active", () => {
    const snapshot = buildAuctionSpotlightSnapshot(makeBaseView({ auctionStatus: "active" }));
    expect(isSpotlightAuctionLive(snapshot)).toBe(true);
    expect(getStageBeaconMessages(snapshot)).toEqual([
      "Auction is Live · Starting Now",
      "First Player Coming Up",
      "Bidding Floor Open · Get Ready",
    ]);
  });

  it("shows next-lot live messages mid-auction when some players are already sold", () => {
    const view = makeBaseView({
      auctionStatus: "active",
      remaining: 15,
      totalPlayers: 20,
      state: {
        currentBid: 0,
        isBidding: false,
        countdown: 0,
        teams: [],
        players: [
          {
            id: "1",
            name: "Player 1",
            roleRaw: "Batsman",
            specs: [],
            basePrice: 1000,
            city: "",
            age: 25,
            serialNo: 1,
            portrait: "",
            gender: "male",
            status: "sold",
            soldToTeamId: "1",
            soldPrice: 2000,
            achievements: "",
          },
        ],
        log: [],
        lastSold: null,
      },
    });
    const snapshot = buildAuctionSpotlightSnapshot(view);
    expect(isSpotlightAuctionLive(snapshot)).toBe(true);
    expect(getStageBeaconMessages(snapshot)).toEqual([
      "Auction is Live · Next Lot Incoming",
      "Bidding Floor Open",
      "Franchises Ready",
    ]);
  });
});
