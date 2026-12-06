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
  Tv,
  Flame,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { FanNavSection } from "./unified-module-nav";
import type { AuctionViewTab, AuctionNavCounts } from "./fan-navigation-context";
import { BroadcastSignalBars } from "./broadcast-primitives";

export interface MobileFanBottomNavProps {
  activeTab: FanNavSection | string;
  onTabChange: (tab: FanNavSection) => void;
  activeAuctionView?: AuctionViewTab;
  onAuctionViewChange?: (view: AuctionViewTab) => void;
  auctionCounts?: AuctionNavCounts;
  showAuctionTab: boolean;
  showScoringTab?: boolean;
  showMatchesTab?: boolean;
  showStandingsTab?: boolean;
  showLeadersTab?: boolean;
  isAuctionLive?: boolean;
  isScoringLive?: boolean;
  isCompleted?: boolean;
  hasUnreadCheer?: boolean;
  sport?: string | null;
  streamEnabled?: boolean;
  onOpenStream?: () => void;
  onOpenShare?: () => void;
  onOpenCheer?: () => void;
}

export function MobileFanBottomNav({
  activeTab,
  onTabChange,
  activeAuctionView = "floor",
  onAuctionViewChange,
  auctionCounts,
  showAuctionTab,
  showScoringTab = true,
  showMatchesTab = true,
  showStandingsTab = false,
  showLeadersTab = false,
  isAuctionLive = false,
  isScoringLive = false,
  isCompleted = false,
  hasUnreadCheer = false,
  streamEnabled = false,
  onOpenStream,
  onOpenCheer,
}: MobileFanBottomNavProps) {
  const isAuctionOnly = showAuctionTab && !showScoringTab;

  // ── AUCTION-ONLY MOBILE THUMB BAR: Floor / Purses / Squads / Lots / Cheer ──
  if (isAuctionOnly) {
    const auctionItems: Array<{
      id: AuctionViewTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      isLive?: boolean;
    }> = [
      {
        id: "floor",
        label: isCompleted ? "Summary" : "Floor",
        icon: Gavel,
        isLive: !isCompleted && (isAuctionLive || Boolean(auctionCounts?.isLive)),
      },
      { id: "purses", label: "Purses", icon: Users },
      { id: "squads", label: "Squads", icon: Shield },
      { id: "lots", label: "Lots", icon: History },
    ];

    return (
      <nav
        aria-label="Mobile Auction Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 sm:hidden border-t border-slate-200 bg-white/95 dark:border-white/10 dark:bg-[#070B14]/95 backdrop-blur-xl px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl"
      >
        <div className="flex items-center justify-around gap-0.5">
          {auctionItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeAuctionView === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => onAuctionViewChange?.(item.id)}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-2.5 rounded-xl transition-colors cursor-pointer min-h-[50px] min-w-[54px] whitespace-nowrap",
                  isActive
                    ? "text-amber-600 font-black dark:text-amber-400"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                )}
              >
                {isActive && (
                  <>
                    <motion.span
                      layoutId="mobile-auction-active-bg"
                      transition={{ type: "spring", stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-amber-500/12 border border-amber-500/25"
                    />
                    <motion.span
                      layoutId="mobile-auction-active-bar"
                      transition={{ type: "spring", stiffness: 450, damping: 32 }}
                      className="absolute top-0 inset-x-3 h-[2.5px] rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 shadow-[0_0_8px_rgba(245,158,11,0.8)]"
                    />
                  </>
                )}
                <div className="relative z-10 flex items-center justify-center">
                  <Icon className={cn("h-[18px] w-[18px]", isActive ? "stroke-[2.4]" : "stroke-[1.9]")} />
                  {item.isLive && (
                    <span className="absolute -top-1 -right-2.5">
                      <BroadcastSignalBars color="emerald" className="h-2.5" />
                    </span>
                  )}
                </div>
                <span className="relative z-10 text-[10px] font-bold tracking-wide">{item.label}</span>
              </motion.button>
            );
          })}

          {onOpenCheer && (
            <button
              type="button"
              onClick={onOpenCheer}
              className="relative flex flex-col items-center justify-center gap-0.5 py-1 px-2 rounded-xl text-orange-500 hover:text-orange-400 transition cursor-pointer min-h-[48px] min-w-[52px] whitespace-nowrap"
              title="Open Fan Cheer Arena"
            >
              <div className="relative">
                <Flame className="h-4 w-4 fill-orange-500 text-orange-500" />
                {hasUnreadCheer && (
                  <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                )}
              </div>
              <span className="text-[10px] font-black uppercase tracking-wider">Cheer</span>
            </button>
          )}

          {!isCompleted && streamEnabled && onOpenStream && (
            <button
              type="button"
              onClick={onOpenStream}
              className="flex flex-col items-center justify-center gap-0.5 py-1 px-2 rounded-xl text-emerald-500 hover:text-emerald-400 transition cursor-pointer min-h-[48px] min-w-[52px] whitespace-nowrap"
              title="Watch Live Broadcast"
            >
              <Tv className="h-4 w-4 animate-pulse" />
              <span className="text-[10px] font-black uppercase tracking-wider">Stream</span>
            </button>
          )}
        </div>
      </nav>
    );
  }

  // ── SCORING-ONLY OR HYBRID MOBILE NAVIGATION ───────────────────────────────
  const currentActive = activeTab === "scoring" ? "overview" : activeTab;

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 sm:hidden border-t border-slate-200 bg-white/95 dark:border-white/10 dark:bg-[#070B14]/95 backdrop-blur-xl px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl"
    >
      <div className="flex items-center justify-around gap-0.5">
        {showScoringTab && (
          <button
            type="button"
            onClick={() => onTabChange("overview")}
            className={cn(
              "relative flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap",
              currentActive === "overview"
                ? "text-amber-600 font-bold bg-amber-500/15 dark:text-amber-400"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <LayoutDashboard className="h-4 w-4" />
            <span className="text-[10px] font-bold">Overview</span>
          </button>
        )}

        {showScoringTab && showMatchesTab && (
          <button
            type="button"
            onClick={() => onTabChange("matches")}
            className={cn(
              "relative flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap",
              currentActive === "matches"
                ? "text-amber-600 font-bold bg-amber-500/15 dark:text-amber-400"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <div className="relative">
              <Calendar className="h-4 w-4" />
              {!isCompleted && isScoringLive && (
                <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
              )}
            </div>
            <span className="text-[10px] font-bold">Matches</span>
          </button>
        )}

        {showScoringTab && showStandingsTab && (
          <button
            type="button"
            onClick={() => onTabChange("standings")}
            className={cn(
              "relative flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap",
              currentActive === "standings"
                ? "text-amber-600 font-bold bg-amber-500/15 dark:text-amber-400"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Trophy className="h-4 w-4" />
            <span className="text-[10px] font-bold">Standings</span>
          </button>
        )}

        {showScoringTab && showLeadersTab && (
          <button
            type="button"
            onClick={() => onTabChange("leaders")}
            className={cn(
              "relative flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap",
              currentActive === "leaders"
                ? "text-amber-600 font-bold bg-amber-500/15 dark:text-amber-400"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Award className="h-4 w-4" />
            <span className="text-[10px] font-bold">Leaders</span>
          </button>
        )}

        {showAuctionTab && (
          <button
            type="button"
            onClick={() => onTabChange("auction")}
            className={cn(
              "relative flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap",
              currentActive === "auction"
                ? "text-amber-600 font-bold bg-amber-500/15 dark:text-amber-400"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <div className="relative">
              <Gavel className="h-4 w-4" />
              {!isCompleted && isAuctionLive && (
                <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
              )}
            </div>
            <span className="text-[10px] font-bold">{isCompleted ? "Recap" : "Auction"}</span>
          </button>
        )}

        {onOpenCheer && (
          <button
            type="button"
            onClick={onOpenCheer}
            className="relative flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl text-orange-500 hover:text-orange-400 transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap"
            title="Open Fan Cheer Arena"
          >
            <div className="relative">
              <Flame className="h-4 w-4 fill-orange-500 text-orange-500" />
              {hasUnreadCheer && (
                <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-amber-400 animate-ping" />
              )}
            </div>
            <span className="text-[10px] font-black uppercase tracking-wider">Cheer</span>
          </button>
        )}

        {!isCompleted && streamEnabled && onOpenStream && (
          <button
            type="button"
            onClick={onOpenStream}
            className="flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-xl text-emerald-500 hover:text-emerald-400 transition cursor-pointer min-h-[48px] min-w-[48px] whitespace-nowrap"
            title="Watch Live Broadcast"
          >
            <Tv className="h-4 w-4 animate-pulse" />
            <span className="text-[10px] font-black uppercase tracking-wider">Stream</span>
          </button>
        )}
      </div>
    </nav>
  );
}

export default MobileFanBottomNav;
