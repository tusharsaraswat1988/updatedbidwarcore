import { useEffect, useState } from "react";
import {
  parseCalibrationPattern,
  type LedCalibrationPattern,
} from "@/lib/led-hardware-config";

const PATTERNS: Array<{ id: LedCalibrationPattern; key: string; label: string }> = [
  { id: "grid", key: "1", label: "1:Grid" },
  { id: "lines", key: "2", label: "2:Lines" },
  { id: "type", key: "3", label: "3:Type+Logo" },
  { id: "white", key: "4", label: "4:White" },
  { id: "black", key: "5", label: "5:Black" },
  { id: "red", key: "6", label: "6:Red" },
  { id: "green", key: "7", label: "7:Green" },
  { id: "blue", key: "8", label: "8:Blue" },
];

export interface LedCalibrationOverlayProps {
  /** Human-readable display name, e.g. "Main Live LED" or "Side LED — Player" */
  displayLabel: string;
  /** Target logical/native canvas width in CSS px */
  canvasWidth: number | null;
  /** Target logical/native canvas height in CSS px */
  canvasHeight: number | null;
  /** Current CSS scaleX/scaleY applied (1 = unscaled 1:1) */
  scaleX?: number;
  scaleY?: number;
  mappingLabel?: string;
  initialPattern?: LedCalibrationPattern | string | null;
  /** Compact layout for ultra-wide ribbon displays */
  compact?: boolean;
}

/**
 * Temporary P3.8 physical calibration overlay for venue LED verification.
 * Activated only via `?calibrate=1` or `?testPattern=...`.
 *
 * Tests all 8 required P5 verification modes:
 * 1. White background + edge coverage
 * 2. Black background
 * 3. Red, Green, Blue backgrounds
 * 4. Small & large typography
 * 5. Horizontal & vertical 1px/2px lines
 * 6. 1px checkerboard & pixel-grid patterns
 * 7. Logo & vector sharpness
 * 8. Full-screen edge coverage + live DPR/viewport/canvas telemetry
 */
