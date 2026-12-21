import { memo, useState } from "react";
import { useBranding } from "@/hooks/use-branding";
import { getObsBroadcastLogoSrc, OBS_BROADCAST_LOGO_FALLBACK } from "@/lib/brand-assets";
import { cldUrl } from "@/lib/cloudinary";
import type { GlobalBrandingPayload } from "@/lib/presentation-context";

type TakeoverVariant = "stage" | "obs" | "side";

/**
 * Unified 4-screen Global Sponsor / BidWar Branding takeover.
 * Adapts layout proportions to Main LED ("stage"), OBS V2 ("obs"), and Side LED ("side").
 */
export const GlobalBrandingTakeover = memo(function GlobalBrandingTakeover({
  globalBranding,
  tournamentName,
  tournamentLogoUrl,
  variant = "stage",
}: {
  globalBranding: GlobalBrandingPayload;
  tournamentName?: string | null;
  tournamentLogoUrl?: string | null;
  variant?: TakeoverVariant;
}) {
  const { logos, brandName, poweredByText, iconVersion } = useBranding();
  const [logoError, setLogoError] = useState(false);

  const isSide = variant === "side";
  const isObs = variant === "obs";

  const bidwarLogo =
    getObsBroadcastLogoSrc(logos, iconVersion) ||
    logos.main ||
    OBS_BROADCAST_LOGO_FALLBACK;

  if (globalBranding.kind === "sponsor") {
    const rawLogo = globalBranding.logoUrl?.trim() || "";
    const logoSrc = rawLogo ? cldUrl(rawLogo, "sponsorLogo") : "";
    const sponsorName = globalBranding.name?.trim() || "Official Sponsor";
    const tierLabel = globalBranding.tier?.trim() || "Official Partner";
    const heading = globalBranding.heading?.trim() || sponsorName;
    const details = globalBranding.details?.trim() || "";
    const initials = sponsorName.slice(0, 2).toUpperCase();

    return (
      <div
        data-global-branding-takeover="sponsor"
        data-global-branding-seq={globalBranding.seq}
        data-surface-variant={variant}
        className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none text-white"
        style={{
          background:
            "radial-gradient(ellipse 90% 75% at 50% 42%, #172554 0%, #090D2E 58%, #040615 100%)",
        }}
      >
        {/* Ambient stadium glow */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 22% 24%, rgba(56, 189, 248, 0.22), transparent 45%), radial-gradient(circle at 78% 76%, rgba(163, 230, 53, 0.16), transparent 48%)",
          }}
        />

        {/* Top tournament & tier badge */}
        <div
          className={`relative z-10 flex flex-col items-center text-center ${
            isSide ? "px-10 gap-6 max-w-[920px]" : "px-12 gap-5 max-w-[1380px]"
          }`}
        >
          <span
            className={`inline-flex items-center gap-2 rounded-full border border-lime-400/50 bg-lime-400/15 font-extrabold uppercase tracking-[0.22em] text-lime-300 ${
              isSide ? "px-6 py-2 text-[22px]" : isObs ? "px-6 py-2 text-[20px]" : "px-5 py-1.5 text-[clamp(0.85rem,1.2cqw,1.25rem)]"
            }`}
          >
            {tierLabel}
          </span>

          {/* Sponsor logo plaque */}
          <div
            className={`relative flex items-center justify-center rounded-3xl border border-white/20 bg-white/[0.96] shadow-[0_28px_80px_rgba(0,0,0,0.65)] ${
              isSide
                ? "w-[560px] h-[340px] p-10"
                : isObs
                  ? "w-[520px] h-[270px] p-9"
                  : "w-[clamp(280px,32cqw,540px)] h-[clamp(160px,24cqh,280px)] p-[2cqw]"
            }`}
          >
            {logoSrc && !logoError ? (
              <img
                src={logoSrc}
                alt={sponsorName}
                className="max-w-full max-h-full object-contain"
                onError={() => setLogoError(true)}
                draggable={false}
              />
            ) : (
              <span
                className={`font-black tracking-wider text-slate-900 ${
                  isSide ? "text-[110px]" : "text-[72px]"
                }`}
              >
                {initials}
              </span>
            )}
          </div>

          {/* Heading & Details */}
          <div className="space-y-2.5">
            <h1
              className={`font-black uppercase tracking-tight leading-[1.05] text-white ${
                isSide
                  ? "text-[66px]"
                  : isObs
                    ? "text-[64px]"
                    : "text-[clamp(2.2rem,4.2cqw,4.6rem)]"
              }`}
            >
              {heading}
            </h1>
            {heading !== sponsorName && (
              <p
                className={`font-bold uppercase tracking-[0.18em] text-sky-300 ${
                  isSide
                    ? "text-[26px]"
                    : isObs
                      ? "text-[24px]"
                      : "text-[clamp(1rem,1.4cqw,1.6rem)]"
                }`}
              >
                {sponsorName}
              </p>
            )}
            {details ? (
              <p
                className={`mx-auto font-medium text-slate-200/90 leading-snug ${
                  isSide
                    ? "max-w-[820px] text-[30px] pt-2"
                    : isObs
                      ? "max-w-[1060px] text-[28px] pt-1"
                      : "max-w-[68cqw] text-[clamp(1.05rem,1.6cqw,1.8rem)] pt-1"
                }`}
              >
                {details}
              </p>
            ) : null}
          </div>

          {tournamentName ? (
            <div className="pt-3 flex items-center gap-3 text-white/60">
              {tournamentLogoUrl ? (
                <img
                  src={cldUrl(tournamentLogoUrl, "headerLogo")}
                  alt={tournamentName}
                  className="w-8 h-8 rounded object-contain bg-white/10 p-0.5"
                  draggable={false}
                />
              ) : null}
              <span
                className={`font-bold uppercase tracking-[0.16em] ${
                  isSide ? "text-[20px]" : "text-sm"
                }`}
              >
                {tournamentName}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // kind === "bidwar"
  const bidwarHeading = globalBranding.heading?.trim() || brandName || "BIDWAR LIVE";
  const bidwarInfo =
    globalBranding.info?.trim() || poweredByText || "Powered by BidWar Auction Engine";

  return (
    <div
      data-global-branding-takeover="bidwar"
      data-global-branding-seq={globalBranding.seq}
      data-surface-variant={variant}
      className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none text-white"
      style={{
        background:
          "radial-gradient(ellipse 90% 75% at 50% 45%, #1E1B6E 0%, #0B0A2B 58%, #040514 100%)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 25% 25%, rgba(249, 115, 22, 0.2), transparent 46%), radial-gradient(circle at 75% 75%, rgba(163, 230, 53, 0.16), transparent 46%)",
        }}
      />
      <div
        className={`relative z-10 flex flex-col items-center text-center ${
          isSide ? "px-10 gap-8 max-w-[900px]" : "px-12 gap-6 max-w-[1320px]"
        }`}
      >
        <img
          src={bidwarLogo}
          alt={brandName || "BidWar"}
          className={`object-contain drop-shadow-[0_20px_50px_rgba(0,0,0,0.6)] ${
            isSide
              ? "w-[520px] max-h-[260px]"
              : isObs
                ? "w-[480px] max-h-[220px]"
                : "w-[clamp(260px,30cqw,480px)] max-h-[24cqh]"
          }`}
          draggable={false}
        />
        <h1
          className={`font-black uppercase tracking-tight leading-[1.06] text-white ${
            isSide
              ? "text-[68px]"
              : isObs
                ? "text-[68px]"
                : "text-[clamp(2.4rem,4.5cqw,4.8rem)]"
          }`}
        >
          {bidwarHeading}
        </h1>
        {bidwarInfo ? (
          <p
            className={`font-semibold tracking-[0.06em] text-amber-300/95 ${
              isSide
                ? "text-[30px]"
                : isObs
                  ? "text-[28px]"
                  : "text-[clamp(1.1rem,1.7cqw,1.9rem)]"
            }`}
          >
            {bidwarInfo}
          </p>
        ) : null}
        {tournamentName ? (
          <p
            className={`pt-2 font-bold uppercase tracking-[0.2em] text-white/60 ${
              isSide ? "text-[22px]" : "text-sm"
            }`}
          >
            {tournamentName}
          </p>
        ) : null}
      </div>
    </div>
  );
});

/**
 * Default BidWar 16:9 branding banner used when `bannerVariant === "default"`
 * (or when `"custom"` is selected without an uploaded `mainBannerUrl`).
 */
export const DefaultBidwarBanner = memo(function DefaultBidwarBanner({
  tournamentName,
  tournamentLogoUrl,
}: {
  tournamentName?: string | null;
  tournamentLogoUrl?: string | null;
}) {
  const { logos, brandName, poweredByText, iconVersion } = useBranding();
  const bidwarLogo =
    getObsBroadcastLogoSrc(logos, iconVersion) ||
    logos.main ||
    OBS_BROADCAST_LOGO_FALLBACK;

  return (
    <div
      data-default-bidwar-banner="true"
      className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none text-white"
      style={{
        background:
          "radial-gradient(ellipse 95% 80% at 50% 45%, #16225A 0%, #090D2E 60%, #040614 100%)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.18), transparent 45%), radial-gradient(circle at 80% 80%, rgba(245, 158, 11, 0.16), transparent 45%)",
        }}
      />
      <div className="relative z-10 flex flex-col items-center text-center gap-6 px-12 max-w-[1320px]">
        <img
          src={bidwarLogo}
          alt={brandName || "BidWar"}
          className="w-[420px] max-w-[60%] max-h-[200px] object-contain drop-shadow-[0_18px_45px_rgba(0,0,0,0.55)]"
          draggable={false}
        />
        {tournamentName ? (
          <div className="flex items-center gap-4">
            {tournamentLogoUrl ? (
              <img
                src={cldUrl(tournamentLogoUrl, "headerLogo")}
                alt={tournamentName}
                className="w-12 h-12 rounded-xl object-contain bg-white/10 p-1"
                draggable={false}
              />
            ) : null}
            <h2 className="text-4xl md:text-5xl font-black uppercase tracking-wide text-white">
              {tournamentName}
            </h2>
          </div>
        ) : null}
        <p className="text-lg font-bold uppercase tracking-[0.22em] text-amber-300/90">
          {poweredByText || "Powered by BidWar"}
        </p>
      </div>
    </div>
  );
});
