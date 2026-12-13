import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";
import type { LedView, LiveSponsorDTO } from "@/lib/led-view/types";
import {
  SPONSOR_CAROUSEL_FADE_MS,
  SPONSOR_CAROUSEL_HOLD_MS,
} from "@/lib/broadcast-canvas/constants";
import {
  getSideLedBadgeLabel,
  getSideLedKickerText,
  type SponsorBroadcastTier,
} from "@/lib/sponsor-broadcast-priority-styles";
import {
  preloadImageUrls,
  readSideSponsorCache,
  sponsorListSignature,
  writeSideSponsorCache,
} from "@/lib/side-sponsor-cache";
import { useSponsorLogoMeta } from "@/lib/broadcast-canvas/auto-crop-logo";
import { cldUrl } from "@/lib/cloudinary";
import { IplOrangeWave } from "../../ipl/IplOrangeWave";
import { useAspectCompensation } from "../../broadcast-canvas/use-aspect-compensation";
import { IplSideSurfaceShell } from "./IplSideChrome";

const TIER_SORT_RANK: Record<SponsorBroadcastTier, number> = {
  title: 0,
  co_sponsor: 1,
  normal: 2,
};

const CHAMFER_OUTER_CLIP =
  "polygon(36px 0, calc(100% - 36px) 0, 100% 36px, 100% calc(100% - 36px), calc(100% - 36px) 100%, 36px 100%, 0 calc(100% - 36px), 0 36px)";
const CHAMFER_INNER_CLIP =
  "polygon(32px 0, calc(100% - 32px) 0, 100% 32px, 100% calc(100% - 32px), calc(100% - 32px) 100%, 32px 100%, 0 calc(100% - 32px), 0 32px)";
const NAMEPLATE_CLIP =
  "polygon(20px 0, 100% 0, calc(100% - 20px) 100%, 0 100%)";

const STAGE_WIDTH = 956;
const STAGE_HEIGHT = 800;

export type IplSponsorTierVisual = {
  accentColor: string;
  secondaryColor: string;
  bevelGradient: string;
  innerChannelBg: string;
  innerStageBg: string;
  haloBg: string;
  stageShadow: string;
  nameGradient: string;
  badgeBg: string;
  badgeText: string;
  kickerColor: string;
  plaqueBorder: string;
  plaqueShadow: string;
  logoDropShadow: string;
  holdMs: number;
};

