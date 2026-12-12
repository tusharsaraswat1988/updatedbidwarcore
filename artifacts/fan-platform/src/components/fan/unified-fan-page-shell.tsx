import React, { useState, useEffect } from "react";
import { Link } from "wouter";
import {
  Volume2,
  VolumeX,
  Share2,
  Moon,
  Sun,
  Copy,
  Check,
  MapPin,
  Calendar,
  AlertTriangle,
  ArrowLeft,
  Gavel,
  Trophy,
  Tv,
  Flame,
} from "lucide-react";
import { WatchLiveModal } from "./watch-live-modal";
import { BrandLogoImage } from "@/components/brand-logo-image";
import { isTestStreamUrl } from "@/lib/stream-utils";
import { TournamentHeaderBanner } from "./tournament-header-banner";
import { TournamentSponsorStrip } from "./tournament-sponsor-strip";
import { useBranding } from "@/hooks/use-branding";
import {
  getBrandLogoAlt,
  getBrandLogoSrc,
  getBrandWordmarkSrc,
  isBrandLogoPlaceholderSrc,
} from "@/lib/brand-assets";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { UnifiedModuleNav, type FanModuleTab } from "./unified-module-nav";
import type { AuctionViewTab, AuctionNavCounts } from "./fan-navigation-context";
import { NetworkStatusBanner } from "@/components/ui/network-status-banner";
import { MobileFanBottomNav } from "./mobile-fan-bottom-nav";
import { cn } from "@/lib/utils";
import { syncDocumentSurfaceTheme } from "@/lib/portal-theme";

export interface UnifiedFanPageShellProps {
  tournament: {
    id: number;
    name: string;
    sport?: string | null;
    city?: string | null;
    venue?: string | null;
    auctionCode?: string | null;
    auctionDate?: string | null;
    auctionTime?: string | null;
    matchDates?: string | null;
    mainBannerUrl?: string | null;
    mainBannerEnabled?: boolean | null;
    logoUrl?: string | null;
    status?: string;
    sponsorLogos?: string | null;
    features?: {
      liveStreamEnabled?: boolean;
      liveStreamUrl?: string | null;
    };
    featuresJson?: Record<string, unknown> | null;
  };
  productMode: "auction_only" | "scoring_only" | "both";
  showAuctionTab: boolean;
  showScoringTab: boolean;
  showMatchesTab?: boolean;
  showStandingsTab?: boolean;
  showLeadersTab?: boolean;
  activeTab: FanModuleTab;
  onTabChange: (tab: any) => void;
  activeAuctionView?: AuctionViewTab;
  onAuctionViewChange?: (view: AuctionViewTab) => void;
  auctionCounts?: AuctionNavCounts;
  isAuctionLive?: boolean;
  isScoringLive?: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
  children: React.ReactNode;
  className?: string;
}

