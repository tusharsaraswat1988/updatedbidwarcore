import { describe, it, expect } from "vitest";
import type { LedPlayer } from "@/lib/led-view/types";
import {
  resolveSideAuctionHistoryRows,
  resolveSideCareerMetrics,
  resolveSideHighlights,
  resolveSidePlayerSpecs,
} from "../side/ipl/side-player-intelligence";

const BASE_PLAYER: LedPlayer = {
  id: "42",
  name: "Siddharth Rajagopalachariar",
  roleRaw: "All-Rounder",
  specs: [
    { label: "Batting Hand", value: "Right Hand" },
    { label: "Bowling Style", value: "—" },
    { label: "Experience", value: "State Level" },
  ],
  basePrice: 2000000,
  city: "Varanasi",
  age: 26,
  serialNo: 42,
  portrait: "",
  gender: "male",
  status: "live",
  soldToTeamId: null,
  soldPrice: null,
  achievements: "Player of the Series 2025; Best All-Rounder UP T20\nHat-trick vs Lucknow",
  categoryName: "Marquee",
  playerTag: "captain",
  jerseyNumber: "18",
};

describe("side-player-intelligence", () => {
  it("resolves non-empty player specifications and omits em-dash placeholders", () => {
    const specs = resolveSidePlayerSpecs(BASE_PLAYER);
    expect(specs.map((s) => ({ label: s.label, value: s.value }))).toEqual([
      { label: "Playing Role", value: "All-Rounder" },
      { label: "Batting Hand", value: "Right Hand" },
      { label: "Experience", value: "State Level" },
      { label: "Age", value: "26 Yrs" },
      { label: "City", value: "Varanasi" },
      { label: "Jersey #", value: "#18" },
      { label: "Category", value: "Marquee" },
    ]);
  });

  it("returns null career metrics when matches are 0 or stats are unavailable", () => {
    expect(resolveSideCareerMetrics(null)).toBeNull();
    expect(
      resolveSideCareerMetrics({
        globalPlayer: { id: "gp_1", name: "Test" },
        careerStats: { matches: 0, runs: 0, wickets: 0 },
        manOfTheMatchCount: 0,
        tournaments: [],
      }),
    ).toBeNull();
  });

  it("maps real cricket career statistics without fabricating missing fields", () => {
    const metrics = resolveSideCareerMetrics({
      globalPlayer: { id: "gp_1", name: "Test" },
      careerStats: {
        matches: 24,
        runs: 842,
        wickets: 19,
        battingAverage: 42.1,
        strikeRate: 148.5,
        economy: 7.12,
      },
      manOfTheMatchCount: 3,
      tournaments: [{ id: 1, name: "Premier League 2025" }],
    });

    expect(metrics).toEqual([
      { id: "matches", label: "Matches", value: "24", highlight: true },
      { id: "runs", label: "Runs", value: "842", highlight: true },
      { id: "bat-avg", label: "Bat Avg", value: "42.1" },
      { id: "sr", label: "Strike Rate", value: "148.5" },
      { id: "wickets", label: "Wickets", value: "19", highlight: true },
      { id: "econ", label: "Economy", value: "7.12" },
      { id: "mom", label: "POTM", value: "3", highlight: true },
    ]);
  });

  it("formats prior auction history rows and concise highlights", () => {
    const rows = resolveSideAuctionHistoryRows({
      records: [
        {
          tournamentId: 2,
          tournamentName: "Varanasi Cup 2025",
          tournamentStatus: "completed",
          soldPrice: 1500000,
          buyingTeamName: "Lucknow Super Giants",
          buyingTeamColor: "#06B6D4",
          isTop5: true,
          auctionUnit: "points",
        },
      ],
      totalSoldAppearances: 1,
      bestSoldRecord: null,
      lastSoldRecord: null,
      hasTop5Badge: true,
      isBestTop5: true,
    });

    expect(rows).toEqual([
      {
        id: "2-0",
        teamName: "Lucknow Super Giants",
        teamColor: "#06B6D4",
        tournamentName: "Varanasi Cup 2025",
        soldPriceLabel: "15,00,000 Pt.",
        isTop5: true,
      },
    ]);

    expect(resolveSideHighlights(BASE_PLAYER.achievements)).toEqual([
      "Player of the Series 2025",
      "Best All-Rounder UP T20",
      "Hat-trick vs Lucknow",
    ]);
    expect(resolveSideHighlights("")).toEqual([]);
  });

  it("omits generic 'Player' role fallback when real role is unavailable", () => {
    const genericPlayer: LedPlayer = {
      ...BASE_PLAYER,
      roleRaw: "Player",
      specs: [],
      age: 0,
      city: "",
      jerseyNumber: null,
      categoryName: null,
    };
    expect(resolveSidePlayerSpecs(genericPlayer)).toEqual([]);
  });
});