export function resolveIplSponsorTierVisual(tier: SponsorBroadcastTier): IplSponsorTierVisual {
  if (tier === "title") {
    return {
      accentColor: "#F5D77F",
      secondaryColor: "#A3E635",
      bevelGradient:
        "linear-gradient(135deg, #FEF9C3 0%, #F5D77F 24%, #FFFFFF 48%, #A3E635 74%, #F97316 100%)",
      innerChannelBg:
        "linear-gradient(145deg, rgba(254, 240, 138, 0.88) 0%, rgba(163, 230, 53, 0.78) 50%, rgba(56, 189, 248, 0.78) 100%)",
      innerStageBg:
        "radial-gradient(ellipse 90% 80% at 50% 42%, rgba(25, 45, 118, 0.88) 0%, rgba(10, 18, 56, 0.94) 68%, rgba(6, 11, 36, 0.97) 100%)",
      haloBg:
        "radial-gradient(circle, rgba(245, 215, 127, 0.34) 0%, rgba(163, 230, 53, 0.18) 42%, transparent 72%)",
      stageShadow:
        "drop-shadow(0 28px 58px rgba(2, 1, 16, 0.84)) drop-shadow(0 0 46px rgba(245, 215, 127, 0.32))",
      nameGradient:
        "linear-gradient(180deg, #FFFFFF 0%, #FEF3C7 48%, #F5D77F 100%)",
      badgeBg:
        "linear-gradient(135deg, rgba(245, 215, 127, 0.28) 0%, rgba(13, 25, 82, 0.96) 100%)",
      badgeText: "#FEF3C7",
      kickerColor: "#F5D77F",
      plaqueBorder: "3px solid rgba(245, 215, 127, 0.84)",
      plaqueShadow:
        "0 24px 56px rgba(0, 0, 0, 0.65), 0 0 44px rgba(245, 215, 127, 0.28)",
      logoDropShadow:
        "drop-shadow(0 0 24px rgba(245, 215, 127, 0.62)) drop-shadow(0 8px 20px rgba(0,0,0,0.65))",
      holdMs: SPONSOR_CAROUSEL_HOLD_MS + 1500,
    };
  }
  if (tier === "co_sponsor") {
    return {
      accentColor: "#38BDF8",
      secondaryColor: "#A3E635",
      bevelGradient:
        "linear-gradient(135deg, #FFFFFF 0%, #7DD3FC 30%, #CBD5E1 56%, #38BDF8 80%, #A3E635 100%)",
      innerChannelBg:
        "linear-gradient(145deg, rgba(186, 230, 253, 0.86) 0%, rgba(56, 189, 248, 0.86) 52%, rgba(29, 78, 216, 0.9) 100%)",
      innerStageBg:
        "radial-gradient(ellipse 90% 80% at 50% 42%, rgba(20, 42, 112, 0.86) 0%, rgba(10, 18, 56, 0.93) 68%, rgba(6, 11, 36, 0.97) 100%)",
      haloBg:
        "radial-gradient(circle, rgba(56, 189, 248, 0.28) 0%, rgba(163, 230, 53, 0.12) 46%, transparent 72%)",
      stageShadow:
        "drop-shadow(0 28px 54px rgba(2, 1, 16, 0.82)) drop-shadow(0 0 34px rgba(56, 189, 248, 0.26))",
      nameGradient:
        "linear-gradient(180deg, #FFFFFF 0%, #E0F2FE 56%, #7DD3FC 100%)",
      badgeBg:
        "linear-gradient(135deg, rgba(56, 189, 248, 0.24) 0%, rgba(13, 25, 82, 0.96) 100%)",
      badgeText: "#E0F2FE",
      kickerColor: "#7DD3FC",
      plaqueBorder: "2.5px solid rgba(125, 211, 252, 0.76)",
      plaqueShadow:
        "0 22px 50px rgba(0, 0, 0, 0.6), 0 0 32px rgba(56, 189, 248, 0.22)",
      logoDropShadow:
        "drop-shadow(0 0 18px rgba(56, 189, 248, 0.48)) drop-shadow(0 6px 16px rgba(0,0,0,0.62))",
      holdMs: SPONSOR_CAROUSEL_HOLD_MS + 500,
    };
  }
  return {
    accentColor: "#A3E635",
    secondaryColor: "#F97316",
    bevelGradient:
      "linear-gradient(135deg, #F1F5F9 0%, #94A3B8 28%, #E2E8F0 52%, #475569 78%, #CBD5E1 100%)",
    innerChannelBg:
      "linear-gradient(145deg, rgba(56, 189, 248, 0.82) 0%, rgba(29, 78, 216, 0.92) 50%, rgba(56, 189, 248, 0.68) 100%)",
    innerStageBg:
      "radial-gradient(ellipse 88% 78% at 50% 42%, rgba(16, 30, 88, 0.84) 0%, rgba(8, 14, 44, 0.92) 68%, rgba(6, 11, 36, 0.96) 100%)",
    haloBg:
      "radial-gradient(circle, rgba(56, 189, 248, 0.18) 0%, rgba(37, 99, 235, 0.08) 48%, transparent 72%)",
    stageShadow: "drop-shadow(0 26px 52px rgba(2, 1, 16, 0.78))",
    nameGradient:
      "linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 72%, #CBD5E1 100%)",
    badgeBg:
      "linear-gradient(135deg, rgba(30, 58, 138, 0.5) 0%, rgba(10, 18, 54, 0.96) 100%)",
    badgeText: "#F8FAFC",
    kickerColor: "#A3E635",
    plaqueBorder: "2px solid rgba(203, 213, 225, 0.6)",
    plaqueShadow: "0 20px 44px rgba(0, 0, 0, 0.58)",
    logoDropShadow: "drop-shadow(0 4px 14px rgba(0,0,0,0.6))",
    holdMs: SPONSOR_CAROUSEL_HOLD_MS,
  };
}

