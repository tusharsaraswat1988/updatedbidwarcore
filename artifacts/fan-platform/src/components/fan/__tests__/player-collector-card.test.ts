import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  COLLECTOR_CARD_HEIGHT,
  COLLECTOR_CARD_WIDTH,
  buildPlayerCardFilename,
  resolveBackdropNameParts,
  resolveCollectorCardTheme,
  resolvePlayerCardSpecs,
} from "../player-collector-card";

describe("PlayerCollectorCard4x5 design & data contracts", () => {
  it("uses exact 4:5 Instagram vertical dimensions (540x675 -> 1080x1350 @ 2x)", () => {
    expect(COLLECTOR_CARD_WIDTH).toBe(540);
    expect(COLLECTOR_CARD_HEIGHT).toBe(675);
    expect(COLLECTOR_CARD_WIDTH / COLLECTOR_CARD_HEIGHT).toBeCloseTo(4 / 5, 5);
  });

  it("extracts up to 4 deduplicated real player specs without placeholders", () => {
    const specs = resolvePlayerCardSpecs({
      id: 1,
      name: "Dr Prashant Singh",
      role: "all_rounder",
      battingStyle: "Right Hand",
      bowlingStyle: "Right Arm Medium",
      city: "Varanasi",
      age: 31,
      status: "available",
      specifications: [
        { groupName: "Role", value: "All Rounder" },
        { groupName: "Batting Style", value: "Right Hand" },
        { groupName: "Category", value: "Marquee" },
      ],
    });

    expect(specs.length).toBeLessThanOrEqual(4);
    expect(specs[0]).toEqual({ label: "ROLE", value: "All Rounder" });
    expect(specs.some((s) => s.label === "BATTING STYLE" && s.value === "Right Hand")).toBe(true);
    expect(specs.some((s) => s.label === "CATEGORY" && s.value === "Marquee")).toBe(true);
    expect(specs.filter((s) => s.value === "Right Hand")).toHaveLength(1);
    expect(specs.every((s) => s.value !== "—" && s.value.length > 0)).toBe(true);
  });

  it("differentiates pre-auction, sold/retained (team-colored), and unsold card themes", () => {
    const available = resolveCollectorCardTheme("available", "#FF0000");
    expect(available.state).toBe("available");
    expect(available.badgeLabel).toBeNull();
    expect(available.accentHex).toBe("#38BDF8");

    const sold = resolveCollectorCardTheme("sold", "#16A34A");
    expect(sold.state).toBe("sold");
    expect(sold.badgeLabel).toBe("SOLD");

    const retained = resolveCollectorCardTheme("retained", "#0F172A");
    expect(retained.state).toBe("retained");
    expect(retained.badgeLabel).toBe("RETAINED");
    // Very dark team colors must be lifted for crisp contrast on dark canvas
    expect(retained.accentHex).not.toBe("#0F172A");

    const unsold = resolveCollectorCardTheme("unsold", "#FF0000");
    expect(unsold.state).toBe("unsold");
    expect(unsold.badgeLabel).toBe("UNSOLD");
  });

  it("keeps cards sponsor-free and free of gold glow or truncation ellipsis", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../player-collector-card.tsx"),
      "utf8",
    );
    expect(src).not.toContain("TITLE SPONSOR");
    expect(src).not.toContain("CO-SPONSOR");
    expect(src).not.toContain("sponsorLogos");
    expect(src).not.toContain("textOverflow");
    expect(src).not.toContain("text-ellipsis");
    expect(src).not.toContain("boxShadow");
    expect(src).not.toContain("textShadow");
  });

  it("renders player first and last names in backdrop instead of numbers", () => {
    expect(resolveBackdropNameParts("Tushar Saraswat")).toMatchObject({
      primary: "TUSHAR",
      secondary: "SARASWAT",
    });
    expect(resolveBackdropNameParts("Dr Prashant Singh")).toMatchObject({
      primary: "PRASHANT",
      secondary: "SINGH",
    });
    expect(resolveBackdropNameParts("Rohit")).toMatchObject({
      primary: "ROHIT",
      secondary: "ROHIT",
    });
  });

  it("builds safe download filenames", () => {
    expect(
      buildPlayerCardFilename("Dr Prashant Singh", "Vyapari Network Cricket League 4.0"),
    ).toBe("bidwar-dr-prashant-singh-vyapari-network-cricket-league-4-0-card.png");
  });
});
