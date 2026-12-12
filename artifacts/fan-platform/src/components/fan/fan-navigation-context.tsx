import React, { createContext, useContext } from "react";
import type { FanNavSection } from "./unified-module-nav";
import type { AuctionUnit } from "@/lib/format";

export type AuctionViewTab = "floor" | "squad" | "players" | "sponsors";

export function resolveCanonicalAuctionView(rawView?: string | null): {
  view: AuctionViewTab;
  migrated: boolean;
} {
  const v = (rawView || "").trim().toLowerCase();
  if (v === "floor" || v === "squad" || v === "players" || v === "sponsors") {
    return { view: v, migrated: false };
  }
  if (v === "purses") return { view: "squad", migrated: true };
  if (v === "squads") return { view: "players", migrated: true };
  if (v === "lots") return { view: "sponsors", migrated: true };
  return { view: "floor", migrated: false };
}

export interface AuctionNavCounts {
  teamsCount: number;
  playersCount?: number;
  sponsorsCount?: number;
  isLive: boolean;
}

export interface FanNavigationContextType {
  activeSection: FanNavSection;
  onNavigateSection: (section: FanNavSection) => void;
  showStandingsTab: boolean;
  showLeadersTab: boolean;
  showMatchesTab: boolean;
  showAuctionTab: boolean;
  isAuctionOnly: boolean;
  activeAuctionView: AuctionViewTab;
  onAuctionViewChange: (view: AuctionViewTab) => void;
  auctionCounts?: AuctionNavCounts;
  setAuctionCounts?: (counts: AuctionNavCounts) => void;
  tournamentStatus?: string;
  isCompleted?: boolean;
  sport?: string | null;
  auctionUnit?: AuctionUnit;
}

export const FanNavigationContext = createContext<FanNavigationContextType>({
  activeSection: "overview",
  onNavigateSection: () => {},
  showStandingsTab: false,
  showLeadersTab: false,
  showMatchesTab: true,
  showAuctionTab: false,
  isAuctionOnly: false,
  activeAuctionView: "floor",
  onAuctionViewChange: () => {},
  tournamentStatus: undefined,
  isCompleted: false,
  sport: "cricket",
  auctionUnit: "points",
});

export function useFanNavigation() {
  return useContext(FanNavigationContext);
}
