import { describe, expect, it } from "vitest";
import { buildPlayerExportSheetValues } from "@workspace/api-base/export-players-rows";
import {
  buildPlayersSheetFormattingRequests,
  computePlayersSheetColumnWidths,
} from "../lib/google-sheets-service.js";

describe("Google Sheets player export column order & formatting", () => {
  it("orders Serial #, Name, Team, Role, sub-role specs, Mobile, Email, Base Price, then Retained/Photo and remaining fields", () => {
    const players = [
      {
        id: 101,
        serialNo: 1,
        name: "Aman Agrawal",
        teamId: 10,
        categoryId: 2,
        role: "All-Rounder",
        status: "retained",
        mobileNumber: "9005113111",
        email: "aman@example.com",
        basePrice: 5000,
        retainedPrice: 12000,
        photoUrl: "https://cdn.example.com/aman.jpg",
        achievements: "Winning team captain and owner of Leatherhead Premier league 1 with a very long description",
        specifications: [
          { specGroupId: 1, groupName: "Batting Hand", value: "Right-hand" },
          { specGroupId: 2, groupName: "Bowling Style", value: "Medium" },
        ],
      },
    ];

    const values = buildPlayerExportSheetValues(
      players,
      { 2: { name: "Platinum" } },
      { 10: { name: "SP TITANS" } },
      "cricket",
    );

    const headers = values[0]!;
    expect(headers.slice(0, 14)).toEqual([
      "Serial #",
      "Name",
      "Team",
      "Role",
      "Batting Hand",
      "Bowling Style",
      "Mobile",
      "Email",
      "Base Price",
      "Status",
      "Category",
      "Sold Price",
      "Retained Price",
      "Photo URL",
    ]);

    expect(headers.indexOf("Batting Hand")).toBe(headers.indexOf("Role") + 1);
    expect(headers.indexOf("Bowling Style")).toBe(headers.indexOf("Role") + 2);
    expect(headers.indexOf("Mobile")).toBeGreaterThan(headers.indexOf("Bowling Style"));
    expect(headers.indexOf("Email")).toBe(headers.indexOf("Mobile") + 1);
    expect(headers.indexOf("Base Price")).toBe(headers.indexOf("Email") + 1);
    expect(headers.indexOf("Retained Price")).toBeGreaterThan(headers.indexOf("Base Price"));
    expect(headers.indexOf("Photo URL")).toBeGreaterThan(headers.indexOf("Retained Price"));

    // Must never expose internal IDs or audit/consent clutter
    expect(headers).not.toContain("Global Player ID");
    expect(headers).not.toContain("WhatsApp Consent");
    expect(headers).not.toContain("WhatsApp Consent At");
    expect(headers).not.toContain("WhatsApp Consent Method");
    expect(headers).not.toContain("Bid Value Source");
    expect(headers).not.toContain("Created At");
    expect(headers).not.toContain("Updated At");
    // Empty payment columns are omitted when no player has payment data
    expect(headers).not.toContain("Registration Payment Status");
    expect(headers).not.toContain("UTR Number");
  });

  it("does not leak internal database player.id into Serial # when serialNo is missing", () => {
    const values = buildPlayerExportSheetValues(
      [{ id: 98765, name: "No Serial Player", globalPlayerId: "gp_secret123" }],
      {},
      {},
      "cricket",
    );
    expect(values[1]![0]).toBe("");
    expect(values[1]!.join("|")).not.toContain("gp_secret123");
    expect(values[1]!.join("|")).not.toContain("98765");
  });

  it("caps Achievements and URL column widths so long text wraps instead of stretching the sheet", () => {
    const values = [
      ["Serial #", "Name", "Achievements", "Photo URL", "Mobile"],
      [
        "1",
        "Aman Agrawal",
        "Winning team captain and owner of Leatherhead Premier league 1 and multiple state level tournaments across five consecutive seasons",
        "https://res.cloudinary.com/demo/image/upload/v1234567890/players/very-long-filename-for-player-avatar.png",
        "09005113111",
      ],
    ];

    const widths = computePlayersSheetColumnWidths(values);
    expect(widths[0]).toBe(75); // Serial #
    expect(widths[2]).toBeLessThanOrEqual(240); // Achievements capped
    expect(widths[2]).toBeGreaterThanOrEqual(150);
    expect(widths[3]).toBe(190); // Photo URL fixed compact width
  });

  it("generates frozen headers/identity columns, text wrapping, CLIP for URLs, and skips empty data row ranges", () => {
    const values = [
      ["Serial #", "Name", "Achievements", "Photo URL", "Mobile", "Base Price"],
      ["1", "Test Player", "Long achievement text", "https://example.com/a.png", "9876543210", "5000"],
    ];

    const requests = buildPlayersSheetFormattingRequests(0, values);
    const sheetProps = requests.find((r) => "updateSheetProperties" in r) as any;
    expect(sheetProps.updateSheetProperties.properties.gridProperties).toEqual({
      frozenRowCount: 1,
      frozenColumnCount: 2,
    });

    const repeatCells = requests.filter((r) => "repeatCell" in r) as any[];
    const photoUrlReq = repeatCells.find(
      (r) => r.repeatCell.range.startColumnIndex === 3 && r.repeatCell.range.startRowIndex === 1,
    );
    expect(photoUrlReq.repeatCell.cell.userEnteredFormat.wrapStrategy).toBe("CLIP");

    const mobileReq = repeatCells.find(
      (r) => r.repeatCell.range.startColumnIndex === 4 && r.repeatCell.range.startRowIndex === 1,
    );
    expect(mobileReq.repeatCell.cell.userEnteredFormat.numberFormat).toEqual({ type: "TEXT" });

    const basePriceReq = repeatCells.find(
      (r) => r.repeatCell.range.startColumnIndex === 5 && r.repeatCell.range.startRowIndex === 1,
    );
    expect(basePriceReq.repeatCell.cell.userEnteredFormat.numberFormat).toEqual({
      type: "NUMBER",
      pattern: "#,##0",
    });

    // Header-only sheet should not emit startRowIndex: 1, endRowIndex: 1 autoResizeDimensions
    const headerOnlyRequests = buildPlayersSheetFormattingRequests(0, [values[0]!]);
    const rowAutoResize = headerOnlyRequests.find(
      (r: any) => r.autoResizeDimensions?.dimensions?.dimension === "ROWS",
    );
    expect(rowAutoResize).toBeUndefined();
  });
});