export function UnifiedFanPageShell({
  tournament,
  productMode,
  showAuctionTab,
  showScoringTab,
  showMatchesTab = true,
  showStandingsTab = false,
  showLeadersTab = false,
  activeTab,
  onTabChange,
  activeAuctionView = "floor",
  onAuctionViewChange,
  auctionCounts,
  isAuctionLive = false,
  isScoringLive = false,
  soundEnabled,
  onToggleSound,
  theme,
  onToggleTheme,
  children,
  className,
}: UnifiedFanPageShellProps) {
  const { logos, brandName } = useBranding();
  const miniLogoSrc = getBrandLogoSrc(logos, ["mini", "appIcon"]);
  const mainWordmarkSrc = getBrandWordmarkSrc(logos, ["mainReverse", "main"]);
  const logoAlt = getBrandLogoAlt(brandName);

  // Share Dialog state
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasUnreadCheer, setHasUnreadCheer] = useState(false);

  const isCompleted = (tournament.status || "").trim().toLowerCase() === "completed";

  useEffect(() => {
    const onUnread = () => setHasUnreadCheer(true);
    const onOpened = () => setHasUnreadCheer(false);
    window.addEventListener("bidwar_fan_cheer", onUnread);
    window.addEventListener("bidwar_open_cheer", onOpened);
    return () => {
      window.removeEventListener("bidwar_fan_cheer", onUnread);
      window.removeEventListener("bidwar_open_cheer", onOpened);
    };
  }, []);

  // Live Streaming state
  const [watchLiveOpen, setWatchLiveOpen] = useState(false);
  const rawStreamUrl =
    tournament.features?.liveStreamUrl ||
    (typeof tournament.featuresJson?.liveStreamUrl === "string" ? tournament.featuresJson.liveStreamUrl : null);
  const isTest = rawStreamUrl ? isTestStreamUrl(rawStreamUrl) : false;
  const streamUrl = isTest ? null : rawStreamUrl;
  const streamEnabled = Boolean(
    (tournament.features?.liveStreamEnabled ?? tournament.featuresJson?.liveStreamEnabled ?? Boolean(streamUrl)) && streamUrl
  );

  const fanPageUrl = typeof window !== "undefined" ? window.location.href : "";

  const handleCopyLink = () => {
    if (!fanPageUrl) return;
    navigator.clipboard.writeText(fanPageUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(
      `🏆 Watch ${tournament.name} Live on BidWar!\nFollow the live auction bids and match scores here: ${fanPageUrl}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank", "noopener,noreferrer");
  };

  const brandLogoSrc = React.useMemo(() => {
    const candidates = [logos.mini, logos.mainReverse, logos.main, miniLogoSrc, mainWordmarkSrc];
    for (const c of candidates) {
      if (c && !isBrandLogoPlaceholderSrc(c)) return c;
    }
    return "/assets/branding/bidwar-reverse-logo-official.png";
  }, [logos, miniLogoSrc, mainWordmarkSrc]);

  useEffect(() => {
    syncDocumentSurfaceTheme();
    if (theme) {
      for (const el of [document.documentElement, document.body]) {
        el.setAttribute("data-theme", theme);
        if (theme === "light") {
          el.classList.add("light");
          el.classList.remove("dark");
        } else {
          el.classList.add("dark");
          el.classList.remove("light");
        }
      }
    }
  }, [theme]);

  const isLiveAuctionView = activeTab === "auction" && !isCompleted;
  const isMobileFloorLocked =
    productMode === "auction_only" && activeAuctionView === "floor" && !isCompleted;

  return (
    <div
      className={cn(
        "overflow-x-hidden bg-[#f4f6fb] text-slate-900 dark:bg-[#070B14] dark:text-slate-100 flex flex-col antialiased selection:bg-amber-500 selection:text-black",
        isMobileFloorLocked
          ? "h-[100dvh] overflow-hidden sm:h-auto sm:min-h-screen sm:overflow-visible"
          : "min-h-screen",
        className
      )}
      data-surface="unified-fan-page"
    >
      {/* ── Offline Reconnection Status Banner ─────────────────────────── */}
      <NetworkStatusBanner />

      {/* ── Top Global Chrome Bar ────────────────────────────────────────── */}
      <header
        className="sticky top-0 z-40 shrink-0 w-full border-b border-slate-200 bg-[#f4f6fb]/90 backdrop-blur-md px-3 sm:px-6 py-2.5 sm:py-3 dark:border-white/[0.08] dark:bg-[#0B101B]/90"
        role="banner"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          {/* Brand Logo & Tournament Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="shrink-0 flex items-center gap-2 hover:opacity-90 transition-opacity focus:outline-none focus:ring-2 focus:ring-amber-400 rounded-lg"
              title="BidWar Platform Home"
            >
              <BrandLogoImage
                theme={theme}
                src={theme === "light" ? (logos.main || "/assets/branding/bidwar-primary-logo-official.png") : (logos.mainReverse || "/assets/branding/bidwar-reverse-logo-official.png")}
                alt={logoAlt}
                className="h-7 sm:h-8 w-auto object-contain"
                loading="eager"
              />
            </Link>

            <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

            {/* Clean Broadcast Arena Back-Link (Single authoritative H1 sits in TournamentHeaderBanner below) */}
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.06] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-500" />
              <span>All Arenas</span>
            </Link>
          </div>

          {/* Action Toolbar: Watch Stream + Audio + Theme + Share */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Watch Live / Replay Video Stream Button */}
            {streamEnabled && streamUrl && (
              <button
                type="button"
                onClick={() => setWatchLiveOpen(true)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[44px]",
                  isCompleted
                    ? "bg-slate-900 hover:bg-slate-800 text-white dark:bg-white/10 dark:hover:bg-white/20 border border-slate-200 dark:border-white/15"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"
                )}
                aria-label={isCompleted ? "Watch tournament replay stream" : "Watch live broadcast stream"}
              >
                <Tv className={cn("w-3.5 h-3.5", !isCompleted && "animate-pulse")} />
                <span className="hidden sm:inline">{isCompleted ? "Watch Replay" : "Watch Live"}</span>
              </button>
            )}

            {/* Live Fan Cheer Button (native header placement, zero overlap with content) */}
            {((tournament as any)?.cheerMessagesEnabled ?? true) && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("bidwar_open_cheer"))}
                className="relative p-2.5 rounded-xl border border-slate-200 bg-white text-amber-600 hover:bg-amber-50 hover:border-amber-300 transition-all cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center dark:border-white/10 dark:bg-white/[0.04] dark:text-amber-400 dark:hover:bg-white/[0.08]"
                title="Open Live Fan Cheer"
                aria-label="Open Cheer"
              >
                <Flame className="w-4 h-4" />
                {hasUnreadCheer && (
                  <span
                    aria-label="New cheers available"
                    className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B101B]"
                  />
                )}
              </button>
            )}

            {/* Audio Toggle */}
            <button
              type="button"
              onClick={onToggleSound}
              className={cn(
                "p-2.5 rounded-xl border transition-all duration-200 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center",
                soundEnabled
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
                  : "bg-slate-100 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-white/[0.04] dark:border-white/10 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]"
              )}
              title={soundEnabled ? "Mute spectator audio" : "Enable live sound effects"}
              aria-label={soundEnabled ? "Mute spectator audio" : "Enable live sound effects"}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Theme Toggle */}
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 transition-all cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:text-white"
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-slate-800 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] dark:border-white/10 dark:text-white transition-all cursor-pointer min-h-[44px] min-w-[44px]"
              aria-label="Share tournament fan page"
            >
              <Share2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Main Tournament Fan Shell Container ─────────────────────────── */}
      <main
        className={cn(
          "max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 pt-2 sm:pt-4 flex-1 flex flex-col",
          isMobileFloorLocked
            ? "min-h-0 overflow-hidden pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-24 sm:overflow-visible"
            : "pb-24"
        )}
        role="main"
      >
        {/* Tournament Identity Banner (Compact 1-line during Live Auction so action sits above the fold) */}
        <TournamentHeaderBanner
          tournament={tournament}
          isAuctionLive={isAuctionLive}
          isScoringLive={isScoringLive}
          compact={isLiveAuctionView}
        />

        {/* On scoring/hybrid non-live-auction screens, show partners above content; auction-only uses the dedicated Sponsors tab */}
        {!isLiveAuctionView && productMode !== "auction_only" && (
          <TournamentSponsorStrip
            sponsorLogos={tournament.sponsorLogos}
            tournamentName={tournament.name}
          />
        )}

        {/* Adaptive Segmented Module Navigation (Desktop/Tablet; mobile uses MobileFanBottomNav) */}
        <UnifiedModuleNav
          productMode={productMode}
          showAuctionTab={showAuctionTab}
          showScoringTab={showScoringTab}
          showMatchesTab={showMatchesTab}
          showStandingsTab={showStandingsTab}
          showLeadersTab={showLeadersTab}
          activeTab={activeTab}
          onTabChange={onTabChange}
          activeAuctionView={activeAuctionView}
          onAuctionViewChange={onAuctionViewChange}
          auctionCounts={auctionCounts}
          onOpenCheer={() => window.dispatchEvent(new CustomEvent("bidwar_open_cheer"))}
          isAuctionLive={isAuctionLive}
          isScoringLive={isScoringLive}
          isCompleted={isCompleted}
          sport={tournament.sport}
        />

        {/* Dynamic Module Presentation Pane */}
        <div
          id={`fan-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`fan-tab-${activeTab}`}
          className={cn(
            "w-full flex-1 flex flex-col focus:outline-none",
            isMobileFloorLocked && "min-h-0 overflow-hidden sm:overflow-visible"
          )}
        >
          {children}
        </div>

        {/* During Live Auction in hybrid mode, show Official Partners below the live stage */}
        {isLiveAuctionView && productMode !== "auction_only" && (
          <div className="mt-5">
            <TournamentSponsorStrip
              sponsorLogos={tournament.sponsorLogos}
              tournamentName={tournament.name}
            />
          </div>
        )}
      </main>

      {/* ── Share Modal Dialog ──────────────────────────────────────────── */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="sm:max-w-md bg-white border-slate-200 text-slate-900 dark:bg-[#131B2E] dark:border-white/10 dark:text-white rounded-2xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
              <Share2 className="w-5 h-5 text-amber-500 dark:text-amber-400" />
              Share Tournament Fan Page
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Share the official live spectator hub with team owners, players, and fans.
            </p>

            <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-100 border border-slate-200 dark:bg-black/40 dark:border-white/10">
              <input
                type="text"
                readOnly
                value={fanPageUrl}
                className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-200 font-mono focus:outline-none truncate px-1"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-slate-950" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#25D366] text-white font-bold text-sm hover:bg-[#20ba59] transition-colors cursor-pointer shadow-lg shadow-[#25D366]/20"
            >
              <span>Share to WhatsApp</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Watch Live Video Modal ────────────────────────────────────── */}
      {streamEnabled && streamUrl && (
        <WatchLiveModal
          isOpen={watchLiveOpen}
          onClose={() => setWatchLiveOpen(false)}
          tournamentName={tournament.name}
          streamUrl={streamUrl}
        />
      )}

      {/* ── Sticky Mobile Bottom Navigation ────────────────────────────── */}
      <MobileFanBottomNav
        activeTab={activeTab}
        onTabChange={onTabChange}
        activeAuctionView={activeAuctionView}
        onAuctionViewChange={onAuctionViewChange}
        auctionCounts={auctionCounts}
        showAuctionTab={showAuctionTab}
        showScoringTab={showScoringTab}
        showMatchesTab={showMatchesTab}
        showStandingsTab={showStandingsTab}
        showLeadersTab={showLeadersTab}
        isAuctionLive={isAuctionLive}
        isScoringLive={isScoringLive}
        isCompleted={isCompleted}
        hasUnreadCheer={hasUnreadCheer}
        sport={tournament.sport}
        streamEnabled={streamEnabled}
        onOpenStream={() => setWatchLiveOpen(true)}
        onOpenShare={() => setShareOpen(true)}
        onOpenCheer={() => window.dispatchEvent(new CustomEvent("bidwar_open_cheer"))}
      />
    </div>
  );
}

