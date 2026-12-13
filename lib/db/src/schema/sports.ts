import { pgTable, text, serial, timestamp, integer, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Master list of sports supported by BidWar.
 * Replaces hardcoded sport enums throughout the codebase.
 */
export const sportsTable = pgTable(
  "sports",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ix_sports_slug").on(t.slug)],
);

/**
 * Player roles per sport (e.g. Batsman, Bowler for Cricket).
 */
export const sportRolesTable = pgTable(
  "sport_roles",
  {
    id: serial("id").primaryKey(),
    sportId: integer("sport_id").notNull(),
    roleName: text("role_name").notNull(),
    roleKey: text("role_key"),
    displayOrder: integer("display_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("ix_sport_roles_sport_id").on(t.sportId)],
);

/**
 * Independent player capabilities per sport (e.g. Batting, Bowling, Wicketkeeping).
 */
export const sportCapabilitiesTable = pgTable(
  "sport_capabilities",
  {
    id: serial("id").primaryKey(),
    sportId: integer("sport_id").notNull(),
    capabilityKey: text("capability_key").notNull(),
    label: text("label").notNull(),
    displayOrder: integer("display_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    uniqueIndex("uq_sport_capabilities_sport_key").on(t.sportId, t.capabilityKey),
    index("ix_sport_capabilities_sport_id").on(t.sportId),
  ],
);

/**
 * Default capability selections when a Primary Role is chosen.
 */
export const roleCapabilityDefaultsTable = pgTable(
  "role_capability_defaults",
  {
    id: serial("id").primaryKey(),
    roleId: integer("role_id").notNull(),
    capabilityKey: text("capability_key").notNull(),
    defaultEnabled: boolean("default_enabled").notNull().default(false),
  },
  (t) => [
    uniqueIndex("uq_role_cap_defaults_role_key").on(t.roleId, t.capabilityKey),
    index("ix_role_cap_defaults_role_id").on(t.roleId),
  ],
);

/**
 * Specification / attribute groups per role or capability (e.g. "Batting Hand", "Bowling Style").
 */
export const roleSpecGroupsTable = pgTable(
  "role_spec_groups",
  {
    id: serial("id").primaryKey(),
    roleId: integer("role_id"),
    sportId: integer("sport_id"),
    capabilityKey: text("capability_key"),
    fieldKey: text("field_key"),
    groupName: text("group_name").notNull(),
    displayOrder: integer("display_order").notNull().default(0),
    optional: boolean("optional").notNull().default(true),
    visible: boolean("visible").notNull().default(true),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("ix_role_spec_groups_role_id").on(t.roleId),
    index("ix_role_spec_groups_sport_cap").on(t.sportId, t.capabilityKey),
  ],
);

/**
 * Field configuration (Visible / Hidden / Optional / Required) per sport.
 */
export const sportFieldConfigsTable = pgTable(
  "sport_field_configs",
  {
    id: serial("id").primaryKey(),
    sportId: integer("sport_id").notNull(),
    fieldKey: text("field_key").notNull(),
    label: text("label").notNull(),
    capabilityKey: text("capability_key"),
    visible: boolean("visible").notNull().default(true),
    required: boolean("required").notNull().default(false),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (t) => [
    uniqueIndex("uq_sport_field_configs_sport_key").on(t.sportId, t.fieldKey),
    index("ix_sport_field_configs_sport_id").on(t.sportId),
  ],
);

/**
 * Options within a specification group (e.g. "Right Hand", "Left Hand").
 */
export const roleSpecOptionsTable = pgTable(
  "role_spec_options",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id").notNull(),
    optionName: text("option_name").notNull(),
    displayOrder: integer("display_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("ix_role_spec_options_group_id").on(t.groupId)],
);

export const insertSportSchema = createInsertSchema(sportsTable).omit({ id: true, createdAt: true });
export const insertSportRoleSchema = createInsertSchema(sportRolesTable).omit({ id: true });
export const insertRoleSpecGroupSchema = createInsertSchema(roleSpecGroupsTable).omit({ id: true });
export const insertRoleSpecOptionSchema = createInsertSchema(roleSpecOptionsTable).omit({ id: true });

export type Sport = typeof sportsTable.$inferSelect;
export type SportRole = typeof sportRolesTable.$inferSelect;
export type SportCapability = typeof sportCapabilitiesTable.$inferSelect;
export type RoleCapabilityDefault = typeof roleCapabilityDefaultsTable.$inferSelect;
export type RoleSpecGroup = typeof roleSpecGroupsTable.$inferSelect;
export type RoleSpecOption = typeof roleSpecOptionsTable.$inferSelect;
export type SportFieldConfig = typeof sportFieldConfigsTable.$inferSelect;
export type InsertSport = z.infer<typeof insertSportSchema>;
export type InsertSportRole = z.infer<typeof insertSportRoleSchema>;
