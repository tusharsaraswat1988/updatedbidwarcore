import { describe, it, expect } from "vitest";
import type { LiveSponsorDTO } from "@/lib/led-view/types";
import {
  resolveIplSponsorTierVisual,
  sortAndFilterIplSponsors,
} from "../side/ipl/IplSideSponsorStage";

describe("IplSideSponsorStage helpers", () => {
  it("sorts title first, then co_sponsor, then normal and filters blank entries", () => {
    const raw: LiveSponsorDTO[] = [
      { name: "Urban Gadget", type: "Boundary Partner", logoUrl: "", tier: "normal" },
      { name: "   ", type: "", logoUrl: "", tier: "normal" },
      { name: "Jio BP", type: "Co Sponsor", logoUrl: "https://example.com/jio.png", tier: "co_sponsor" },
      { name: "BPL", type: "Title Sponsor", logoUrl: "https://example.com/bpl.png", tier: "title" },
    ];

    const sorted = sortAndFilterIplSponsors(raw);
    expect(sorted.map((s) => `${s.tier}:${s.name}`)).toEqual([
      "title:BPL",
      "co_sponsor:Jio BP",
      "normal:Urban Gadget",
    ]);
  });

  it("gives title and co_sponsor longer hold durations and distinct glamour palettes", () => {
    const title = resolveIplSponsorTierVisual("title");
    const co = resolveIplSponsorTierVisual("co_sponsor");
    const normal = resolveIplSponsorTierVisual("normal");

    expect(title.holdMs).toBeGreaterThan(co.holdMs);
    expect(co.holdMs).toBeGreaterThan(normal.holdMs);
    expect(title.accentColor).toBe("#F5D77F");
    expect(title.secondaryColor).toBe("#A3E635");
    expect(co.accentColor).toBe("#38BDF8");
    expect(normal.accentColor).toBe("#A3E635");
  });
});
