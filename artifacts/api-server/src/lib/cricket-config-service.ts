import { and, asc, eq, isNull } from "drizzle-orm";
import {
  db,
  sportsTable,
  sportRolesTable,
  sportCapabilitiesTable,
  roleCapabilityDefaultsTable,
  roleSpecGroupsTable,
  roleSpecOptionsTable,
  sportFieldConfigsTable,
} from "@workspace/db";

export type CapabilityKey = "batting" | "bowling" | "wicketkeeping";

const INITIAL_CRICKET_ROLES: Array<{
  roleKey: string;
  roleName: string;
  aliases: string[];
  displayOrder: number;
  defaults: Record<CapabilityKey, boolean>;
}> = [
  {
    roleKey: "batsman",
    roleName: "Batsman",
    aliases: ["batsman", "batter", "opening batsman"],
    displayOrder: 0,
    defaults: { batting: true, bowling: false, wicketkeeping: false },
  },
  {
    roleKey: "bowler",
    roleName: "Bowler",
    aliases: ["bowler", "fast bowler", "spinner"],
    displayOrder: 1,
    defaults: { batting: false, bowling: true, wicketkeeping: false },
  },
  {
    roleKey: "all_rounder",
    roleName: "All-Rounder",
    aliases: ["all-rounder", "all rounder", "allrounder"],
    displayOrder: 2,
    defaults: { batting: true, bowling: true, wicketkeeping: false },
  },
  {
    roleKey: "wicketkeeper",
    roleName: "Wicketkeeper",
    aliases: ["wicketkeeper", "wicket-keeper", "wicket keeper", "wk"],
    displayOrder: 3,
    defaults: { batting: true, bowling: false, wicketkeeping: true },
  },
];

const INITIAL_CAPABILITIES: Array<{
  capabilityKey: CapabilityKey;
  label: string;
  displayOrder: number;
}> = [
  { capabilityKey: "batting", label: "Batting", displayOrder: 0 },
  { capabilityKey: "bowling", label: "Bowling", displayOrder: 1 },
  { capabilityKey: "wicketkeeping", label: "Wicketkeeping", displayOrder: 2 },
];

const INITIAL_ATTRIBUTE_GROUPS: Array<{
  capabilityKey: CapabilityKey;
  fieldKey: string;
  groupName: string;
  displayOrder: number;
  optional: boolean;
  options: string[];
}> = [
  {
    capabilityKey: "batting",
    fieldKey: "batting_hand",
    groupName: "Batting Hand",
    displayOrder: 0,
    optional: true,
    options: ["Right Hand", "Left Hand"],
  },
  {
    capabilityKey: "batting",
    fieldKey: "batting_specialization",
    groupName: "Batting Specialization",
    displayOrder: 1,
    optional: true,
    options: [
      "Opener",
      "Top Order",
      "Middle Order",
      "Lower Order",
      "Anchor",
      "Power Hitter",
      "Finisher",
    ],
  },
  {
    capabilityKey: "bowling",
    fieldKey: "bowling_arm",
    groupName: "Bowling Arm",
    displayOrder: 2,
    optional: true,
    options: ["Right Arm", "Left Arm"],
  },
  {
    capabilityKey: "bowling",
    fieldKey: "bowling_style",
    groupName: "Bowling Style",
    displayOrder: 3,
    optional: true,
    options: [
      "Fast",
      "Fast Medium",
      "Medium",
      "Off Spin",
      "Leg Spin",
      "Left Arm Orthodox",
      "Left Arm Wrist Spin",
      "Other",
    ],
  },
  {
    capabilityKey: "bowling",
    fieldKey: "bowling_specialization",
    groupName: "Bowling Specialization",
    displayOrder: 4,
    optional: true,
    options: ["New Ball", "Powerplay", "Middle Overs", "Death Overs", "Part-time"],
  },
];

const INITIAL_FIELD_CONFIGS: Array<{
  fieldKey: string;
  label: string;
  capabilityKey: string | null;
  visible: boolean;
  required: boolean;
  displayOrder: number;
}> = [
  { fieldKey: "primary_role", label: "Primary Role", capabilityKey: null, visible: true, required: true, displayOrder: 0 },
  { fieldKey: "capability_batting", label: "Batting Capability", capabilityKey: "batting", visible: true, required: false, displayOrder: 1 },
  { fieldKey: "capability_bowling", label: "Bowling Capability", capabilityKey: "bowling", visible: true, required: false, displayOrder: 2 },
  { fieldKey: "capability_wicketkeeping", label: "Wicketkeeping Capability", capabilityKey: "wicketkeeping", visible: true, required: false, displayOrder: 3 },
  { fieldKey: "batting_hand", label: "Batting Hand", capabilityKey: "batting", visible: true, required: false, displayOrder: 4 },
  { fieldKey: "batting_specialization", label: "Batting Specialization", capabilityKey: "batting", visible: true, required: false, displayOrder: 5 },
  { fieldKey: "bowling_arm", label: "Bowling Arm", capabilityKey: "bowling", visible: true, required: false, displayOrder: 6 },
  { fieldKey: "bowling_style", label: "Bowling Style", capabilityKey: "bowling", visible: true, required: false, displayOrder: 7 },
  { fieldKey: "bowling_specialization", label: "Bowling Specialization", capabilityKey: "bowling", visible: true, required: false, displayOrder: 8 },
];

