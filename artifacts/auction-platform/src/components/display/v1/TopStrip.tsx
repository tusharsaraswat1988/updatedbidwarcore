import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";
import { cldUrl } from "@/lib/cloudinary";
import { LedTopBrandMark } from "./led-top-brand-mark";
import { DevThemePicker } from "./DevThemePicker";
import { TrialLicenseBadge } from "@/components/trial-license-badge";

export function getTopStripStandbyLabel({
  derivedState,
}: {
  derivedState: LedView["derivedState"];
}): string {
  if (derivedState === "awaitingNext") return "Next Player Up";
  return "ON DECK";
}

/**
 * TOP STRIP — OBS crest (center), tournament line, LIVE pill, remaining counter.
 */
export const TopStrip = memo(function TopStrip({ view }: { view: LedView }) {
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
  // TopCenterBroadcastBeacon owns the stage status when SponsorSpotlight / Banner is active;
  // show a reverse-color LIVE pill in the header when the auction has started on deck.
  const showStatusPill =
    live ||
    isManualBidding ||
    isManualClosed ||
    paused ||
    awaitingNext ||
    stageLiveStandby ||
    (Boolean(view.currentPlayer) && view.derivedState !== "banner");

  const standbyLabel = getTopStripStandbyLabel({
    derivedState: view.derivedState,
  });

  const titleSponsor =
    sponsors?.find((s) => s.tier === "title") ??
    sponsors?.find((s) => s.tier === "co_sponsor") ??
    sponsors?.[0] ??
    null;

  return (
    <div className="relative grid h-full min-h-[6.6cqh] max-h-[6.6cqh] grid-cols-[1fr_auto_1fr] items-center gap-[1.7cqw] overflow-hidden px-[3%] border-b border-[color:color-mix(in_srgb,var(--accent)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--stage-surface)_92%,transparent)] backdrop-blur-md">
      <div className="pointer-events-none absolute inset-y-0 left-1/2 z-10 flex -translate-x-1/2 items-center">
        <LedTopBrandMark />
      </div>

      <div className="col-start-1 flex items-center gap-3 min-w-0 justify-self-start">
        <div className="hidden @md/stage:flex items-center gap-[1cqw] min-w-0 max-h-[5.6cqh]">
          {tournament.logoUrl ? (
            <img
              src={cldUrl(tournament.logoUrl, "headerLogo")}
              alt=""
              className="h-[4.6cqh] w-auto max-w-[8cqw] shrink-0 object-contain"
              loading="eager"
              decoding="async"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          ) : null}
          <div className="flex min-w-0 flex-col justify-center leading-none">
            <span className="led-label text-[clamp(0.62rem,0.78cqw,0.9rem)] font-bold uppercase tracking-[0.08em] text-white/70">
              Tournament
            </span>
            <span className="mt-0.5 truncate led-tournament font-['Bebas_Neue'] text-[clamp(1.05rem,1.55cqw,1.95rem)] tracking-[0.05em] uppercase text-white font-bold leading-none">
              {tournament.name}
            </span>
          </div>

          {/* Clean Title Sponsor Sightline in Header (live bidding only — omitted on banner/idle) */}
          {showHeaderSponsor && titleSponsor?.logoUrl ? (
            <div className="hidden @lg/stage:flex items-center gap-[0.55cqw] pl-[1cqw] border-l border-white/20">
              <span className="text-[clamp(0.48rem,0.65cqw,0.72rem)] font-mono uppercase tracking-[0.18em] text-white/55 whitespace-nowrap">
                Presented by
              </span>
              <div className="flex h-[3.6cqh] items-center justify-center rounded-md bg-white px-1.5 py-0.5 shadow-sm">
                <img
                  src={cldUrl(titleSponsor.logoUrl, "headerLogo")}
                  alt={titleSponsor.name || "Title Sponsor"}
                  className="h-full w-auto max-w-[6.5cqw] object-contain"
                  loading="eager"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              </div>
            </div>
          ) : showHeaderSponsor && titleSponsor?.name ? (
            <div className="hidden @lg/stage:flex items-center gap-[0.6cqw] pl-[1cqw] border-l border-white/20">
              <span className="text-[clamp(0.48rem,0.65cqw,0.72rem)] font-mono uppercase tracking-[0.18em] text-white/55 whitespace-nowrap">
                Presented by
              </span>
              <span className="text-[clamp(0.6rem,0.85cqw,0.9rem)] font-bold uppercase tracking-[0.05em] text-amber-300 whitespace-nowrap">
                {titleSponsor.name}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <div
        aria-hidden
        className="col-start-2 w-[min(11.5cqw,18cqw)] shrink-0"
      />

      <div className="col-start-3 relative z-20 flex items-center justify-end gap-4 justify-self-end">
        {tournament.isTrial ? <TrialLicenseBadge size="led" /> : null}
        {showStatusPill ? (
          <div
            className={`flex items-center gap-2 px-4 py-1.5 border ${
              stageLiveStandby
                ? "border-white/50 shadow-[0_0_22px_var(--accent-glow)]"
                : live
                  ? "border-red-500/60 bg-red-500/20 shadow-[0_0_15px_rgba(239,68,68,0.3)]"
                  : paused || awaitingNext
                    ? "border-amber-400/55 bg-amber-400/15 shadow-[0_0_15px_rgba(251,191,36,0.22)]"
                    : "border-white/25 bg-white/[0.08]"
            }`}
            style={
              stageLiveStandby
                ? {
                    background:
                      "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F7DF8A) 85%, #ffffff) 0%, var(--accent, #F7DF8A) 100%)",
                    color: "var(--accent-on, #060B18)",
                  }
                : undefined
            }
          >
            {stageLiveStandby ? (
              <>
                <span className="relative flex size-2.5 sm:size-3 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-600 opacity-80" />
                  <span className="relative inline-flex size-2.5 sm:size-3 rounded-full bg-red-600 ring-2 ring-black/20" />
                </span>
                <span className="led-status text-[clamp(0.8rem,1.05cqw,1.2rem)] font-black uppercase tracking-[0.08em] whitespace-nowrap">
                  Auction is Live
                </span>
              </>
            ) : !live && !paused ? (
              <>
                <span
                  className={`size-2 sm:size-2.5 rounded-full shrink-0 ${
                    awaitingNext
                      ? "bg-amber-400 animate-pulse shadow-[0_0_10px_#fbbf24]"
                      : "animate-pulse"
                  }`}
                  style={
                    awaitingNext
                      ? undefined
                      : {
                          backgroundColor: "var(--accent)",
                          boxShadow: "0 0 10px var(--accent-glow)",
                        }
                  }
                />
                <span
                  className={`led-status text-[clamp(0.8rem,1.05cqw,1.2rem)] font-extrabold uppercase tracking-[0.06em] whitespace-nowrap ${
                    awaitingNext ? "text-amber-200" : "text-white/95"
                  }`}
                >
                  {isManualBidding
                    ? "Live · Floor Bidding"
                    : isManualClosed
                      ? "Bidding Closed"
                      : standbyLabel}
                </span>
              </>
            ) : (
              <>
                <span
                  className={`size-2.5 sm:size-3 rounded-full shrink-0 ${
                    live
                      ? "bg-red-500 animate-pulse shadow-[0_0_12px_#ef4444]"
                      : "bg-amber-400 shadow-[0_0_10px_#fbbf24]"
                  }`}
                />
                <span
                  className={`led-status text-[clamp(0.85rem,1.15cqw,1.3rem)] font-extrabold uppercase tracking-[0.06em] leading-tight ${
                    live ? "text-red-200" : "text-amber-200"
                  }`}
                >
                  {live ? "Live · Bidding Open" : "Paused"}
                </span>
              </>
            )}
          </div>
        ) : null}

        <div className="flex flex-col items-end justify-center leading-none">
          <span className="led-label text-[clamp(0.62rem,0.78cqw,0.88rem)] font-bold uppercase tracking-[0.08em] text-white/70">
            Players Remaining
          </span>
          <span className="led-value font-['Bebas_Neue'] text-[clamp(1.2rem,1.8cqw,2.1rem)] tabular-nums mt-0.5 text-white font-black leading-none">
            <span style={{ color: "var(--accent)" }}>{remaining}</span>
            <span className="text-white/60 font-bold"> / {totalPlayers}</span>
          </span>
        </div>

        <DevThemePicker placement="inline" />
      </div>
    </div>
  );
});
