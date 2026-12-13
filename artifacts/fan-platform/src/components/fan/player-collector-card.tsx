import React, { useId, useState } from "react";
import { Crown, Shield, Star } from "lucide-react";
import { cldUrl } from "@/lib/cloudinary";
import { formatAuctionAmount, type AuctionUnit } from "@/lib/format";
import {
  formatPlayerDisplayName,
  formatPlayerTagLabel,
  formatTeamDisplayName,
  resolvePlayerHighlightKind,
} from "@/lib/display-names";
import { loadFanDisplayFonts } from "@/lib/load-display-fonts";
import { fanPublicAsset } from "@/components/fan/broadcast-primitives";

export const COLLECTOR_CARD_WIDTH = 540;
export const COLLECTOR_CARD_HEIGHT = 675; // Exact 4:5 Instagram vertical (exports 1080x1350 @ 2x)

const HEADLINE_FONT = "'Bebas Neue', 'Barlow Condensed', sans-serif";
const DISPLAY_FONT = "'Barlow Condensed', 'Space Grotesk', sans-serif";
const LABEL_FONT = "'Space Grotesk', 'Inter', sans-serif";

// Signature BidWar Stadium Electric Lime-Green + Deep Broadcast Arena Royal Indigo
const STADIUM_GREEN = "#76FF03";
const STADIUM_EMERALD = "#10B981";
const ARENA_COBALT_DEEP = "#040B1F";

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

export interface PlayerCardSpecItem {
  label: string;
  value: string;
}

export interface CollectorCardTheme {
  state: "sold" | "retained" | "available" | "unsold" | "withdrawn";
  accentHex: string;
  greenAccentHex: string;
  teamVibrantHex: string;
  teamDeepHex: string;
  backgroundGradient: string;
  nameSlashGradient: string;
  acquisitionBg: string;
  acquisitionBorder: string;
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
      parseHexRgb(teamColor) ?? (isRetained ? [14, 165, 233] : [22, 163, 74]);
    const lum = relativeLuminance(baseRgb);
    const royalArena: [number, number, number] = [6, 18, 50];
    const deepNight: [number, number, number] = [4, 10, 26];
    const lightInk: [number, number, number] = [248, 250, 252];

    const vibrantRgb = lum < 0.16 ? mixRgb(baseRgb, lightInk, 0.36) : baseRgb;
    const teamDeepRgb = mixRgb(deepNight, baseRgb, lum > 0.45 ? 0.24 : 0.38);
    const arenaBlendRgb = mixRgb(royalArena, baseRgb, lum > 0.45 ? 0.18 : 0.3);
    const accentHex = rgbToHex(...vibrantRgb);

