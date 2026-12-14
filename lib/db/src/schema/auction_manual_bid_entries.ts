import { pgTable, serial, integer, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Private operator manual-bidding ledger (Stage 1 live floor bidding).
 *
 * Stores every start/bid/correction/close/reopen action along with operator
 * identity, internal correction reasons, and per-request idempotency keys.
 * Never exposed to public display consumers or public SSE payloads.
 */
export const auctionManualBidEntriesTable = pgTable(
  "auction_manual_bid_entries",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id").notNull(),
    playerId: integer("player_id").notNull(),
    roundId: text("round_id").notNull(),
    sequenceNo: integer("sequence_no").notNull(),
    clientRequestId: text("client_request_id"),
    action: text("action").notNull(), // "start" | "bid" | "correction" | "close" | "reopen"
    amount: integer("amount").notNull(),
    previousAmount: integer("previous_amount"),
    reason: text("reason"),
    operatorActorId: text("operator_actor_id"),
    operatorActorLabel: text("operator_actor_label"),
    resultingRevision: integer("resulting_revision").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_manual_bid_entries_client_request")
      .on(table.tournamentId, table.clientRequestId)
      .where(sql`${table.clientRequestId} IS NOT NULL`),
    index("idx_manual_bid_entries_round").on(
      table.tournamentId,
      table.playerId,
      table.roundId,
      table.sequenceNo,
    ),
  ],
);

export type AuctionManualBidEntry = typeof auctionManualBidEntriesTable.$inferSelect;
export type InsertAuctionManualBidEntry = typeof auctionManualBidEntriesTable.$inferInsert;
