import { pgTable, text, integer, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Global player identity — one row per physical person, across all tournaments.
 *
 * Players in individual tournaments reference this table via
 * playersTable.globalPlayerId (nullable text).
 *
 * mobileNumber is the primary deduplication key — if two tournament-level
 * player records share the same mobile, they are the same person.
 *
 * This table is the future anchor for:
 * - cross-tournament performance tracking
 * - AI-based player valuation
 * - historical auction analytics
 * - multi-sport support
 * - franchise history and verification
 */
export const globalPlayersTable = pgTable(
  "global_players",
  {
    id: text("id").primaryKey(), // gp_XXXXXX format — MasterPlayer ID
    canonicalName: text("canonical_name").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    displayName: text("display_name"),
    mobileNumber: text("mobile_number"), // unique dedup key
    email: text("email"),
    dob: text("dob"),
    gender: text("gender"),
    country: text("country"),
    state: text("state"),
    city: text("city"),
    academy: text("academy"),
    /**
     * @deprecated Sprint 2 — sport-specific; belongs in player_sport_profiles.profile_json.
     */
    handedness: text("handedness"),
    worldRanking: integer("world_ranking"),
    nationalRanking: integer("national_ranking"),
    sponsorId: text("sponsor_id"),
    /**
     * @deprecated Sprint 2 — use player_sport_profiles. Not updated when PLAYER_SPORT_PROFILES_ENABLED=true.
     * Last-synced auction player id; last sync wins when legacy sync is active.
     */
    auctionPlayerId: integer("auction_player_id"),
    /**
     * @deprecated Sprint 2 — use player_sport_profiles.sport_slug.
     * Legacy single-sport column; not authoritative when profiles are enabled.
     */
    sport: text("sport").notNull().default("cricket"),
    /**
     * @deprecated Sprint 2 — use player_sport_profiles.default_role.
     */
    defaultRole: text("default_role"),
    age: integer("age"),
    photoUrl: text("photo_url"),
    photoPublicId: text("photo_public_id"),
    notes: text("notes"),
    /** Identity ownership lifecycle: unclaimed | pending_verification | claimed | verified | under_admin_review */
    ownershipStatus: text("ownership_status").notNull().default("unclaimed"),
    /** Canonical member (mem_*) that owns this Global Player identity */
    ownerMemberId: text("owner_member_id"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("ix_gp_mobile").on(t.mobileNumber),
    index("ix_gp_canonical_name").on(t.canonicalName),
    index("ix_gp_ownership_status").on(t.ownershipStatus),
    uniqueIndex("uq_gp_owner_member_id")
      .on(t.ownerMemberId)
      .where(sql`${t.ownerMemberId} IS NOT NULL`),
  ],
);

export const insertGlobalPlayerSchema = createInsertSchema(globalPlayersTable).omit({
  createdAt: true,
  updatedAt: true,
});
export type InsertGlobalPlayer = z.infer<typeof insertGlobalPlayerSchema>;
export type GlobalPlayer = typeof globalPlayersTable.$inferSelect;
