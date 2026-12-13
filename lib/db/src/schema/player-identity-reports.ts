import {
  pgTable,
  text,
  serial,
  integer,
  timestamp,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const IDENTITY_REPORT_CATEGORIES = [
  "incorrect_profile",
  "mobile_belongs_to_other",
  "mobile_changed",
  "duplicate_profile",
  "multiple_players_same_mobile",
  "incorrect_global_player_id",
  "other",
] as const;

export type IdentityReportCategory = (typeof IDENTITY_REPORT_CATEGORIES)[number];

export const IDENTITY_REPORT_STATUSES = [
  "pending",
  "under_review",
  "more_info_required",
  "resolved",
  "rejected",
] as const;

export type IdentityReportStatus = (typeof IDENTITY_REPORT_STATUSES)[number];

export type IdentityReportHistoryEntry = {
  action: string;
  actor: string;
  note?: string;
  at: string;
};

export const playerIdentityReportsTable = pgTable(
  "player_identity_reports",
  {
    id: serial("id").primaryKey(),
    reportCode: text("report_code").notNull(),
    reporterActorType: text("reporter_actor_type").notNull(), // player | public | organizer | admin
    reporterMemberId: text("reporter_member_id"),
    reporterOrganizerId: integer("reporter_organizer_id"),
    reporterIp: text("reporter_ip"),
    tournamentId: integer("tournament_id"),
    playerId: integer("player_id"),
    globalPlayerId: text("global_player_id"),
    targetMemberId: text("target_member_id"),
    submittedMobile: text("submitted_mobile"),
    issueCategory: text("issue_category").notNull(),
    description: text("description").notNull(),
    supportingInfo: text("supporting_info"),
    status: text("status").notNull().default("pending"),
    assignedAdminId: text("assigned_admin_id"),
    adminNotes: text("admin_notes"),
    resolutionSummary: text("resolution_summary"),
    resolutionHistoryJson: jsonb("resolution_history_json").$type<IdentityReportHistoryEntry[]>(),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("uq_pir_report_code").on(t.reportCode),
    index("ix_pir_status").on(t.status),
    index("ix_pir_tournament_id").on(t.tournamentId),
    index("ix_pir_global_player_id").on(t.globalPlayerId),
    index("ix_pir_submitted_mobile").on(t.submittedMobile),
    index("ix_pir_created_at").on(t.createdAt),
  ],
);

export const insertPlayerIdentityReportSchema = createInsertSchema(playerIdentityReportsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const selectPlayerIdentityReportSchema = createSelectSchema(playerIdentityReportsTable);

export type PlayerIdentityReport = typeof playerIdentityReportsTable.$inferSelect;
export type InsertPlayerIdentityReport = z.infer<typeof insertPlayerIdentityReportSchema>;