    return {
      state: isRetained ? "retained" : "sold",
      accentHex,
      greenAccentHex: isRetained ? "#2DD4BF" : STADIUM_GREEN,
      teamVibrantHex: accentHex,
      teamDeepHex: rgbToHex(...teamDeepRgb),
      backgroundGradient: `linear-gradient(155deg, ${rgbToHex(...arenaBlendRgb)} 0%, #061A3E 36%, ${rgbToHex(...teamDeepRgb)} 70%, ${ARENA_COBALT_DEEP} 100%)`,
      nameSlashGradient: `linear-gradient(90deg, transparent 0%, ${isRetained ? "#2DD4BF" : STADIUM_GREEN} 32%, ${accentHex} 68%, transparent 100%)`,
      acquisitionBg: `linear-gradient(115deg, rgba(6, 19, 44, 0.96) 0%, rgba(${Math.round(teamDeepRgb[0])}, ${Math.round(teamDeepRgb[1])}, ${Math.round(teamDeepRgb[2])}, 0.96) 52%, rgba(4, 28, 26, 0.96) 100%)`,
      acquisitionBorder: isRetained ? "rgba(45, 212, 191, 0.6)" : "rgba(118, 255, 3, 0.55)",
      priceColor: isRetained ? "#5EEAD4" : STADIUM_GREEN,
      badgeLabel: isRetained ? "RETAINED" : "SOLD",
      badgeBg: isRetained ? "#14B8A6" : STADIUM_GREEN,
      badgeText: "#031A09",
    };
  }

  if (s === "unsold" || s === "withdrawn") {
    const isUnsold = s === "unsold";
    return {
      state: isUnsold ? "unsold" : "withdrawn",
      accentHex: "#94A3B8",
      greenAccentHex: "#64748B",
      teamVibrantHex: "#64748B",
      teamDeepHex: "#0F172A",
      backgroundGradient:
        "linear-gradient(152deg, #162136 0%, #0B1222 54%, #050912 100%)",
      nameSlashGradient:
        "linear-gradient(90deg, transparent 0%, #64748B 50%, transparent 100%)",
      acquisitionBg:
        "linear-gradient(120deg, rgba(22, 33, 54, 0.94) 0%, rgba(11, 17, 30, 0.96) 100%)",
      acquisitionBorder: "rgba(148, 163, 184, 0.35)",
      priceColor: "#E2E8F0",
      badgeLabel: isUnsold ? "UNSOLD" : "WITHDRAWN",
      badgeBg: isUnsold ? "#E11D48" : "#475569",
      badgeText: "#FFFFFF",
    };
  }

  // Pre-Auction: Royal Broadcast Cobalt + Electric Stadium Turf Green (zero gold haze)
  return {
    state: "available",
    accentHex: "#38BDF8",
    greenAccentHex: STADIUM_GREEN,
    teamVibrantHex: "#1D4ED8",
    teamDeepHex: "#061B44",
    backgroundGradient:
      "linear-gradient(152deg, #0B2561 0%, #071946 38%, #041930 74%, #030A1A 100%)",
    nameSlashGradient: `linear-gradient(90deg, transparent 0%, ${STADIUM_GREEN} 34%, #38BDF8 68%, transparent 100%)`,
    acquisitionBg:
      "linear-gradient(115deg, rgba(7, 25, 62, 0.96) 0%, rgba(6, 36, 40, 0.96) 100%)",
    acquisitionBorder: "rgba(118, 255, 3, 0.5)",
    priceColor: STADIUM_GREEN,
    badgeLabel: null,
    badgeBg: STADIUM_GREEN,
    badgeText: "#031A09",
  };
}

function cleanLabel(raw: string): string {
  return raw.trim().replace(/_/g, " ").toLocaleUpperCase();
}

function cleanValue(raw: string): string {
  return formatPlayerDisplayName(raw.replace(/_/g, " "));
}

/**
 * Extracts up to 4 crisp, deduplicated factual player spec tiles from live player data.
 * Omits empty fields — never outputs dashes or placeholder text.
 */
export function resolvePlayerCardSpecs(player: PlayerCardPlayer): PlayerCardSpecItem[] {
  const items: PlayerCardSpecItem[] = [];
  const seenLabels = new Set<string>();
  const seenValues = new Set<string>();

  const pushSpec = (label: string, value: string | null | undefined) => {
    if (items.length >= 4) return;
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
    items.push({ label: lKey, value: vFormatted });
  };

  if (player.role) {
    pushSpec("ROLE", player.role);
  }

  if (Array.isArray(player.specifications)) {
    for (const spec of player.specifications) {
      if (!spec?.groupName || !spec?.value) continue;
      const gLower = spec.groupName.trim().toLowerCase();
      if (gLower === "role" || gLower === "status" || gLower === "team") continue;
      pushSpec(spec.groupName, spec.value);
    }
  }

  if (player.battingStyle) pushSpec("BATTING", player.battingStyle);
  if (player.bowlingStyle) pushSpec("BOWLING", player.bowlingStyle);
  if (player.specialization) pushSpec("SPECIALTY", player.specialization);
  if (player.city) pushSpec("CITY", player.city);
  if (typeof player.age === "number" && Number.isFinite(player.age) && player.age > 0) {
    pushSpec("AGE", `${Math.round(player.age)} YRS`);
  }

  return items;
}

/**
 * Derives bold primary + secondary backdrop name tokens from the player's name
 * so the background displays expressive sports-poster typography instead of raw numbers.
 */
