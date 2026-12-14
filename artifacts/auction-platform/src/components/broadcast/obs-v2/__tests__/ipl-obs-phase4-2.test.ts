import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  resolveSponsorZoneVisibility,
  toSponsorOrchestrationState,
} from "../overlay/sponsor-zone-controller";
import {
  deduplicateSponsors,
  groupSponsorsForShowcase,
  orderSponsorsForPresentation,
} from "../overlay/sponsor-presentation";
import { IplLiveStreamingSponsorCard } from "../overlay/IplLiveStreamingSponsorCard";
import { BroadcastStage } from "../BroadcastStage";
import { makeFrame } from "../preview/fixtures";
import { parsePresentationContext } from "@/lib/presentation-context";
import type { SponsorLogo } from "../contracts";

const SPONSORS_WITH_LIVE: SponsorLogo[] = [
  { id: "title-1", name: "Lions Diamond", tier: "title", logoUrl: "https://example.com/t.png" },
  { id: "co-1", name: "Blue Fin", tier: "co", label: "Co-Sponsor" },
  { id: "assoc-1", name: "Alpha Cement", tier: "associate" },
  { id: "live-1", name: "LiveCast HD", tier: "live_streaming", logoUrl: "https://example.com/l.png" },
];

describe("IPL Style OBS V2 — Phase 4.2 Sponsor Zone Orchestration", () => {
  const renderStage = (props: Parameters<typeof BroadcastStage>[0]) =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(BroadcastStage, props),
      ),
    );

  describe("Centralized visibility matrix", () => {
    it("maps presentation modes to normal / showcase / parade orchestration states", () => {
      expect(toSponsorOrchestrationState(undefined)).toBe("normal");
      expect(toSponsorOrchestrationState(null)).toBe("normal");
      expect(toSponsorOrchestrationState("ticker")).toBe("normal");
      expect(toSponsorOrchestrationState("showcase")).toBe("showcase");
      expect(toSponsorOrchestrationState("parade")).toBe("parade");
    });

    it("enforces exact Normal mode visibility rules", () => {
      const vis = resolveSponsorZoneVisibility("ticker", {
        showTicker: true,
        hasLiveStreamingSponsors: true,
      });
      expect(vis).toEqual({
        state: "normal",
        headerSponsor: true,
        footerTicker: true,
        floatingRightCard: true,
        leftLiveSponsorCard: true,
        expandedShowcase: false,
        expandedParade: false,
      });

      const noLive = resolveSponsorZoneVisibility("ticker", {
        showTicker: true,
        hasLiveStreamingSponsors: false,
      });
      expect(noLive.leftLiveSponsorCard).toBe(false);
    });

    it("enforces exact Showcase mode visibility rules (suppresses ticker, floating right, left live)", () => {
      const vis = resolveSponsorZoneVisibility("showcase", {
        showTicker: true,
        hasLiveStreamingSponsors: true,
      });
      expect(vis).toEqual({
        state: "showcase",
        headerSponsor: true,
        footerTicker: false,
        floatingRightCard: false,
        leftLiveSponsorCard: false,
        expandedShowcase: true,
        expandedParade: false,
      });
    });

    it("enforces exact Parade mode visibility rules (suppresses ticker, floating right, left live, showcase)", () => {
      const vis = resolveSponsorZoneVisibility("parade", {
        showTicker: true,
        hasLiveStreamingSponsors: true,
      });
      expect(vis).toEqual({
        state: "parade",
        headerSponsor: true,
        footerTicker: false,
        floatingRightCard: false,
        leftLiveSponsorCard: false,
        expandedShowcase: false,
        expandedParade: true,
      });
    });

    it("stays deterministic across rapid repeated mode switches", () => {
      const sequence = ["ticker", "showcase", "parade", "showcase", "ticker", "ticker"] as const;
      const states = sequence.map((m) => resolveSponsorZoneVisibility(m, { hasLiveStreamingSponsors: true }));
      expect(states.map((s) => s.state)).toEqual([
        "normal",
        "showcase",
        "parade",
        "showcase",
        "normal",
        "normal",
      ]);
      for (const s of states) {
        // Showcase and Parade are always mutually exclusive
        expect(s.expandedShowcase && s.expandedParade).toBe(false);
        // Expanded modes never co-exist with ticker or floating cards
        if (s.expandedShowcase || s.expandedParade) {
          expect(s.footerTicker).toBe(false);
          expect(s.floatingRightCard).toBe(false);
          expect(s.leftLiveSponsorCard).toBe(false);
        }
      }
    });
  });

  describe("BroadcastStage SSR integration across all 4 zones", () => {
    it("Normal mode shows Header, Ticker, Floating Right, and mounts Left Live zone when eligible", () => {
      const frame = { ...makeFrame("AUCTION"), sponsors: SPONSORS_WITH_LIVE };
      const html = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "ticker" });
      expect(html).toContain('data-sponsor-state="normal"');
      expect(html).toContain("data-header-sponsor-slot");
      expect(html).toContain("data-auction-patti");
      expect(html).toContain("data-sponsor-fade");
      expect(html).toContain('data-sponsor-zone="live-streaming-left"');
      expect(html).not.toContain("bw-ipl-sponsor-showcase");
      expect(html).not.toContain("bw-ipl-sponsor-parade");
    });

    it("Showcase mode preserves Header and hides Ticker, Floating Right, and Left Live zone", () => {
      const frame = { ...makeFrame("AUCTION"), sponsors: SPONSORS_WITH_LIVE };
      const html = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "showcase" });
      expect(html).toContain('data-sponsor-state="showcase"');
      expect(html).toContain("data-header-sponsor-slot");
      expect(html).not.toContain("data-auction-patti");
      expect(html).not.toContain("data-sponsor-fade");
      expect(html).not.toContain('data-sponsor-zone="live-streaming-left"');
      expect(html).toContain("bw-ipl-sponsor-showcase");
      expect(html).not.toContain("bw-ipl-sponsor-parade");
    });

    it("Parade mode preserves Header and hides Ticker, Floating Right, Left Live, and Showcase", () => {
      const frame = { ...makeFrame("AUCTION"), sponsors: SPONSORS_WITH_LIVE };
      const html = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "parade" });
      expect(html).toContain('data-sponsor-state="parade"');
      expect(html).toContain("data-header-sponsor-slot");
      expect(html).not.toContain("data-auction-patti");
      expect(html).not.toContain("data-sponsor-fade");
      expect(html).not.toContain('data-sponsor-zone="live-streaming-left"');
      expect(html).not.toContain("bw-ipl-sponsor-showcase");
      expect(html).toContain("bw-ipl-sponsor-parade");
    });

    it("omits Left Live zone when no live_streaming sponsor exists", () => {
      const frame = {
        ...makeFrame("AUCTION"),
        sponsors: SPONSORS_WITH_LIVE.filter((s) => s.tier !== "live_streaming"),
      };
      const html = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "ticker" });
      expect(html).not.toContain('data-sponsor-zone="live-streaming-left"');
    });

    it("handles empty sponsor lists cleanly without crashing", () => {
      const frame = { ...makeFrame("AUCTION"), sponsors: [] };
      const html = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "showcase" });
      expect(html).not.toContain('data-sponsor-zone="live-streaming-left"');
      expect(html).not.toContain("data-sponsor-fade");
      expect(html).not.toContain("bw-ipl-sponsor-showcase");
    });

    it("keeps non-IPL themes isolated from Zone D and expanded modes", () => {
      const frame = { ...makeFrame("AUCTION"), sponsors: SPONSORS_WITH_LIVE };
      for (const theme of ["premium-dark", "gold", "crimson"] as const) {
        const html = renderStage({ frame, obsTheme: theme, sponsorMode: "showcase" });
        expect(html).not.toContain('data-sponsor-zone="live-streaming-left"');
        expect(html).not.toContain("bw-ipl-sponsor-showcase");
        expect(html).toContain("data-auction-patti");
        expect(html).toContain("data-sponsor-fade");
      }
    });
  });

  describe("Deduplication & Zone D category isolation", () => {
    it("deduplicates duplicate sponsors in orderSponsorsForPresentation and showcase groups", () => {
      const dupes: SponsorLogo[] = [
        { id: "title-1", name: "Lions Diamond", tier: "title" },
        { id: "title-1", name: "Lions Diamond", tier: "title" },
        { id: "co-1", name: "Blue Fin", tier: "co" },
        { id: "co-1", name: "blue fin", tier: "co" },
        { id: "assoc-1", name: "Alpha", tier: "associate" },
      ];
      expect(deduplicateSponsors(dupes)).toHaveLength(3);
      expect(orderSponsorsForPresentation(dupes)).toHaveLength(3);
      expect(groupSponsorsForShowcase(dupes, 5).flat()).toHaveLength(3);
    });

    it("Zone D renders nothing when only non-live_streaming sponsors are passed", () => {
      const html = renderToStaticMarkup(
        createElement(IplLiveStreamingSponsorCard, {
          sponsors: SPONSORS_WITH_LIVE.filter((s) => s.tier !== "live_streaming"),
          active: true,
        }),
      );
      expect(html).toBe("");
    });
  });

  describe("SSE context sync & CSS performance overrides", () => {
    it("round-trips sponsorMode through parsePresentationContext", () => {
      expect(
        parsePresentationContext({ context: "auction", revision: 12, sponsorMode: "showcase" }),
      ).toMatchObject({ sponsorMode: "showcase", revision: 12 });
      expect(
        parsePresentationContext({ context: "auction", revision: 13, sponsorMode: "parade" }),
      ).toMatchObject({ sponsorMode: "parade", revision: 13 });
      expect(
        parsePresentationContext({ context: "auction", revision: 14, sponsorMode: null })
          .sponsorMode,
      ).toBeUndefined();
    });

    it("scopes Zone D styles to ipl-style and disables shadows under data-perf=on", () => {
      const css = readFileSync(resolve(__dirname, "../broadcast.css"), "utf-8");
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"] .bw-ipl-live-sponsor-card');
      expect(css).toContain(
        '.bw-stage[data-obs-theme="ipl-style"][data-perf="on"] .bw-ipl-live-sponsor-card',
      );
      expect(css).not.toMatch(/backdrop-filter\s*:/);
    });
  });
});
