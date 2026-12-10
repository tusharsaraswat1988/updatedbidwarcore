import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { DisplayTheme } from "@/lib/display-theme";
import { displayThemeToPickerState, resolveStageTheme } from "@/lib/led-stage-theme";
import {
  THEME_PRESETS,
  type LedDesignSystemId,
  type Theme,
  type ThemeId,
} from "./themes";

type ThemeCtx = {
  theme: Theme;
  designSystem: LedDesignSystemId;
  setDesignSystem: (ds: LedDesignSystemId) => void;
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  customAccent: string;
  setCustomAccent: (hex: string) => void;
  /** Standard LED Design System colour presets. */
  presets: Theme[];
};

const Ctx = createContext<ThemeCtx | null>(null);

export function StageThemeProvider({
  initialTheme,
  children,
}: {
  initialTheme?: DisplayTheme;
  children: ReactNode;
}) {
  const seeded = displayThemeToPickerState(initialTheme);
  const [designSystem, setDesignSystem] = useState<LedDesignSystemId>(seeded.designSystem);
  const [themeId, setThemeId] = useState<ThemeId>(seeded.themeId);
  const [customAccent, setCustomAccent] = useState(seeded.customAccent);

  // External initialTheme changes (e.g. tournament LED theme or SSE settings_changed) sync to all LED displays
  useEffect(() => {
    const next = displayThemeToPickerState(initialTheme);
    setDesignSystem(next.designSystem);
    setThemeId(next.themeId);
    setCustomAccent(next.customAccent);
  }, [
    initialTheme?.id,
    initialTheme?.designSystem,
    initialTheme?.stagePreset,
    initialTheme?.accentColor,
    initialTheme?.bg,
  ]);

  const value = useMemo<ThemeCtx>(() => {
    const theme = resolveStageTheme(themeId, customAccent, designSystem);
    return {
      theme,
      designSystem,
      setDesignSystem,
      themeId,
      setThemeId,
      customAccent,
      setCustomAccent,
      presets: THEME_PRESETS,
    };
  }, [designSystem, themeId, customAccent]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStageTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStageTheme must be used inside <StageThemeProvider>");
  return v;
}
