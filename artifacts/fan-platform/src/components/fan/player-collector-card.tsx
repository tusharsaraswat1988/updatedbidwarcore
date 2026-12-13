import React, { useId, useState } from "react";
import { Calendar, Crown, Gavel, MapPin, Shield, Star, Trophy, Zap } from "lucide-react";
import { cldUrl } from "@/lib/cloudinary";
import { formatAuctionAmount, type AuctionUnit } from "@/lib/format";
import {
  formatPlayerDisplayName,
  formatTeamDisplayName,
} from "@/lib/display-names";
import { loadFanDisplayFonts } from "@/lib/load-display-fonts";
import { fanPublicAsset } from "@/components/fan/broadcast-primitives";

export const COLLECTOR_CARD_WIDTH = 540;
export const COLLECTOR_CARD_HEIGHT = 675; // Canonical 4:5 (exports 1080x1350 PNG @ 2x)

const HEADLINE_FONT = "'Bebas Neue', 'Barlow Condensed', sans-serif";
const DISPLAY_FONT = "'Barlow Condensed', 'Space Grotesk', sans-serif";
const LABEL_FONT = "'Space Grotesk', 'Inter', sans-serif";

// Locked Core Color Palette
const DEEP_NAVY = "#071426";
const MIDNIGHT_BLUE = "#0B1D35";
const ELECTRIC_LIME = "#A6FF00";
const SECONDARY_CYAN = "#16C7E8";
const PURE_WHITE = "#FFFFFF";

export interface PlayerCardSpecEntry {
  specGroupId?: number;
  groupName: string;
  value: string;
}

export interface PlayerCardPlayer {
  id: number;
  serialNo?: number | null;
  name: string;
  role?: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  specialization?: string | null;
  specifications?: PlayerCardSpecEntry[];
  photoUrl?: string | null;
  basePrice?: number | null;
  soldPrice?: number | null;
  retainedPrice?: number | null;
  status: string;
  teamId?: number | null;
  playerTag?: string | null;
  city?: string | null;
  age?: number | null;
  jerseyNumber?: string | null;
}

export interface PlayerCardTeamInfo {
  teamId: number;
  teamName: string;
  shortCode?: string;
  color?: string | null;
  logoUrl?: string | null;
}

export interface PlayerCardTournamentInfo {
  tournamentName: string;
  tournamentLogoUrl?: string | null;
  sport?: string | null;
  city?: string | null;
}

export type SpecKind = "role" | "city" | "age" | "skill";

export interface PlayerCardSpecItem {
  label: string;
  value: string;
  kind: SpecKind;
}

export interface CollectorCardTheme {
  state: "sold" | "retained" | "available" | "unsold" | "withdrawn";
  primaryAccent: string;
  secondaryAccent: string;
  teamAccent: string;
  backgroundGradient: string;
  pricePanelBg: string;
  pricePanelBorder: string;
  priceColor: string;
  badgeLabel: string | null;
  badgeBg: string;
  badgeText: string;
}

