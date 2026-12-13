import { describe, it, expect } from "vitest";
import {
  getCapabilityDefaultsForRole,
  type CricketPublicConfig,
} from "@/hooks/use-cricket-config";

const MOCK_CONFIG: CricketPublicConfig = {
  sport: { id: 1, name: "Cricket", slug: "cricket" },
  roles: [
    { id: 1, sportId: 1, roleKey: "batsman", roleName: "Batsman", displayOrder: 0, active: true },
    { id: 2, sportId: 1, roleKey: "bowler", roleName: "Bowler", displayOrder: 1, active: true },
    { id: 3, sportId: 1, roleKey: "all_rounder", roleName: "All-Rounder", displayOrder: 2, active: true },
    { id: 4, sportId: 1, roleKey: "wicketkeeper", roleName: "Wicketkeeper", displayOrder: 3, active: true },
  ],
  capabilities: [
    { id: 1, sportId: 1, capabilityKey: "batting", label: "Batting", displayOrder: 0, active: true },
    { id: 2, sportId: 1, capabilityKey: "bowling", label: "Bowling", displayOrder: 1, active: true },
    { id: 3, sportId: 1, capabilityKey: "wicketkeeping", label: "Wicketkeeping", displayOrder: 2, active: true },
  ],
  roleCapabilityDefaults: [
    { roleId: 1, roleKey: "batsman", roleName: "Batsman", capabilityKey: "batting", defaultEnabled: true },
    { roleId: 1, roleKey: "batsman", roleName: "Batsman", capabilityKey: "bowling", defaultEnabled: false },
    { roleId: 1, roleKey: "batsman", roleName: "Batsman", capabilityKey: "wicketkeeping", defaultEnabled: false },
    { roleId: 2, roleKey: "bowler", roleName: "Bowler", capabilityKey: "batting", defaultEnabled: false },
    { roleId: 2, roleKey: "bowler", roleName: "Bowler", capabilityKey: "bowling", defaultEnabled: true },
    { roleId: 2, roleKey: "bowler", roleName: "Bowler", capabilityKey: "wicketkeeping", defaultEnabled: false },
    { roleId: 3, roleKey: "all_rounder", roleName: "All-Rounder", capabilityKey: "batting", defaultEnabled: true },
    { roleId: 3, roleKey: "all_rounder", roleName: "All-Rounder", capabilityKey: "bowling", defaultEnabled: true },
    { roleId: 3, roleKey: "all_rounder", roleName: "All-Rounder", capabilityKey: "wicketkeeping", defaultEnabled: false },
    { roleId: 4, roleKey: "wicketkeeper", roleName: "Wicketkeeper", capabilityKey: "batting", defaultEnabled: true },
    { roleId: 4, roleKey: "wicketkeeper", roleName: "Wicketkeeper", capabilityKey: "bowling", defaultEnabled: false },
    { roleId: 4, roleKey: "wicketkeeper", roleName: "Wicketkeeper", capabilityKey: "wicketkeeping", defaultEnabled: true },
  ],
  attributeGroups: [],
  fieldConfigs: [],
};

describe("Cricket Role-to-Capability Defaults", () => {
  it("resolves Batsman default: Batting ON, Bowling OFF, Wicketkeeping OFF", () => {
    expect(getCapabilityDefaultsForRole(MOCK_CONFIG, "Batsman")).toEqual({
      canBat: true,
      canBowl: false,
      canKeep: false,
    });
  });

  it("resolves Bowler default: Batting OFF, Bowling ON, Wicketkeeping OFF", () => {
    expect(getCapabilityDefaultsForRole(MOCK_CONFIG, "Bowler")).toEqual({
      canBat: false,
      canBowl: true,
      canKeep: false,
    });
  });

  it("resolves All-Rounder default: Batting ON, Bowling ON, Wicketkeeping OFF", () => {
    expect(getCapabilityDefaultsForRole(MOCK_CONFIG, "All-Rounder")).toEqual({
      canBat: true,
      canBowl: true,
      canKeep: false,
    });
  });

  it("resolves Wicketkeeper default: Batting ON, Bowling OFF, Wicketkeeping ON", () => {
    expect(getCapabilityDefaultsForRole(MOCK_CONFIG, "Wicketkeeper")).toEqual({
      canBat: true,
      canBowl: false,
      canKeep: true,
    });
  });

  it("respects updated Admin defaults without code changes", () => {
    const modified: CricketPublicConfig = {
      ...MOCK_CONFIG,
      roleCapabilityDefaults: MOCK_CONFIG.roleCapabilityDefaults.map((d) =>
        d.roleId === 2 && d.capabilityKey === "batting" ? { ...d, defaultEnabled: true } : d,
      ),
    };
    expect(getCapabilityDefaultsForRole(modified, "Bowler")).toEqual({
      canBat: true,
      canBowl: true,
      canKeep: false,
    });
  });
});
