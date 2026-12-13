import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { getTeamBroadcastTheme } from "../showcase-posters";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("Broadcast Showcase Posters (Top 5 & Team-Wise Squad)", () => {
  const showcaseSrc = readFileSync(path.resolve(__dirname, "../showcase-posters.tsx"), "utf8");
  const reportCenterSrc = readFileSync(path.resolve(__dirname, "../report-center.tsx"), "utf8");
  const adminReportsSrc = readFileSync(path.resolve(__dirname, "../../../pages/admin-reports.tsx"), "utf8");
  const lightThemeCss = readFileSync(
    path.resolve(__dirname, "../../../styles/organizer-light-theme.css"),
    "utf8",
  );
  const backendReportsSrc = readFileSync(
    path.resolve(__dirname, "../../../../../api-server/src/routes/admin-reports.ts"),
    "utf8",
  );

  describe("1. getTeamBroadcastTheme Contrast Normalization", () => {
    it("produces valid broadcast gradients and rgba helpers for standard, 3-digit, light, dark, and null colors", () => {
      for (const color of ["#1D4ED8", "#DC2626", "#F0A", "#FFFFFF", "#020617", null, undefined, "invalid"]) {
        const theme = getTeamBroadcastTheme(color);
        expect(theme.ribbonGradient).toContain("linear-gradient(");
        expect(theme.backdropGradient).toContain("radial-gradient(");
        expect(theme.glowRgba(0.5)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.5\)$/);
        expect(theme.borderRgba(0.7)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.7\)$/);
      }
    });
  });

  describe("2. CSS Isolation from Organizer Light Theme Overrides", () => {
    it("exempts [data-poster-surface=\"true\"] from Inter and #0F172A !important overrides", () => {
      expect(lightThemeCss).toContain(':not([data-poster-surface="true"]):not([data-poster-surface="true"] *)');
      expect(lightThemeCss).toContain('h1:not([data-poster-surface="true"] *)');
      expect(lightThemeCss).toContain('h2:not([data-poster-surface="true"] *)');
      expect(lightThemeCss).toContain('.text-slate-400:not([data-poster-surface="true"] *)');
      expect(lightThemeCss).toContain('.text-emerald-400:not([data-poster-surface="true"] *)');
      expect(lightThemeCss).toContain('.text-amber-400:not([data-poster-surface="true"] *)');
    });
  });

  describe("3. Brand, Sponsor & Non-Truncation Contract", () => {
    it("marks poster canvases with data-poster-surface=\"true\" and loads display fonts", () => {
      expect(showcaseSrc).toContain('data-poster-surface="true"');
      expect(showcaseSrc).toContain("loadPosterFonts()");
      expect(showcaseSrc).toContain("loadDisplayFonts()");
      expect(showcaseSrc).toContain('clonedEl.style.width = "540px"');
    });

    it("renders tournament logo, full tournament name, unified Title & Co-Sponsors, and BidWar footer without truncation, date, or edition badges", () => {
      expect(showcaseSrc).toContain("resolvedTournamentLogo");
      expect(showcaseSrc).toContain("TITLE SPONSOR");
      expect(showcaseSrc).toContain("CO-SPONSORS");
      expect(showcaseSrc).toContain("usePosterBranding");
      expect(showcaseSrc).toContain("POWERED BY");
      expect(showcaseSrc).toContain("UnifiedSponsorsAndBidWarFooter");
      expect(showcaseSrc).toContain('cldUrl(titleSponsor.url, "sponsorLogo")');
      expect(showcaseSrc).toContain('cldUrl(s.url, "sponsorLogo")');
      expect(showcaseSrc).not.toContain('cldUrl(titleSponsor.url, "teamLogo")');
      expect(showcaseSrc).not.toContain('cldUrl(s.url, "teamLogo")');
      expect(showcaseSrc).toContain("BidWarSignatureBackdrop");
      expect(showcaseSrc).toContain("rosterCardEven");
      expect(showcaseSrc).toContain("rosterCardOdd");
      expect(showcaseSrc).toContain("squadBackdropGradient");
      expect(showcaseSrc).toContain('top5-rank-badge-${rank}');
      expect(showcaseSrc).toContain('isHero ? "118px" : "104px"');
      expect(showcaseSrc).not.toContain("OFFICIAL AUCTION PARTNER");
      expect(showcaseSrc).not.toContain("AUCTION HIGHLIGHTS");
      expect(showcaseSrc).not.toContain("OFFICIAL SQUAD");
      expect(showcaseSrc).not.toContain("repeating-linear-gradient");
      expect(showcaseSrc).not.toContain("toLocaleDateString");
      expect(showcaseSrc).not.toMatch(/className="[^"]*\btruncate\b/);
    });
  });

  describe("4. Single Shared Component Across Organizer & Master Admin Reports", () => {
    it("imports Top5ShowcasePoster and TeamSoldSquadShowcase from showcase-posters in both report-center and admin-reports", () => {
      expect(reportCenterSrc).toContain('from "@/components/reports/showcase-posters"');
      expect(adminReportsSrc).toContain('from "@/components/reports/showcase-posters"');
      expect(adminReportsSrc).not.toContain("function Top5ShowcasePoster(");
      expect(adminReportsSrc).not.toContain("function TeamSoldSquadShowcase(");
    });
  });

  describe("5. Backend Report Data Enrichment", () => {
    it("returns tournamentLogoUrl, season, city, titleSponsor, coSponsors, and section teamMeta from admin-reports.ts", () => {
      expect(backendReportsSrc).toContain("tournamentLogoUrl: t.logoUrl ?? null");
      expect(backendReportsSrc).toContain("tournamentSeason: t.season ?? null");
      expect(backendReportsSrc).toContain("tournamentCity: t.city ?? null");
      expect(backendReportsSrc).toContain("titleSponsor:");
      expect(backendReportsSrc).toContain("coSponsors:");
      expect(backendReportsSrc).toContain("teamMeta:");
    });
  });
});