export function LedCalibrationOverlay({
  displayLabel,
  canvasWidth,
  canvasHeight,
  scaleX = 1,
  scaleY = 1,
  mappingLabel = "contain",
  initialPattern,
  compact = false,
}: LedCalibrationOverlayProps) {
  const [pattern, setPattern] = useState<LedCalibrationPattern>(() =>
    parseCalibrationPattern(initialPattern ?? null),
  );
  const [telemetry, setTelemetry] = useState(() => ({
    vw: typeof window !== "undefined" ? window.innerWidth : 0,
    vh: typeof window !== "undefined" ? window.innerHeight : 0,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio : 1,
    isFullscreen:
      typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false,
  }));

  useEffect(() => {
    setPattern(parseCalibrationPattern(initialPattern ?? null));
  }, [initialPattern]);

  useEffect(() => {
    const update = () => {
      setTelemetry({
        vw: window.innerWidth,
        vh: window.innerHeight,
        dpr: window.devicePixelRatio,
        isFullscreen: Boolean(document.fullscreenElement),
      });
    };
    update();
    window.addEventListener("resize", update);
    document.addEventListener("fullscreenchange", update);
    return () => {
      window.removeEventListener("resize", update);
      document.removeEventListener("fullscreenchange", update);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const idx = Number.parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < PATTERNS.length) {
        setPattern(PATTERNS[idx].id);
        return;
      }
      if (e.key.toLowerCase() === "f") {
        if (!document.fullscreenElement) {
          void document.documentElement.requestFullscreen?.();
        } else {
          void document.exitFullscreen?.();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const resolvedW = canvasWidth ?? telemetry.vw;
  const resolvedH = canvasHeight ?? telemetry.vh;
  const isOneToOne =
    Math.abs(scaleX - 1) < 0.001 &&
    Math.abs(scaleY - 1) < 0.001 &&
    Math.abs(telemetry.dpr - 1) < 0.001;

  const telemetryText = `${displayLabel} | VP ${telemetry.vw}x${telemetry.vh} | DPR ${telemetry.dpr} | CANVAS ${resolvedW}x${resolvedH} | SCALE ${scaleX.toFixed(3)}x${scaleY.toFixed(3)} | ${mappingLabel.toUpperCase()} | ${isOneToOne ? "1:1 PIXEL" : "SCALED"}`;

  const switcher = (
    <div
      data-calibration-hud="true"
      className={`pointer-events-auto absolute z-[60] flex flex-wrap items-center gap-1 rounded border border-white/25 bg-black/85 px-2 py-1 text-white ${
        compact ? "bottom-1 right-2" : "bottom-3 left-1/2 -translate-x-1/2"
      }`}
      style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: compact ? 10 : 12 }}
    >
      {PATTERNS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => setPattern(p.id)}
          className={`rounded px-1.5 py-0.5 font-bold uppercase transition-none ${
            pattern === p.id
              ? "bg-white text-black"
              : "bg-white/10 text-white hover:bg-white/25"
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );

  if (pattern === "red" || pattern === "green" || pattern === "blue" || pattern === "black") {
    const bg =
      pattern === "red"
        ? "#FF0000"
        : pattern === "green"
          ? "#00FF00"
          : pattern === "blue"
            ? "#0000FF"
            : "#000000";
    return (
      <div
        data-calibration-pattern={pattern}
        className="absolute inset-0 z-50 select-none"
        style={{ backgroundColor: bg }}
      >
        {/* 1px corner markers to verify 100% edge coverage */}
        <div className="pointer-events-none absolute top-0 left-0 h-3 w-3 border-t-2 border-l-2 border-white/80" />
        <div className="pointer-events-none absolute top-0 right-0 h-3 w-3 border-t-2 border-r-2 border-white/80" />
        <div className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-white/80" />
        <div className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-white/80" />
        {switcher}
      </div>
    );
  }

  if (pattern === "white") {
    return (
      <div
        data-calibration-pattern="white"
        className="absolute inset-0 z-50 overflow-hidden bg-white text-black select-none"
        style={{
          boxShadow: "inset 0 0 0 2px #000000, inset 0 0 0 4px #EF4444",
        }}
      >
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] bg-red-600" />
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[2px] bg-blue-600" />
        <div className="pointer-events-none absolute top-2 left-2 bg-black px-2 py-0.5 font-mono text-xs font-bold text-white">
          (0,0) {telemetryText}
        </div>
        <div className="pointer-events-none absolute right-2 bottom-2 bg-black px-2 py-0.5 font-mono text-xs font-bold text-white">
          ({resolvedW},{resolvedH})
        </div>
        {switcher}
      </div>
    );
  }

  if (pattern === "grid") {
    return (
      <div
        data-calibration-pattern="grid"
        className="absolute inset-0 z-50 overflow-hidden bg-black text-white select-none"
      >
        <svg
          width="100%"
          height="100%"
          className="absolute inset-0"
          shapeRendering="crispEdges"
        >
          <defs>
            {/* True 1px checkerboard: moiré/banding immediately reveals any scaling */}
            <pattern id="p3-checker-1px" width="2" height="2" patternUnits="userSpaceOnUse">
              <rect x="0" y="0" width="1" height="1" fill="#FFFFFF" />
              <rect x="1" y="1" width="1" height="1" fill="#FFFFFF" />
            </pattern>
            {/* 16px alignment grid */}
            <pattern id="p3-grid-16px" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#22D3EE" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="50%" height="100%" fill="url(#p3-checker-1px)" />
          <rect x="50%" width="50%" height="100%" fill="url(#p3-grid-16px)" />
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="none"
            stroke="#EF4444"
            strokeWidth="2"
          />
        </svg>
        <div className="pointer-events-none absolute top-2 left-2 bg-black/90 px-2 py-1 font-mono text-xs font-bold text-cyan-300 border border-cyan-400">
          1PX CHECKER (LEFT) | 16PX GRID (RIGHT) — {telemetryText}
        </div>
        {switcher}
      </div>
    );
  }

  if (pattern === "lines") {
    return (
      <div
        data-calibration-pattern="lines"
        className="absolute inset-0 z-50 overflow-hidden bg-black text-white select-none"
      >
        <svg
          width="100%"
          height="100%"
          className="absolute inset-0"
          shapeRendering="crispEdges"
        >
          <defs>
            {/* 1px horizontal alternating lines */}
            <pattern id="p3-hlines" width="4" height="4" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="4" y2="0" stroke="#FFFFFF" strokeWidth="1" />
              <line x1="0" y1="2" x2="4" y2="2" stroke="#22C55E" strokeWidth="1" />
            </pattern>
            {/* 1px vertical alternating lines */}
            <pattern id="p3-vlines" width="4" height="4" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="4" stroke="#FFFFFF" strokeWidth="1" />
              <line x1="2" y1="0" x2="2" y2="4" stroke="#38BDF8" strokeWidth="1" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="50%" height="100%" fill="url(#p3-hlines)" />
          <rect x="50%" y="0" width="50%" height="100%" fill="url(#p3-vlines)" />
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="none"
            stroke="#FACC15"
            strokeWidth="2"
          />
        </svg>
        <div className="pointer-events-none absolute top-2 left-2 bg-black/90 px-2 py-1 font-mono text-xs font-bold text-yellow-300 border border-yellow-400">
          1PX H-LINES (LEFT) | 1PX V-LINES (RIGHT) — {telemetryText}
        </div>
        {switcher}
      </div>
    );
  }

  // pattern === "type" — Small & large typography + high-contrast logo sharpness test
  if (compact) {
    return (
      <div
        data-calibration-pattern="type"
        className="absolute inset-0 z-50 flex items-center justify-between gap-3 overflow-hidden bg-[#050814] px-3 py-1.5 text-white select-none"
        style={{
          boxShadow: "inset 0 0 0 2px #22D3EE",
          WebkitFontSmoothing: "antialiased",
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <svg width={36} height={36} viewBox="0 0 64 64" className="shrink-0" aria-hidden="true">
            <polygon points="32,2 60,16 54,48 32,62 10,48 4,16" fill="#0F172A" stroke="#FACC15" strokeWidth="3" />
            <path d="M20 42 L32 16 L44 42 Z" fill="#FFFFFF" />
            <circle cx="32" cy="36" r="4" fill="#EF4444" />
          </svg>
          <div className="min-w-0 bg-black/85 px-2.5 py-1 border border-white/25">
            <div className="font-['Bebas_Neue'] text-[26cqh] font-bold leading-none text-white truncate">
              BIDWAR P3.8 — ₹ 1,25,000
            </div>
            <div className="font-['Space_Grotesk'] text-[13cqh] font-bold uppercase tracking-[0.04em] text-[#FACC15] truncate">
              PLAYER / TEAM WARRIORS • 16PX+ BOLD
            </div>
          </div>
          <div className="min-w-0 bg-white px-2.5 py-1 text-black border border-black">
            <div className="font-['Bebas_Neue'] text-[24cqh] font-bold leading-none text-black truncate">
              CONTRAST 0123456789
            </div>
            <div className="font-['JetBrains_Mono'] text-[11cqh] font-bold text-black truncate">
              MONO SHARP: ABCDEFGHIJKLMNOPQRSTUVWXYZ
            </div>
          </div>
        </div>
        <div className="pointer-events-none shrink-0 font-mono text-[10px] font-bold text-cyan-300 self-start">
          {telemetry.vw}x{telemetry.vh} DPR {telemetry.dpr}
        </div>
        {switcher}
      </div>
    );
  }

  return (
    <div
      data-calibration-pattern="type"
      className="absolute inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#050814] p-4 text-white select-none"
      style={{
        boxShadow: "inset 0 0 0 2px #22D3EE",
        WebkitFontSmoothing: "antialiased",
      }}
    >
      <div className="flex items-center justify-between gap-4 border-b border-white/25 pb-2">
        <div className="font-mono text-xs font-bold text-cyan-300">{telemetryText}</div>
        {/* Crisp SVG crest test */}
        <svg width={compact ? 40 : 64} height={compact ? 40 : 64} viewBox="0 0 64 64" aria-hidden="true">
          <polygon points="32,2 60,16 54,48 32,62 10,48 4,16" fill="#0F172A" stroke="#FACC15" strokeWidth="3" />
          <path d="M20 42 L32 16 L44 42 Z" fill="#FFFFFF" />
          <circle cx="32" cy="36" r="4" fill="#EF4444" />
        </svg>
      </div>

      <div className={`grid ${compact ? "grid-cols-2 gap-3" : "grid-cols-1 gap-3"} my-auto`}>
        <div className="space-y-1 bg-black/80 p-3 border border-white/20">
          <div className="font-['Bebas_Neue'] text-[64px] font-bold leading-none tracking-tight text-white">
            BIDWAR P3.8 — ₹ 1,25,000
          </div>
          <div className="font-['Barlow_Condensed'] text-[40px] font-extrabold uppercase leading-none text-[#FACC15]">
            PLAYER NAME / TEAM WARRIORS
          </div>
          <div className="font-['Space_Grotesk'] text-[24px] font-bold uppercase tracking-[0.04em] text-cyan-300">
            SPONSOR PARTNER — 24PX BOLD
          </div>
          <div className="font-['Space_Grotesk'] text-[16px] font-bold uppercase tracking-[0.05em] text-white">
            SECONDARY LABEL — 16PX BOLD (MIN P3.8 FLOOR)
          </div>
        </div>

        <div className="space-y-1 bg-white p-3 text-black border-2 border-black">
          <div className="font-['Bebas_Neue'] text-[56px] font-bold leading-none text-black">
            HIGH CONTRAST 0123456789
          </div>
          <div className="font-['Barlow_Condensed'] text-[32px] font-extrabold uppercase leading-none text-black">
            WHITE ON BLACK vs BLACK ON WHITE
          </div>
          <div className="font-['JetBrains_Mono'] text-[18px] font-bold text-black">
            MONO 18PX: ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789
          </div>
        </div>
      </div>

      {switcher}
    </div>
  );
}
