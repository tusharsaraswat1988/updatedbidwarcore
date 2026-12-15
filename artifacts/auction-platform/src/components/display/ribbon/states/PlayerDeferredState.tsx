import { memo } from "react";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";
import type { RibbonOutcomePayload } from "../types";

/**
 * STATE 6 — PLAYER DEFERRED (V2)
 * Strictly ONE horizontal line, ZERO truncation, ZERO borders/boxes.
 * Distinct warm-amber DEFERRED identity (strictly separate from SOLD and UNSOLD).
 */
export const PlayerDeferredState = memo(function PlayerDeferredState({
  outcome,
}: {
  outcome: RibbonOutcomePayload;
}) {
  return (
    <div className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
      {/* Restrained Amber Wipe */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(245,158,11,0.65) 50%, transparent 100%)",
        }}
      />

      {/* 1. Giant Borderless DEFERRED Stamp */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex shrink-0 items-center">
        <div
          className="bw-ribbon-chamfer flex h-[86cqh] items-center justify-center px-[2.1cqw]"
          style={{
            background: "linear-gradient(135deg, #FBBF24 0%, #D97706 100%)",
            boxShadow: "0 0 28px rgba(245,158,11,0.72)",
          }}
        >
          <span
            className="font-black uppercase tracking-[0.06em] text-[#07091E] whitespace-nowrap leading-none"
            style={{ fontSize: "60cqh" }}
          >
            DEFERRED
          </span>
        </div>
      </div>

      {/* 2. Full-Height Portrait + Complete Single-Line Player Name */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex flex-1 min-w-0 flex-nowrap items-center gap-[1.8cqw] overflow-hidden">
        <RibbonImage
          src={outcome.photoUrl}
          alt={outcome.playerName}
          className="h-[88cqh] w-[88cqh] shrink-0 rounded-md object-cover object-[center_18%]"
          style={{ boxShadow: "0 0 20px rgba(245,158,11,0.55)" }}
        />

        <RibbonFitText
          text={outcome.playerName}
          initialFontSize={fitSingleLineCqH(outcome.playerName, outcome.photoUrl ? 34 : 42, {
            maxCqH: 60,
            minCqH: 12,
            charWidthEm: 0.72,
          })}
          containerClassName="flex-1"
          className="bw-ribbon-text-white font-black uppercase tracking-[0.02em]"
        />
      </div>

      {/* 3. Inline Status */}
      <div
        className="relative z-10 shrink-0 font-black uppercase tracking-[0.16em] text-[#FDE68A] whitespace-nowrap leading-none"
        style={{
          fontFamily: "var(--rb-font-label)",
          fontSize: "20cqh",
          textShadow: "0 0 14px rgba(245,158,11,0.55)",
        }}
      >
        {outcome.serialNo != null ? `#${outcome.serialNo}  •  ` : ""}
        QUEUE LATER
      </div>
    </div>
  );
});
