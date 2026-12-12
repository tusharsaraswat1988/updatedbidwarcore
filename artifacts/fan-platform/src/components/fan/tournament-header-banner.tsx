import React, { useState } from "react";
import { MapPin, Calendar, Trophy, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { fanPublicAsset } from "./broadcast-primitives";

export interface TournamentHeaderBannerProps {
  tournament: {
    id: number;
    name: string;
    sport?: string | null;
    city?: string | null;
    venue?: string | null;
    auctionVenue?: string | null;
    tournamentVenue?: string | null;
    auctionCode?: string | null;
    auctionDate?: string | null;
    auctionTime?: string | null;
    mainBannerUrl?: string | null;
    logoUrl?: string | null;
    status?: string;
  };
  isAuctionLive?: boolean;
  isScoringLive?: boolean;
  compact?: boolean;
  className?: string;
}

export function TournamentHeaderBanner({
  tournament,
  isAuctionLive = false,
  isScoringLive = false,
  compact = false,
  className,
}: TournamentHeaderBannerProps) {
  const [expanded, setExpanded] = useState(false);
  const sport = (tournament.sport || "cricket").toLowerCase();
  const isCompleted = (tournament.status || "").trim().toLowerCase() === "completed";
  const isLive = !isCompleted && (isAuctionLive || isScoringLive);

  // Sport-specific fallback gradients when mainBannerUrl is missing (Light + Dark parity)
  const sportFallbackGradient =
    sport === "badminton"
      ? "from-sky-50 via-white to-indigo-50/70 dark:from-indigo-950 dark:via-slate-900 dark:to-sky-950"
      : "from-amber-50/70 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950";

  // Compact 1-Line Broadcast Strip during Live Auction Floor (keeps action above the fold on mobile!)
  if (compact && !expanded) {
    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 text-slate-900 shadow-xs mb-2 transition-all dark:border-white/[0.08] dark:bg-[#0D1526]/95 dark:text-white",
          className
        )}
        data-testid="tournament-header-banner"
      >
        <div className="flex items-center justify-between gap-2.5 px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="h-8 w-8 shrink-0 rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-white/15 dark:bg-slate-900 flex items-center justify-center overflow-hidden">
              {tournament.logoUrl ? (
                <img
                  src={tournament.logoUrl}
                  alt={tournament.name}
                  className="h-full w-full object-contain"
                />
              ) : (
                <Trophy className="h-4 w-4 text-amber-500" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="min-w-0 truncate font-display font-black text-[13px] sm:text-base text-slate-900 dark:text-white leading-snug uppercase tracking-tight">
                  {tournament.name}
                </h1>
                {isLive && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500 text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                    LIVE
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                <span className="capitalize">{tournament.sport || "Sports"}</span>
                {tournament.city ? ` · ${tournament.city}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:text-white cursor-pointer"
            aria-label="Show tournament details"
          >
            <span>Details</span>
            <ChevronDown className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white text-slate-900 shadow-md mb-2.5 sm:mb-3 transition-all dark:border-white/[0.08] dark:bg-slate-950 dark:text-white dark:shadow-xl",
        className
      )}
      data-testid="tournament-header-banner"
    >
      {/* ── Background Layer: Custom Banner or Atmospheric Stadium Floodlights ── */}
      <div className="absolute inset-0 z-0">
        <img
          src={
            tournament.mainBannerUrl
              ? tournament.mainBannerUrl
              : sport === "badminton"
              ? fanPublicAsset("assets/branding/arena-badminton-spotlight.jpg")
              : fanPublicAsset("assets/branding/stadium-cricket-floodlights.jpg")
          }
          alt=""
          aria-hidden="true"
          className={cn(
            "h-full w-full object-cover object-center filter saturate-110",
            tournament.mainBannerUrl
              ? "opacity-15 dark:opacity-40"
              : "opacity-[0.09] dark:opacity-[0.34]"
          )}
        />
        <div
          className={cn(
            "absolute inset-0 bg-gradient-to-r",
            tournament.mainBannerUrl
              ? "from-white via-white/90 to-white/60 dark:from-slate-950 dark:via-slate-950/85 dark:to-transparent"
              : cn("opacity-90", sportFallbackGradient, "from-white/95 via-white/90 to-white/75 dark:from-[#070B14]/95 dark:via-[#0B1222]/85 dark:to-[#070B14]/65")
          )}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-white/90 via-transparent to-white/30 dark:from-[#070B14] dark:via-transparent dark:to-black/25" />
      </div>

      {/* ── Foreground Content ── */}
      <div className="relative z-10 flex items-start sm:items-center justify-between gap-3 p-3.5 sm:p-5">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          {/* Foreground Tournament Logo Badge */}
          <div className="relative h-12 w-12 sm:h-16 sm:w-16 shrink-0 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-md dark:border-white/15 dark:bg-slate-900/90 backdrop-blur-md flex items-center justify-center overflow-hidden">
            {tournament.logoUrl ? (
              <img
                src={tournament.logoUrl}
                alt={tournament.name}
                className="h-full w-full object-contain filter drop-shadow-sm"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-amber-500 dark:text-amber-400 bg-amber-500/10 rounded-xl">
                <Trophy className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
            )}
          </div>

          {/* Title & Metadata */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200 dark:bg-white/10 dark:text-slate-200 dark:border-white/10">
                {tournament.sport || "Sport"}
              </span>

              {isLive ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-sm shadow-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                  LIVE NOW
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300/80 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30">
                  {tournament.status || "Active"}
                </span>
              )}
            </div>

            <h1 className="font-display font-black text-lg sm:text-2xl text-slate-900 dark:text-white leading-tight break-words">
              {tournament.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 mt-1">
              {tournament.city && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                  <span>
                    {tournament.tournamentVenue || tournament.venue
                      ? `${tournament.tournamentVenue || tournament.venue}, `
                      : ""}
                    {tournament.city}
                    {tournament.auctionVenue &&
                    tournament.auctionVenue !== (tournament.tournamentVenue || tournament.venue)
                      ? ` · Auction: ${tournament.auctionVenue}`
                      : ""}
                  </span>
                </span>
              )}
              {tournament.auctionDate && (
                <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {new Date(tournament.auctionDate).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {compact && expanded && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:text-white cursor-pointer"
            aria-label="Collapse tournament details"
          >
            <span>Less</span>
            <ChevronUp className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

export default TournamentHeaderBanner;
