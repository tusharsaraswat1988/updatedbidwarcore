import { pgTable, serial, integer, uuid, text, jsonb, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";

/** Durable idempotency key storage for bid submissions (migration 0048). */
export const bidIdempotencyKeysTable = pgTable(
  "bid_idempotency_keys",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id").notNull(),
    teamId: integer("team_id").notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    payloadFingerprint: text("payload_fingerprint").notNull(),
    responseStatus: integer("response_status").notNull(),
    responseBody: jsonb("response_body").$type<Record<string, unknown>>().notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_bid_idempotency_key").on(
      table.tournamentId,
      table.teamId,
      table.idempotencyKey,
    ),
    index("idx_bid_idempotency_tournament").on(table.tournamentId),
    index("idx_bid_idempotency_team").on(table.teamId),
    index("idx_bid_idempotency_status").on(table.status),
  ],
);

export type BidIdempotencyKey = typeof bidIdempotencyKeysTable.$inferSelect;
export type InsertBidIdempotencyKey = typeof bidIdempotencyKeysTable.$inferInsert;