export function resolveBackdropNameParts(playerName: string): {
  primary: string;
  secondary: string;
  primarySize: number;
  secondarySize: number;
} {
  const words = playerName
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);

  // Skip honorific prefix like "DR" / "MR" if followed by an actual given name
  const firstMeaningful =
    words.length > 1 && /^(DR|MR|MS|MRS|SH|SRI|PT)\.?$/.test(words[0])
      ? words[1]
      : words[0] || "PLAYER";

  const remainingWords =
    firstMeaningful === words[1] ? words.slice(2) : words.slice(1);
  const secondary =
    remainingWords.length > 0 ? remainingWords.join(" ") : firstMeaningful;

  const fitSize = (txt: string, base: number, min: number) => {
    const len = txt.length;
    if (len <= 6) return base;
    if (len <= 9) return Math.round(base * 0.84);
    if (len <= 13) return Math.round(base * 0.68);
    return min;
  };

  return {
    primary: firstMeaningful,
    secondary,
    primarySize: fitSize(firstMeaningful, 152, 74),
    secondarySize: fitSize(secondary, 114, 58),
  };
}

function resolveNameFontSize(name: string): number {
  const len = name.trim().length;
  if (len <= 14) return 44;
  if (len <= 20) return 38;
  if (len <= 26) return 32;
  return 27;
}

/**
 * Dynamic Hero Sports Silhouette for athletes without an uploaded portrait.
 */
