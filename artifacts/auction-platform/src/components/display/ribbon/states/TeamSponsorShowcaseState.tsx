import { memo } from "react";
import { cldUrl } from "@/lib/cloudinary";
import { getSponsorVisualTier, type SponsorVisualTier } from "../ribbon-data-adapter";
import { fitSingleLineCqH } from "../ribbon-fit";
import { useRibbonAspectRatio } from "../RibbonCanvasViewport";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";
import type { RibbonShowcaseKind, RibbonSponsorItem, RibbonTeamItem } from "../types";

export const TIER_STYLES: Record<
  SponsorVisualTier,
  {
    pillBg: string;
    pillText: string;
    glow: string;
    accent: string;
    divider: string;
    sponsorScale: number;
    useGoldText: boolean;
  }
> = {
  title: {
    pillBg: "linear-gradient(90deg, #F8FAFC 0%, #7DD3FC 100%)",
    pillText: "#07091E",
    glow: "rgba(56,189,248,0.58)",
    accent: "#38BDF8",
    divider: "linear-gradient(180deg, #F8FAFC 0%, #38BDF8 100%)",
    sponsorScale: 62,
    useGoldText: false,
  },
  co: {
    pillBg: "linear-gradient(90deg, #E2E8F0 0%, #7DD3FC 100%)",
    pillText: "#07091E",
    glow: "rgba(56,189,248,0.48)",
    accent: "#38BDF8",
    divider: "linear-gradient(180deg, #E2E8F0 0%, #38BDF8 100%)",
    sponsorScale: 58,
    useGoldText: false,
  },
  streaming: {
    pillBg: "linear-gradient(90deg, #EC4899 0%, #8B5CF6 100%)",
    pillText: "#FFFFFF",
    glow: "rgba(236,72,153,0.48)",
    accent: "#EC4899",
    divider: "linear-gradient(180deg, #F472B6 0%, #8B5CF6 100%)",
    sponsorScale: 56,
    useGoldText: false,
  },
  platinum: {
    pillBg: "linear-gradient(90deg, #F8FAFC 0%, #CBD5E1 100%)",
    pillText: "#07091E",
    glow: "rgba(226,232,240,0.42)",
    accent: "#CBD5E1",
    divider: "linear-gradient(180deg, #F8FAFC 0%, #94A3B8 100%)",
    sponsorScale: 56,
    useGoldText: false,
  },
  gold: {
    pillBg: "linear-gradient(90deg, #E0F2FE 0%, #38BDF8 100%)",
    pillText: "#07091E",
    glow: "rgba(56,189,248,0.48)",
    accent: "#38BDF8",
    divider: "linear-gradient(180deg, #E0F2FE 0%, #2563EB 100%)",
    sponsorScale: 56,
    useGoldText: false,
  },
  silver: {
    pillBg: "linear-gradient(90deg, #E5E7EB 0%, #9CA3AF 100%)",
    pillText: "#07091E",
    glow: "rgba(209,213,219,0.38)",
    accent: "#9CA3AF",
    divider: "linear-gradient(180deg, #E5E7EB 0%, #9CA3AF 100%)",
    sponsorScale: 54,
    useGoldText: false,
  },
  bronze: {
    pillBg: "linear-gradient(90deg, #FDBA74 0%, #C2410C 100%)",
    pillText: "#FFFFFF",
    glow: "rgba(251,146,60,0.4)",
    accent: "#FB923C",
    divider: "linear-gradient(180deg, #FDBA74 0%, #C2410C 100%)",
    sponsorScale: 54,
    useGoldText: false,
  },
  partner: {
    pillBg: "linear-gradient(90deg, #38BDF8 0%, #2563EB 100%)",
    pillText: "#FFFFFF",
    glow: "rgba(56,189,248,0.38)",
    accent: "#38BDF8",
    divider: "linear-gradient(180deg, #38BDF8 0%, #6366F1 100%)",
    sponsorScale: 54,
    useGoldText: false,
  },
};

/**
 * STATE 2 — SINGLE-ENTITY SHOWCASE (26:2 / 13:1 Broadcast Ribbon)
 *
 * Broadcast Rules:
 * - ONE entity per strip (either ONE Team OR ONE Sponsor — never two at once).
 * - Full-bleed edge-to-edge accent wash is painted by RibbonCanvasViewport
 *   outside safe-area padding so there are zero two-color side seams.
 * - Responsive single-line typography via fitSingleLineCqH ensures zero truncation
 *   even for long team names, long sponsor names, or long category labels.
 */
