import { memo } from "react";
import { cldUrl } from "@/lib/cloudinary";
import { getSponsorVisualTier, type SponsorVisualTier } from "../ribbon-data-adapter";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonImage } from "../RibbonImage";
import type { RibbonSponsorItem, RibbonTeamItem } from "../types";

const TIER_STYLES: Record<
  SponsorVisualTier,
  {
    pillBg: string;
    pillText: string;
    glow: string;
    divider: string;
    sponsorScale: number;
    useGoldText: boolean;
  }
> = {
  title: {
    pillBg: "linear-gradient(90deg, #FFE28A 0%, #F5C542 100%)",
    pillText: "#07091E",
    glow: "rgba(245,197,66,0.55)",
    divider: "linear-gradient(180deg, #FFE28A 0%, #F5C542 100%)",
    sponsorScale: 48,
    useGoldText: true,
  },
  co: {
    pillBg: "linear-gradient(90deg, #E2E8F0 0%, #7DD3FC 100%)",
    pillText: "#07091E",
    glow: "rgba(56,189,248,0.48)",
    divider: "linear-gradient(180deg, #E2E8F0 0%, #38BDF8 100%)",
    sponsorScale: 44,
    useGoldText: false,
  },
  streaming: {
    pillBg: "linear-gradient(90deg, #EC4899 0%, #8B5CF6 100%)",
    pillText: "#FFFFFF",
    glow: "rgba(236,72,153,0.48)",
    divider: "linear-gradient(180deg, #F472B6 0%, #8B5CF6 100%)",
    sponsorScale: 42,
    useGoldText: false,
  },
  platinum: {
    pillBg: "linear-gradient(90deg, #F8FAFC 0%, #CBD5E1 100%)",
    pillText: "#07091E",
    glow: "rgba(226,232,240,0.42)",
    divider: "linear-gradient(180deg, #F8FAFC 0%, #94A3B8 100%)",
    sponsorScale: 42,
    useGoldText: false,
  },
  gold: {
    pillBg: "linear-gradient(90deg, #FDE047 0%, #CA8A04 100%)",
    pillText: "#07091E",
    glow: "rgba(250,204,21,0.44)",
    divider: "linear-gradient(180deg, #FDE047 0%, #CA8A04 100%)",
    sponsorScale: 42,
    useGoldText: true,
  },
  silver: {
    pillBg: "linear-gradient(90deg, #E5E7EB 0%, #9CA3AF 100%)",
    pillText: "#07091E",
    glow: "rgba(209,213,219,0.38)",
    divider: "linear-gradient(180deg, #E5E7EB 0%, #9CA3AF 100%)",
    sponsorScale: 40,
    useGoldText: false,
  },
  bronze: {
    pillBg: "linear-gradient(90deg, #FDBA74 0%, #C2410C 100%)",
    pillText: "#FFFFFF",
    glow: "rgba(251,146,60,0.4)",
    divider: "linear-gradient(180deg, #FDBA74 0%, #C2410C 100%)",
    sponsorScale: 40,
    useGoldText: false,
  },
  partner: {
    pillBg: "linear-gradient(90deg, #38BDF8 0%, #2563EB 100%)",
    pillText: "#FFFFFF",
    glow: "rgba(56,189,248,0.38)",
    divider: "linear-gradient(180deg, #38BDF8 0%, #6366F1 100%)",
    sponsorScale: 40,
    useGoldText: false,
  },
};

/**
 * STATE 2 — TEAM + SPONSOR SHOWCASE (Phase 5.2)
 * Clean, bold, single-line 13:1 broadcast layout:
 * - NO owner names (full horizontal width reclaimed for bigger, dominant team identity).
 * - One team + one prominent sponsor per frame.
 * - Full-height borderless logos, zero truncation, zero inner boxes.
 */
