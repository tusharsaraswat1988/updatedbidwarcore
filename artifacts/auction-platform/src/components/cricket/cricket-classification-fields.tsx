import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { CricketPublicConfig, CricketAttributeGroup } from "@/hooks/use-cricket-config";

export type CricketCapabilityKey = "batting" | "bowling" | "wicketkeeping";

export type CricketClassificationValue = {
  role: string;
  canBat: boolean | null;
  canBowl: boolean | null;
  canKeep: boolean | null;
  battingHand: string;
  battingSpecialization: string;
  bowlingArm: string;
  bowlingStyle: string;
  bowlingSpecialization: string;
};

const NONE_VALUE = "__none__";

export function CricketClassificationFields({
  config,
  value,
  onRoleChange,
  onCapabilityChange,
  onAttributeChange,
  roleOptions,
  showRole = true,
  isDark = false,
  selectContentClassName,
  triggerClassName,
}: {
  config: CricketPublicConfig;
  value: CricketClassificationValue;
  onRoleChange: (role: string) => void;
  onCapabilityChange: (key: CricketCapabilityKey, enabled: boolean) => void;
  onAttributeChange: (
    field: "battingHand" | "battingSpecialization" | "bowlingArm" | "bowlingStyle" | "bowlingSpecialization",
    val: string,
  ) => void;
  roleOptions: { value: string; label: string }[];
  showRole?: boolean;
  isDark?: boolean;
  selectContentClassName?: string;
  triggerClassName?: string;
}) {
  const getFieldRule = (fieldKey: string) => {
    const fc = config.fieldConfigs.find((f) => f.fieldKey === fieldKey);
    return {
      visible: fc ? fc.visible : true,
      required: fc ? fc.required : fieldKey === "primary_role",
      label: fc?.label,
    };
  };

  const getGroup = (fieldKey: string): CricketAttributeGroup | undefined =>
    config.attributeGroups.find((g) => g.fieldKey === fieldKey && g.active && g.visible);

  const primaryRoleRule = getFieldRule("primary_role");
  const sortedCaps = [...config.capabilities]
    .filter((c) => c.active)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const capState: Record<CricketCapabilityKey, boolean | null> = {
    batting: value.canBat,
    bowling: value.canBowl,
    wicketkeeping: value.canKeep,
  };

  const battingHandGroup = getGroup("batting_hand");
  const battingSpecGroup = getGroup("batting_specialization");
  const bowlingArmGroup = getGroup("bowling_arm");
  const bowlingStyleGroup = getGroup("bowling_style");
  const bowlingSpecGroup = getGroup("bowling_specialization");

  const renderSelectGroup = (
    group: CricketAttributeGroup | undefined,
    fieldKey: "battingHand" | "battingSpecialization" | "bowlingArm" | "bowlingStyle" | "bowlingSpecialization",
    currentVal: string,
  ) => {
    if (!group) return null;
    const rule = getFieldRule(group.fieldKey ?? "");
    if (!rule.visible) return null;
    const isRequired = rule.required || !group.optional;
    const activeOptions = [...group.options]
      .filter((o) => o.active)
      .sort((a, b) => a.displayOrder - b.displayOrder);

    // Preserve historical value if not in active list
    const hasCurrentInOptions =
      Boolean(currentVal) && activeOptions.some((o) => o.optionName === currentVal);

    return (
      <div key={group.id} className="space-y-1.5">
        <Label className="text-xs font-medium">
          {group.groupName}{" "}
          {isRequired ? (
            <span className="text-destructive">*</span>
          ) : (
            <span className="text-muted-foreground font-normal">(Optional)</span>
          )}
        </Label>
        <Select
          value={currentVal || NONE_VALUE}
          onValueChange={(v) => onAttributeChange(fieldKey, v === NONE_VALUE ? "" : v)}
        >
          <SelectTrigger className={cn("h-9 text-xs sm:text-sm", triggerClassName)}>
            <SelectValue placeholder={`Select ${group.groupName}`} />
          </SelectTrigger>
          <SelectContent position="popper" className={cn("max-h-60", selectContentClassName)}>
            {!isRequired && (
              <SelectItem value={NONE_VALUE}>Unknown / Not specified</SelectItem>
            )}
            {!hasCurrentInOptions && currentVal && (
              <SelectItem value={currentVal}>{currentVal}</SelectItem>
            )}
            {activeOptions.map((o) => (
              <SelectItem key={o.id} value={o.optionName}>
                {o.optionName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Step 1: Primary Role */}
      {showRole && primaryRoleRule.visible && (
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">
            {primaryRoleRule.label || "Primary Role"}{" "}
            {primaryRoleRule.required ? (
              <span className="text-destructive">*</span>
            ) : (
              <span className="text-muted-foreground font-normal">(Optional)</span>
            )}
          </Label>
          <Select value={value.role} onValueChange={onRoleChange}>
            <SelectTrigger className={cn("h-9 text-xs sm:text-sm", triggerClassName)}>
              <SelectValue placeholder="Select Primary Role" />
            </SelectTrigger>
            <SelectContent position="popper" className={cn("max-h-60", selectContentClassName)}>
              {roleOptions.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Step 2 & 3: Independent Player Capabilities */}
      {sortedCaps.length > 0 && (
        <div className="pt-2 border-t border-border/50 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Player Capabilities (Independent)
            </p>
            <span className="text-[10px] text-muted-foreground">
              Editable regardless of Primary Role
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {sortedCaps.map((cap) => {
              const current = capState[cap.capabilityKey];
              const isYes = current === true;
              const isUnknown = current === null;
              return (
                <div
                  key={cap.id}
                  className={
                    isDark
                      ? "flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2"
                      : "flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2"
                  }
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{cap.label}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {isUnknown ? (
                        <Badge variant="outline" className="text-[9px] px-1 py-0 h-4">
                          Unknown
                        </Badge>
                      ) : isYes ? (
                        <span className="text-emerald-600 font-medium">Yes</span>
                      ) : (
                        <span>No</span>
                      )}
                    </div>
                  </div>
                  <Switch
                    checked={isYes}
                    onCheckedChange={(checked) => onCapabilityChange(cap.capabilityKey, checked)}
                    aria-label={`${cap.label} capability`}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 4: Conditional Batting Attributes */}
      {value.canBat === true && (battingHandGroup || battingSpecGroup) && (
        <div className="pt-2 border-t border-border/50 space-y-2">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
            Batting Attributes (Optional)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {renderSelectGroup(battingHandGroup, "battingHand", value.battingHand)}
            {renderSelectGroup(battingSpecGroup, "battingSpecialization", value.battingSpecialization)}
          </div>
        </div>
      )}

      {/* Step 4: Conditional Bowling Attributes */}
      {value.canBowl === true && (bowlingArmGroup || bowlingStyleGroup || bowlingSpecGroup) && (
        <div className="pt-2 border-t border-border/50 space-y-2">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
            Bowling Attributes (Optional)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {renderSelectGroup(bowlingArmGroup, "bowlingArm", value.bowlingArm)}
            {renderSelectGroup(bowlingStyleGroup, "bowlingStyle", value.bowlingStyle)}
            {renderSelectGroup(bowlingSpecGroup, "bowlingSpecialization", value.bowlingSpecialization)}
          </div>
        </div>
      )}
    </div>
  );
}
