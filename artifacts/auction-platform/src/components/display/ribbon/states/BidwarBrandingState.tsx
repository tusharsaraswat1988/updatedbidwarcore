import { memo, useEffect, useState } from "react";
import { fitSingleLineCqH } from "../ribbon-fit";
import { useRibbonAspectRatio } from "../RibbonCanvasViewport";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";

export type BidwarBrandingPhase = "logo" | "flash";

const BIDWAR_LOGO_PHASE_MS = 2800;

/**
 * STATE 7 — BIDWAR BRANDING STINGER (8-Second Broadcast Bumper)
 *
 * Beat 1 (0s – 2.8s): High-energy stadium wipe + full-height BidWar reverse logo showcase.
 * Beat 2 (2.8s – 8.0s): Flash transition into monumental championship-gold "BIDWAR" name flash
 * with BidWar gavel crest and "FROM AUCTION TO CHAMPION" broadcast tagline.
 */
export const BidwarBrandingState = memo(function BidwarBrandingState({
  forcedPhase = null,
}: {
  forcedPhase?: BidwarBrandingPhase | null;
}) {
  const ratio = useRibbonAspectRatio();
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

  if (phase === "logo") {
    return (
      <div
        className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden"
        data-ribbon-bidwar-phase="logo"
      >
        {/* High-energy electric cyan + white entrance wipe */}
        <div
          aria-hidden="true"
          className="bw-ribbon-wipe-flash z-20"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.88) 45%, rgba(255,255,255,0.82) 72%, transparent 100%)",
          }}
        />

        {/* Left Electric-Cyan Accent Bar */}
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer relative z-10 h-[86cqh] w-[0.9cqw] shrink-0"
          style={{
            background: "linear-gradient(180deg, #E0F2FE 0%, #38BDF8 55%, #2563EB 100%)",
            boxShadow: "0 0 24px rgba(56,189,248,0.9)",
          }}
        />

        {/* Left Energy Chevrons */}
        <div
          aria-hidden="true"
          className="relative z-10 flex flex-1 min-w-0 items-center justify-end gap-[0.5cqw] overflow-hidden opacity-75"
        >
          {[0, 1, 2, 3].map((idx) => (
            <svg
              key={idx}
              viewBox="0 0 24 36"
              className="h-[46cqh] w-auto shrink-0"
              style={{
                opacity: 0.35 + idx * 0.2,
                filter: "drop-shadow(0 0 10px rgba(56,189,248,0.75))",
              }}
            >
              <path d="M3 2L16 18L3 34H10L23 18L10 2H3Z" fill="#38BDF8" />
            </svg>
          ))}
        </div>

        {/* Centerpiece: Official BidWar Reverse Logo */}
        <div className="bw-ribbon-bidwar-logo-reveal relative z-10 flex shrink-0 items-center justify-center px-[1.6cqw]">
          <RibbonImage
            src="/assets/branding/bidwar-reverse-logo-official.png"
            alt="BidWar"
            className="h-[88cqh] w-auto max-w-[54cqw] object-contain"
            fallback={
              <span
                className="bw-ribbon-text-championship-gold font-black uppercase tracking-[0.08em] leading-none"
                style={{ fontSize: "74cqh" }}
              >
                BIDWAR
              </span>
            }
          />
        </div>

        {/* Right Energy Chevrons */}
        <div
          aria-hidden="true"
          className="relative z-10 flex flex-1 min-w-0 items-center justify-start gap-[0.5cqw] overflow-hidden opacity-75"
        >
          {[0, 1, 2, 3].map((idx) => (
            <svg
              key={idx}
              viewBox="0 0 24 36"
              className="h-[46cqh] w-auto shrink-0"
              style={{
                opacity: 0.95 - idx * 0.2,
                filter: "drop-shadow(0 0 10px rgba(186,230,253,0.75))",
              }}
            >
              <path d="M3 2L16 18L3 34H10L23 18L10 2H3Z" fill="#BAE6FD" />
            </svg>
          ))}
        </div>

        {/* Right Electric-Blue Accent Bar */}
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer relative z-10 h-[86cqh] w-[0.9cqw] shrink-0"
          style={{
            background: "linear-gradient(180deg, #7DD3FC 0%, #2563EB 100%)",
            boxShadow: "0 0 24px rgba(56,189,248,0.9)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.6cqw] overflow-hidden"
      data-ribbon-bidwar-phase="flash"
    >
      {/* Beat 2 Flash Entrance Wipe */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(224,242,254,0.92) 50%, rgba(56,189,248,0.78) 85%, transparent 100%)",
        }}
      />

      {/* Scrolling Ghost "BIDWAR" Stadium Echo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center opacity-[0.14] overflow-hidden"
      >
        <div className="bw-ribbon-bg-marquee items-center whitespace-nowrap">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="bw-ribbon-bg-name-echo mx-[3.5cqw] font-black uppercase tracking-[0.1em]"
              style={{ fontSize: "96cqh", lineHeight: 1 }}
            >
              BIDWAR
            </span>
          ))}
        </div>
      </div>

      {/* Left Cyan Accent Bar */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[86cqh] w-[0.9cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #E0F2FE 0%, #38BDF8 55%, #2563EB 100%)",
          boxShadow: "0 0 24px rgba(56,189,248,0.9)",
        }}
      />

      {/* Center: BidWar Crest + Flashing Monumental "BIDWAR" Wordmark */}
      <div className="bw-ribbon-sold-slam relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.8cqw] overflow-hidden">
        <RibbonImage
          src="/assets/branding/bidwar-icon-official.png"
          alt="BidWar Crest"
          className="h-[84cqh] w-auto shrink-0 rounded-lg object-contain"
          style={{
            filter: "drop-shadow(0 0 18px rgba(56,189,248,0.75))",
          }}
        />

        <RibbonFitText
          text="BIDWAR"
          initialFontSize={fitSingleLineCqH("BIDWAR", 38, {
            maxCqH: 82,
            minCqH: 20,
            charWidthEm: 0.64,
            ratio,
          })}
          className="bw-ribbon-text-championship-gold bw-ribbon-bidwar-flash font-black uppercase tracking-[0.12em]"
        />

        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[68cqh] w-[0.45cqw] shrink-0 opacity-85"
          style={{
            background: "linear-gradient(180deg, #E0F2FE 0%, #38BDF8 100%)",
          }}
        />

        <RibbonFitText
          text="FROM AUCTION TO CHAMPION"
          initialFontSize={fitSingleLineCqH("FROM AUCTION TO CHAMPION", 28, {
            maxCqH: 20,
            minCqH: 10,
            charWidthEm: 0.66,
            ratio,
          })}
          className="font-black uppercase tracking-[0.12em] text-[#E0F2FE]"
          style={{
            fontFamily: "var(--rb-font-label)",
            textShadow: "0 0 16px rgba(56,189,248,0.65)",
          }}
        />
      </div>

      {/* Right Electric-Blue Accent Bar */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[86cqh] w-[0.9cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #7DD3FC 0%, #2563EB 100%)",
          boxShadow: "0 0 24px rgba(56,189,248,0.9)",
        }}
      />
    </div>
  );
});
