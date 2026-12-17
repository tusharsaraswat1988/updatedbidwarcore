import { memo, useEffect, useState } from "react";
import { useBranding } from "@/hooks/use-branding";
import {
  getBrandLogoSrc,
  getBrandWordmarkSrc,
  getObsBroadcastLogoSrc,
  isBrandLogoPlaceholderSrc,
  OBS_BROADCAST_LOGO_FALLBACK,
} from "@/lib/brand-assets";
import { fitSingleLineCqH } from "../ribbon-fit";
import { useRibbonAspectRatio } from "../RibbonCanvasViewport";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";

export type BidwarBrandingPhase = "logo" | "flash";

const BIDWAR_LOGO_PHASE_MS = 2800;

function StadiumBackdropLayers({ echoText }: { echoText: string }) {
  return (
    <>
      {/* Layer 1: Sweeping IPL-style stadium searchlight beams */}
      <div
        aria-hidden="true"
        className="bw-ribbon-searchlights pointer-events-none absolute inset-0"
      />

      {/* Layer 2: Breathing electric-cyan & royal-blue stadium core aura */}
      <div
        aria-hidden="true"
        className="bw-ribbon-stadium-pulse pointer-events-none absolute inset-0"
      />

      {/* Layer 3: Continuous scrolling ghost brand wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center opacity-[0.16] overflow-hidden"
      >
        <div className="bw-ribbon-bg-marquee items-center whitespace-nowrap">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="bw-ribbon-bg-name-echo mx-[3.5cqw] font-black uppercase tracking-[0.12em]"
              style={{ fontSize: "96cqh", lineHeight: 1 }}
            >
              {echoText}
            </span>
          ))}
        </div>
      </div>

      {/* Layer 4: Streaming diagonal broadcast speed chevrons */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-around opacity-[0.13] overflow-hidden"
      >
        <div className="bw-ribbon-arrow-stream-slow flex items-center gap-[2.8cqw]">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => (
            <svg key={idx} viewBox="0 0 24 36" className="h-[74cqh] w-auto shrink-0">
              <path
                d="M3 2L16 18L3 34H10L23 18L10 2H3Z"
                fill={idx % 2 === 0 ? "#38BDF8" : "#E0F2FE"}
              />
            </svg>
          ))}
        </div>
      </div>
    </>
  );
}

function TripleChamferFins({ side }: { side: "left" | "right" }) {
  const isLeft = side === "left";
  return (
    <div
      aria-hidden="true"
      className={`relative z-10 flex shrink-0 items-center gap-[0.35cqw] ${
        isLeft ? "" : "flex-row-reverse"
      }`}
    >
      <div
        className="bw-ribbon-chamfer h-[88cqh] w-[0.85cqw] shrink-0"
        style={{
          background: isLeft
            ? "linear-gradient(180deg, #FFFFFF 0%, #38BDF8 55%, #2563EB 100%)"
            : "linear-gradient(180deg, #E0F2FE 0%, #2563EB 55%, #1D4ED8 100%)",
          boxShadow: "0 0 24px rgba(56,189,248,0.92)",
        }}
      />
      <div
        className="bw-ribbon-chamfer h-[72cqh] w-[0.45cqw] shrink-0 opacity-85"
        style={{
          background: "linear-gradient(180deg, #BAE6FD 0%, #38BDF8 100%)",
          boxShadow: "0 0 14px rgba(56,189,248,0.7)",
        }}
      />
      <div
        className="bw-ribbon-chamfer h-[54cqh] w-[0.28cqw] shrink-0 opacity-60"
        style={{
          background: "linear-gradient(180deg, transparent 0%, #7DD3FC 50%, transparent 100%)",
        }}
      />
    </div>
  );
}

/**
 * STATE 7 — BIDWAR BRANDING STINGER (8-Second IPL-Style Broadcast Bumper)
 *
 * Pulls the transparent Admin Brand Logo directly from `useBranding()` (no white/black box).
 * Beat 1 (0s – 2.8s): Animated stadium backdrop + full-height transparent Admin Brand Logo showcase.
 * Beat 2 (2.8s – 8.0s): Flash transition into monumental platinum-cyan "BIDWAR" name flash
 * with transparent Admin Brand Logo, animated stadium searchlights, and broadcast tagline.
 */
