import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  tournamentsTable,
  teamsTable,
  categoriesTable,
  playersTable,
  purseBoostersTable,
} from "@workspace/db";

const state: {
  tournament: any;
  teams: any[];
  categories: any[];
  boosters: any[];
  players: any[];
} = {
  tournament: null,
  teams: [],
  categories: [],
  boosters: [],
  players: [],
};

vi.mock("@workspace/db", () => {
  const tableTag = (name: string) => ({ __table: name });
  return {
    tournamentsTable: tableTag("tournaments"),
    teamsTable: tableTag("teams"),
    categoriesTable: tableTag("categories"),
    playersTable: tableTag("players"),
    purseBoostersTable: tableTag("purse_boosters"),
    db: {
      select: vi.fn().mockImplementation(() => ({
        from: vi.fn().mockImplementation((table: any) => {
          const resolveRows = () => {
            if (table?.__table === "tournaments") return state.tournament ? [state.tournament] : [];
            if (table?.__table === "teams") return state.teams;
            if (table?.__table === "categories") return state.categories;
            if (table?.__table === "purse_boosters") return state.boosters;
            if (table?.__table === "players") return state.players;
            return [];
          };
          return {
            where: vi.fn().mockImplementation(() => {
              const rows = resolveRows();
              return {
                orderBy: vi.fn().mockResolvedValue(rows),
                then: (onFulfilled: (v: any[]) => unknown) => Promise.resolve(rows).then(onFulfilled),
              };
            }),
          };
        }),
      })),
    },
  };
});

vi.mock("../lib/branding-service.js", () => ({
  brandingService: {
    resolvePdfWatermarkBranding: vi.fn().mockResolvedValue({
      brandName: "BidWar",
      watermarkImageBuffer: null,
      watermarkText: "BidWar",
      watermarkOpacity: 0.1,
    }),
  },
}));

vi.mock("../middleware/require-organizer", () => ({
  requireTournamentOrganizer: vi.fn().mockResolvedValue(true),
}));

import { buildReport, REPORT_TYPES } from "../routes/admin-reports";

