import { describe, expect, it } from "vitest";
import {
  buildSpotlightSlides,
  getTierBadgeLabel,
  shouldShowSpotlightSubtitle,
} from "../v1/SponsorSpotlight";
import { getTopStripStandbyLabel } from "../v1/TopStrip";
import type { LiveSponsorDTO } from "@/lib/led-view/types";

describe("SponsorSpotlight P1 broadcast upgrades", () => {
  it("orders sponsors by tier (title -> co_sponsor -> normal) and appends a wall slide for multiple sponsors", () => {
    const sponsors: LiveSponsorDTO[] = [
      { name: "Admatrix", type: "4 & 6 Sponsor", logoUrl: "/ad.png", tier: "normal" },
      { name: "Sajeev Stores", type: "Title Sponsor", logoUrl: "/sajeev.png", tier: "title" },
      { name: "Arya Outdoor", type: "Outdoor Media", logoUrl: "/arya.png", tier: "co_sponsor" },
      { name: "   ", type: "", logoUrl: "  ", tier: "normal" },
    ];

    const slides = buildSpotlightSlides(sponsors);
    expect(slides).toHaveLength(4);
    expect(slides[0]?.kind).toBe("spotlight");
    if (slides[0]?.kind === "spotlight") {
      expect(slides[0].sponsor.name).toBe("Sajeev Stores");
      expect(slides[0].tier).toBe("title");
      expect(slides[0].durationMs).toBeGreaterThan(4800);
    }
    expect(slides[1]?.kind).toBe("spotlight");
    if (slides[1]?.kind === "spotlight") {
      expect(slides[1].sponsor.name).toBe("Arya Outdoor");
      expect(slides[1].tier).toBe("co_sponsor");
    }
    expect(slides[2]?.kind).toBe("spotlight");
    if (slides[2]?.kind === "spotlight") {
      expect(slides[2].sponsor.name).toBe("Admatrix");
    }
    expect(slides[3]?.kind).toBe("wall");
    if (slides[3]?.kind === "wall") {
      expect(slides[3].sponsors.map((s) => s.name)).toEqual([
        "Sajeev Stores",
        "Arya Outdoor",
        "Admatrix",
      ]);
    }
  });

  it("omits wall slide when only a single sponsor is configured", () => {
    const slides = buildSpotlightSlides([
      { name: "Solo Sponsor", type: "Partner", logoUrl: "/solo.png", tier: "normal" },
    ]);
    expect(slides).toHaveLength(1);
    expect(slides[0]?.kind).toBe("spotlight");
  });

  it("formats tier badge labels cleanly without duplicating the tier title", () => {
    expect(
      getTierBadgeLabel(
        { name: "A", type: "Title Sponsor", logoUrl: "" },
        "title",
      ),
    ).toBe("★ Title Sponsor");
    expect(
      getTierBadgeLabel(
        { name: "B", type: "Presenting Partner", logoUrl: "" },
        "title",
      ),
    ).toBe("★ Title Sponsor · Presenting Partner");
    expect(
      getTierBadgeLabel(
        { name: "C", type: "4 & 6 Sponsor", logoUrl: "" },
        "normal",
      ),
    ).toBe("4 & 6 Sponsor");
  });

  it("suppresses duplicate spotlight subtitle when badge already shows the exact role", () => {
    expect(
      shouldShowSpotlightSubtitle(
        { name: "Kuber", type: "Jersey Sponsor", logoUrl: "", tier: "normal" },
        "normal",
      ),
    ).toBe(false);
    expect(
      shouldShowSpotlightSubtitle(
        { name: "BPL", type: "Title Sponsor", logoUrl: "", tier: "title" },
        "title",
      ),
    ).toBe(false);
    expect(
      shouldShowSpotlightSubtitle(
        { name: "BPL", type: "Presenting Partner", logoUrl: "", tier: "title" },
        "title",
      ),
    ).toBe(false);
  });
});

describe("TopStrip P1 contextual standby status", () => {
  it("maps active standby states cleanly while preserving ON DECK mid-auction", () => {
    expect(
      getTopStripStandbyLabel({ derivedState: "awaitingNext" }),
    ).toBe("Next Player Up");
    expect(
      getTopStripStandbyLabel({ derivedState: "idle" }),
    ).toBe("ON DECK");
  });
});
