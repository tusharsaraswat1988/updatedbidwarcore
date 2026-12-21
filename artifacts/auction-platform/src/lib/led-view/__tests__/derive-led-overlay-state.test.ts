import { describe, expect, it } from "vitest";
import {
  applyBreakTimingToDerivedState,
  derivedStateFromOverlayKey,
} from "../derive-led-overlay-state";
import { deriveSideLedState } from "../derive-side-led-state";
import type { LedView } from "../types";

describe("derivedStateFromOverlayKey", () => {
  it("maps top5 to topSold", () => {
    expect(derivedStateFromOverlayKey("top5", false)).toBe("topSold");
    expect(derivedStateFromOverlayKey("top_5", true)).toBe("topSold");
  });

  it("maps team / player / banner overlays", () => {
    expect(derivedStateFromOverlayKey("team", false)).toBe("teamWise");
    expect(derivedStateFromOverlayKey("player", false)).toBe("playerWise");
    expect(derivedStateFromOverlayKey("banner", false)).toBe("banner");
  });

  it("returns null when overlay is off", () => {
    expect(derivedStateFromOverlayKey(null, false)).toBeNull();
  });

  it("keeps Team / Banner / Player distinct from Top 5", () => {
    expect(derivedStateFromOverlayKey("team", true)).toBe("teamWise");
    expect(derivedStateFromOverlayKey("banner", true)).toBe("banner");
    expect(derivedStateFromOverlayKey("player", true)).toBe("playerWise");
  });
});

describe("applyBreakTimingToDerivedState", () => {
  it("keeps Top 5 while a break countdown is running", () => {
    expect(
      applyBreakTimingToDerivedState("topSold", 90, { type: "break", isBreakFlag: false }),
    ).toBe("topSold");
  });

  it("still shows break when no operator overlay is active", () => {
    expect(
      applyBreakTimingToDerivedState("bidding", 90, { type: "break", isBreakFlag: false }),
    ).toBe("break");
  });

  it("overrides banner when a break countdown is running", () => {
    expect(
      applyBreakTimingToDerivedState("banner", 90, { type: "break", isBreakFlag: false }),
    ).toBe("break");
    expect(
      applyBreakTimingToDerivedState("banner", 120, { type: "pre-auction", isBreakFlag: false }),
    ).toBe("preAuction");
    expect(
      applyBreakTimingToDerivedState("banner", 0, { type: "break", isBreakFlag: true }),
    ).toBe("break");
  });

  it("keeps globalBranding, sold, unsold, and fortuneWheel above break", () => {
    for (const highPriority of ["globalBranding", "sold", "unsold", "fortuneWheel"] as const) {
      expect(
        applyBreakTimingToDerivedState(highPriority, 90, { type: "break", isBreakFlag: true }),
      ).toBe(highPriority);
    }
  });
});

describe("deriveSideLedState", () => {
  it("preserves globalBranding on Side LED while stripping operator overlays", () => {
    const baseView = {
      derivedState: "globalBranding",
      wheel: { active: false, spinning: false, items: [], winner: null },
      breakInfo: { active: true, endsAt: null, secondsLeft: 30, type: "break", message: null },
      auctionStatus: "active",
      pausedSeconds: null,
      lastOutcome: null,
      currentPlayer: null,
      state: { isBidding: false },
    } as unknown as LedView;

    expect(deriveSideLedState(baseView)).toBe("globalBranding");
    expect(deriveSideLedState({ ...baseView, derivedState: "banner" })).toBe("break");
  });
});
