import { useEffect, useId, useRef, useState } from "react";
import { Crown, Download, ImageDown, RefreshCw, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cldUrl } from "@/lib/cloudinary";
import { useBranding } from "@/hooks/use-branding";
import { getObsBroadcastLogoSrc, getObsBrandMarkSrc, OBS_BROADCAST_LOGO_FALLBACK } from "@/lib/brand-assets";
import { formatAuctionAmount, type AuctionUnit } from "@/lib/format";
import { loadDisplayFonts } from "@/lib/load-display-fonts";

export type ReportColumn = { key: string; label: string; width?: number };
export type ReportTeamMeta = {
  id: number;
  name: string;
  shortCode: string;
  color: string | null;
  logoUrl: string | null;
};
export type ReportSection = {
  heading?: string;
  teamMeta?: ReportTeamMeta;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
};
export type ReportSponsor = {
  name?: string;
  url: string;
};
export type ShowcaseReportData = {
  reportTitle: string;
  tournamentName: string;
  tournamentSport: string;
  tournamentLogoUrl?: string | null;
  tournamentSeason?: string | null;
  tournamentCity?: string | null;
  sponsors?: {
    titleSponsor: ReportSponsor | null;
    coSponsors: ReportSponsor[];
  };
  auctionUnit?: "rupee" | "points";
  generatedAt: string;
  filtersApplied: string[];
  summary?: { label: string; value: string }[];
  sections: ReportSection[];
};

const HEADLINE_FONT_STACK = "'Bebas Neue', 'Barlow Condensed', sans-serif";
const DISPLAY_FONT_STACK = "'Barlow Condensed', 'Space Grotesk', sans-serif";
const LABEL_FONT_STACK = "'Space Grotesk', 'Inter', sans-serif";

function loadPosterFonts(): void {
  loadDisplayFonts();
}

export function usePosterBranding() {
  const { logos, brandName, iconVersion } = useBranding();
  const logoSrc =
    getObsBroadcastLogoSrc(logos, iconVersion) ||
    getObsBrandMarkSrc(logos, iconVersion) ||
    OBS_BROADCAST_LOGO_FALLBACK;
  return { logoSrc, brandName: brandName || "BidWar" };
}

/**
 * Ensures fonts are loaded and captures the poster at a canonical 540px width
 * (scaled 2x -> crisp 1080px-wide PNG regardless of viewport width).
 */
export async function captureElementToBlob(element: HTMLElement): Promise<Blob> {
  loadPosterFonts();
  const html2canvas = (await import("html2canvas-pro")).default;
  await document.fonts.ready;
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    logging: false,
    backgroundColor: "#050814",
    onclone: (_doc, clonedEl) => {
      clonedEl.style.width = "540px";
      clonedEl.style.maxWidth = "540px";
      clonedEl.style.minWidth = "540px";
    },
  });
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Canvas toBlob failed"));
    }, "image/png");
  });
}

export async function captureAndDownloadElement(element: HTMLElement, filename: string) {
  loadPosterFonts();
  const html2canvas = (await import("html2canvas-pro")).default;
  await document.fonts.ready;
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    logging: false,
    backgroundColor: "#050814",
    onclone: (_doc, clonedEl) => {
      clonedEl.style.width = "540px";
      clonedEl.style.maxWidth = "540px";
      clonedEl.style.minWidth = "540px";
    },
  });
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.download = `${filename}.png`;
  a.href = url;
  a.click();
}

// ─── Color & Typography Helpers ──────────────────────────────────────────────

type Rgb = { r: number; g: number; b: number };

function parseHexColor(hex?: string | null): Rgb {
  if (!hex) return { r: 29, g: 78, b: 216 };
  const cleaned = hex.trim().replace(/^#/, "");
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return { r, g, b };
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return { r, g, b };
  }
  return { r: 29, g: 78, b: 216 };
}

function mixRgb(a: Rgb, b: Rgb, weightB: number): Rgb {
  const w = Math.max(0, Math.min(1, weightB));
  return {
    r: Math.round(a.r * (1 - w) + b.r * w),
    g: Math.round(a.g * (1 - w) + b.g * w),
    b: Math.round(a.b * (1 - w) + b.b * w),
  };
}

