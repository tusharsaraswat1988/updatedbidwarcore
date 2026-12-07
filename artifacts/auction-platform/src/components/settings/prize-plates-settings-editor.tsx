import { useState } from "react";
import {
  PRIZE_PLATE_LABEL_MAX,
  PRIZE_PLATE_LINE1_MAX,
  PRIZE_PLATE_LINE2_MAX,
  PRIZE_PLATE_PRESETS_MAX,
  type PrizePlatePreset,
} from "@workspace/platform-core";
import { ArrowDown, ArrowUp, Plus, Trash2, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  presets: PrizePlatePreset[];
  onChange: (next: PrizePlatePreset[]) => void;
};

export function PrizePlatesSettingsEditor({ presets, onChange }: Props) {
  const [label, setLabel] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [error, setError] = useState<string | null>(null);

  const canAddMore = presets.length < PRIZE_PLATE_PRESETS_MAX;

  function handleAdd() {
    const cleanLine1 = line1.trim();
    const cleanLine2 = line2.trim();
    const cleanLabel = label.trim();
    if (!cleanLine1 || !cleanLine2) {
      setError("Both Line 1 and Line 2 are required.");
      return;
    }
    const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `plate-${crypto.randomUUID().slice(0, 8)}`
      : `plate-${Date.now()}`;
    const nextItem: PrizePlatePreset = cleanLabel
      ? { id, label: cleanLabel, line1: cleanLine1, line2: cleanLine2 }
      : { id, line1: cleanLine1, line2: cleanLine2 };
    onChange([...presets, nextItem]);
    setLabel("");
    setLine1("");
    setLine2("");
    setError(null);
  }

  function handleUpdate(idx: number, patch: Partial<PrizePlatePreset>) {
    onChange(
      presets.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        if (!merged.label?.trim()) {
          const { label: _removed, ...rest } = merged;
          return rest;
        }
        return merged;
      }),
    );
  }

  function handleMove(idx: number, direction: -1 | 1) {
    const target = idx + direction;
    if (target < 0 || target >= presets.length) return;
    const copy = [...presets];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  }

  function handleRemove(idx: number) {
    onChange(presets.filter((_, i) => i !== idx));
  }

  return (
    <div className="space-y-4">
      {presets.length === 0 ? (
        <div className="flex items-center gap-3 p-4 rounded-xl border border-dashed border-border/80 bg-muted/10">
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <div>
            <p className="text-xs font-semibold text-foreground">
              No Pre-defined Prize Plates Yet (Optional)
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Save award titles or sponsor prize announcements here for 1-click live push from both Auction Operator consoles.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {presets.map((preset, idx) => (
            <div
              key={preset.id}
              className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg border border-border/80 bg-card/90 shadow-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 flex-1 min-w-0">
                <Input
                  value={preset.label ?? ""}
                  maxLength={PRIZE_PLATE_LABEL_MAX}
                  placeholder="Tag (optional)"
                  aria-label={`Preset ${idx + 1} tag`}
                  onChange={(e) => handleUpdate(idx, { label: e.target.value })}
                  className="sm:col-span-3 h-8 text-xs"
                />
                <Input
                  value={preset.line1}
                  maxLength={PRIZE_PLATE_LINE1_MAX}
                  placeholder="Line 1 (Headline)"
                  aria-label={`Preset ${idx + 1} line 1`}
                  onChange={(e) => handleUpdate(idx, { line1: e.target.value })}
                  className="sm:col-span-4 h-8 text-xs font-semibold"
                />
                <Input
                  value={preset.line2}
                  maxLength={PRIZE_PLATE_LINE2_MAX}
                  placeholder="Line 2 (Details / Sponsor)"
                  aria-label={`Preset ${idx + 1} line 2`}
                  onChange={(e) => handleUpdate(idx, { line2: e.target.value })}
                  className="sm:col-span-5 h-8 text-xs"
                />
              </div>

              <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  title="Move up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground"
                  disabled={idx === presets.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  title="Move down"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                  onClick={() => handleRemove(idx)}
                  title="Delete preset"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick-Add Preset Row */}
      <div className="p-3 rounded-lg border border-border/70 bg-muted/15 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-foreground">Add Prize / Award Preset</span>
          <Badge variant="outline" className="text-[10px] font-mono">
            {presets.length} / {PRIZE_PLATE_PRESETS_MAX}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <Input
            value={label}
            maxLength={PRIZE_PLATE_LABEL_MAX}
            placeholder="Short Tag (e.g. MOM)"
            aria-label="New preset tag"
            disabled={!canAddMore}
            onChange={(e) => setLabel(e.target.value)}
            className="sm:col-span-3 h-8 text-xs bg-background"
          />
          <Input
            value={line1}
            maxLength={PRIZE_PLATE_LINE1_MAX}
            placeholder="Line 1 (e.g. MAN OF THE MATCH)"
            aria-label="New preset line 1"
            disabled={!canAddMore}
            onChange={(e) => {
              setLine1(e.target.value);
              if (error) setError(null);
            }}
            className="sm:col-span-4 h-8 text-xs bg-background"
          />
          <Input
            value={line2}
            maxLength={PRIZE_PLATE_LINE2_MAX}
            placeholder="Line 2 (e.g. Trophy + ₹5,000 by Acme Jewels)"
            aria-label="New preset line 2"
            disabled={!canAddMore}
            onChange={(e) => {
              setLine2(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAdd();
              }
            }}
            className="sm:col-span-5 h-8 text-xs bg-background"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          {error ? (
            <p className="text-[11px] font-medium text-destructive">{error}</p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Click any saved preset in the Operator Panel to push it to OBS immediately.
            </p>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!canAddMore}
            onClick={handleAdd}
            className="h-7 px-3 text-xs font-semibold shrink-0"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Add Preset
          </Button>
        </div>
      </div>
    </div>
  );
}
