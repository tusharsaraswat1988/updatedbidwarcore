import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
function source(relativePath: string): string {
  return readFileSync(join(srcRoot, relativePath), "utf8");
}

describe("unified public light theme boundaries", () => {
  it("applies the shared light scope to the common public layout and homepage", () => {
    expect(source("components/public-website-layout.tsx")).toContain("lovable-home bw-home-light");
    expect(source("pages/lovable-home.tsx")).toContain("lovable-home bw-home-light");
  });

  it("applies the light scope to standalone public campaign pages via PublicWebsiteLayout", () => {
    for (const path of [
      "pages/bpl/bpl-hub.tsx",
      "pages/bpl/bpl-edition.tsx",
      "pages/upcoming-auctions.tsx",
      "pages/auction-tips.tsx",
      "pages/seo-sport-landing.tsx",
    ]) {
      expect(source(path), path).toContain("<PublicWebsiteLayout");
    }
  });

  it("uses a restrained sports-tech hierarchy and centralized icon system on the homepage", () => {
    const home = source("pages/lovable-home.tsx");
    const navbar = source("components/public-navbar.tsx");
    const iconSystem = source("lib/public-icon-system.ts");
    const css = source("styles/public-homepage-light.css");

    expect(home).toContain("SPORTS AUCTION &amp; TOURNAMENT MANAGEMENT PLATFORM");
    expect(home).toContain("Run Your Tournament.");
    expect(home).toContain("From First Bid to Final Score.");
    expect(home).toContain("LIVE FAN PAGES");
    expect(home).toContain("https://fan.bidwar.in");
    expect(home).toContain("Player Auctions");
    expect(home).toContain("Cricket Scoring");
    expect(home).toContain("Badminton Scoring");
    expect(home).toContain("Broadcast & OBS");
    expect(home).toContain("public-icon-system");
    expect(home).not.toContain("BidPulseMotif");
    expect(home).not.toContain("🏆");

    expect(navbar).toContain("LIVE FAN PAGES");
    expect(navbar).toContain("useLiveFanPagesUrl");
    expect(navbar).not.toContain("https://fan.bidwar.in");
    expect(navbar).not.toContain("🏆");

    expect(iconSystem).toContain("Gavel");
    expect(iconSystem).toContain("CircleDot");
    expect(iconSystem).toContain("Trophy");
    expect(iconSystem).toContain("MonitorPlay");

    expect(css).toContain(".bw-home-light .lucide");
    expect(css).toContain("#0F172A");
  });

  it("keeps theme overrides opt-in and broadcast styling isolated", () => {
    const css = source("styles/public-homepage-light.css");
    expect(css).toContain(".bw-home-light");
    expect(css).toContain(".bw-broadcast-dark");
    expect(css).not.toContain(":root");
    for (const path of [
      "components/operator-layout.tsx",
      "pages/auction-operator-v2.tsx",
      "pages/score-display.tsx",
      "pages/liveviewer.tsx",
    ]) {
      expect(source(path), path).not.toContain("bw-home-light");
    }
  });
});