function rgbStr({ r, g, b }: Rgb, alpha = 1): string {
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getRelativeLuminance({ r, g, b }: Rgb): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Normalizes any user-picked team hex color into rich, crisp broadcast
 * gradients with guaranteed contrast for white names & electric-lime prices.
 */
export function getTeamBroadcastTheme(rawColor?: string | null) {
  const base = parseHexColor(rawColor);
  const darkNavy: Rgb = { r: 6, g: 12, b: 30 };
  const deepInk: Rgb = { r: 4, g: 7, b: 20 };
  const white: Rgb = { r: 255, g: 255, b: 255 };
  const lum = getRelativeLuminance(base);

  const richSurface =
    lum > 0.48
      ? mixRgb(base, darkNavy, 0.54)
      : lum < 0.04
      ? mixRgb(base, { r: 30, g: 64, b: 175 }, 0.38)
      : mixRgb(base, darkNavy, 0.18);
  const midSurface = mixRgb(richSurface, deepInk, 0.34);
  const deepSurface = mixRgb(richSurface, deepInk, 0.62);
  const glowTint = lum < 0.08 ? mixRgb(base, white, 0.45) : lum > 0.7 ? base : mixRgb(base, white, 0.24);
  const borderTint = mixRgb(glowTint, white, 0.28);

  // Team-tinted roster row tiers (alternating shades with high readability for white names & lime prices)
  const rosterEvenStart = mixRgb(richSurface, deepInk, 0.32);
  const rosterEvenEnd = mixRgb(midSurface, deepInk, 0.38);
  const rosterOddStart = mixRgb(midSurface, deepInk, 0.44);
  const rosterOddEnd = mixRgb(deepSurface, deepInk, 0.48);
  const portraitBacking = rgbStr(mixRgb(deepSurface, deepInk, 0.45), 0.82);

  return {
    baseCss: rgbStr(base),
    richSurface: rgbStr(richSurface),
    deepSurface: rgbStr(deepSurface),
    glowRgba: (alpha: number) => rgbStr(glowTint, alpha),
    borderRgba: (alpha: number) => rgbStr(borderTint, alpha),
    portraitBacking,
    ribbonGradient: `linear-gradient(105deg, ${rgbStr(richSurface, 0.96)} 0%, ${rgbStr(midSurface, 0.96)} 52%, ${rgbStr(deepSurface, 0.98)} 100%)`,
    ribbonGradientFlipped: `linear-gradient(255deg, ${rgbStr(richSurface, 0.96)} 0%, ${rgbStr(midSurface, 0.96)} 52%, ${rgbStr(deepSurface, 0.98)} 100%)`,
    rosterCardEven: `linear-gradient(105deg, ${rgbStr(rosterEvenStart, 0.92)} 0%, ${rgbStr(rosterEvenEnd, 0.94)} 100%)`,
    rosterCardOdd: `linear-gradient(105deg, ${rgbStr(rosterOddStart, 0.88)} 0%, ${rgbStr(rosterOddEnd, 0.92)} 100%)`,
    backdropGradient: `radial-gradient(ellipse 84% 44% at 50% 24%, ${rgbStr(glowTint, 0.28)} 0%, ${rgbStr(richSurface, 0.2)} 45%, transparent 72%), radial-gradient(ellipse at 18% 85%, ${rgbStr(richSurface, 0.28)} 0%, transparent 55%), linear-gradient(175deg, ${rgbStr(mixRgb(base, deepInk, 0.72))} 0%, ${rgbStr(deepSurface)} 48%, #040713 100%)`,
    squadBackdropGradient: `radial-gradient(ellipse 84% 40% at 50% 18%, ${rgbStr(glowTint, 0.3)} 0%, ${rgbStr(richSurface, 0.22)} 46%, transparent 74%), radial-gradient(ellipse 90% 52% at 50% 64%, ${rgbStr(glowTint, 0.2)} 0%, ${rgbStr(richSurface, 0.26)} 46%, transparent 78%), radial-gradient(ellipse 75% 26% at 50% 94%, ${rgbStr(glowTint, 0.16)} 0%, transparent 72%), linear-gradient(175deg, ${rgbStr(mixRgb(richSurface, deepInk, 0.42))} 0%, ${rgbStr(mixRgb(midSurface, deepInk, 0.46))} 54%, ${rgbStr(mixRgb(deepSurface, deepInk, 0.48))} 100%)`,
  };
}

function getTournamentTitleFontSize(name: string): number {
  const len = name.trim().length;
  if (len <= 16) return 31;
  if (len <= 24) return 27;
  if (len <= 34) return 24;
  if (len <= 44) return 21;
  return 18;
}

function getTeamTitleFontSize(name: string): number {
  const len = name.trim().length;
  if (len <= 14) return 30;
  if (len <= 22) return 25;
  if (len <= 30) return 21;
  return 18;
}

// ─── BidWar Signature Stadium Backdrop (Embossed Arena Mesh + Clean Depth) ────

function BidWarSignatureBackdrop({
  watermarkText,
  gradient,
  meshStroke = "#818CF8",
  vignetteAlpha = 0.72,
}: {
  watermarkText: string;
  gradient: string;
  meshStroke?: string;
  vignetteAlpha?: number;
}) {
  const patternId = useId().replace(/:/g, "");
  return (
    <>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: gradient,
          pointerEvents: "none",
        }}
      />

      {/* BidWar signature embossed stadium mesh + concentric broadcast rings */}
      <svg
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          opacity: 0.22,
        }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id={patternId} width="180" height="180" patternUnits="userSpaceOnUse">
            <path d="M0 90 L90 0 L180 90 L90 180 Z" fill="none" stroke={meshStroke} strokeOpacity="0.22" strokeWidth="0.9" />
            <path d="M0 0 L180 180 M180 0 L0 180" stroke={meshStroke} strokeOpacity="0.14" strokeWidth="0.8" />
            <circle cx="90" cy="90" r="22" fill="none" stroke={meshStroke} strokeOpacity="0.28" strokeWidth="1" />
            <circle cx="90" cy="90" r="46" fill="none" stroke="#60A5FA" strokeOpacity="0.2" strokeWidth="0.9" strokeDasharray="6 5" />
            <circle cx="90" cy="90" r="72" fill="none" stroke={meshStroke} strokeOpacity="0.16" strokeWidth="0.9" />
            <circle cx="0" cy="0" r="36" fill="none" stroke={meshStroke} strokeOpacity="0.18" strokeWidth="0.9" />
            <circle cx="180" cy="0" r="36" fill="none" stroke={meshStroke} strokeOpacity="0.18" strokeWidth="0.9" />
            <circle cx="0" cy="180" r="36" fill="none" stroke={meshStroke} strokeOpacity="0.18" strokeWidth="0.9" />
            <circle cx="180" cy="180" r="36" fill="none" stroke={meshStroke} strokeOpacity="0.18" strokeWidth="0.9" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>

      {/* Cool overhead arena spotlight + crisp edge vignette (zero yellow haze) */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            `radial-gradient(ellipse 76% 34% at 50% 8%, rgba(96, 165, 250, 0.14) 0%, transparent 65%), radial-gradient(ellipse 96% 92% at 50% 50%, transparent 45%, rgba(2, 4, 12, ${vignetteAlpha}) 100%)`,
          pointerEvents: "none",
        }}
      />

      {/* Subtle giant typographic watermark */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "126px",
          left: "-16px",
          right: "-16px",
          textAlign: "center",
          fontFamily: HEADLINE_FONT_STACK,
          fontWeight: 400,
          fontSize: "142px",
          lineHeight: 0.88,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.032)",
          pointerEvents: "none",
          userSelect: "none",
          wordBreak: "normal",
          overflowWrap: "break-word",
        }}
      >
        {watermarkText}
      </div>
    </>
  );
}

// ─── Custom Broadcast Graphic Elements ───────────────────────────────────────

