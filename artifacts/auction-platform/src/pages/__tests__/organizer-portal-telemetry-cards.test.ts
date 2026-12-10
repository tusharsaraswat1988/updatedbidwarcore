import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("Organizer Portal — Zero-Gold Sports-Tech Design System & Telemetry Cards", () => {
  const portalSrc = readFileSync(
    path.resolve(__dirname, "../organizer-portal.tsx"),
    "utf8",
  );
  const cssSrc = readFileSync(
    path.resolve(__dirname, "../../styles/organizer-dashboard-premium.css"),
    "utf8",
  );

  it("removes the amber/red header pill and circle dot in favor of clean console typography", () => {
    expect(portalSrc).toContain("Auction &amp; Scoring Console");
    expect(portalSrc).not.toContain("SPORT AUCTION AND SCORING MANAGEMENT SOFTWARE");
    expect(portalSrc).not.toContain("bg-amber-500/[0.08] border border-amber-500/25");
  });

  it("uses restrained architectural split buttons and dark primary CTA instead of yellow/blue boxes", () => {
    expect(portalSrc).toContain("od-btn-primary-dark");
    expect(portalSrc).not.toContain("od-btn-gold");
    expect(cssSrc).toContain("button.od-btn-primary-dark");
    expect(cssSrc).not.toContain("background: #EAB308 !important;");
    expect(cssSrc).not.toContain("background: #0284C7 !important;");
    expect(cssSrc).toContain(".od-card-title");
  });

  it("places Search tournaments on the left and sport filter controls on the right", () => {
    const toolbarStart = portalSrc.indexOf("od-discovery-toolbar");
    const searchIdx = portalSrc.indexOf('aria-label="Search tournaments"', toolbarStart);
    const allSportsIdx = portalSrc.indexOf("All Sports", toolbarStart);
    expect(toolbarStart).toBeGreaterThan(-1);
    expect(searchIdx).toBeGreaterThan(toolbarStart);
    expect(allSportsIdx).toBeGreaterThan(searchIdx);
  });

  it("renders a compact, visibly clickable profile menu trigger with ChevronDown and clean non-destructive Sign Out", () => {
    expect(portalSrc).toContain('aria-haspopup="menu"');
    expect(portalSrc).toContain("aria-expanded={open}");
    expect(portalSrc).toContain("<ChevronDown");
    expect(portalSrc).toContain("How to Use BidWar");
    expect(portalSrc).toContain("text-rose-600 hover:bg-rose-50 hover:text-rose-700");
    expect(portalSrc).not.toContain("text-destructive hover:bg-destructive/10");
  });

  it("renders a prominent Championship Finish header for completed tournaments without red dots or gold clutter", () => {
    expect(portalSrc).toContain("od-tournament-card--completed");
    expect(portalSrc).toContain("from-[#0F172A] via-[#1E293B] to-[#334155]");
    expect(portalSrc).toContain("text-emerald-400");
    expect(portalSrc).toContain("od-completed-sheen");
    expect(portalSrc).not.toContain('bg-sky-50 text-sky-700 border-sky-200"');
  });

  it("separates Getting Ready (indigo) and Auction Running (emerald) visually without boxed pills or circular status dots", () => {
    expect(portalSrc).toContain("od-eq-bar od-eq-bar--1");
    expect(portalSrc).toContain("od-telemetry-scan");
    expect(portalSrc).toContain("od-ready-tick--1");
    expect(portalSrc).toContain("text-[#047857]");
    expect(portalSrc).toContain("text-[#4338CA]");
    expect(portalSrc).not.toContain("px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-slate-100");
    expect(portalSrc).not.toContain("bg-emerald-600 animate-pulse");
  });

  it("uses sports-tech vector icons and color-coded sport labels", () => {
    expect(portalSrc).toContain("SportTechIcon");
    expect(portalSrc).toContain("SportTechCardWatermark");
    expect(portalSrc).toContain("resolveSportLabelColorClass");
  });

  it("defines smooth micro-animations with prefers-reduced-motion fallback in CSS", () => {
    expect(cssSrc).toContain("@keyframes odEqBar1");
    expect(cssSrc).toContain("@keyframes odTelemetryScan");
    expect(cssSrc).toContain("@keyframes odReadyStep");
    expect(cssSrc).toContain("@keyframes odCompletedSheen");
    expect(cssSrc).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("styles New Tournament plus icon cleanly in white and aligns Create Tournament Wizard to zero-gold Sports-Tech design", () => {
    const wizardSrc = readFileSync(
      path.resolve(__dirname, "../../components/tournament-creation/tournament-creation-wizard.tsx"),
      "utf8",
    );
    expect(portalSrc).toContain('Plus className="w-4 h-4 text-white stroke-[2.5]"');
    expect(portalSrc).toContain("bw-wizard-surface");
    expect(portalSrc).toContain("bw-wizard-btn-primary");
    expect(wizardSrc).toContain("bw-wizard-surface");
    expect(wizardSrc).toContain("bw-wizard-btn-primary");
    expect(wizardSrc).toContain("WizardSportIcon");
    expect(wizardSrc).toContain("min-h-[20px] flex items-center justify-between");
    expect(wizardSrc).toContain("PRIMARY_SPORT_OPTIONS");
    expect(wizardSrc).toContain("wizard-other-sport");
    expect(wizardSrc).toContain("Scoring of this sports will come soon.");
    expect(wizardSrc).toContain("Tournament Venue");
    expect(wizardSrc).toContain("showHint={false}");
    expect(wizardSrc).not.toContain("Ground or stadium where matches are played");
    expect(wizardSrc).not.toContain("overflow-y-auto pr-0.5");
    expect(cssSrc).toContain(".bw-wizard-surface.bw-wizard-surface input");
    expect(wizardSrc).not.toContain("border-amber-500");
    expect(wizardSrc).not.toContain("bg-amber-50");
    expect(wizardSrc).not.toContain("from-amber-400");
  });
});
