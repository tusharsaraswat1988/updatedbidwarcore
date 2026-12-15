import { memo } from "react";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonFitText } from "../RibbonFitText";
import type { RibbonOutcomePayload } from "../types";

/**
 * STATE 5 — PLAYER UNSOLD (V2)
 * Strictly ONE horizontal line, ZERO truncation, ZERO borders/boxes.
 * High-contrast crimson UNSOLD impact + full-height portrait + complete player name + inline status.
 */
export const PlayerUnsoldState = memo(function PlayerUnsoldState({
  outcome,
}: {
  outcome: RibbonOutcomePayload;
}) {
  return (
    <div className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
      {/* Red Wipe Flash */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(239,68,68,0.78) 50%, transparent 100%)",
        }}
      />

      {/* 1. Giant Borderless UNSOLD Stamp */}
      <div className="bw-ribbon-sold-slam relative z-10 flex shrink-0 items-center">
        <div
          className="bw-ribbon-chamfer flex h-[86cqh] items-center justify-center px-[2.2cqw]"
          style={{
            background: "linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)",
            boxShadow: "0 0 32px rgba(239,68,68,0.8)",
          }}
        >
          <span
            className="font-black uppercase tracking-[0.06em] text-white whitespace-nowrap leading-none"
            style={{
              fontSize: "64cqh",
              textShadow: "0 3px 12px rgba(0,0,0,0.45)",
            }}
          >
            UNSOLD
          </span>
        </div>
      </div>

      {/* 2. Dominant Complete Single-Line Player Name (white, no photo) */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex flex-1 min-w-0 flex-nowrap items-center gap-[1.8cqw] overflow-hidden">
        <RibbonFitText
          text={outcome.playerName}
          initialFontSize={fitSingleLineCqH(outcome.playerName, 54, {
            maxCqH: 74,
            minCqH: 14,
            charWidthEm: 0.68,
          })}
          containerClassName="flex-1"
          className="bw-ribbon-text-white font-black uppercase tracking-[0.02em]"
        />
      </div>

      {/* 3. Inline LOT PASSED Marker */}
      <div
        className="relative z-10 shrink-0 font-black uppercase tracking-[0.18em] text-[#FECACA] whitespace-nowrap leading-none"
        style={{
          fontFamily: "var(--rb-font-label)",
          fontSize: "20cqh",
          textShadow: "0 0 14px rgba(239,68,68,0.65)",
        }}
      >
        {outcome.serialNo != null ? `#${outcome.serialNo}  •  ` : ""}
        LOT PASSED
      </div>
    </div>
  );
});