describe("Admin & Organizer Report Center (admin-reports.ts)", () => {
  beforeEach(() => {
    state.tournament = {
      id: 4,
      name: "Ishita School Premier Cricket League",
      sport: "cricket",
      logoUrl: null,
      season: "2026",
      city: "Varanasi",
      sponsorLogos: null,
      auctionUnit: "points",
      auctionEnabled: true,
      scoringEnabled: true,
      enableRegistrationPayment: true,
      bidValueMode: "player",
      matchDates: "2026-12-20,2026-12-21",
      registrationFieldsJson: { hidden: [], required: [], customQuestions: [{ id: "q_food", label: "Meal Pref", type: "dropdown", required: false, options: ["Veg", "Non-Veg"] }] },
    };
    state.teams = [
      { id: 10, tournamentId: 4, name: "Banarasi Hitmen", shortCode: "BH", color: "#1D4ED8", logoUrl: null, purse: 10000, purseUsed: 3500 },
      { id: 11, tournamentId: 4, name: "Kashi Kings", shortCode: "KK", color: "#DC2626", logoUrl: null, purse: 10000, purseUsed: 0 },
    ];
    state.categories = [
      { id: 1, tournamentId: 4, name: "Marquee", colorCode: "#F59E0B" },
    ];
    state.boosters = [
      { teamId: 10, amount: 2000, status: "active" },
    ];
    state.players = [
      {
        id: 1, tournamentId: 4, serialNo: 1, name: "Tushar Saraswat",
        categoryId: 1, teamId: 10, role: "all_rounder",
        canBat: true, canBowl: true, canKeep: false,
        battingHand: "RHB", battingSpecialization: "Top Order",
        bowlingArm: "RA", bowlingSpecialization: "Medium Pace",
        battingStyle: null, bowlingStyle: null,
        city: "Varanasi", gender: "male", age: 25,
        jerseyNumber: "88", jerseySize: "XXL", lowerSize: "34",
        basePrice: 1000, soldPrice: 2500, retainedPrice: null, status: "sold",
        playerTag: "captain", isNonPlayingMember: false,
        mobileNumber: "9876543210", email: "t@example.com",
        registrationPaymentStatus: "approved", utrNumber: "UTR123",
        whatsappConsent: true, availabilityDates: "2026-12-20",
        globalPlayerId: "gp_1", customAnswersJson: { q_food: "Veg" },
      },
      {
        id: 2, tournamentId: 4, serialNo: 2, name: "Retained Star",
        categoryId: 1, teamId: 10, role: "batsman",
        canBat: true, canBowl: false, canKeep: true,
        battingHand: "LHB", battingSpecialization: "Finisher",
        bowlingArm: null, bowlingSpecialization: null,
        battingStyle: null, bowlingStyle: null,
        city: "Delhi", gender: "male", age: 23,
        jerseyNumber: "7", jerseySize: "L", lowerSize: "32",
        basePrice: 1000, soldPrice: null, retainedPrice: 1000, status: "retained",
        playerTag: "icon", isNonPlayingMember: false,
        mobileNumber: "9876543211", email: null,
        registrationPaymentStatus: "pending", utrNumber: null,
        whatsappConsent: false, availabilityDates: "2026-12-20,2026-12-21",
        globalPlayerId: "gp_2", customAnswersJson: { q_food: "Non-Veg" },
      },
      {
        id: 3, tournamentId: 4, serialNo: 3, name: "Coach Mentor",
        categoryId: null, teamId: 10, role: "coach",
        canBat: false, canBowl: false, canKeep: false,
        battingHand: null, battingSpecialization: null,
        bowlingArm: null, bowlingSpecialization: null,
        battingStyle: null, bowlingStyle: null,
        city: "Varanasi", gender: "male", age: 40,
        jerseyNumber: null, jerseySize: "XL", lowerSize: null,
        basePrice: 0, soldPrice: null, retainedPrice: null, status: "retained",
        playerTag: "mentor", isNonPlayingMember: true,
        mobileNumber: "9876543212", email: null,
        registrationPaymentStatus: null, utrNumber: null,
        whatsappConsent: true, availabilityDates: null,
        globalPlayerId: null, customAnswersJson: null,
      },
      {
        id: 4, tournamentId: 4, serialNo: 4, name: "Withdrawn Player",
        categoryId: 1, teamId: null, role: "bowler",
        canBat: false, canBowl: true, canKeep: false,
        battingHand: null, battingSpecialization: null,
        bowlingArm: "LA", bowlingSpecialization: "Spin",
        battingStyle: null, bowlingStyle: null,
        city: "Nagpur", gender: "male", age: 22,
        jerseyNumber: "99", jerseySize: "M", lowerSize: "30",
        basePrice: 500, soldPrice: null, retainedPrice: null, status: "withdrawn",
        playerTag: null, isNonPlayingMember: false,
        mobileNumber: "9876543213", email: null,
        registrationPaymentStatus: "rejected", utrNumber: null,
        whatsappConsent: false, availabilityDates: null,
        globalPlayerId: null, customAnswersJson: null,
      },
    ];
  });

  it("assigns usageCategory and module scope to all REPORT_TYPES including category_wise & city_wise", () => {
    const ids = REPORT_TYPES.map((r) => r.id);
    expect(ids).toContain("category_wise");
    expect(ids).toContain("city_wise");
    expect(ids).toContain("registration_reconciliation");
    expect(ids).toContain("availability_matrix");
    expect(ids).toContain("non_playing_directory");
    for (const r of REPORT_TYPES) {
      expect(r.usageCategory).toBeTruthy();
      expect(r.modules.length).toBeGreaterThan(0);
    }
  });

  it("normalizes legacy jersey sizes (XXL -> 2XL), includes optional lowerSize column, and excludes withdrawn by default", async () => {
    const report = await buildReport("jersey_sizing", 4, {});
    expect(report).not.toBeNull();

    // Withdrawn player (serial 4, size M) excluded by default -> 3 active players
    const headings = report!.sections.map((s) => s.heading);
    expect(headings.some((h) => h?.includes("44 (XXL) - 45"))).toBe(true); // normalized XXL -> 2XL
    expect(headings.some((h) => h?.includes("40 (L) - 41"))).toBe(true);
    expect(headings.some((h) => h?.includes("Vendor Order Size Summary"))).toBe(true);
    expect(headings.some((h) => h?.includes("38 (M) - 39"))).toBe(false); // withdrawn excluded

    // Columns include both jerseySize and optional lowerSize
    const firstColKeys = report!.sections[0].columns.map((c) => c.key);
    expect(firstColKeys).toContain("jerseySize");
    expect(firstColKeys).toContain("lowerSize");

    // Can turn off optional lowerSize explicitly
    const noLower = await buildReport("jersey_sizing", 4, { includeLowerSize: false });
    expect(noLower!.sections[0].columns.map((c) => c.key)).not.toContain("lowerSize");

    // Supports grouping by lowerSize
    const byLower = await buildReport("jersey_sizing", 4, { jerseyGroupBy: "lowerSize" });
    expect(byLower!.sections.some((s) => s.heading?.includes("Lower 34"))).toBe(true);
    expect(byLower!.sections.some((s) => s.heading?.includes("Lower 32"))).toBe(true);
  });

  it("filters by lowerSizes and normalized jerseySizes", async () => {
    const report = await buildReport("jersey_sizing", 4, {
      jerseySizes: ["2XL"],
      lowerSizes: ["34"],
    });
    expect(report!.summary?.find((s) => s.label === "Total Players")?.value).toBe("1");
    expect((report!.sections[0].rows[0] as any).name).toBe("Tushar Saraswat");
  });

  it("resolves retainedPrice, playerTag, non-playing exclusion, and active boosters in team_squad and team_purse", async () => {
    const squad = await buildReport("team_squad", 4, {});
    expect(squad!.sections[0].heading).toContain("2 players + 1 staff");
    expect(squad!.sections[0].heading).toContain("3.5 K Pt.");
    const retainedRow = squad!.sections[0].rows.find((r) => r.name === "Retained Star");
    expect(retainedRow?.acquisitionPrice).toBe(1000);
    expect(retainedRow?.playerTagLabel).toBe("Icon");

    const purse = await buildReport("team_purse", 4, {});
    const cols = purse!.sections[0].columns.map((c) => c.key);
    expect(cols).toContain("boosterAmount");
    expect(cols).toContain("effectivePurse");
    const banarasiRow = purse!.sections[0].rows.find((r) => r.name === "Banarasi Hitmen") as any;
    expect(banarasiRow.playerCount).toBe(2); // Coach Mentor excluded from playing count
    expect(banarasiRow.boosterAmount).toBe(2000);
    expect(banarasiRow.effectivePurse).toBe(12000);
    expect(banarasiRow.purseRemaining).toBe(8500);
  });

  it("builds registration_reconciliation with custom answers, payment status, and WA consent", async () => {
    const reg = await buildReport("registration_reconciliation", 4, {});
    const colKeys = reg!.sections[0].columns.map((c) => c.key);
    expect(colKeys).toContain("paymentStatusLabel");
    expect(colKeys).toContain("utrNumber");
    expect(colKeys).toContain("whatsappConsentLabel");
    expect(colKeys).toContain("custom_q_food");
    expect((reg!.sections[0].rows[0] as any).custom_q_food).toBe("Veg");
  });

  it("builds master_catalogue with cricket intelligence profile and withdrawn KPI", async () => {
    const master = await buildReport("master_catalogue", 4, {});
    expect(master!.summary?.find((s) => s.label === "Withdrawn")?.value).toBe("1");
    const colKeys = master!.sections[0].columns.map((c) => c.key);
    expect(colKeys).toContain("cricketProfile");
    const tushar = master!.sections[0].rows[0] as any;
    expect(tushar.cricketProfile).toContain("Bat (RHB · Top Order)");
    expect(tushar.cricketProfile).toContain("Bowl (RA · Medium Pace)");
  });

  it("supports scoring-only team_squad without requiring sold/retained status", async () => {
    state.tournament.auctionEnabled = false;
    state.players[0].status = "available";
    const squad = await buildReport("team_squad", 4, {});
    expect(squad!.sections[0].rows.length).toBeGreaterThanOrEqual(2);
    expect(squad!.sections[0].columns.map((c) => c.key)).not.toContain("acquisitionPrice");
  });
});
