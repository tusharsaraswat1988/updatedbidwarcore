import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  COLLECTOR_CARD_HEIGHT,
  COLLECTOR_CARD_WIDTH,
  buildPlayerCardFilename,
  computeTopSoldRankMap,
  resolveCollectorCardTheme,
  resolvePlayerCardBadge,
  resolvePlayerCardSpecs,
  resolveSplitPlayerName,
  resolveTagHighlightVisuals,
  resolveTopSoldMilestone,
} from "../player-collector-card";

describe("PlayerCollectorCard4x5 design & data contracts", () => {
  it("uses exact 4:5 Instagram vertical dimensions (540x675 -> 1080x1350 @ 2x)", () => {
    expect(COLLECTOR_CARD_WIDTH).toBe(540);
    expect(COLLECTOR_CARD_HEIGHT).toBe(675);
    expect(COLLECTOR_CARD_WIDTH / COLLECTOR_CARD_HEIGHT).toBeCloseTo(4 / 5, 5);
  });

  it("prioritizes Role, City, Age and gracefully fills missing optional specs", () => {
    const coreSpecs = resolvePlayerCardSpecs({
      id: 1,
      name: "Ankit Jain",
      role: "Player",
      city: "Delhi",
      age: 32,
      status: "available",
    });
    expect(coreSpecs).toEqual([
      { label: "ROLE", value: "Player", kind: "role" },
      { label: "CITY", value: "Delhi", kind: "city" },
      { label: "AGE", value: "32 Yrs", kind: "age" },
    ]);

    const sparseSpecs = resolvePlayerCardSpecs({
      id: 2,
      name: "Avijjit Soni",
      role: "Batsman",
      battingStyle: "Right-Hand",
      status: "available",
    });
    expect(sparseSpecs).toEqual([
      { label: "ROLE", value: "Batsman", kind: "role" },
      { label: "BATTING", value: "Right-Hand", kind: "skill" },
    ]);
  });

  it("splits first & remaining names cleanly for backdrop and two-tone nameplate", () => {
    expect(resolveSplitPlayerName("Ankit Jain")).toMatchObject({
      backdropText: "ANKIT",
      firstPart: "ANKIT",
      secondPart: "JAIN",
    });
    expect(resolveSplitPlayerName("Dr Prashant Singh")).toMatchObject({
      backdropText: "PRASHANT",
      firstPart: "DR PRASHANT",
      secondPart: "SINGH",
    });
    expect(resolveSplitPlayerName("Rohit")).toMatchObject({
      backdropText: "ROHIT",
      firstPart: "ROHIT",
      secondPart: null,
    });
  });

  it("maps Star, Icon, Captain, Elite, and Emerging player badges", () => {
    expect(resolvePlayerCardBadge("star_player")).toEqual({ label: "STAR PLAYER", kind: "star" });
    expect(resolvePlayerCardBadge("icon")).toEqual({ label: "ICON PLAYER", kind: "icon" });
    expect(resolvePlayerCardBadge("captain")).toEqual({ label: "CAPTAIN", kind: "captain" });
    expect(resolvePlayerCardBadge("elite")).toEqual({ label: "ELITE", kind: "elite" });
    expect(resolvePlayerCardBadge("emerging")).toEqual({ label: "EMERGING", kind: "star" });
    expect(resolvePlayerCardBadge(null)).toBeNull();
  });

  it("uses required navy/lime/cyan palette and adapts for sold, retained, unsold states", () => {
    const available = resolveCollectorCardTheme("available");
    expect(available.state).toBe("available");
    expect(available.primaryAccent).toBe("#A6FF00");
    expect(available.secondaryAccent).toBe("#16C7E8");
    expect(available.badgeLabel).toBeNull();

    const sold = resolveCollectorCardTheme("sold", "#16A34A");
    expect(sold.state).toBe("sold");
    expect(sold.badgeLabel).toBe("SOLD");

    const retained = resolveCollectorCardTheme("retained", "#0F172A");
    expect(retained.state).toBe("retained");
    expect(retained.badgeLabel).toBe("RETAINED");
    expect(retained.teamAccent).not.toBe("#0F172A");

    const unsold = resolveCollectorCardTheme("unsold", "#FF0000");
    expect(unsold.state).toBe("unsold");
    expect(unsold.badgeLabel).toBe("UNSOLD");
  });

  it("keeps cards sponsor-free with FAN PLATFORM footer lockup and no ellipsis truncation", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../player-collector-card.tsx"),
      "utf8",
    );
    expect(src).toContain("#071426");
    expect(src).toContain("#0B1D35");
    expect(src).toContain("#A6FF00");
    expect(src).toContain("#16C7E8");
    expect(src).toContain("FAN PLATFORM");
    expect(src).not.toContain("TITLE SPONSOR");
    expect(src).not.toContain("CO-SPONSOR");
    expect(src).not.toContain("sponsorLogos");
    expect(src).not.toContain("textOverflow");
    expect(src).not.toContain("text-ellipsis");
  });

  it("computes Top 10 highest sold ranks strictly across sold players and excludes retained/unsold", () => {
    const pool = [
      { id: 100, name: "Retained High", status: "retained", retainedPrice: 999999, soldPrice: null, serialNo: 1 },
      { id: 101, name: "Unsold", status: "unsold", basePrice: 500000, soldPrice: null, serialNo: 2 },
      ...Array.from({ length: 12 }, (_, idx) => ({
        id: idx + 1,
        serialNo: idx + 1,
        name: `Sold Player ${idx + 1}`,
        status: "sold",
        soldPrice: (idx + 1) * 10000,
      })),
    ];

    const rankMap = computeTopSoldRankMap(pool);
    expect(rankMap.size).toBe(10);
    expect(rankMap.has(100)).toBe(false);
    expect(rankMap.has(101)).toBe(false);
    expect(rankMap.get(12)).toBe(1); // 1,20,000
    expect(rankMap.get(3)).toBe(10); // 30,000
    expect(rankMap.has(2)).toBe(false); // 20,000 excluded (11th)
  });

  it("maps Top 10 ranks 1..10 to unambiguous championship milestone headlines & tiers", () => {
    expect(resolveTopSoldMilestone(1)).toMatchObject({
      cardHeadline: "HIGHEST BID OF TOURNAMENT",
      directoryLabel: "Highest Bid",
      tier: "gold",
      shortRank: "#1",
    });
    expect(resolveTopSoldMilestone(2)).toMatchObject({
      cardHeadline: "SECOND HIGHEST",
      directoryLabel: "2nd Highest",
      tier: "silver",
      shortRank: "#2",
    });
    expect(resolveTopSoldMilestone(3)).toMatchObject({
      cardHeadline: "THIRD HIGHEST",
      directoryLabel: "3rd Highest",
      tier: "bronze",
    });
    expect(resolveTopSoldMilestone(4)?.cardHeadline).toBe("FOURTH HIGHEST");
    expect(resolveTopSoldMilestone(5)?.cardHeadline).toBe("FIFTH HIGHEST");
    expect(resolveTopSoldMilestone(6)).toMatchObject({
      cardHeadline: "TOP 6TH",
      directoryLabel: "Top 6th",
      tier: "lime",
    });
    expect(resolveTopSoldMilestone(7)?.cardHeadline).toBe("TOP 7TH");
    expect(resolveTopSoldMilestone(10)?.cardHeadline).toBe("TOP 10TH");
    expect(resolveTopSoldMilestone(11)).toBeNull();
    expect(resolveTopSoldMilestone(null)).toBeNull();
  });

  it("assigns distinct highlight stage visuals for Icon, Star, Captain, and Elite tags", () => {
    expect(resolveTagHighlightVisuals(resolvePlayerCardBadge("icon_player"))).toMatchObject({
      tier: "icon",
      frameOverlay: "prism-crown",
    });
    expect(resolveTagHighlightVisuals(resolvePlayerCardBadge("star_player"))).toMatchObject({
      tier: "star",
      frameOverlay: "starburst",
    });
    expect(resolveTagHighlightVisuals(resolvePlayerCardBadge("captain"))).toMatchObject({
      tier: "captain",
      frameOverlay: "captain-stripes",
    });
    expect(resolveTagHighlightVisuals(resolvePlayerCardBadge("elite"))).toMatchObject({
      tier: "elite",
      frameOverlay: "kinetic-chevrons",
    });
    expect(resolveTagHighlightVisuals(null)).toBeNull();
  });

  it("wires Top 10 tab and rank propagation in AuctionPlayersView", () => {
    const viewSrc = fs.readFileSync(
      path.resolve(__dirname, "../auction-players-view.tsx"),
      "utf8",
    );
    expect(viewSrc).toContain('"top10"');
    expect(viewSrc).toContain('label: "Top 10"');
    expect(viewSrc).toContain("computeTopSoldRankMap");
    expect(viewSrc).toContain("topSoldRank={topSoldRankMap.get(selectedCardPlayer.id) ?? null}");
  });

  it("builds safe download filenames", () => {
    expect(
      buildPlayerCardFilename("Ankit Jain", "Ishita School Premier Cricket League"),
    ).toBe("bidwar-ankit-jain-ishita-school-premier-cricket-league-card.png");
  });
});
