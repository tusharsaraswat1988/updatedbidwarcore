import { memo } from "react";
import type { LedView, LiveSponsorDTO } from "@/lib/led-view/types";
import { useBranding } from "@/hooks/use-branding";
import { cldUrl } from "@/lib/cloudinary";
import { getBrandLogoAlt, getBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import {
  getSponsorChyronItemStyle,
  getSponsorChyronLogoStyle,
  getSponsorChyronNameStyle,
  getSponsorChyronTypeStyle,
  type SponsorBroadcastTier,
} from "@/lib/sponsor-broadcast-priority-styles";
import { LED_META_LABEL_CLASS } from "@/lib/led-display-typography";
import { ChyronTickerScroller } from "./ChyronTickerScroller";

const chyronPreset = getBrandSurfacePreset("led-chyron");

/**
 * CHYRON STRIP — sponsor logos pulled live from the production tournament.
 * Falls back to brand mark if no sponsors are configured.
 */

function chyronTier(sponsor: LiveSponsorDTO): SponsorBroadcastTier {
  return sponsor.tier ?? "normal";
}

const ChyronSponsorSegment = memo(function ChyronSponsorSegment({
  sponsor,
}: {
  sponsor: LiveSponsorDTO;
}) {
  const tier = chyronTier(sponsor);

  return (
    <div className="flex items-center shrink-0 h-full py-1">
      <div
        className="flex items-center gap-3.5 shrink-0"
        style={getSponsorChyronItemStyle(tier)}
      >
        {sponsor.logoUrl ? (
          <img
            src={sponsor.logoUrl}
            alt={sponsor.name}
            style={getSponsorChyronLogoStyle(tier)}
          />
        ) : null}
        <div className="flex flex-col justify-center leading-tight gap-0.5">
          <span
            className="led-value uppercase"
            style={getSponsorChyronNameStyle(tier)}
          >
            {sponsor.name}
          </span>
          <span
            className="led-caption uppercase"
            style={getSponsorChyronTypeStyle(tier)}
          >
            {sponsor.type}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 text-white/30 shrink-0 select-none">
        <span className="text-[10px] leading-none">◆</span>
      </div>
    </div>
  );
});

export const ChyronStrip = memo(function ChyronStrip({ view }: { view: LedView }) {
  const sponsors = view.sponsors ?? [];
  const branding = view.branding;
  const { logos, brandName, iconVersion } = useBranding();
  const chyronLogoSrc =
    cldUrl(logos.mini, "headerLogo") ||
    getBrandLogoSrc(logos, chyronPreset.logoOrder, iconVersion);

  return (
    <div className="border-t border-[color:color-mix(in_srgb,var(--accent)_25%,transparent)] bg-[color:color-mix(in_srgb,var(--stage-surface)_95%,transparent)] backdrop-blur-md h-full grid grid-cols-[auto_1fr_auto] items-center gap-4 pr-[3%]">
      <div
        className="relative h-full shrink-0 flex items-center px-4 md:px-5"
        style={{
          background: "linear-gradient(135deg, var(--accent-strong) 0%, var(--accent) 100%)",
          clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 100%, 0 100%)",
        }}
      >
        <div className="flex flex-col leading-none gap-0.5" style={{ color: "var(--accent-on)" }} aria-label="Our Sponsors">
          <span className="led-label text-[clamp(0.8rem,1.05cqw,1.25rem)] font-black uppercase tracking-[0.06em] font-['Space_Grotesk']" style={{ color: "var(--accent-on)" }}>
            Our
          </span>
          <span className="led-label text-[clamp(0.8rem,1.05cqw,1.25rem)] font-black uppercase tracking-[0.08em] font-['Space_Grotesk']" style={{ color: "var(--accent-on)" }}>
            Sponsors
          </span>
        </div>
      </div>

      <div className="relative overflow-hidden h-full flex items-center">
        {sponsors.length > 0 ? (
          <ChyronTickerScroller
            items={sponsors}
            loopGapClass="gap-0"
            renderItem={(sponsor, index) => (
              <ChyronSponsorSegment
                key={`${sponsor.name}-${sponsor.tier ?? "normal"}-${index}`}
                sponsor={sponsor}
              />
            )}
          />
        ) : (
          <div className="px-4 led-tournament text-[clamp(0.95rem,1.3cqw,1.45rem)] font-bold uppercase tracking-[0.12em] text-white/80 font-['Bebas_Neue']">
            {view.tournament.name}
          </div>
        )}
        <div className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[color:var(--stage-surface)] to-transparent pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[color:var(--stage-surface)] to-transparent pointer-events-none" />
      </div>

      <div className="flex items-center pl-4 border-l border-[color:color-mix(in_srgb,var(--accent)_20%,transparent)]">
        {chyronLogoSrc ? (
          <img
            src={chyronLogoSrc}
            alt={getBrandLogoAlt(brandName ?? branding?.brandName)}
            className={chyronPreset.sizeClass}
          />
        ) : (
          <div
            className={`${chyronPreset.sizeClass} grid place-items-center`}
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-on)" }}
          >
            <span className="font-['Bebas_Neue'] text-sm tracking-tighter italic">
              {branding?.miniBrandText ?? "BW"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
});
