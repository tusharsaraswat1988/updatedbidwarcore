import type { CSSProperties } from "react";
import { SponsorPriorityType } from "@/lib/sponsor-logo";

export type SponsorBroadcastTier = "title" | "co_sponsor" | "normal";

const TITLE_GOLD = "#F7DF8A";
const TITLE_GOLD_MUTED = "rgba(247, 223, 138, 0.72)";
const CO_SILVER = "rgba(232, 238, 248, 0.96)";
const CO_SILVER_MUTED = "rgba(180, 200, 220, 0.7)";

export function sponsorBroadcastTier(priorityType: SponsorPriorityType): SponsorBroadcastTier {
  if (priorityType === SponsorPriorityType.TITLE) return "title";
  if (priorityType === SponsorPriorityType.CO_SPONSOR) return "co_sponsor";
  return "normal";
}

export function getSponsorLogoFilter(tier: SponsorBroadcastTier): string {
  switch (tier) {
    case "title":
      return "drop-shadow(0 0 16px rgba(247, 223, 138, 0.7)) drop-shadow(0 4px 14px rgba(0,0,0,0.55))";
    case "co_sponsor":
      return "drop-shadow(0 0 10px rgba(180, 200, 220, 0.45)) drop-shadow(0 2px 10px rgba(0,0,0,0.55))";
    default:
      return "drop-shadow(0 2px 10px rgba(0,0,0,0.55))";
  }
}

export function getSponsorTickerNameStyle(
  tier: SponsorBroadcastTier,
  overlay: boolean,
): CSSProperties {
  const baseFontSize = overlay ? 18 : 16;

  switch (tier) {
    case "title":
      return {
        color: TITLE_GOLD,
        fontWeight: 900,
        fontSize: baseFontSize + 4,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        textShadow: "0 1px 3px rgba(0,0,0,0.85)",
      };
    case "co_sponsor":
      return {
        color: CO_SILVER,
        fontWeight: 800,
        fontSize: baseFontSize + 2,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        textShadow: "0 1px 3px rgba(0,0,0,0.75)",
      };
    default:
      return {
        color: "rgba(255,255,255,0.95)",
        fontWeight: 700,
        fontSize: baseFontSize,
        letterSpacing: "0.05em",
      };
  }
}

export function getSponsorTickerTypeStyle(
  tier: SponsorBroadcastTier,
  overlay: boolean,
): CSSProperties {
  const baseFontSize = overlay ? 13 : 12;

  switch (tier) {
    case "title":
      return {
        color: TITLE_GOLD_MUTED,
        fontWeight: 700,
        fontSize: baseFontSize + 1,
        letterSpacing: "0.07em",
        textTransform: "uppercase",
        textShadow: "0 1px 2px rgba(0,0,0,0.8)",
      };
    case "co_sponsor":
      return {
        color: CO_SILVER_MUTED,
        fontWeight: 700,
        fontSize: baseFontSize,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        textShadow: "0 1px 2px rgba(0,0,0,0.8)",
      };
    default:
      return {
        color: "rgba(255,255,255,0.7)",
        fontWeight: 600,
        fontSize: baseFontSize,
        letterSpacing: "0.05em",
        textTransform: "none",
      };
  }
}

export function getSponsorCaptionNameStyle(
  tier: SponsorBroadcastTier,
  overlay: boolean,
): CSSProperties {
  const fontSize = overlay ? 11 : 13;

  switch (tier) {
    case "title":
      return {
        fontSize: fontSize + 2,
        fontWeight: 800,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: TITLE_GOLD,
        textShadow:
          "0 0 12px rgba(247, 223, 138, 0.55), 0 1px 6px rgba(0,0,0,0.65)",
      };
    case "co_sponsor":
      return {
        fontSize: fontSize + 1,
        fontWeight: 800,
        letterSpacing: "0.09em",
        textTransform: "uppercase",
        color: CO_SILVER,
        textShadow: "0 0 8px rgba(180, 200, 220, 0.35), 0 1px 6px rgba(0,0,0,0.65)",
      };
    default:
      return {
        fontSize,
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        color: "rgba(255,255,255,0.92)",
        textShadow: "0 1px 6px rgba(0,0,0,0.65)",
      };
  }
}

