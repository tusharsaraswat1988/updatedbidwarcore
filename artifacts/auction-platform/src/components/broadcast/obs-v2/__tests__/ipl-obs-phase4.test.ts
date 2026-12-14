import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  advanceIplEventQueue,
  clampEventHoldMs,
  createIplEventQueueState,
  enqueueIplAuctionEvent,
  IPL_MAX_EVENT_HOLD_MS,
  IPL_MIN_EVENT_HOLD_MS,
  mapOutcomeToIplEvent,
} from "../ipl-event-queue";
import {
  groupSponsorsForShowcase,
  orderSponsorsForPresentation,
  resolveSponsorCategoryLabel,
  resolveSponsorTierRank,
} from "../overlay/sponsor-presentation";
import { IplEventGraphic } from "../overlay/IplEventGraphic";
import { IplSponsorParade, IplSponsorShowcase } from "../overlay/IplSponsorPresentation";
import { BroadcastStage } from "../BroadcastStage";
import { computeTournamentNameTier, TournamentBrand } from "../header/Header";
import { makeFrame } from "../preview/fixtures";
import {
  deferredRecordFromOutcome,
  outcomeEventKey,
  resolveAuctionDisplayOutcome,
} from "@/lib/auction-display-status";
import { parsePresentationContext } from "@/lib/presentation-context";
import type { SponsorLogo } from "../contracts";

const SAMPLE_SPONSORS: SponsorLogo[] = [
  { id: "assoc-1", name: "Alpha Cement", tier: "associate", logoUrl: "https://example.com/a.png" },
  { id: "co-1", name: "Blue Fin", tier: "co", label: "Co-Sponsor" },
  { id: "title-1", name: "Lions Diamond", tier: "title", logoUrl: "https://example.com/t.png" },
  { id: "assoc-2", name: "Gamma Energy", tier: "associate" },
  { id: "assoc-3", name: "Delta Foods", tier: "associate", logoUrl: "https://example.com/d.png" },
  { id: "assoc-4", name: "Echo Motors", tier: "associate", logoUrl: "https://example.com/e.png" },
  { id: "live-1", name: "LiveCast HD", tier: "live_streaming", logoUrl: "https://example.com/l.png" },
];

