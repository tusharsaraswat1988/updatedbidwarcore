import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("Auction Operator Mobile Parity (V1 & V2)", () => {
  const operatorV1Src = readFileSync(
    path.resolve(__dirname, "../auction-operator.tsx"),
    "utf8",
  );
  const operatorV2Src = readFileSync(
    path.resolve(__dirname, "../auction-operator-v2.tsx"),
    "utf8",
  );
  const operatorLayoutSrc = readFileSync(
    path.resolve(__dirname, "../../components/operator-layout.tsx"),
    "utf8",
  );

  it("exposes V2 switch in V1 mobile header, mobile Broadcast tab, and desktop bar", () => {
    expect(operatorLayoutSrc).toContain("headerMobileAction?: ReactNode;");
    expect(operatorLayoutSrc).toContain("{headerMobileAction ? (");
    expect(operatorV1Src).toContain("headerMobileAction={");
    expect(operatorV1Src).toContain("Switch to V2 Tactical Console");
    expect(operatorV1Src).toContain('href={`/tournament/${tournamentId}/auction?v=2`}');
  });

  it("renders LED Player filter choices on mobile in V1 Broadcast tab", () => {
    expect(operatorV1Src).toContain("const ledPlayerFilterPanelContent = (");
    expect(operatorV1Src).toContain("Player Choices ·");
    expect(operatorV1Src).toContain("{ledPlayerFilterPanelContent}");
  });

  it("provides mobile Category Filter button in V1 Queue header", () => {
    expect(operatorV1Src).toContain('title="Filter queue by category"');
    expect(operatorV1Src).toContain("onClick={openCategoryFilter}");
  });

  it("exposes Classic V1 switch on mobile and desktop in V2", () => {
    expect(operatorV2Src).toContain('href={`/tournament/${tournamentId}/auction?v=1`}');
    expect(operatorV2Src).toContain("📻 V1");
    expect(operatorV2Src).not.toContain('hidden 2xl:inline-flex items-center gap-1 h-8 px-2 rounded-lg');
  });
});