/** LED chyron strip — elevated pill treatment for title / co-sponsor tiers. */
export function getSponsorChyronItemStyle(tier: SponsorBroadcastTier): CSSProperties {
  switch (tier) {
    case "title":
      return {
        background: "rgba(247, 223, 138, 0.14)",
        border: "1.5px solid rgba(247, 223, 138, 0.65)",
        borderRadius: 8,
        padding: "5px 14px",
        boxShadow: "0 2px 12px rgba(247, 223, 138, 0.18)",
      };
    case "co_sponsor":
      return {
        background: "rgba(255, 255, 255, 0.08)",
        border: "1.5px solid rgba(226, 232, 240, 0.42)",
        borderRadius: 8,
        padding: "5px 14px",
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.4)",
      };
    default:
      return {
        background: "rgba(15, 35, 78, 0.55)",
        border: "1px solid rgba(148, 163, 184, 0.24)",
        borderRadius: 8,
        padding: "5px 14px",
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.35)",
      };
  }
}

export function getSponsorChyronNameStyle(tier: SponsorBroadcastTier): CSSProperties {
  const fullName: CSSProperties = {
    whiteSpace: "nowrap",
    overflow: "visible",
    textOverflow: "clip",
    maxWidth: "none",
    fontFamily: "'Barlow Condensed', sans-serif",
    wordSpacing: "0.22em",
  };
  switch (tier) {
    case "title":
      return {
        ...fullName,
        color: "#FFF3C4",
        fontSize: "clamp(1.2rem, 1.6cqw, 1.7rem)",
        fontWeight: 800,
        letterSpacing: "0.04em",
        textShadow: "0 1px 4px rgba(0,0,0,0.95)",
      };
    case "co_sponsor":
      return {
        ...fullName,
        color: "#FFFFFF",
        fontSize: "clamp(1.1rem, 1.45cqw, 1.55rem)",
        fontWeight: 800,
        letterSpacing: "0.04em",
        textShadow: "0 1px 2px rgba(0,0,0,0.9)",
      };
    default:
      return {
        ...fullName,
        color: "#FFFFFF",
        fontSize: "clamp(1.05rem, 1.35cqw, 1.45rem)",
        fontWeight: 800,
        letterSpacing: "0.04em",
        textShadow: "0 1px 2px rgba(0,0,0,0.85)",
      };
  }
}

export function getSponsorChyronTypeStyle(tier: SponsorBroadcastTier): CSSProperties {
  const baseType: CSSProperties = {
    fontFamily: "'Space Grotesk', sans-serif",
    wordSpacing: "0.15em",
  };
  switch (tier) {
    case "title":
      return {
        ...baseType,
        color: "#F7DF8A",
        fontSize: "clamp(0.76rem, 0.94cqw, 1rem)",
        letterSpacing: "0.08em",
        fontWeight: 700,
        textShadow: "0 1px 2px rgba(0,0,0,0.85)",
      };
    case "co_sponsor":
      return {
        ...baseType,
        color: "rgba(255, 255, 255, 0.85)",
        fontSize: "clamp(0.72rem, 0.88cqw, 0.94rem)",
        letterSpacing: "0.07em",
        fontWeight: 700,
        textShadow: "0 1px 2px rgba(0,0,0,0.8)",
      };
    default:
      return {
        ...baseType,
        color: "rgba(255, 255, 255, 0.72)",
        fontSize: "clamp(0.7rem, 0.84cqw, 0.9rem)",
        letterSpacing: "0.07em",
        fontWeight: 600,
        textShadow: "0 1px 2px rgba(0,0,0,0.8)",
      };
  }
}

export function getSponsorChyronLogoStyle(tier: SponsorBroadcastTier): CSSProperties {
  const base: CSSProperties = {
    height: "82%",
    maxHeight: tier === "title" ? 42 : 38,
    width: "auto",
    objectFit: "contain",
    borderRadius: 6,
    padding: "3px 8px",
    backgroundColor: "#FFFFFF",
    boxShadow: "0 1px 4px rgba(0,0,0,0.3)",
  };

  switch (tier) {
    case "title":
      return {
        ...base,
        border: "1.5px solid rgba(245, 197, 24, 0.6)",
      };
    case "co_sponsor":
      return {
        ...base,
        border: "1.5px solid rgba(220, 230, 245, 0.4)",
      };
    default:
      return base;
  }
}

