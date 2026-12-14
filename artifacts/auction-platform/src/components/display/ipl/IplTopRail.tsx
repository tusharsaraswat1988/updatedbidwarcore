import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";
import { cldUrl } from "@/lib/cloudinary";
import { LedTopBrandMark } from "../v1/led-top-brand-mark";
import { DevThemePicker } from "../v1/DevThemePicker";
import { getTopStripStandbyLabel } from "../v1/TopStrip";
import { TrialLicenseBadge } from "@/components/trial-license-badge";
import { IPL_CHAMFER_SM_CLIP } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";
import { formatLedDateDDMMYYYY } from "@/lib/led-view/format-led-date";

/**
 * IPL TOP RAIL — bevelled broadcast header with tournament crest, title sponsor,
 * centered BidWar brand mark, high-contrast status beacon, and pool counter.
 */
export const IplTopRail = memo(function IplTopRail({ view }: { view: LedView }) {
  const { tournament, state, remaining, totalPlayers, sponsors, manualBiddingStage } = view;
  const paused = view.derivedState === "paused";
  const awaitingNext = view.derivedState === "awaitingNext";
  const isManualBidding = manualBiddingStage === "bidding" && !paused;
  const isManualClosed = manualBiddingStage === "closed" && !paused;
  const live = state.isBidding && !paused;
  const stageLiveStandby =
    view.auctionStatus === "active" &&
    !live &&
    !paused &&
    !awaitingNext &&
    !view.currentPlayer &&
    view.derivedState !== "banner" &&
    view.derivedState !== "break" &&
    view.derivedState !== "preAuction";

  const showHeaderSponsor = Boolean(view.currentPlayer) && view.derivedState !== "banner";
  const showStatusPill =
    live ||
    isManualBidding ||
    isManualClosed ||
    paused ||
    awaitingNext ||
    stageLiveStandby ||
    (Boolean(view.currentPlayer) && view.derivedState !== "banner");

  const standbyLabel = getTopStripStandbyLabel({ derivedState: view.derivedState });

  const titleSponsor =
    sponsors?.find((s) => s.tier === "title") ??
    sponsors?.find((s) => s.tier === "co_sponsor") ??
    sponsors?.[0] ??
    null;

  return (
    <header
      className="relative grid h-full min-h-[6.2cqh] max-h-[6.2cqh] grid-cols-[1fr_auto_1fr] items-center gap-[1.5cqw] px-[2.4%] border-b-2 border-[#60A5FA]/55 shadow-[0_6px_20px_rgba(2,1,16,0.55)] backdrop-blur-md z-10 overflow-hidden"
      style={{
        background:
          "linear-gradient(90deg, rgba(16, 28, 86, 0.94) 0%, rgba(8, 13, 44, 0.96) 50%, rgba(16, 28, 86, 0.94) 100%)",
      }}
    >
      <IplOrangeWave
        variant="header-ribbon"
        className="absolute left-0 bottom-0 h-[1.1cqh] w-[46%] opacity-95 z-0"
      />
      {/* Left: Tournament Crest + Name + Title Sponsor */}
      <div className="relative z-10 col-start-1 flex items-center gap-[0.8cqw] min-w-0 justify-self-start max-w-full">
        {tournament.logoUrl ? (
          <img
            src={cldUrl(tournament.logoUrl, "teamLogo")}
            alt={tournament.name}
            className="h-[4.2cqh] w-[4.2cqh] shrink-0 rounded-md object-contain bg-white p-[0.3cqh] border border-[rgba(203,213,225,0.65)]"
          />
        ) : (
          <div className="h-[4.2cqh] w-[4.2cqh] shrink-0 rounded-md bg-white text-[#0B0A2B] font-extrabold text-[1.4cqh] flex items-center justify-center border border-[rgba(203,213,225,0.65)]">
            {tournament.name.slice(0, 3).toUpperCase()}
          </div>
        )}

        <div className="min-w-0">
          <div className="led-tournament text-[clamp(0.92rem,1.28cqw,1.65rem)] font-extrabold uppercase tracking-[0.03em] text-[#F8FAFC] truncate leading-none">
            {tournament.name}
          </div>
          {(tournament.venue || tournament.date) && (
            <div className="led-caption text-[clamp(0.62rem,0.78cqw,0.9rem)] text-slate-300/80 truncate mt-[0.25cqh]">
              {[tournament.venue, formatLedDateDDMMYYYY(tournament.date)].filter(Boolean).join(" • ")}
            </div>
          )}
        </div>

        {showHeaderSponsor && titleSponsor && (
          <div className="hidden @lg/stage:flex items-center gap-[0.6cqw] ml-[0.6cqw] pl-[0.9cqw] border-l border-white/20 shrink-0">
            <span className="led-caption text-[clamp(0.55rem,0.7cqw,0.8rem)] text-slate-300/80 uppercase tracking-[0.12em]">
              Presented by
            </span>
            <div className="flex items-center gap-[0.45cqw] px-[0.75cqw] py-[0.35cqh] rounded bg-white text-[#0B0A2B] font-extrabold shadow-sm">
              {titleSponsor.logoUrl ? (
                <img
                  src={titleSponsor.logoUrl}
                  alt={titleSponsor.name}
                  className="h-[2.6cqh] max-w-[5.5cqw] object-contain"
                />
              ) : (
                <span className="text-[clamp(0.68rem,0.85cqw,0.95rem)] uppercase tracking-wide">
                  {titleSponsor.name}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Center: BidWar Broadcast Mark */}
      <div className="relative z-10 col-start-2 flex items-center justify-center">
        <LedTopBrandMark />
      </div>

      {/* Right: Trial Badge + High-Contrast Status Pill + Pool Counter + DevThemePicker */}
      <div className="relative z-10 col-start-3 flex items-center gap-[0.9cqw] justify-self-end shrink-0">
        {tournament.isTrial && <TrialLicenseBadge />}

        {showStatusPill && (
          <div
            className={`flex items-center gap-[0.45cqw] px-[1cqw] py-[0.5cqh] font-['Space_Grotesk'] text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold uppercase tracking-[0.1em] border ${
              live
                ? "bg-[#DC2626] border-[#FCA5A5] text-white shadow-[0_0_14px_rgba(239,68,68,0.45)]"
                : paused
                  ? "bg-[#D97706] border-[#FDE68A] text-[#07061F]"
                  : "bg-[#A3E635] border-[#D9F99D] text-[#07061F]"
            }`}
            style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
          >
            <span
              className={`size-[0.75cqh] rounded-full shrink-0 ${
                live ? "bg-white animate-pulse" : paused ? "bg-[#07061F]" : "bg-[#07061F]"
              }`}
            />
            <span>
              {live
                ? "LIVE"
                : isManualBidding
                  ? "LIVE FLOOR BIDDING"
                  : isManualClosed
                    ? "BIDDING CLOSED"
                    : paused
                      ? "PAUSED"
                      : standbyLabel}
            </span>
          </div>
        )}

        <div
          className="flex items-center gap-[0.5cqw] px-[1cqw] py-[0.5cqh] bg-[#1E1B6E]/85 border border-[rgba(203,213,225,0.45)] font-mono text-[clamp(0.8rem,1cqw,1.15rem)] font-bold tabular-nums text-white"
          style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
        >
          <span className="text-slate-300 font-['Space_Grotesk'] text-[clamp(0.65rem,0.8cqw,0.9rem)] tracking-wider">
            POOL
          </span>
          <span style={{ color: "var(--accent)" }}>{remaining}</span>
          <span className="text-slate-400">/ {totalPlayers}</span>
        </div>

        <DevThemePicker placement="inline" />
      </div>
    </header>
  );
});
