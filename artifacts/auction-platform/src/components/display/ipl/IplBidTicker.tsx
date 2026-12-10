import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";
import { IPL_CHAMFER_SM_CLIP } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";

/**
 * IPL BID TICKER — 3-slot angled recent bid ladder inside the right Command Stage.
 */
export const IplBidTicker = memo(function IplBidTicker({ view }: { view: LedView }) {
  const { ladder, state } = view;

  return (
    <div
      className="grid grid-cols-[auto_repeat(3,1fr)] items-center gap-[0.8cqw] px-[1.1cqw] py-[0.75cqh] bg-[#060B24]/88 border border-slate-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] shrink-0"
      style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
    >
      <div className="flex items-center gap-[0.55cqw] pr-[0.4cqw]">
        <IplOrangeWave variant="deck-accent" className="w-[2.4cqw] h-[0.95cqh]" />
        <span className="led-label text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold uppercase tracking-[0.12em] text-slate-200">
          {!state.isBidding && ladder.length === 0 ? "Bid Ladder · Ready" : "Bid Ladder"}
        </span>
      </div>

      {ladder.map((b, i) => (
        <div
          key={b.id}
          className="flex items-center justify-between gap-2 px-[0.9cqw] py-[0.65cqh] bg-[#131247]/90 min-w-0"
          style={{
            borderLeft: `3.5px solid ${b.team.color}`,
            opacity: 1 - i * 0.16,
            clipPath: IPL_CHAMFER_SM_CLIP,
          }}
        >
          <div className="flex items-center gap-[0.45cqw] min-w-0">
            <span className="font-mono text-[clamp(0.7rem,0.85cqw,0.95rem)] font-bold text-[#F97316]">
              {i + 1}.
            </span>
            <span className="led-team text-[clamp(0.95rem,1.25cqw,1.45rem)] font-extrabold text-[#F8FAFC] truncate">
              {b.team.short}
            </span>
          </div>
          <span
            className="led-value font-mono text-[clamp(0.9rem,1.25cqw,1.45rem)] font-extrabold tabular-nums whitespace-nowrap shrink-0"
            style={{ color: "var(--accent)" }}
          >
            {b.amountLabel}
          </span>
        </div>
      ))}

      {Array.from({ length: Math.max(0, 3 - ladder.length) }).map((_, i) => (
        <div
          key={`empty-${i}`}
          className="flex items-center px-[0.9cqw] py-[0.65cqh] bg-[#131247]/40 border-l-[3.5px] border-slate-500/30 font-mono text-[clamp(0.85rem,1.05cqw,1.2rem)] font-bold text-slate-500"
          style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
        >
          —
        </div>
      ))}
    </div>
  );
});
