import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";
import { WaitingBroadcastCenter } from "../waiting-stage-visuals";

/**
 * IPL BID COMMAND PLATE — Dominant tabular current bid (inline whitespace-nowrap),
 * unique bidder pulse indicators, and full-width angled Leading Franchise Banner.
 */
export const IplBidCommandPlate = memo(function IplBidCommandPlate({ view }: { view: LedView }) {
  const {
    state,
    leadingTeam,
    currentBidLabel,
    uniqueBidders,
    derivedState,
    hasTeamBid,
    manualBiddingStage,
    currentPlayer,
  } = view;
  const isManualBidding = manualBiddingStage === "bidding";
  const isManualClosed = manualBiddingStage === "closed";
  const isManualMode = isManualBidding || isManualClosed;
  const showLeading = !isManualMode && (state.isBidding || derivedState === "sold");
  const bidAmountLabel = isManualMode || hasTeamBid ? "Current Bid" : "Bid Starts At";

  if (derivedState === "awaitingNext" || !currentPlayer) {
    return (
      <IplHybridFrame className="h-full w-full">
        <WaitingBroadcastCenter compact />
      </IplHybridFrame>
    );
  }

  return (
    <IplHybridFrame className="h-full w-full">
      <div
        key={state.currentBid}
        className="relative flex h-full w-full flex-col justify-between px-[1.8cqw] py-[1.6cqh]"
        style={{ animation: "auction-bid-flash 1.2s ease-out" }}
      >
        {/* Top Kicker + Orange Wave Accent + Unique Bidders Dots */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-[0.8cqw]">
            <span
              className="led-label text-[clamp(0.85rem,1.15cqw,1.35rem)] font-extrabold uppercase tracking-[0.14em]"
              style={{ color: "var(--accent)" }}
            >
              {bidAmountLabel}
            </span>
            <IplOrangeWave variant="deck-accent" className="w-[7.5cqw] h-[1.1cqh]" />
          </div>

          {uniqueBidders > 0 && (
            <div className="flex items-center gap-[0.45cqw]" title={`${uniqueBidders} Unique Bidders`}>
              {Array.from({ length: Math.min(uniqueBidders, 5) }).map((_, i) => (
                <span
                  key={i}
                  className="size-[0.95cqh] rounded-full"
                  style={{
                    backgroundColor: "var(--accent)",
                    boxShadow: "0 0 8px var(--accent-glow)",
                  }}
                />
              ))}
              {uniqueBidders > 5 && (
                <span className="font-mono text-[clamp(0.7rem,0.85cqw,1rem)] font-bold text-slate-300">
                  +{uniqueBidders - 5}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Mega Bid Amount — whitespace-nowrap prevents ₹ wrapping */}
        <div
          className="led-hero font-['Barlow_Condensed'] text-[clamp(3.6rem,7.8cqw,9.2rem)] font-extrabold leading-[0.86] tracking-tight tabular-nums whitespace-nowrap my-auto"
          style={{
            color: "var(--stage-text)",
            textShadow: "0 6px 24px rgba(37, 99, 235, 0.45)",
          }}
        >
          {currentBidLabel}
        </div>

        {/* Leading Franchise Banner */}
        {showLeading && hasTeamBid && leadingTeam && state.currentBid > 0 ? (
          <div
            className="grid grid-cols-[0.5cqw_auto_1fr_auto] items-center gap-[0.75cqw] px-[0.85cqw] py-[0.85cqh] border border-slate-300/40"
            style={{
              background:
                "linear-gradient(90deg, rgba(30, 27, 110, 0.96) 0%, rgba(15, 23, 42, 0.96) 100%)",
              clipPath: IPL_CHAMFER_SM_CLIP,
            }}
          >
            <div className="h-[4.6cqh] w-full" style={{ backgroundColor: leadingTeam.color }} />

            {leadingTeam.logoUrl ? (
              <img
                src={leadingTeam.logoUrl}
                alt={leadingTeam.name}
                className="h-[4.6cqh] w-[4.6cqh] rounded-md object-contain bg-white p-[0.25cqh] shrink-0"
              />
            ) : (
              <div
                className="h-[4.6cqh] w-[4.6cqh] rounded-md flex items-center justify-center font-extrabold text-[1.6cqh] text-[#07061F] shrink-0"
                style={{ backgroundColor: leadingTeam.color }}
              >
                {leadingTeam.short}
              </div>
            )}

            <div className="min-w-0">
              <div className="led-team text-[clamp(0.95rem,1.42cqw,1.8rem)] font-extrabold uppercase tracking-[0.02em] text-[#F8FAFC] truncate leading-none">
                {leadingTeam.name}
              </div>
              <div className="led-caption text-[clamp(0.68rem,0.85cqw,1rem)] text-slate-300 mt-[0.3cqh] truncate">
                {uniqueBidders > 0 ? `${uniqueBidders} Franchises Bidding` : "Leading Bid"}
              </div>
            </div>

            <div
              className="px-[0.7cqw] py-[0.45cqh] font-['Space_Grotesk'] text-[clamp(0.62rem,0.78cqw,0.92rem)] font-extrabold uppercase tracking-[0.06em] shrink-0"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-on)",
                clipPath: IPL_CHAMFER_SM_CLIP,
              }}
            >
              Highest Bidder
            </div>
          </div>
        ) : isManualBidding && derivedState !== "sold" ? (
          <div
            className="flex items-center justify-between px-[1.1cqw] py-[0.9cqh] border border-emerald-400/50 bg-[#071F17]/85"
            style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
          >
            <span className="inline-flex items-center gap-[0.65cqw] led-label text-[clamp(0.85rem,1.15cqw,1.35rem)] font-extrabold uppercase tracking-[0.12em] text-[#A3E635]">
              <span className="size-[0.95cqh] rounded-full bg-[#A3E635] animate-pulse shrink-0" />
              LIVE FLOOR BIDDING
            </span>
            <span className="led-caption text-[clamp(0.7rem,0.9cqw,1rem)] font-bold uppercase tracking-[0.08em] text-slate-300">
              Floor Auction Active
            </span>
          </div>
        ) : isManualClosed && derivedState !== "sold" ? (
          <div
            className="flex items-center justify-between px-[1.1cqw] py-[0.9cqh] border border-amber-400/55 bg-[#2A1905]/85"
            style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
          >
            <span className="inline-flex items-center gap-[0.65cqw] led-label text-[clamp(0.85rem,1.15cqw,1.35rem)] font-extrabold uppercase tracking-[0.12em] text-amber-300">
              BIDDING CLOSED
            </span>
            <span className="led-caption text-[clamp(0.7rem,0.9cqw,1rem)] font-bold uppercase tracking-[0.08em] text-amber-100/80">
              Confirming Winning Team
            </span>
          </div>
        ) : (
          <div
            className="flex items-center justify-between px-[1.1cqw] py-[0.9cqh] border border-slate-400/25 bg-[#07061F]/70"
            style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
          >
            <span className="led-label text-[clamp(0.8rem,1.05cqw,1.2rem)] text-slate-300">
              {state.isBidding ? "Bidding Open — Awaiting Opening Bid" : "On Stage — Ready for Bidding"}
            </span>
          </div>
        )}
      </div>
    </IplHybridFrame>
  );
});
