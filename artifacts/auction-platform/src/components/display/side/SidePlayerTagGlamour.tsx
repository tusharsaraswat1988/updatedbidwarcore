import type { CSSProperties } from "react";
import type { TagTheme } from "@/lib/tag-theme";

export type SideTagGlamourPalette = {
  key: string;
  eyebrow: string;
  accentHex: string;
  bevelGradient: string;
  ribbonBg: string;
  ribbonText: string;
  nameGradient: string;
  spotlightBg: string;
  glowSoft: string;
};

const TAG_GLAMOUR_MAP: Record<string, SideTagGlamourPalette> = {
  icon: {
    key: "icon",
    eyebrow: "MARQUEE ICON",
    accentHex: "#F5D77F",
    bevelGradient:
      "linear-gradient(135deg, #FFF6D6 0%, #E7BB4C 30%, #986F14 54%, #FAE296 80%, #C3932A 100%)",
    ribbonBg: "linear-gradient(135deg, #FFF3C4 0%, #E5B94B 60%, #C69322 100%)",
    ribbonText: "#120D02",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #FFF3C4 58%, #E5B94B 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(245, 215, 127, 0.22) 0%, transparent 68%)",
    glowSoft: "rgba(245, 215, 127, 0.32)",
  },
  star_player: {
    key: "star_player",
    eyebrow: "STAR ATTRACTION",
    accentHex: "#D8B4FE",
    bevelGradient:
      "linear-gradient(135deg, #FAF5FF 0%, #C084FC 32%, #6B21A8 56%, #E9D5FF 82%, #9333EA 100%)",
    ribbonBg: "linear-gradient(135deg, #F3E8FF 0%, #A855F7 65%, #7E22CE 100%)",
    ribbonText: "#FFFFFF",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #F3E8FF 56%, #C084FC 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(192, 132, 252, 0.22) 0%, transparent 68%)",
    glowSoft: "rgba(168, 85, 247, 0.32)",
  },
  captain: {
    key: "captain",
    eyebrow: "FRANCHISE SKIPPER",
    accentHex: "#6EE7B7",
    bevelGradient:
      "linear-gradient(135deg, #ECFDF5 0%, #34D399 34%, #065F46 58%, #A7F3D0 84%, #10B981 100%)",
    ribbonBg: "linear-gradient(135deg, #6EE7B7 0%, #10B981 65%, #047857 100%)",
    ribbonText: "#031A12",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #D1FAE5 60%, #6EE7B7 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(52, 211, 153, 0.2) 0%, transparent 68%)",
    glowSoft: "rgba(52, 211, 153, 0.28)",
  },
  vice_captain: {
    key: "vice_captain",
    eyebrow: "LEADERSHIP GROUP",
    accentHex: "#67E8F9",
    bevelGradient:
      "linear-gradient(135deg, #ECFEFF 0%, #22D3EE 34%, #155E75 58%, #A5F3FC 84%, #06B6D4 100%)",
    ribbonBg: "linear-gradient(135deg, #67E8F9 0%, #06B6D4 65%, #0E7490 100%)",
    ribbonText: "#04161D",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #CFFAFE 60%, #67E8F9 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(34, 211, 238, 0.2) 0%, transparent 68%)",
    glowSoft: "rgba(6, 182, 212, 0.28)",
  },
  booster: {
    key: "booster",
    eyebrow: "IMPACT BOOSTER",
    accentHex: "#FDA4AF",
    bevelGradient:
      "linear-gradient(135deg, #FFF1F2 0%, #FB7185 34%, #881337 58%, #FECDD3 84%, #E11D48 100%)",
    ribbonBg: "linear-gradient(135deg, #FDA4AF 0%, #EF4444 65%, #B91C1C 100%)",
    ribbonText: "#FFFFFF",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #FFE4E6 60%, #FB7185 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(244, 63, 94, 0.22) 0%, transparent 68%)",
    glowSoft: "rgba(239, 68, 68, 0.28)",
  },
  owner: {
    key: "owner",
    eyebrow: "TEAM OWNER",
    accentHex: "#93C5FD",
    bevelGradient:
      "linear-gradient(135deg, #EFF6FF 0%, #60A5FA 34%, #1E3A8A 58%, #BFDBFE 84%, #2563EB 100%)",
    ribbonBg: "linear-gradient(135deg, #93C5FD 0%, #3B82F6 65%, #1D4ED8 100%)",
    ribbonText: "#FFFFFF",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #DBEAFE 60%, #93C5FD 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(59, 130, 246, 0.2) 0%, transparent 68%)",
    glowSoft: "rgba(59, 130, 246, 0.28)",
  },
  co_owner: {
    key: "co_owner",
    eyebrow: "FRANCHISE CO-OWNER",
    accentHex: "#FDBA74",
    bevelGradient:
      "linear-gradient(135deg, #FFF7ED 0%, #FB923C 34%, #9A3412 58%, #FED7AA 84%, #EA580C 100%)",
    ribbonBg: "linear-gradient(135deg, #FDBA74 0%, #F97316 65%, #C2410C 100%)",
    ribbonText: "#1A0B02",
    nameGradient: "linear-gradient(180deg, #FFFFFF 0%, #FFEDD5 60%, #FDBA74 100%)",
    spotlightBg:
      "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(249, 115, 22, 0.2) 0%, transparent 68%)",
    glowSoft: "rgba(249, 115, 22, 0.28)",
  },
};