describe("IPL Style OBS V2 — Phase 4", () => {
  describe("Real auction event mapping (SOLD / UNSOLD / DEFERRED)", () => {
    it("resolves SOLD, UNSOLD, and real DEFERRED outcomes from backend state", () => {
      const sold = resolveAuctionDisplayOutcome({
        status: "active",
        lastAction: "SOLD: Virat Kohli to RCB",
        outcome: {
          type: "sold",
          playerId: 101,
          playerName: "Virat Kohli",
          teamName: "RCB",
          amount: 12000000,
        },
      });
      expect(sold?.type).toBe("sold");
      expect(outcomeEventKey(sold)).toContain("sold:Virat Kohli:12000000:RCB");

      const unsold = resolveAuctionDisplayOutcome({
        status: "active",
        lastAction: "UNSOLD: Karan Dutt",
        outcome: {
          type: "unsold",
          playerId: 102,
          playerName: "Karan Dutt",
        },
      });
      expect(unsold?.type).toBe("unsold");
      expect(outcomeEventKey(unsold)).toContain("unsold:102:");

      const deferred = resolveAuctionDisplayOutcome({
        status: "active",
        lastAction: "Brought later: Aarav Patel — select next player",
        outcome: {
          type: "deferred",
          playerId: 103,
          playerName: "Aarav Patel",
          amount: 500000,
        },
      });
      expect(deferred?.type).toBe("deferred");
      expect(deferredRecordFromOutcome(deferred)).toEqual({
        playerName: "Aarav Patel",
        photoUrl: null,
        basePrice: 500000,
      });
      expect(outcomeEventKey(deferred)).toContain("deferred:103:");
    });

    it("falls back to parsing legacy Brought later action string for deferred", () => {
      const deferred = resolveAuctionDisplayOutcome({
        status: "active",
        lastAction: "Brought later: Rohan Verma — select next player",
      });
      expect(deferred?.type).toBe("deferred");
    });

    it("handles missing optional player/team fields safely", () => {
      const ev = mapOutcomeToIplEvent({
        eventKey: "sold:fallback:1",
        outcomeType: "sold",
        playerName: "",
        teamName: "",
        amount: 2500000,
        timestamp: 1000,
      });
      expect(ev?.playerName).toBe("Player");
      expect(ev?.teamName).toBe("Winning Team");
      expect(ev?.teamShort).toBe("WIN");
    });
  });

  describe("Event queue lifecycle, deduplication & priority", () => {
    it("deduplicates repeated event keys and clamps hold durations", () => {
      expect(clampEventHoldMs(100)).toBe(IPL_MIN_EVENT_HOLD_MS);
      expect(clampEventHoldMs(999999)).toBe(IPL_MAX_EVENT_HOLD_MS);

      let state = createIplEventQueueState();
      const first = enqueueIplAuctionEvent(
        state,
        {
          eventKey: "sold:1",
          kind: "SOLD",
          timestamp: 1000,
          playerName: "Rohan Mehra",
          teamName: "Delhi Panthers",
          amount: 8000000,
          holdMs: 5000,
        },
        1000,
      );
      expect(first.changed).toBe(true);
      state = first.state;

      const dup = enqueueIplAuctionEvent(
        state,
        {
          eventKey: "sold:1",
          kind: "SOLD",
          timestamp: 1500,
          playerName: "Rohan Mehra",
          amount: 8000000,
        },
        1500,
      );
      expect(dup.changed).toBe(false);
    });

    it("prevents older events from overwriting newer active events and queues lower-priority newer events", () => {
      let state = createIplEventQueueState();
      state = enqueueIplAuctionEvent(
        state,
        {
          eventKey: "sold:2",
          kind: "SOLD",
          timestamp: 2000,
          playerName: "Arjun Sethi",
          teamName: "Sunbeams",
          amount: 9500000,
          holdMs: 5000,
        },
        2000,
      ).state;

      // Older event rejected
      const older = enqueueIplAuctionEvent(
        state,
        {
          eventKey: "unsold:1",
          kind: "UNSOLD",
          timestamp: 1500,
          playerName: "Old Player",
        },
        2100,
      );
      expect(older.changed).toBe(false);
      expect(older.state.active?.eventKey).toBe("sold:2");

      // Newer lower-priority DEFERRED queued
      const queued = enqueueIplAuctionEvent(
        older.state,
        {
          eventKey: "deferred:3",
          kind: "DEFERRED",
          timestamp: 2500,
          playerName: "Next Deferred",
          holdMs: 4000,
        },
        2500,
      );
      expect(queued.changed).toBe(false);
      expect(queued.state.active?.eventKey).toBe("sold:2");
      expect(queued.state.pending).toHaveLength(1);

      // Advance after SOLD expires -> DEFERRED activates
      const advanced = advanceIplEventQueue(queued.state, 7500);
      expect(advanced.changed).toBe(true);
      expect(advanced.state.active?.eventKey).toBe("deferred:3");

      // Advance after DEFERRED expires -> clears cleanly
      const cleared = advanceIplEventQueue(advanced.state, 12000);
      expect(cleared.changed).toBe(true);
      expect(cleared.state.active).toBeNull();
    });

    it("renders SOLD, UNSOLD, and DEFERRED event graphics with distinct markers", () => {
      const soldHtml = renderToStaticMarkup(
        createElement(IplEventGraphic, {
          event: {
            eventKey: "s1",
            kind: "SOLD",
            timestamp: 1,
            playerName: "Rohan Mehra",
            teamName: "Delhi Panthers",
            teamShort: "DEL",
            amount: 8500000,
          },
        }),
      );
      expect(soldHtml).toContain('data-event-kind="SOLD"');
      expect(soldHtml).toContain("Rohan Mehra");
      expect(soldHtml).toContain("Delhi Panthers");

      const unsoldHtml = renderToStaticMarkup(
        createElement(IplEventGraphic, {
          event: {
            eventKey: "u1",
            kind: "UNSOLD",
            timestamp: 2,
            playerName: "Karan Dutt",
          },
        }),
      );
      expect(unsoldHtml).toContain('data-event-kind="UNSOLD"');
      expect(unsoldHtml).toContain("Karan Dutt");

      const deferredHtml = renderToStaticMarkup(
        createElement(IplEventGraphic, {
          event: {
            eventKey: "d1",
            kind: "DEFERRED",
            timestamp: 3,
            playerName: "Aarav Patel",
          },
        }),
      );
      expect(deferredHtml).toContain('data-event-kind="DEFERRED"');
      expect(deferredHtml).toContain("Aarav Patel");
      expect(deferredHtml).toContain("RETURNED TO QUEUE");
    });
  });

  describe("Sponsor presentation ordering, grouping, showcase & parade", () => {
    it("parses sponsorMode from presentationContext and omits invalid values", () => {
      expect(parsePresentationContext({ context: "auction", revision: 1 }).sponsorMode).toBeUndefined();
      expect(
        parsePresentationContext({ context: "auction", revision: 2, sponsorMode: "showcase" }).sponsorMode,
      ).toBe("showcase");
      expect(
        parsePresentationContext({ context: "auction", revision: 3, sponsorMode: "parade" }).sponsorMode,
      ).toBe("parade");
      expect(
        parsePresentationContext({ context: "auction", revision: 4, sponsorMode: "ticker" }).sponsorMode,
      ).toBeUndefined();
      expect(
        parsePresentationContext({ context: "auction", revision: 5, sponsorMode: "invalid" }).sponsorMode,
      ).toBeUndefined();
    });

    it("preserves sponsor priority order (title -> co -> associate -> live_streaming)", () => {
      const ordered = orderSponsorsForPresentation(SAMPLE_SPONSORS);
      expect(ordered[0]?.id).toBe("title-1");
      expect(ordered[1]?.id).toBe("co-1");
      expect(ordered[ordered.length - 1]?.id).toBe("live-1");
      expect(resolveSponsorTierRank(ordered[0]!)).toBe("title");
      expect(resolveSponsorTierRank(ordered[1]!)).toBe("co");
      expect(resolveSponsorTierRank(ordered[2]!)).toBe("other");
      expect(resolveSponsorCategoryLabel(ordered[0]!)).toBe("TITLE SPONSOR");
      expect(resolveSponsorCategoryLabel(ordered[1]!)).toBe("CO-SPONSOR");
    });

    it("groups sponsors into balanced showcase pages of 4-6 items", () => {
      const pages = groupSponsorsForShowcase(SAMPLE_SPONSORS, 5);
      expect(pages.length).toBeGreaterThanOrEqual(2);
      expect(pages[0]?.length).toBeGreaterThanOrEqual(4);
      expect(pages[0]?.length).toBeLessThanOrEqual(6);
      expect(pages.flat()).toHaveLength(SAMPLE_SPONSORS.length);
    });

    it("renders Showcase and Parade modes with missing-logo fallback", () => {
      const showcaseHtml = renderToStaticMarkup(
        createElement(IplSponsorShowcase, { sponsors: SAMPLE_SPONSORS, pageSize: 5 }),
      );
      expect(showcaseHtml).toContain('data-sponsor-mode="showcase"');
      expect(showcaseHtml).toContain("Lions Diamond");
      expect(showcaseHtml).toContain('data-tier-rank="title"');
      expect(showcaseHtml).toContain('data-tier-rank="co"');
      expect(showcaseHtml).toContain("bw-sp-logo-fallback");

      const paradeHtml = renderToStaticMarkup(
        createElement(IplSponsorParade, { sponsors: SAMPLE_SPONSORS }),
      );
      expect(paradeHtml).toContain('data-sponsor-mode="parade"');
      expect(paradeHtml).toContain("Lions Diamond");
      expect(paradeHtml).toContain("1 / 7");
    });
  });

  describe("Ticker hide/restore & theme isolation on BroadcastStage", () => {
    const renderStage = (props: Parameters<typeof BroadcastStage>[0]) =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(BroadcastStage, props),
        ),
      );

    it("hides bottom patti ticker AND floating sponsor fade pill during IPL showcase/parade and restores both in ticker mode", () => {
      const frame = makeFrame("AUCTION");

      const tickerHtml = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "ticker" });
      expect(tickerHtml).toContain('data-sponsor-mode="ticker"');
      expect(tickerHtml).toContain("data-auction-patti");
      expect(tickerHtml).toContain("data-sponsor-fade");

      const showcaseHtml = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "showcase" });
      expect(showcaseHtml).toContain('data-sponsor-mode="showcase"');
      expect(showcaseHtml).not.toContain("data-auction-patti");
      expect(showcaseHtml).not.toContain("data-sponsor-fade");
      expect(showcaseHtml).toContain("bw-ipl-sponsor-showcase");

      const paradeHtml = renderStage({ frame, obsTheme: "ipl-style", sponsorMode: "parade" });
      expect(paradeHtml).toContain('data-sponsor-mode="parade"');
      expect(paradeHtml).not.toContain("data-auction-patti");
      expect(paradeHtml).not.toContain("data-sponsor-fade");
      expect(paradeHtml).toContain("bw-ipl-sponsor-parade");
    });

    it("does NOT render IPL event graphics or sponsor modes on premium-dark, gold, or crimson", () => {
      const frame = makeFrame("AUCTION");
      for (const theme of ["premium-dark", "gold", "crimson"] as const) {
        const html = renderStage({
          frame,
          obsTheme: theme,
          sponsorMode: "showcase",
          iplEvent: {
            eventKey: "s1",
            kind: "SOLD",
            timestamp: 1,
            playerName: "Test Player",
            amount: 100000,
            teamName: "Team A",
          },
        });
        expect(html).not.toContain("bw-ipl-sponsor-showcase");
        expect(html).not.toContain("bw-ipl-event");
        expect(html).toContain("data-auction-patti");
        expect(html).toContain("data-sponsor-fade");
      }
    });
  });

  describe("Header long tournament name handling & deduplication", () => {
    it("scales short, medium, long, and xxl names without duplicating tournament branding", () => {
      expect(computeTournamentNameTier("BPL 2026")).toEqual({ tier: "md", marquee: false });
      expect(computeTournamentNameTier("Delhi Premier Cricket League")).toEqual({
        tier: "lg",
        marquee: false,
      });
      expect(computeTournamentNameTier("All India Corporate Championship Season")).toEqual({
        tier: "xl",
        marquee: false,
      });
      expect(
        computeTournamentNameTier("RAJEEV STORES PRESENTS VYAPARI NETWORK CRICKET LEAGUE 4.0"),
      ).toEqual({
        tier: "xxl",
        marquee: false,
      });

      const longHtml = renderToStaticMarkup(
        createElement(TournamentBrand, {
          branding: {
            tournamentName: "RAJEEV",
            tournamentAccent: "STORES PRESENTS VYAPARI NETWORK CRICKET LEAGUE 4.0",
            tournamentShort: "RSVN",
          },
        }),
      );
      expect(longHtml).toContain('data-long="xxl"');
      expect(longHtml).toContain('data-marquee="false"');
      expect(longHtml).not.toContain("bw-tournament-marquee-track");
      // Strictly one visible occurrence of "RAJEEV" inside the title row (title attribute excluded)
      const titleRowMatch = longHtml.match(/class="bw-tournament-title-row"[^>]*>([\s\S]*?)<\/div>/);
      expect(titleRowMatch?.[1].match(/RAJEEV/g)?.length).toBe(1);
    });
  });

  describe("TEAM large crest & TOP5 player/team images", () => {
    const renderStage = (props: Parameters<typeof BroadcastStage>[0]) =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(BroadcastStage, props),
        ),
      );

    it("renders TEAM scene with large crest container and TOP5 with avatar + team crest fallbacks", () => {
      const teamFrame = makeFrame("TEAM");
      const teamHtml = renderStage({ frame: teamFrame, obsTheme: "ipl-style" });
      expect(teamHtml).toContain('data-scene="team"');
      expect(teamHtml).toContain("bw-team-crest");
      expect(teamHtml).toContain("bw-crest");

      const top5Frame = makeFrame("TOP5");
      if (top5Frame.scene === "TOP5") {
        top5Frame.model.entries[0] = {
          ...top5Frame.model.entries[0]!,
          photoUrl: "https://example.com/rohan.png",
          teamLogoUrl: "https://example.com/sun.png",
        };
      }
      const top5Html = renderStage({ frame: top5Frame, obsTheme: "ipl-style" });
      expect(top5Html).toContain("bw-top5-media");
      expect(top5Html).toContain("https://example.com/rohan.png");
      expect(top5Html).toContain("https://example.com/sun.png");
      expect(top5Html).toContain("bw-top5-avatar-wrap");
      expect(top5Html).toContain("bw-top5-crest-wrap");
    });
  });

  describe("CSS scoping, performance mode & reduced-motion safety", () => {
    it("keeps all Phase 4.1 rules scoped to ipl-style and disables motion in perf/reduced-motion", () => {
      const css = readFileSync(resolve(__dirname, "../broadcast.css"), "utf-8");
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"] .bw-slash::after');
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"] .bw-lt-row::after');
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"] .bw-footer::before');
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"][data-perf="on"] .bw-slash::after');
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"][data-perf="on"] .bw-lt-row::after');
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"][data-perf="on"] .bw-footer::before');
      expect(css).toContain('.bw-stage[data-obs-theme="ipl-style"] .bw-sold-amount');
      expect(css).toContain("prefers-reduced-motion: reduce");
      expect(css).not.toMatch(/backdrop-filter\s*:/);
    });
  });
});