export const BidwarBrandingState = memo(function BidwarBrandingState({
  forcedPhase = null,
}: {
  forcedPhase?: BidwarBrandingPhase | null;
}) {
  const ratio = useRibbonAspectRatio();
  const { logos, brandName, tagline, iconVersion } = useBranding();
  const [autoPhase, setAutoPhase] = useState<BidwarBrandingPhase>("logo");

  useEffect(() => {
    if (forcedPhase) return;
    setAutoPhase("logo");
    const timer = window.setTimeout(() => {
      setAutoPhase("flash");
    }, BIDWAR_LOGO_PHASE_MS);
    return () => window.clearTimeout(timer);
  }, [forcedPhase]);

  const phase = forcedPhase ?? autoPhase;

  const adminBroadcastLogo = getObsBroadcastLogoSrc(logos, iconVersion);
  const adminWordmarkLogo = getBrandWordmarkSrc(logos, ["mainReverse", "main"]);
  const adminMiniOrMain = getBrandLogoSrc(logos, ["mini", "mainReverse", "main"], iconVersion);

  const candidateLogo =
    adminBroadcastLogo ||
    adminWordmarkLogo ||
    (!isBrandLogoPlaceholderSrc(adminMiniOrMain) ? adminMiniOrMain : "");

  const logoSrc = candidateLogo || OBS_BROADCAST_LOGO_FALLBACK;
  const displayBrand = (brandName || "BIDWAR").trim().toUpperCase();
  const displayTagline = (tagline || "FROM AUCTION TO CHAMPION").trim().toUpperCase();

  if (phase === "logo") {
    return (
      <div
        className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden"
        data-ribbon-bidwar-phase="logo"
      >
        <StadiumBackdropLayers echoText={displayBrand} />

        {/* High-energy electric cyan + white entrance wipe */}
        <div
          aria-hidden="true"
          className="bw-ribbon-wipe-flash z-20"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.88) 45%, rgba(255,255,255,0.86) 72%, transparent 100%)",
          }}
        />

        <TripleChamferFins side="left" />

        {/* Left Streaming Energy Chevrons */}
        <div
          aria-hidden="true"
          className="relative z-10 flex flex-1 min-w-0 items-center justify-end overflow-hidden"
        >
          <div className="bw-ribbon-arrow-stream flex items-center gap-[0.55cqw]">
            {[0, 1, 2, 3, 4].map((idx) => (
              <svg
                key={idx}
                viewBox="0 0 24 36"
                className="h-[52cqh] w-auto shrink-0"
                style={{
                  opacity: 0.3 + idx * 0.16,
                  filter: "drop-shadow(0 0 12px rgba(56,189,248,0.85))",
                }}
              >
                <path d="M3 2L16 18L3 34H10L23 18L10 2H3Z" fill="#38BDF8" />
              </svg>
            ))}
          </div>
        </div>

        {/* Centerpiece: Transparent Admin Brand Logo (zero white/black background) */}
        <div className="bw-ribbon-bidwar-logo-reveal relative z-10 flex shrink-0 items-center justify-center px-[1.6cqw]">
          <RibbonImage
            src={logoSrc}
            alt={displayBrand}
            className="h-[88cqh] w-auto max-w-[54cqw] object-contain"
            fallback={
              <span
                className="bw-ribbon-text-championship-gold font-black uppercase tracking-[0.1em] leading-none"
                style={{ fontSize: "76cqh" }}
              >
                {displayBrand}
              </span>
            }
          />
        </div>

        {/* Right Streaming Energy Chevrons */}
        <div
          aria-hidden="true"
          className="relative z-10 flex flex-1 min-w-0 items-center justify-start overflow-hidden"
        >
          <div className="bw-ribbon-arrow-stream flex items-center gap-[0.55cqw]">
            {[0, 1, 2, 3, 4].map((idx) => (
              <svg
                key={idx}
                viewBox="0 0 24 36"
                className="h-[52cqh] w-auto shrink-0"
                style={{
                  opacity: 0.95 - idx * 0.16,
                  filter: "drop-shadow(0 0 12px rgba(186,230,253,0.85))",
                }}
              >
                <path d="M3 2L16 18L3 34H10L23 18L10 2H3Z" fill="#BAE6FD" />
              </svg>
            ))}
          </div>
        </div>

        <TripleChamferFins side="right" />
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.5cqw] overflow-hidden"
      data-ribbon-bidwar-phase="flash"
    >
      <StadiumBackdropLayers echoText={displayBrand} />

      {/* Beat 2 Flash Entrance Wipe */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.92) 50%, rgba(56,189,248,0.82) 85%, transparent 100%)",
        }}
      />

      <TripleChamferFins side="left" />

      {/* Center: Transparent Admin Brand Logo + Flashing Monumental "BIDWAR" + Tagline */}
      <div className="bw-ribbon-sold-slam relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.5cqw] overflow-hidden">
        <RibbonImage
          src={logoSrc}
          alt={displayBrand}
          className="h-[76cqh] w-auto max-w-[18cqw] shrink-0 object-contain"
          style={{
            filter: "drop-shadow(0 0 18px rgba(56,189,248,0.75))",
          }}
        />

        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[68cqh] w-[0.4cqw] shrink-0 opacity-85"
          style={{
            background: "linear-gradient(180deg, #FFFFFF 0%, #38BDF8 100%)",
            boxShadow: "0 0 12px rgba(56,189,248,0.75)",
          }}
        />

        <RibbonFitText
          text={displayBrand}
          initialFontSize={fitSingleLineCqH(displayBrand, 30, {
            maxCqH: 76,
            minCqH: 18,
            charWidthEm: 0.68,
            ratio,
          })}
          containerClassName="px-[0.4cqw]"
          className="bw-ribbon-text-championship-gold bw-ribbon-bidwar-flash font-black uppercase tracking-[0.08em]"
        />

        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[68cqh] w-[0.4cqw] shrink-0 opacity-85"
          style={{
            background: "linear-gradient(180deg, #E0F2FE 0%, #38BDF8 100%)",
          }}
        />

        <RibbonFitText
          text={displayTagline}
          initialFontSize={fitSingleLineCqH(displayTagline, 26, {
            maxCqH: 18,
            minCqH: 8,
            charWidthEm: 0.72,
            ratio,
          })}
          containerClassName="flex-1 min-w-0 pr-[0.4cqw]"
          className="font-black uppercase tracking-[0.09em] text-[#E0F2FE]"
          style={{
            fontFamily: "var(--rb-font-label)",
            textShadow: "0 0 18px rgba(56,189,248,0.75)",
          }}
        />
      </div>

      <TripleChamferFins side="right" />
    </div>
  );
});
