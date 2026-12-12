import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LED_OUTCOME_DISPLAY_DURATION_MS,
  resolveLedOutcomeKey,
} from "../outcome-timeout";

describe("LED outcome auto-dismiss", () => {
  it("keeps Sold, Unsold, and Deferred notifications visible for 5 seconds", () => {
    expect(LED_OUTCOME_DISPLAY_DURATION_MS).toBe(5000);
  });

  it("returns an outcome key for sold, unsold, and deferred when no player is on the table", () => {
    expect(
      resolveLedOutcomeKey({
        hasCurrentPlayer: false,
        outcome: { type: "sold", playerId: 12, playerName: "Player A" },
      }),
    ).toBe("sold:12");

    expect(
      resolveLedOutcomeKey({
        hasCurrentPlayer: false,
        outcome: { type: "unsold", playerId: 15, playerName: "Player B" },
      }),
    ).toBe("unsold:15");

    expect(
      resolveLedOutcomeKey({
        hasCurrentPlayer: false,
        outcome: { type: "deferred", playerId: 18, playerName: "Yash Govil" },
      }),
    ).toBe("deferred:18");
  });

  it("returns null as soon as a new player comes onto the table", () => {
    expect(
      resolveLedOutcomeKey({
        hasCurrentPlayer: true,
        outcome: { type: "deferred", playerId: 18, playerName: "Yash Govil" },
      }),
    ).toBeNull();

    expect(
      resolveLedOutcomeKey({
        hasCurrentPlayer: true,
        outcome: { type: "sold", playerId: 12, playerName: "Player A" },
      }),
    ).toBeNull();
  });

  it("returns null when outcome is missing or not a terminal/defer outcome", () => {
    expect(resolveLedOutcomeKey({ hasCurrentPlayer: false, outcome: null })).toBeNull();
    expect(
      resolveLedOutcomeKey({ hasCurrentPlayer: false, outcome: { type: "other", playerId: 1 } }),
    ).toBeNull();
  });

  it("wires outcomeExpired into useLedView so sold and unsold clear after timeout while awaitingNext persists", () => {
    const src = readFileSync(resolve(__dirname, "../use-led-view.ts"), "utf-8");
    expect(src).toContain("LED_OUTCOME_DISPLAY_DURATION_MS");
    expect(src).toContain("resolveLedOutcomeKey");
    expect(src).toContain("!outcomeExpired &&");
    expect(src).toContain("outcomeExpired,");
    expect(src).toContain('const awaitingNext = state?.status === "active" && !blockPlayerId;');
    expect(src).toContain("else if (awaitingNext) derivedState = \"awaitingNext\";");
  });

  it("renders WAITING FOR NEXT AVAILABLE PLAYER in V1 and IPL bid centers without blocking overlays", () => {
    const v1BidCenter = readFileSync(
      resolve(__dirname, "../../../components/display/v1/BidCenter.tsx"),
      "utf-8",
    );
    const iplBidPlate = readFileSync(
      resolve(__dirname, "../../../components/display/ipl/IplBidCommandPlate.tsx"),
      "utf-8",
    );
    const v1Effects = readFileSync(
      resolve(__dirname, "../../../components/display/v1/EffectsLayer.tsx"),
      "utf-8",
    );
    const iplEffects = readFileSync(
      resolve(__dirname, "../../../components/display/ipl/IplEffectsLayer.tsx"),
      "utf-8",
    );

    const waitingVisuals = readFileSync(
      resolve(__dirname, "../../../components/display/waiting-stage-visuals.tsx"),
      "utf-8",
    );

    expect(v1BidCenter).toContain("WaitingBroadcastCenter");
    expect(iplBidPlate).toContain("WaitingBroadcastCenter");
    expect(waitingVisuals).toContain("WAITING FOR NEXT AVAILABLE PLAYER");
    expect(waitingVisuals).toContain("Awaiting operator to introduce the next player.");
    expect(v1Effects).not.toContain("Player Deferred");
    expect(iplEffects).not.toContain("Player Deferred");
  });
});
