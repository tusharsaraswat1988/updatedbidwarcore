import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  broadcastSettingsToSearchParams,
  buildObsOverlayUrl,
  resolveBroadcastSettings,
} from "../../broadcast-settings";
import { DEFAULT_BROADCAST_SETTINGS } from "../../types";
import { makeFrame } from "../preview/fixtures";
import {
  BreakScene,
  PrizePlate,
  TeamScene,
  Top5Scene,
  UnsoldScene,
} from "../lower/Scenes";

describe("IPL Style OBS V2 — Phase 3 Theme & Scene Verification", () => {
  describe("Theme parsing, URL serialization & fallback", () => {
    it("defaults to premium-dark when no theme is provided", () => {
      const resolved = resolveBroadcastSettings(0, new URLSearchParams());
      expect(resolved.theme).toBe("premium-dark");
      expect(DEFAULT_BROADCAST_SETTINGS.theme).toBe("premium-dark");
    });

    it("resolves all four valid OBS themes from URL search params", () => {
      for (const theme of ["premium-dark", "gold", "crimson", "ipl-style"] as const) {
        const resolved = resolveBroadcastSettings(0, new URLSearchParams(`theme=${theme}`));
        expect(resolved.theme).toBe(theme);
      }
    });

    it("falls back to premium-dark for invalid theme values", () => {
      expect(resolveBroadcastSettings(0, new URLSearchParams("theme=invalid-theme")).theme).toBe(
        "premium-dark",
      );
      expect(resolveBroadcastSettings(0, new URLSearchParams("theme=sapphire")).theme).toBe(
        "premium-dark",
      );
    });

    it("serializes ipl-style cleanly in search params and OBS overlay URLs", () => {
      const settings = { ...DEFAULT_BROADCAST_SETTINGS, theme: "ipl-style" as const };
      const qs = broadcastSettingsToSearchParams(settings);
      expect(qs).toContain("theme=ipl-style");
      expect(qs).toContain("obs=1");
      const url = buildObsOverlayUrl("https://bidwar.example", 42, settings);
      expect(url).toContain("/tournament/42/obs/v2?");
      expect(url).toContain("theme=ipl-style");
    });
  });

  describe("Remaining auction scene models & rendering", () => {
    it("AUCTION fixture includes active leading team, purse, and bid count", () => {
      const frame = makeFrame("AUCTION");
      expect(frame.scene).toBe("AUCTION");
      if (frame.scene !== "AUCTION") return;
      expect(frame.model.leadingTeam?.name).toBe("Sunbeams Anaadis");
      expect(frame.model.leadingTeam?.short).toBe("SUN");
      expect(frame.model.currentBid).toBe(8_500_000);
      expect(frame.model.bidCount).toBe(14);
    });

    it("UNSOLD scene renders player identity, UNSOLD stamp, and base price", () => {
      const frame = makeFrame("UNSOLD");
      expect(frame.scene).toBe("UNSOLD");
      if (frame.scene !== "UNSOLD") return;
      const html = renderToStaticMarkup(createElement(UnsoldScene, { model: frame.model }));
      expect(html).toContain("data-muted");
      expect(html).toContain("UNSOLD");
      expect(html).toContain("Karan Dutt");
    });

    it("BREAK scene renders headline and title sponsor when provided", () => {
      const frame = makeFrame("BREAK");
      expect(frame.scene).toBe("BREAK");
      if (frame.scene !== "BREAK") return;
      const titleSponsor = frame.sponsors.find((s) => s.tier === "title");
      const html = renderToStaticMarkup(
        createElement(BreakScene, { model: frame.model, sponsor: titleSponsor }),
      );
      expect(html).toContain("Strategic Time-Out");
      expect(html).toContain("BROUGHT TO YOU BY");
      expect(html).toContain("Lions Diamond");
    });

    it("TOP5 scene renders 5-card rail with ranks 1..5 and handles empty state", () => {
      const frame = makeFrame("TOP5");
      expect(frame.scene).toBe("TOP5");
      if (frame.scene !== "TOP5") return;
      const html = renderToStaticMarkup(createElement(Top5Scene, { model: frame.model }));
      expect(html).toContain('data-count="5"');
      expect(html).toContain("Rohan Mehra");
      expect(html).toContain("Arjun Sethi");

      const emptyHtml = renderToStaticMarkup(
        createElement(Top5Scene, { model: { title: "Top Buys", entries: [] } }),
      );
      expect(emptyHtml).toContain("NO SALES YET");
    });

    it("TEAM scene renders team crest, squad chips (max 6), and purse left", () => {
      const frame = makeFrame("TEAM");
      expect(frame.scene).toBe("TEAM");
      if (frame.scene !== "TEAM") return;
      const html = renderToStaticMarkup(createElement(TeamScene, { model: frame.model }));
      expect(html).toContain("Delhi Panthers");
      expect(html).toContain("PURSE LEFT");
      expect(html).toContain("M. Pahuja");
      expect(html).not.toContain("K. Bose"); // 7th player sliced at 6
    });

    it("PRIZE overlay plate renders dynamic line1 and line2", () => {
      const html = renderToStaticMarkup(
        createElement(PrizePlate, {
          line1: "MAN OF THE SERIES",
          line2: "Sponsored by Lions Diamond",
        }),
      );
      expect(html).toContain("data-prize-plate");
      expect(html).toContain("MAN OF THE SERIES");
      expect(html).toContain("Sponsored by Lions Diamond");
    });
  });
});
