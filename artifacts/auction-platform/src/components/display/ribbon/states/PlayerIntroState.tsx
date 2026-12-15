import { memo } from "react";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";
import type { RibbonPlayerPayload } from "../types";

/**
 * STATE 3 — PLAYER INTRODUCTION (Phase 5.2)
 * Clean, dominant, single-line broadcast layout:
 * - NO role, category, city, or descriptive specifications.
 * - Retains: NOW ON STAGE indicator, full-height photo/monogram, optional lot #,
 *   dominant complete player name, and base price.
 */
export const PlayerIntroState = memo(function PlayerIntroState({
  player,
}: {
  player: RibbonPlayerPayload;
}) {
  return (
    <div className="bw-ribbon-enter-ltr relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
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

      {/* 2. Full-Height Portrait + Optional Lot # + Dominant Complete Player Name */}
      <div className="relative z-10 flex flex-1 min-w-0 flex-nowrap items-center gap-[1.6cqw] overflow-hidden">
        <RibbonImage
          src={player.photoUrl}
          alt={player.name}
          className="h-[88cqh] w-[88cqh] shrink-0 rounded-md object-cover object-[center_18%]"
          style={{
            boxShadow: "0 0 22px rgba(56,189,248,0.6)",
          }}
          fallback={
            <div
              className="bw-ribbon-chamfer flex h-[84cqh] w-[7.5cqw] shrink-0 items-center justify-center font-black uppercase text-white"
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
