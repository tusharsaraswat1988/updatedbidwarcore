import type { RibbonHardwareConfig } from "./types";
import { LedCalibrationOverlay } from "../LedCalibrationOverlay";

export type CalibrationPatternKind =
  | "white"
  | "black"
  | "red"
  | "green"
  | "blue"
  | "lines"
  | "grid"
  | "type";

/**
 * Isolated P3.8 hardware calibration overlay for Stage Ribbon LED.
 * Activated only when `?calibrate=1` or `?testPattern=...` is present.
 * Covers 100% of the active RibbonCanvasViewport area (0,0 to 100%,100%).
 */
export function RibbonCalibrationPattern({
  initialPattern,
  hardware,
}: {
  initialPattern?: string | null;
  hardware: RibbonHardwareConfig;
}) {
  return (
    <LedCalibrationOverlay
      displayLabel="Stage Ribbon LED"
      canvasWidth={hardware.pixelWidth}
      canvasHeight={hardware.pixelHeight}
      scaleX={1}
      scaleY={hardware.stretchY ?? 1}
      mappingLabel={hardware.mappingMode ?? "contain"}
      initialPattern={initialPattern}
      compact
    />
  );
}