export function sortAndFilterIplSponsors(sponsors: readonly LiveSponsorDTO[]): LiveSponsorDTO[] {
  const valid = sponsors.filter((s) => s.logoUrl.trim() || s.name.trim());
  return [...valid].sort(
    (a, b) => TIER_SORT_RANK[a.tier ?? "normal"] - TIER_SORT_RANK[b.tier ?? "normal"],
  );
}

function getDynamicSponsorNameSize(
  name: string,
  baseSize: number,
  tier: SponsorBroadcastTier,
): number {
  const len = name.trim().length;
  const tierScale = tier === "title" ? 1.08 : tier === "co_sponsor" ? 1.03 : 1;
  let size = Math.round(baseSize * tierScale);
  if (len > 26) size = Math.round(size * 0.72);
  else if (len > 18) size = Math.round(size * 0.82);
  else if (len > 12) size = Math.round(size * 0.92);
  return size;
}

function useCachedIplSponsors(tournamentId: number, liveSponsors: LiveSponsorDTO[]) {
  const [sponsors, setSponsors] = useState<LiveSponsorDTO[]>(() => {
    const cached = tournamentId > 0 ? readSideSponsorCache(tournamentId) : null;
    if (cached?.length) return cached;
    return liveSponsors;
  });

  useEffect(() => {
    if (liveSponsors.length === 0) return;
    if (tournamentId <= 0) {
      setSponsors(liveSponsors);
      return;
    }

    const cached = readSideSponsorCache(tournamentId);
    if (cached && sponsorListSignature(cached) === sponsorListSignature(liveSponsors)) {
      setSponsors(cached);
      return;
    }

    writeSideSponsorCache(tournamentId, liveSponsors);
    setSponsors(liveSponsors);
  }, [liveSponsors, tournamentId]);

  return sponsors;
}

function computePlaqueBounds(
  aspectRatio: number,
  compensateX: number,
  maxBoxW: number,
  maxBoxH: number,
): { width: number; height: number } {
  const effectiveRatio = Math.max(0.45, Math.min(3.4, aspectRatio * compensateX));
  const padX = 44;
  const padY = 36;
  const innerMaxW = maxBoxW - padX;
  const innerMaxH = maxBoxH - padY;

  let imgW: number;
  let imgH: number;
  if (innerMaxW / innerMaxH > effectiveRatio) {
    imgH = innerMaxH;
    imgW = imgH * effectiveRatio;
  } else {
    imgW = innerMaxW;
    imgH = imgW / effectiveRatio;
  }

  return {
    width: Math.round(Math.max(460, Math.min(maxBoxW, imgW + padX))),
    height: Math.round(Math.max(320, Math.min(maxBoxH, imgH + padY))),
  };
}

function TierCrestIcon({ tier, color }: { tier: SponsorBroadcastTier; color: string }) {
  if (tier === "title") {
    return (
      <svg width="36" height="30" viewBox="0 0 28 24" fill="none" aria-hidden>
        <path
          d="M2.5 18.5L4.5 6.5L10.5 12L14 4L17.5 12L23.5 6.5L25.5 18.5H2.5Z"
          stroke={color}
          strokeWidth="2.2"
          strokeLinejoin="round"
          fill={color}
          fillOpacity="0.28"
        />
        <rect x="3" y="20.5" width="22" height="2" rx="1" fill={color} />
      </svg>
    );
  }
  if (tier === "co_sponsor") {
    return (
      <svg width="36" height="28" viewBox="0 0 28 22" fill="none" aria-hidden>
        <path
          d="M9.5 3L16 11L9.5 19L3 11L9.5 3Z"
          stroke={color}
          strokeWidth="2.2"
          fill={color}
          fillOpacity="0.24"
        />
        <path
          d="M18.5 3L25 11L18.5 19L12 11L18.5 3Z"
          stroke={color}
          strokeWidth="2.2"
          fill={color}
          fillOpacity="0.14"
        />
      </svg>
    );
  }
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2.5L20 6V12.2C20 16.9 16.6 20.6 12 22C7.4 20.6 4 16.9 4 12.2V6L12 2.5Z"
        stroke={color}
        strokeWidth="2.2"
        fill={color}
        fillOpacity="0.2"
      />
      <circle cx="12" cy="12" r="2.8" fill={color} />
    </svg>
  );
}