export const TeamSponsorShowcaseState = memo(function TeamSponsorShowcaseState({
  team,
  sponsor,
}: {
  team: RibbonTeamItem;
  sponsor: RibbonSponsorItem | null;
  teamIndex: number;
  teamCount: number;
}) {
  const teamAccent = team.color || "#38BDF8";
  const visualTier = sponsor ? getSponsorVisualTier(sponsor.tier) : "partner";

  const hasTeamOwnSponsor = Boolean(team.sponsorName || team.sponsorLogoUrl);
  const shownSponsorName = hasTeamOwnSponsor
    ? team.sponsorName || "TEAM SPONSOR"
    : sponsor?.name || null;
  const shownSponsorLogo = hasTeamOwnSponsor
    ? team.sponsorLogoUrl || null
    : sponsor?.logoUrl || null;
  const shownSponsorLabel = hasTeamOwnSponsor
    ? "TEAM SPONSOR"
    : sponsor?.categoryLabel || "OFFICIAL PARTNER";

  const tierStyle = hasTeamOwnSponsor ? TIER_STYLES.title : TIER_STYLES[visualTier];

  return (
    <div className="bw-ribbon-enter-ltr relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
      {/* Left Team-Color Stadium Energy Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-[-4%] w-[56%] opacity-40"
        style={{
          background: `linear-gradient(90deg, ${teamAccent} 0%, transparent 82%)`,
        }}
      />

      {/* Right Sponsor-Tier Subtle Glow Wash */}
      {shownSponsorName ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-[-4%] w-[48%] opacity-30"
          style={{
            background: `linear-gradient(270deg, ${tierStyle.glow} 0%, transparent 85%)`,
          }}
        />
      ) : null}

      {/* LEFT: FULL-HEIGHT TEAM LOGO + DOMINANT COMPLETE TEAM NAME */}
      <div className="relative z-10 flex flex-1 min-w-0 flex-nowrap items-center gap-[1.4cqw] overflow-hidden">
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[84cqh] w-[0.8cqw] shrink-0"
          style={{
            background: teamAccent,
            boxShadow: `0 0 22px ${teamAccent}`,
          }}
        />

        <RibbonImage
          src={team.logoUrl ? cldUrl(team.logoUrl, "teamLogo") : null}
          alt={team.name}
          className="h-[88cqh] w-auto max-w-[9.5cqw] shrink-0 object-contain"
          style={{
            filter: `drop-shadow(0 0 14px ${teamAccent}) drop-shadow(0 2px 6px rgba(0,0,0,0.65))`,
          }}
          fallback={
            <div
              className="bw-ribbon-chamfer flex h-[84cqh] w-[7.8cqw] shrink-0 items-center justify-center font-black uppercase text-white"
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

        <span
          className="bw-ribbon-text-white font-black uppercase leading-none tracking-[0.02em] whitespace-nowrap"
          style={{
            fontSize: fitSingleLineCqH(team.name, shownSponsorName ? 34 : 74, {
              maxCqH: 66,
              minCqH: 20,
              charWidthEm: 0.66,
            }),
          }}
        >
          {team.name}
        </span>
      </div>

      {/* CENTER: DIAGONAL GLOW DIVIDER */}
      {shownSponsorName ? (
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer relative z-10 h-[82cqh] w-[0.55cqw] shrink-0"
          style={{
            background: tierStyle.divider,
            boxShadow: `0 0 16px ${tierStyle.glow}`,
          }}
        />
      ) : null}

      {/* RIGHT: ONE PROMINENT SPONSOR — TIER PILL + FULL-HEIGHT LOGO + COMPLETE NAME */}
      {shownSponsorName ? (
        <div className="relative z-10 flex shrink-0 flex-nowrap items-center justify-end gap-[1.1cqw] max-w-[46cqw] overflow-hidden">
          <span
            className="bw-ribbon-chamfer shrink-0 px-[0.9cqw] py-[9cqh] font-black uppercase tracking-[0.11em] whitespace-nowrap leading-none"
            style={{
              fontFamily: "var(--rb-font-label)",
              fontSize: "14.5cqh",
              background: tierStyle.pillBg,
              color: tierStyle.pillText,
              boxShadow: `0 0 18px ${tierStyle.glow}`,
            }}
          >
            {shownSponsorLabel}
          </span>

          <RibbonImage
            src={shownSponsorLogo}
            alt={shownSponsorName}
            className="h-[88cqh] w-auto max-w-[10.5cqw] shrink-0 object-contain"
            style={{
              filter: `drop-shadow(0 0 12px ${tierStyle.glow}) drop-shadow(0 2px 6px rgba(0,0,0,0.55))`,
            }}
          />

          <span
            className={
              tierStyle.useGoldText
                ? "bw-ribbon-text-gold font-black uppercase leading-none tracking-[0.02em] whitespace-nowrap"
                : "bw-ribbon-text-white font-black uppercase leading-none tracking-[0.02em] whitespace-nowrap"
            }
            style={{
              fontSize: fitSingleLineCqH(shownSponsorName, shownSponsorLogo ? 23 : 32, {
                maxCqH: tierStyle.sponsorScale,
                minCqH: 18,
                charWidthEm: 0.66,
              }),
            }}
          >
            {shownSponsorName}
          </span>
        </div>
      ) : null}
    </div>
  );
});
