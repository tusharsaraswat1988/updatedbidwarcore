import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { BroadcastStage } from "../BroadcastStage";
import { makeFrame } from "../preview/fixtures";
import type { GlobalBrandingPayload } from "@/lib/presentation-context";

function renderStage(props: Parameters<typeof BroadcastStage>[0]): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(BroadcastStage, props),
    ),
  );
}

const SPONSOR_BRANDING: GlobalBrandingPayload = {
  kind: "sponsor",
  sponsorId: "sp_1",
  name: "Acme Corp",
  logoUrl: "https://cdn.example.com/acme.png",
  tier: "Title Sponsor",
  heading: "Official Title Partner",
  details: "Powering tonight's auction",
  seq: 1,
};

const BIDWAR_BRANDING: GlobalBrandingPayload = {
  kind: "bidwar",
  heading: "BIDWAR LIVE",
  info: "Auction Championship 2026",
  seq: 2,
};

describe("OBS V2 full-canvas Global Branding & Banner takeovers", () => {
  it("renders full 1920x1080 Global Sponsor takeover on normal auction scene", () => {
    const html = renderStage({
      frame: makeFrame("AUCTION"),
      globalBranding: SPONSOR_BRANDING,
    });
    expect(html).toContain('data-obs-takeover="global-branding"');
    expect(html).toContain('data-global-branding-takeover="sponsor"');
    expect(html).toContain("Official Title Partner");
    expect(html).toContain("Powering tonight&#x27;s auction");
  });

  it("renders Global BidWar takeover and prioritizes Global Branding over Banner", () => {
    const html = renderStage({
      frame: makeFrame("AUCTION"),
      globalBranding: BIDWAR_BRANDING,
      bannerActive: true,
      bannerVariant: "custom",
      bannerUrl: "https://cdn.example.com/banner.png",
    });
    expect(html).toContain('data-obs-takeover="global-branding"');
    expect(html).toContain('data-global-branding-takeover="bidwar"');
    expect(html).not.toContain('data-obs-takeover="banner"');
  });

  it("supports Default BidWar banner even when a custom bannerUrl exists", () => {
    const html = renderStage({
      frame: makeFrame("AUCTION"),
      bannerActive: true,
      bannerVariant: "default",
      bannerUrl: "https://cdn.example.com/banner.png",
    });
    expect(html).toContain('data-obs-takeover="banner"');
    expect(html).toContain('data-banner-variant="default"');
    expect(html).toContain('data-default-bidwar-banner="true"');
  });

  it("renders custom uploaded banner when bannerVariant is custom", () => {
    const html = renderStage({
      frame: makeFrame("AUCTION"),
      bannerActive: true,
      bannerVariant: "custom",
      bannerUrl: "https://cdn.example.com/custom-banner.png",
    });
    expect(html).toContain('data-obs-takeover="banner"');
    expect(html).toContain('data-banner-variant="custom"');
    expect(html).toContain("custom-banner.png");
  });

  it("preempts Global Branding and Banner during SOLD/UNSOLD outcomes", () => {
    const soldHtml = renderStage({
      frame: makeFrame("SOLD"),
      globalBranding: SPONSOR_BRANDING,
      bannerActive: true,
      bannerVariant: "default",
    });
    expect(soldHtml).not.toContain('data-obs-takeover="global-branding"');
    expect(soldHtml).not.toContain('data-obs-takeover="banner"');

    const unsoldHtml = renderStage({
      frame: makeFrame("UNSOLD"),
      globalBranding: BIDWAR_BRANDING,
      bannerActive: true,
    });
    expect(unsoldHtml).not.toContain('data-obs-takeover="global-branding"');
    expect(unsoldHtml).not.toContain('data-obs-takeover="banner"');
  });
});
