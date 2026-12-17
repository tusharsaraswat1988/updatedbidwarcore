/**
 * Per-display hardware pixel & calibration configuration parsed from URL search params.
 * Each of the 4 venue LED displays (Main Live, Side Player, Side Sponsors, Stage Ribbon)
 * resolves its own independent dimensions and mapping without forcing a shared aspect ratio.
 */

export type LedMappingMode = "contain" | "native" | "top-left" | "stretch";

export type LedCalibrationPattern =
  | "white"
  | "black"
  | "red"
  | "green"
  | "blue"
  | "lines"
  | "grid"
  | "type";

export interface LedHardwareOverride {
  /** Explicit native physical pixel width (?w= or ?width=) */
  pixelWidth: number | null;
  /** Explicit native physical pixel height (?h= or ?height=) */
  pixelHeight: number | null;
  /** Mapping mode (?mapping=native|top-left|contain|stretch) */
  mappingMode: LedMappingMode;
  /** Top-left pixel X offset (?offsetX= or ?x=) */
  offsetX: number;
  /** Top-left pixel Y offset (?offsetY= or ?y=) */
  offsetY: number;
  /** Enable P3.8 high-contrast crisp typography/reduced-glow mode (?p3=1, default true on LED) */
  p3CrispMode: boolean;
  /** Whether hardware calibration overlay is active (?calibrate=1 or ?testPattern=...) */
  calibrate: boolean;
  /** Initial calibration pattern */
  initialPattern: LedCalibrationPattern;
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseNonNegativeInt(raw: string | null): number {
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseCalibrationPattern(raw: string | null): LedCalibrationPattern {
  const v = (raw ?? "").trim().toLowerCase();
  if (
    v === "white" ||
    v === "black" ||
    v === "red" ||
    v === "green" ||
    v === "blue" ||
    v === "lines" ||
    v === "grid" ||
    v === "type"
  ) {
    return v;
  }
  return "grid";
}

export function parseLedHardwareOverride(search: string): LedHardwareOverride {
  const params = new URLSearchParams(search);
  const pixelWidth = parsePositiveInt(params.get("w") ?? params.get("width"));
  const pixelHeight = parsePositiveInt(params.get("h") ?? params.get("height"));

  const mappingRaw = (params.get("mapping") ?? params.get("fit") ?? "").trim().toLowerCase();
  let mappingMode: LedMappingMode = "contain";
  if (mappingRaw === "native" || mappingRaw === "1:1") {
    mappingMode = "native";
  } else if (mappingRaw === "top-left" || mappingRaw === "topleft") {
    mappingMode = "top-left";
  } else if (mappingRaw === "stretch" || mappingRaw === "fill") {
    mappingMode = "stretch";
  } else if (pixelWidth && pixelHeight) {
    // When explicit hardware pixel dimensions are provided without mapping, default to 1:1 top-left
    mappingMode = "top-left";
  }

  const p3Raw = params.get("p3");
  const p3CrispMode = p3Raw !== "0" && p3Raw !== "false";

  const calibrateRaw = params.get("calibrate") ?? params.get("calibration");
  const testPatternRaw = params.get("testPattern") ?? params.get("pattern");
  const calibrate =
    calibrateRaw === "1" ||
    calibrateRaw === "true" ||
    Boolean(testPatternRaw && testPatternRaw.trim().length > 0);

  return {
    pixelWidth,
    pixelHeight,
    mappingMode,
    offsetX: parseNonNegativeInt(params.get("offsetX") ?? params.get("x")),
    offsetY: parseNonNegativeInt(params.get("offsetY") ?? params.get("y")),
    p3CrispMode,
    calibrate,
    initialPattern: parseCalibrationPattern(testPatternRaw),
  };
}
