import { useState, useEffect, useCallback } from "react";

export type CricketRoleConfig = {
  id: number;
  sportId: number;
  roleKey: string | null;
  roleName: string;
  displayOrder: number;
  active: boolean;
};

export type CricketCapabilityConfig = {
  id: number;
  sportId: number;
  capabilityKey: "batting" | "bowling" | "wicketkeeping";
  label: string;
  displayOrder: number;
  active: boolean;
};

export type CricketRoleDefaultConfig = {
  roleId: number;
  roleKey: string | null;
  roleName: string;
  capabilityKey: "batting" | "bowling" | "wicketkeeping";
  defaultEnabled: boolean;
};

export type CricketAttributeOption = {
  id: number;
  groupId: number;
  optionName: string;
  displayOrder: number;
  active: boolean;
};

export type CricketAttributeGroup = {
  id: number;
  sportId: number | null;
  capabilityKey: string | null;
  fieldKey: string | null;
  groupName: string;
  displayOrder: number;
  optional: boolean;
  visible: boolean;
  active: boolean;
  options: CricketAttributeOption[];
};

export type CricketFieldConfig = {
  id: number;
  sportId: number;
  fieldKey: string;
  label: string;
  capabilityKey: string | null;
  visible: boolean;
  required: boolean;
  displayOrder: number;
};

export type CricketPublicConfig = {
  sport: { id?: number; name?: string; slug: string };
  roles: CricketRoleConfig[];
  capabilities: CricketCapabilityConfig[];
  roleCapabilityDefaults: CricketRoleDefaultConfig[];
  attributeGroups: CricketAttributeGroup[];
  fieldConfigs: CricketFieldConfig[];
};

export function matchCricketRoleName(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const norm = (s: string) => s.toLowerCase().trim().replace(/[-_\s]+/g, " ");
  return norm(a) === norm(b);
}

export function getCapabilityDefaultsForRole(
  config: CricketPublicConfig | null,
  roleName: string | undefined | null,
): { canBat: boolean; canBowl: boolean; canKeep: boolean } | null {
  if (!config || !roleName) return null;
  const role = config.roles.find(
    (r) => matchCricketRoleName(r.roleName, roleName) || matchCricketRoleName(r.roleKey, roleName),
  );
  if (!role) return null;
  const defs = config.roleCapabilityDefaults.filter((d) => d.roleId === role.id);
  const findDef = (key: "batting" | "bowling" | "wicketkeeping") =>
    defs.find((d) => d.capabilityKey === key)?.defaultEnabled ?? false;
  return {
    canBat: findDef("batting"),
    canBowl: findDef("bowling"),
    canKeep: findDef("wicketkeeping"),
  };
}

export type CricketClassificationValidationInput = {
  role: string;
  canBat: boolean | null;
  canBowl: boolean | null;
  battingHand: string;
  battingSpecialization: string;
  bowlingArm: string;
  bowlingStyle: string;
  bowlingSpecialization: string;
};

/**
 * Validates cricket classification fields against the active CricketPublicConfig
 * (the same rules rendered by CricketClassificationFields), rather than legacy role specs.
 */
export function validateCricketClassificationInput(
  config: CricketPublicConfig,
  value: CricketClassificationValidationInput,
): string | null {
  const getFieldRule = (fieldKey: string) => {
    const fc = config.fieldConfigs.find((f) => f.fieldKey === fieldKey);
    return {
      visible: fc ? fc.visible : true,
      required: fc ? fc.required : fieldKey === "primary_role",
    };
  };

  const primaryRoleRule = getFieldRule("primary_role");
  if (primaryRoleRule.visible && primaryRoleRule.required && !value.role.trim()) {
    return "Role is required.";
  }

  const checkAttribute = (fieldKey: string, val: string, fallbackLabel: string): string | null => {
    const grp = config.attributeGroups.find((g) => g.fieldKey === fieldKey && g.active && g.visible);
    if (!grp) return null;
    const rule = getFieldRule(fieldKey);
    if (!rule.visible) return null;
    const isRequired = rule.required || !grp.optional;
    if (isRequired && !val.trim()) {
      return `${grp.groupName || fallbackLabel} is required.`;
    }
    return null;
  };

  if (value.canBat === true) {
    const err =
      checkAttribute("batting_hand", value.battingHand, "Batting Hand") ??
      checkAttribute("batting_specialization", value.battingSpecialization, "Batting Specialization");
    if (err) return err;
  }

  if (value.canBowl === true) {
    const err =
      checkAttribute("bowling_arm", value.bowlingArm, "Bowling Arm") ??
      checkAttribute("bowling_style", value.bowlingStyle, "Bowling Style") ??
      checkAttribute("bowling_specialization", value.bowlingSpecialization, "Bowling Specialization");
    if (err) return err;
  }

  return null;
}

export function useCricketConfig(sportSlug: string | undefined) {
  const isCricket = (sportSlug ?? "").trim().toLowerCase() === "cricket";
  const [config, setConfig] = useState<CricketPublicConfig | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isCricket) {
      setConfig(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch("/api/sports/by-slug/cricket/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setConfig(data as CricketPublicConfig);
      })
      .catch(() => {
        if (!cancelled) setConfig(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isCricket]);

  const getFieldRule = useCallback(
    (fieldKey: string): { visible: boolean; required: boolean; label?: string } => {
      const fc = config?.fieldConfigs.find((f) => f.fieldKey === fieldKey);
      if (!fc) return { visible: true, required: false };
      return { visible: fc.visible, required: fc.required, label: fc.label };
    },
    [config],
  );

  const getAttributeGroup = useCallback(
    (fieldKey: string): CricketAttributeGroup | undefined =>
      config?.attributeGroups.find((g) => g.fieldKey === fieldKey && g.active && g.visible),
    [config],
  );

  return {
    isCricket,
    config,
    loading,
    getFieldRule,
    getAttributeGroup,
  };
}
