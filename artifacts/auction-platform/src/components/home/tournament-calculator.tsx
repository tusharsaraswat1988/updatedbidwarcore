import { ArrowRight, Zap } from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";
import { AuctionExperienceSimulator } from "./auction-experience-simulator";

export function TournamentCalculator({
  onStartTrial,
  variant = "dark",
}: {
  onStartTrial: () => void;
  variant?: "dark" | "light";
}) {
  const isLight = variant === "light";

  if (isLight) {
    return (
      <section id="simulator" className="mx-auto min-w-0 max-w-7xl px-5 py-16 sm:py-20 scroll-mt-24">
        <span id="calculator" className="sr-only" aria-hidden="true" />

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Interactive Broadcast Preview
            </p>
            <h2 className="text-display-lg mt-2.5 text-slate-900">
              Test Live Bidding Across All 4 Broadcast Screens
            </h2>
            <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
              Click raise-bid or hammer controls below to preview how the venue LED wall, remote viewer, OBS stream overlay, and team-owner mobile screen update together.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
            <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
            <span>Sample simulation data · Demo players &amp; virtual purses</span>
          </div>
        </div>

        {/* Selected Navy Broadcast Container — preserves BidWar's arena LED character */}
        <div className="bw-broadcast-dark relative min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-[#0F172A] p-3 sm:p-5 shadow-lg">
          <div className="relative flex flex-wrap items-center justify-between gap-3 mb-3 px-1">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] font-mono font-bold text-amber-400">
                <Zap className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span>Live Auction Simulator</span>
              </div>
              <span className="h-3 w-px bg-white/20 hidden sm:inline-block" />
              <span className="text-xs text-slate-300 hidden sm:inline-block">
                Sample Demo Room · Switch screen tabs or trigger bids
              </span>
            </div>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-mono uppercase font-bold text-emerald-300">
              Interactive Demo Engine
            </span>
          </div>

          <AuctionExperienceSimulator onStartTrial={onStartTrial} />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 px-1">
            <div className="text-xs sm:text-sm text-slate-300">
              <span className="font-semibold text-white">Ready to run your auction?</span> Set up your tournament in under 5 minutes with a free 2-team trial.
            </div>
            <a
              href="/organizer?tab=signup"
              className="gold-button gold-button-hover min-h-11 inline-flex items-center justify-center gap-1.5 rounded-lg px-5 py-2.5 text-xs font-semibold"
            >
              <span>Create a Free Tournament</span>
              <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="simulator" className="mx-auto min-w-0 max-w-7xl px-3 py-3 sm:px-4 sm:py-5">
      <span id="calculator" className="sr-only" aria-hidden="true" />
      <div className="panel-rail relative min-w-0 overflow-hidden rounded-2xl border border-primary/25 bg-card/40 p-2 sm:p-3">
        <div className="pointer-events-none absolute inset-0 scan-lines opacity-20" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[image:var(--gradient-gold)] opacity-15 blur-3xl" />

        <div className="relative flex items-center justify-between gap-3 mb-2 px-1">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] font-mono font-bold text-primary">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>Live Auction Simulator</span>
            </div>
            <span className="h-3 w-px bg-white/20 hidden sm:inline-block" />
            <span className="text-xs text-muted-foreground hidden sm:inline-block">
              Interactive Organizer Desk &amp; Connected Broadcast Screens
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[10px] font-mono uppercase font-bold text-emerald-400">
              Live Interactive Engine
            </span>
          </div>
        </div>

        <AuctionExperienceSimulator onStartTrial={onStartTrial} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 px-2">
          <div className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Ready to run your auction?</span> Set up your tournament in under 5 minutes with a zero-risk 2-team free trial.
          </div>
          <a
            href="/organizer?tab=signup"
            className="gold-button gold-button-hover min-h-10 inline-flex items-center justify-center rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wider"
          >
            Start Free Trial (2 Teams) →
          </a>
        </div>
      </div>
    </section>
  );
}
