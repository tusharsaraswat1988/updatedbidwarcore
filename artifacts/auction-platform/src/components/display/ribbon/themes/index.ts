import type { RibbonThemeDefinition, RibbonThemeId } from "../types";
import { IPL_RIBBON_THEME } from "./ipl-ribbon-theme";

const RIBBON_THEMES: Record<RibbonThemeId, RibbonThemeDefinition> = {
  "ipl-style": IPL_RIBBON_THEME,
};

export const DEFAULT_RIBBON_THEME_ID: RibbonThemeId = "ipl-style";

export function getRibbonTheme(id?: string | null): RibbonThemeDefinition {
  if (id && id in RIBBON_THEMES) {
    return RIBBON_THEMES[id as RibbonThemeId];
  }
  return RIBBON_THEMES[DEFAULT_RIBBON_THEME_ID];
}

export function listRibbonThemes(): RibbonThemeDefinition[] {
  return Object.values(RIBBON_THEMES);
}