function parseHexRgb(hex?: string | null): [number, number, number] | null {
  if (!hex || typeof hex !== "string") return null;
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const ch = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function resolveCollectorCardTheme(
  rawStatus?: string | null,
  teamColor?: string | null,
): CollectorCardTheme {
  const s = (rawStatus || "").trim().toLowerCase();

  if (s === "sold" || s === "retained") {
    const isRetained = s === "retained";
    const baseRgb: [number, number, number] =
      parseHexRgb(teamColor) ?? (isRetained ? [22, 199, 232] : [166, 255, 0]);
    const lum = relativeLuminance(baseRgb);
    const navyRgb: [number, number, number] = [7, 20, 38];
    const lightInk: [number, number, number] = [248, 250, 252];

    const vibrantTeamRgb = lum < 0.16 ? mixRgb(baseRgb, lightInk, 0.38) : baseRgb;
    const teamAccent = rgbToHex(...vibrantTeamRgb);
    const blendedMid = rgbToHex(...mixRgb(navyRgb, baseRgb, lum > 0.45 ? 0.14 : 0.2));

    return {
      state: isRetained ? "retained" : "sold",
      primaryAccent: isRetained ? SECONDARY_CYAN : ELECTRIC_LIME,
      secondaryAccent: isRetained ? ELECTRIC_LIME : SECONDARY_CYAN,
      teamAccent,
      backgroundGradient: `linear-gradient(160deg, ${DEEP_NAVY} 0%, ${MIDNIGHT_BLUE} 40%, ${blendedMid} 76%, #050E1B 100%)`,
      pricePanelBg: isRetained
        ? `linear-gradient(100deg, rgba(11, 29, 53, 0.96) 0%, rgba(12, 46, 68, 0.94) 58%, rgba(22, 199, 232, 0.22) 100%)`
        : `linear-gradient(100deg, rgba(11, 29, 53, 0.96) 0%, rgba(17, 48, 40, 0.94) 58%, rgba(166, 255, 0, 0.24) 100%)`,
      pricePanelBorder: isRetained ? SECONDARY_CYAN : ELECTRIC_LIME,
      priceColor: isRetained ? "#38D9F5" : ELECTRIC_LIME,
      badgeLabel: isRetained ? "RETAINED" : "SOLD",
      badgeBg: isRetained ? SECONDARY_CYAN : ELECTRIC_LIME,
      badgeText: "#04121F",
    };
  }

  if (s === "unsold" || s === "withdrawn") {
    const isUnsold = s === "unsold";
    return {
      state: isUnsold ? "unsold" : "withdrawn",
      primaryAccent: "#94A3B8",
      secondaryAccent: "#64748B",
      teamAccent: "#64748B",
      backgroundGradient: `linear-gradient(160deg, #0D1626 0%, #091220 52%, #050B14 100%)`,
      pricePanelBg: `linear-gradient(100deg, rgba(15, 25, 42, 0.95) 0%, rgba(24, 36, 56, 0.94) 100%)`,
      pricePanelBorder: "rgba(148, 163, 184, 0.45)",
      priceColor: "#E2E8F0",
      badgeLabel: isUnsold ? "UNSOLD" : "WITHDRAWN",
      badgeBg: isUnsold ? "#E11D48" : "#475569",
      badgeText: PURE_WHITE,
    };
  }

  return {
    state: "available",
    primaryAccent: ELECTRIC_LIME,
    secondaryAccent: SECONDARY_CYAN,
    teamAccent: SECONDARY_CYAN,
    backgroundGradient: `linear-gradient(160deg, ${DEEP_NAVY} 0%, ${MIDNIGHT_BLUE} 42%, #081A33 78%, #040D1B 100%)`,
    pricePanelBg: `linear-gradient(100deg, rgba(11, 29, 53, 0.96) 0%, rgba(16, 46, 38, 0.94) 58%, rgba(166, 255, 0, 0.26) 100%)`,
    pricePanelBorder: ELECTRIC_LIME,
    priceColor: ELECTRIC_LIME,
    badgeLabel: null,
    badgeBg: ELECTRIC_LIME,
    badgeText: "#04121F",
  };
}

function cleanLabel(raw: string): string {
  return raw.trim().replace(/_/g, " ").toLocaleUpperCase();
}

function cleanValue(raw: string): string {
  return formatPlayerDisplayName(raw.replace(/_/g, " "));
}

/**
 * Resolves up to 3 balanced player telemetry tiles (Role, City, Age + sport specs fallback).
 */
export function resolvePlayerCardSpecs(player: PlayerCardPlayer): PlayerCardSpecItem[] {
  const items: PlayerCardSpecItem[] = [];
  const seenLabels = new Set<string>();
  const seenValues = new Set<string>();

  const pushSpec = (label: string, value: string | null | undefined, kind: SpecKind) => {
    if (items.length >= 3) return;
    if (!value || typeof value !== "string") return;
    const trimmed = value.trim();
    if (!trimmed) return;
    const lKey = cleanLabel(label);
    const vFormatted = cleanValue(trimmed);
    const vKey = vFormatted.toLowerCase();
    if (!lKey || !vFormatted) return;
    if (seenLabels.has(lKey) || seenValues.has(vKey)) return;
    seenLabels.add(lKey);
    seenValues.add(vKey);
    items.push({ label: lKey, value: vFormatted, kind });
  };

  if (player.role) pushSpec("ROLE", player.role, "role");
  if (player.city) pushSpec("CITY", player.city, "city");
  if (typeof player.age === "number" && Number.isFinite(player.age) && player.age > 0) {
    pushSpec("AGE", `${Math.round(player.age)} YRS`, "age");
  }

  if (items.length < 3 && Array.isArray(player.specifications)) {
    for (const spec of player.specifications) {
      if (items.length >= 3) break;
      if (!spec?.groupName || !spec?.value) continue;
      const gLower = spec.groupName.trim().toLowerCase();
      if (gLower === "role" || gLower === "status" || gLower === "team") continue;
      pushSpec(spec.groupName, spec.value, "skill");
    }
  }
  if (items.length < 3 && player.battingStyle) pushSpec("BATTING", player.battingStyle, "skill");
  if (items.length < 3 && player.bowlingStyle) pushSpec("BOWLING", player.bowlingStyle, "skill");
  if (items.length < 3 && player.specialization) pushSpec("SPECIALTY", player.specialization, "skill");

  return items;
}

export function resolveSplitPlayerName(playerName: string): {
  backdropText: string;
  backdropSize: number;
  firstPart: string;
  secondPart: string | null;
  foregroundSize: number;
} {
  const words = playerName.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return {
      backdropText: "PLAYER",
      backdropSize: 136,
      firstPart: "PLAYER",
      secondPart: null,
      foregroundSize: 44,
    };
  }

  const isHonorific = words.length > 1 && /^(DR|MR|MS|MRS|SH|SRI|PT)\.?$/.test(words[0]);
  const backdropText = isHonorific ? words[1] : words[0];
  const bLen = backdropText.length;
  const backdropSize = bLen <= 5 ? 156 : bLen <= 8 ? 134 : bLen <= 11 ? 106 : 82;

  const fullLen = words.join(" ").length;
  const foregroundSize = fullLen <= 12 ? 46 : fullLen <= 18 ? 40 : fullLen <= 24 ? 33 : 27;

  if (words.length === 1) {
    return {
      backdropText,
      backdropSize,
      firstPart: words[0],
      secondPart: null,
      foregroundSize,
    };
  }

  const splitAt = isHonorific && words.length > 2 ? 2 : 1;
  return {
    backdropText,
    backdropSize,
    firstPart: words.slice(0, splitAt).join(" "),
    secondPart: words.slice(splitAt).join(" "),
    foregroundSize,
  };
}

export interface PlayerBadgeMeta {
  label: string;
  kind: "star" | "icon" | "captain" | "elite";
}

