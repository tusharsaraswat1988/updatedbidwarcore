import { describe, it, expect } from "vitest";
import { resolveTournamentFeatures } from "@workspace/platform-core";
import { DISPLAY_THEMES, IPL_STYLE_DISPLAY_THEME } from "@/lib/display-theme";
import {
  resolveTournamentLedTheme,
  displayThemeToPickerState,
  resolveStageTheme,
} from "@/lib/led-stage-theme";
import { IPL_STYLE_THEME, THEME_PRESETS, getThemeById } from "../v1/themes";
import { formatLedDateDDMMYYYY } from "@/lib/led-view/format-led-date";

describe("LED Design System Separation: Standard vs IPL Style", () => {
  it("keeps Standard as the default design system and preserves all 5 Standard colour variations", () => {
    const defaultFeatures = resolveTournamentFeatures(null);
    expect(defaultFeatures.ledDesignSystem).toBe("standard");
    expect(defaultFeatures.ledTheme).toBe("stadium-gold");
    expect(defaultFeatures.obsTheme).toBe("premium-dark");

    const standardPalettes = [
      { id: "stadium-gold", preset: "gold" },
      { id: "royal-sapphire", preset: "sapphire" },
      { id: "emerald-cup", preset: "emerald" },
      { id: "crimson-final", preset: "crimson" },
    ] as const;

    for (const p of standardPalettes) {
      // Legacy saved tournament without ledDesignSystem must resolve to Standard + its palette
      const features = resolveTournamentFeatures({ ledTheme: p.id });
      expect(features.ledDesignSystem).toBe("standard");
      expect(features.ledTheme).toBe(p.id);

      const resolvedDisplay = resolveTournamentLedTheme({ featuresJson: { ledTheme: p.id } });
      expect(resolvedDisplay.id).toBe(p.id);
      expect(resolvedDisplay.designSystem).toBe("standard");

      const pickerState = displayThemeToPickerState(resolvedDisplay);
      expect(pickerState.designSystem).toBe("standard");
      expect(pickerState.themeId).toBe(p.preset);

      const stageTheme = resolveStageTheme(
        pickerState.themeId,
        pickerState.customAccent,
        pickerState.designSystem,
      );
      expect(stageTheme.designSystem).toBe("standard");
      expect(stageTheme.id).toBe(p.preset);
      expect(stageTheme.vars["--led-pattern-image"]).toBeUndefined();
    }

    // Standard + Custom Accent
    const customResolved = resolveTournamentLedTheme({
      featuresJson: { ledTheme: "custom", ledCustomAccent: "#00E5FF" },
    });
    expect(customResolved.designSystem).toBe("standard");
    expect(customResolved.accentColor).toBe("#00E5FF");
    const customPicker = displayThemeToPickerState(customResolved);
    expect(customPicker.designSystem).toBe("standard");
    expect(customPicker.themeId).toBe("custom");
    const customStage = resolveStageTheme(
      customPicker.themeId,
      customPicker.customAccent,
      customPicker.designSystem,
    );
    expect(customStage.designSystem).toBe("standard");
    expect(customStage.vars["--accent"]).toBe("#00E5FF");
    expect(customStage.vars["--led-pattern-image"]).toBeUndefined();
  });

  it("treats IPL Style as an independent design system, never overridden by Standard palette", () => {
    const resolved = resolveTournamentFeatures({
      ledDesignSystem: "ipl-style",
      ledTheme: "crimson-final",
      ledCustomAccent: "#FF0000",
    });
    expect(resolved.ledDesignSystem).toBe("ipl-style");
    expect(resolved.obsTheme).toBe("premium-dark");

    const resolvedDisplay = resolveTournamentLedTheme({
      featuresJson: {
        ledDesignSystem: "ipl-style",
        ledTheme: "crimson-final",
        ledCustomAccent: "#FF0000",
      },
    });
    expect(resolvedDisplay).toEqual(IPL_STYLE_DISPLAY_THEME);
    expect(resolvedDisplay.designSystem).toBe("ipl-style");

    const pickerState = displayThemeToPickerState(resolvedDisplay);
    expect(pickerState.designSystem).toBe("ipl-style");

    const stageTheme = resolveStageTheme(
      pickerState.themeId,
      pickerState.customAccent,
      pickerState.designSystem,
    );
    expect(stageTheme).toEqual(IPL_STYLE_THEME);
    expect(stageTheme.designSystem).toBe("ipl-style");
    expect(stageTheme.vars["--stage-bg"]).toBe("#0B0A2B");
    expect(stageTheme.vars["--stage-surface"]).toBe("#131247");
    expect(stageTheme.vars["--accent"]).toBe("#A3E635");
    expect(stageTheme.vars["--led-pattern-image"]).toContain("bidwar-broadcast-texture-c.svg");
  });

  it("normalizes legacy Phase 1 ledTheme='ipl-style' safely to ledDesignSystem='ipl-style'", () => {
    const features = resolveTournamentFeatures({ ledTheme: "ipl-style" });
    expect(features.ledDesignSystem).toBe("ipl-style");
    expect(features.ledTheme).toBe("stadium-gold");

    const resolvedDisplay = resolveTournamentLedTheme({
      featuresJson: { ledTheme: "ipl-style" },
    });
    expect(resolvedDisplay.id).toBe("ipl-style");
    expect(resolvedDisplay.designSystem).toBe("ipl-style");
  });

  it("excludes IPL Style from Standard THEME_PRESETS and DISPLAY_THEMES", () => {
    expect(THEME_PRESETS.map((t) => t.id)).toEqual(["gold", "sapphire", "emerald", "crimson"]);
    expect("ipl-style" in DISPLAY_THEMES).toBe(false);
    expect(getThemeById("ipl-style")).toEqual(IPL_STYLE_THEME);
  });

  it("formats tournament dates as DD-MM-YYYY without timezone shifts", () => {
    expect(formatLedDateDDMMYYYY("2026-11-29")).toBe("29-11-2026");
    expect(formatLedDateDDMMYYYY("2026-12-10T18:30:00Z")).toBe("10-12-2026");
    expect(formatLedDateDDMMYYYY("29-11-2026")).toBe("29-11-2026");
    expect(formatLedDateDDMMYYYY("29/11/2026")).toBe("29-11-2026");
    expect(formatLedDateDDMMYYYY(null)).toBe("");
  });
});
