import React, { createContext, useContext } from "react";
import type { FanNavSection } from "./unified-module-nav";
import type { AuctionUnit } from "@/lib/format";

export type AuctionViewTab = "floor" | "purses" | "squads" | "sponsors";

export interface AuctionNavCounts {
  teamsCount: number;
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