export const TeamSponsorShowcaseState = memo(function TeamSponsorShowcaseState({
  showcaseKind,
  team,
  sponsor,
  sponsors = [],
}: {
  showcaseKind: RibbonShowcaseKind;
  team: RibbonTeamItem | null;
  sponsor: RibbonSponsorItem | null;
  sponsors?: RibbonSponsorItem[];
}) {
  const ratio = useRibbonAspectRatio();
  if (showcaseKind === "sponsor-marquee" && sponsors.length > 0) {
    const durationSec = Math.max(18, sponsors.length * 4.5);
    return (
      <div className="bw-ribbon-enter-ltr relative flex h-full w-full items-center overflow-hidden">
        <div
          className="bw-ribbon-sponsor-marquee flex h-full flex-nowrap items-center"
          style={{ animationDuration: `${durationSec}s` }}
        >
          {[0, 1].map((dupIdx) => (
            <div
              key={dupIdx}
              aria-hidden={dupIdx === 1 || undefined}
              className="flex h-full flex-nowrap items-center gap-[2.4cqw] pr-[2.4cqw]"
            >
              {sponsors.map((item) => {
                const visualTier = getSponsorVisualTier(item.tier);
                const tierStyle = TIER_STYLES[visualTier];
                return (
                  <div
                    key={`${dupIdx}:${item.id}`}
                    className="flex h-full shrink-0 flex-nowrap items-center gap-[1.2cqw]"
                  >
                    <span
                      className="bw-ribbon-chamfer shrink-0 px-[1cqw] py-[9cqh] font-black uppercase tracking-[0.1em] whitespace-nowrap leading-none"
                      style={{
                        fontFamily: "var(--rb-font-label)",
                        fontSize: "20cqh",
                        background: tierStyle.pillBg,
                        color: tierStyle.pillText,
                      }}
                    >
                      {item.categoryLabel}
                    </span>

                    <RibbonImage
                      src={item.logoUrl}
                      alt={item.name}
                      adaptiveLogoPlate
                      className="h-[84cqh] w-auto max-w-[10.5cqw] shrink-0 object-contain"
                    />

                    <span
                      className={
                        tierStyle.useGoldText
                          ? "bw-ribbon-text-gold font-black uppercase leading-none tracking-[0.02em] whitespace-nowrap"
                          : "bw-ribbon-text-white font-black uppercase leading-none tracking-[0.02em] whitespace-nowrap"
                      }
                      style={{ fontSize: "40cqh" }}
                    >
                      {item.name}
                    </span>

                    <div
                      aria-hidden="true"
                      className="bw-ribbon-chamfer ml-[1.2cqw] h-[70cqh] w-[0.45cqw] shrink-0 opacity-80"
                      style={{ background: tierStyle.divider }}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (showcaseKind === "sponsor" && sponsor) {
    const visualTier = getSponsorVisualTier(sponsor.tier);
    const tierStyle = TIER_STYLES[visualTier];
    const hasLogo = Boolean(sponsor.logoUrl);

    return (
      <div className="bw-ribbon-enter-ltr relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
        {/* Left Chamfered Tier Accent */}
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[84cqh] w-[0.9cqw] shrink-0"
          style={{
            background: tierStyle.divider,
            boxShadow: `0 0 22px ${tierStyle.glow}`,
          }}
        />

        {/* Center: Single Sponsor — Category Pill + Full-Height Logo + Complete Name */}
        <div className="relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.8cqw] overflow-hidden">
          <span
            className="bw-ribbon-chamfer shrink-0 px-[1.3cqw] py-[10cqh] font-black uppercase tracking-[0.11em] whitespace-nowrap leading-none"
            style={{
              fontFamily: "var(--rb-font-label)",
              fontSize: fitSingleLineCqH(sponsor.categoryLabel, 20, {
                maxCqH: 18,
                minCqH: 10,
                charWidthEm: 0.78,
                ratio,
              }),
              background: tierStyle.pillBg,
              color: tierStyle.pillText,
              boxShadow: `0 0 20px ${tierStyle.glow}`,
            }}
          >
            {sponsor.categoryLabel}
          </span>

          <RibbonImage
            src={sponsor.logoUrl}
            alt={sponsor.name}
            adaptiveLogoPlate
            className="h-[88cqh] w-auto max-w-[12cqw] shrink-0 object-contain"
          />

          <RibbonFitText
            text={sponsor.name}
            initialFontSize={fitSingleLineCqH(sponsor.name, hasLogo ? 44 : 58, {
              maxCqH: tierStyle.sponsorScale,
              minCqH: 12,
              charWidthEm: 0.72,
              ratio,
            })}
            className={
              tierStyle.useGoldText
                ? "bw-ribbon-text-gold font-black uppercase tracking-[0.02em]"
                : "bw-ribbon-text-white font-black uppercase tracking-[0.02em]"
            }
          />
        </div>

        {/* Right Chamfered Tier Accent */}
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[84cqh] w-[0.9cqw] shrink-0"
          style={{
            background: tierStyle.divider,
            boxShadow: `0 0 22px ${tierStyle.glow}`,
          }}
        />
      </div>
    );
  }

  if (!team) return null;

  const teamAccent = team.color || "#38BDF8";

  return (
    <div className="bw-ribbon-enter-ltr relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
      {/* Left Chamfered Team-Color Accent */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer h-[84cqh] w-[0.9cqw] shrink-0"
        style={{
          background: teamAccent,
          boxShadow: `0 0 22px ${teamAccent}`,
        }}
      />

      {/* Center: Full-Height Team Logo + Complete Single-Line Team Name */}
      <div className="relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.8cqw] overflow-hidden">
        <RibbonImage
          src={team.logoUrl ? cldUrl(team.logoUrl, "teamLogo") : null}
          alt={team.name}
          adaptiveLogoPlate
          className="h-[88cqh] w-auto max-w-[11.5cqw] shrink-0 object-contain"
          fallback={
            <div
              className="bw-ribbon-chamfer flex h-[84cqh] w-[8.2cqw] shrink-0 items-center justify-center font-black uppercase text-white"
              style={{
                background: `linear-gradient(135deg, ${teamAccent} 0%, #0A0E2E 100%)`,
                fontSize: "40cqh",
                boxShadow: `0 0 22px ${teamAccent}`,
              }}
            >
              {team.short.slice(0, 3)}
            </div>
          }
        />

        <RibbonFitText
          text={team.name}
          initialFontSize={fitSingleLineCqH(team.name, team.logoUrl ? 68 : 74, {
            maxCqH: 68,
            minCqH: 12,
            charWidthEm: 0.72,
            ratio,
          })}
          className="bw-ribbon-text-white font-black uppercase tracking-[0.02em]"
        />
      </div>

      {/* Right Chamfered Team-Color Accent */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer h-[84cqh] w-[0.9cqw] shrink-0"
        style={{
          background: teamAccent,
          boxShadow: `0 0 22px ${teamAccent}`,
        }}
      />
    </div>
  );
});