export function getSponsorCaptionTypeStyle(
  tier: SponsorBroadcastTier,
  overlay: boolean,
): CSSProperties {
  const fontSize = overlay ? 10 : 11;

  switch (tier) {
    case "title":
      return {
        fontSize: fontSize + 1,
        fontWeight: 700,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color: TITLE_GOLD_MUTED,
        textShadow: "0 0 6px rgba(247, 223, 138, 0.3)",
      };
    case "co_sponsor":
      return {
        fontSize,
        fontWeight: 700,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        color: CO_SILVER_MUTED,
        textShadow: "0 0 4px rgba(180, 200, 220, 0.25)",
      };
    default:
      return {
        fontSize,
        fontWeight: 600,
        letterSpacing: overlay ? "0.12em" : "0.14em",
        textTransform: "uppercase",
        color: "rgba(255,255,255,0.65)",
        textShadow: "0 1px 6px rgba(0,0,0,0.65)",
      };
  }
}

/** Side LED canvas (1080×1920) — tier-specific broadcast treatment. */
export function getSideLedKickerText(tier: SponsorBroadcastTier): string {
  switch (tier) {
    case "title":
      return "Title Sponsor";
    case "co_sponsor":
      return "Co-Presented By";
    default:
      return "Official Partner";
  }
}

/** Avoids duplicating "Title Sponsor" in both the eyebrow and nameplate. */
export function getSideLedBadgeLabel(rawType: string, tier: SponsorBroadcastTier): string {
  const cleaned = rawType.trim();
  if (!cleaned) {
    if (tier === "title") return "Official Title Partner";
    if (tier === "co_sponsor") return "Co-Sponsor";
    return "Tournament Partner";
  }
  if (tier === "title" && /^title\s*sponsor$/i.test(cleaned)) {
    return "Official Title Partner";
  }
  if (tier === "co_sponsor" && /^co[\s-]*presented\s*by$/i.test(cleaned)) {
    return "Co-Sponsor";
  }
  return cleaned;
}

export type SideLedTierPalette = {
  accentHex: string;
  accentMuted: string;
  bevelGradient: string;
  innerStageBg: string;
  nameGradient: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  dotColor: string;
};

export function getSideLedTierPalette(tier: SponsorBroadcastTier): SideLedTierPalette {
  switch (tier) {
    case "title":
      return {
        accentHex: "#F5D77F",
        accentMuted: "rgba(245, 215, 127, 0.78)",
        bevelGradient:
          "linear-gradient(135deg, #FFF5CF 0%, #E5B94B 32%, #8F6815 55%, #F6DC8D 82%, #B88B28 100%)",
        innerStageBg:
          "radial-gradient(ellipse 85% 75% at 50% 44%, rgba(28, 36, 58, 0.96) 0%, rgba(10, 14, 26, 0.98) 70%, #070A14 100%)",
        nameGradient:
          "linear-gradient(180deg, #FFFFFF 0%, #FFF3C4 52%, #DFB54B 100%)",
        badgeBg:
          "linear-gradient(135deg, rgba(229, 185, 75, 0.24) 0%, rgba(20, 26, 44, 0.92) 100%)",
        badgeBorder: "rgba(245, 215, 127, 0.75)",
        badgeText: "#FFF3C4",
        dotColor: "#F5D77F",
      };
    case "co_sponsor":
      return {
        accentHex: "#E2E8F0",
        accentMuted: "rgba(203, 213, 225, 0.78)",
        bevelGradient:
          "linear-gradient(135deg, #FFFFFF 0%, #CBD5E1 34%, #64748B 58%, #F1F5F9 84%, #94A3B8 100%)",
        innerStageBg:
          "radial-gradient(ellipse 85% 75% at 50% 44%, rgba(24, 34, 54, 0.96) 0%, rgba(10, 14, 26, 0.98) 70%, #070A14 100%)",
        nameGradient:
          "linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 65%, #94A3B8 100%)",
        badgeBg:
          "linear-gradient(135deg, rgba(148, 163, 184, 0.22) 0%, rgba(17, 24, 39, 0.92) 100%)",
        badgeBorder: "rgba(203, 213, 225, 0.65)",
        badgeText: "#F1F5F9",
        dotColor: "#CBD5E1",
      };
    default:
      return {
        accentHex: "var(--accent, #F5D77F)",
        accentMuted: "color-mix(in srgb, var(--accent, #F5D77F) 72%, white)",
        bevelGradient:
          "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F5D77F) 85%, white) 0%, var(--accent, #D4AF37) 42%, rgba(255,255,255,0.35) 68%, var(--accent, #D4AF37) 100%)",
        innerStageBg:
          "radial-gradient(ellipse 85% 75% at 50% 44%, rgba(22, 30, 50, 0.96) 0%, rgba(9, 13, 24, 0.98) 70%, #060912 100%)",
        nameGradient:
          "linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 72%, #CBD5E1 100%)",
        badgeBg:
          "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F5D77F) 20%, transparent) 0%, rgba(15, 22, 38, 0.94) 100%)",
        badgeBorder: "color-mix(in srgb, var(--accent, #F5D77F) 65%, transparent)",
        badgeText: "#FFFFFF",
        dotColor: "var(--accent, #F5D77F)",
      };
  }
}

