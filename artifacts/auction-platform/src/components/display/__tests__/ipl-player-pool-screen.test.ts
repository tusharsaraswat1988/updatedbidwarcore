import { describe, it, expect } from "vitest";
import type { LedTeam } from "@/lib/led-view/types";
import {
  computeIplPoolGridLayout,
  resolveIplPoolHeader,
} from "../ipl/IplPlayerPoolScreen";

const SAMPLE_TEAMS: LedTeam[] = [
  {
    id: "1",
    name: "Lucknow Super Giants",
    short: "LSG",
    color: "#06B6D4",
    purse: 142000000,
    totalPurse: 200000000,
    purseUsed: 58000000,
    logoUrl: null,
    playersBought: 12,
    playersSold: 11,
    retainedCount: 1,
    reservedAmount: 10000000,
    maxBidAllowed: 48000000,
    slotsRemaining: 6,
    minimumSquadSize: 15,
    maximumSquadSize: 18,
    squadCap: 18,
    lastPurchase: null,
  },
];

describe("IplPlayerPoolScreen helpers", () => {
  it("resolves All Players, status-only, team-only, and combined team+status headers", () => {
    expect(resolveIplPoolHeader(null, "All Players", SAMPLE_TEAMS)).toEqual({
      headline: "All Players",
    });

    expect(
      resolveIplPoolHeader({ status: "available", teamId: null, categoryId: null }, "Available", SAMPLE_TEAMS),
    ).toEqual({
      headline: "Available",
    });

    expect(
      resolveIplPoolHeader({ status: "sold", teamId: "1", categoryId: null }, "Sold • Lucknow Super Giants", SAMPLE_TEAMS),
    ).toEqual({
      kicker: "Sold",
      headline: "Lucknow Super Giants",
      subheadlineColor: "#06B6D4",
    });

    expect(
      resolveIplPoolHeader({ status: "all", teamId: "1", categoryId: null }, "Lucknow Super Giants", SAMPLE_TEAMS),
    ).toEqual({
      kicker: "Team Roster",
      headline: "Lucknow Super Giants",
      subheadlineColor: "#06B6D4",
    });
  });

  it("computes fixed-height 3-column grid layout for 1080p and 720p stage heights", () => {
    const fhd = computeIplPoolGridLayout(760);
    expect(fhd.rows).toBeGreaterThanOrEqual(3);
    expect(fhd.rows).toBeLessThanOrEqual(4);
    expect(fhd.pageSize).toBe(fhd.rows * 3);
    expect(fhd.cardHeightPx).toBeGreaterThan(90);

    const compact = computeIplPoolGridLayout(480);
    expect(compact.rows).toBeGreaterThanOrEqual(3);
    expect(compact.pageSize).toBe(compact.rows * 3);
    expect(compact.cardHeightPx).toBeGreaterThan(90);
  });
});
