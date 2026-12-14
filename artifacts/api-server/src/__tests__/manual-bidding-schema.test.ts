import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildSchemaContractFromDrizzle } from "@workspace/db/schema-governance";
import { auctionManualBidEntriesTable, auctionSessionsTable } from "@workspace/db";

describe("Manual Bidding Stage — Schema, Migration & Governance Contract", () => {
  it("exports manualBiddingStage and manualBidRoundId on auctionSessionsTable", () => {
    expect(auctionSessionsTable.manualBiddingStage.name).toBe("manual_bidding_stage");
    expect(auctionSessionsTable.manualBidRoundId.name).toBe("manual_bid_round_id");
  });

  it("includes auction_manual_bid_entries and session columns in Drizzle schema contract", () => {
    const contract = buildSchemaContractFromDrizzle();
    const sessions = contract.tables.find((t) => t.name === "auction_sessions");
    expect(sessions).toBeDefined();
    expect(sessions?.columns.map((c) => c.name)).toEqual(
      expect.arrayContaining(["manual_bidding_stage", "manual_bid_round_id"]),
    );

    const entries = contract.tables.find((t) => t.name === "auction_manual_bid_entries");
    expect(entries).toBeDefined();
    expect(entries?.columns.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        "id",
        "tournament_id",
        "player_id",
        "round_id",
        "sequence_no",
        "client_request_id",
        "action",
        "amount",
        "previous_amount",
        "reason",
        "operator_actor_id",
        "operator_actor_label",
        "resulting_revision",
        "created_at",
      ]),
    );
    expect(auctionManualBidEntriesTable.clientRequestId.name).toBe("client_request_id");
  });

  it("ships additive SQL migration 0052 matching ensure-schema.ts", () => {
    const sql52 = fs.readFileSync(
      path.resolve(__dirname, "../../../../lib/db/migrations/0052_manual_bidding_stage.sql"),
      "utf8",
    );
    const ensureSrc = fs.readFileSync(
      path.resolve(__dirname, "../../../../lib/db/src/ensure-schema.ts"),
      "utf8",
    );

    for (const token of [
      "manual_bidding_stage",
      "manual_bid_round_id",
      "auction_manual_bid_entries",
      "uq_manual_bid_entries_client_request",
      "idx_manual_bid_entries_round",
    ]) {
      expect(sql52).toContain(token);
      expect(ensureSrc).toContain(token);
    }
  });
});