export function getSideLedKickerStyle(tier: SponsorBroadcastTier): CSSProperties {
  const palette = getSideLedTierPalette(tier);
  return {
    color: palette.accentHex,
    letterSpacing: tier === "title" ? "0.24em" : "0.2em",
    fontWeight: 800,
    textTransform: "uppercase",
    textShadow: "0 2px 10px rgba(0,0,0,0.85)",
  };
}

export function getSideLedLogoFrameStyle(tier: SponsorBroadcastTier): CSSProperties {
  switch (tier) {
    case "title":
      return {
        border: "1px solid rgba(245, 215, 127, 0.55)",
        background: "#FFFFFF",
        boxShadow: "0 18px 44px rgba(0, 0, 0, 0.55)",
      };
    case "co_sponsor":
      return {
        border: "1px solid rgba(203, 213, 225, 0.5)",
        background: "#FFFFFF",
        boxShadow: "0 18px 44px rgba(0, 0, 0, 0.55)",
      };
    default:
      return {
        border: "1px solid rgba(255, 255, 255, 0.25)",
        background: "#FFFFFF",
        boxShadow: "0 16px 40px rgba(0, 0, 0, 0.5)",
      };
  }
}

export function getSideLedNameStyle(tier: SponsorBroadcastTier): CSSProperties {
  const palette = getSideLedTierPalette(tier);
  return {
    color: tier === "title" ? "#FFF3C4" : "#FFFFFF",
    backgroundImage: palette.nameGradient,
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
    fontWeight: 800,
    filter: "drop-shadow(0 4px 14px rgba(0, 0, 0, 0.85))",
  };
}

export function getSideLedNameSize(baseSize: number, tier: SponsorBroadcastTier): number {
  switch (tier) {
    case "title":
      return Math.round(baseSize * 1.06);
    case "co_sponsor":
      return Math.round(baseSize * 1.02);
    default:
      return baseSize;
  }
}

export function getSideLedCategoryStyle(tier: SponsorBroadcastTier): CSSProperties {
  const palette = getSideLedTierPalette(tier);
  return {
    color: palette.accentMuted,
  };
}

export function getSideLedCategoryBadgeStyle(tier: SponsorBroadcastTier): CSSProperties {
  const palette = getSideLedTierPalette(tier);
  return {
    color: palette.badgeText,
    background: palette.badgeBg,
    border: `1.5px solid ${palette.badgeBorder}`,
    boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
    textShadow: "0 2px 6px rgba(0, 0, 0, 0.8)",
  };
}

export function getSideLedGlowClass(tier: SponsorBroadcastTier): string {
  switch (tier) {
    case "title":
      return "side-sponsor-glow--title";
    case "co_sponsor":
      return "side-sponsor-glow--co";
    default:
      return "side-sponsor-glow--normal";
  }
}