function StageCornerBrackets({ color }: { color: string }) {
  const strokeStyle: CSSProperties = {
    position: "absolute",
    width: 32,
    height: 32,
    pointerEvents: "none",
    zIndex: 4,
    opacity: 0.85,
  };
  return (
    <>
      <svg style={{ ...strokeStyle, top: 20, left: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M2 18V2H18" stroke={color} strokeWidth="2.8" />
      </svg>
      <svg style={{ ...strokeStyle, top: 20, right: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M10 2H26V18" stroke={color} strokeWidth="2.8" />
      </svg>
      <svg style={{ ...strokeStyle, bottom: 20, left: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M2 10V26H18" stroke={color} strokeWidth="2.8" />
      </svg>
      <svg style={{ ...strokeStyle, bottom: 20, right: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M10 26H26V10" stroke={color} strokeWidth="2.8" />
      </svg>
    </>
  );
}

function IplSponsorSlateLayer({
  sponsor,
  isExiting,
  compensateX,
}: {
  sponsor: LiveSponsorDTO;
  isExiting: boolean;
  compensateX: number;
}) {
  const tier = (sponsor.tier ?? "normal") as SponsorBroadcastTier;
  const visual = resolveIplSponsorTierVisual(tier);
  // Request high-resolution crisp image from Cloudinary when applicable (never downscale to 200px)
  const highResLogoUrl = useMemo(
    () => (sponsor.logoUrl ? cldUrl(sponsor.logoUrl, "sidePortrait") || sponsor.logoUrl : ""),
    [sponsor.logoUrl],
  );
  const logoMeta = useSponsorLogoMeta(highResLogoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [sponsor.logoUrl, sponsor.name]);

  const isLightCard = (logoMeta?.surface ?? "light-card") === "light-card";
  const plaque = computePlaqueBounds(
    logoMeta?.aspectRatio ?? 1.4,
    compensateX,
    STAGE_WIDTH - 52,
    STAGE_HEIGHT - 44,
  );

  const hasLogo = Boolean(sponsor.logoUrl) && !imgFailed;
  const badgeLabel = getSideLedBadgeLabel(sponsor.type, tier);
  const displayName = sponsor.name.trim() || "\u00a0";

  return (
    <div
      className={isExiting ? "broadcast-slate-exit" : "broadcast-slate-enter"}
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 44px",
        textAlign: "center",
        pointerEvents: "none",
      }}
    >
      {/* Tier Eyebrow with Expanding Hairlines & Vector Crest */}
      <div
        className={isExiting ? undefined : "broadcast-stagger-kicker"}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          height: 58,
          width: STAGE_WIDTH,
          marginBottom: 28,
        }}
      >
        <span
          className="broadcast-rule-expand"
          style={{
            flex: 1,
            maxWidth: 210,
            height: 3,
            background: `linear-gradient(90deg, transparent 0%, ${visual.accentColor} 100%)`,
          }}
        />
        <span style={{ display: "inline-flex", alignItems: "center", gap: 14 }}>
          <TierCrestIcon tier={tier} color={visual.accentColor} />
          <span
            className="led-label broadcast-sponsor-kicker"
            style={{
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: 48,
              lineHeight: 1,
              whiteSpace: "nowrap",
              color: visual.kickerColor,
              letterSpacing: tier === "title" ? "0.22em" : "0.18em",
              fontWeight: 900,
              textTransform: "uppercase",
              textShadow: "0 2px 14px rgba(2, 1, 16, 0.92)",
            }}
          >
            {getSideLedKickerText(tier)}
          </span>
        </span>
        <span
          className="broadcast-rule-expand"
          style={{
            flex: 1,
            maxWidth: 210,
            height: 3,
            background: `linear-gradient(90deg, ${visual.accentColor} 0%, transparent 100%)`,
          }}
        />
      </div>

      {/* Large IPL Style Hybrid Metallic + Electric-Blue Chamfered Stage */}
      <div
        className={isExiting ? undefined : "broadcast-stagger-stage"}
        style={{
          position: "relative",
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          filter: visual.stageShadow,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            clipPath: CHAMFER_OUTER_CLIP,
            background: visual.bevelGradient,
            overflow: "hidden",
          }}
        >
          <div className="broadcast-bevel-glint" aria-hidden />
        </div>

        <div
          style={{
            position: "absolute",
            inset: 3,
            clipPath: CHAMFER_INNER_CLIP,
            background: visual.innerChannelBg,
          }}
        />

        <div
          style={{
            position: "absolute",
            inset: 6,
            clipPath: CHAMFER_INNER_CLIP,
            background: visual.innerStageBg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <div className="broadcast-stage-gridlines" aria-hidden />

          <IplOrangeWave
            variant="outcome-sweep"
            className="absolute right-0 bottom-0 h-[210px] w-[72%] opacity-65 z-[1]"
          />

          <div
            aria-hidden
            style={{
              position: "absolute",
              width: tier === "title" ? "86%" : "80%",
              height: tier === "title" ? "86%" : "80%",
              borderRadius: "50%",
              background: visual.haloBg,
              pointerEvents: "none",
              zIndex: 1,
            }}
          />

          <StageCornerBrackets color={visual.accentColor} />

          {hasLogo ? (
            isLightCard ? (
              <div
                style={{
                  position: "relative",
                  zIndex: 3,
                  width: plaque.width,
                  height: plaque.height,
                  borderRadius: 20,
                  background: "#FFFFFF",
                  padding: "16px 22px",
                  boxSizing: "border-box",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: visual.plaqueBorder,
                  boxShadow: visual.plaqueShadow,
                  overflow: "hidden",
                }}
              >
                <div className="broadcast-sheen-effect broadcast-sheen-effect--subtle" aria-hidden />
                <img
                  src={logoMeta?.src || highResLogoUrl}
                  alt={sponsor.name || "Sponsor"}
                  onError={() => setImgFailed(true)}
                  decoding="async"
                  style={{
                    position: "relative",
                    zIndex: 2,
                    display: "block",
                    width: compensateX > 1 ? `${(100 / compensateX).toFixed(2)}%` : "100%",
                    height: "100%",
                    objectFit: "contain",
                    transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
                  }}
                />
              </div>
            ) : (
              <div
                style={{
                  position: "relative",
                  zIndex: 3,
                  width: STAGE_WIDTH - 68,
                  height: STAGE_HEIGHT - 64,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <img
                  src={logoMeta?.src || highResLogoUrl}
                  alt={sponsor.name || "Sponsor"}
                  onError={() => setImgFailed(true)}
                  decoding="async"
                  style={{
                    display: "block",
                    width: compensateX > 1 ? `${(100 / compensateX).toFixed(2)}%` : "100%",
                    height: "100%",
                    objectFit: "contain",
                    filter: visual.logoDropShadow,
                    transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
                  }}
                />
              </div>
            )
          ) : (
            <span
              className="broadcast-sponsor-name"
              style={{
                position: "relative",
                zIndex: 3,
                color: visual.accentColor,
                fontSize: 96,
                padding: "0 36px",
                fontWeight: 900,
              }}
            >
              {sponsor.name}
            </span>
          )}
        </div>
      </div>

      {/* Bold Brand Identity Zone */}
      <div
        className={isExiting ? undefined : "broadcast-stagger-identity"}
        style={{
          marginTop: 46,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: 28,
          padding: "0 16px",
        }}
      >
        <div
          role="heading"
          aria-level={1}
          className="led-player broadcast-sponsor-name"
          style={{
            margin: 0,
            padding: "0 12px",
            fontFamily: '"Barlow Condensed", var(--led-font-display, "Bebas Neue"), sans-serif',
            fontSize: getDynamicSponsorNameSize(sponsor.name, 112, tier),
            lineHeight: 0.96,
            letterSpacing: "0.03em",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word",
            color: tier === "title" ? "#FEF3C7" : "#FFFFFF",
            backgroundImage: visual.nameGradient,
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            fontWeight: 900,
            filter: "drop-shadow(0 6px 18px rgba(2, 1, 16, 0.92))",
          }}
        >
          {displayName}
        </div>

        {/* Bold Angled Broadcast Nameplate */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            maxWidth: 920,
            filter: "drop-shadow(0 12px 26px rgba(2, 1, 16, 0.7))",
          }}
        >
          <span
            className="led-status broadcast-category broadcast-sponsor-category-badge"
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              gap: 16,
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: 46,
              fontWeight: 900,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              padding: "16px 48px 16px 42px",
              clipPath: NAMEPLATE_CLIP,
              maxWidth: 920,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              color: visual.badgeText,
              background: visual.badgeBg,
              boxShadow:
                "0 12px 30px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
              textShadow: "0 2px 8px rgba(0, 0, 0, 0.9)",
              borderLeft: `8px solid ${visual.accentColor}`,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 11,
                height: 11,
                transform: "rotate(45deg)",
                background: visual.accentColor,
                flexShrink: 0,
              }}
            />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
              {badgeLabel}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * IPL STYLE SIDE LED — BRAND & SPONSOR SHOWCASE (1080×1920).
 * Digital LED-readable IPL broadcast header & footer framing a large, sharp
 * single-hero sponsor spotlight with glamoured Title & Co-Sponsor treatments.
 */
export const IplSideSponsorStage = memo(function IplSideSponsorStage({
  view,
  tournamentId,
  previewIndex,
}: {
  view: LedView;
  tournamentId: number;
  previewIndex?: number;
}) {
  const compensateX = useAspectCompensation();

  const sponsors = useCachedIplSponsors(tournamentId, view.sponsors ?? []);
  const entries = useMemo(() => sortAndFilterIplSponsors(sponsors), [sponsors]);
  const signature = useMemo(() => sponsorListSignature(entries), [entries]);

  const [index, setIndex] = useState(previewIndex ?? 0);
  const [exitingIndex, setExitingIndex] = useState<number | null>(null);
  const [cycleKey, setCycleKey] = useState(0);

  useEffect(() => {
    setIndex(previewIndex ?? 0);
    setExitingIndex(null);
    setCycleKey((k) => k + 1);
  }, [signature, previewIndex]);

  useEffect(() => {
    preloadImageUrls(
      entries.map((s) => (s.logoUrl ? cldUrl(s.logoUrl, "sidePortrait") || s.logoUrl : "")),
    );
  }, [entries]);

  const activeIndex = index % Math.max(1, entries.length);
  const current = entries[activeIndex];
  const exiting =
    exitingIndex !== null && exitingIndex !== activeIndex ? entries[exitingIndex] : null;
  const activeTier = (current?.tier ?? "normal") as SponsorBroadcastTier;
  const holdMs = resolveIplSponsorTierVisual(activeTier).holdMs;

  useEffect(() => {
    if (entries.length <= 1) return undefined;
    let exitClearTimer: ReturnType<typeof setTimeout> | undefined;
    const holdTimer = setTimeout(() => {
      setExitingIndex(activeIndex);
      setIndex((i) => (i + 1) % entries.length);
      setCycleKey((k) => k + 1);
      exitClearTimer = setTimeout(() => {
        setExitingIndex(null);
      }, SPONSOR_CAROUSEL_FADE_MS);
    }, holdMs);

    return () => {
      clearTimeout(holdTimer);
      if (exitClearTimer) clearTimeout(exitClearTimer);
    };
  }, [entries.length, activeIndex, holdMs]);

  return (
    <IplSideSurfaceShell view={view} frameVariant="canvas">
      <main className="relative z-10 flex-1 min-h-0 overflow-hidden">
        {entries.length > 0 && current ? (
          <>
            {exiting ? (
              <IplSponsorSlateLayer
                key={`exit-${exiting.name}-${exitingIndex}`}
                sponsor={exiting}
                isExiting
                compensateX={compensateX}
              />
            ) : null}
            <IplSponsorSlateLayer
              key={`active-${current.name}-${activeIndex}-${cycleKey}`}
              sponsor={current}
              isExiting={false}
              compensateX={compensateX}
            />
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-[60px] text-center">
            <div
              role="heading"
              aria-level={1}
              className="font-['Barlow_Condensed'] text-[88px] font-black uppercase tracking-[0.06em] !text-[#F8FAFC]/45"
              style={{ color: "rgba(248, 250, 252, 0.45)" }}
            >
              OFFICIAL PARTNERS
            </div>
            <p className="mt-4 font-['Space_Grotesk'] text-[32px] font-extrabold uppercase tracking-[0.12em] text-[#A3E635]">
              Partner showcase will appear here
            </p>
          </div>
        )}
      </main>
    </IplSideSurfaceShell>
  );
});
