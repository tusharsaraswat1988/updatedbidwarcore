import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";
import { WaitingHammerIndicator } from "../waiting-stage-visuals";

function fmt(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * IPL HAMMER CHRONOMETER — Radial conic-gradient countdown ring (urgency at <= 5s)
 * paired with stacked NEXT MIN and INCREMENT telemetry tiles.
 */
export const IplHammerChronometer = memo(function IplHammerChronometer({ view }: { view: LedView }) {
  const { state, nextMinLabel, incrementLabel, timerCeiling, derivedState, manualBiddingStage } = view;
  const countdown = state.countdown;
  const hammerActive = state.isBidding;
  const isManualBidding = manualBiddingStage === "bidding";
  const isManualClosed = manualBiddingStage === "closed";
  const isWaiting = !hammerActive && !isManualBidding && !isManualClosed && derivedState === "awaitingNext";
  const urgent = hammerActive && countdown <= 5 && countdown > 0;
  const ceiling = Math.max(1, timerCeiling);
  const pct = hammerActive ? Math.max(0, Math.min(100, (countdown / ceiling) * 100)) : isManualBidding || isManualClosed ? 100 : 0;
  const deg = Math.round((pct / 100) * 360);

  const ringColor = urgent
    ? "#EF4444"
    : hammerActive || isManualBidding
      ? "#A3E635"
      : isManualClosed
        ? "#F59E0B"
        : "rgba(148, 163, 184, 0.35)";

  return (
    <div className="grid h-full w-full grid-rows-[1fr_auto] gap-[0.9cqh] min-h-0">
      <IplHybridFrame className="h-full w-full">
        <div className="flex h-full w-full flex-col items-center justify-center gap-[0.7cqh] p-[1cqh]">
          <div className="flex flex-col items-center gap-[0.3cqh]">
            <IplOrangeWave variant="deck-accent" className="w-[6.5cqw] h-[0.9cqh]" />
            <span
              className="led-label text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold uppercase tracking-[0.14em]"
              style={{ color: urgent ? "#FCA5A5" : "#CBD5E1" }}
            >
              Hammer Time
            </span>
          </div>

          {isWaiting ? (
            <WaitingHammerIndicator />
          ) : (
            <div
              className="relative flex items-center justify-center rounded-full p-[2px]"
              style={{
                width: "13.8cqh",
                height: "13.8cqh",
                background:
                  "linear-gradient(135deg, #E2E8F0 0%, #64748B 45%, #38BDF8 100%)",
                boxShadow: urgent
                  ? "0 0 24px rgba(239, 68, 68, 0.45)"
                  : hammerActive
                    ? "0 0 20px rgba(163, 230, 53, 0.22)"
                    : "none",
                animation: urgent ? "auction-urgency-pulse 0.8s ease-in-out infinite" : undefined,
              }}
            >
              <div
                className="flex items-center justify-center rounded-full h-full w-full"
                style={{
                  background: `conic-gradient(${ringColor} 0deg ${deg}deg, rgba(148, 163, 184, 0.2) ${deg}deg 360deg)`,
                }}
              >
                <div
                  className="flex flex-col items-center justify-center rounded-full bg-[#060B24] border border-blue-400/35"
                  style={{ width: "11.2cqh", height: "11.2cqh" }}
                >
                  {hammerActive ? (
                    <span
                      className="led-timer font-mono text-[clamp(1.35rem,2.1cqw,2.5rem)] font-extrabold tabular-nums leading-none"
                      style={{ color: urgent ? "#FCA5A5" : "#F8FAFC" }}
                    >
                      {fmt(countdown)}
                    </span>
                  ) : isManualBidding ? (
                    <span className="led-label text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold text-[#A3E635] tracking-[0.12em]">
                      FLOOR
                    </span>
                  ) : isManualClosed ? (
                    <span className="led-label text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold text-amber-300 tracking-[0.12em]">
                      CLOSED
                    </span>
                  ) : (
                    <span className="led-label text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold text-slate-300 tracking-[0.12em]">
                      AWAITING
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </IplHybridFrame>

      <div className="grid grid-cols-2 gap-[0.75cqw]">
        <div
          className="px-[0.9cqw] py-[0.8cqh] bg-[#131247]/95 border border-blue-500/45 min-w-0"
          style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
        >
          <div className="led-caption text-[clamp(0.62rem,0.78cqw,0.88rem)] text-slate-300/85 truncate">
            Next Min
          </div>
          <div
            className="led-value font-mono text-[clamp(0.9rem,1.25cqw,1.45rem)] font-extrabold tabular-nums truncate whitespace-nowrap mt-[0.2cqh]"
            style={{ color: "var(--accent)" }}
          >
            {view.currentPlayer ? nextMinLabel : "—"}
          </div>
        </div>

        <div
          className="px-[0.9cqw] py-[0.8cqh] bg-[#131247]/95 border border-blue-500/45 min-w-0"
          style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
        >
          <div className="led-caption text-[clamp(0.62rem,0.78cqw,0.88rem)] text-slate-300/85 truncate">
            Increment
          </div>
          <div
            className="led-value font-mono text-[clamp(0.9rem,1.25cqw,1.45rem)] font-extrabold tabular-nums truncate whitespace-nowrap mt-[0.2cqh]"
            style={{ color: "var(--accent)" }}
          >
            {view.currentPlayer ? incrementLabel : "—"}
          </div>
        </div>
      </div>
    </div>
  );
});
