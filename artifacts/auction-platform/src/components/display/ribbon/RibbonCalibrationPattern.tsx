import { useEffect, useState } from "react";
import type { RibbonHardwareConfig } from "./types";

export type CalibrationPatternKind = "white" | "red" | "green" | "blue";

function parseInitialPattern(raw: string | null): CalibrationPatternKind {
  if (raw === "red" || raw === "green" || raw === "blue" || raw === "white") {
    return raw;
  }
  return "white";
}

/**
 * Isolated, removable P3 hardware calibration overlay for Stage Ribbon LED.
 * Activated only when `?calibrate=1` or `?testPattern=white|red|green|blue` is present.
 *
 * Covers 100% of the active RibbonCanvasViewport area (0,0 to 100%,100%) to verify:
 * - Browser rendering vs LED processor mapping
 * - Top/bottom/left/right edge clipping or unused dark bands
 * - Full-height RGB pixel uniformity (Red / Green / Blue / White)
 */
export function RibbonCalibrationPattern({
  initialPattern,
  hardware,
}: {
  initialPattern?: string | null;
  hardware: RibbonHardwareConfig;
}) {
  const [pattern, setPattern] = useState<CalibrationPatternKind>(() =>
    parseInitialPattern(initialPattern ?? null),
  );
  const [viewportInfo, setViewportInfo] = useState(() => ({
    vw: typeof window !== "undefined" ? window.innerWidth : 0,
    vh: typeof window !== "undefined" ? window.innerHeight : 0,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio : 1,
    isFullscreen: typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false,
  }));

  useEffect(() => {
    setPattern(parseInitialPattern(initialPattern ?? null));
  }, [initialPattern]);

  useEffect(() => {
    const update = () => {
      setViewportInfo({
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
      if (e.key === "1") setPattern("white");
      else if (e.key === "2") setPattern("red");
      else if (e.key === "3") setPattern("green");
      else if (e.key === "4") setPattern("blue");
      else if (e.key.toLowerCase() === "f") {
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

  if (pattern === "red" || pattern === "green" || pattern === "blue") {
    const bg =
      pattern === "red" ? "#FF0000" : pattern === "green" ? "#00FF00" : "#0000FF";
    return (
      <div
        data-calibration-pattern={pattern}
        className="absolute inset-0 z-50"
        style={{ backgroundColor: bg }}
      >
        <CalibrationSwitcher
          pattern={pattern}
          onSelect={setPattern}
          subtle
        />
      </div>
    );
  }

  return (
    <div
      data-calibration-pattern="white"
      className="absolute inset-0 z-50 bg-white text-black overflow-hidden select-none"
      style={{
        boxShadow: "inset 0 0 0 4px #000000, inset 0 0 0 7px #EF4444",
      }}
    >
      {/* Center horizontal reference line (50% Y) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px] bg-red-600"
      />
      {/* Center vertical reference line (50% X) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] bg-blue-600"
      />

      {/* Top edge markers */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-[1.5cqw] pt-[2cqh]">
        <span className="bg-black text-white px-2 py-0.5 font-mono font-bold text-[8cqh] leading-none">
          TOP-LEFT (0,0)
        </span>
        <span className="bg-red-600 text-white px-2 py-0.5 font-mono font-bold text-[8cqh] leading-none">
          TOP EDGE — 0% Y
        </span>
        <span className="bg-black text-white px-2 py-0.5 font-mono font-bold text-[8cqh] leading-none">
          TOP-RIGHT
        </span>
      </div>

      {/* Bottom edge markers */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-[1.5cqw] pb-[2cqh]">
        <span className="bg-black text-white px-2 py-0.5 font-mono font-bold text-[8cqh] leading-none">
          BOTTOM-LEFT
        </span>
        <span className="bg-red-600 text-white px-2 py-0.5 font-mono font-bold text-[8cqh] leading-none">
          BOTTOM EDGE — 100% Y
        </span>
        <span className="bg-black text-white px-2 py-0.5 font-mono font-bold text-[8cqh] leading-none">
          BOTTOM-RIGHT
        </span>
      </div>

      {/* Left & Right edge markers */}
      <div className="pointer-events-none absolute left-[0.8cqw] top-1/2 -translate-y-1/2 bg-blue-700 text-white px-2 py-1 font-mono font-bold text-[8cqh] leading-none">
        LEFT 0%
      </div>
      <div className="pointer-events-none absolute right-[0.8cqw] top-1/2 -translate-y-1/2 bg-blue-700 text-white px-2 py-1 font-mono font-bold text-[8cqh] leading-none">
        RIGHT 100%
      </div>

      {/* Center telemetry + controls */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-[1.5cqw] rounded border-2 border-black bg-white/95 px-[1.5cqw] py-[3cqh] shadow-md">
          <div className="font-mono font-bold text-[8.5cqh] leading-tight text-black">
            CALIBRATION {hardware.pixelWidth && hardware.pixelHeight
              ? `${hardware.pixelWidth}x${hardware.pixelHeight}`
              : `${hardware.aspectRatio}:1`}{" "}
            | MAPPING: {hardware.mappingMode.toUpperCase()} | VP: {viewportInfo.vw}x{viewportInfo.vh} | DPR: {viewportInfo.dpr} | FS: {viewportInfo.isFullscreen ? "YES" : "NO"}
          </div>
          <CalibrationSwitcher pattern={pattern} onSelect={setPattern} />
        </div>
      </div>
    </div>
  );
}

function CalibrationSwitcher({
  pattern,
  onSelect,
  subtle = false,
}: {
  pattern: CalibrationPatternKind;
  onSelect: (p: CalibrationPatternKind) => void;
  subtle?: boolean;
}) {
  const items: Array<{ id: CalibrationPatternKind; label: string }> = [
    { id: "white", label: "1:GRID" },
    { id: "red", label: "2:RED" },
    { id: "green", label: "3:GRN" },
    { id: "blue", label: "4:BLU" },
  ];
  return (
    <div
      className={
        subtle
          ? "fixed bottom-2 right-2 z-50 flex items-center gap-1 rounded bg-black/60 px-2 py-1 opacity-30 hover:opacity-100 transition-opacity"
          : "flex items-center gap-1"
      }
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          className={`px-2 py-0.5 font-mono text-[7.5cqh] font-bold rounded border cursor-pointer ${
            pattern === item.id
              ? "bg-black text-white border-black"
              : "bg-white text-black border-black/40 hover:bg-neutral-200"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
