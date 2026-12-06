import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("Operator V1 & V2 Draw Sequence parity", () => {
  const operatorV2Src = readFileSync(
    path.resolve(__dirname, "../auction-operator-v2.tsx"),
    "utf8",
  );
  const operatorV1Src = readFileSync(
    path.resolve(__dirname, "../auction-operator.tsx"),
    "utf8",
  );

  it("V2 only renders the Go button in Manual mode and removes Direct Pick override in Random/Order", () => {
    expect(operatorV2Src).toContain('isAvail && selectionMode === "manual"');
    expect(operatorV2Src).not.toContain("Direct Pick (Switches to this player)");
  });

  it("disables NEXT PLAYER button and [N] shortcut when selectionMode is manual in both V1 and V2", () => {
    expect(operatorV2Src).toContain('selectionMode === "manual"');
    expect(operatorV2Src).toContain(
      'if (!timerActive && !hasPlayer && isActive && !nextPlayer.isPending && selectionMode !== "manual")',
    );
    expect(operatorV2Src).toContain(
      'disabled={controlsLocked || !isActive || hasPlayer || timerActive || nextPlayer.isPending || isPlayerRevealing || selectionMode === "manual"}',
    );

    expect(operatorV1Src).toContain(
      'case "n": if (!timerActive && !hasPlayer && isActive && !nextPlayer.isPending && selectionMode !== "manual")',
    );
    expect(operatorV1Src).toContain(
      'disabled={controlsLocked || !isActive || hasPlayer || timerActive || nextPlayer.isPending || isPlayerRevealing || selectionMode === "manual"}',
    );
  });

  it("fixes V2 Squad count, trial eligibility args, single deferred badge, and idle Quick Bid Pad", () => {
    expect(operatorV2Src).not.toContain("squad.playersBought");
    expect(operatorV2Src).toContain("Squad {playersBought}/{squad.squadCap}");
    expect(operatorV2Src).toContain(
      "isTeamEligibleForTrialAuction(team.id, { licenseStatus, trialTeamIds })",
    );
    expect(operatorV2Src).toContain('isDeferred && selectionMode === "manual"');
    expect(operatorV2Src).toContain("Quick Bid Pad · Waiting for player");
  });
});
