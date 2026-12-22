import { useBranding } from "@/hooks/use-branding";
import { getObsBroadcastLogoSrc, OBS_BROADCAST_LOGO_FALLBACK } from "@/lib/brand-assets";
import { cldUrl } from "@/lib/cloudinary";
import type { GlobalBrandingPayload } from "@/lib/presentation-context";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";

/**
 * Ultra-wide 10:1 persistent Global Branding strip for the Stage Ribbon LED.
 * Renders either Global Sponsor (`kind === "sponsor"`) or BidWar Branding (`kind === "bidwar"`).
 */
export function GlobalBrandingRibbonState({
  globalBranding,
  tournamentName,
}: {
  globalBranding: GlobalBrandingPayload;
  tournamentName?: string | null;
}) {
  const { logos, brandName, poweredByText, iconVersion } = useBranding();
  const bidwarLogo =
    getObsBroadcastLogoSrc(logos, iconVersion) ||
    logos.main ||
    OBS_BROADCAST_LOGO_FALLBACK;

  if (globalBranding.kind === "sponsor") {
    const sponsorName = globalBranding.name?.trim() || "Official Sponsor";
    const tier = globalBranding.tier?.trim() || "OFFICIAL PARTNER";
    const heading = globalBranding.heading?.trim() || sponsorName;
    const details = globalBranding.details?.trim() || tournamentName || "";
    const logoUrl = globalBranding.logoUrl?.trim()
      ? cldUrl(globalBranding.logoUrl.trim(), "sponsorLogo")
      : "";

    return (
      <div
        className="w-full h-full flex items-center justify-between gap-6 px-4 text-white overflow-hidden"
        data-ribbon-global-branding="sponsor"
        data-global-branding-seq={globalBranding.seq}
      >
        <div className="flex items-center gap-4 min-w-0 flex-1 h-full">
          {logoUrl ? (
            <div className="h-[78%] aspect-[16/10] rounded-lg bg-white/95 p-1.5 flex items-center justify-center shrink-0 shadow-lg">
              <RibbonImage
                src={logoUrl}
                alt={sponsorName}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1 flex flex-col justify-center">
            <span className="text-[clamp(10px,12cqw,14px)] font-extrabold uppercase tracking-[0.22em] text-lime-300 truncate">
              {tier}
            </span>
            <RibbonFitText
              text={heading}
              initialFontSize="34cqh"
              minPx={14}
              className="font-black uppercase tracking-tight text-white leading-none"
            />
          </div>
        </div>
        {details ? (
          <div className="hidden sm:flex items-center max-w-[36%] shrink-0">
            <span className="text-[clamp(12px,1.5cqw,22px)] font-semibold text-sky-200/95 truncate">
              {details}
            </span>
          </div>
        ) : null}
      </div>
    );
  }

  const heading = globalBranding.heading?.trim() || brandName || "BIDWAR LIVE";
  const info =
    globalBranding.info?.trim() || poweredByText || tournamentName || "Powered by BidWar";

  return (
    <div
      className="w-full h-full flex items-center justify-between gap-6 px-4 text-white overflow-hidden"
      data-ribbon-global-branding="bidwar"
      data-global-branding-seq={globalBranding.seq}
    >
      <div className="flex items-center gap-4 min-w-0 flex-1 h-full">
        <div className="h-[76%] flex items-center justify-center shrink-0">
          <RibbonImage
            src={bidwarLogo}
            alt={brandName || "BidWar"}
            className="h-full w-auto object-contain"
          />
        </div>
        <div className="min-w-0 flex-1 flex flex-col justify-center">
          <RibbonFitText
            text={heading}
            initialFontSize="34cqh"
            minPx={14}
            className="font-black uppercase tracking-tight text-white leading-none"
          />
        </div>
      </div>
      {info ? (
        <div className="hidden sm:flex items-center max-w-[38%] shrink-0">
          <span className="text-[clamp(12px,1.5cqw,22px)] font-semibold text-amber-300/95 truncate">
            {info}
          </span>
        </div>
      ) : null}
    </div>
  );
}