function AthleticPlayerSilhouette({ accentColor = "#60A5FA" }: { accentColor?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 120 132" className="w-full h-full block" aria-hidden="true">
      <defs>
        <linearGradient id={`body-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F8FAFC" stopOpacity="0.95" />
          <stop offset="52%" stopColor="#CBD5E1" stopOpacity="0.88" />
          <stop offset="100%" stopColor={accentColor} stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id={`shade-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={accentColor} stopOpacity="0.48" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0.52" />
        </linearGradient>
      </defs>
      <path
        d="M60 11c9.2 0 16 6.8 16 16.2 0 5.6-1.9 10.7-5.1 14.2-2.4 2.6-6.4 4.4-10.9 4.4s-8.5-1.8-10.9-4.4C45.9 37.9 44 32.8 44 27.2 44 17.8 50.8 11 60 11z"
        fill={`url(#body-${uid})`}
      />
      <path
        d="M44.5 23.5c1.6-8.2 8-12.8 15.5-12.8 7.8 0 14 4.6 15.5 12.6-3.2-3-8.2-4.4-15.5-4.4-7.2 0-12.3 1.4-15.5 4.6z"
        fill={`url(#shade-${uid})`}
      />
      <path d="M51.5 43.5h17V55h-17z" fill={`url(#body-${uid})`} />
      <path
        d="M21 71c3.4-10.2 13.4-16 28.5-18.5L60 61l10.5-8.5C85.6 55 95.6 60.8 99 71l7 41c1 6-1.2 12-4 20H18c-2.8-8-5-14-4-20l7-41z"
        fill={`url(#body-${uid})`}
      />
      <path d="M47 53l13 13 13-13-4.2-1.2L60 60l-8.8-8.2z" fill={accentColor} opacity="0.9" />
      <path d="M23 73c11 4 21 15 24 31H20l3-31z" fill={`url(#shade-${uid})`} opacity="0.24" />
      <path d="M97 73c-11 4-21 15-24 31h27l-3-31z" fill={`url(#shade-${uid})`} opacity="0.24" />
    </svg>
  );
}

function BroadcastGavelIcon({ color = "#BFFF00", size = 26 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <g transform="rotate(-32 18 18)">
        <rect x="9" y="5" width="18" height="9" rx="2.5" fill={color} />
        <rect x="7" y="6" width="3" height="7" rx="1" fill="#FFFFFF" fillOpacity="0.65" />
        <rect x="26" y="6" width="3" height="7" rx="1" fill="#FFFFFF" fillOpacity="0.65" />
        <rect x="16" y="14" width="4" height="16" rx="1.8" fill={color} />
      </g>
      <rect x="16" y="29" width="16" height="3.5" rx="1.5" fill={color} />
    </svg>
  );
}

/**
 * Tournament-First Editorial Broadcast Header:
 * Starts directly with crisp Tournament Logo + Bold Tournament Name.
 */
function TournamentMasthead({
  data,
  tournamentLogoUrl,
  accentColor = "#BFFF00",
}: {
  data: ShowcaseReportData;
  tournamentLogoUrl?: string | null;
  accentColor?: string;
}) {
  const resolvedTournamentLogo = data.tournamentLogoUrl || tournamentLogoUrl || null;
  const tournamentTitle = (data.tournamentName || "TOURNAMENT").trim();
  const titleFontSize = getTournamentTitleFontSize(tournamentTitle);

  const metaParts = [
    data.tournamentSport ? String(data.tournamentSport).toUpperCase() : null,
    data.tournamentSeason ? String(data.tournamentSeason).toUpperCase() : null,
    data.tournamentCity ? String(data.tournamentCity).toUpperCase() : null,
  ].filter(Boolean);

  return (
    <div style={{ position: "relative", zIndex: 12, paddingBottom: "8px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
        {resolvedTournamentLogo && (
          <div
            style={{
              width: "68px",
              height: "68px",
              borderRadius: "10px",
              background: "#FFFFFF",
              border: "1.5px solid rgba(255, 255, 255, 0.35)",
              padding: "5px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: "0 8px 20px rgba(0, 0, 0, 0.48)",
            }}
          >
            <img
              src={cldUrl(resolvedTournamentLogo, "teamLogo")}
              alt={tournamentTitle}
              crossOrigin="anonymous"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                display: "block",
              }}
            />
          </div>
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              fontFamily: LABEL_FONT_STACK,
              fontSize: "10px",
              fontWeight: 700,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: accentColor,
              lineHeight: 1.2,
              display: "block",
            }}
          >
            {metaParts.join("  •  ") || "OFFICIAL TOURNAMENT"}
          </span>

          <div
            style={{
              fontFamily: DISPLAY_FONT_STACK,
              fontSize: `${titleFontSize}px`,
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              color: "#FFFFFF",
              marginTop: "3px",
              textShadow: "0 2px 10px rgba(0, 0, 0, 0.6)",
              wordBreak: "normal",
              overflowWrap: "break-word",
            }}
          >
            {tournamentTitle}
          </div>
        </div>
      </div>

      {/* Crisp Architectural Divider (Zero Fuzzy Glow) */}
      <div
        aria-hidden="true"
        style={{
          height: "1px",
          marginTop: "11px",
          background: "linear-gradient(90deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.12) 60%, transparent 100%)",
        }}
      />
    </div>
  );
}

/**
 * Clean Editorial Split Broadcast Footer (No outer box, no yellow glow, clear 2-tier sponsor hierarchy):
 * Left = Unboxed BidWar Brand Mark (`POWERED BY` + logo)
 * Right = Title Sponsor (Tier 1: larger crisp white plaque + prominent name) + Co-Sponsors (Tier 2: compact white plaques + clean names)
 */
function UnifiedSponsorsAndBidWarFooter({ data }: { data: ShowcaseReportData }) {
  const { logoSrc, brandName } = usePosterBranding();
  const titleSponsor = data.sponsors?.titleSponsor ?? null;
  const coSponsors = data.sponsors?.coSponsors ?? [];
  const hasSponsors = Boolean(titleSponsor) || coSponsors.length > 0;

  return (
    <div
      style={{
        position: "relative",
        zIndex: 12,
        marginTop: "auto",
        paddingTop: "8px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      {/* Crisp Architectural Hairline */}
      <div
        aria-hidden="true"
        style={{
          height: "1px",
          background: "linear-gradient(90deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.26) 50%, rgba(255,255,255,0.08) 100%)",
        }}
      />

      {/* Open Canvas Footer Row (Zero Outer Box) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: hasSponsors ? "space-between" : "center",
          gap: "14px",
        }}
      >
        {/* Left Anchor: Clean Unboxed BidWar Mark */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: hasSponsors ? "flex-start" : "center",
            gap: "4px",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontFamily: LABEL_FONT_STACK,
              fontSize: "7.5px",
              fontWeight: 700,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: "#94A3B8",
              lineHeight: 1,
            }}
          >
            POWERED BY
          </span>
          <img
            src={logoSrc}
            alt={brandName}
            crossOrigin="anonymous"
            style={{
              height: "34px",
              width: "auto",
              maxWidth: hasSponsors ? "122px" : "148px",
              objectFit: "contain",
              display: "block",
            }}
          />
        </div>

        {/* Right Anchor: 2-Tier Editorial Sponsor Hierarchy */}
        {hasSponsors && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "flex-end",
              gap: "10px",
              flexWrap: "wrap",
              flex: 1,
              minWidth: 0,
            }}
          >
            {/* Tier 1: Title Sponsor (Dominant Scale & Accent Edge, Clean Pure White Plate) */}
            {titleSponsor && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span
                  style={{
                    fontFamily: LABEL_FONT_STACK,
                    fontSize: "7.5px",
                    fontWeight: 700,
                    letterSpacing: "0.18em",
                    textTransform: "uppercase",
                    color: "#E2E8F0",
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  TITLE SPONSOR
                </span>
                <div
                  style={{
                    background: "#FFFFFF",
                    borderRadius: "6px",
                    padding: "3px 8px",
                    height: "52px",
                    minWidth: "96px",
                    maxWidth: "142px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderBottom: "3px solid #BFFF00",
                    boxShadow: "0 6px 14px rgba(0, 0, 0, 0.45)",
                  }}
                >
                  <img
                    src={cldUrl(titleSponsor.url, "sponsorLogo") || titleSponsor.url}
                    alt={titleSponsor.name || "Title Sponsor"}
                    crossOrigin="anonymous"
                    style={{
                      maxHeight: "44px",
                      maxWidth: "126px",
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      display: "block",
                    }}
                  />
                </div>
                {titleSponsor.name && (
                  <span
                    style={{
                      fontFamily: DISPLAY_FONT_STACK,
                      fontSize: "12px",
                      fontWeight: 800,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "#FFFFFF",
                      lineHeight: 1.05,
                      textAlign: "center",
                      maxWidth: "142px",
                      wordBreak: "normal",
                      overflowWrap: "break-word",
                    }}
                  >
                    {titleSponsor.name}
                  </span>
                )}
              </div>
            )}

            {/* Crisp Hairline Between Tiers */}
            {titleSponsor && coSponsors.length > 0 && (
              <div
                aria-hidden="true"
                style={{
                  width: "1px",
                  height: "62px",
                  background: "rgba(255, 255, 255, 0.16)",
                  alignSelf: "center",
                }}
              />
            )}

            {/* Tier 2: Co-Sponsors (Crisp Readable Subordinate Scale) */}
            {coSponsors.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span
                  style={{
                    fontFamily: LABEL_FONT_STACK,
                    fontSize: "7.5px",
                    fontWeight: 700,
                    letterSpacing: "0.18em",
                    textTransform: "uppercase",
                    color: "#94A3B8",
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {coSponsors.length === 1 ? "CO-SPONSOR" : "CO-SPONSORS"}
                </span>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap" }}>
                  {coSponsors.map((s, idx) => {
                    const plateMaxW = coSponsors.length >= 3 ? 88 : 98;
                    const imgMaxW = coSponsors.length >= 3 ? 74 : 84;
                    return (
                    <div
                      key={idx}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "3px",
                      }}
                    >
                      <div
                        style={{
                          background: "#FFFFFF",
                          borderRadius: "5px",
                          padding: "3px 7px",
                          height: "42px",
                          minWidth: "68px",
                          maxWidth: `${plateMaxW}px`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 4px 10px rgba(0, 0, 0, 0.35)",
                        }}
                      >
                        <img
                          src={cldUrl(s.url, "sponsorLogo") || s.url}
                          alt={s.name || `Co-Sponsor ${idx + 1}`}
                          crossOrigin="anonymous"
                          style={{
                            maxHeight: "34px",
                            maxWidth: `${imgMaxW}px`,
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                            display: "block",
                          }}
                        />
                      </div>
                      {s.name && (
                        <span
                          style={{
                            fontFamily: DISPLAY_FONT_STACK,
                            fontSize: "10px",
                            fontWeight: 700,
                            letterSpacing: "0.05em",
                            textTransform: "uppercase",
                            color: "#CBD5E1",
                            lineHeight: 1.05,
                            textAlign: "center",
                            maxWidth: `${plateMaxW + 8}px`,
                            wordBreak: "normal",
                            overflowWrap: "break-word",
                          }}
                        >
                          {s.name}
                        </span>
                      )}
                    </div>
                  );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 1. TOP 5 SOLD PLAYERS — BROADCAST LEADERBOARD RIBBONS ───────────────────

export function Top5ShowcasePoster({
  data,
  tournament,
}: {
  data: ShowcaseReportData;
  tournament: { name?: string; sport?: string; logoUrl?: string | null } | null;
}) {
  const unit: AuctionUnit = data.auctionUnit ?? "points";
  const posterRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    loadPosterFonts();
  }, []);

  const rows = data.sections[0]?.rows ?? [];
  if (rows.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground bg-card/40 rounded-xl border border-border/50 p-8 max-w-lg mx-auto">
        <Crown className="w-12 h-12 mx-auto mb-3 text-amber-400/40" />
        <p className="text-sm font-semibold text-foreground">No sold players found for this tournament.</p>
        <p className="text-xs text-muted-foreground mt-1">
          Once players are marked as sold, the top 5 highest bids will appear here automatically.
        </p>
      </div>
    );
  }

  const top5 = rows.slice(0, 5);
  const totalSpend = top5.reduce((s, p) => s + ((p.soldPrice ?? p.retainedPrice ?? 0) as number), 0);
  const isSingleHero = top5.length === 1;

  const handleDownload = async () => {
    if (!posterRef.current) return;
    setDownloading(true);
    try {
      const safeTournament = (data.tournamentName || "tournament").toLowerCase().replace(/[^a-z0-9]/g, "_");
      await captureAndDownloadElement(posterRef.current, `${safeTournament}_top_5_sold_players_poster`);
    } catch (e) {
      console.error(e);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 max-w-[540px] mx-auto no-print px-1">
        <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Broadcast 4:5 HD Poster (1080×1350 Export)
        </span>
        <Button
          size="sm"
          className="h-8 gap-1.5 bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-700 hover:to-yellow-700 text-white font-bold text-xs shadow-md"
          disabled={downloading}
          onClick={handleDownload}
        >
          {downloading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ImageDown className="w-3.5 h-3.5" />}
          Save Top 5 Poster (PNG)
        </Button>
      </div>

      {/* Poster Canvas */}
      <div
        ref={posterRef}
        data-poster-surface="true"
        data-testid="top5-showcase-poster"
        className="mx-auto w-full max-w-[540px] rounded-xl overflow-hidden shadow-2xl"
        style={{
          position: "relative",
          minHeight: "675px",
          padding: "20px 20px 16px",
          color: "#FFFFFF",
          fontFamily: LABEL_FONT_STACK,
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          backgroundColor: "#050814",
        }}
      >
        <BidWarSignatureBackdrop
          watermarkText={isSingleHero ? "#1 BID" : "TOP 5"}
          gradient="radial-gradient(ellipse 80% 42% at 50% 24%, rgba(55, 48, 163, 0.42) 0%, rgba(30, 58, 138, 0.24) 48%, transparent 74%), linear-gradient(174deg, #060B22 0%, #0A163D 46%, #040713 100%)"
        />

        <TournamentMasthead data={data} tournamentLogoUrl={tournament?.logoUrl} accentColor="#BFFF00" />

        {/* Editorial Headline Block (Bebas Neue + Space Grotesk) */}
        <div
          style={{
            position: "relative",
            zIndex: 12,
            textAlign: "center",
            paddingTop: "0px",
            paddingBottom: "2px",
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <span
              style={{
                fontFamily: HEADLINE_FONT_STACK,
                fontSize: "44px",
                lineHeight: 0.9,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "#FFFFFF",
                textShadow: "0 4px 14px rgba(0,0,0,0.55)",
              }}
            >
              {isSingleHero ? "TOP BID" : "TOP 5 BIDS"}
            </span>
            <BroadcastGavelIcon color="#BFFF00" size={30} />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "10px",
              marginTop: "2px",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontFamily: LABEL_FONT_STACK,
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: "#BFFF00",
              }}
            >
              HIGHEST SOLD PLAYERS
            </span>
            <span style={{ color: "rgba(255,255,255,0.28)", fontSize: "12px" }}>|</span>
            <span
              style={{
                fontFamily: LABEL_FONT_STACK,
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#E2E8F0",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              TOTAL: <strong style={{ color: "#FFFFFF", fontFamily: DISPLAY_FONT_STACK, fontSize: "14px", fontWeight: 900 }}>{formatAuctionAmount(totalSpend, unit)}</strong>
            </span>
          </div>
        </div>

        {/* Single-Player Signing Hero */}
        {isSingleHero ? (
          (() => {
            const p = top5[0];
            const theme = getTeamBroadcastTheme(p.teamColor as string | null | undefined);
            const price = (p.soldPrice ?? p.retainedPrice ?? 0) as number;
            const teamName = String(p.teamName || "Team");
            const teamShortCode = String(p.teamShortCode || teamName.slice(0, 3)).toUpperCase();
            const playerName = String(p.name || "Player");
            const roleText = p.role ? String(p.role).replace(/_/g, " ") : "";
            const subMeta = [roleText, p.categoryName ? String(p.categoryName) : null, p.city ? String(p.city) : null]
              .filter(Boolean)
              .join(" • ");

            return (
              <div
                style={{
                  position: "relative",
                  zIndex: 10,
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    position: "relative",
                    background: theme.ribbonGradient,
                    borderTop: "2px solid rgba(255,255,255,0.32)",
                    borderBottom: "2px solid rgba(255,255,255,0.2)",
                    borderRadius: "6px",
                    minHeight: "244px",
                    display: "flex",
                    alignItems: "stretch",
                    overflow: "visible",
                    boxShadow: "0 18px 36px rgba(0, 0, 0, 0.55)",
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      overflow: "hidden",
                      borderRadius: "6px",
                      pointerEvents: "none",
                    }}
                  >
                    {Boolean(p.teamLogoUrl) && (
                      <img
                        src={cldUrl(p.teamLogoUrl as string, "teamLogo")}
                        alt=""
                        crossOrigin="anonymous"
                        style={{
                          position: "absolute",
                          right: "110px",
                          top: "-18px",
                          width: "220px",
                          height: "220px",
                          objectFit: "contain",
                          opacity: 0.12,
                        }}
                      />
                    )}
                  </div>

                  <div
                    style={{
                      width: "168px",
                      position: "relative",
                      marginTop: "-22px",
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "flex-end",
                      justifyContent: "center",
                    }}
                  >
                    {p.photoUrl ? (
                      <img
                        src={cldUrl(p.photoUrl as string, "soldCard")}
                        alt={playerName}
                        crossOrigin="anonymous"
                        style={{
                          width: "100%",
                          height: "260px",
                          objectFit: "cover",
                          objectPosition: "top center",
                          borderRadius: "6px 0 0 6px",
                          display: "block",
                        }}
                      />
                    ) : (
                      <div style={{ width: "148px", height: "184px", marginBottom: "4px" }}>
                        <AthleticPlayerSilhouette accentColor={theme.glowRgba(0.95)} />
                      </div>
                    )}
                  </div>

                  <div
                    aria-hidden="true"
                    style={{
                      width: "9px",
                      marginLeft: "-5px",
                      marginRight: "14px",
                      background: "#BFFF00",
                      transform: "skewX(-14deg)",
                      flexShrink: 0,
                      zIndex: 2,
                    }}
                  />

                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "18px 16px 18px 2px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      position: "relative",
                      zIndex: 2,
                    }}
                  >
                    <div>
                      <span
                        style={{
                          background: "#BFFF00",
                          color: "#050814",
                          fontFamily: LABEL_FONT_STACK,
                          fontSize: "10px",
                          fontWeight: 700,
                          letterSpacing: "0.12em",
                          padding: "3px 10px",
                          transform: "skewX(-12deg)",
                          display: "inline-block",
                        }}
                      >
                        #1 HIGHEST BID
                      </span>
                    </div>

                    <div style={{ margin: "10px 0" }}>
                      <div
                        style={{
                          fontFamily: DISPLAY_FONT_STACK,
                          fontSize: "32px",
                          fontWeight: 900,
                          lineHeight: 0.98,
                          letterSpacing: "0.02em",
                          textTransform: "uppercase",
                          color: "#FFFFFF",
                          textShadow: "0 2px 10px rgba(0,0,0,0.55)",
                          wordBreak: "normal",
                          overflowWrap: "break-word",
                        }}
                      >
                        {playerName}
                      </div>
                      {subMeta && (
                        <div
                          style={{
                            fontFamily: LABEL_FONT_STACK,
                            fontSize: "10px",
                            fontWeight: 600,
                            letterSpacing: "0.1em",
                            textTransform: "uppercase",
                            color: "#CBD5E1",
                            marginTop: "4px",
                            wordBreak: "normal",
                            overflowWrap: "break-word",
                          }}
                        >
                          {subMeta}
                        </div>
                      )}
                      <div
                        style={{
                          fontFamily: HEADLINE_FONT_STACK,
                          fontSize: "40px",
                          lineHeight: 0.96,
                          color: "#BFFF00",
                          marginTop: "8px",
                          letterSpacing: "0.03em",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {formatAuctionAmount(price, unit)}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        paddingTop: "10px",
                        borderTop: "1px solid rgba(255,255,255,0.16)",
                      }}
                    >
                      <div
                        style={{
                          width: "44px",
                          height: "44px",
                          borderRadius: "6px",
                          background: "#FFFFFF",
                          padding: "3px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          boxShadow: "0 4px 10px rgba(0,0,0,0.4)",
                        }}
                      >
                        {p.teamLogoUrl ? (
                          <img
                            src={cldUrl(p.teamLogoUrl as string, "teamLogo")}
                            alt={teamName}
                            crossOrigin="anonymous"
                            style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                          />
                        ) : (
                          <span style={{ fontFamily: DISPLAY_FONT_STACK, fontSize: "16px", fontWeight: 900, color: "#0F172A" }}>
                            {teamShortCode}
                          </span>
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: LABEL_FONT_STACK, fontSize: "8.5px", fontWeight: 700, letterSpacing: "0.14em", color: "#94A3B8" }}>
                          ACQUIRED BY
                        </div>
                        <div
                          style={{
                            fontFamily: DISPLAY_FONT_STACK,
                            fontSize: "18px",
                            fontWeight: 900,
                            letterSpacing: "0.03em",
                            textTransform: "uppercase",
                            color: "#FFFFFF",
                            lineHeight: 1.05,
                            wordBreak: "normal",
                            overflowWrap: "break-word",
                          }}
                        >
                          {teamName}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          /* Alternating Zigzag Broadcast Ribbons (2 to 5 Players) */
          <div
            style={{
              position: "relative",
              zIndex: 10,
              display: "flex",
              flexDirection: "column",
              gap: top5.length <= 3 ? "20px" : "13px",
              marginTop: "10px",
              marginBottom: "4px",
              flex: 1,
              justifyContent: "center",
            }}
          >
            {top5.map((p, idx) => {
              const rank = idx + 1;
              const isHero = rank === 1;
              const isFlipped = idx % 2 === 1;
              const theme = getTeamBroadcastTheme(p.teamColor as string | null | undefined);
              const price = (p.soldPrice ?? p.retainedPrice ?? 0) as number;
              const teamName = String(p.teamName || "Team");
              const teamShortCode = String(p.teamShortCode || teamName.slice(0, 3)).toUpperCase();
              const playerName = String(p.name || "Player");
              const roleText = p.role ? String(p.role).replace(/_/g, " ") : "PLAYER";
              const ribbonHeight = isHero ? 88 : 74;
              const portraitHeight = isHero ? 104 : 88;

              const portraitZone = (
                <div
                  style={{
                    width: isHero ? "106px" : "92px",
                    height: `${ribbonHeight}px`,
                    position: "relative",
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                    zIndex: 3,
                  }}
                >
                  {p.photoUrl ? (
                    <img
                      src={cldUrl(p.photoUrl as string, "soldCard")}
                      alt={playerName}
                      crossOrigin="anonymous"
                      style={{
                        width: isHero ? "98px" : "86px",
                        height: `${portraitHeight}px`,
                        objectFit: "cover",
                        objectPosition: "top center",
                        borderRadius: "4px 4px 0 0",
                        display: "block",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
                      }}
                    />
                  ) : (
                    <div style={{ width: isHero ? "88px" : "76px", height: `${portraitHeight - 4}px` }}>
                      <AthleticPlayerSilhouette accentColor={isHero ? "#FFFFFF" : theme.glowRgba(0.95)} />
                    </div>
                  )}
                </div>
              );

              const slashDivider = (
                <div
                  aria-hidden="true"
                  style={{
                    width: "7px",
                    background: "#BFFF00",
                    transform: isFlipped ? "skewX(16deg)" : "skewX(-16deg)",
                    flexShrink: 0,
                    zIndex: 2,
                  }}
                />
              );

              const infoZone = (
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: isFlipped ? "8px 12px 8px 10px" : "8px 10px 8px 14px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    textAlign: isFlipped ? "right" : "left",
                    position: "relative",
                    zIndex: 2,
                  }}
                >
                  <div
                    style={{
                      fontFamily: DISPLAY_FONT_STACK,
                      fontSize: isHero ? "24px" : "20px",
                      fontWeight: 900,
                      lineHeight: 0.98,
                      letterSpacing: "0.02em",
                      textTransform: "uppercase",
                      color: "#FFFFFF",
                      textShadow: "0 2px 8px rgba(0,0,0,0.55)",
                      wordBreak: "normal",
                      overflowWrap: "break-word",
                    }}
                  >
                    {playerName}
                  </div>
                  <div
                    style={{
                      fontFamily: LABEL_FONT_STACK,
                      fontSize: "9px",
                      fontWeight: 700,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: "#E2E8F0",
                      marginTop: "2px",
                    }}
                  >
                    {roleText}
                  </div>
                  <div
                    style={{
                      fontFamily: HEADLINE_FONT_STACK,
                      fontSize: isHero ? "27px" : "23px",
                      lineHeight: 0.96,
                      color: "#BFFF00",
                      marginTop: "3px",
                      letterSpacing: "0.03em",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatAuctionAmount(price, unit)}
                  </div>
                </div>
              );

              const teamZone = (
                <div
                  style={{
                    width: isHero ? "116px" : "108px",
                    padding: "6px 8px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "3px",
                    flexShrink: 0,
                    position: "relative",
                    zIndex: 2,
                  }}
                >
                  <div
                    style={{
                      width: isHero ? "48px" : "42px",
                      height: isHero ? "48px" : "42px",
                      borderRadius: "6px",
                      background: "#FFFFFF",
                      padding: "3px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
                    }}
                  >
                    {p.teamLogoUrl ? (
                      <img
                        src={cldUrl(p.teamLogoUrl as string, "teamLogo")}
                        alt={teamName}
                        crossOrigin="anonymous"
                        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                      />
                    ) : (
                      <span style={{ fontFamily: DISPLAY_FONT_STACK, fontSize: "15px", fontWeight: 900, color: "#0F172A" }}>
                        {teamShortCode}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontFamily: DISPLAY_FONT_STACK,
                      fontSize: "11px",
                      fontWeight: 800,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      color: "#FFFFFF",
                      textAlign: "center",
                      lineHeight: 1.04,
                      wordBreak: "normal",
                      overflowWrap: "break-word",
                    }}
                  >
                    {teamName}
                  </div>
                </div>
              );

              return (
                <div
                  key={idx}
                  style={{
                    position: "relative",
                    minHeight: `${ribbonHeight}px`,
                    display: "flex",
                    alignItems: "stretch",
                    background: isFlipped ? theme.ribbonGradientFlipped : theme.ribbonGradient,
                    borderTop: isHero ? "1.5px solid rgba(255, 255, 255, 0.48)" : `1px solid ${theme.borderRgba(0.36)}`,
                    borderBottom: isHero ? "1.5px solid rgba(255, 255, 255, 0.25)" : `1px solid ${theme.borderRgba(0.22)}`,
                    borderRadius: "4px",
                    overflow: "visible",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.16), 0 8px 18px rgba(2, 6, 23, 0.52)",
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      overflow: "hidden",
                      borderRadius: "4px",
                      pointerEvents: "none",
                    }}
                  >
                    {Boolean(p.teamLogoUrl) && (
                      <img
                        src={cldUrl(p.teamLogoUrl as string, "teamLogo")}
                        alt=""
                        crossOrigin="anonymous"
                        style={{
                          position: "absolute",
                          [isFlipped ? "right" : "left"]: "84px",
                          top: "-18px",
                          width: "120px",
                          height: "120px",
                          objectFit: "contain",
                          opacity: 0.14,
                        }}
                      />
                    )}
                  </div>

                  <div
                    data-testid={`top5-rank-badge-${rank}`}
                    style={{
                      position: "absolute",
                      top: "-9px",
                      [isFlipped ? "right" : "left"]: isHero ? "118px" : "104px",
                      background: isHero ? "#FFFFFF" : "#BFFF00",
                      color: "#050814",
                      fontFamily: HEADLINE_FONT_STACK,
                      fontSize: "12px",
                      lineHeight: 1,
                      padding: "2px 8px",
                      transform: "skewX(-14deg)",
                      zIndex: 5,
                      boxShadow: "0 2px 6px rgba(0,0,0,0.45)",
                    }}
                  >
                    #{rank}
                  </div>

                  {isFlipped ? (
                    <>
                      {teamZone}
                      {infoZone}
                      {slashDivider}
                      {portraitZone}
                    </>
                  ) : (
                    <>
                      {portraitZone}
                      {slashDivider}
                      {infoZone}
                      {teamZone}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <UnifiedSponsorsAndBidWarFooter data={data} />
      </div>
    </div>
  );
}

// ─── 2. TEAM-WISE SOLD SQUAD SHOWCASE — FRANCHISE BROADCAST POSTERS ───────────

export function TeamSoldSquadShowcase({ data }: { data: ShowcaseReportData }) {
  const unit: AuctionUnit = data.auctionUnit ?? "points";
  const [selectedTeamTab, setSelectedTeamTab] = useState<string>("all");
  const [downloadingTeam, setDownloadingTeam] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const teamCardsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    loadPosterFonts();
  }, []);

  if (data.sections.length === 0 || data.sections.every((s) => s.rows.length === 0)) {
    return (
      <div className="text-center py-16 text-muted-foreground bg-card/40 rounded-xl border border-border/50 p-8 max-w-lg mx-auto">
        <Trophy className="w-12 h-12 mx-auto mb-3 text-muted-foreground/40" />
        <p className="text-sm font-semibold text-foreground">No sold/retained squad members found.</p>
        <p className="text-xs text-muted-foreground mt-1">
          Once players are sold or retained by teams, their squad rosters will appear here.
        </p>
      </div>
    );
  }

  const getSectionTeamName = (section: ReportSection, fallbackIdx: number) =>
    section.teamMeta?.name ||
    String(section.rows[0]?.teamName || section.heading?.split("(")[0]?.trim() || `Team ${fallbackIdx + 1}`);

  const handleDownloadSingleTeam = async (teamName: string) => {
    const el = teamCardsRef.current.get(teamName);
    if (!el) return;
    setDownloadingTeam(teamName);
    try {
      const safeTournament = (data.tournamentName || "tournament").toLowerCase().replace(/[^a-z0-9]/g, "_");
      const safeTeam = teamName.toLowerCase().replace(/[^a-z0-9]/g, "_");
      await captureAndDownloadElement(el, `${safeTournament}_${safeTeam}_squad_poster`);
    } catch (e) {
      console.error(e);
    } finally {
      setDownloadingTeam(null);
    }
  };

  const handleDownloadAllTeams = async () => {
    setDownloadingAll(true);
    try {
      const JSZipModule = await import("jszip");
      const JSZip = (JSZipModule as unknown as { default?: typeof JSZipModule }).default || JSZipModule;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const zip = new (JSZip as any)();
      const safeTournament = (data.tournamentName || "tournament").toLowerCase().replace(/[^a-z0-9]/g, "_");
      for (let idx = 0; idx < data.sections.length; idx++) {
        const section = data.sections[idx];
        if (!section.rows.length) continue;
        const teamName = getSectionTeamName(section, idx);
        const el = teamCardsRef.current.get(teamName);
        if (el) {
          const safeTeam = teamName.toLowerCase().replace(/[^a-z0-9]/g, "_");
          const blob = await captureElementToBlob(el);
          zip.file(`${safeTeam}_squad_poster.png`, blob);
        }
      }
      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.download = `${safeTournament}_all_team_posters.zip`;
      a.href = url;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    } finally {
      setDownloadingAll(false);
    }
  };

  const visibleSections =
    selectedTeamTab === "all"
      ? data.sections
      : data.sections.filter((s, idx) => getSectionTeamName(s, idx) === selectedTeamTab);

  return (
    <div className="space-y-6">
      {/* Team Tabs Selector & Batch Action Bar */}
      <div className="no-print bg-card/60 p-3.5 rounded-2xl border border-border/60 max-w-[540px] mx-auto flex flex-col gap-3 shadow-sm">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-primary" />
            <span className="text-xs font-bold text-foreground">Select Team Poster</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px] gap-1 font-semibold border-border/80"
            disabled={downloadingAll}
            onClick={handleDownloadAllTeams}
          >
            {downloadingAll ? <RefreshCw className="w-3 h-3 animate-spin text-primary" /> : <Download className="w-3 h-3 text-primary" />}
            Download All Teams ZIP ({data.sections.length})
          </Button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            size="sm"
            variant={selectedTeamTab === "all" ? "default" : "secondary"}
            className="h-7 px-2.5 text-xs font-semibold rounded-lg"
            onClick={() => setSelectedTeamTab("all")}
          >
            All Teams ({data.sections.length})
          </Button>
          {data.sections.map((section, idx) => {
            const teamName = getSectionTeamName(section, idx);
            const isActive = selectedTeamTab === teamName;
            return (
              <Button
                key={idx}
                size="sm"
                variant={isActive ? "default" : "outline"}
                className={`h-7 px-2.5 text-xs font-semibold rounded-lg ${isActive ? "bg-primary text-primary-foreground" : "border-border/70"}`}
                onClick={() => setSelectedTeamTab(teamName)}
              >
                {teamName}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Render Franchise Broadcast Posters */}
      <div className="space-y-8">
        {visibleSections.map((section, sIdx) => {
          if (!section.rows.length) return null;
          const firstRow = section.rows[0];
          const teamName = getSectionTeamName(section, sIdx);
          const teamLogoUrl = section.teamMeta?.logoUrl ?? (firstRow.teamLogoUrl as string | null);
          const teamShortCode = section.teamMeta?.shortCode ?? (firstRow.teamShortCode as string | null);
          const teamColor = section.teamMeta?.color ?? (firstRow.teamColor as string | null);
          const theme = getTeamBroadcastTheme(teamColor);

          const totalPlayers = section.rows.length;
          const totalSpent = section.rows.reduce((sum, p) => sum + ((p.soldPrice ?? p.retainedPrice ?? 0) as number), 0);

          const useHeroPlusGrid = totalPlayers === 1 || (totalPlayers >= 6 && totalPlayers % 2 === 1);
          const heroPlayer = useHeroPlusGrid ? section.rows[0] : null;
          const gridPlayers = useHeroPlusGrid ? section.rows.slice(1) : section.rows;
          const isSingleColGrid = totalPlayers >= 2 && totalPlayers <= 5;
          const isDenseGrid = gridPlayers.length >= 12;
          const isDownloadingThis = downloadingTeam === teamName;

          return (
            <div key={sIdx} className="space-y-3 max-w-[540px] mx-auto">
              <div className="flex items-center justify-between gap-2 px-1 no-print">
                <span className="text-xs font-bold text-foreground">{teamName} Squad Poster</span>
                <Button
                  size="sm"
                  className="h-8 gap-1.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold text-xs shadow-md"
                  disabled={isDownloadingThis}
                  onClick={() => handleDownloadSingleTeam(teamName)}
                >
                  {isDownloadingThis ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" /> : <ImageDown className="w-3.5 h-3.5" />}
                  Save {teamName} Poster (PNG)
                </Button>
              </div>

              {/* Team Broadcast Canvas */}
              <div
                ref={(el) => {
                  if (el) teamCardsRef.current.set(teamName, el);
                  else teamCardsRef.current.delete(teamName);
                }}
                data-poster-surface="true"
                data-testid="team-squad-poster"
                className="w-full rounded-xl overflow-hidden shadow-2xl"
                style={{
                  position: "relative",
                  minHeight: "675px",
                  padding: "18px 20px 15px",
                  color: "#FFFFFF",
                  fontFamily: LABEL_FONT_STACK,
                  display: "flex",
                  flexDirection: "column",
                  gap: isDenseGrid ? "9px" : "11px",
                  backgroundColor: "#050814",
                }}
              >
                <BidWarSignatureBackdrop
                  watermarkText={teamShortCode || teamName}
                  gradient={theme.squadBackdropGradient}
                  meshStroke={theme.glowRgba(0.95)}
                  vignetteAlpha={0.34}
                />

                <TournamentMasthead data={data} accentColor="#BFFF00" />

                {/* Franchise SQUAD Hero Title */}
                <div
                  style={{
                    position: "relative",
                    zIndex: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    paddingBottom: "8px",
                    borderBottom: `1px solid ${theme.borderRgba(0.32)}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        width: "64px",
                        height: "64px",
                        borderRadius: "10px",
                        background: "#FFFFFF",
                        border: `1.5px solid ${theme.borderRgba(0.6)}`,
                        padding: "4px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        boxShadow: "0 8px 20px rgba(0,0,0,0.48)",
                      }}
                    >
                      {teamLogoUrl ? (
                        <img
                          src={cldUrl(teamLogoUrl, "teamLogo")}
                          alt={teamName}
                          crossOrigin="anonymous"
                          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                        />
                      ) : (
                        <span style={{ fontFamily: DISPLAY_FONT_STACK, fontSize: "23px", fontWeight: 900, color: "#0F172A" }}>
                          {teamShortCode || "TM"}
                        </span>
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontFamily: DISPLAY_FONT_STACK,
                          fontSize: `${getTeamTitleFontSize(teamName)}px`,
                          fontWeight: 900,
                          lineHeight: 0.98,
                          letterSpacing: "0.02em",
                          textTransform: "uppercase",
                          color: "#FFFFFF",
                          textShadow: "0 2px 10px rgba(0,0,0,0.55)",
                          wordBreak: "normal",
                          overflowWrap: "break-word",
                        }}
                      >
                        {teamName}
                      </div>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "10px", marginTop: "2px", flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontFamily: HEADLINE_FONT_STACK,
                            fontSize: "34px",
                            lineHeight: 0.9,
                            letterSpacing: "0.06em",
                            textTransform: "uppercase",
                            color: "#BFFF00",
                          }}
                        >
                          SQUAD
                        </span>
                        <span
                          style={{
                            fontFamily: LABEL_FONT_STACK,
                            fontSize: "11px",
                            fontWeight: 700,
                            letterSpacing: "0.1em",
                            textTransform: "uppercase",
                            color: "#CBD5E1",
                          }}
                        >
                          {totalPlayers} {totalPlayers === 1 ? "PLAYER" : "PLAYERS"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Total Spent Callout */}
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div
                      style={{
                        fontFamily: LABEL_FONT_STACK,
                        fontSize: "8.5px",
                        fontWeight: 700,
                        letterSpacing: "0.14em",
                        textTransform: "uppercase",
                        color: "#94A3B8",
                      }}
                    >
                      TOTAL SPENT
                    </div>
                    <div
                      style={{
                        fontFamily: HEADLINE_FONT_STACK,
                        fontSize: "26px",
                        color: "#FFFFFF",
                        lineHeight: 1,
                        letterSpacing: "0.03em",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {formatAuctionAmount(totalSpent, unit)}
                    </div>
                  </div>
                </div>

                {/* Top Acquisition Hero Ribbon (1-player or odd >=7 squads) */}
                {heroPlayer && (
                  <div
                    style={{
                      position: "relative",
                      zIndex: 11,
                      marginTop: totalPlayers === 1 ? "auto" : "4px",
                      marginBottom: totalPlayers === 1 ? "auto" : "0px",
                      display: "flex",
                      alignItems: "stretch",
                      minHeight: totalPlayers === 1 ? "188px" : "70px",
                      background: theme.ribbonGradient,
                      borderTop: "1.5px solid rgba(255, 255, 255, 0.35)",
                      borderBottom: "1.5px solid rgba(255, 255, 255, 0.22)",
                      borderRadius: "6px",
                      overflow: "visible",
                      boxShadow: "0 12px 28px rgba(0, 0, 0, 0.48)",
                    }}
                  >
                    <div
                      style={{
                        width: totalPlayers === 1 ? "148px" : "76px",
                        height: totalPlayers === 1 ? "188px" : "70px",
                        position: "relative",
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "flex-end",
                        justifyContent: "center",
                      }}
                    >
                      {heroPlayer.photoUrl ? (
                        <img
                          src={cldUrl(heroPlayer.photoUrl as string, totalPlayers === 1 ? "soldCard" : "avatar")}
                          alt={String(heroPlayer.name)}
                          crossOrigin="anonymous"
                          style={{
                            width: totalPlayers === 1 ? "138px" : "70px",
                            height: totalPlayers === 1 ? "204px" : "80px",
                            objectFit: "cover",
                            objectPosition: "top center",
                            borderRadius: "4px 4px 0 0",
                            display: "block",
                          }}
                        />
                      ) : (
                        <div style={{ width: totalPlayers === 1 ? "132px" : "64px", height: totalPlayers === 1 ? "168px" : "74px" }}>
                          <AthleticPlayerSilhouette accentColor={theme.glowRgba(0.95)} />
                        </div>
                      )}
                    </div>

                    <div
                      aria-hidden="true"
                      style={{
                        width: totalPlayers === 1 ? "9px" : "7px",
                        marginLeft: totalPlayers === 1 ? "-4px" : "0px",
                        marginRight: totalPlayers === 1 ? "10px" : "0px",
                        background: "#BFFF00",
                        transform: "skewX(-16deg)",
                        flexShrink: 0,
                      }}
                    />

                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: totalPlayers === 1 ? "18px 16px 18px 12px" : "7px 12px",
                        display: "flex",
                        flexDirection: totalPlayers === 1 ? "column" : "row",
                        alignItems: totalPlayers === 1 ? "flex-start" : "center",
                        justifyContent: "space-between",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontFamily: LABEL_FONT_STACK,
                            fontSize: totalPlayers === 1 ? "9.5px" : "8px",
                            fontWeight: 700,
                            letterSpacing: "0.14em",
                            textTransform: "uppercase",
                            color: "#BFFF00",
                          }}
                        >
                          TOP FRANCHISE BUY
                        </div>
                        <div
                          style={{
                            fontFamily: DISPLAY_FONT_STACK,
                            fontSize: totalPlayers === 1 ? "30px" : "20px",
                            fontWeight: 900,
                            letterSpacing: "0.02em",
                            textTransform: "uppercase",
                            color: "#FFFFFF",
                            lineHeight: 1.02,
                            marginTop: totalPlayers === 1 ? "4px" : "0px",
                            wordBreak: "normal",
                            overflowWrap: "break-word",
                          }}
                        >
                          {String(heroPlayer.name)}
                        </div>
                        {Boolean(heroPlayer.role) && (
                          <div
                            style={{
                              fontFamily: LABEL_FONT_STACK,
                              fontSize: totalPlayers === 1 ? "10px" : "8.5px",
                              fontWeight: 600,
                              letterSpacing: "0.1em",
                              textTransform: "uppercase",
                              color: "#CBD5E1",
                              marginTop: "3px",
                            }}
                          >
                            {String(heroPlayer.role).replace(/_/g, " ")}
                          </div>
                        )}
                      </div>

                      <div style={{ textAlign: totalPlayers === 1 ? "left" : "right", flexShrink: 0 }}>
                        <div
                          style={{
                            fontFamily: HEADLINE_FONT_STACK,
                            fontSize: totalPlayers === 1 ? "36px" : "25px",
                            color: "#BFFF00",
                            lineHeight: 0.96,
                            letterSpacing: "0.03em",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {formatAuctionAmount((heroPlayer.soldPrice ?? heroPlayer.retainedPrice ?? 0) as number, unit)}
                        </div>
                        <div
                          style={{
                            fontFamily: LABEL_FONT_STACK,
                            fontSize: "8px",
                            fontWeight: 700,
                            letterSpacing: "0.12em",
                            textTransform: "uppercase",
                            color: "#E2E8F0",
                            marginTop: "2px",
                          }}
                        >
                          {String(heroPlayer.status || "sold").toUpperCase()}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Broadcast Roster Grid */}
                {gridPlayers.length > 0 && (
                  <div
                    style={{
                      position: "relative",
                      zIndex: 10,
                      display: "grid",
                      gridTemplateColumns: isSingleColGrid ? "1fr" : "repeat(2, minmax(0, 1fr))",
                      gap: isDenseGrid ? "4px 8px" : "5px 10px",
                      flex: 1,
                      alignContent: "start",
                    }}
                  >
                    {gridPlayers.map((p, pIdx) => {
                      const actualRank = useHeroPlusGrid ? pIdx + 2 : pIdx + 1;
                      const isTopBuyCard = !useHeroPlusGrid && pIdx === 0;
                      const status = String(p.status || "sold").toLowerCase();
                      const isRetained = status === "retained";
                      const price = (p.soldPrice ?? p.retainedPrice ?? 0) as number;
                      const playerName = String(p.name || "Player");
                      const roleStr = p.role ? String(p.role).replace(/_/g, " ") : "";

                      return (
                        <div
                          key={actualRank}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: isDenseGrid ? "7px" : "8px",
                            background: isTopBuyCard
                              ? theme.ribbonGradient
                              : pIdx % 2 === 0
                              ? theme.rosterCardEven
                              : theme.rosterCardOdd,
                            borderLeft: `3px solid ${isTopBuyCard ? "#FFFFFF" : "#BFFF00"}`,
                            borderTop: isTopBuyCard ? "1px solid rgba(255, 255, 255, 0.35)" : "1px solid rgba(255, 255, 255, 0.12)",
                            borderRight: isTopBuyCard ? "1px solid rgba(255, 255, 255, 0.16)" : `1px solid ${theme.borderRgba(0.2)}`,
                            borderBottom: isTopBuyCard ? "1px solid rgba(255, 255, 255, 0.25)" : `1px solid ${theme.borderRgba(0.22)}`,
                            borderRadius: "4px",
                            padding: isDenseGrid ? "4px 7px" : "5px 8px",
                            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
                          }}
                        >
                          <div
                            style={{
                              width: isDenseGrid ? "30px" : "34px",
                              height: isDenseGrid ? "32px" : "36px",
                              borderRadius: "4px",
                              background: theme.portraitBacking,
                              border: `1px solid ${theme.borderRgba(0.28)}`,
                              overflow: "hidden",
                              flexShrink: 0,
                              display: "flex",
                              alignItems: "flex-end",
                              justifyContent: "center",
                            }}
                          >
                            {p.photoUrl ? (
                              <img
                                src={cldUrl(p.photoUrl as string, "avatar")}
                                alt={playerName}
                                crossOrigin="anonymous"
                                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center", display: "block" }}
                              />
                            ) : (
                              <div style={{ width: "90%", height: "92%" }}>
                                <AthleticPlayerSilhouette accentColor={isTopBuyCard ? "#FFFFFF" : theme.glowRgba(0.9)} />
                              </div>
                            )}
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "4px" }}>
                              <div
                                style={{
                                  fontFamily: DISPLAY_FONT_STACK,
                                  fontSize: isSingleColGrid ? "17px" : isDenseGrid ? "14.5px" : "15.5px",
                                  fontWeight: 800,
                                  letterSpacing: "0.02em",
                                  textTransform: "uppercase",
                                  color: "#FFFFFF",
                                  lineHeight: 1.02,
                                  wordBreak: "normal",
                                  overflowWrap: "break-word",
                                }}
                              >
                                {playerName}
                              </div>
                              {isTopBuyCard ? (
                                <span
                                  style={{
                                    fontFamily: LABEL_FONT_STACK,
                                    fontSize: "7px",
                                    fontWeight: 700,
                                    color: "#050814",
                                    background: "#FFFFFF",
                                    padding: "1px 5px",
                                    borderRadius: "2px",
                                    flexShrink: 0,
                                  }}
                                >
                                  TOP BUY
                                </span>
                              ) : Boolean(p.jerseyNumber) ? (
                                <span
                                  style={{
                                    fontFamily: LABEL_FONT_STACK,
                                    fontSize: "8.5px",
                                    fontWeight: 600,
                                    color: "#94A3B8",
                                    flexShrink: 0,
                                  }}
                                >
                                  #{String(p.jerseyNumber)}
                                </span>
                              ) : null}
                            </div>

                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "6px",
                                marginTop: "1px",
                                flexWrap: "wrap",
                              }}
                            >
                              <span
                                style={{
                                  fontFamily: LABEL_FONT_STACK,
                                  fontSize: isDenseGrid ? "7.5px" : "8px",
                                  fontWeight: 600,
                                  letterSpacing: "0.06em",
                                  textTransform: "uppercase",
                                  color: "#CBD5E1",
                                  lineHeight: 1.15,
                                  wordBreak: "normal",
                                  overflowWrap: "break-word",
                                }}
                              >
                                {roleStr || "PLAYER"}
                              </span>

                              <div style={{ display: "flex", alignItems: "center", gap: "4px", marginLeft: "auto" }}>
                                {isRetained && (
                                  <span
                                    style={{
                                      fontFamily: LABEL_FONT_STACK,
                                      fontSize: "7px",
                                      fontWeight: 800,
                                      textTransform: "uppercase",
                                      color: "#67E8F9",
                                      background: "rgba(6, 182, 212, 0.16)",
                                      border: "1px solid rgba(103, 232, 249, 0.42)",
                                      padding: "1px 4px",
                                      borderRadius: "3px",
                                      letterSpacing: "0.05em",
                                      lineHeight: 1,
                                    }}
                                  >
                                    RET
                                  </span>
                                )}
                                <span
                                  style={{
                                    fontFamily: DISPLAY_FONT_STACK,
                                    fontSize: isSingleColGrid ? "16px" : isDenseGrid ? "14px" : "14.5px",
                                    fontWeight: 900,
                                    color: "#BFFF00",
                                    lineHeight: 1,
                                    fontVariantNumeric: "tabular-nums",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {formatAuctionAmount(price, unit)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <UnifiedSponsorsAndBidWarFooter data={data} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
