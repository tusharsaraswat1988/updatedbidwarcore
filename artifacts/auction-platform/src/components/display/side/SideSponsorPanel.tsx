import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";
import type { LedView, LiveSponsorDTO } from "@/lib/led-view/types";
import {
  BROADCAST_CANVAS_HEIGHT,
  BROADCAST_SAFE_LEFT,
  BROADCAST_SAFE_RIGHT,
  SIDE_LED_LAYOUT,
  SPONSOR_CAROUSEL_FADE_MS,
  SPONSOR_CAROUSEL_HOLD_MS,
} from "@/lib/broadcast-canvas/constants";
import {
  getSideLedBadgeLabel,
  getSideLedCategoryBadgeStyle,
  getSideLedKickerStyle,
  getSideLedKickerText,
  getSideLedNameSize,
  getSideLedNameStyle,
  getSideLedTierPalette,
  getSponsorLogoFilter,
  type SponsorBroadcastTier,
} from "@/lib/sponsor-broadcast-priority-styles";
import {
  preloadImageUrls,
  readSideSponsorCache,
  sponsorListSignature,
  writeSideSponsorCache,
} from "@/lib/side-sponsor-cache";
import { SideBroadcastHeader } from "../broadcast-canvas/SideBroadcastHeader";
import { SideDivider } from "../broadcast-canvas/SideDivider";
import { useSponsorLogoMeta } from "@/lib/broadcast-canvas/auto-crop-logo";
import { useAspectCompensation } from "../broadcast-canvas/use-aspect-compensation";
import { sidePanelShowsStatusBadge } from "./SideBreakBadge";

const TIER_SORT_RANK: Record<SponsorBroadcastTier, number> = {
  title: 0,
  co_sponsor: 1,
  normal: 2,
};

const CHAMFER_OUTER_CLIP =
  "polygon(34px 0, calc(100% - 34px) 0, 100% 34px, 100% calc(100% - 34px), calc(100% - 34px) 100%, 34px 100%, 0 calc(100% - 34px), 0 34px)";
const CHAMFER_INNER_CLIP =
  "polygon(31px 0, calc(100% - 31px) 0, 100% 31px, 100% calc(100% - 31px), calc(100% - 31px) 100%, 31px 100%, 0 calc(100% - 31px), 0 31px)";
const NAMEPLATE_CLIP =
  "polygon(18px 0, 100% 0, calc(100% - 18px) 100%, 0 100%)";
const DOCK_CLIP =
  "polygon(20px 0, calc(100% - 20px) 0, 100% 20px, 100% calc(100% - 20px), calc(100% - 20px) 100%, 20px 100%, 0 calc(100% - 20px), 0 20px)";

function sponsorTier(sponsor: LiveSponsorDTO): SponsorBroadcastTier {
  return sponsor.tier ?? "normal";
}

function getTierHoldMs(tier: SponsorBroadcastTier): number {
  if (tier === "title") return SPONSOR_CAROUSEL_HOLD_MS + 1500;
  if (tier === "co_sponsor") return SPONSOR_CAROUSEL_HOLD_MS + 500;
  return SPONSOR_CAROUSEL_HOLD_MS;
}

function getDynamicSponsorNameSize(
  name: string,
  baseSize: number,
  tier: SponsorBroadcastTier,
): number {
  const len = name.trim().length;
  let size = getSideLedNameSize(baseSize, tier);
  if (len > 26) size = Math.round(size * 0.72);
  else if (len > 18) size = Math.round(size * 0.82);
  else if (len > 13) size = Math.round(size * 0.92);
  return size;
}

