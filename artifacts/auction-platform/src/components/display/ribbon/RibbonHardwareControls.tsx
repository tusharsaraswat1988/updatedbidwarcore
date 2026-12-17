import { useEffect, useState, type ComponentType } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Grid,
  Maximize2,
  Monitor,
  MoveVertical,
  Ratio,
  RotateCcw,
  X,
} from "lucide-react";
import type { RibbonHardwareConfig, RibbonMappingMode } from "./types";

interface RibbonHardwarePreset {
  id: string;
  label: string;
  desc: string;
  mappingMode: RibbonMappingMode;
  aspectRatio: number;
  Icon: ComponentType<{ className?: string }>;
}

const RIBBON_PRESETS: RibbonHardwarePreset[] = [
  {
    id: "stretch",
    label: "Stretch to Fill (100% Height & Width)",
    desc: "Fills entire HDMI frame — for processors stretching 16:9 to 20×2 LED",
    mappingMode: "stretch",
    aspectRatio: 10,
    Icon: Maximize2,
  },
  {
    id: "10x1",
    label: "20ft × 2ft Fascia (10:1 Contain)",
    desc: "True 10:1 ratio — auto-fills 10:1 EDID or centers on 16:9",
    mappingMode: "contain",
    aspectRatio: 10,
    Icon: Monitor,
  },
  {
    id: "13x1",
    label: "26ft × 2ft Fascia (13:1 Contain)",
    desc: "13:1 ultra-wide ratio",
    mappingMode: "contain",
    aspectRatio: 13,
    Icon: Ratio,
  },
  {
    id: "top-left",
    label: "1:1 Top-Left Pixel Map",
    desc: "Pins exact W×H px at (0,0) for 1:1 processor crop",
    mappingMode: "top-left",
    aspectRatio: 10,
    Icon: Grid,
  },
];

/**
 * Side-LED-style floating stretch, aspect & calibration controls for the Stage Ribbon LED.
 * Reveals briefly when the mouse moves, then auto-hides to keep the live LED 100% clean.
 * Keyboard shortcuts: 'S' (Stretch/Fit), 'C' (Calibrate), '[' / ']' (Height %), 'F' (Fullscreen).
 */
