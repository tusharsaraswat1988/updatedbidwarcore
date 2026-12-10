/**
 * Theme presets for the LED stage.
 *
 * Themes apply via CSS custom properties on the AuctionStage root. Components
 * read tokens via `var(--accent)` etc. — never hardcoded colors.
 */

export type LedDesignSystemId = "standard" | "ipl-style";

export type ThemeId = "gold" | "sapphire" | "emerald" | "crimson" | "ipl-style" | "custom";

export type ThemeVars = {
  "--accent": string;
  "--accent-strong": string;
  "--accent-glow": string;
  "--accent-on": string;
  "--stage-bg": string;
  "--stage-surface": string;
  "--stage-text": string;
  "--led-brand-primary"?: string;
  "--led-brand-secondary"?: string;
  "--led-brand-highlight"?: string;
  "--led-brand-decorative"?: string;
  "--led-surface-canvas"?: string;
  "--led-surface-base"?: string;
  "--led-surface-elevated"?: string;
  "--led-surface-inset"?: string;
  "--led-surface-hero"?: string;
  "--led-text-primary"?: string;
  "--led-text-secondary"?: string;
  "--led-text-muted"?: string;
  "--led-text-disabled"?: string;
  "--led-border-subtle"?: string;
  "--led-border-default"?: string;
  "--led-border-strong"?: string;
  "--led-frame-gradient"?: string;
  "--led-frame-inner"?: string;
  "--led-semantic-live"?: string;
  "--led-semantic-success"?: string;
  "--led-semantic-danger"?: string;
  "--led-semantic-warning"?: string;
  "--led-semantic-info"?: string;
  "--led-semantic-neutral"?: string;
  "--led-pattern-image"?: string;
  "--led-pattern-size"?: string;
  "--led-pattern-opacity"?: string;
  "--led-font-display"?: string;
};

export type Theme = {
  id: ThemeId;
  designSystem: LedDesignSystemId;
  name: string;
  /** CSS values for the stage root inline style */
  vars: ThemeVars;
};

/** Standard LED Design System colour presets (excludes IPL Style, which is a separate design system). */
export const THEME_PRESETS: Theme[] = [
  {
    id: "gold",
    designSystem: "standard",
    name: "Stadium Gold",
    vars: {
      "--accent": "#FFD700",
      "--accent-strong": "#FFD700",
      "--accent-glow": "rgba(255, 215, 0, 0.35)",
      "--accent-on": "#0c0c10",
      "--stage-bg": "#050507",
      "--stage-surface": "#0c0c10",
      "--stage-text": "#ffffff",
    },
  },
  {
    id: "sapphire",
    designSystem: "standard",
    name: "Royal Sapphire",
    vars: {
      "--accent": "#5B8DEF",
      "--accent-strong": "#7AA8FF",
      "--accent-glow": "rgba(91, 141, 239, 0.35)",
      "--accent-on": "#0a0f1f",
      "--stage-bg": "#06080F",
      "--stage-surface": "#0F1422",
      "--stage-text": "#ffffff",
    },
  },
  {
    id: "emerald",
    designSystem: "standard",
    name: "Emerald Cup",
    vars: {
      "--accent": "#34D399",
      "--accent-strong": "#5EEAB0",
      "--accent-glow": "rgba(52, 211, 153, 0.35)",
      "--accent-on": "#04140E",
      "--stage-bg": "#06100C",
      "--stage-surface": "#0E1A14",
      "--stage-text": "#ffffff",
    },
  },
  {
    id: "crimson",
    designSystem: "standard",
    name: "Crimson Final",
    vars: {
      "--accent": "#EF4444",
      "--accent-strong": "#FB7373",
      "--accent-glow": "rgba(239, 68, 68, 0.35)",
      "--accent-on": "#14040A",
      "--stage-bg": "#0A0608",
      "--stage-surface": "#160C10",
      "--stage-text": "#ffffff",
    },
  },
];

/** Independent IPL Style LED Design System tokens (not a Standard colour variation). */
export const IPL_STYLE_THEME: Theme = {
  id: "ipl-style",
  designSystem: "ipl-style",
  name: "IPL Style",
  vars: {
    "--accent": "#A3E635",
    "--accent-strong": "#BEF264",
    "--accent-glow": "rgba(163, 230, 53, 0.35)",
    "--accent-on": "#040B1A",
    "--stage-bg": "#050C24",
    "--stage-surface": "#0B173D",
    "--stage-text": "#F8FAFC",
    "--led-brand-primary": "#0B2A6F",
    "--led-brand-secondary": "#1D4ED8",
    "--led-brand-highlight": "#A3E635",
    "--led-brand-decorative": "#F97316",
    "--led-surface-canvas": "#050C24",
    "--led-surface-base": "#081433",
    "--led-surface-elevated": "#0F214D",
    "--led-surface-inset": "#04091B",
    "--led-surface-hero":
      "radial-gradient(ellipse 80% 60% at 50% 35%, rgba(29, 78, 216, 0.36) 0%, rgba(11, 23, 61, 0.85) 55%, #050C24 100%)",
    "--led-text-primary": "#F8FAFC",
    "--led-text-secondary": "#CBD5E1",
    "--led-text-muted": "#94A3B8",
    "--led-text-disabled": "#475569",
    "--led-border-subtle": "rgba(148, 163, 184, 0.24)",
    "--led-border-default": "rgba(59, 130, 246, 0.48)",
    "--led-border-strong": "rgba(203, 213, 225, 0.68)",
    "--led-frame-gradient":
      "linear-gradient(135deg, rgba(226, 232, 240, 0.72) 0%, rgba(59, 130, 246, 0.68) 52%, rgba(148, 163, 184, 0.55) 100%)",
    "--led-frame-inner": "rgba(11, 23, 61, 0.92)",
    "--led-semantic-live": "#EF4444",
    "--led-semantic-success": "#22C55E",
    "--led-semantic-danger": "#EF4444",
    "--led-semantic-warning": "#F59E0B",
    "--led-semantic-info": "#38BDF8",
    "--led-semantic-neutral": "#64748B",
    "--led-pattern-image": 'url("/assets/broadcast/bidwar-broadcast-texture-c.svg")',
    "--led-pattern-size": "240px 240px",
    "--led-pattern-opacity": "1",
    "--led-font-display": '"Barlow Condensed", "Bebas Neue", system-ui, sans-serif',
  },
};

export function getThemeById(id: ThemeId): Theme {
  if (id === "ipl-style") return IPL_STYLE_THEME;
  return THEME_PRESETS.find((t) => t.id === id) ?? THEME_PRESETS[0];
}

/** Build a custom Standard theme from an accent hex + (optional) bg hex. */
export function buildCustomTheme(accent: string, stageBg = "#070708"): Theme {
  return {
    id: "custom",
    designSystem: "standard",
    name: "Custom",
    vars: {
      "--accent": accent,
      "--accent-strong": accent,
      "--accent-glow": `${accent}59`, // ~35% alpha
      "--accent-on": "#0a0a0a",
      "--stage-bg": stageBg,
      "--stage-surface": "#101013",
      "--stage-text": "#ffffff",
    },
  };
}
