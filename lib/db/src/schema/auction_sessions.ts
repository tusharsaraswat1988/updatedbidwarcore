import { pgTable, serial, timestamp, integer, text, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const auctionSessionsTable = pgTable("auction_sessions", {
  id: serial("id").primaryKey(),
  tournamentId: integer("tournament_id").notNull().unique(),
  status: text("status").notNull().default("idle"),
  currentPlayerId: integer("current_player_id"),
  currentPlayerStartedAt: timestamp("current_player_started_at", { withTimezone: true }),
  currentBid: integer("current_bid"),
  currentBidTeamId: integer("current_bid_team_id"),
  timerSeconds: integer("timer_seconds"),
  timerEndsAt: text("timer_ends_at"),
  timerType: text("timer_type"),
  lastAction: text("last_action"),
  // Structured JSON snapshot of the most recent sold/unsold result. Lives between
  // two players so displays can render an authoritative outcome card without
  // parsing the human-readable lastAction string. Cleared on every player
  // transition (next-player, start/resume, re-auction, reset).
  lastOutcome: text("last_outcome"),
  isBreak: boolean("is_break").notNull().default(false),
  breakEndsAt: text("break_ends_at"),
  fortuneWheelActive: boolean("fortune_wheel_active").notNull().default(false),
  wheelSpinning: boolean("wheel_spinning").notNull().default(false),
  teamPurseViewActive: boolean("team_purse_view_active").notNull().default(false),
  displayOverlay: text("display_overlay"),
  /** On-air presentation context — { context, selectedTeamId } */
  obsContextJson: text("obs_context_json"),
  displayPlayerFilter: text("display_player_filter"),
  wheelItemsJson: text("wheel_items_json"),
  wheelWinner: text("wheel_winner"),
  activeCategoryIds: text("active_category_ids"),
  pausedTimeRemaining: integer("paused_time_remaining"),
  deferredPlayerIds: text("deferred_player_ids"),
  // Shuffled draw order for fair random selection when few players remain.
  randomDrawQueue: text("random_draw_queue"),
  // Session-scoped re-auction opening bid strategy (JSON). Set by bulk "Bring Unsold Players".
  reAuctionStrategyJson: text("re_auction_strategy_json"),
  displayCountdown: text("display_countdown"),
  soldPlayersCount: integer("sold_players_count").notNull().default(0),
  unsoldPlayersCount: integer("unsold_players_count").notNull().default(0),
  lastPurseBoosterJson: text("last_purse_booster_json"),
  lastLedToastJson: text("last_led_toast_json"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  // Monotonically incrementing counter for optimistic concurrency control.
  // Incremented on every /bid and /next-player write so concurrent requests
  // can detect a lost update without a row-level lock.
  revision: integer("revision").notNull().default(0),
  // Live two-stage manual bidding state: null (normal/automatic) | "bidding" | "closed"
  manualBiddingStage: text("manual_bidding_stage"),
  // Round identifier scoping private manual bid audit/idempotency rows to the active lot
  manualBidRoundId: text("manual_bid_round_id"),
});

export const insertAuctionSessionSchema = createInsertSchema(auctionSessionsTable).omit({
  id: true,
  updatedAt: true,
});
export type InsertAuctionSession = z.infer<typeof insertAuctionSessionSchema>;
export type AuctionSession = typeof auctionSessionsTable.$inferSelect;
