import { resolveTournamentFeatures } from "@workspace/platform-core";
import {
  IPL_STYLE_DISPLAY_THEME,
  getDisplayTheme,
  getDisplayThemeFromPresentationPaint,
  type DisplayTheme,
} from "@/lib/display-theme";
import { displayThemeToStagePreset } from "@/lib/display-theme";
import {
  IPL_STYLE_THEME,
  buildCustomTheme,
  getThemeById,
  type LedDesignSystemId,
  type Theme,
  type ThemeId,
} from "@/components/display/v1/themes";

type TournamentThemeSource = {
  features?: {
    ledDesignSystem?: string | null;
    ledTheme?: string | null;
    ledCustomAccent?: string | null;
  } | null;
  featuresJson?: {
    ledDesignSystem?: string | null;
    ledTheme?: string | null;
    ledCustomAccent?: string | null;
  } | null;
} | null | undefined;

/**
 * Resolve the unified tournament LED theme across Main Live LED, Side LED Player,
 * and Side LED Sponsor displays so all three LED screens never drift.
 *
 * Separates LED Design System (`standard` vs `ipl-style`) from Standard colour
 * variations (`stadium-gold`, `royal-sapphire`, `emerald-cup`, `crimson-final`, `custom`).
 */
export function resolveTournamentLedTheme(
  tournament: TournamentThemeSource,
  explicitTheme?: DisplayTheme,
): DisplayTheme {
  if (explicitTheme) return explicitTheme;
  const rawFeatures = tournament?.features ?? tournament?.featuresJson;
  if (!rawFeatures) {
    return getDisplayThemeFromPresentationPaint(undefined);
  }

  const features = resolveTournamentFeatures(rawFeatures);
  if (features.ledDesignSystem === "ipl-style") {
    return IPL_STYLE_DISPLAY_THEME;
  }

  const ledTheme = features.ledTheme;
  const customAccent = features.ledCustomAccent;

  if (ledTheme === "custom" && customAccent && /^#[0-9a-fA-F]{6}$/.test(customAccent)) {
    const base = getDisplayTheme("stadium-gold");
    return {
      ...base,
      designSystem: "standard",
      label: "Custom",
      dot: customAccent,
      accentColor: customAccent,
      stagePreset: "custom",
    };
  }

  if (ledTheme && ledTheme !== "custom") {
    return {
      ...getDisplayTheme(ledTheme),
      designSystem: "standard",
    };
  }

  return getDisplayThemeFromPresentationPaint(undefined);
}

export function displayThemeToPickerState(theme: DisplayTheme | undefined): {
  designSystem: LedDesignSystemId;
  themeId: ThemeId;
  customAccent: string;
} {
  const t = theme ?? {
    id: "stadium-gold" as const,
    designSystem: "standard" as const,
    label: "Stadium Gold",
    dot: "#FFD700",
    bg: "#050507",
    secondaryGlow: null,
    accentColor: "#FFD700",
    stagePreset: "gold" as const,
  };

  if (t.designSystem === "ipl-style" || t.id === "ipl-style" || t.stagePreset === "ipl-style") {
    return {
      designSystem: "ipl-style",
      themeId: "gold",
      customAccent: "#FFD700",
    };
  }

  const preset = displayThemeToStagePreset(t);
  if (preset === "custom") {
    return { designSystem: "standard", themeId: "custom", customAccent: t.accentColor };
  }
  return { designSystem: "standard", themeId: preset, customAccent: t.accentColor };
}

/** Resolve active stage Theme object from design system + Standard picker state */
export function resolveStageTheme(
  themeId: ThemeId,
  customAccent: string,
  designSystem: LedDesignSystemId = "standard",
): Theme {
  if (designSystem === "ipl-style" || themeId === "ipl-style") {
    return IPL_STYLE_THEME;
  }
  if (themeId === "custom") {
    return buildCustomTheme(customAccent);
  }
  return getThemeById(themeId);
}

/** @deprecated use resolveStageTheme via picker state */
export function displayThemeToStageTheme(theme: DisplayTheme): Theme {
  const { designSystem, themeId, customAccent } = displayThemeToPickerState(theme);
  return resolveStageTheme(themeId, customAccent, designSystem);
}
