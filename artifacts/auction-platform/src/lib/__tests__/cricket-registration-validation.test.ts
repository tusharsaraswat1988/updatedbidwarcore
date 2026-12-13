import { describe, expect, it } from "vitest";
import {
  validateCricketClassificationInput,
  type CricketPublicConfig,
} from "@/hooks/use-cricket-config";

function makeConfig(overrides: Partial<CricketPublicConfig> = {}): CricketPublicConfig {
  return {
    sport: { id: 1, name: "Cricket", slug: "cricket" },
    roles: [{ id: 1, sportId: 1, roleKey: "batsman", roleName: "Batsman", displayOrder: 1, active: true }],
    capabilities: [
      { id: 1, sportId: 1, capabilityKey: "batting", label: "Batting", displayOrder: 1, active: true },
      { id: 2, sportId: 1, capabilityKey: "bowling", label: "Bowling", displayOrder: 2, active: true },
      { id: 3, sportId: 1, capabilityKey: "wicketkeeping", label: "Wicketkeeping", displayOrder: 3, active: true },
    ],
    roleCapabilityDefaults: [],
    attributeGroups: [
      {
        id: 10,
        sportId: 1,
        capabilityKey: "batting",
        fieldKey: "batting_hand",
        groupName: "Batting Hand",
        displayOrder: 1,
        optional: true,
        visible: true,
        active: true,
        options: [],
      },
      {
        id: 11,
        sportId: 1,
        capabilityKey: "batting",
        fieldKey: "batting_specialization",
        groupName: "Batting Specialization",
        displayOrder: 2,
        optional: true,
        visible: true,
        active: true,
        options: [],
      },
      {
        id: 12,
        sportId: 1,
        capabilityKey: "bowling",
        fieldKey: "bowling_arm",
        groupName: "Bowling Arm",
        displayOrder: 3,
        optional: true,
        visible: true,
        active: true,
        options: [],
      },
      {
        id: 13,
        sportId: 1,
        capabilityKey: "bowling",
        fieldKey: "bowling_style",
        groupName: "Bowling Style",
        displayOrder: 4,
        optional: true,
        visible: true,
        active: true,
        options: [],
      },
      {
        id: 14,
        sportId: 1,
        capabilityKey: "bowling",
        fieldKey: "bowling_specialization",
        groupName: "Bowling Specialization",
        displayOrder: 5,
        optional: true,
        visible: true,
        active: true,
        options: [],
      },
    ],
    fieldConfigs: [
      { id: 1, sportId: 1, fieldKey: "primary_role", label: "Primary Role", capabilityKey: null, visible: true, required: true, displayOrder: 1 },
      { id: 2, sportId: 1, fieldKey: "batting_hand", label: "Batting Hand", capabilityKey: "batting", visible: true, required: false, displayOrder: 2 },
    ],
    ...overrides,
  };
}

describe("validateCricketClassificationInput", () => {
  it("allows optional Batting Hand even when empty or selected", () => {
    const config = makeConfig();
    expect(
      validateCricketClassificationInput(config, {
        role: "Batsman",
        canBat: true,
        canBowl: false,
        battingHand: "Right Hand",
        battingSpecialization: "",
        bowlingArm: "",
        bowlingStyle: "",
        bowlingSpecialization: "",
      }),
    ).toBeNull();
    expect(
      validateCricketClassificationInput(config, {
        role: "Batsman",
        canBat: true,
        canBowl: false,
        battingHand: "",
        battingSpecialization: "",
        bowlingArm: "",
        bowlingStyle: "",
        bowlingSpecialization: "",
      }),
    ).toBeNull();
  });

  it("enforces required cricket attributes when configured as required and capability is enabled", () => {
    const config = makeConfig({
      fieldConfigs: [
        { id: 1, sportId: 1, fieldKey: "primary_role", label: "Primary Role", capabilityKey: null, visible: true, required: true, displayOrder: 1 },
        { id: 2, sportId: 1, fieldKey: "batting_hand", label: "Batting Hand", capabilityKey: "batting", visible: true, required: true, displayOrder: 2 },
      ],
    });
    expect(
      validateCricketClassificationInput(config, {
        role: "Batsman",
        canBat: true,
        canBowl: false,
        battingHand: "",
        battingSpecialization: "",
        bowlingArm: "",
        bowlingStyle: "",
        bowlingSpecialization: "",
      }),
    ).toBe("Batting Hand is required.");
    expect(
      validateCricketClassificationInput(config, {
        role: "Bowler",
        canBat: false,
        canBowl: true,
        battingHand: "",
        battingSpecialization: "",
        bowlingArm: "",
        bowlingStyle: "",
        bowlingSpecialization: "",
      }),
    ).toBeNull();
  });

  it("requires primary role when visible and required", () => {
    const config = makeConfig();
    expect(
      validateCricketClassificationInput(config, {
        role: "",
        canBat: false,
        canBowl: false,
        battingHand: "",
        battingSpecialization: "",
        bowlingArm: "",
        bowlingStyle: "",
        bowlingSpecialization: "",
      }),
    ).toBe("Role is required.");
  });
});