/** Loading Skeleton for the Unified Fan Page Shell (theme-aware from frame 0) */
export function UnifiedFanPageLoadingSkeleton() {
  useEffect(() => {
    syncDocumentSurfaceTheme();
  }, []);

  return (
    <div
      className="min-h-screen bg-[#f4f6fb] dark:bg-[#070B14] flex flex-col p-4 sm:p-6 lg:p-8 space-y-6"
      aria-busy="true"
      aria-label="Loading tournament fan page"
    >
      {/* Header Bar Skeleton */}
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] pb-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-24 rounded-lg bg-slate-200/80 dark:bg-white/10" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-48 rounded bg-slate-200/80 dark:bg-white/10" />
            <Skeleton className="h-3 w-28 rounded bg-slate-200/60 dark:bg-white/5" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-9 rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <Skeleton className="h-9 w-20 rounded-xl bg-slate-200/80 dark:bg-white/10" />
        </div>
      </div>

      {/* Module Navigation Tabs Skeleton */}
      <div className="flex justify-center py-2">
        <Skeleton className="h-11 w-64 rounded-2xl bg-slate-200/60 dark:bg-white/5" />
      </div>

      {/* Main Workspace Skeleton */}
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1">
        <div className="lg:col-span-2 space-y-4">
          <Skeleton className="h-64 sm:h-96 w-full rounded-2xl bg-white border border-slate-200/80 dark:bg-white/[0.04] dark:border-white/[0.08]" />
          <Skeleton className="h-28 w-full rounded-2xl bg-white border border-slate-200/80 dark:bg-white/[0.04] dark:border-white/[0.08]" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-2xl bg-white border border-slate-200/80 dark:bg-white/[0.04] dark:border-white/[0.08]" />
          <Skeleton className="h-48 w-full rounded-2xl bg-white border border-slate-200/80 dark:bg-white/[0.04] dark:border-white/[0.08]" />
        </div>
      </div>
    </div>
  );
}

/** Error / Unavailable State for Unified Fan Page (theme-aware) */
export function UnifiedFanPageErrorState({
  title = "Tournament Unavailable",
  message = "This tournament fan experience is currently unavailable or has not been configured.",
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  useEffect(() => {
    syncDocumentSurfaceTheme();
  }, []);

  return (
    <div className="min-h-screen bg-[#f4f6fb] dark:bg-[#070B14] flex flex-col items-center justify-center p-6 text-center">
      <div className="max-w-md w-full p-8 rounded-3xl bg-white border border-slate-200 shadow-lg dark:bg-[#131B2E] dark:border-white/10 dark:shadow-2xl space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display font-black text-xl text-slate-900 dark:text-white tracking-wide">{title}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{message}</p>
        </div>
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-400 transition-colors cursor-pointer"
            >
              Retry Connection
            </button>
          )}
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300 font-semibold text-xs dark:hover:text-white dark:hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Platform Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
