import { describe, it, expect } from "vitest";
import {
  computeCricketPoolIntelligence,
  computeDraftPoolScarcity,
  playerMatchesCricketCapabilityOrRole,
  isAuctionEligiblePlayer,
  type PlayerLike,
} from "../war-room-engine";

describe("Cricket Auction Intelligence & Strategy Desk", () => {
  it("distinguishes Primary Role Supply from Confirmed Capability Supply without double-counting", () => {
    const players: PlayerLike[] = [
      { id: 1, name: "P1", role: "Wicketkeeper", canBat: true, canBowl: false, canKeep: true, status: "available" },
      { id: 2, name: "P2", role: "Batsman", canBat: true, canBowl: false, canKeep: true, status: "available" },
      { id: 3, name: "P3", role: "Bowler", canBat: false, canBowl: true, canKeep: true, status: "available" },
      { id: 4, name: "P4", role: "All-Rounder", canBat: true, canBowl: true, canKeep: true, status: "available" },
      { id: 5, name: "P5", role: "Batsman", canBat: true, canBowl: false, canKeep: null, status: "available" }, // Unknown WK
      { id: 6, name: "P6", role: "Wicketkeeper", canBat: true, canBowl: false, canKeep: true, status: "sold" }, // Sold
      { id: 7, name: "P7", role: "Wicketkeeper", canBat: true, canBowl: false, canKeep: true, status: "withdrawn" }, // Withdrawn
    ];

    const intel = computeCricketPoolIntelligence(players);

    // Unique eligible pool = P1..P5 = 5 (sold/withdrawn excluded, multi-capability players counted once)
    expect(intel.uniqueAvailablePoolCount).toBe(5);

    // Primary Role counts
    expect(intel.primaryRoleSupply.wicketkeepers).toBe(1);
    expect(intel.primaryRoleSupply.batsmen).toBe(2);
    expect(intel.primaryRoleSupply.bowlers).toBe(1);
    expect(intel.primaryRoleSupply.allRounders).toBe(1);

    // Wicketkeeping capability: 4 confirmed Yes (P1,P2,P3,P4), 3 additional outside Primary WK, 1 Unknown (P5)
    expect(intel.capabilitySupply.wicketkeeping.primaryRoleCount).toBe(1);
    expect(intel.capabilitySupply.wicketkeeping.confirmedYes).toBe(4);
    expect(intel.capabilitySupply.wicketkeeping.additionalOutsidePrimary).toBe(3);
    expect(intel.capabilitySupply.wicketkeeping.unknown).toBe(1);
    expect(intel.capabilitySupply.wicketkeeping.confirmedNo).toBe(0);
  });

  it("never treats UNKNOWN capability as NO or includes UNKNOWN in confirmed capability supply", () => {
    const players: PlayerLike[] = [
      { id: 10, role: "Batsman", canBat: null, canBowl: null, canKeep: null, status: "available" },
      { id: 11, role: "Bowler", canBat: false, canBowl: true, canKeep: false, status: "available" },
    ];
    const intel = computeCricketPoolIntelligence(players);
    expect(intel.capabilitySupply.wicketkeeping.confirmedYes).toBe(0);
    expect(intel.capabilitySupply.wicketkeeping.confirmedNo).toBe(1);
    expect(intel.capabilitySupply.wicketkeeping.unknown).toBe(1);
  });

  it("explains capability supply vs primary role supply in scarcity alerts", () => {
    const players: PlayerLike[] = [
      { id: 1, role: "Wicketkeeper", canBat: true, canBowl: false, canKeep: true, status: "available" },
      { id: 2, role: "Batsman", canBat: true, canBowl: false, canKeep: true, status: "available" },
      { id: 3, role: "Bowler", canBat: false, canBowl: true, canKeep: true, status: "available" },
      { id: 4, role: "All-Rounder", canBat: true, canBowl: true, canKeep: true, status: "available" },
      { id: 5, role: "Batsman", canBat: true, canBowl: false, canKeep: false, status: "available" },
      { id: 6, role: "Bowler", canBat: false, canBowl: true, canKeep: false, status: "available" },
    ];

    const alerts = computeDraftPoolScarcity({
      availablePlayers: players,
      teamsCount: 6,
      sportName: "cricket",
    });

    const wkAlert = alerts.find((a) => a.role === "Wicketkeeper");
    expect(wkAlert).toBeDefined();
    expect(wkAlert?.primaryRoleCount).toBe(1);
    expect(wkAlert?.confirmedCapabilityCount).toBe(4);
    expect(wkAlert?.additionalCapableCount).toBe(3);
    expect(wkAlert?.message).toContain("1 Primary Role Wicketkeeper");
    expect(wkAlert?.message).toContain("4 confirmed options");
  });

  it("allows Batsman or Bowler with Wicketkeeping enabled to fulfill Wicketkeeper slot in Squad Blueprint", () => {
    const batKeeper: PlayerLike = { id: 1, role: "Batsman", canBat: true, canBowl: false, canKeep: true };
    const bowlKeeper: PlayerLike = { id: 2, role: "Bowler", canBat: false, canBowl: true, canKeep: true };
    const pureBat: PlayerLike = { id: 3, role: "Batsman", canBat: true, canBowl: false, canKeep: false };

    expect(playerMatchesCricketCapabilityOrRole(batKeeper, "Wicketkeeper", "cricket")).toBe(true);
    expect(playerMatchesCricketCapabilityOrRole(bowlKeeper, "Wicketkeeper", "cricket")).toBe(true);
    expect(playerMatchesCricketCapabilityOrRole(pureBat, "Wicketkeeper", "cricket")).toBe(false);
  });

  it("excludes sold, retained, withdrawn, and non-playing players from auction-eligible shortlist pool", () => {
    const players: PlayerLike[] = [
      { id: 1, name: "Avail", status: "available" },
      { id: 2, name: "Unsold", status: "unsold" },
      { id: 3, name: "DefaultStatus", status: null },
      { id: 4, name: "Retained", status: "retained" },
      { id: 5, name: "Sold", status: "sold" },
      { id: 6, name: "Withdrawn", status: "withdrawn" },
      { id: 7, name: "NonPlaying", status: "available", isNonPlayingMember: true },
    ];

    const eligible = players.filter(isAuctionEligiblePlayer);
    expect(eligible.map((p) => p.name)).toEqual(["Avail", "Unsold", "DefaultStatus"]);
  });
});