function useCachedSponsors(tournamentId: number, liveSponsors: LiveSponsorDTO[]) {
  const [sponsors, setSponsors] = useState<LiveSponsorDTO[]>(() => {
    const cached = readSideSponsorCache(tournamentId);
    if (cached?.length) return cached;
    return liveSponsors;
  });

  useEffect(() => {
    if (liveSponsors.length === 0) return;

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

function useSponsorCarousel(sponsors: LiveSponsorDTO[]) {
  const entries = useMemo(() => {
    const valid = sponsors.filter((s) => s.logoUrl.trim() || s.name.trim());
    return [...valid].sort(
      (a, b) => TIER_SORT_RANK[sponsorTier(a)] - TIER_SORT_RANK[sponsorTier(b)],
    );
  }, [sponsors]);

  const [index, setIndex] = useState(0);
  const [exitingIndex, setExitingIndex] = useState<number | null>(null);
  const [cycleKey, setCycleKey] = useState(0);

  const signature = useMemo(() => sponsorListSignature(entries), [entries]);

  useEffect(() => {
    setIndex(0);
    setExitingIndex(null);
    setCycleKey((k) => k + 1);
  }, [signature]);

  const activeSponsor = entries[index];
  const holdMs = activeSponsor ? getTierHoldMs(sponsorTier(activeSponsor)) : SPONSOR_CAROUSEL_HOLD_MS;

  useEffect(() => {
    if (entries.length <= 1) return undefined;

    let exitClearTimer: ReturnType<typeof setTimeout> | undefined;
    const holdTimer = setTimeout(() => {
      setExitingIndex(index);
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
  }, [entries.length, index, holdMs]);

  return { entries, index, exitingIndex, cycleKey, holdMs };
}

function TierCrestIcon({ tier, color }: { tier: SponsorBroadcastTier; color: string }) {
  if (tier === "title") {
    return (
      <svg width="28" height="24" viewBox="0 0 28 24" fill="none" aria-hidden>
        <path
          d="M2.5 18.5L4.5 6.5L10.5 12L14 4L17.5 12L23.5 6.5L25.5 18.5H2.5Z"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={color}
          fillOpacity="0.22"
        />
        <rect x="3" y="20.5" width="22" height="2" rx="1" fill={color} />
      </svg>
    );
  }
  if (tier === "co_sponsor") {
    return (
      <svg width="28" height="22" viewBox="0 0 28 22" fill="none" aria-hidden>
        <path
          d="M9.5 3L16 11L9.5 19L3 11L9.5 3Z"
          stroke={color}
          strokeWidth="2"
          fill={color}
          fillOpacity="0.2"
        />
        <path
          d="M18.5 3L25 11L18.5 19L12 11L18.5 3Z"
          stroke={color}
          strokeWidth="2"
          fill={color}
          fillOpacity="0.12"
        />
      </svg>
    );
  }
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2.5L20 6V12.2C20 16.9 16.6 20.6 12 22C7.4 20.6 4 16.9 4 12.2V6L12 2.5Z"
        stroke={color}
        strokeWidth="2"
        fill={color}
        fillOpacity="0.16"
      />
      <circle cx="12" cy="12" r="2.5" fill={color} />
    </svg>
  );
}

function StageCornerBrackets({ color }: { color: string }) {
  const strokeStyle: CSSProperties = {
    position: "absolute",
    width: 28,
    height: 28,
    pointerEvents: "none",
    zIndex: 4,
    opacity: 0.72,
  };
  return (
    <>
      <svg style={{ ...strokeStyle, top: 20, left: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M2 18V2H18" stroke={color} strokeWidth="2.5" />
      </svg>
      <svg style={{ ...strokeStyle, top: 20, right: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M10 2H26V18" stroke={color} strokeWidth="2.5" />
      </svg>
      <svg style={{ ...strokeStyle, bottom: 20, left: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M2 10V26H18" stroke={color} strokeWidth="2.5" />
      </svg>
      <svg style={{ ...strokeStyle, bottom: 20, right: 26 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M10 26H26V10" stroke={color} strokeWidth="2.5" />
      </svg>
    </>
  );
}

function computePlaqueBounds(
  aspectRatio: number,
  compensateX: number,
  maxBoxW: number,
  maxBoxH: number,
): { width: number; height: number } {
  // Effective visual aspect ratio on the physical LED panel
  const effectiveRatio = Math.max(0.45, Math.min(3.4, aspectRatio * compensateX));
  const padX = 88;
  const padY = 64;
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
    width: Math.round(Math.max(380, Math.min(maxBoxW, imgW + padX))),
    height: Math.round(Math.max(250, Math.min(maxBoxH, imgH + padY))),
  };
}

function SponsorSlateLayer({
  sponsor,
  isExiting,
  compensateX,
}: {
  sponsor: LiveSponsorDTO;
  isExiting: boolean;
  compensateX: number;
}) {
  const tier = sponsorTier(sponsor);
  const palette = getSideLedTierPalette(tier);
  const logoMeta = useSponsorLogoMeta(sponsor.logoUrl);
  const L = SIDE_LED_LAYOUT;

  const isLightCard = (logoMeta?.surface ?? "light-card") === "light-card";
  const plaque = computePlaqueBounds(
    logoMeta?.aspectRatio ?? 1.4,
    compensateX,
    L.sponsorStageWidth - 96,
    L.sponsorStageHeight - 88,
  );

  const badgeLabel = getSideLedBadgeLabel(sponsor.type, tier);
  const displayName = sponsor.name.trim() || "\u00a0";

  return (
    <div
      className={isExiting ? "broadcast-slate-exit" : "broadcast-slate-enter"}
      style={{
        position: "absolute",
        left: BROADCAST_SAFE_LEFT,
        right: BROADCAST_SAFE_RIGHT,
        top: L.sponsorKickerTop,
        bottom: BROADCAST_CANVAS_HEIGHT - L.sponsorDockTop + 16,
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
          gap: 20,
          height: 48,
        }}
      >
        <span
          className="broadcast-rule-expand"
          style={{
            flex: 1,
            maxWidth: 180,
            height: 2,
            background: `linear-gradient(90deg, transparent 0%, ${palette.accentHex} 100%)`,
          }}
        />
        <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
          <TierCrestIcon tier={tier} color={palette.accentHex} />
          <span
            className="led-label broadcast-sponsor-kicker"
            style={{
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: L.sponsorKickerSize,
              lineHeight: 1,
              whiteSpace: "nowrap",
              ...getSideLedKickerStyle(tier),
            }}
          >
            {getSideLedKickerText(tier)}
          </span>
        </span>
        <span
          className="broadcast-rule-expand"
          style={{
            flex: 1,
            maxWidth: 180,
            height: 2,
            background: `linear-gradient(90deg, ${palette.accentHex} 0%, transparent 100%)`,
          }}
        />
      </div>

      {/* Two-Layer Metallic Chamfered Stage */}
      <div
        className={isExiting ? undefined : "broadcast-stagger-stage"}
        style={{
          position: "relative",
          margin: `${L.sponsorStageTop - L.sponsorKickerTop - 48}px auto 0`,
          width: L.sponsorStageWidth,
          height: L.sponsorStageHeight,
          filter: "drop-shadow(0 28px 54px rgba(0, 0, 0, 0.72))",
        }}
      >
        {/* Outer Metallic Bevel Frame */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            clipPath: CHAMFER_OUTER_CLIP,
            background: palette.bevelGradient,
            overflow: "hidden",
          }}
        >
          {/* Specular metallic edge sweep */}
          <div className="broadcast-bevel-glint" aria-hidden />
        </div>

        {/* Inner Obsidian Studio Glass */}
        <div
          style={{
            position: "absolute",
            inset: 3,
            clipPath: CHAMFER_INNER_CLIP,
            background: palette.innerStageBg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {/* Subtle architectural diagonal lines */}
          <div className="broadcast-stage-gridlines" aria-hidden />
          {/* Controlled studio key-light behind emblem */}
          <div
            aria-hidden
            style={{
              position: "absolute",
              width: "76%",
              height: "76%",
              borderRadius: "50%",
              background: `radial-gradient(circle, color-mix(in srgb, ${palette.accentHex} 16%, transparent) 0%, transparent 70%)`,
              pointerEvents: "none",
            }}
          />
          <StageCornerBrackets color={palette.accentHex} />

          {sponsor.logoUrl ? (
            isLightCard ? (
              /* Aspect-matched pure white studio plaque — zero two-tone seam, zero JPEG box shadow */
              <div
                style={{
                  position: "relative",
                  zIndex: 3,
                  width: plaque.width,
                  height: plaque.height,
                  borderRadius: 18,
                  background: "#FFFFFF",
                  padding: "26px 36px",
                  boxSizing: "border-box",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow:
                    "0 18px 42px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(15, 23, 42, 0.08)",
                  overflow: "hidden",
                }}
              >
                <div className="broadcast-sheen-effect broadcast-sheen-effect--subtle" aria-hidden />
                <img
                  src={logoMeta?.src || sponsor.logoUrl}
                  alt={sponsor.name || "Sponsor"}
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
              /* Transparent / dark-ready mark floated directly on studio obsidian */
              <div
                style={{
                  position: "relative",
                  zIndex: 3,
                  width: L.sponsorStageWidth - 110,
                  height: L.sponsorStageHeight - 100,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <img
                  src={logoMeta?.src || sponsor.logoUrl}
                  alt={sponsor.name || "Sponsor"}
                  style={{
                    display: "block",
                    width: compensateX > 1 ? `${(100 / compensateX).toFixed(2)}%` : "100%",
                    height: "100%",
                    objectFit: "contain",
                    filter: getSponsorLogoFilter(tier),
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
                color: palette.accentHex,
                fontSize: 78,
                padding: "0 36px",
                fontWeight: 800,
              }}
            >
              {sponsor.name}
            </span>
          )}
        </div>
      </div>

      {/* Flex-Flow Identity Zone: 2-line Sponsor Name can NEVER collide with Category Nameplate */}
      <div
        className={isExiting ? undefined : "broadcast-stagger-identity"}
        style={{
          marginTop: 38,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: L.sponsorNameGap,
          padding: "0 16px",
        }}
      >
        <h2
          className="led-player broadcast-sponsor-name"
          style={{
            margin: 0,
            padding: "0 12px",
            fontFamily: '"Barlow Condensed", var(--led-font-display, "Bebas Neue"), sans-serif',
            fontSize: getDynamicSponsorNameSize(sponsor.name, L.sponsorNameSize, tier),
            lineHeight: 1.0,
            letterSpacing: "0.04em",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word",
            ...getSideLedNameStyle(tier),
          }}
        >
          {displayName}
        </h2>

        {/* Angled Broadcast Nameplate */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            maxWidth: 880,
            filter: "drop-shadow(0 10px 24px rgba(0, 0, 0, 0.55))",
          }}
        >
          <span
            className="led-status broadcast-category broadcast-sponsor-category-badge"
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              gap: 14,
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: L.sponsorCategorySize,
              fontWeight: 800,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              padding: "14px 42px 14px 38px",
              clipPath: NAMEPLATE_CLIP,
              maxWidth: 880,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              ...getSideLedCategoryBadgeStyle(tier),
              border: "none",
              borderLeft: `6px solid ${palette.accentHex}`,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 8,
                height: 8,
                transform: "rotate(45deg)",
                background: palette.dotColor,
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

function PartnerShowcaseDock({
  entries,
  activeIndex,
  cycleKey,
  holdMs,
}: {
  entries: LiveSponsorDTO[];
  activeIndex: number;
  cycleKey: number;
  holdMs: number;
}) {
  if (entries.length === 0) return null;

  const current = entries[activeIndex];
  const next = entries.length > 1 ? entries[(activeIndex + 1) % entries.length] : null;
  const tier = current ? sponsorTier(current) : "normal";
  const palette = getSideLedTierPalette(tier);

  const idxText = `${String(activeIndex + 1).padStart(2, "0")} / ${String(entries.length).padStart(2, "0")}`;

  return (
    <div
      style={{
        position: "absolute",
        left: BROADCAST_SAFE_LEFT + 20,
        right: BROADCAST_SAFE_RIGHT + 20,
        top: SIDE_LED_LAYOUT.sponsorDockTop,
        clipPath: DOCK_CLIP,
        background:
          "linear-gradient(180deg, rgba(14, 21, 38, 0.88) 0%, rgba(7, 11, 22, 0.94) 100%)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        padding: "22px 32px 24px",
        boxShadow: "0 18px 42px rgba(0, 0, 0, 0.55)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 20,
          marginBottom: 18,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <span
            aria-hidden
            style={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: palette.accentHex,
              boxShadow: `0 0 12px ${palette.accentHex}`,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: 27,
              fontWeight: 800,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "rgba(255, 255, 255, 0.92)",
              fontVariantNumeric: "tabular-nums",
              whiteSpace: "nowrap",
            }}
          >
            Partner {idxText}
          </span>
        </div>

        {next ? (
          <span
            style={{
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: 26,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "rgba(255, 255, 255, 0.68)",
              minWidth: 0,
              flex: 1,
              textAlign: "right",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            Next: <strong style={{ color: "rgba(255, 255, 255, 0.96)" }}>{next.name}</strong>
          </span>
        ) : null}
      </div>

      {/* Real-time countdown progress bar + segmented partner indicators */}
      {entries.length > 1 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {entries.map((entry, idx) => {
            const isActive = idx === activeIndex;
            const entryTier = sponsorTier(entry);
            const entryPalette = getSideLedTierPalette(entryTier);
            return (
              <div
                key={`${entry.name}-${idx}`}
                style={{
                  position: "relative",
                  flex: isActive ? 2.4 : 1,
                  height: 10,
                  borderRadius: 999,
                  background: "rgba(255, 255, 255, 0.16)",
                  overflow: "hidden",
                  transition: "flex 350ms cubic-bezier(0.16, 1, 0.3, 1)",
                }}
              >
                {isActive ? (
                  <div
                    key={cycleKey}
                    className="broadcast-dock-progress-fill"
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 999,
                      background: entryPalette.accentHex,
                      transformOrigin: "left center",
                      animationDuration: `${holdMs}ms`,
                    }}
                  />
                ) : idx < activeIndex ? (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 999,
                      background: "rgba(255, 255, 255, 0.36)",
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Broadcast-grade portrait sponsor spotlight — fixed canvas layout (1080×1920).
 */
export const SideSponsorPanel = memo(function SideSponsorPanel({
  view,
  tournamentId,
}: {
  view: LedView;
  tournamentId: number;
}) {
  const { tournament, branding } = view;
  const sponsors = useCachedSponsors(tournamentId, view.sponsors ?? []);
  const { entries, index, exitingIndex, cycleKey, holdMs } = useSponsorCarousel(sponsors);
  const compensateX = useAspectCompensation();

  useEffect(() => {
    preloadImageUrls(entries.map((s) => s.logoUrl));
  }, [entries]);

  const current = entries[index];
  const exiting = exitingIndex !== null && exitingIndex !== index ? entries[exitingIndex] : null;
  const showStatusBadge = sidePanelShowsStatusBadge(view);
  const L = SIDE_LED_LAYOUT;

  return (
    <>
      <SideBroadcastHeader tournamentName={tournament.name} isTrial={tournament.isTrial} />
      <SideDivider ornament />

      {entries.length > 0 && current ? (
        <>
          {exiting ? (
            <SponsorSlateLayer
              key={`exit-${exiting.name}-${exitingIndex}`}
              sponsor={exiting}
              isExiting
              compensateX={compensateX}
            />
          ) : null}
          <SponsorSlateLayer
            key={`active-${current.name}-${index}-${cycleKey}`}
            sponsor={current}
            isExiting={false}
            compensateX={compensateX}
          />
          {!showStatusBadge ? (
            <PartnerShowcaseDock
              entries={entries}
              activeIndex={index}
              cycleKey={cycleKey}
              holdMs={holdMs}
            />
          ) : null}
        </>
      ) : (
        <div
          style={{
            position: "absolute",
            left: 60,
            right: 60,
            top: L.emptyStateTop,
            textAlign: "center",
          }}
        >
          <p
            className="broadcast-tournament-name"
            style={{
              fontFamily: 'var(--led-font-display, "Bebas Neue", sans-serif)',
              fontSize: 80,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: "rgba(255,255,255,0.28)",
              margin: 0,
            }}
          >
            OFFICIAL PARTNERS
          </p>
          <p
            className="broadcast-kicker broadcast-sponsor-kicker"
            style={{
              marginTop: 16,
              fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
              fontSize: 32,
              fontWeight: 700,
              opacity: 0.55,
            }}
          >
            Partner showcase will appear here
          </p>
        </div>
      )}

      <p
        className="led-label broadcast-kicker broadcast-sponsor-footer"
        style={{
          position: "absolute",
          left: 60,
          right: 60,
          top: L.sponsorFooterTop,
          margin: 0,
          textAlign: "center",
          fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
          fontSize: L.sponsorFooterSize,
          fontWeight: 700,
          letterSpacing: "0.16em",
          color: "rgba(255, 255, 255, 0.68)",
        }}
      >
        {branding?.poweredByText ?? "Powered by BidWar"}
      </p>
    </>
  );
});
