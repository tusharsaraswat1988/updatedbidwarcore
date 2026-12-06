import React from "react";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Calendar,
  Trophy,
  Award,
  Gavel,
  Users,
  Shield,
  History,
  Flame,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuctionViewTab, AuctionNavCounts } from "./fan-navigation-context";
import { BroadcastSignalBars } from "./broadcast-primitives";

export type FanNavSection =
  | "overview"
  | "matches"
  | "standings"
  | "leaders"
  | "auction";

export type FanModuleTab = FanNavSection | "scoring";

export interface UnifiedModuleNavProps {
  productMode?: "auction_only" | "scoring_only" | "both";
  showAuctionTab: boolean;
  showScoringTab?: boolean;
  showMatchesTab?: boolean;
  showStandingsTab?: boolean;
  showLeadersTab?: boolean;
  activeTab: FanNavSection | string;
  onTabChange: (tab: FanNavSection) => void;
  activeAuctionView?: AuctionViewTab;
  onAuctionViewChange?: (view: AuctionViewTab) => void;
  auctionCounts?: AuctionNavCounts;
  onOpenCheer?: () => void;
  isAuctionLive?: boolean;
  isScoringLive?: boolean;
  isCompleted?: boolean;
  sport?: string | null;
  className?: string;
}

export function UnifiedModuleNav({
  showAuctionTab,
  showScoringTab = true,
  showMatchesTab = true,
  showStandingsTab = false,
  showLeadersTab = false,
  activeTab,
  onTabChange,
  activeAuctionView = "floor",
  onAuctionViewChange,
  auctionCounts,
  onOpenCheer,
  isAuctionLive = false,
  isScoringLive = false,
  isCompleted = false,
  sport,
  className,
}: UnifiedModuleNavProps) {
  // If neither scoring nor auction is enabled, render nothing
  if (!showAuctionTab && !showScoringTab) {
    return null;
  }

  // ── AUCTION-ONLY INTELLIGENT BROADCAST NAVIGATION ──────────────────────────
  // Never show scoring tabs (Overview/Matches/Standings/Leaders) for auction-only tournaments.
  // Surface Floor / Purses / Squads / Lots / Cheer directly in one clean primary bar.
  if (showAuctionTab && !showScoringTab) {
    const auctionTabs: Array<{
      id: AuctionViewTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      count?: number;
      isLive?: boolean;
    }> = [
      {
        id: "floor",
        label: isCompleted ? "Summary" : "Auction Floor",
        icon: Gavel,
        isLive: !isCompleted && (isAuctionLive || Boolean(auctionCounts?.isLive)),
      },
      {
        id: "purses",
        label: "Team Purses",
        icon: Users,
        count: auctionCounts?.teamsCount,
      },
      {
        id: "squads",
        label: "Squads",
        icon: Shield,
      },
      {
        id: "lots",
        label: "Lot History",
        icon: History,
        count: auctionCounts?.completedLotsCount,
      },
    ];

    return (
      <nav
        className={cn(
          "hidden sm:flex sticky top-[57px] z-30 w-full items-center justify-center my-2 sm:my-3 py-1 bg-[#f4f6fb]/85 dark:bg-[#070B14]/85 backdrop-blur-md",
          className
        )}
        aria-label="Auction arena navigation"
      >
        <div
          role="tablist"
          aria-label="Auction navigation tabs"
          className="inline-flex items-center p-1 sm:p-1.5 rounded-2xl bg-slate-200/75 border border-slate-300/70 dark:bg-white/[0.05] dark:border-white/[0.08] backdrop-blur-md shadow-lg gap-1 sm:gap-1.5 max-w-full overflow-x-auto no-scrollbar"
        >
          {auctionTabs.map((item) => {
            const Icon = item.icon;
            const isActive = activeAuctionView === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                role="tab"
                id={`fan-auction-tab-${item.id}`}
                aria-selected={isActive}
                whileTap={{ scale: 0.96 }}
                onClick={() => onAuctionViewChange?.(item.id)}
                className={cn(
                  "relative flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl font-display text-xs sm:text-sm font-bold tracking-wide transition-colors duration-200 select-none min-h-[40px] cursor-pointer whitespace-nowrap shrink-0",
                  isActive
                    ? "text-slate-950 font-black"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-300/50 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.06] border border-transparent"
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="desktop-auction-nav-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 shadow-md shadow-amber-500/25"
                  />
                )}
                <Icon
                  className={cn(
                    "relative z-10 w-4 h-4 shrink-0 stroke-[2.2]",
                    isActive ? "text-slate-950" : "text-slate-500 dark:text-slate-400"
                  )}
                />
                <span className="relative z-10">{item.label}</span>
                {typeof item.count === "number" && (
                  <span
                    className={cn(
                      "relative z-10 rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums",
                      isActive
                        ? "bg-slate-950/15 text-slate-950"
                        : "bg-slate-300/60 text-slate-700 dark:bg-white/10 dark:text-slate-300"
                    )}
                  >
                    {item.count}
                  </span>
                )}
                {item.isLive && (
                  <span className="relative z-10 flex items-center gap-1 ml-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-black tracking-wider text-emerald-700 dark:text-emerald-300">
                    <BroadcastSignalBars color="emerald" className="h-2.5" />
                    LIVE
                  </span>
                )}
              </motion.button>
            );
          })}

          {onOpenCheer && (
            <button
              type="button"
              onClick={onOpenCheer}
              className="flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl font-display text-xs sm:text-sm font-black tracking-wide text-orange-600 dark:text-orange-400 hover:bg-orange-500/15 border border-orange-500/25 transition-all min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Open Cheer Arena"
            >
              <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-orange-500 text-orange-500" />
              <span>Cheer</span>
            </button>
          )}
        </div>
      </nav>
    );
  }

  // ── HYBRID ("BOTH") OR SCORING-ONLY NAVIGATION ─────────────────────────────
  const normalizedSport = (sport || "").trim().toLowerCase();
  const matchesLabel = normalizedSport === "badminton" ? "Courts & Matches" : "Matches";

  const sections: Array<{
    id: FanNavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isLive?: boolean;
    badgeText?: string;
  }> = [];

  if (showScoringTab) {
    sections.push({
      id: "overview",
      label: "Overview",
      icon: LayoutDashboard,
    });
  }

  if (showScoringTab && showMatchesTab) {
    sections.push({
      id: "matches",
      label: matchesLabel,
      icon: Calendar,
      isLive: !isCompleted && isScoringLive,
      badgeText: "LIVE",
    });
  }

  if (showScoringTab && showStandingsTab) {
    sections.push({
      id: "standings",
      label: "Standings",
      icon: Trophy,
    });
  }

  if (showScoringTab && showLeadersTab) {
    sections.push({
      id: "leaders",
      label: "Leaders",
      icon: Award,
    });
  }

  if (showAuctionTab) {
    sections.push({
      id: "auction",
      label: isCompleted ? "Auction Recap" : "Live Auction",
      icon: Gavel,
      isLive: !isCompleted && isAuctionLive,
      badgeText: "LIVE",
    });
  }

  if (sections.length <= 1) {
    return null;
  }

  const currentActive = activeTab === "scoring" ? "overview" : activeTab;

  return (
    <nav
      className={cn(
        "hidden sm:flex sticky top-[57px] z-30 w-full items-center justify-center my-2 sm:my-3 py-1 bg-[#f4f6fb]/85 dark:bg-[#070B14]/85 backdrop-blur-md",
        className
      )}
      aria-label="Tournament section navigation"
    >
      <div
        role="tablist"
        aria-label="Tournament navigation tabs"
        className="inline-flex items-center p-1 sm:p-1.5 rounded-2xl bg-slate-200/75 border border-slate-300/70 dark:bg-white/[0.05] dark:border-white/[0.08] backdrop-blur-md shadow-lg gap-1 sm:gap-1.5 max-w-full overflow-x-auto no-scrollbar"
      >
        {sections.map((section) => {
          const Icon = section.icon;
          const isActive = currentActive === section.id;

          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              id={`fan-tab-${section.id}`}
              aria-selected={isActive}
              aria-controls={`fan-panel-${section.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onTabChange(section.id)}
              className={cn(
                "relative flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl font-display text-xs sm:text-sm font-bold tracking-wide transition-all duration-200 select-none min-h-[40px] cursor-pointer whitespace-nowrap shrink-0",
                isActive
                  ? "bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/25 font-black"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-300/50 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.06] border border-transparent"
              )}
            >
              <Icon
                className={cn(
                  "w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0",
                  isActive ? "text-slate-950" : "text-slate-400 dark:text-slate-400"
                )}
              />
              <span>{section.label}</span>

              {section.isLive && (
                <span className="flex items-center gap-1 ml-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/25 border border-emerald-500/40 text-[9px] sm:text-[10px] font-black tracking-wider text-emerald-600 dark:text-emerald-300 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                  {section.badgeText || "LIVE"}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default UnifiedModuleNav;
