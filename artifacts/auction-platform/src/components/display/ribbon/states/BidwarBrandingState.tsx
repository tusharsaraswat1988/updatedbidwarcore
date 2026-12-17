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

export type BidwarBrandingPhase = "logo" | "tagline" | "impact" | "lockup";

/**
 * Authoritative 8-second 3-beat storyboard timing configuration.
 * - Beat 1 (0.0s – 2.2s): Official transparent BIDWAR logo reveal (sole foreground focus)
 * - Beat 2 (2.2s – 4.2s): Full-width "FROM AUCTION TO CHAMPION" metallic-white reveal
 * - Beat 3 (4.2s – 8.0s): Monumental "BIDWAR" impact (4.2s–6.7s) -> stable brand lock-up (6.7s–8.0s)
 */
export const BIDWAR_STINGER_TIMING = {
  beat1LogoMs: 2200,
  beat2TaglineAtMs: 2200,
  beat3ImpactAtMs: 4200,
  beat3LockupAtMs: 6700,
  totalDurationMs: 8000,
} as const;

const STADIUM_TAGLINE = "FROM AUCTION TO CHAMPION";

function StadiumBackdropLayers({
  echoText,
  showChevrons = false,
}: {
  echoText: string;
  showChevrons?: boolean;
}) {
  return (
    <>
      {/* Sweeping IPL-style stadium searchlight beams */}
      <div
        aria-hidden="true"
        className="bw-ribbon-searchlights pointer-events-none absolute inset-0"
      />

      {/* Breathing electric-cyan & royal-blue stadium core aura */}
      <div
        aria-hidden="true"
        className="bw-ribbon-stadium-pulse pointer-events-none absolute inset-0"
      />

      {/* Continuous scrolling ghost brand wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center opacity-[0.12] overflow-hidden"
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

      {/* Subtle streaming diagonal broadcast speed chevrons */}
      {showChevrons ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-around opacity-[0.1] overflow-hidden"
        >
          <div className="bw-ribbon-arrow-stream-slow flex items-center gap-[2.8cqw]">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
              <svg key={idx} viewBox="0 0 24 36" className="h-[72cqh] w-auto shrink-0">
                <path
                  d="M3 2L16 18L3 34H10L23 18L10 2H3Z"
                  fill={idx % 2 === 0 ? "#38BDF8" : "#E0F2FE"}
                />
              </svg>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

function EdgeBroadcastFins({ side }: { side: "left" | "right" }) {
  const isLeft = side === "left";
  return (
    <div
      aria-hidden="true"
      className={`relative z-10 flex shrink-0 items-center gap-[0.35cqw] ${
        isLeft ? "" : "flex-row-reverse"
      }`}
    >
      <div
        className="bw-ribbon-chamfer h-[86cqh] w-[0.8cqw] shrink-0"
        style={{
          background: isLeft
            ? "linear-gradient(180deg, #FFFFFF 0%, #38BDF8 55%, #2563EB 100%)"
            : "linear-gradient(180deg, #E0F2FE 0%, #2563EB 55%, #1D4ED8 100%)",
          boxShadow: "0 0 22px rgba(56,189,248,0.88)",
        }}
      />
      <div
        className="bw-ribbon-chamfer h-[68cqh] w-[0.4cqw] shrink-0 opacity-80"
        style={{
          background: "linear-gradient(180deg, #BAE6FD 0%, #38BDF8 100%)",
        }}
      />
    </div>
  );
}

/**
 * STATE 7 — BIDWAR BRANDING STINGER (8-Second 3-Beat Sports Broadcast Bumper)
 *
 * Beat 1 (0.0s – 2.2s): Transparent Admin Brand Logo centered as sole foreground focus.
 * Beat 2 (2.2s – 4.2s): Full-width "FROM AUCTION TO CHAMPION" metallic-white reveal.
 * Beat 3 (4.2s – 8.0s): Monumental "BIDWAR" impact + final 1.3s stable brand lock-up
 *                        (Official BIDWAR logo + BIDWAR wordmark + FROM AUCTION TO CHAMPION).
 */
export const BidwarBrandingState = memo(function BidwarBrandingState({
  forcedPhase = null,
}: {
  forcedPhase?: BidwarBrandingPhase | null;
}) {
  const ratio = useRibbonAspectRatio();
  const { logos, brandName, iconVersion } = useBranding();
  const [autoPhase, setAutoPhase] = useState<BidwarBrandingPhase>("logo");

  useEffect(() => {
    if (forcedPhase) return;
    setAutoPhase("logo");
    const t2 = window.setTimeout(() => setAutoPhase("tagline"), BIDWAR_STINGER_TIMING.beat2TaglineAtMs);
    const t3 = window.setTimeout(() => setAutoPhase("impact"), BIDWAR_STINGER_TIMING.beat3ImpactAtMs);
    const t4 = window.setTimeout(() => setAutoPhase("lockup"), BIDWAR_STINGER_TIMING.beat3LockupAtMs);
    return () => {
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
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

  // BEAT 1 — THE BIDWAR LOGO (0.0s – 2.2s)
  if (phase === "logo") {
    return (
      <div
        className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden"
        data-ribbon-bidwar-phase="logo"
        data-ribbon-bidwar-beat="1"
      >
        <StadiumBackdropLayers echoText={displayBrand} />

        {/* Sharp horizontal energy sweep */}
        <div
          aria-hidden="true"
          className="bw-ribbon-wipe-flash z-20"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.88) 45%, rgba(255,255,255,0.86) 72%, transparent 100%)",
          }}
        />

        <EdgeBroadcastFins side="left" />

        {/* Centerpiece: Official transparent BIDWAR logo as sole foreground focus */}
        <div className="bw-ribbon-bidwar-logo-reveal relative z-10 flex flex-1 min-w-0 items-center justify-center px-[2cqw]">
          <RibbonImage
            src={logoSrc}
            alt={displayBrand}
            className="h-[88cqh] w-auto max-w-[60cqw] object-contain"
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

        <EdgeBroadcastFins side="right" />
      </div>
    );
  }

  // BEAT 2 — FROM AUCTION TO CHAMPION (2.2s – 4.2s)
  if (phase === "tagline") {
    return (
      <div
        className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.6cqw] overflow-hidden"
        data-ribbon-bidwar-phase="tagline"
        data-ribbon-bidwar-beat="2"
      >
        <StadiumBackdropLayers echoText={displayBrand} showChevrons />

        {/* Electric-blue/white directional wipe */}
        <div
          aria-hidden="true"
          className="bw-ribbon-wipe-flash z-20"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.9) 48%, rgba(255,255,255,0.9) 70%, transparent 100%)",
          }}
        />

        <EdgeBroadcastFins side="left" />

        <div className="bw-ribbon-bidwar-tagline-reveal relative z-10 flex flex-1 min-w-0 items-center justify-center px-[1cqw]">
          <RibbonFitText
            text={STADIUM_TAGLINE}
            initialFontSize={fitSingleLineCqH(STADIUM_TAGLINE, 84, {
              maxCqH: 64,
              minCqH: 18,
              charWidthEm: 0.62,
              ratio,
            })}
            containerClassName="flex-1 min-w-0 justify-center px-[0.6cqw]"
            className="bw-ribbon-text-championship-gold font-black uppercase tracking-[0.06em]"
            style={{
              textShadow: "0 0 22px rgba(56,189,248,0.72), 0 2px 8px rgba(5,7,25,0.9)",
            }}
          />
        </div>

        <EdgeBroadcastFins side="right" />
      </div>
    );
  }

  // BEAT 3 — THE BIDWAR IMPACT (4.2s – 6.7s) & FINAL STABLE LOCK-UP (6.7s – 8.0s)
  const isStableLockup = phase === "lockup";

  return (
    <div
      className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.5cqw] overflow-hidden"
      data-ribbon-bidwar-phase={phase}
      data-ribbon-bidwar-beat="3"
    >
      <StadiumBackdropLayers echoText={displayBrand} showChevrons={!isStableLockup} />

      {/* Impact wipe on Beat 3 entry */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.92) 50%, rgba(56,189,248,0.82) 85%, transparent 100%)",
        }}
      />

      <EdgeBroadcastFins side="left" />

      {/* Official BIDWAR logo + monumental BIDWAR wordmark + FROM AUCTION TO CHAMPION */}
      <div
        className={`${
          isStableLockup ? "" : "bw-ribbon-sold-slam"
        } relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.6cqw] overflow-hidden`}
      >
        <RibbonImage
          src={logoSrc}
          alt={displayBrand}
          className="h-[78cqh] w-auto max-w-[18cqw] shrink-0 object-contain"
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
          initialFontSize={fitSingleLineCqH(displayBrand, 32, {
            maxCqH: 80,
            minCqH: 20,
            charWidthEm: 0.68,
            ratio,
          })}
          containerClassName="px-[0.5cqw]"
          className={`bw-ribbon-text-championship-gold ${
            isStableLockup ? "bw-ribbon-bidwar-lockup-glow" : "bw-ribbon-bidwar-flash"
          } font-black uppercase tracking-[0.08em]`}
        />

        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[68cqh] w-[0.4cqw] shrink-0 opacity-85"
          style={{
            background: "linear-gradient(180deg, #E0F2FE 0%, #38BDF8 100%)",
          }}
        />

        <RibbonFitText
          text={STADIUM_TAGLINE}
          initialFontSize={fitSingleLineCqH(STADIUM_TAGLINE, 32, {
            maxCqH: 24,
            minCqH: 10,
            charWidthEm: 0.66,
            ratio,
          })}
          containerClassName="flex-1 min-w-0 pr-[0.4cqw]"
          className="font-black uppercase tracking-[0.08em] text-[#E0F2FE]"
          style={{
            fontFamily: "var(--rb-font-label)",
            textShadow: "0 0 18px rgba(56,189,248,0.75)",
          }}
        />
      </div>

      <EdgeBroadcastFins side="right" />
    </div>
  );
});
