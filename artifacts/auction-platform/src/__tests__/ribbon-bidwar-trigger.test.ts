import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePresentationContext } from "@/lib/presentation-context";
import { BIDWAR_STINGER_TIMING } from "../components/display/ribbon/states/BidwarBrandingState";

const ROOT = path.resolve(__dirname, "..");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Stage Ribbon LED — BIDWAR Branding (8s) Stinger & Trigger Audit", () => {
  it("defines the exact 8-second 3-beat storyboard timing", () => {
    expect(BIDWAR_STINGER_TIMING.beat1LogoMs).toBe(2200);
    expect(BIDWAR_STINGER_TIMING.beat2TaglineAtMs).toBe(2200);
    expect(BIDWAR_STINGER_TIMING.beat3ImpactAtMs).toBe(4200);
    expect(BIDWAR_STINGER_TIMING.beat3LockupAtMs).toBe(6700);
    expect(BIDWAR_STINGER_TIMING.totalDurationMs).toBe(8000);
    expect(
      BIDWAR_STINGER_TIMING.totalDurationMs - BIDWAR_STINGER_TIMING.beat3LockupAtMs,
    ).toBe(1300);
  });

  it("isolates ribbonBrandSeq in presentationContext without mutating sponsorMode", () => {
    const parsed = parsePresentationContext({
      context: "auction",
      selectedTeamId: null,
      revision: 12,
      sponsorMode: "showcase",
      ribbonBrandSeq: 4,
    });
    expect(parsed.sponsorMode).toBe("showcase");
    expect(parsed.ribbonBrandSeq).toBe(4);

    // Unknown/legacy sponsorMode values like "bidwar" are ignored so OBS V2 is never affected
    const legacy = parsePresentationContext({
      context: "auction",
      selectedTeamId: null,
      revision: 13,
      sponsorMode: "bidwar",
    });
    expect(legacy.sponsorMode).toBeUndefined();
  });

  it("keeps the operator button label and fires triggerRibbonBrand without changing sponsorMode", () => {
    const popoverSrc = readSrc("components/auction/operator-ribbon-popover.tsx");
    expect(popoverSrc).toContain("BIDWAR Branding (8s Flash)");
    expect(popoverSrc).toContain("triggerRibbonBrand: true");
    expect(popoverSrc).not.toContain('applyMode("bidwar"');
  });

  it("captures baseline on load/reconnect, cancels on player events or mode change, and auto-returns after 8s", () => {
    const shellSrc = readSrc("components/display/ribbon/RibbonDisplayShell.tsx");
    expect(shellSrc).toContain("ribbonBrandBaselineCapturedRef");
    expect(shellSrc).toContain("lastSeenRibbonBrandSeqRef");
    expect(shellSrc).toContain("clearBidwarTimer");
    expect(shellSrc).toContain("modeChanged || Boolean(globalBranding)");
    expect(shellSrc).toContain("current === triggerKey ? null : current");
    expect(shellSrc).toContain("isStateReady = !view.loading && auctionState !== undefined");
    expect(shellSrc).toContain("if (snapshot.isEventActive)");
  });

  it("preserves active outcomes during operator triggers and gates baseline until ready", () => {
    const controllerSrc = readSrc("components/display/ribbon/use-ribbon-controller.ts");
    expect(controllerSrc).not.toContain("clearRibbonActiveEvent");
    expect(controllerSrc).toContain("if (view.loading || !ready) return;");
    expect(controllerSrc).toContain("pinnedTeamIndex");
  });

  it("renders all 3 beats with transparent Admin Brand Logo and IPL_RIBBON_THEME colors", () => {
    const stateSrc = readSrc("components/display/ribbon/states/BidwarBrandingState.tsx");
    expect(stateSrc).toContain('data-ribbon-bidwar-beat="1"');
    expect(stateSrc).toContain('data-ribbon-bidwar-beat="2"');
    expect(stateSrc).toContain('data-ribbon-bidwar-beat="3"');
    expect(stateSrc).toContain("FROM AUCTION TO CHAMPION");
    expect(stateSrc).toContain("useBranding()");
    expect(stateSrc).not.toContain("bidwar-icon-official.png");
    expect(stateSrc).not.toContain("adaptiveLogoPlate");
  });
});