function AthleticHeroSilhouette({
  accentHex,
  greenAccentHex,
}: {
  accentHex: string;
  greenAccentHex: string;
}) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 240 275" className="w-full h-full block" aria-hidden="true">
      <defs>
        <linearGradient id={`hero-sil-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F8FAFC" stopOpacity="0.96" />
          <stop offset="52%" stopColor="#94A3B8" stopOpacity="0.88" />
          <stop offset="100%" stopColor={accentHex} stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id={`rim-sil-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={greenAccentHex} stopOpacity="0.95" />
          <stop offset="100%" stopColor={accentHex} stopOpacity="0.4" />
        </linearGradient>
      </defs>
      <path
        d="M94 52 C94 31 110 22 124 23 C140 24 148 37 146 56 C145 73 136 86 120 86 C104 86 94 72 94 52 Z"
        fill={`url(#hero-sil-${uid})`}
      />
      <path
        d="M103 85 L137 85 L146 100 C175 107 196 125 204 156 L212 204 C213 216 205 228 190 232 L182 275 L58 275 L50 232 C35 228 27 216 28 204 L36 156 C44 125 65 107 94 100 Z"
        fill={`url(#hero-sil-${uid})`}
        stroke={`url(#rim-sil-${uid})`}
        strokeWidth="2"
      />
      <path
        d="M98 96 L120 122 L142 96"
        fill="none"
        stroke={greenAccentHex}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M54 192 C78 175 112 172 152 184 C172 190 190 198 196 212"
        fill="none"
        stroke="#0F172A"
        strokeOpacity="0.45"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M46 212 C76 202 126 196 186 214"
        fill="none"
        stroke={accentHex}
        strokeOpacity="0.4"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * BidWar Signature Arena Backdrop:
 * Combines BidWar's embossed stadium diamond + concentric broadcast ring mesh
 * with floodlight cones, emerald pitch horizon art, halftone Prizm matrix & wave contours.
 */
function BidWarSignatureArenaBackdrop({
  sport,
  accentHex,
  greenAccentHex,
  teamVibrantHex,
  uid,
}: {
  sport?: string | null;
  accentHex: string;
  greenAccentHex: string;
  teamVibrantHex: string;
  uid: string;
}) {
  const isBadminton = (sport || "").toLowerCase().includes("badminton");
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
        {/* BidWar Signature Embossed Stadium Mesh + Concentric Broadcast Rings */}
        <pattern id={`bw-mesh-${uid}`} width="135" height="135" patternUnits="userSpaceOnUse">
          <path
            d="M0 67.5 L67.5 0 L135 67.5 L67.5 135 Z"
            fill="none"
            stroke="#93C5FD"
            strokeOpacity="0.16"
            strokeWidth="0.9"
          />
          <path
            d="M0 0 L135 135 M135 0 L0 135"
            stroke="#93C5FD"
            strokeOpacity="0.09"
            strokeWidth="0.7"
          />
          <circle cx="67.5" cy="67.5" r="18" fill="none" stroke={greenAccentHex} strokeOpacity="0.14" strokeWidth="0.9" />
          <circle cx="67.5" cy="67.5" r="36" fill="none" stroke="#93C5FD" strokeOpacity="0.15" strokeWidth="0.8" strokeDasharray="5 4" />
          <circle cx="67.5" cy="67.5" r="56" fill="none" stroke="#93C5FD" strokeOpacity="0.11" strokeWidth="0.8" />
          <circle cx="0" cy="0" r="28" fill="none" stroke="#93C5FD" strokeOpacity="0.12" strokeWidth="0.8" />
          <circle cx="135" cy="0" r="28" fill="none" stroke="#93C5FD" strokeOpacity="0.12" strokeWidth="0.8" />
          <circle cx="0" cy="135" r="28" fill="none" stroke="#93C5FD" strokeOpacity="0.12" strokeWidth="0.8" />
          <circle cx="135" cy="135" r="28" fill="none" stroke="#93C5FD" strokeOpacity="0.12" strokeWidth="0.8" />
        </pattern>

        {/* Prizm Corner Micro-Halftone */}
        <pattern id={`halftone-${uid}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.25" fill={greenAccentHex} fillOpacity="0.22" />
        </pattern>

        {/* Top Floodlight Beams */}
        <linearGradient id={`beam-l-${uid}`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.2" />
          <stop offset="48%" stopColor={accentHex} stopOpacity="0.09" />
          <stop offset="100%" stopColor={accentHex} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`beam-r-${uid}`} x1="1" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor={greenAccentHex} stopOpacity="0.24" />
          <stop offset="48%" stopColor={greenAccentHex} stopOpacity="0.08" />
          <stop offset="100%" stopColor={greenAccentHex} stopOpacity="0" />
        </linearGradient>

        {/* Diagonal Vivid Team/Green Razor Wedge */}
        <linearGradient id={`wedge-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={teamVibrantHex} stopOpacity="0.38" />
          <stop offset="65%" stopColor={teamVibrantHex} stopOpacity="0.16" />
          <stop offset="100%" stopColor={greenAccentHex} stopOpacity="0.08" />
        </linearGradient>

        {/* Emerald Stadium Turf Horizon Glow */}
        <linearGradient id={`turf-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={greenAccentHex} stopOpacity="0.28" />
          <stop offset="42%" stopColor={STADIUM_EMERALD} stopOpacity="0.18" />
          <stop offset="100%" stopColor="#04101C" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* BidWar Signature Mesh Pattern */}
      <rect width="540" height="675" fill={`url(#bw-mesh-${uid})`} />

      {/* Subtle Halftone Prizm Accents (Left Top & Right Mid) */}
      <polygon points="0,58 190,58 95,215 0,215" fill={`url(#halftone-${uid})`} opacity="0.55" />
      <polygon points="540,260 400,260 465,410 540,410" fill={`url(#halftone-${uid})`} opacity="0.5" />

      {/* Twin Floodlight Cones */}
      <polygon points="-20,0 135,0 325,445 40,445" fill={`url(#beam-l-${uid})`} />
      <polygon points="560,0 405,0 215,445 500,445" fill={`url(#beam-r-${uid})`} />

      {/* Crisp Dynamic Diagonal Energy Slash Plane */}
      <polygon points="0,122 540,46 540,305 0,440" fill={`url(#wedge-${uid})`} />
      <line x1="0" y1="441" x2="540" y2="306" stroke={greenAccentHex} strokeOpacity="0.78" strokeWidth="2.5" />
      <line x1="0" y1="449" x2="540" y2="314" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1" />

      {/* Top-Right & Bottom-Left Broadcast Wave Contours */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path
          key={`wtr-${i}`}
          d={`M ${355 + i * 16} -10 Q ${410 + i * 10} ${68 + i * 9} 555 ${112 + i * 15}`}
          fill="none"
          stroke={greenAccentHex}
          strokeOpacity={0.3 - i * 0.04}
          strokeWidth="1.2"
        />
      ))}
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={`wbl-${i}`}
          d={`M -15 ${465 + i * 13} Q ${95 + i * 12} ${435 + i * 11} ${190 + i * 16} 535`}
          fill="none"
          stroke={accentHex}
          strokeOpacity={0.22 - i * 0.035}
          strokeWidth="1.1"
        />
      ))}

      {/* Emerald Stadium Bowl + Turf Field Horizon */}
      <ellipse cx="270" cy="440" rx="285" ry="74" fill={`url(#turf-${uid})`} />
      <ellipse
        cx="270"
        cy="432"
        rx="246"
        ry="52"
        fill="none"
        stroke={greenAccentHex}
        strokeOpacity="0.38"
        strokeWidth="1.3"
        strokeDasharray="8 6"
      />
      <ellipse
        cx="270"
        cy="428"
        rx="184"
        ry="34"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1"
      />

      {isBadminton ? (
        <g stroke={greenAccentHex} strokeOpacity="0.22" strokeWidth="1.1" fill="none">
          <polygon points="155,412 385,412 435,468 105,468" />
          <line x1="270" y1="412" x2="270" y2="468" />
          <line x1="138" y1="436" x2="402" y2="436" />
        </g>
      ) : (
        <g stroke={greenAccentHex} strokeOpacity="0.24" strokeWidth="1.1" fill="none">
          <polygon points="246,396 294,396 312,456 228,456" fill="#0F2D1C" fillOpacity="0.4" />
          <line x1="240" y1="410" x2="300" y2="410" strokeOpacity="0.35" />
          <line x1="234" y1="444" x2="306" y2="444" strokeOpacity="0.35" />
        </g>
      )}
    </svg>
  );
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
  const backdropName = resolveBackdropNameParts(displayPlayerName);
  const displayTeamName = team ? formatTeamDisplayName(team.teamName) : "";
  const highlightKind = resolvePlayerHighlightKind(player.playerTag);
  const tagLabel = highlightKind ? formatPlayerTagLabel(player.playerTag).toUpperCase() : null;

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
        color: "#F8FAFC",
        fontFamily: LABEL_FONT,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "20px 22px 16px",
        boxSizing: "border-box",
        userSelect: "none",
      }}
    >
      {/* Layer 1: BidWar Signature Mesh + Floodlights + Emerald Pitch Horizon + Contour Art */}
      <BidWarSignatureArenaBackdrop
        sport={tournament.sport}
        accentHex={theme.accentHex}
        greenAccentHex={theme.greenAccentHex}
        teamVibrantHex={theme.teamVibrantHex}
        uid={uid}
      />

      {/* Layer 2: Crisp Architectural Broadcast Perimeter */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: "9px",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          borderRadius: "14px",
          pointerEvents: "none",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "9px",
          left: "28px",
          right: "28px",
          height: "3px",
          background: `linear-gradient(90deg, transparent 0%, ${theme.greenAccentHex} 50%, transparent 100%)`,
          pointerEvents: "none",
        }}
      />

      {/* Layer 3: Giant Bold Dual-Name Stadium Typography Behind Athlete (IPL/Super T10 style) */}
      <div
        aria-hidden="true"
        data-testid="backdrop-player-names"
        style={{
          position: "absolute",
          top: "66px",
          left: "-12px",
          right: "-12px",
          zIndex: 1,
          textAlign: "center",
          pointerEvents: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "6px",
        }}
      >
        <div
          style={{
            fontFamily: HEADLINE_FONT,
            fontStyle: "italic",
            fontSize: `${backdropName.primarySize}px`,
            lineHeight: 0.84,
            letterSpacing: "0.03em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.095)",
            whiteSpace: "nowrap",
          }}
        >
          {backdropName.primary}
        </div>
        <div
          style={{
            fontFamily: HEADLINE_FONT,
            fontStyle: "italic",
            fontSize: `${backdropName.secondarySize}px`,
            lineHeight: 0.86,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.02)",
            WebkitTextStroke: `1.5px ${theme.greenAccentHex}`,
            opacity: 0.34,
            whiteSpace: "nowrap",
          }}
        >
          {backdropName.secondary}
        </div>
      </div>

      {/* ── 1. COMPETITION MASTHEAD ────────────────────────────────────── */}
      <header
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          paddingBottom: "8px",
          borderBottom: "1px solid rgba(255, 255, 255, 0.14)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0, flex: 1 }}>
          {tournamentLogoSrc && (
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "10px",
                backgroundColor: "#FFFFFF",
                border: `2px solid ${theme.greenAccentHex}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "3px",
                flexShrink: 0,
                overflow: "hidden",
              }}
            >
              <img
                src={tournamentLogoSrc}
                alt={tournament.tournamentName}
                crossOrigin="anonymous"
                onError={() => setTLogoFailed(true)}
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
              />
            </div>
          )}

          <div style={{ minWidth: 0, flex: 1 }}>
            {metaKicker && (
              <div
                style={{
                  fontFamily: LABEL_FONT,
                  fontSize: "9.5px",
                  fontWeight: 700,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: theme.greenAccentHex,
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
                fontSize: "20px",
                fontWeight: 800,
                letterSpacing: "0.025em",
                textTransform: "uppercase",
                color: "#FFFFFF",
                lineHeight: 1.05,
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
              padding: "5px 11px",
              borderRadius: "8px",
              backgroundColor: "rgba(3, 14, 34, 0.78)",
              border: `1.5px solid ${theme.greenAccentHex}`,
              fontFamily: HEADLINE_FONT,
              fontStyle: "italic",
              fontSize: "22px",
              letterSpacing: "0.04em",
              lineHeight: 0.95,
              color: theme.greenAccentHex,
            }}
          >
            {jerseyDisplay}
          </div>
        )}
      </header>

      {/* ── 2. COMMANDING HERO ATHLETE STAGE + EDITORIAL NAMEPLATE ──────── */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          minHeight: 0,
          paddingTop: "4px",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "286px",
            height: "314px",
            borderRadius: "16px 16px 12px 12px",
            background: "linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(5, 16, 40, 0.52) 60%, rgba(3, 10, 26, 0.94) 100%)",
            border: "1.5px solid rgba(255, 255, 255, 0.2)",
            borderLeft: `5px solid ${theme.greenAccentHex}`,
            borderRight: `2px solid ${theme.teamVibrantHex}`,
            overflow: "hidden",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          {/* Inner Stadium Diagonal Accent Stripes */}
          <svg
            aria-hidden="true"
            viewBox="0 0 286 314"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              pointerEvents: "none",
            }}
          >
            <polygon points="0,236 286,136 286,164 0,264" fill={theme.greenAccentHex} fillOpacity="0.16" />
            <polygon points="0,272 286,172 286,186 0,286" fill={theme.teamVibrantHex} fillOpacity="0.32" />
            <circle cx="143" cy="146" r="110" fill={theme.greenAccentHex} fillOpacity="0.08" />
          </svg>

          {portraitSrc ? (
            <img
              src={portraitSrc}
              alt={displayPlayerName}
              crossOrigin="anonymous"
              onError={() => setPhotoFailed(true)}
              style={{
                position: "relative",
                zIndex: 1,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "top center",
                display: "block",
              }}
            />
          ) : (
            <div
              style={{
                position: "relative",
                zIndex: 1,
                width: "240px",
                height: "276px",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
              }}
            >
              <AthleticHeroSilhouette
                accentHex={theme.accentHex}
                greenAccentHex={theme.greenAccentHex}
              />
            </div>
          )}

          {/* Studio Edge Vignette + Base Turf Gradient Blend */}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              zIndex: 2,
              inset: 0,
              background:
                "radial-gradient(ellipse 84% 78% at 50% 42%, transparent 52%, rgba(3, 10, 26, 0.58) 100%)",
              pointerEvents: "none",
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              zIndex: 2,
              left: 0,
              right: 0,
              bottom: 0,
              height: "78px",
              background:
                "linear-gradient(180deg, transparent 0%, rgba(4, 14, 34, 0.9) 68%, rgba(3, 9, 22, 0.99) 100%)",
              pointerEvents: "none",
            }}
          />

          {/* Tag Pill */}
          {tagLabel && (
            <div
              style={{
                position: "absolute",
                zIndex: 3,
                top: "10px",
                left: "10px",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "4px 10px",
                borderRadius: "6px",
                backgroundColor: "rgba(4, 12, 32, 0.86)",
                border: `1.5px solid ${theme.greenAccentHex}`,
                color: "#FFFFFF",
                fontFamily: LABEL_FONT,
                fontSize: "9.5px",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
              }}
            >
              {highlightKind === "icon" && <Crown style={{ width: "11px", height: "11px", color: theme.greenAccentHex }} />}
              {highlightKind === "star" && <Star style={{ width: "11px", height: "11px", color: theme.greenAccentHex }} />}
              {highlightKind === "captain" && <Shield style={{ width: "11px", height: "11px", color: theme.greenAccentHex }} />}
              <span>{tagLabel}</span>
            </div>
          )}

          {/* Sold / Retained / Unsold Status Stamp */}
          {theme.badgeLabel && (
            <div
              style={{
                position: "absolute",
                zIndex: 3,
                top: "10px",
                right: "10px",
                padding: "5px 11px",
                borderRadius: "6px",
                backgroundColor: theme.badgeBg,
                color: theme.badgeText,
                fontFamily: DISPLAY_FONT,
                fontSize: "13px",
                fontWeight: 900,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                lineHeight: 1,
              }}
            >
              {theme.badgeLabel}
            </div>
          )}
        </div>

        {/* Seamless Architectural Editorial Nameplate (feathered wings, no boxy rectangle) */}
        <div
          style={{
            position: "relative",
            zIndex: 4,
            width: "100%",
            marginTop: "-26px",
            marginBottom: "8px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div
            style={{
              width: "96%",
              background:
                "linear-gradient(90deg, rgba(4,11,29,0) 0%, rgba(4,11,29,0.92) 15%, rgba(4,11,29,0.92) 85%, rgba(4,11,29,0) 100%)",
              padding: "6px 16px 3px",
            }}
          >
            <div
              style={{
                fontFamily: HEADLINE_FONT,
                fontStyle: "italic",
                fontSize: `${resolveNameFontSize(displayPlayerName)}px`,
                lineHeight: 0.94,
                letterSpacing: "0.03em",
                textTransform: "uppercase",
                color: "#FFFFFF",
                wordBreak: "normal",
                overflowWrap: "break-word",
              }}
            >
              {displayPlayerName}
            </div>
          </div>
          <div
            aria-hidden="true"
            style={{
              width: "280px",
              height: "3px",
              borderRadius: "2px",
              background: theme.nameSlashGradient,
              marginTop: "2px",
            }}
          />
        </div>
      </div>

      {/* ── 3. TELEMETRY SPECS + TEAM / PRICE HERO BAR ──────────────────── */}
      <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: "column", gap: "8px" }}>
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
                  background: "linear-gradient(180deg, rgba(15, 32, 70, 0.72) 0%, rgba(6, 15, 38, 0.88) 100%)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  borderLeft: `3px solid ${theme.greenAccentHex}`,
                  borderRadius: "8px",
                  padding: "6px 9px",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontFamily: LABEL_FONT,
                    fontSize: "8.5px",
                    fontWeight: 700,
                    letterSpacing: "0.13em",
                    color: theme.greenAccentHex,
                    textTransform: "uppercase",
                    lineHeight: 1.1,
                  }}
                >
                  {item.label}
                </div>
                <div
                  style={{
                    fontFamily: DISPLAY_FONT,
                    fontSize: specs.length >= 4 ? "15px" : "17px",
                    fontWeight: 800,
                    textTransform: "uppercase",
                    color: "#FFFFFF",
                    lineHeight: 1.14,
                    marginTop: "2px",
                    wordBreak: "normal",
                    overflowWrap: "break-word",
                  }}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Team Acquisition Block OR Base Price Block */}
        {isAcquired && team ? (
          <div
            style={{
              position: "relative",
              background: theme.acquisitionBg,
              border: `1.5px solid ${theme.acquisitionBorder}`,
              borderLeft: `5px solid ${theme.greenAccentHex}`,
              borderRadius: "11px",
              padding: "9px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              overflow: "hidden",
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 496 64"
              preserveAspectRatio="none"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                pointerEvents: "none",
              }}
            >
              <polygon points="0,0 265,0 232,64 0,64" fill={theme.teamVibrantHex} fillOpacity="0.28" />
              <line x1="265" y1="0" x2="232" y2="64" stroke={theme.greenAccentHex} strokeOpacity="0.65" strokeWidth="2" />
            </svg>

            <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: "11px", minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "10px",
                  backgroundColor: "#FFFFFF",
                  border: `2px solid ${theme.greenAccentHex}`,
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
                      fontSize: "17px",
                      color: "#0F172A",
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
                    fontSize: "9px",
                    fontWeight: 700,
                    letterSpacing: "0.14em",
                    color: theme.greenAccentHex,
                    textTransform: "uppercase",
                    lineHeight: 1.15,
                  }}
                >
                  {theme.state === "retained" ? "RETAINED BY" : "SOLD TO"}
                </div>
                <div
                  style={{
                    fontFamily: DISPLAY_FONT,
                    fontSize: "21px",
                    fontWeight: 800,
                    letterSpacing: "0.02em",
                    color: "#FFFFFF",
                    lineHeight: 1.05,
                    wordBreak: "normal",
                    overflowWrap: "break-word",
                  }}
                >
                  {displayTeamName}
                </div>
              </div>
            </div>

            {formattedPrice && (
              <div style={{ position: "relative", zIndex: 1, textAlign: "right", flexShrink: 0 }}>
                <div
                  style={{
                    fontFamily: HEADLINE_FONT,
                    fontStyle: "italic",
                    fontSize: "35px",
                    lineHeight: 0.92,
                    letterSpacing: "0.02em",
                    color: theme.priceColor,
                  }}
                >
                  {formattedPrice}
                </div>
              </div>
            )}
          </div>
        ) : formattedPrice ? (
          <div
            style={{
              background: theme.acquisitionBg,
              border: `1.5px solid ${theme.acquisitionBorder}`,
              borderLeft: `5px solid ${theme.greenAccentHex}`,
              borderRadius: "11px",
              padding: "9px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div
              style={{
                fontFamily: LABEL_FONT,
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.16em",
                color: theme.greenAccentHex,
                textTransform: "uppercase",
              }}
            >
              BASE PRICE
            </div>
            <div
              style={{
                fontFamily: HEADLINE_FONT,
                fontStyle: "italic",
                fontSize: "35px",
                lineHeight: 0.92,
                letterSpacing: "0.02em",
                color: theme.priceColor,
              }}
            >
              {formattedPrice}
            </div>
          </div>
        ) : null}

        {/* ── 4. MINIMAL UNBOXED BIDWAR FOOTER (ZERO SPONSORS) ───────────── */}
        <footer
          style={{
            paddingTop: "6px",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
          }}
        >
          <span
            style={{
              fontFamily: LABEL_FONT,
              fontSize: "8.5px",
              fontWeight: 700,
              letterSpacing: "0.18em",
              color: "rgba(226, 232, 240, 0.6)",
              textTransform: "uppercase",
            }}
          >
            POWERED BY
          </span>
          {effectiveBrandLogo ? (
            <img
              src={effectiveBrandLogo}
              alt="BidWar"
              crossOrigin="anonymous"
              onError={() => setBrandLogoFailed(true)}
              style={{ height: "16px", width: "auto", objectFit: "contain", display: "block" }}
            />
          ) : (
            <span
              style={{
                fontFamily: HEADLINE_FONT,
                fontSize: "16px",
                letterSpacing: "0.08em",
                color: "#FFFFFF",
              }}
            >
              bidWAR
            </span>
          )}
        </footer>
      </div>
    </div>
  );
}

/**
 * Renders the canonical 540x675 collector card element at 2x scale (1080x1350 PNG).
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
    backgroundColor: ARENA_COBALT_DEEP,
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
