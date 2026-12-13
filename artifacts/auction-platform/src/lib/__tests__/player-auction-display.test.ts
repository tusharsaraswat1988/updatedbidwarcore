import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolvePlayerAuctionDisplay } from "../player-auction-display";

describe("BUG 2: resolvePlayerAuctionDisplay status-safe rendering", () => {
  const sampleTeam = { name: "Sunbeams Anaadis", color: "#2563eb" };

  it("shows sold price and assigned team for sold players", () => {
    const res = resolvePlayerAuctionDisplay(
      { status: "sold", soldPrice: 45000, retainedPrice: null, teamId: 2 },
      sampleTeam,
      "points",
    );
    expect(res.amountLabel).toBe("Sold");
    expect(res.amountText).toBe("45,000 Pt.");
    expect(res.hasAmount).toBe(true);
    expect(res.teamName).toBe("Sunbeams Anaadis");
    expect(res.hasAssignedTeam).toBe(true);
  });

  it("shows retained price and retained team for retained players", () => {
    const res = resolvePlayerAuctionDisplay(
      { status: "retained", soldPrice: null, retainedPrice: 25000, teamId: 2 },
      sampleTeam,
      "points",
    );
    expect(res.amountLabel).toBe("Retained");
    expect(res.amountText).toBe("25,000 Pt.");
    expect(res.hasAmount).toBe(true);
    expect(res.teamName).toBe("Sunbeams Anaadis");
    expect(res.hasAssignedTeam).toBe(true);
  });

  it("ignores stale soldPrice, retainedPrice, and teamId on available players", () => {
    const res = resolvePlayerAuctionDisplay(
      { status: "available", soldPrice: 10000, retainedPrice: 15000, teamId: 2 },
      sampleTeam,
      "points",
    );
    expect(res.amountLabel).toBe("Sold");
    expect(res.amountText).toBe("—");
    expect(res.hasAmount).toBe(false);
    expect(res.teamName).toBe("Unassigned");
    expect(res.teamColor).toBeUndefined();
    expect(res.hasAssignedTeam).toBe(false);
  });

  it("ignores stale sold/team fields on unsold and withdrawn players", () => {
    for (const status of ["unsold", "withdrawn", "unknown"]) {
      const res = resolvePlayerAuctionDisplay(
        { status, soldPrice: 10000, retainedPrice: 5000, teamId: 2 },
        sampleTeam,
        "points",
      );
      expect(res.amountText).toBe("—");
      expect(res.teamName).toBe("Unassigned");
      expect(res.hasAssignedTeam).toBe(false);
    }
  });

  it("shows — when a sold player has no positive soldPrice", () => {
    const res = resolvePlayerAuctionDisplay(
      { status: "sold", soldPrice: 0, retainedPrice: null, teamId: 2 },
      sampleTeam,
      "points",
    );
    expect(res.amountText).toBe("—");
    expect(res.hasAmount).toBe(false);
    expect(res.teamName).toBe("Sunbeams Anaadis");
  });
});

describe("BUG 2 & BUG 3: Players page UI contracts", () => {
  const playersPagePath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../pages/players.tsx",
  );
  const src = readFileSync(playersPagePath, "utf8").replace(/\r\n/g, "\n");

  it("uses resolvePlayerAuctionDisplay in PlayerDetailPanel and removes bidValueSourceLabel from Team field", () => {
    expect(src).toContain("const auctionDisplay = resolvePlayerAuctionDisplay(player, team, auctionUnit);");
    expect(src).not.toContain("bidValueSourceLabel");
  });

  it("gates sortPlayers and playerPassesAdvancedFilters team matching by sold/retained status", () => {
    expect(src).toContain('(a.status === "sold" || a.status === "retained") && a.teamId');
    expect(src).toContain('(player.status !== "sold" && player.status !== "retained") || !player.teamId');
  });

  it("uses high-contrast dark text on light surfaces for auto-fill and duplicate warning banners", () => {
    const bannerStart = src.indexOf("{/* Contextual Status Badges */}");
    const bannerEnd = src.indexOf("{/* 1. Identity & Demographics */}", bannerStart);
    expect(bannerStart).toBeGreaterThan(0);
    expect(bannerEnd).toBeGreaterThan(bannerStart);
    const bannerSection = src.slice(bannerStart, bannerEnd);

    // Auto-fill banner
    expect(bannerSection).toContain('data-testid="autofill-history-banner"');
    expect(bannerSection).toContain("border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900");
    expect(bannerSection).toContain("text-emerald-950 font-semibold");
    expect(bannerSection).not.toContain("text-emerald-100");
    expect(bannerSection).not.toContain("text-emerald-200");

    // Duplicate mobile and duplicate name warning banners
    expect(bannerSection).toContain('data-testid="duplicate-mobile-banner"');
    expect(bannerSection).toContain('data-testid="duplicate-name-warning-banner"');
    expect(bannerSection).toContain("border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900");
    expect(bannerSection).toContain("text-amber-950 font-semibold");
    expect(bannerSection).not.toContain("text-amber-100");
    expect(bannerSection).not.toContain("text-amber-200");
  });
});
