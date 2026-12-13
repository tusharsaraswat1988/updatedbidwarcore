import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("Updated BidWar Report Suite Parity & Contracts", () => {
  const reportCenterSrc = readFileSync(path.resolve(__dirname, "../report-center.tsx"), "utf8");
  const adminReportsSrc = readFileSync(path.resolve(__dirname, "../../../pages/admin-reports.tsx"), "utf8");
  const teamReportsSrc = readFileSync(path.resolve(__dirname, "../../../pages/team-reports.tsx"), "utf8");
  const postMortemUiSrc = readFileSync(path.resolve(__dirname, "../post-mortem-debrief.tsx"), "utf8");
  const cricketRosterExportSrc = readFileSync(path.resolve(__dirname, "../../../lib/export-cricket-roster.ts"), "utf8");

  it("supports Usage Category grouping, Lower Size optional toggle, and revised dropdown filters in ReportCenter", () => {
    expect(reportCenterSrc).toContain("USAGE_CATEGORY_META");
    expect(reportCenterSrc).toContain("Include Lower Size Column (24–44)");
    expect(reportCenterSrc).toContain("jerseyGroupBy");
    expect(reportCenterSrc).toContain("FilterDropdownMulti");
    expect(reportCenterSrc).toContain("FilterDropdownField");
    expect(reportCenterSrc).toContain('label="Jersey Size"');
    expect(reportCenterSrc).toContain('label="Lower Size"');
    expect(reportCenterSrc).toContain("scoringReportsHref");
  });

  it("unifies AdminReports on top of shared ReportCenter without duplicate table/filter code", () => {
    expect(adminReportsSrc).toContain("<ReportCenter");
    expect(adminReportsSrc).not.toContain("function formatShortRupee(");
    expect(adminReportsSrc).not.toContain("function FilterBar(");
  });

  it("includes lowerSize and auctionUnit in TeamPlanningWorkspace", () => {
    expect(teamReportsSrc).toContain('{ key: "lowerSize"');
    expect(teamReportsSrc).toContain("lowerSizeLabel");
    expect(teamReportsSrc).toContain("auctionUnit = \"points\"");
    expect(teamReportsSrc).toContain("formatShortIndianRupee(price, auctionUnit)");
    expect(teamReportsSrc).toContain("formatShortIndianRupee(rowBalance, auctionUnit)");
  });

  it("formats Moneyball PostMortemDebrief with auctionUnit and offers Excel export", () => {
    expect(postMortemUiSrc).toContain("normalizeAuctionUnit(report.auctionUnit)");
    expect(postMortemUiSrc).toContain('handleDownload("xlsx")');
    expect(postMortemUiSrc).toContain("formatShortIndianRupee(marketOverview.totalTurnover, unit)");
  });

  it("includes cricket intelligence and kit sizes in Cricket Roster Excel/PDF export", () => {
    expect(cricketRosterExportSrc).toContain("resolveCapabilitiesDisplay");
    expect(cricketRosterExportSrc).toContain("resolveBattingDisplay");
    expect(cricketRosterExportSrc).toContain("resolveBowlingDisplay");
    expect(cricketRosterExportSrc).toContain('"Jersey Size"');
    expect(cricketRosterExportSrc).toContain('"Lower Size"');
  });
});
