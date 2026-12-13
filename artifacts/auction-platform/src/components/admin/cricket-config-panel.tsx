import { useState, useEffect, useCallback } from "react";
import {
  Check,
  Pencil,
  Plus,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Eye,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { ADMIN_FLEX_SCROLL_CLASS } from "@/components/admin/admin-scroll-panel";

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

export type CricketMasterConfig = {
  sport: { id: number; name: string; slug: string };
  roles: CricketRoleConfig[];
  capabilities: CricketCapabilityConfig[];
  roleCapabilityDefaults: CricketRoleDefaultConfig[];
  attributeGroups: CricketAttributeGroup[];
  fieldConfigs: CricketFieldConfig[];
};

type SectionKey =
  | "roles"
  | "capabilities"
  | "defaults"
  | "batting"
  | "bowling"
  | "fields";

const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "roles", label: "A. Primary Roles" },
  { key: "capabilities", label: "B. Capabilities" },
  { key: "defaults", label: "C. Role Defaults" },
  { key: "batting", label: "D. Batting Attributes" },
  { key: "bowling", label: "E. Bowling Attributes" },
  { key: "fields", label: "G. Field Config" },
];

export function CricketConfigPanel({
  onRolesChanged,
}: {
  onRolesChanged?: () => void;
}) {
  const [config, setConfig] = useState<CricketMasterConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<SectionKey>("roles");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit states
  const [newRoleName, setNewRoleName] = useState("");
  const [editingRoleId, setEditingRoleId] = useState<number | null>(null);
  const [editingRoleLabel, setEditingRoleLabel] = useState("");
  const [editingCapId, setEditingCapId] = useState<number | null>(null);
  const [editingCapLabel, setEditingCapLabel] = useState("");
  const [newOptionByGroup, setNewOptionByGroup] = useState<Record<number, string>>({});
  const [editingOptionId, setEditingOptionId] = useState<number | null>(null);
  const [editingOptionName, setEditingOptionName] = useState("");

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/admin/cricket-config", { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as CricketMasterConfig;
      setConfig(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Cricket configuration");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const mutate = async (key: string, fn: () => Promise<Response>, reloadRoles = false) => {
    setSavingKey(key);
    setError(null);
    try {
      const res = await fn();
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      await loadConfig();
      if (reloadRoles) onRolesChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingKey(null);
    }
  };

  if (loading && !config) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-xs text-muted-foreground gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" />
        <span>Loading Cricket Configuration...</span>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
        <p className="text-xs text-destructive">{error || "Unable to load Cricket configuration"}</p>
        <Button size="sm" variant="outline" onClick={() => void loadConfig()}>
          Retry
        </Button>
      </div>
    );
  }

  const sportId = config.sport.id;
  const sortedRoles = [...config.roles].sort((a, b) => a.displayOrder - b.displayOrder);
  const sortedCaps = [...config.capabilities].sort((a, b) => a.displayOrder - b.displayOrder);
  const battingGroups = config.attributeGroups.filter((g) => g.capabilityKey === "batting");
  const bowlingGroups = config.attributeGroups.filter((g) => g.capabilityKey === "bowling");

  const getDefaultEnabled = (roleId: number, capKey: string) =>
    config.roleCapabilityDefaults.find((d) => d.roleId === roleId && d.capabilityKey === capKey)
      ?.defaultEnabled ?? false;

  const moveItem = <T extends { id: number }>(items: T[], index: number, dir: -1 | 1): number[] => {
    const next = [...items];
    const target = index + dir;
    if (target < 0 || target >= next.length) return items.map((i) => i.id);
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed!);
    return next.map((i) => i.id);
  };

  const renderAttributeSection = (groups: CricketAttributeGroup[], title: string, subtitle: string) => (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {groups.map((group) => {
          const sortedOpts = [...group.options].sort((a, b) => a.displayOrder - b.displayOrder);
          return (
            <div key={group.id} className="rounded-lg border border-border bg-card p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">{group.groupName}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {group.optional ? "Optional" : "Required"}
                    </Badge>
                    {!group.visible && (
                      <Badge variant="secondary" className="text-[10px]">
                        Hidden
                      </Badge>
                    )}
                  </div>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {sortedOpts.filter((o) => o.active).length} active
                </span>
              </div>

              <div className="space-y-1.5">
                {sortedOpts.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs",
                      opt.active ? "border-border/60 bg-background" : "border-border/30 bg-muted/30 opacity-65",
                    )}
                  >
                    {editingOptionId === opt.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!editingOptionName.trim()) return;
                          void mutate(`opt-rename-${opt.id}`, () =>
                            fetch(`/api/auth/admin/spec-options/${opt.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                              body: JSON.stringify({ optionName: editingOptionName.trim() }),
                            }),
                          ).then(() => setEditingOptionId(null));
                        }}
                        className="flex items-center gap-1.5 flex-1"
                      >
                        <Input
                          value={editingOptionName}
                          onChange={(e) => setEditingOptionName(e.target.value)}
                          className="h-7 text-xs flex-1"
                          autoFocus
                        />
                        <Button type="submit" size="sm" className="h-7 px-2 text-[11px]">
                          <Check className="w-3 h-3" />
                        </Button>
                      </form>
                    ) : (
                      <>
                        <span className={cn("font-medium truncate", !opt.active && "line-through")}>
                          {opt.optionName}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            disabled={idx === 0}
                            onClick={() =>
                              void mutate(`opt-order-${group.id}`, () =>
                                fetch(`/api/auth/admin/spec-groups/${group.id}/options/reorder`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ ids: moveItem(sortedOpts, idx, -1) }),
                                }),
                              )
                            }
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            disabled={idx === sortedOpts.length - 1}
                            onClick={() =>
                              void mutate(`opt-order-${group.id}`, () =>
                                fetch(`/api/auth/admin/spec-groups/${group.id}/options/reorder`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ ids: moveItem(sortedOpts, idx, 1) }),
                                }),
                              )
                            }
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={() => {
                              setEditingOptionId(opt.id);
                              setEditingOptionName(opt.optionName);
                            }}
                            title="Edit option"
                          >
                            <Pencil className="w-3 h-3" />
                          </Button>
                          <Switch
                            checked={opt.active}
                            onCheckedChange={(checked) =>
                              void mutate(`opt-active-${opt.id}`, () =>
                                fetch(`/api/auth/admin/spec-options/${opt.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ active: checked }),
                                }),
                              )
                            }
                            aria-label={`Toggle ${opt.optionName}`}
                          />
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = (newOptionByGroup[group.id] ?? "").trim();
                  if (!val) return;
                  void mutate(`opt-add-${group.id}`, () =>
                    fetch(`/api/auth/admin/spec-groups/${group.id}/options`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      credentials: "include",
                      body: JSON.stringify({
                        optionName: val,
                        displayOrder: sortedOpts.length,
                      }),
                    }),
                  ).then(() => setNewOptionByGroup((p) => ({ ...p, [group.id]: "" })));
                }}
                className="flex items-center gap-1.5 pt-1"
              >
                <Input
                  value={newOptionByGroup[group.id] ?? ""}
                  onChange={(e) =>
                    setNewOptionByGroup((p) => ({ ...p, [group.id]: e.target.value }))
                  }
                  placeholder={`Add ${group.groupName} option...`}
                  className="h-8 text-xs flex-1"
                />
                <Button
                  type="submit"
                  size="sm"
                  className="h-8 text-xs gap-1"
                  disabled={savingKey === `opt-add-${group.id}` || !(newOptionByGroup[group.id] ?? "").trim()}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </Button>
              </form>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-background/40">
      {/* Sub-navigation bar */}
      <div className="px-4 py-2.5 border-b border-border/60 bg-card/60 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveSection(s.key)}
              className={cn(
                "px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                activeSection === s.key
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs gap-1"
          onClick={() => void loadConfig()}
          disabled={loading}
        >
          <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="mx-4 mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      )}

      <div className={cn("p-4 space-y-5", ADMIN_FLEX_SCROLL_CLASS)}>
        {/* A. Primary Roles */}
        {activeSection === "roles" && (
          <div className="space-y-4 max-w-3xl">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Primary Player Roles</h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                Every cricket player has one Primary Role. Display labels can be edited without altering historical role keys.
              </p>
            </div>

            <div className="space-y-2">
              {sortedRoles.map((role, idx) => (
                <div
                  key={role.id}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-lg border p-3",
                    role.active ? "border-border bg-card" : "border-border/40 bg-muted/30 opacity-70",
                  )}
                >
                  {editingRoleId === role.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editingRoleLabel.trim()) return;
                        void mutate(
                          `role-rename-${role.id}`,
                          () =>
                            fetch(`/api/auth/admin/sport-roles/${role.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                              body: JSON.stringify({ roleName: editingRoleLabel.trim() }),
                            }),
                          true,
                        ).then(() => setEditingRoleId(null));
                      }}
                      className="flex items-center gap-2 flex-1"
                    >
                      <Input
                        value={editingRoleLabel}
                        onChange={(e) => setEditingRoleLabel(e.target.value)}
                        className="h-8 text-xs max-w-xs"
                        autoFocus
                      />
                      <Button type="submit" size="sm" className="h-8 text-xs">
                        Save
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => setEditingRoleId(null)}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-sm font-semibold text-foreground">{role.roleName}</span>
                        {role.roleKey && (
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {role.roleKey}
                          </Badge>
                        )}
                        {!role.active && (
                          <Badge variant="secondary" className="text-[10px]">
                            Inactive
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          disabled={idx === 0}
                          onClick={() =>
                            void mutate(
                              "roles-reorder",
                              () =>
                                fetch(`/api/auth/admin/sports/${sportId}/roles/reorder`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ ids: moveItem(sortedRoles, idx, -1) }),
                                }),
                              true,
                            )
                          }
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          disabled={idx === sortedRoles.length - 1}
                          onClick={() =>
                            void mutate(
                              "roles-reorder",
                              () =>
                                fetch(`/api/auth/admin/sports/${sportId}/roles/reorder`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ ids: moveItem(sortedRoles, idx, 1) }),
                                }),
                              true,
                            )
                          }
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => {
                            setEditingRoleId(role.id);
                            setEditingRoleLabel(role.roleName);
                          }}
                        >
                          <Pencil className="w-3 h-3" />
                          Edit Label
                        </Button>
                        <Switch
                          checked={role.active}
                          onCheckedChange={(checked) =>
                            void mutate(
                              `role-active-${role.id}`,
                              () =>
                                fetch(`/api/auth/admin/sport-roles/${role.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ active: checked }),
                                }),
                              true,
                            )
                          }
                          aria-label={`Activate ${role.roleName}`}
                        />
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newRoleName.trim()) return;
                void mutate(
                  "role-add",
                  () =>
                    fetch(`/api/auth/admin/sports/${sportId}/roles`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      credentials: "include",
                      body: JSON.stringify({
                        roleName: newRoleName.trim(),
                        displayOrder: sortedRoles.length,
                      }),
                    }),
                  true,
                ).then(() => setNewRoleName(""));
              }}
              className="flex items-center gap-2 pt-2"
            >
              <Input
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="Add new primary role..."
                className="h-9 text-xs max-w-xs"
              />
              <Button type="submit" size="sm" className="h-9 text-xs gap-1" disabled={!newRoleName.trim()}>
                <Plus className="w-3.5 h-3.5" />
                Add Role
              </Button>
            </form>
          </div>
        )}

        {/* B. Player Capabilities */}
        {activeSection === "capabilities" && (
          <div className="space-y-4 max-w-3xl">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Independent Player Capabilities</h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                Capabilities are independent Yes/No toggles editable regardless of Primary Role.
              </p>
            </div>

            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
              Wicketkeeping is a simple Yes/No capability and intentionally has no additional proficiency or specialist attributes.
            </div>

            <div className="space-y-2">
              {sortedCaps.map((cap, idx) => (
                <div
                  key={cap.id}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-lg border p-3",
                    cap.active ? "border-border bg-card" : "border-border/40 bg-muted/30 opacity-70",
                  )}
                >
                  {editingCapId === cap.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editingCapLabel.trim()) return;
                        void mutate(`cap-rename-${cap.id}`, () =>
                          fetch(`/api/auth/admin/sport-capabilities/${cap.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            credentials: "include",
                            body: JSON.stringify({ label: editingCapLabel.trim() }),
                          }),
                        ).then(() => setEditingCapId(null));
                      }}
                      className="flex items-center gap-2 flex-1"
                    >
                      <Input
                        value={editingCapLabel}
                        onChange={(e) => setEditingCapLabel(e.target.value)}
                        className="h-8 text-xs max-w-xs"
                        autoFocus
                      />
                      <Button type="submit" size="sm" className="h-8 text-xs">
                        Save
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => setEditingCapId(null)}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5">
                        <span className="text-sm font-semibold text-foreground">{cap.label}</span>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {cap.capabilityKey}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          disabled={idx === 0}
                          onClick={() =>
                            void mutate("caps-reorder", () =>
                              fetch(`/api/auth/admin/sports/${sportId}/capabilities/reorder`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                credentials: "include",
                                body: JSON.stringify({ ids: moveItem(sortedCaps, idx, -1) }),
                              }),
                            )
                          }
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          disabled={idx === sortedCaps.length - 1}
                          onClick={() =>
                            void mutate("caps-reorder", () =>
                              fetch(`/api/auth/admin/sports/${sportId}/capabilities/reorder`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                credentials: "include",
                                body: JSON.stringify({ ids: moveItem(sortedCaps, idx, 1) }),
                              }),
                            )
                          }
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => {
                            setEditingCapId(cap.id);
                            setEditingCapLabel(cap.label);
                          }}
                        >
                          <Pencil className="w-3 h-3" />
                          Edit Label
                        </Button>
                        <Switch
                          checked={cap.active}
                          onCheckedChange={(checked) =>
                            void mutate(`cap-active-${cap.id}`, () =>
                              fetch(`/api/auth/admin/sport-capabilities/${cap.id}`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                credentials: "include",
                                body: JSON.stringify({ active: checked }),
                              }),
                            )
                          }
                          aria-label={`Enable ${cap.label}`}
                        />
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* C. Role-to-Capability Defaults */}
        {activeSection === "defaults" && (
          <div className="space-y-4 max-w-3xl">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Role-to-Capability Default Mapping</h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                When a Primary Role is selected during registration, these capabilities are automatically preselected. Organizers can still override them per player.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-2.5 text-foreground">Primary Role</th>
                    {sortedCaps.map((cap) => (
                      <th key={cap.id} className="text-center font-semibold px-3 py-2.5 text-foreground">
                        {cap.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {sortedRoles.map((role) => (
                    <tr key={role.id} className={!role.active ? "opacity-50" : undefined}>
                      <td className="px-3.5 py-2.5 font-medium text-foreground">{role.roleName}</td>
                      {sortedCaps.map((cap) => {
                        const enabled = getDefaultEnabled(role.id, cap.capabilityKey);
                        return (
                          <td key={cap.id} className="px-3 py-2.5 text-center">
                            <div className="inline-flex items-center gap-2">
                              <Switch
                                checked={enabled}
                                onCheckedChange={(checked) =>
                                  void mutate(`def-${role.id}-${cap.capabilityKey}`, () =>
                                    fetch(`/api/auth/admin/sports/${sportId}/role-capability-defaults`, {
                                      method: "PUT",
                                      headers: { "Content-Type": "application/json" },
                                      credentials: "include",
                                      body: JSON.stringify({
                                        roleId: role.id,
                                        capabilityKey: cap.capabilityKey,
                                        defaultEnabled: checked,
                                      }),
                                    }),
                                  )
                                }
                                aria-label={`${role.roleName} ${cap.label} default`}
                              />
                              <span className="text-[11px] text-muted-foreground w-6 text-left">
                                {enabled ? "ON" : "OFF"}
                              </span>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* D. Batting Attributes */}
        {activeSection === "batting" &&
          renderAttributeSection(
            battingGroups,
            "Batting Attributes & Specializations",
            "Shown conditionally when Batting capability is enabled. All fields remain optional unless changed in Field Config.",
          )}

        {/* E. Bowling Attributes */}
        {activeSection === "bowling" &&
          renderAttributeSection(
            bowlingGroups,
            "Bowling Attributes & Specializations",
            "Shown conditionally when Bowling capability is enabled. All fields remain optional unless changed in Field Config.",
          )}

        {/* G. Field Configuration */}
        {activeSection === "fields" && (
          <div className="space-y-4 max-w-3xl">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Registration Field Configuration</h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                Control field visibility and requirement rules for new Cricket player registrations.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border">
                  <tr>
                    <th className="text-left font-semibold px-3.5 py-2.5 text-foreground">Field</th>
                    <th className="text-left font-semibold px-3 py-2.5 text-foreground">Scope</th>
                    <th className="text-center font-semibold px-3 py-2.5 text-foreground">Visible</th>
                    <th className="text-center font-semibold px-3 py-2.5 text-foreground">Required</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {config.fieldConfigs.map((fc) => {
                    const isCapabilityToggle = fc.fieldKey.startsWith("capability_");
                    return (
                      <tr key={fc.id}>
                        <td className="px-3.5 py-2.5 font-medium text-foreground">{fc.label}</td>
                        <td className="px-3.5 py-2.5 text-muted-foreground capitalize">
                          {fc.capabilityKey ?? "Core"}
                        </td>
                        <td className="px-3.5 py-2.5 text-center">
                          <Switch
                            checked={fc.visible}
                            disabled={isCapabilityToggle}
                            onCheckedChange={(checked) =>
                              void mutate(`fc-vis-${fc.fieldKey}`, () =>
                                fetch(`/api/auth/admin/sports/${sportId}/field-configs`, {
                                  method: "PUT",
                                  headers: { "Content-Type": "application/json" },
                                  credentials: "include",
                                  body: JSON.stringify({ fieldKey: fc.fieldKey, visible: checked }),
                                }),
                              )
                            }
                            aria-label={`${fc.label} visible`}
                          />
                        </td>
                        <td className="px-3.5 py-2.5 text-center">
                          {isCapabilityToggle ? (
                            <Badge variant="outline" className="text-[10px]">
                              Editable Yes/No
                            </Badge>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <Switch
                                checked={fc.required}
                                onCheckedChange={(checked) =>
                                  void mutate(`fc-req-${fc.fieldKey}`, () =>
                                    fetch(`/api/auth/admin/sports/${sportId}/field-configs`, {
                                      method: "PUT",
                                      headers: { "Content-Type": "application/json" },
                                      credentials: "include",
                                      body: JSON.stringify({ fieldKey: fc.fieldKey, required: checked }),
                                    }),
                                  )
                                }
                                aria-label={`${fc.label} required`}
                              />
                              <span className="text-[11px] text-muted-foreground w-14 text-left">
                                {fc.required ? "Required" : "Optional"}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
