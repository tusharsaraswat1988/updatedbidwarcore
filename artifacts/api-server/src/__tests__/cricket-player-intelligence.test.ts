import { describe, it, expect } from "vitest";
import { privatePlayerSerializer, publicPlayerSerializer } from "../lib/serializers/player";
import {
  publicGlobalPlayerIdentitySearchSerializer,
  privateGlobalPlayerIdentitySearchSerializer,
} from "../lib/serializers/global-player";

describe("Cricket Player & Global Player Serializers", () => {
  const basePlayerRow = {
    id: 101,
    tournamentId: 1,
    serialNo: 12,
    categoryId: null,
    teamId: null,
    name: "Virat Test",
    city: "Delhi",
    role: "Batsman",
    canBat: true,
    canBowl: false,
    canKeep: null,
    battingHand: "Right Hand",
    battingSpecialization: "Top Order",
    bowlingArm: null,
    bowlingSpecialization: null,
    battingStyle: "Right Hand",
    bowlingStyle: null,
    specialization: "Top Order",
    age: 30,
    gender: "M",
    photoUrl: null,
    photoPublicId: null,
    photoOriginalUrl: null,
    photoOriginalPublicId: null,
    basePrice: 100000,
    selectedBidValue: null,
    bidValueSource: null,
    soldPrice: null,
    retainedPrice: null,
    status: "available",
    jerseyNumber: null,
    jerseySize: null,
    lowerSize: null,
    achievements: null,
    mobileNumber: "9876543210",
    email: "virat@example.com",
    cricheroUrl: null,
    availabilityDates: null,
    globalPlayerId: "gp_123",
    playerTag: null,
    playerTagTeamId: null,
    isNonPlayingMember: false,
    whatsappConsent: true,
    whatsappConsentAt: null,
    whatsappConsentMethod: null,
    whatsappConsentIp: null,
    whatsappConsentOrgId: null,
    registrationPaymentStatus: null,
    utrNumber: null,
    paymentScreenshotUrl: null,
    paymentScreenshotPublicId: null,
    paymentSubmittedAt: null,
    customAnswersJson: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };

  it("preserves explicit Yes, explicit No, and Unknown (null) capabilities in player serializers", () => {
    const priv = privatePlayerSerializer(basePlayerRow);
    const pub = publicPlayerSerializer(basePlayerRow);

    expect(priv.canBat).toBe(true);
    expect(priv.canBowl).toBe(false);
    expect(priv.canKeep).toBeNull();
    expect(priv.battingHand).toBe("Right Hand");
    expect(priv.battingSpecialization).toBe("Top Order");

    expect(pub.canBat).toBe(true);
    expect(pub.canBowl).toBe(false);
    expect(pub.canKeep).toBeNull();
  });

  it("preserves Unknown (null) capabilities in Global Player search serializers without inferring from role", () => {
    const gpRow = {
      id: 101,
      name: "Keeper Candidate",
      city: "Mumbai",
      age: 25,
      gender: "M",
      role: "Wicketkeeper",
      photoUrl: null,
      globalPlayerId: "gp_456",
      basePrice: 100000,
      appearanceCount: 2,
      canBat: null,
      canBowl: null,
      canKeep: null,
      battingHand: null,
      battingSpecialization: null,
      bowlingArm: null,
      bowlingStyle: null,
      bowlingSpecialization: null,
      mobileNumber: "9876543210",
      email: null,
    };

    const pub = publicGlobalPlayerIdentitySearchSerializer(gpRow);
    const priv = privateGlobalPlayerIdentitySearchSerializer(gpRow);

    expect(pub.canBat).toBeNull();
    expect(pub.canBowl).toBeNull();
    expect(pub.canKeep).toBeNull();
    expect(priv.canKeep).toBeNull();
  });
});
