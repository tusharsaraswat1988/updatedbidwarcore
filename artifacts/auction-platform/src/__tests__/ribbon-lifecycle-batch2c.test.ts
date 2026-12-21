import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { RibbonStage } from "@/components/display/ribbon/RibbonStage";
import {
  DEFAULT_RIBBON_HARDWARE_CONFIG,
  type RibbonControllerSnapshot,
} from "@/components/display/ribbon/types";
import { IPL_RIBBON_THEME } from "@/components/display/ribbon/themes/ipl-ribbon-theme";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function renderRibbonStage(snapshot: RibbonControllerSnapshot): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(RibbonStage, {
        tournamentName: "BidWar Premier League",
        tournamentLogoUrl: null,
        teams: [
          { id: "1", name: "Royal Strikers", short: "RST", color: "#2563EB", logoUrl: null, purseRemaining: 100, playersBought: 2, sponsorName: null, sponsorLogoUrl: null },
          { id: "2", name: "Super Kings", short: "SKG", color: "#F59E0B", logoUrl: null, purseRemaining: 100, playersBought: 2, sponsorName: null, sponsorLogoUrl: null },
        ],
        sponsors: [],
        snapshot,
        theme: IPL_RIBBON_THEME,
        hardware: DEFAULT_RIBBON_HARDWARE_CONFIG,
      }),
    ),
  );
}

describe("Phase 3 Batch 2C — Ribbon Global Branding & Lifecycle", () => {
  it("renders persistent Global Sponsor branding in RibbonStage", () => {
    const html = renderRibbonStage({
      activeState: "GLOBAL_BRANDING",
      showcaseKind: "team",
      introStage: "announcement",
      transitionKey: "global:sponsor:4",
      teamIndex: 0,
      sponsorIndex: 0,
      activeEvent: null,
      isEventActive: false,
      globalBranding: {
        kind: "sponsor",
        name: "Acme Corp",
        logoUrl: "https://cdn.example.com/acme.png",
        tier: "Title Sponsor",
        heading: "Official Title Partner",
        details: "Live Stage Presentation",
        seq: 4,
      },
    });

    expect(html).toContain('data-ribbon-global-branding="sponsor"');
    expect(html).toContain('data-global-branding-seq="4"');
    expect(html).toContain("Official Title Partner");
    expect(html).toContain("Live Stage Presentation");
  });

  it("renders persistent Global BidWar branding in RibbonStage", () => {
    const html = renderRibbonStage({
      activeState: "GLOBAL_BRANDING",
      showcaseKind: "team",
      introStage: "announcement",
      transitionKey: "global:bidwar:5",
      teamIndex: 0,
      sponsorIndex: 0,
      activeEvent: null,
      isEventActive: false,
      globalBranding: {
        kind: "bidwar",
        heading: "BIDWAR AUCTION 2026",
        info: "Official Broadcast Engine",
        seq: 5,
      },
    });

    expect(html).toContain('data-ribbon-global-branding="bidwar"');
    expect(html).toContain('data-global-branding-seq="5"');
    expect(html).toContain("BIDWAR AUCTION 2026");
    expect(html).toContain("Official Broadcast Engine");
  });

  it("removes manualTriggerKey event-clearing and reconnect baseline reset from useRibbonController", () => {
    const controllerSrc = readFileSync(
      resolve(__dirname, "../components/display/ribbon/use-ribbon-controller.ts"),
      "utf8",
    );
    expect(controllerSrc).not.toContain("clearRibbonActiveEvent");
    expect(controllerSrc).not.toContain("wasDisconnected && isNowConnected");
    expect(controllerSrc).toContain("pinnedTeamIndex");
  });

  it("enforces priority Outcomes/Intro -> Global Branding -> 8s Stinger -> Forced/Auto in RibbonDisplayShell", () => {
    const shellSrc = readFileSync(
      resolve(__dirname, "../components/display/ribbon/RibbonDisplayShell.tsx"),
      "utf8",
    );
    const eventIdx = shellSrc.indexOf("if (snapshot.isEventActive)");
    const globalIdx = shellSrc.indexOf("if (globalBranding)");
    const stingerIdx = shellSrc.indexOf("if (bidwarStingerKey)");
    expect(eventIdx).toBeGreaterThan(-1);
    expect(globalIdx).toBeGreaterThan(eventIdx);
    expect(stingerIdx).toBeGreaterThan(globalIdx);
  });
});