export function resolvePlayerCardBadge(playerTag?: string | null): PlayerBadgeMeta | null {
  if (!playerTag || typeof playerTag !== "string") return null;
  const trimmed = playerTag.trim();
  if (!trimmed) return null;
  const norm = trimmed.toLowerCase().replace(/[\s-]+/g, "_");
  if (norm === "star" || norm === "star_player" || norm.includes("star")) {
    return { label: "STAR PLAYER", kind: "star" };
  }
  if (norm === "icon" || norm === "icon_player" || norm.includes("icon")) {
    return { label: "ICON PLAYER", kind: "icon" };
  }
  if (norm === "captain") {
    return { label: "CAPTAIN", kind: "captain" };
  }
  if (norm === "marquee") {
    return { label: "MARQUEE", kind: "icon" };
  }
  if (norm.includes("elite")) {
    return { label: "ELITE", kind: "elite" };
  }
  if (norm.includes("emerging")) {
    return { label: "EMERGING", kind: "star" };
  }
  return {
    label: trimmed.replace(/_/g, " ").toLocaleUpperCase(),
    kind: "star",
  };
}

function AthleticHeroFallback({ accentHex }: { accentHex: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 240 270" className="w-full h-full block" aria-hidden="true">
      <defs>
        <linearGradient id={`sil-grad-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F8FAFC" stopOpacity="0.92" />
          <stop offset="56%" stopColor="#94A3B8" stopOpacity="0.82" />
          <stop offset="100%" stopColor={accentHex} stopOpacity="0.5" />
        </linearGradient>
      </defs>
      <circle cx="120" cy="64" r="30" fill={`url(#sil-grad-${uid})`} />
      <path
        d="M52 252 C52 174 74 128 120 128 C166 128 188 174 188 252 Z"
        fill={`url(#sil-grad-${uid})`}
        stroke={accentHex}
        strokeOpacity="0.55"
        strokeWidth="2"
      />
      <path
        d="M96 130 L120 156 L144 130"
        fill="none"
        stroke={accentHex}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Refined Right-Wing Sport Action Silhouette supporting Cricket, Badminton, Football, and General athletics.
 */
function SportActionSilhouette({
  sport,
  strokeColor,
}: {
  sport?: string | null;
  strokeColor: string;
}) {
  const s = (sport || "").toLowerCase();

  if (s.includes("badminton")) {
    // Sleek athletic jump-smash silhouette with teardrop badminton racket & shuttle arc
    return (
      <g transform="translate(408, 224)" opacity="0.34">
        {/* Head */}
        <circle cx="52" cy="40" r="10.5" fill={DEEP_NAVY} stroke={strokeColor} strokeWidth="1.4" />
        {/* Athletic torso & lunging smash posture */}
        <path
          d="M42 54 L66 50 L82 22 L89 26 L70 66 L64 98 L88 134 L77 140 L54 110 L32 146 L21 139 L40 96 L32 72 Z"
          fill={DEEP_NAVY}
          stroke={strokeColor}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        {/* Racket shaft + oval frame */}
        <line x1="87" y1="24" x2="96" y2="8" stroke={strokeColor} strokeWidth="1.8" strokeLinecap="round" />
        <ellipse
          cx="102"
          cy="-4"
          rx="8"
          ry="11.5"
          transform="rotate(24 102 -4)"
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.5"
        />
        {/* Shuttlecock flight arc */}
        <path d="M22 18 Q58 6 88 2" fill="none" stroke={strokeColor} strokeOpacity="0.55" strokeWidth="1.1" strokeDasharray="3 3" />
      </g>
    );
  }

  if (s.includes("football") || s.includes("soccer")) {
    // Dynamic striker kick silhouette + ball
    return (
      <g transform="translate(406, 232)" opacity="0.34">
        <circle cx="52" cy="36" r="10.5" fill={DEEP_NAVY} stroke={strokeColor} strokeWidth="1.4" />
        <path
          d="M40 50 L64 52 L84 68 L78 76 L62 66 L56 96 L88 118 L82 128 L46 108 L26 144 L16 138 L36 94 L28 66 Z"
          fill={DEEP_NAVY}
          stroke={strokeColor}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <circle cx="96" cy="124" r="9.5" fill={DEEP_NAVY} stroke={strokeColor} strokeWidth="1.4" />
      </g>
    );
  }

  if (!s || s.includes("cricket")) {
    // Cricket batter lofted drive silhouette
    return (
      <g transform="translate(404, 232)" opacity="0.36">
        <circle cx="52" cy="44" r="10.5" fill={DEEP_NAVY} stroke={strokeColor} strokeWidth="1.35" />
        <path
          d="M36 58 L64 56 L78 72 L95 42 L102 46 L80 86 L68 110 L84 152 L71 155 L52 118 L28 152 L16 146 L38 106 L28 84 Z"
          fill={DEEP_NAVY}
          stroke={strokeColor}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <polygon
          points="96,42 104,46 116,12 108,8"
          fill={MIDNIGHT_BLUE}
          stroke={strokeColor}
          strokeWidth="1.35"
        />
      </g>
    );
  }

  // Generic pro athlete celebration/sprint silhouette for any other sport
  return (
    <g transform="translate(408, 230)" opacity="0.32">
      <circle cx="54" cy="38" r="10.5" fill={DEEP_NAVY} stroke={strokeColor} strokeWidth="1.4" />
      <path
        d="M42 52 L66 52 L86 30 L93 36 L70 68 L64 102 L84 144 L73 149 L52 114 L30 148 L20 142 L40 98 L30 68 Z"
        fill={DEEP_NAVY}
        stroke={strokeColor}
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </g>
  );
}

/**
 * Controlled Stadium Vector Backdrop:
 * Clean geometric diamond mesh, subtle arena tier curves, refined LED floodlight arrays,
 * balanced left speed streaks, right sport silhouette, and beveled perimeter border.
 */
function CricketStadiumVectorStage({
  sport,
  primaryAccent,
  secondaryAccent,
  teamAccent,
  uid,
}: {
  sport?: string | null;
  primaryAccent: string;
  secondaryAccent: string;
  teamAccent: string;
  uid: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 540 675"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id={`flood-l-${uid}`} cx="13%" cy="25%" r="36%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="38%" stopColor={secondaryAccent} stopOpacity="0.14" />
          <stop offset="100%" stopColor={secondaryAccent} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`flood-r-${uid}`} cx="87%" cy="24%" r="36%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
          <stop offset="38%" stopColor={secondaryAccent} stopOpacity="0.13" />
          <stop offset="100%" stopColor={secondaryAccent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`beam-down-l-${uid}`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.14" />
          <stop offset="100%" stopColor={secondaryAccent} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`beam-down-r-${uid}`} x1="1" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.13" />
          <stop offset="100%" stopColor={secondaryAccent} stopOpacity="0" />
        </linearGradient>
        <pattern id={`mesh-bw-${uid}`} width="108" height="108" patternUnits="userSpaceOnUse">
          <path
            d="M0 54 L54 0 L108 54 L54 108 Z"
            fill="none"
            stroke={secondaryAccent}
            strokeOpacity="0.045"
            strokeWidth="0.75"
          />
        </pattern>
      </defs>

      {/* Subtle architectural mesh */}
      <rect width="540" height="675" fill={`url(#mesh-bw-${uid})`} />

      {/* Subtle corner accent geometry */}
      <polygon points="0,0 130,0 60,58 0,58" fill={teamAccent} fillOpacity="0.14" />
      <polygon points="540,675 415,675 480,620 540,620" fill={teamAccent} fillOpacity="0.14" />

      {/* Controlled stadium bowl contour arcs */}
      <path d="M 16 254 Q 270 198 524 254" fill="none" stroke={secondaryAccent} strokeOpacity="0.14" strokeWidth="1" />
      <path d="M 16 276 Q 270 222 524 276" fill="none" stroke={secondaryAccent} strokeOpacity="0.09" strokeWidth="0.9" />

      {/* Atmospheric floodlight glows & soft volumetric beams */}
      <circle cx="68" cy="170" r="140" fill={`url(#flood-l-${uid})`} />
      <circle cx="472" cy="166" r="142" fill={`url(#flood-r-${uid})`} />
      <polygon points="50,172 86,172 225,420 14,385" fill={`url(#beam-down-l-${uid})`} />
      <polygon points="454,168 490,168 526,385 315,420" fill={`url(#beam-down-r-${uid})`} />

      {/* Refined Multi-LED Floodlight Arrays (subtle, never chunky gray bricks) */}
      <g opacity="0.46">
        <g transform="translate(42, 152) rotate(-14)">
          <rect x="0" y="0" width="36" height="18" rx="3" fill="#0F2544" stroke="#94A3B8" strokeWidth="1" />
          {[6, 14, 22, 30].map((cx) =>
            [5.5, 12.5].map((cy) => (
              <circle key={`fl-${cx}-${cy}`} cx={cx} cy={cy} r="2" fill="#F8FAFC" />
            )),
          )}
          <line x1="18" y1="18" x2="14" y2="54" stroke="#64748B" strokeWidth="1.8" />
        </g>
        <g transform="translate(462, 144) rotate(14)">
          <rect x="0" y="0" width="36" height="18" rx="3" fill="#0F2544" stroke="#94A3B8" strokeWidth="1" />
          {[6, 14, 22, 30].map((cx) =>
            [5.5, 12.5].map((cy) => (
              <circle key={`fr-${cx}-${cy}`} cx={cx} cy={cy} r="2" fill="#F8FAFC" />
            )),
          )}
          <line x1="18" y1="18" x2="22" y2="54" stroke="#64748B" strokeWidth="1.8" />
        </g>
      </g>

      {/* Balanced Left-Flank Speed Streaks */}
      <g opacity="0.82">
        <polygon points="20,382 106,336 111,341 20,391" fill={primaryAccent} />
        <polygon points="28,354 94,319 98,324 28,360" fill={primaryAccent} fillOpacity="0.68" />
        <polygon points="22,406 86,372 90,377 22,412" fill={secondaryAccent} fillOpacity="0.58" />
      </g>

      {/* Dynamic Sport-Specific Right Action Silhouette */}
      <SportActionSilhouette sport={sport} strokeColor={secondaryAccent} />

      {/* Outer Beveled Trading Card Perimeter + Top-Right Neon Tab */}
      <polygon
        points="28,12 512,12 528,28 528,647 512,663 28,663 12,647 12,28"
        fill="none"
        stroke={primaryAccent}
        strokeWidth="2"
        strokeOpacity="0.92"
      />
      <polygon points="422,6 492,6 482,18 412,18" fill={primaryAccent} />
      <line x1="160" y1="628" x2="380" y2="628" stroke={primaryAccent} strokeOpacity="0.32" strokeWidth="1.5" />
    </svg>
  );
}

function PortraitCoverImage({
  src,
  alt,
  frameW,
  frameH,
  onError,
}: {
  src: string;
  alt: string;
  frameW: number;
  frameH: number;
  onError: () => void;
}) {
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);

  let imgStyle: React.CSSProperties = {
    position: "relative",
    zIndex: 1,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "50% 18%",
    display: "block",
  };

  if (nat && nat.w > 0 && nat.h > 0) {
    const scale = Math.max(frameW / nat.w, frameH / nat.h);
    const renderW = Math.round(nat.w * scale);
    const renderH = Math.round(nat.h * scale);
    const left = Math.round((frameW - renderW) / 2);
    // Anchor ~18% from top on taller portraits so faces sit centered below the sloped top frame
    const top = Math.min(0, Math.round((frameH - renderH) * 0.18));
    imgStyle = {
      position: "absolute",
      zIndex: 1,
      left: `${left}px`,
      top: `${top}px`,
      width: `${renderW}px`,
      height: `${renderH}px`,
      maxWidth: "none",
      maxHeight: "none",
      display: "block",
    };
  }

  return (
    <img
      src={src}
      alt={alt}
      crossOrigin="anonymous"
      onLoad={(e) => {
        const w = e.currentTarget.naturalWidth;
        const h = e.currentTarget.naturalHeight;
        if (w > 0 && h > 0) setNat({ w, h });
      }}
      onError={onError}
      style={imgStyle}
    />
  );
}

function SpecIcon({ kind, color }: { kind: SpecKind; color: string }) {
  if (kind === "city") return <MapPin style={{ width: "16px", height: "16px", color }} />;
  if (kind === "age") return <Calendar style={{ width: "15px", height: "15px", color }} />;
  if (kind === "skill") return <Zap style={{ width: "15px", height: "15px", color }} />;
  return <Trophy style={{ width: "15px", height: "15px", color }} />;
}

export interface PlayerCollectorCard4x5Props {
  player: PlayerCardPlayer;
  team?: PlayerCardTeamInfo | null;
  tournament: PlayerCardTournamentInfo;
  auctionUnit: AuctionUnit;
  bidwarLogoUrl?: string | null;
  cardRef?: React.Ref<HTMLDivElement>;
}

export function PlayerCollectorCard4x5({
  player,
  team = null,
  tournament,
  auctionUnit,
  bidwarLogoUrl,
  cardRef,
}: PlayerCollectorCard4x5Props) {
  const uid = useId().replace(/:/g, "");
  const [photoFailed, setPhotoFailed] = useState(false);
  const [tLogoFailed, setTLogoFailed] = useState(false);
  const [teamLogoFailed, setTeamLogoFailed] = useState(false);
  const [brandLogoFailed, setBrandLogoFailed] = useState(false);

  const theme = resolveCollectorCardTheme(player.status, team?.color);
  const specs = resolvePlayerCardSpecs(player);
  const displayPlayerName = formatPlayerDisplayName(player.name) || "PLAYER";
  const splitName = resolveSplitPlayerName(displayPlayerName);
  const displayTeamName = team ? formatTeamDisplayName(team.teamName) : "";
  const playerBadge = resolvePlayerCardBadge(player.playerTag);

  const isAcquired = theme.state === "sold" || theme.state === "retained";
  const authoritativePrice =
    theme.state === "retained"
      ? player.retainedPrice
      : theme.state === "sold"
        ? player.soldPrice
        : player.basePrice;
  const formattedPrice =
    authoritativePrice != null && !Number.isNaN(authoritativePrice)
      ? formatAuctionAmount(authoritativePrice, auctionUnit)
      : null;

  const portraitSrc =
    player.photoUrl && !photoFailed
      ? cldUrl(player.photoUrl, "playerCard") || player.photoUrl
      : null;
  const tournamentLogoSrc =
    tournament.tournamentLogoUrl && !tLogoFailed
      ? cldUrl(tournament.tournamentLogoUrl, "teamLogo") || tournament.tournamentLogoUrl
      : null;
  const teamLogoSrc =
    team?.logoUrl && !teamLogoFailed
      ? cldUrl(team.logoUrl, "teamLogo") || team.logoUrl
      : null;
  const effectiveBrandLogo =
    !brandLogoFailed && bidwarLogoUrl
      ? bidwarLogoUrl
      : !brandLogoFailed
        ? fanPublicAsset("assets/branding/bidwar-reverse-logo-official.png")
        : null;

  const jerseyDisplay = player.jerseyNumber?.trim()
    ? `#${player.jerseyNumber.trim().replace(/^#/, "")}`
    : player.serialNo != null
      ? `#${String(player.serialNo).padStart(2, "0")}`
      : null;

  const metaKicker = [
    tournament.sport ? tournament.sport.trim().toUpperCase() : null,
    tournament.city ? tournament.city.trim().toUpperCase() : null,
  ]
    .filter(Boolean)
    .join(" • ");

  const teamShort =
    team?.shortCode?.trim().toUpperCase() ||
    displayTeamName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  const leagueInitials =
    tournament.tournamentName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "BW";

  const tournamentTitleSize =
    tournament.tournamentName.trim().length > 34 ? "17px" : "20px";

  // Refined angled trapezoid viewport (10% gentle top slope keeps raised hands/heads cleanly inside)
  const heroBoxW = 356;
  const heroBoxH = 298;
  const trapezoidPolygon = "polygon(0% 10%, 100% 0%, 96% 100%, 4% 100%)";

  const formattedPriceSize =
    formattedPrice && formattedPrice.length > 10 ? "34px" : "39px";

  return (
    <div
      ref={cardRef}
      data-testid="player-collector-card-4x5"
      data-card-state={theme.state}
      style={{
        position: "relative",
        width: `${COLLECTOR_CARD_WIDTH}px`,
        height: `${COLLECTOR_CARD_HEIGHT}px`,
        background: theme.backgroundGradient,
        color: PURE_WHITE,
        fontFamily: LABEL_FONT,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "22px 26px 18px",
        boxSizing: "border-box",
        userSelect: "none",
      }}
    >
      <CricketStadiumVectorStage
        sport={tournament.sport}
        primaryAccent={theme.primaryAccent}
        secondaryAccent={theme.secondaryAccent}
        teamAccent={theme.teamAccent}
        uid={uid}
      />

      {/* Giant Translucent Player First Name Backdrop */}
      <div
        aria-hidden="true"
        data-testid="backdrop-player-names"
        style={{
          position: "absolute",
          top: "72px",
          left: "-10px",
          right: "-10px",
          zIndex: 1,
          textAlign: "center",
          fontFamily: HEADLINE_FONT,
          fontStyle: "italic",
          fontSize: `${splitName.backdropSize}px`,
          lineHeight: 0.85,
          letterSpacing: "0.03em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.08)",
          whiteSpace: "nowrap",
          pointerEvents: "none",
        }}
      >
        {splitName.backdropText}
      </div>

      {/* ── A. HEADER (Clean upright typography for legibility) ─────────── */}
      <header
        style={{
          position: "relative",
          zIndex: 3,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: "48px",
              height: "52px",
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: "46px",
                height: "50px",
                clipPath: "polygon(50% 0%, 100% 20%, 100% 76%, 50% 100%, 0% 76%, 0% 20%)",
                backgroundColor: theme.primaryAccent,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "2px",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  clipPath: "polygon(50% 0%, 100% 20%, 100% 76%, 50% 100%, 0% 76%, 0% 20%)",
                  backgroundColor: PURE_WHITE,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "4px",
                  overflow: "hidden",
                }}
              >
                {tournamentLogoSrc ? (
                  <img
                    src={tournamentLogoSrc}
                    alt={tournament.tournamentName}
                    crossOrigin="anonymous"
                    onError={() => setTLogoFailed(true)}
                    style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                  />
                ) : (
                  <span
                    style={{
                      fontFamily: HEADLINE_FONT,
                      fontSize: "19px",
                      color: DEEP_NAVY,
                      letterSpacing: "0.03em",
                    }}
                  >
                    {leagueInitials}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            {metaKicker && (
              <div
                style={{
                  fontFamily: LABEL_FONT,
                  fontSize: "10px",
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: theme.primaryAccent,
                  lineHeight: 1.15,
                  marginBottom: "2px",
                }}
              >
                {metaKicker}
              </div>
            )}
            <div
              style={{
                fontFamily: DISPLAY_FONT,
                fontSize: tournamentTitleSize,
                fontWeight: 800,
                letterSpacing: "0.03em",
                textTransform: "uppercase",
                color: PURE_WHITE,
                lineHeight: 1.04,
                wordBreak: "normal",
                overflowWrap: "break-word",
              }}
            >
              {tournament.tournamentName}
            </div>
          </div>
        </div>

        {jerseyDisplay && (
          <div
            style={{
              flexShrink: 0,
              borderRadius: "7px",
              backgroundColor: "rgba(7, 20, 38, 0.92)",
              border: `1.5px solid ${theme.primaryAccent}`,
              padding: "5px 11px",
            }}
          >
            <span
              style={{
                display: "block",
                fontFamily: HEADLINE_FONT,
                fontStyle: "italic",
                fontSize: "24px",
                letterSpacing: "0.04em",
                lineHeight: 0.94,
                color: theme.primaryAccent,
              }}
            >
              {jerseyDisplay}
            </span>
          </div>
        )}
      </header>

      {/* ── B + C. HERO PORTRAIT STAGE + TWO-TONE NAMEPLATE ─────────────── */}
      <div
        style={{
          position: "relative",
          zIndex: 3,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          minHeight: 0,
        }}
      >
        <div
          style={{
            position: "relative",
            width: `${heroBoxW}px`,
            height: `${heroBoxH}px`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              clipPath: trapezoidPolygon,
              background: "linear-gradient(160deg, #132C50 0%, #09182D 60%, #06101F 100%)",
              overflow: "hidden",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "radial-gradient(ellipse 85% 65% at 50% 42%, rgba(22, 199, 232, 0.2) 0%, transparent 72%)",
                pointerEvents: "none",
              }}
            />

            {portraitSrc ? (
              <PortraitCoverImage
                src={portraitSrc}
                alt={displayPlayerName}
                frameW={heroBoxW}
                frameH={heroBoxH}
                onError={() => setPhotoFailed(true)}
              />
            ) : (
              <div
                style={{
                  position: "relative",
                  zIndex: 1,
                  width: "250px",
                  height: "268px",
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "center",
                }}
              >
                <AthleticHeroFallback accentHex={theme.primaryAccent} />
              </div>
            )}

            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                zIndex: 2,
                left: 0,
                right: 0,
                bottom: 0,
                height: "44px",
                background:
                  "linear-gradient(180deg, transparent 0%, rgba(7, 20, 38, 0.88) 100%)",
                pointerEvents: "none",
              }}
            />
          </div>

          <svg
            aria-hidden="true"
            viewBox={`0 0 ${heroBoxW} ${heroBoxH}`}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              pointerEvents: "none",
              zIndex: 3,
            }}
          >
            <polygon
              points={`2,${Math.round(heroBoxH * 0.1)} ${heroBoxW - 2},2 ${Math.round(heroBoxW * 0.96)},${heroBoxH - 2} ${Math.round(heroBoxW * 0.04)},${heroBoxH - 2}`}
              fill="none"
              stroke={theme.primaryAccent}
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </svg>

          {playerBadge && (
            <div
              style={{
                position: "absolute",
                zIndex: 5,
                top: "12px",
                left: "-10px",
                borderRadius: "6px",
                backgroundColor: "rgba(7, 20, 38, 0.94)",
                border: `1.5px solid ${theme.primaryAccent}`,
                padding: "5px 12px",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              {playerBadge.kind === "star" && (
                <Star style={{ width: "13px", height: "13px", fill: "#FACC15", color: "#FACC15" }} />
              )}
              {playerBadge.kind === "icon" && (
                <Crown style={{ width: "13px", height: "13px", color: theme.primaryAccent }} />
              )}
              {playerBadge.kind === "captain" && (
                <Shield style={{ width: "13px", height: "13px", color: theme.secondaryAccent }} />
              )}
              {playerBadge.kind === "elite" && (
                <Zap style={{ width: "13px", height: "13px", color: theme.primaryAccent }} />
              )}
              <span
                style={{
                  fontFamily: LABEL_FONT,
                  fontSize: "10.5px",
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  color: PURE_WHITE,
                  lineHeight: 1,
                }}
              >
                {playerBadge.label}
              </span>
            </div>
          )}

          {theme.badgeLabel && (
            <div
              style={{
                position: "absolute",
                zIndex: 5,
                top: "11px",
                right: "10px",
                borderRadius: "6px",
                backgroundColor: theme.badgeBg,
                padding: "5px 12px",
              }}
            >
              <span
                style={{
                  display: "block",
                  fontFamily: LABEL_FONT,
                  fontSize: "10.5px",
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                  color: theme.badgeText,
                  lineHeight: 1,
                }}
              >
                {theme.badgeLabel}
              </span>
            </div>
          )}
        </div>

        {/* Two-Tone Sports Nameplate (tucked cleanly over portrait base — zero peeking lime corners) */}
        <div
          style={{
            position: "relative",
            zIndex: 6,
            width: "94%",
            marginTop: "-30px",
            marginBottom: "8px",
            borderRadius: "9px",
            background:
              "linear-gradient(100deg, rgba(7, 20, 38, 0.98) 0%, rgba(11, 29, 53, 0.98) 70%, rgba(24, 54, 34, 0.94) 100%)",
            borderTop: `2px solid ${theme.primaryAccent}`,
            borderBottom: `2px solid ${theme.secondaryAccent}`,
            borderLeft: `3px solid ${theme.primaryAccent}`,
            borderRight: `2px solid ${theme.primaryAccent}`,
            padding: "8px 18px 6px",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontFamily: HEADLINE_FONT,
              fontStyle: "italic",
              fontSize: `${splitName.foregroundSize}px`,
              lineHeight: 0.94,
              letterSpacing: "0.03em",
              textTransform: "uppercase",
              wordBreak: "normal",
              overflowWrap: "break-word",
            }}
          >
            <span style={{ color: PURE_WHITE }}>{splitName.firstPart}</span>
            {splitName.secondPart && (
              <>
                {" "}
                <span style={{ color: theme.primaryAccent }}>{splitName.secondPart}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── D + E. TELEMETRY PANELS + PRICE PANEL + FOOTER ──────────────── */}
      <div style={{ position: "relative", zIndex: 3, display: "flex", flexDirection: "column", gap: "9px" }}>
        {specs.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${specs.length}, minmax(0, 1fr))`,
              gap: "8px",
            }}
          >
            {specs.map((item) => (
              <div
                key={item.label}
                style={{
                  borderRadius: "9px",
                  background: "linear-gradient(160deg, rgba(11, 29, 53, 0.94) 0%, rgba(7, 20, 38, 0.98) 100%)",
                  border: "1px solid rgba(22, 199, 232, 0.42)",
                  borderLeft: `3px solid ${theme.primaryAccent}`,
                  padding: "8px 11px",
                  minWidth: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: specs.length === 1 ? "center" : "flex-start",
                  gap: "9px",
                }}
              >
                <div
                  style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "7px",
                    backgroundColor: "rgba(166, 255, 0, 0.08)",
                    border: "1px solid rgba(166, 255, 0, 0.3)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <SpecIcon kind={item.kind} color={theme.primaryAccent} />
                </div>
                <div style={{ minWidth: 0, flex: specs.length === 1 ? "0 1 auto" : 1 }}>
                  <div
                    style={{
                      fontFamily: LABEL_FONT,
                      fontSize: "9px",
                      fontWeight: 700,
                      letterSpacing: "0.12em",
                      color: theme.secondaryAccent,
                      textTransform: "uppercase",
                      lineHeight: 1.15,
                    }}
                  >
                    {item.label}
                  </div>
                  <div
                    style={{
                      fontFamily: DISPLAY_FONT,
                      fontSize: specs.length >= 3 ? "16px" : "18px",
                      fontWeight: 700,
                      letterSpacing: "0.02em",
                      textTransform: "uppercase",
                      color: PURE_WHITE,
                      lineHeight: 1.12,
                      marginTop: "1px",
                      wordBreak: "normal",
                      overflowWrap: "break-word",
                    }}
                  >
                    {item.value}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Section E: Price Capsule */}
        {isAcquired && team ? (
          <div
            style={{
              borderRadius: "10px",
              background: theme.pricePanelBg,
              border: `1.5px solid ${theme.pricePanelBorder}`,
              padding: "9px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "8px",
                  backgroundColor: PURE_WHITE,
                  border: `1.5px solid ${theme.pricePanelBorder}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "3px",
                  flexShrink: 0,
                  overflow: "hidden",
                }}
              >
                {teamLogoSrc ? (
                  <img
                    src={teamLogoSrc}
                    alt={displayTeamName}
                    crossOrigin="anonymous"
                    onError={() => setTeamLogoFailed(true)}
                    style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                  />
                ) : (
                  <span
                    style={{
                      fontFamily: HEADLINE_FONT,
                      fontSize: "16px",
                      color: DEEP_NAVY,
                      letterSpacing: "0.04em",
                    }}
                  >
                    {teamShort || "TM"}
                  </span>
                )}
              </div>

              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontFamily: LABEL_FONT,
                    fontSize: "9.5px",
                    fontWeight: 700,
                    letterSpacing: "0.14em",
                    color: theme.primaryAccent,
                    textTransform: "uppercase",
                    lineHeight: 1.15,
                  }}
                >
                  {theme.state === "retained" ? "RETAINED BY" : "SOLD TO"}
                </div>
                <div
                  style={{
                    fontFamily: DISPLAY_FONT,
                    fontSize: "20px",
                    fontWeight: 800,
                    letterSpacing: "0.02em",
                    color: PURE_WHITE,
                    lineHeight: 1.06,
                    wordBreak: "normal",
                    overflowWrap: "break-word",
                  }}
                >
                  {displayTeamName}
                </div>
              </div>
            </div>

            {formattedPrice && (
              <div
                style={{
                  flexShrink: 0,
                  borderLeft: "1px solid rgba(255, 255, 255, 0.25)",
                  paddingLeft: "14px",
                  fontFamily: HEADLINE_FONT,
                  fontStyle: "italic",
                  fontSize: formattedPriceSize,
                  lineHeight: 0.9,
                  letterSpacing: "0.02em",
                  color: theme.priceColor,
                }}
              >
                {formattedPrice}
              </div>
            )}
          </div>
        ) : formattedPrice ? (
          <div
            style={{
              borderRadius: "10px",
              background: theme.pricePanelBg,
              border: `1.5px solid ${theme.pricePanelBorder}`,
              padding: "9px 18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Gavel style={{ width: "21px", height: "21px", color: theme.primaryAccent, flexShrink: 0 }} />
              <span
                style={{
                  fontFamily: DISPLAY_FONT,
                  fontSize: "18px",
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  color: PURE_WHITE,
                  textTransform: "uppercase",
                }}
              >
                BASE PRICE
              </span>
            </div>

            <div
              style={{
                borderLeft: "1px solid rgba(255, 255, 255, 0.26)",
                paddingLeft: "18px",
                fontFamily: HEADLINE_FONT,
                fontStyle: "italic",
                fontSize: formattedPriceSize,
                lineHeight: 0.9,
                letterSpacing: "0.02em",
                color: theme.priceColor,
              }}
            >
              {formattedPrice}
            </div>
          </div>
        ) : null}

        {/* ── F. FOOTER: POWERED BY bidWAR FAN PLATFORM ─────────────────── */}
        <footer
          style={{
            paddingTop: "4px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "9px",
          }}
        >
          <span
            style={{
              fontFamily: LABEL_FONT,
              fontSize: "9.5px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              color: "#CBD5E1",
              textTransform: "uppercase",
            }}
          >
            POWERED BY
          </span>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              lineHeight: 1,
            }}
          >
            {effectiveBrandLogo ? (
              <img
                src={effectiveBrandLogo}
                alt="BidWar"
                crossOrigin="anonymous"
                onError={() => setBrandLogoFailed(true)}
                style={{ height: "17px", width: "auto", objectFit: "contain", display: "block" }}
              />
            ) : (
              <span
                style={{
                  fontFamily: HEADLINE_FONT,
                  fontSize: "17px",
                  letterSpacing: "0.08em",
                  color: PURE_WHITE,
                }}
              >
                bidWAR
              </span>
            )}
            <span
              style={{
                fontFamily: LABEL_FONT,
                fontSize: "7.5px",
                fontWeight: 700,
                letterSpacing: "0.28em",
                color: "#E2E8F0",
                textTransform: "uppercase",
                marginTop: "3px",
              }}
            >
              FAN PLATFORM
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}

/**
 * Renders the canonical 540x675 collector card element at 2x scale -> exact 1080x1350 PNG.
 */
export async function captureCollectorCardToBlob(element: HTMLElement): Promise<Blob> {
  loadFanDisplayFonts();
  const html2canvas = (await import("html2canvas-pro")).default;
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const imgs = Array.from(element.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        window.setTimeout(done, 2500);
      });
    }),
  );

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: false,
    logging: false,
    backgroundColor: DEEP_NAVY,
    onclone: (_doc, clonedEl) => {
      clonedEl.style.width = `${COLLECTOR_CARD_WIDTH}px`;
      clonedEl.style.height = `${COLLECTOR_CARD_HEIGHT}px`;
      clonedEl.style.minWidth = `${COLLECTOR_CARD_WIDTH}px`;
      clonedEl.style.maxWidth = `${COLLECTOR_CARD_WIDTH}px`;
      clonedEl.style.transform = "none";
    },
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Canvas export failed"));
    }, "image/png");
  });
}

export function buildPlayerCardFilename(playerName: string, tournamentName?: string): string {
  const slugify = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  const p = slugify(playerName) || "player";
  const t = tournamentName ? `-${slugify(tournamentName)}` : "";
  return `bidwar-${p}${t}-card.png`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