export function resolveSideTagGlamour(
  rawTag: string | null | undefined,
  tag: TagTheme | null,
): SideTagGlamourPalette | null {
  if (!tag) return null;
  const key = (rawTag ?? "").trim().toLowerCase();
  if (TAG_GLAMOUR_MAP[key]) return TAG_GLAMOUR_MAP[key];
  return {
    key: key || "tagged",
    eyebrow: "FEATURED LOT",
    accentHex: tag.color,
    bevelGradient: `linear-gradient(135deg, #FFFFFF 0%, ${tag.color} 45%, rgba(255,255,255,0.45) 75%, ${tag.color} 100%)`,
    ribbonBg: tag.color,
    ribbonText: tag.color === "#fbbf24" ? "#111827" : "#FFFFFF",
    nameGradient: `linear-gradient(180deg, #FFFFFF 0%, ${tag.color} 100%)`,
    spotlightBg: `radial-gradient(ellipse 80% 55% at 50% 24%, ${tag.bg} 0%, transparent 68%)`,
    glowSoft: tag.glow,
  };
}

export function SideTagCrestIcon({
  tagKey,
  color,
}: {
  tagKey: string;
  color: string;
}) {
  if (tagKey === "icon") {
    return (
      <svg width="26" height="22" viewBox="0 0 28 24" fill="none" aria-hidden>
        <path
          d="M2.5 18.5L4.5 6.5L10.5 12L14 4L17.5 12L23.5 6.5L25.5 18.5H2.5Z"
          stroke={color}
          strokeWidth="2.2"
          strokeLinejoin="round"
          fill={color}
          fillOpacity="0.25"
        />
        <rect x="3" y="20.5" width="22" height="2" rx="1" fill={color} />
      </svg>
    );
  }
  if (tagKey === "star_player") {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 2L14.6 8.8L21.8 9.2L16.2 13.8L18.1 20.8L12 16.9L5.9 20.8L7.8 13.8L2.2 9.2L9.4 8.8L12 2Z"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={color}
          fillOpacity="0.25"
        />
      </svg>
    );
  }
  if (tagKey === "booster") {
    return (
      <svg width="22" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={color}
          fillOpacity="0.25"
        />
      </svg>
    );
  }
  return (
    <svg width="22" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2.5L20 6V12.2C20 16.9 16.6 20.6 12 22C7.4 20.6 4 16.9 4 12.2V6L12 2.5Z"
        stroke={color}
        strokeWidth="2"
        fill={color}
        fillOpacity="0.22"
      />
      <path d="M8.5 12L11 14.5L15.8 9.5" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const RIBBON_CLIP = "polygon(0 0, calc(100% - 18px) 0, 100% 100%, 0 100%)";

export function SidePlayerTagRibbon({
  tag,
  glamour,
  compensateX = 1,
}: {
  tag: TagTheme;
  glamour: SideTagGlamourPalette;
  compensateX?: number;
}) {
  const style: CSSProperties = {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    gap: 14,
    padding: "12px 42px 12px 24px",
    clipPath: RIBBON_CLIP,
    background: glamour.ribbonBg,
    color: glamour.ribbonText,
    boxShadow: `0 12px 30px ${glamour.glowSoft}, 0 6px 18px rgba(0,0,0,0.65)`,
    overflow: "hidden",
    transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
    transformOrigin: "left center",
  };

  return (
    <div style={style}>
      <div className="broadcast-sheen-effect broadcast-sheen-effect--subtle" aria-hidden />
      <SideTagCrestIcon tagKey={glamour.key} color={glamour.ribbonText} />
      <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: "column", lineHeight: 1 }}>
        <span
          style={{
            fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
            fontSize: 20,
            fontWeight: 800,
            letterSpacing: "0.16em",
            opacity: 0.84,
          }}
        >
          {glamour.eyebrow}
        </span>
        <span
          style={{
            fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
            fontSize: 36,
            fontWeight: 900,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginTop: 2,
          }}
        >
          {tag.label}
        </span>
      </div>
    </div>
  );
}

export function PortraitStageCornerBrackets({ color }: { color: string }) {
  const s: CSSProperties = {
    position: "absolute",
    width: 26,
    height: 26,
    pointerEvents: "none",
    zIndex: 12,
    opacity: 0.85,
  };
  return (
    <>
      <svg style={{ ...s, top: 14, left: 18 }} viewBox="0 0 26 26" fill="none" aria-hidden>
        <path d="M2 16V2H16" stroke={color} strokeWidth="2.5" />
      </svg>
      <svg style={{ ...s, top: 14, right: 18 }} viewBox="0 0 26 26" fill="none" aria-hidden>
        <path d="M10 2H24V16" stroke={color} strokeWidth="2.5" />
      </svg>
      <svg style={{ ...s, bottom: 14, left: 18 }} viewBox="0 0 26 26" fill="none" aria-hidden>
        <path d="M2 10V24H16" stroke={color} strokeWidth="2.5" />
      </svg>
      <svg style={{ ...s, bottom: 14, right: 18 }} viewBox="0 0 26 26" fill="none" aria-hidden>
        <path d="M10 24H24V10" stroke={color} strokeWidth="2.5" />
      </svg>
    </>
  );
}
