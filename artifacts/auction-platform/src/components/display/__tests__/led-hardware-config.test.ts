import { describe, expect, it } from "vitest";
import {
  parseCalibrationPattern,
  parseLedHardwareOverride,
} from "@/lib/led-hardware-config";

describe("parseLedHardwareOverride", () => {
  it("defaults to contain, p3CrispMode=true, calibrate=false when no params", () => {
    const cfg = parseLedHardwareOverride("");
    expect(cfg).toEqual({
      pixelWidth: null,
      pixelHeight: null,
      mappingMode: "contain",
      offsetX: 0,
      offsetY: 0,
      p3CrispMode: true,
      calibrate: false,
      initialPattern: "grid",
    });
  });

  it("defaults to top-left 1:1 mapping when explicit w and h are provided", () => {
    const cfg = parseLedHardwareOverride("?w=1536&h=896&offsetX=10&offsetY=20");
    expect(cfg.pixelWidth).toBe(1536);
    expect(cfg.pixelHeight).toBe(896);
    expect(cfg.mappingMode).toBe("top-left");
    expect(cfg.offsetX).toBe(10);
    expect(cfg.offsetY).toBe(20);
  });

  it("supports native mapping and calibration testPattern", () => {
    const cfg = parseLedHardwareOverride("?mapping=native&calibrate=1&testPattern=lines");
    expect(cfg.mappingMode).toBe("native");
    expect(cfg.calibrate).toBe(true);
    expect(cfg.initialPattern).toBe("lines");
  });

  it("activates calibration when testPattern is provided without calibrate=1", () => {
    const cfg = parseLedHardwareOverride("?testPattern=black");
    expect(cfg.calibrate).toBe(true);
    expect(cfg.initialPattern).toBe("black");
  });

  it("parses all 8 P5 calibration patterns safely", () => {
    for (const p of ["white", "black", "red", "green", "blue", "lines", "grid", "type"] as const) {
      expect(parseCalibrationPattern(p)).toBe(p);
    }
    expect(parseCalibrationPattern("unknown")).toBe("grid");
  });
});