function matchRoleSeed(roleName: string) {
  const lower = roleName.trim().toLowerCase();
  return INITIAL_CRICKET_ROLES.find(
    (r) => r.roleKey === lower || r.aliases.includes(lower),
  );
}

/**
 * Idempotently ensures Cricket master data (roles, capabilities, role defaults,
 * batting/bowling attribute groups & options, and field configs) exists.
 * Never overwrites existing Admin customizations.
 */
export async function ensureCricketMasterConfig(): Promise<number> {
  let [cricket] = await db
    .select()
    .from(sportsTable)
    .where(eq(sportsTable.slug, "cricket"))
    .limit(1);

  if (!cricket) {
    [cricket] = await db
      .insert(sportsTable)
      .values({ name: "Cricket", slug: "cricket", active: true })
      .returning();
  }

  const sportId = cricket.id;

  // 1. Ensure capabilities
  const existingCaps = await db
    .select()
    .from(sportCapabilitiesTable)
    .where(eq(sportCapabilitiesTable.sportId, sportId));
  const existingCapKeys = new Set(existingCaps.map((c) => c.capabilityKey));

  for (const cap of INITIAL_CAPABILITIES) {
    if (!existingCapKeys.has(cap.capabilityKey)) {
      await db
        .insert(sportCapabilitiesTable)
        .values({
          sportId,
          capabilityKey: cap.capabilityKey,
          label: cap.label,
          displayOrder: cap.displayOrder,
          active: true,
        })
        .onConflictDoNothing();
    }
  }

  // 2. Ensure primary roles & roleKey
  const existingRoles = await db
    .select()
    .from(sportRolesTable)
    .where(eq(sportRolesTable.sportId, sportId));

  for (const role of existingRoles) {
    if (!role.roleKey) {
      const matched = matchRoleSeed(role.roleName);
      if (matched) {
        await db
          .update(sportRolesTable)
          .set({ roleKey: matched.roleKey })
          .where(eq(sportRolesTable.id, role.id));
      }
    }
  }

  const refreshedRoles = await db
    .select()
    .from(sportRolesTable)
    .where(eq(sportRolesTable.sportId, sportId));

  for (const seed of INITIAL_CRICKET_ROLES) {
    const found = refreshedRoles.find(
      (r) => r.roleKey === seed.roleKey || matchRoleSeed(r.roleName)?.roleKey === seed.roleKey,
    );
    if (!found) {
      const [inserted] = await db
        .insert(sportRolesTable)
        .values({
          sportId,
          roleName: seed.roleName,
          roleKey: seed.roleKey,
          displayOrder: seed.displayOrder,
          active: true,
        })
        .returning();
      refreshedRoles.push(inserted);
    }
  }

  // 3. Ensure role-to-capability defaults
  for (const role of refreshedRoles) {
    const existingDefaults = await db
      .select()
      .from(roleCapabilityDefaultsTable)
      .where(eq(roleCapabilityDefaultsTable.roleId, role.id));
    const existingKeys = new Set(existingDefaults.map((d) => d.capabilityKey));
    const seed =
      INITIAL_CRICKET_ROLES.find((s) => s.roleKey === role.roleKey) ??
      matchRoleSeed(role.roleName);

    for (const cap of INITIAL_CAPABILITIES) {
      if (!existingKeys.has(cap.capabilityKey)) {
        const defaultEnabled = seed ? seed.defaults[cap.capabilityKey] : false;
        await db
          .insert(roleCapabilityDefaultsTable)
          .values({
            roleId: role.id,
            capabilityKey: cap.capabilityKey,
            defaultEnabled,
          })
          .onConflictDoNothing();
      }
    }
  }

  // 4. Ensure capability-scoped attribute groups & initial options
  const existingGroups = await db
    .select()
    .from(roleSpecGroupsTable)
    .where(and(eq(roleSpecGroupsTable.sportId, sportId), isNull(roleSpecGroupsTable.roleId)));

  for (const attr of INITIAL_ATTRIBUTE_GROUPS) {
    let group = existingGroups.find((g) => g.fieldKey === attr.fieldKey);
    if (!group) {
      [group] = await db
        .insert(roleSpecGroupsTable)
        .values({
          roleId: null,
          sportId,
          capabilityKey: attr.capabilityKey,
          fieldKey: attr.fieldKey,
          groupName: attr.groupName,
          displayOrder: attr.displayOrder,
          optional: attr.optional,
          visible: true,
          active: true,
        })
        .returning();
      existingGroups.push(group);

      for (let i = 0; i < attr.options.length; i++) {
        await db.insert(roleSpecOptionsTable).values({
          groupId: group.id,
          optionName: attr.options[i]!,
          displayOrder: i,
          active: true,
        });
      }
    }
  }

  // 5. Ensure field configs
  const existingFields = await db
    .select()
    .from(sportFieldConfigsTable)
    .where(eq(sportFieldConfigsTable.sportId, sportId));
  const existingFieldKeys = new Set(existingFields.map((f) => f.fieldKey));

  for (const fc of INITIAL_FIELD_CONFIGS) {
    if (!existingFieldKeys.has(fc.fieldKey)) {
      await db
        .insert(sportFieldConfigsTable)
        .values({
          sportId,
          fieldKey: fc.fieldKey,
          label: fc.label,
          capabilityKey: fc.capabilityKey,
          visible: fc.visible,
          required: fc.required,
          displayOrder: fc.displayOrder,
        })
        .onConflictDoNothing();
    }
  }

  return sportId;
}

