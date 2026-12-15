import { memo } from "react";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";
import type { RibbonIntroStage, RibbonPlayerPayload } from "../types";

function RightChevronStream({
  count = 6,
  className = "",
  color = "#38BDF8",
  glow = "rgba(56,189,248,0.75)",
}: {
  count?: number;
  className?: string;
  color?: string;
  glow?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex flex-nowrap items-center gap-[0.55cqw] ${className}`}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <svg
          key={idx}
          viewBox="0 0 24 36"
          className="h-[58cqh] w-auto shrink-0"
          style={{
            opacity: 0.35 + ((idx % 3) * 0.28),
            filter: `drop-shadow(0 0 10px ${glow})`,
          }}
        >
          <path
            d="M3 2L16 18L3 34H10L23 18L10 2H3Z"
            fill={color}
          />
        </svg>
      ))}
    </div>
  );
}

/**
 * STATE 3 — PLAYER INTRODUCTION V3 (Two-Stage Cinematic Reveal)
 *
 * Stage 1 ("announcement", 2,000 ms):
 * - Full-width NEW PLAYER announcement with oversized rightward diagonal arrows,
 *   electric blue + metallic gold illumination, and light sweeps.
 * - ZERO player name, photo, lot #, or base price shown during Stage 1.
 *
 * Stage 2 ("reveal", minimum 10,000 ms):
 * - Animated left-to-right transparent background player name typography + subtle diagonal arrows.
 * - Glamorous animated NOW ON STAGE indicator.
 * - Full-height player photo preserving aspect ratio with directional wipe reveal (monogram fallback).
 * - Lot #, dominant complete player name, and base price.
 */
export const PlayerIntroState = memo(function PlayerIntroState({
  player,
  stage = "reveal",
}: {
  player: RibbonPlayerPayload;
  stage?: RibbonIntroStage;
}) {
  if (stage === "announcement") {
    return (
      <div
        className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden"
        data-ribbon-intro-stage="announcement"
      >
        {/* High-energy electric blue + gold entrance wipe */}
        <div
          aria-hidden="true"
          className="bw-ribbon-wipe-flash z-20"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.82) 45%, rgba(245,197,66,0.85) 65%, transparent 100%)",
          }}
        />

        {/* Background streaming rightward diagonal arrows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-around opacity-25 overflow-hidden"
        >
          <div className="bw-ribbon-arrow-stream flex items-center gap-[2.4cqw]">
            <RightChevronStream count={8} color="#38BDF8" glow="rgba(56,189,248,0.65)" />
            <RightChevronStream count={8} color="#F5C542" glow="rgba(245,197,66,0.65)" />
          </div>
        </div>

        {/* Left animated gold chevron stream */}
        <div className="relative z-10 flex flex-1 min-w-0 items-center justify-end overflow-hidden">
          <div className="bw-ribbon-arrow-stream">
            <RightChevronStream count={5} color="#38BDF8" glow="rgba(56,189,248,0.85)" />
          </div>
        </div>

        {/* Center dominant NEW PLAYER typography */}
        <div className="bw-ribbon-newplayer-slam relative z-10 flex shrink-0 items-center gap-[1.2cqw] px-[1.5cqw]">
          <div
            aria-hidden="true"
            className="bw-ribbon-chamfer h-[82cqh] w-[0.8cqw] shrink-0"
            style={{
              background: "linear-gradient(180deg, #FFE28A 0%, #F5C542 100%)",
              boxShadow: "0 0 22px rgba(245,197,66,0.9)",
            }}
          />
          <span
            className="bw-ribbon-text-gold font-black uppercase tracking-[0.1em] whitespace-nowrap leading-none"
            style={{
              fontSize: "68cqh",
              filter:
                "drop-shadow(0 0 20px rgba(56,189,248,0.65)) drop-shadow(0 3px 14px rgba(245,197,66,0.65))",
            }}
          >
            NEW PLAYER
          </span>
          <div
            aria-hidden="true"
            className="bw-ribbon-chamfer h-[82cqh] w-[0.8cqw] shrink-0"
            style={{
              background: "linear-gradient(180deg, #7DD3FC 0%, #2563EB 100%)",
              boxShadow: "0 0 22px rgba(56,189,248,0.9)",
            }}
          />
        </div>

        {/* Right animated gold/blue chevron stream */}
        <div className="relative z-10 flex flex-1 min-w-0 items-center justify-start overflow-hidden">
          <div className="bw-ribbon-arrow-stream">
            <RightChevronStream count={5} color="#F5C542" glow="rgba(245,197,66,0.85)" />
          </div>
        </div>
      </div>
    );
  }

  const displayName = (player.name || "PLAYER").toUpperCase();

  return (
    <div
      className="bw-ribbon-enter-ltr relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden"
      data-ribbon-intro-stage="reveal"
    >
      {/* Background Layer 1: Oversized transparent player name scrolling left-to-right */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center opacity-[0.14] overflow-hidden"
      >
        <div className="bw-ribbon-bg-marquee items-center whitespace-nowrap">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="bw-ribbon-bg-name-echo mx-[3.5cqw] font-black uppercase tracking-[0.08em]"
              style={{ fontSize: "94cqh", lineHeight: 1 }}
            >
              {displayName}
            </span>
          ))}
        </div>
      </div>

      {/* Background Layer 2: Subtle moving diagonal arrows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-around opacity-[0.07] overflow-hidden"
      >
        <div className="bw-ribbon-arrow-stream-slow flex items-center gap-[3cqw]">
          <RightChevronStream count={7} color="#38BDF8" glow="transparent" />
          <RightChevronStream count={7} color="#F5C542" glow="transparent" />
        </div>
      </div>

      {/* Horizontal reveal flash */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.72) 50%, transparent 100%)",
        }}
      />

      {/* 1. Glamorous Borderless Animated NOW ON STAGE Indicator (no solid box) */}
      <div className="relative z-10 flex shrink-0 flex-nowrap items-center gap-[0.9cqw] whitespace-nowrap">
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer bw-ribbon-onstage-bar h-[82cqh] w-[0.65cqw] shrink-0"
          style={{
            background: "linear-gradient(180deg, #FFE28A 0%, #38BDF8 55%, #F5C542 100%)",
            boxShadow: "0 0 18px rgba(245,197,66,0.75)",
          }}
        />
        <span
          className="bw-ribbon-beacon inline-block h-[16cqh] w-[16cqh] rounded-full shrink-0"
          style={{
            backgroundColor: "#F5C542",
            boxShadow: "0 0 14px rgba(245,197,66,0.95), 0 0 24px rgba(56,189,248,0.65)",
          }}
        />
        <span
          className="bw-ribbon-onstage-text font-black uppercase tracking-[0.14em] whitespace-nowrap leading-none"
          style={{
            fontFamily: "var(--rb-font-label)",
            fontSize: "24cqh",
          }}
        >
          NOW ON STAGE
        </span>
        <div
          aria-hidden="true"
          className="bw-ribbon-chamfer h-[64cqh] w-[0.35cqw] shrink-0 opacity-75"
          style={{
            background: "linear-gradient(180deg, transparent 0%, #38BDF8 50%, transparent 100%)",
          }}
        />
      </div>

      {/* 2. Full-Height Photo (aspect ratio preserved, wipe reveal) + Lot # + Dominant Complete Player Name */}
      <div className="relative z-10 flex flex-1 min-w-0 flex-nowrap items-center gap-[1.6cqw] overflow-hidden">
        <div className="bw-ribbon-photo-wipe flex h-[92cqh] shrink-0 items-center">
          <RibbonImage
            src={player.photoUrl}
            alt={player.name}
            className="h-full w-auto max-w-[11cqw] shrink-0 object-contain"
            style={{
              filter:
                "drop-shadow(0 0 18px rgba(56,189,248,0.58)) drop-shadow(0 2px 8px rgba(0,0,0,0.75))",
            }}
            fallback={
              <div
                className="bw-ribbon-chamfer flex h-[86cqh] w-[7.5cqw] shrink-0 items-center justify-center font-black uppercase text-white"
                style={{
                  background: "linear-gradient(135deg, #38BDF8 0%, #1D4ED8 100%)",
                  fontSize: "40cqh",
                  boxShadow: "0 0 22px rgba(56,189,248,0.6)",
                }}
              >
                {(player.name || "P").slice(0, 2)}
              </div>
            }
          />
        </div>

        {player.serialNo != null ? (
          <span
            className="shrink-0 font-black tabular-nums uppercase tracking-[0.06em] text-[#BAE6FD] whitespace-nowrap leading-none"
            style={{
              fontFamily: "var(--rb-font-num)",
              fontSize: "34cqh",
              textShadow: "0 0 12px rgba(56,189,248,0.55)",
            }}
          >
            #{player.serialNo}
          </span>
        ) : null}

        <RibbonFitText
          text={player.name}
          initialFontSize={fitSingleLineCqH(
            player.name,
            player.basePriceLabel ? (player.serialNo != null ? 32 : 38) : 56,
            {
              maxCqH: 64,
              minCqH: 12,
              charWidthEm: 0.72,
            },
          )}
          containerClassName="flex-1"
          className="bw-ribbon-text-white font-black uppercase tracking-[0.02em]"
        />
      </div>

      {/* 3. Inline Base Price (borderless gold glow) */}
      {player.basePriceLabel ? (
        <div className="relative z-10 flex shrink-0 flex-nowrap items-center gap-[0.9cqw] whitespace-nowrap">
          <div
            aria-hidden="true"
            className="bw-ribbon-chamfer h-[76cqh] w-[0.5cqw]"
            style={{ background: "linear-gradient(180deg, #FFE28A 0%, #F5C542 100%)" }}
          />
          <span
            className="font-extrabold uppercase tracking-[0.16em] text-[#FDE68A] leading-none"
            style={{ fontFamily: "var(--rb-font-label)", fontSize: "17cqh" }}
          >
            BASE
          </span>
          <span
            className="bw-ribbon-text-gold font-black tabular-nums leading-none whitespace-nowrap"
            style={{
              fontFamily: "var(--rb-font-num)",
              fontSize: fitSingleLineCqH(player.basePriceLabel, 18, {
                maxCqH: 52,
                minCqH: 20,
                charWidthEm: 0.62,
              }),
            }}
          >
            {player.basePriceLabel}
          </span>
        </div>
      ) : null}
    </div>
  );
});
