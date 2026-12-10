import { getDisplayTheme, getDisplayThemeFromPresentationPaint, type DisplayTheme } from "@/lib/display-theme";
import { displayThemeToStagePreset } from "@/lib/display-theme";
import {
  buildCustomTheme,
  getThemeById,
  type Theme,
  type ThemeId,
} from "@/components/display/v1/themes";

type TournamentThemeSource = {
  features?: {
    ledTheme?: string | null;
    ledCustomAccent?: string | null;
  } | null;
  featuresJson?: {
    ledTheme?: string | null;
    ledCustomAccent?: string | null;
  } | null;
} | null | undefined;

/**
 * Resolve the unified tournament LED theme across Main Live LED, Side LED Player,
 * and Side LED Sponsor displays so all three LED screens never drift.
 */
export function resolveTournamentLedTheme(
  tournament: TournamentThemeSource,
  explicitTheme?: DisplayTheme,
): DisplayTheme {
  if (explicitTheme) return explicitTheme;
  const features = tournament?.features ?? tournament?.featuresJson;
  const ledTheme = features?.ledTheme;
  const customAccent = features?.ledCustomAccent;

  if (ledTheme === "custom" && customAccent && /^#[0-9a-fA-F]{6}$/.test(customAccent)) {
    const base = getDisplayTheme("stadium-gold");
    return {
      ...base,
      label: "Custom",
      dot: customAccent,
      accentColor: customAccent,
      stagePreset: "custom",
    };
  }

  if (ledTheme && ledTheme !== "custom") {
    return getDisplayTheme(ledTheme);
  }

  return getDisplayThemeFromPresentationPaint(undefined);
}

export function displayThemeToPickerState(theme: DisplayTheme | undefined): {
  themeId: ThemeId;
  customAccent: string;
} {
  const t = theme ?? {
    id: "stadium-gold" as const,
    label: "Stadium Gold",
    dot: "#FFD700",
    bg: "#050507",
    secondaryGlow: null,
    accentColor: "#FFD700",
    stagePreset: "gold" as const,
  };

  const preset = displayThemeToStagePreset(t);
  if (preset === "custom") {
    return { themeId: "custom", customAccent: t.accentColor };
  }
  return { themeId: preset, customAccent: t.accentColor };
}

/** Resolve active stage Theme object from picker state */
export function resolveStageTheme(themeId: ThemeId, customAccent: string): Theme {
  if (themeId === "custom") {
    return buildCustomTheme(customAccent);
  }
  return getThemeById(themeId);
}

/** @deprecated use resolveStageTheme via picker state */
export function displayThemeToStageTheme(theme: DisplayTheme): Theme {
  const { themeId, customAccent } = displayThemeToPickerState(theme);
  return resolveStageTheme(themeId, customAccent);
}