export async function getCricketMasterConfig(options: { includeInactive?: boolean } = {}) {
  const sportId = await ensureCricketMasterConfig();
  const includeInactive = options.includeInactive ?? false;

  const [sport] = await db
    .select()
    .from(sportsTable)
    .where(eq(sportsTable.id, sportId))
    .limit(1);

  const rolesQuery = includeInactive
    ? db
        .select()
        .from(sportRolesTable)
        .where(eq(sportRolesTable.sportId, sportId))
        .orderBy(asc(sportRolesTable.displayOrder), asc(sportRolesTable.id))
    : db
        .select()
        .from(sportRolesTable)
        .where(and(eq(sportRolesTable.sportId, sportId), eq(sportRolesTable.active, true)))
        .orderBy(asc(sportRolesTable.displayOrder), asc(sportRolesTable.id));

  const capsQuery = includeInactive
    ? db
        .select()
        .from(sportCapabilitiesTable)
        .where(eq(sportCapabilitiesTable.sportId, sportId))
        .orderBy(asc(sportCapabilitiesTable.displayOrder), asc(sportCapabilitiesTable.id))
    : db
        .select()
        .from(sportCapabilitiesTable)
        .where(and(eq(sportCapabilitiesTable.sportId, sportId), eq(sportCapabilitiesTable.active, true)))
        .orderBy(asc(sportCapabilitiesTable.displayOrder), asc(sportCapabilitiesTable.id));

  const groupsQuery = includeInactive
    ? db
        .select()
        .from(roleSpecGroupsTable)
        .where(and(eq(roleSpecGroupsTable.sportId, sportId), isNull(roleSpecGroupsTable.roleId)))
        .orderBy(asc(roleSpecGroupsTable.displayOrder), asc(roleSpecGroupsTable.id))
    : db
        .select()
        .from(roleSpecGroupsTable)
        .where(
          and(
            eq(roleSpecGroupsTable.sportId, sportId),
            isNull(roleSpecGroupsTable.roleId),
            eq(roleSpecGroupsTable.active, true),
          ),
        )
        .orderBy(asc(roleSpecGroupsTable.displayOrder), asc(roleSpecGroupsTable.id));

  const fieldsQuery = db
    .select()
    .from(sportFieldConfigsTable)
    .where(eq(sportFieldConfigsTable.sportId, sportId))
    .orderBy(asc(sportFieldConfigsTable.displayOrder), asc(sportFieldConfigsTable.id));

  const [roles, capabilities, groups, fieldConfigs] = await Promise.all([
    rolesQuery,
    capsQuery,
    groupsQuery,
    fieldsQuery,
  ]);

  const roleDefaultsRows = await Promise.all(
    roles.map(async (r) => {
      const defs = await db
        .select()
        .from(roleCapabilityDefaultsTable)
        .where(eq(roleCapabilityDefaultsTable.roleId, r.id));
      return defs.map((d) => ({
        roleId: r.id,
        roleKey: r.roleKey,
        roleName: r.roleName,
        capabilityKey: d.capabilityKey,
        defaultEnabled: d.defaultEnabled,
      }));
    }),
  );

  const attributeGroups = await Promise.all(
    groups.map(async (g) => {
      const opts = includeInactive
        ? await db
            .select()
            .from(roleSpecOptionsTable)
            .where(eq(roleSpecOptionsTable.groupId, g.id))
            .orderBy(asc(roleSpecOptionsTable.displayOrder), asc(roleSpecOptionsTable.id))
        : await db
            .select()
            .from(roleSpecOptionsTable)
            .where(and(eq(roleSpecOptionsTable.groupId, g.id), eq(roleSpecOptionsTable.active, true)))
            .orderBy(asc(roleSpecOptionsTable.displayOrder), asc(roleSpecOptionsTable.id));
      return {
        ...g,
        options: opts,
      };
    }),
  );

  return {
    sport: sport ? { id: sport.id, name: sport.name, slug: sport.slug } : { id: sportId, name: "Cricket", slug: "cricket" },
    roles,
    capabilities,
    roleCapabilityDefaults: roleDefaultsRows.flat(),
    attributeGroups,
    fieldConfigs,
  };
}
