import { memo, useState } from "react";
import type { LedView, LiveSponsorDTO } from "@/lib/led-view/types";
import { useBranding } from "@/hooks/use-branding";
import { cldUrl } from "@/lib/cloudinary";
import { getBrandLogoAlt, getBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { ChyronTickerScroller } from "../v1/ChyronTickerScroller";
import { IPL_CHAMFER_SM_CLIP } from "./IplStageFrame";

const chyronPreset = getBrandSurfacePreset("led-chyron");

function sponsorInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "SP";
  if (words.length === 1) return words[0]!.slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
}

const IplChyronSponsorSegment = memo(function IplChyronSponsorSegment({
  sponsor,
}: {
  sponsor: LiveSponsorDTO;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const hasLogo = Boolean(sponsor.logoUrl) && !imgFailed;

  return (
    <div className="flex items-center shrink-0 h-full">
      <div className="flex items-center gap-[0.7cqw] px-[0.85cqw] py-[0.35cqh] rounded bg-[#101C56]/85 border border-blue-400/30 shrink-0">
        {hasLogo ? (
          <div className="h-[3.4cqh] w-[5.2cqw] rounded-sm bg-white px-[0.35cqw] py-[0.2cqh] flex items-center justify-center shrink-0">
            <img
              src={cldUrl(sponsor.logoUrl, "teamLogo") || sponsor.logoUrl}
              alt={sponsor.name}
              onError={() => setImgFailed(true)}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        ) : (
          <div className="h-[3.4cqh] w-[5.2cqw] rounded-sm bg-[#1E2A78] border border-blue-300/40 px-[0.35cqw] flex items-center justify-center shrink-0">
            <span className="font-['Barlow_Condensed'] text-[clamp(0.85rem,1.05cqw,1.2rem)] font-extrabold tracking-[0.06em] text-[#A3E635]">
              {sponsorInitials(sponsor.name)}
            </span>
          </div>
        )}
        <div className="flex flex-col justify-center leading-none gap-[0.2cqh]">
          <span className="font-['Barlow_Condensed'] text-[clamp(0.88rem,1.1cqw,1.28rem)] font-extrabold uppercase tracking-[0.04em] text-[#F8FAFC] whitespace-nowrap">
            {sponsor.name}
          </span>
          {sponsor.type ? (
            <span className="font-['Space_Grotesk'] text-[clamp(0.56rem,0.68cqw,0.8rem)] font-bold uppercase tracking-[0.08em] text-slate-300/90 whitespace-nowrap">
              {sponsor.type}
            </span>
          ) : null}
        </div>
      </div>

      {/* Subtle hairline separator */}
      <div className="mx-[0.9cqw] h-[2.4cqh] w-px bg-slate-300/20 shrink-0" aria-hidden="true" />
    </div>
  );
});

/**
 * GLOBAL IPL SPONSOR CHYRON
 * Continuous deep navy/indigo broadcast footer with metallic/electric-blue upper divider,
 * uniform sponsor cards, subtle hairline dividers, and integrated BIDWAR end cradle.
 */
export const IplSponsorChyron = memo(function IplSponsorChyron({ view }: { view: LedView }) {
  const { sponsors, tournament, branding } = view;
  const { logos, brandName, iconVersion } = useBranding();

  const logoSrc =
    cldUrl(logos.mini, "headerLogo") ||
    getBrandLogoSrc(logos, chyronPreset.logoOrder, iconVersion);
  const logoAlt = getBrandLogoAlt(brandName ?? branding?.brandName);

  return (
    <footer
      className="relative z-10 grid h-full min-h-[max(5.4cqh,46px)] grid-cols-[auto_1fr_auto] items-center border-t-2 border-[#60A5FA]/50 shadow-[inset_0_1px_0_rgba(226,232,240,0.28)] overflow-hidden"
      style={{
        background:
          "linear-gradient(90deg, rgba(11, 20, 66, 0.97) 0%, rgba(6, 11, 36, 0.99) 50%, rgba(11, 20, 66, 0.97) 100%)",
      }}
    >
      {/* Left: Integrated Navy + Electric-Blue Label Tab (replaces bright green block) */}
      <div
        className="h-full flex items-center gap-[0.65cqw] px-[1.5cqw] pr-[2.1cqw] bg-[#13256B]/95 border-r border-[#60A5FA]/40 shrink-0"
        style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 1.1cqw) 100%, 0 100%)" }}
      >
        <span
          className="h-[2.4cqh] w-[3px] rounded-full shrink-0"
          style={{ backgroundColor: "#F97316" }}
          aria-hidden="true"
        />
        <span
          className="font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.08rem)] font-extrabold uppercase tracking-[0.12em] whitespace-nowrap"
          style={{ color: "var(--accent)" }}
        >
          Official Partners
        </span>
      </div>

      {/* Center: Smooth Uninterrupted Ticker with Edge Fade Masks */}
      <div className="relative min-w-0 h-full flex items-center overflow-hidden">
        {sponsors && sponsors.length > 0 ? (
          <ChyronTickerScroller
            items={sponsors}
            renderItem={(sponsor, idx) => (
              <IplChyronSponsorSegment key={`${sponsor.name}-${idx}`} sponsor={sponsor} />
            )}
          />
        ) : (
          <div className="px-[2cqw] font-['Space_Grotesk'] text-[clamp(0.8rem,1cqw,1.15rem)] font-bold uppercase tracking-[0.1em] text-slate-300/85 truncate">
            {tournament.name}
          </div>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-[3cqw] bg-gradient-to-r from-[#0B1442] via-[#0B1442]/75 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[3cqw] bg-gradient-to-l from-[#0B1442] via-[#0B1442]/75 to-transparent"
        />
      </div>

      {/* Right: Integrated BIDWAR Brand End Cradle */}
      <div className="flex items-center h-full px-[1.4cqw] bg-[#13256B]/90 border-l border-[#60A5FA]/45 shrink-0">
        {logoSrc ? (
          <div
            className="flex items-center justify-center px-[0.6cqw] py-[0.35cqh] bg-[#060B24]/85 border border-slate-300/30"
            style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
          >
            <img
              src={logoSrc}
              alt={logoAlt}
              className="h-[2.4cqh] w-auto object-contain"
            />
          </div>
        ) : null}
      </div>
    </footer>
  );
});
