import type { RibbonThemeDefinition } from "../types";

/**
 * Initial Ribbon Theme: IPL Style — BIDWAR Ribbon Theme
 *
 * Original BIDWAR broadcast interpretation inspired by premier cricket league
 * production quality. Derives its deep indigo / obsidian surface language,
 * metallic silver framing, lime/gold high-impact accents, and matte-embossed
 * Broadcast Texture C from the existing BIDWAR IPL Style LED tokens without
 * modifying or coupling to the Main LED / Side LED / OBS theme selectors.
 */
export const IPL_RIBBON_THEME: RibbonThemeDefinition = {
  id: "ipl-style",
  name: "IPL Style — BIDWAR Ribbon",
  description: "Deep stadium indigo, championship gold, electric blue sweeps, and bold condensed broadcast typography.",
  cssClassName: "bw-ribbon-theme-ipl",
  vars: {
    "--rb-bg-deep": "#050719",
    "--rb-bg-base": "#0A0E2E",
    "--rb-bg-mid": "#131954",
    "--rb-bg-elevated": "#1B236E",
    "--rb-accent-gold": "#F5C542",
    "--rb-accent-gold-bright": "#FFE28A",
    "--rb-accent-gold-glow": "rgba(245, 197, 66, 0.42)",
    "--rb-accent-lime": "#A3E635",
    "--rb-accent-electric": "#38BDF8",
    "--rb-accent-blue": "#2563EB",
    "--rb-accent-orange": "#F97316",
    "--rb-text-primary": "#F8FAFC",
    "--rb-text-secondary": "#CBD5E1",
    "--rb-text-muted": "#94A3B8",
    "--rb-text-on-gold": "#07091E",
    "--rb-sold-bg": "#04261B",
    "--rb-sold-accent": "#22C55E",
    "--rb-sold-gold": "#FFD700",
    "--rb-unsold-bg": "#2B080D",
    "--rb-unsold-accent": "#EF4444",
    "--rb-deferred-bg": "#261A05",
    "--rb-deferred-accent": "#F59E0B",
    "--rb-border-silver": "rgba(226, 232, 240, 0.55)",
    "--rb-border-electric": "rgba(56, 189, 248, 0.52)",
    "--rb-font-display": '"Barlow Condensed", "Bebas Neue", system-ui, sans-serif',
    "--rb-font-label": '"Space Grotesk", "Inter", system-ui, sans-serif',
    "--rb-font-num": '"Barlow Condensed", "JetBrains Mono", system-ui, sans-serif',
    "--rb-pattern-image": 'url("/assets/broadcast/bidwar-broadcast-texture-c.svg")',
  },
};
