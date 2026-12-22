import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GlobalBrandingRibbonState } from "@/components/display/ribbon/states/GlobalBrandingRibbonState";
import type { GlobalBrandingPayload } from "@/lib/presentation-context";

function renderRibbonBranding(globalBranding: GlobalBrandingPayload, tournamentName = "Test Tournament"): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(GlobalBrandingRibbonState, {
        globalBranding,
        tournamentName,
      }),
    ),
  );
}

describe("Phase 3 Batch 2 — Defect C: Ribbon Sponsor Heading & Details Overrides", () => {
  it("1. Sponsor heading override renders on Ribbon", () => {
    const html = renderRibbonBranding({
      kind: "sponsor",
      sponsorId: "sp_1",
      name: "Apex Test Corp",
      logoUrl: "https://cdn.example.com/apex.png",
      tier: "TITLE",
      heading: "LIVE SPONSOR OVERRIDE",
      details: "Default Title Sponsor Spotlight",
      seq: 1,
    });
    expect(html).toContain('data-ribbon-global-branding="sponsor"');
    expect(html).toContain("LIVE SPONSOR OVERRIDE");
    expect(html).toContain("h-full");
  });

  it("2. Sponsor details override renders on Ribbon", () => {
    const html = renderRibbonBranding({
      kind: "sponsor",
      sponsorId: "sp_1",
      name: "Apex Test Corp",
      logoUrl: "https://cdn.example.com/apex.png",
      tier: "TITLE",
      heading: "Apex Official Title",
      details: "LIVE DETAILS OVERRIDE",
      seq: 2,
    });
    expect(html).toContain("LIVE DETAILS OVERRIDE");
  });

  it("3. Default heading/details render when no overrides are provided", () => {
    const html = renderRibbonBranding({
      kind: "sponsor",
      sponsorId: "sp_1",
      name: "Apex Test Corp",
      logoUrl: "https://cdn.example.com/apex.png",
      tier: "TITLE",
      heading: "Apex Official Title",
      details: "Default Title Sponsor Spotlight",
      seq: 3,
    });
    expect(html).toContain("Apex Official Title");
    expect(html).toContain("Default Title Sponsor Spotlight");
  });

  it("4. Missing optional fields use safe fallbacks", () => {
    const html = renderRibbonBranding(
      {
        kind: "sponsor",
        name: "Apex Test Corp",
        logoUrl: "",
        seq: 4,
      },
      "Fallback Cup",
    );
    expect(html).toContain("OFFICIAL PARTNER");
    expect(html).toContain("Apex Test Corp");
    expect(html).toContain("Fallback Cup");
  });

  it("5. Replacement sponsor uses its own current payload, not the previous sponsor's fields", () => {
    const firstHtml = renderRibbonBranding({
      kind: "sponsor",
      sponsorId: "sp_1",
      name: "Apex Test Corp",
      logoUrl: "https://cdn.example.com/apex.png",
      tier: "TITLE",
      heading: "LIVE SPONSOR OVERRIDE",
      details: "First Details",
      seq: 5,
    });
    expect(firstHtml).toContain("LIVE SPONSOR OVERRIDE");

    const secondHtml = renderRibbonBranding({
      kind: "sponsor",
      sponsorId: "sp_2",
      name: "Nova Test Labs",
      logoUrl: "https://cdn.example.com/nova.png",
      tier: "CO_SPONSOR",
      heading: "Nova Co-Sponsor",
      details: "Second Details",
      seq: 6,
    });
    expect(secondHtml).toContain("Nova Co-Sponsor");
    expect(secondHtml).toContain("Second Details");
    expect(secondHtml).not.toContain("LIVE SPONSOR OVERRIDE");
    expect(secondHtml).not.toContain("First Details");
  });

  it("6. BidWar branding remains unaffected", () => {
    const html = renderRibbonBranding({
      kind: "bidwar",
      heading: "BIDWAR LIVE",
      info: "Powered by BidWar",
      seq: 7,
    });
    expect(html).toContain('data-ribbon-global-branding="bidwar"');
    expect(html).toContain("BIDWAR LIVE");
    expect(html).toContain("Powered by BidWar");
  });

  it("7. GlobalBrandingControls keys override reset on stable sponsor identity rather than array reference", () => {
    const controlsSrc = readFileSync(
      resolve(__dirname, "../components/auction/global-branding-controls.tsx"),
      "utf8",
    );
    expect(controlsSrc).toContain("activeSponsorKey");
    expect(controlsSrc).toContain("}, [activeSponsorKey]);");
  });
});