export function RibbonHardwareControls({
  hardware,
  isCalibrating,
  onChangeHardware,
  onToggleCalibrate,
  onReset,
}: {
  hardware: RibbonHardwareConfig;
  isCalibrating: boolean;
  onChangeHardware: (patch: Partial<RibbonHardwareConfig>) => void;
  onToggleCalibrate: () => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);

  const currentStretchY = hardware.stretchY ?? 1;
  const stretchYPct = Math.round(currentStretchY * 100);

  useEffect(() => {
    if (open) return;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const revealBriefly = () => {
      setHintVisible(true);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setHintVisible(false), 2600);
    };
    window.addEventListener("mousemove", revealBriefly, { passive: true });
    return () => {
      window.removeEventListener("mousemove", revealBriefly);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [open]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        onChangeHardware({
          mappingMode: hardware.mappingMode === "stretch" ? "contain" : "stretch",
        });
        setHintVisible(true);
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        onToggleCalibrate();
        setHintVisible(true);
      } else if (e.key === "[") {
        e.preventDefault();
        onChangeHardware({ stretchY: Math.max(0.5, Number((currentStretchY - 0.05).toFixed(2))) });
        setHintVisible(true);
      } else if (e.key === "]") {
        e.preventDefault();
        onChangeHardware({ stretchY: Math.min(1.5, Number((currentStretchY + 0.05).toFixed(2))) });
        setHintVisible(true);
      } else if (e.key === "f" || e.key === "F") {
        if (!isCalibrating) {
          e.preventDefault();
          toggleFullscreen();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hardware.mappingMode, currentStretchY, isCalibrating, onChangeHardware, onToggleCalibrate]);

  const toggleFullscreen = () => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  const activePresetId =
    hardware.mappingMode === "stretch"
      ? "stretch"
      : hardware.mappingMode === "top-left"
        ? "top-left"
        : Math.round(hardware.aspectRatio) === 13
          ? "13x1"
          : "10x1";

  const pillLabel =
    hardware.mappingMode === "stretch"
      ? "Ribbon: Full Height (Stretch)"
      : hardware.mappingMode === "top-left"
        ? `Ribbon: 1:1 (${hardware.pixelWidth ?? 1920}×${hardware.pixelHeight ?? 192})`
        : `Ribbon: ${Math.round(hardware.aspectRatio)}:1 Fit`;

  if (!open) {
    return (
      <aside
        aria-label="Ribbon LED stretch and calibration controls"
        className={`fixed bottom-4 left-4 z-[9999] pointer-events-auto flex items-center gap-2 transition-opacity duration-300 ${
          hintVisible || isCalibrating ? "opacity-90 hover:opacity-100" : "opacity-0 hover:opacity-100"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full border border-amber-400/50 bg-black/90 px-3.5 py-2 font-mono text-[11px] font-semibold text-amber-300 shadow-2xl backdrop-blur-md transition-transform hover:scale-105 hover:bg-amber-400 hover:text-black cursor-pointer"
          title="Ribbon Screen Stretch & Calibration Controls (Shortcut: S)"
        >
          <MoveVertical className="h-3.5 w-3.5" />
          <span>{pillLabel}</span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-white/75">Press S</span>
        </button>

        <button
          type="button"
          onClick={onToggleCalibrate}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-2 font-mono text-[11px] font-bold shadow-2xl backdrop-blur-md transition-transform hover:scale-105 cursor-pointer ${
            isCalibrating
              ? "border-amber-300 bg-amber-400 text-black"
              : "border-sky-400/45 bg-black/90 text-sky-300 hover:bg-sky-400 hover:text-black"
          }`}
          title="Toggle Hardware Calibration Grid & RGB Test Pattern (Shortcut: C)"
        >
          <Grid className="h-3.5 w-3.5" />
          <span>{isCalibrating ? "Exit Calibrate" : "Calibrate"}</span>
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Ribbon LED stretch and calibration panel"
      className="fixed bottom-4 left-4 z-[9999] pointer-events-auto w-[350px] max-w-[calc(100vw-32px)] rounded-2xl border border-amber-500/35 bg-[#080d1a]/95 p-4 text-white shadow-2xl backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <MoveVertical className="h-4 w-4 text-amber-300" />
          <div>
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
              Ribbon LED Screen Controls
            </h3>
            <p className="text-[10px] text-white/55">20ft × 2ft Stage Fascia &amp; Calibration</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMinimized(!minimized)}
            className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
            title={minimized ? "Expand" : "Collapse"}
          >
            {minimized ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
            title="Close Controls"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="space-y-3">
          {/* Quick Action Row: Calibrate + Fullscreen */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleCalibrate}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-xs font-bold cursor-pointer transition-colors ${
                isCalibrating
                  ? "border-amber-300 bg-amber-400 text-black"
                  : "border-sky-400/40 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25"
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              <span>{isCalibrating ? "Exit Calibrate" : "Calibrate (C)"}</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 font-mono text-xs font-bold text-white hover:bg-white/20 cursor-pointer transition-colors"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Fullscreen (F)</span>
            </button>
          </div>

          {/* Preset Buttons */}
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-white/60">
              Screen Mapping Mode
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {RIBBON_PRESETS.map((opt) => {
                const isActive = activePresetId === opt.id;
                const Icon = opt.Icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeHardware({
                        mappingMode: opt.mappingMode,
                        aspectRatio: opt.aspectRatio,
                        hasExplicitRatio: opt.mappingMode !== "stretch",
                        ...(opt.mappingMode === "top-left" && !hardware.pixelWidth
                          ? { pixelWidth: 1920, pixelHeight: 192 }
                          : {}),
                      })
                    }
                    className={`flex items-start justify-between rounded-xl border p-2 text-left transition-all cursor-pointer ${
                      isActive
                        ? "border-amber-400 bg-amber-400/15 text-white"
                        : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25 hover:bg-white/[0.07] hover:text-white"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300/85" />
                      <div>
                        <div className="font-mono text-[11px] font-semibold leading-tight">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-white/50 leading-tight mt-0.5">
                          {opt.desc}
                        </div>
                      </div>
                    </div>
                    {isActive && (
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-400 text-black">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1:1 Pixel inputs when top-left is active */}
          {hardware.mappingMode === "top-left" && (
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
              <label className="block">
                <span className="font-mono text-[9px] uppercase text-white/60">LED Width (px)</span>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  value={hardware.pixelWidth ?? 1920}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v > 0) onChangeHardware({ pixelWidth: v });
                  }}
                  className="mt-0.5 w-full rounded border border-white/20 bg-black/60 px-2 py-1 font-mono text-xs text-white"
                />
              </label>
              <label className="block">
                <span className="font-mono text-[9px] uppercase text-white/60">LED Height (px)</span>
                <input
                  type="number"
                  min={32}
                  max={4000}
                  value={hardware.pixelHeight ?? 192}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v > 0) onChangeHardware({ pixelHeight: v });
                  }}
                  className="mt-0.5 w-full rounded border border-white/20 bg-black/60 px-2 py-1 font-mono text-xs text-white"
                />
              </label>
            </div>
          )}

          {/* Height Fine-Tune (Y-Axis) Slider */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-white/70">
                Vertical Height Fine-Tune
              </span>
              <span className="font-mono text-xs font-bold text-amber-300">{stretchYPct}%</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeHardware({
                    stretchY: Math.max(0.5, Number((currentStretchY - 0.05).toFixed(2))),
                  })
                }
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 font-mono text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
                title="Decrease Height (-5%)"
              >
                -
              </button>
              <input
                type="range"
                min="0.5"
                max="1.5"
                step="0.01"
                value={currentStretchY}
                onChange={(e) => onChangeHardware({ stretchY: Number.parseFloat(e.target.value) })}
                className="h-1.5 flex-1 cursor-pointer accent-amber-400"
              />
              <button
                type="button"
                onClick={() =>
                  onChangeHardware({
                    stretchY: Math.min(1.5, Number((currentStretchY + 0.05).toFixed(2))),
                  })
                }
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 font-mono text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
                title="Increase Height (+5%)"
              >
                +
              </button>
            </div>
          </div>

          {/* Footer Reset */}
          <div className="flex items-center justify-between pt-1">
            <span className="font-mono text-[10px] text-white/45">
              Shortcuts: S · C · F · [ / ]
            </span>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-white/75 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
