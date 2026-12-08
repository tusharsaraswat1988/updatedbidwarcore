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

  it("applies the light scope to standalone public campaign pages", () => {
    for (const path of [
      "pages/bpl/bpl-hub.tsx",
      "pages/bpl/bpl-edition.tsx",
      "pages/upcoming-auctions.tsx",
      "pages/auction-tips.tsx",
    ]) {
      expect(source(path), path).toContain("bw-home-light");
    }
    expect(source("pages/seo-sport-landing.tsx")).toContain("<PublicWebsiteLayout");
  });

  it("keeps theme overrides opt-in and broadcast styling isolated", () => {
    const css = source("styles/public-site-light-theme.css");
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
