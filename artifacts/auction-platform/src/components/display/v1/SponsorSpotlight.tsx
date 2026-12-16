import { memo, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import {
  formatAuctionAmount,
  normalizeAuctionUnit,
  type AuctionUnit,
} from "@workspace/api-base/auction-unit";
import { cldUrl } from "@/lib/cloudinary";
import type {
  DerivedState,
  LedView,
  LiveSponsorDTO,
  LiveSponsorTier,
} from "@/lib/led-view/types";
import { cn } from "@/lib/utils";
import { useStageTheme } from "./StageThemeProvider";

const SPOTLIGHT_HOLD_MS = 4800;
const TITLE_HOLD_MS = 5600;
const WALL_HOLD_MS = 6500;
const WALL_CHUNK_SIZE = 6;
const FRANCHISE_CHUNK_SIZE = 3;
const FRANCHISE_SLIDE_MS = 4000;
const BEACON_CYCLE_MS = 3600;

const TIER_ORDER: Record<LiveSponsorTier, number> = {
  title: 0,
  co_sponsor: 1,
  normal: 2,
};

const DISPLAY_FONT_STYLE = {
  fontFamily: 'var(--led-font-display, "Bebas Neue", "Barlow Condensed", sans-serif)',
} as const;

const METALLIC_GOLD_TEXT_STYLE = {
  backgroundImage: "linear-gradient(180deg, #FFFDF0 0%, #F7DF8A 55%, #D4AF37 100%)",
  WebkitBackgroundClip: "text",
  WebkitTextFillColor: "transparent",
} as const;

const CHAMFER_CARD_CLIP =
  "polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px)";
const CHAMFER_BAR_CLIP =
  "polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)";
const RIBBON_CLIP =
  "polygon(0 0, calc(100% - 12px) 0, 100% 100%, 0 100%)";
const TOP_BEACON_CLIP =
  "polygon(0 0, 100% 0, calc(100% - 16px) 100%, 16px 100%)";

export type SpotlightTeamBadge = {
  id: string;
  name: string;
  short: string;
  color: string;
  logoUrl: string | null;
};

export type AuctionSpotlightSnapshot = {
  tournamentId?: number;
  auctionCode?: string | null;
  venue?: string | null;
  date?: string | null;
  auctionStatus?: string;
  derivedState?: DerivedState;
  totalPlayers: number;
  remainingPlayers: number;
  soldPlayers: number;
  retainedPlayers?: number;
  teamCount: number;
  totalPursePool: number;
  remainingPursePool: number;
  highestBid: number;
  highestBidPlayerName?: string | null;
  auctionUnit?: AuctionUnit;
  teams?: SpotlightTeamBadge[];
};

export type SpotlightKpiItem = {
  label: string;
  value: string;
  sublabel?: string;
  highlight?: boolean;
};

type SpotlightSlide =
  | {
      kind: "spotlight";
      id: string;
      sponsor: LiveSponsorDTO;
      tier: LiveSponsorTier;
      durationMs: number;
    }
  | {
      kind: "wall";
      id: string;
      sponsors: LiveSponsorDTO[];
      durationMs: number;
    };

export function buildAuctionSpotlightSnapshot(
  view: LedView,
  explicitTournamentId?: number,
): AuctionSpotlightSnapshot {
  const teams = view.state.teams ?? [];
  const players = view.state.players ?? [];

  const totalPursePool = teams.reduce(
    (sum, t) => sum + (t.totalPurse > 0 ? t.totalPurse : Math.max(0, t.purse)),
    0,
  );
  const remainingPursePool = teams.reduce(
    (sum, t) => sum + Math.max(0, t.purse),
    0,
  );
  const soldPlayers = Math.max(
    players.filter((p) => p.status === "sold").length,
    view.soldPlayersCount ?? 0,
  );
  const retainedPlayers = players.filter((p) => p.status === "retained").length;

  let highestBid = 0;
  let highestBidPlayerName: string | null = null;
  const topEntry = view.topSoldPlayers?.[0];
  if (topEntry && topEntry.soldPrice > 0) {
    highestBid = topEntry.soldPrice;
    highestBidPlayerName = topEntry.name;
  } else {
    for (const p of players) {
      if (p.status === "sold" && (p.soldPrice ?? 0) > highestBid) {
        highestBid = p.soldPrice ?? 0;
        highestBidPlayerName = p.name;
      }
    }
  }

  return {
    tournamentId: explicitTournamentId ?? view.tournament.id,
    auctionCode: view.tournament.auctionCode ?? null,
    venue: view.tournament.venue,
    date: view.tournament.date,
    auctionStatus: view.auctionStatus,
    derivedState: view.derivedState,
    totalPlayers: view.totalPlayers,
    remainingPlayers: view.remaining,
    soldPlayers,
    retainedPlayers,
    teamCount: teams.length,
    totalPursePool,
    remainingPursePool,
    highestBid,
    highestBidPlayerName,
    auctionUnit: view.tournament.auctionUnit,
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      short: t.short,
      color: t.color,
      logoUrl: t.logoUrl,
    })),
  };
}

export function buildSpotlightKpis(
  snapshot: AuctionSpotlightSnapshot | undefined,
): SpotlightKpiItem[] {
  if (!snapshot) return [];
  const unit = normalizeAuctionUnit(snapshot.auctionUnit);
  const items: SpotlightKpiItem[] = [];

  if (snapshot.totalPlayers > 0) {
    if (snapshot.soldPlayers > 0) {
      items.push({
        label: "Players Sold",
        value: `${snapshot.soldPlayers} / ${snapshot.totalPlayers}`,
        sublabel: `${snapshot.remainingPlayers} Left`,
      });
    } else {
      items.push({
        label: "Player Pool",
        value: String(snapshot.totalPlayers),
      });
    }
  }

  if (snapshot.teamCount > 0) {
    items.push({
      label: "Franchises",
      value: String(snapshot.teamCount),
    });
  }

  if (snapshot.totalPursePool > 0) {
    if (snapshot.soldPlayers > 0 && snapshot.remainingPursePool > 0) {
      items.push({
        label: "Purse Left",
        value: formatAuctionAmount(snapshot.remainingPursePool, unit),
        sublabel: `of ${formatAuctionAmount(snapshot.totalPursePool, unit)}`,
      });
    } else {
      items.push({
        label: "Total Purse",
        value: formatAuctionAmount(snapshot.totalPursePool, unit),
      });
    }
  }

  if (snapshot.highestBid > 0) {
    items.push({
      label: "Top Bid",
      value: formatAuctionAmount(snapshot.highestBid, unit),
      sublabel: snapshot.highestBidPlayerName ?? undefined,
      highlight: true,
    });
  }

  return items;
}

const REVERSE_LIVE_SURFACE_STYLE = {
  background:
    "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F7DF8A) 86%, #ffffff) 0%, var(--accent, #F7DF8A) 52%, var(--accent-strong, #D4AF37) 100%)",
  color: "var(--accent-on, #060B18)",
} as const;

function LiveOnAirChip({
  label = "LIVE",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative z-10 inline-flex items-center gap-1.5 rounded-sm bg-[#060B18] px-2.5 py-0.5 font-['Space_Grotesk'] font-black uppercase tracking-[0.16em] text-[#FFF5C8] shadow-sm",
        className,
      )}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-85" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
      </span>
      {label}
    </span>
  );
}

export function isSpotlightAuctionLive(
  snapshot: AuctionSpotlightSnapshot | undefined,
): boolean {
  return snapshot?.auctionStatus === "active";
}

export function getStageBeaconMessages(
  snapshot: AuctionSpotlightSnapshot | undefined,
): string[] {
  const derived = snapshot?.derivedState;
  const isLive = isSpotlightAuctionLive(snapshot);
  const isPreAuction =
    !snapshot ||
    (snapshot.totalPlayers > 0 &&
      snapshot.remainingPlayers === snapshot.totalPlayers &&
      snapshot.soldPlayers === 0);

  if (derived === "awaitingNext") {
    return ["Auction is Live · Next Player Up", "Franchises Ready to Bid"];
  }
  if (isLive) {
    if (isPreAuction) {
      return [
        "Auction is Live · Starting Now",
        "First Player Coming Up",
        "Bidding Floor Open · Get Ready",
      ];
    }
    return [
      "Auction is Live · Next Lot Incoming",
      "Bidding Floor Open",
      "Franchises Ready",
    ];
  }
  if (derived === "banner" && !isPreAuction) {
    return ["Tournament Showcase", "Live Auction Stage"];
  }
  if (isPreAuction) {
    return [
      "Pre-Auction · Starting Soon",
      "Franchises Ready in the Arena",
      "Bidding Begins Shortly",
    ];
  }
  return ["Auction On Deck", "Next Lot Preparing"];
}

export function getLiveViewerQrTarget(
  tournamentId: number | undefined,
  auctionCode?: string | null,
): { url: string; displayLabel: string } | null {
  const code = auctionCode?.trim();
  const slug = code || (tournamentId && tournamentId > 0 ? String(tournamentId) : "");
  if (!slug) return null;
  const encoded = encodeURIComponent(slug);
  return {
    url: `https://fan.bidwar.in/${encoded}`,
    displayLabel: `fan.bidwar.in/${slug}`,
  };
}

function resolveTier(sponsor: LiveSponsorDTO): LiveSponsorTier {
  return sponsor.tier ?? "normal";
}

export function getTierBadgeLabel(sponsor: LiveSponsorDTO, tier: LiveSponsorTier): string {
  const customType = sponsor.type.trim();
  if (tier === "title") {
    if (customType && customType.toLowerCase() !== "title sponsor") {
      return `★ Title Sponsor · ${customType}`;
    }
    return "★ Title Sponsor";
  }
  if (tier === "co_sponsor") {
    if (
      customType &&
      customType.toLowerCase() !== "co-sponsor" &&
      customType.toLowerCase() !== "co sponsor"
    ) {
      return `Co-Sponsor · ${customType}`;
    }
    return "Co-Sponsor";
  }
  return customType || "Official Partner";
}

export function shouldShowSpotlightSubtitle(
  sponsor: LiveSponsorDTO,
  tier: LiveSponsorTier,
): boolean {
  const subtitle = sponsor.type.trim();
  if (!subtitle) return false;
  const badge = getTierBadgeLabel(sponsor, tier).replace(/^★\s*/i, "").trim();
  return !badge.toLowerCase().includes(subtitle.toLowerCase());
}

function getWallColsClass(count: number): string {
  if (count <= 2) return "grid-cols-2";
  if (count === 4) return "grid-cols-2";
  return "grid-cols-3";
}

export function buildSpotlightSlides(sponsors: LiveSponsorDTO[]): SpotlightSlide[] {
  const valid = sponsors
    .filter((s) => s.logoUrl.trim() || s.name.trim())
    .slice()
    .sort((a, b) => TIER_ORDER[resolveTier(a)] - TIER_ORDER[resolveTier(b)]);

  if (valid.length === 0) return [];

  const slides: SpotlightSlide[] = valid.map((sponsor, idx) => {
    const tier = resolveTier(sponsor);
    return {
      kind: "spotlight",
      id: `spotlight-${idx}-${sponsor.name}-${tier}`,
      sponsor,
      tier,
      durationMs: tier === "title" ? TITLE_HOLD_MS : SPOTLIGHT_HOLD_MS,
    };
  });

  if (valid.length > 1) {
    for (let i = 0; i < valid.length; i += WALL_CHUNK_SIZE) {
      const chunk = valid.slice(i, i + WALL_CHUNK_SIZE);
      slides.push({
        kind: "wall",
        id: `wall-${i}`,
        sponsors: chunk,
        durationMs: WALL_HOLD_MS,
      });
    }
  }

  return slides;
}

export function chunkTeamsForCarousel(
  teams: SpotlightTeamBadge[] | undefined,
  chunkSize = FRANCHISE_CHUNK_SIZE,
): SpotlightTeamBadge[][] {
  if (!teams || teams.length === 0) return [];
  const pages: SpotlightTeamBadge[][] = [];
  for (let i = 0; i < teams.length; i += chunkSize) {
    pages.push(teams.slice(i, i + chunkSize));
  }
  return pages;
}

function useSpotlightRotation(slides: SpotlightSlide[]) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [slides.length]);

  const activeSlide = slides[index] ?? slides[0];

  useEffect(() => {
    if (slides.length <= 1 || !activeSlide) return undefined;
    const timer = setTimeout(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, activeSlide.durationMs);
    return () => clearTimeout(timer);
  }, [slides.length, index, activeSlide]);

  return { index, activeSlide };
}

function TopCenterBroadcastBeacon({
  snapshot,
}: {
  snapshot: AuctionSpotlightSnapshot | undefined;
}) {
  const isLive = isSpotlightAuctionLive(snapshot);
  const messages = useMemo(() => getStageBeaconMessages(snapshot), [snapshot]);
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    setMsgIndex(0);
  }, [messages.length, isLive]);

  useEffect(() => {
    if (messages.length <= 1) return undefined;
    const timer = setInterval(() => {
      setMsgIndex((i) => (i + 1) % messages.length);
    }, BEACON_CYCLE_MS);
    return () => clearInterval(timer);
  }, [messages.length]);

  const activeText = messages[msgIndex] ?? messages[0];

  return (
    <div className="pointer-events-none absolute top-0 left-1/2 z-20 -translate-x-1/2">
      <motion.div
        key={isLive ? "beacon-live" : "beacon-idle"}
        initial={{ opacity: 0.7, y: -4, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative flex items-center justify-center gap-3 overflow-hidden border-x border-b px-[clamp(1.6rem,3.4cqw,3.6rem)] py-[clamp(0.36rem,0.72cqh,0.62rem)]",
          isLive
            ? "border-white/55 shadow-[0_12px_38px_var(--accent-glow),0_10px_28px_rgba(0,0,0,0.75)]"
            : "border-[#F7DF8A]/45 shadow-[0_10px_30px_rgba(0,0,0,0.72),0_0_26px_rgba(247,223,138,0.16)]",
        )}
        style={{
          clipPath: TOP_BEACON_CLIP,
          ...(isLive
            ? REVERSE_LIVE_SURFACE_STYLE
            : {
                background:
                  "linear-gradient(180deg, rgba(16, 34, 78, 0.96) 0%, rgba(7, 13, 30, 0.98) 100%)",
              }),
        }}
      >
        {isLive ? (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent"
            initial={{ left: "-40%" }}
            animate={{ left: "140%" }}
            transition={{ duration: 1.4, ease: "easeOut", repeat: Infinity, repeatDelay: 3.2 }}
          />
        ) : null}

        {isLive ? (
          <LiveOnAirChip className="text-[clamp(0.62rem,0.78cqw,0.88rem)]" />
        ) : (
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F7DF8A] opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#F7DF8A] shadow-[0_0_10px_#F7DF8A]" />
          </span>
        )}

        <div className="relative z-10 min-w-[clamp(14rem,23cqw,28rem)] text-center">
          <AnimatePresence mode="wait">
            <motion.span
              key={activeText}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.45, ease: "easeInOut" }}
              className={cn(
                "block whitespace-nowrap font-['Space_Grotesk'] text-[clamp(0.76rem,1cqw,1.15rem)] uppercase tracking-[0.18em]",
                isLive ? "font-black" : "font-extrabold text-[#FFF3C4]",
              )}
              style={isLive ? { color: "var(--accent-on, #060B18)" } : undefined}
            >
              {activeText}
            </motion.span>
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

function BroadcastCornerReticles({ color }: { color: string }) {
  return (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 h-4 w-4 border-t-2 border-l-2"
        style={{ borderColor: color }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-0 right-0 h-4 w-4 border-t-2 border-r-2"
        style={{ borderColor: color }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2"
        style={{ borderColor: color }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2"
        style={{ borderColor: color }}
      />
    </>
  );
}

function TierRibbon({ sponsor, tier }: { sponsor: LiveSponsorDTO; tier: LiveSponsorTier }) {
  const label = getTierBadgeLabel(sponsor, tier);

  return (
    <div
      className={cn(
        "inline-flex items-center px-[clamp(1rem,1.5cqw,1.7rem)] py-[clamp(0.26rem,0.5cqh,0.48rem)] font-['Space_Grotesk'] text-[clamp(0.74rem,0.96cqw,1.08rem)] font-extrabold uppercase tracking-[0.14em] shadow-md",
        tier === "title" &&
          "bg-gradient-to-r from-[#F7DF8A] via-[#FFF0B3] to-[#D4AF37] text-[#0A0D18] shadow-[0_4px_24px_rgba(247,223,138,0.4)]",
        tier === "co_sponsor" &&
          "bg-gradient-to-r from-[#E2E8F0] to-[#94A3B8] text-[#081022]",
        tier === "normal" &&
          "border border-sky-300/40 bg-[#0F234E]/95 text-[#F7DF8A]",
      )}
      style={{ clipPath: CHAMFER_BAR_CLIP }}
    >
      {label}
    </div>
  );
}

function SponsorLogoTray({
  sponsor,
  compact = false,
  tier = "normal",
}: {
  sponsor: LiveSponsorDTO;
  compact?: boolean;
  tier?: LiveSponsorTier;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (sponsor.name.trim()[0] || "S").toUpperCase();
  const hasLogo = Boolean(sponsor.logoUrl.trim()) && !imgFailed;

  useEffect(() => {
    setImgFailed(false);
  }, [sponsor.logoUrl]);

  return (
    <div
      className={cn(
        "relative flex w-full items-center justify-center overflow-hidden bg-white shadow-[0_14px_34px_rgba(0,0,0,0.65)]",
        tier === "title"
          ? "ring-2 ring-[#F7DF8A]/85 shadow-[0_0_32px_rgba(247,223,138,0.22),0_14px_34px_rgba(0,0,0,0.65)]"
          : tier === "co_sponsor"
            ? "ring-1 ring-slate-200/70"
            : "ring-1 ring-white/25",
        compact
          ? "h-[clamp(3.6rem,9.2cqh,5.8rem)] rounded-lg px-3 py-1.5"
          : "h-[clamp(6.8rem,20.5cqh,12.8rem)] max-w-[min(26rem,36cqw)] rounded-xl px-7 py-4",
      )}
    >
      {hasLogo ? (
        <img
          src={sponsor.logoUrl}
          alt={sponsor.name || "Sponsor"}
          className="max-h-full w-auto max-w-full object-contain"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span
          className={cn(
            "tracking-wider text-slate-900",
            compact ? "text-3xl" : "text-6xl",
          )}
          style={DISPLAY_FONT_STYLE}
        >
          {initial}
        </span>
      )}
    </div>
  );
}

function TournamentHeroLockup({
  tournamentName,
  tournamentLogoUrl,
  venue,
  date,
  align = "left",
  isLive = false,
}: {
  tournamentName: string;
  tournamentLogoUrl?: string | null;
  venue?: string | null;
  date?: string | null;
  align?: "left" | "center";
  isLive?: boolean;
}) {
  const logoSrc = tournamentLogoUrl ? cldUrl(tournamentLogoUrl, "teamLogo") : "";
  const metaParts = [venue?.trim(), date?.trim()].filter(Boolean);

  return (
    <div
      className={cn(
        "flex flex-col gap-[0.65cqh]",
        align === "center" ? "items-center text-center" : "items-start text-left",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-[clamp(0.85rem,1.35cqw,1.45rem)]",
          align === "center" ? "justify-center flex-wrap" : "justify-start",
        )}
      >
        {logoSrc ? (
          <div className="relative flex h-[clamp(4.1rem,10.5cqh,7rem)] w-[clamp(4.1rem,10.5cqh,7rem)] shrink-0 items-center justify-center rounded-2xl border border-[#F7DF8A]/55 bg-gradient-to-br from-[#142554]/90 to-[#070E22]/95 p-1.5 shadow-[0_0_38px_rgba(247,223,138,0.28),0_12px_28px_rgba(0,0,0,0.8)]">
            <img
              src={logoSrc}
              alt={tournamentName}
              className="h-full w-full object-contain"
              onError={(e) => {
                if (e.currentTarget.parentElement) {
                  e.currentTarget.parentElement.style.display = "none";
                }
              }}
            />
          </div>
        ) : null}

        {/* Ribbon aligned directly with the Tournament Title start */}
        <div
          className={cn(
            "min-w-0 flex flex-col",
            align === "center" ? "items-center" : "items-start",
          )}
        >
          <div
            className={cn(
              "mb-[0.45cqh] inline-flex items-center gap-2 px-3.5 py-[0.22cqh] font-['Space_Grotesk'] text-[clamp(0.68rem,0.88cqw,0.98rem)] font-extrabold uppercase tracking-[0.2em]",
              isLive
                ? "border border-[#F7DF8A]/75 text-[#FFF3C4] shadow-[0_0_24px_var(--accent-glow)]"
                : "text-[#080C18] shadow-[0_4px_20px_rgba(247,223,138,0.3)]",
            )}
            style={{
              clipPath: RIBBON_CLIP,
              background: isLive
                ? "linear-gradient(90deg, #060B18 0%, #101D3D 100%)"
                : "linear-gradient(90deg, var(--accent) 0%, #FFF0B3 55%, #D4AF37 100%)",
            }}
          >
            {isLive ? (
              <>
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-85" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
                </span>
                <span>Auction is Live · Floor Open</span>
              </>
            ) : (
              <>
                <span className="inline-block h-1.5 w-1.5 rotate-45 bg-[#080C18]" />
                <span>Player Auction</span>
              </>
            )}
          </div>

          <p
            className={cn(
              "led-tournament uppercase text-white",
              align === "center"
                ? "text-[clamp(2.4rem,4.7cqw,5.1rem)]"
                : "text-[clamp(2.15rem,3.85cqw,4.2rem)]",
            )}
            style={{
              ...DISPLAY_FONT_STYLE,
              lineHeight: 0.88,
              letterSpacing: "0.03em",
              fontWeight: 700,
              textShadow: "0 4px 24px rgba(0,0,0,0.92), 0 0 22px rgba(247,223,138,0.14)",
            }}
          >
            {tournamentName}
          </p>

          {metaParts.length > 0 ? (
            <div
              className={cn(
                "mt-[0.45cqh] flex items-center gap-2 font-['Space_Grotesk'] text-[clamp(0.74rem,0.96cqw,1.08rem)] font-bold uppercase tracking-[0.12em] text-sky-100/90",
                align === "center" ? "justify-center" : "justify-start",
              )}
            >
              <span className="inline-block h-1.5 w-1.5 rotate-45 bg-[#F7DF8A]" />
              <span className="truncate">{metaParts.join("  •  ")}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Metallic Gold & Cyan Broadcast Horizon Bar */}
      <div
        className={cn("h-[2px] w-[min(24rem,32cqw)]", align === "center" ? "mx-auto" : "")}
        style={{
          background:
            align === "center"
              ? "linear-gradient(90deg, transparent, #F7DF8A, rgba(56,189,248,0.75), transparent)"
              : "linear-gradient(90deg, #F7DF8A 0%, rgba(56,189,248,0.7) 55%, transparent 100%)",
        }}
      />
    </div>
  );
}

function BroadcastTelemetryPlate({
  items,
  centered = false,
}: {
  items: SpotlightKpiItem[];
  centered?: boolean;
}) {
  if (items.length === 0) return null;

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden border border-[#F7DF8A]/35 shadow-[0_14px_34px_rgba(0,0,0,0.68)]",
        centered ? "max-w-4xl" : "",
      )}
      style={{
        clipPath: CHAMFER_BAR_CLIP,
        background:
          "linear-gradient(135deg, rgba(16, 33, 78, 0.92) 0%, rgba(6, 11, 26, 0.97) 100%)",
      }}
    >
      <div
        className="h-[2.5px] w-full"
        style={{
          background:
            "linear-gradient(90deg, var(--accent) 0%, #FFF0B3 50%, rgba(56,189,248,0.85) 100%)",
        }}
      />

      <div
        className={cn(
          "grid divide-x divide-white/15",
          items.length === 4
            ? "grid-cols-2 sm:grid-cols-4"
            : items.length === 3
              ? "grid-cols-[minmax(0,0.82fr)_minmax(0,0.72fr)_minmax(0,1.46fr)]"
              : items.length === 2
                ? "grid-cols-2"
                : "grid-cols-1",
        )}
      >
        {items.map((item) => {
          const isLongValue = item.value.length > 8;
          return (
            <div
              key={item.label}
              className={cn(
                "flex min-w-0 flex-col justify-center px-[clamp(0.8rem,1.2cqw,1.25rem)] py-[clamp(0.5rem,1.1cqh,0.9rem)]",
                item.highlight ? "bg-[#F7DF8A]/[0.08]" : "",
                centered ? "items-center text-center" : "items-start text-left",
              )}
            >
              <span className="font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.05rem)] font-extrabold uppercase tracking-[0.12em] text-sky-100/85 whitespace-nowrap">
                {item.label}
              </span>
              <span
                className={cn(
                  "mt-[0.15cqh] max-w-full font-bold leading-none tracking-[0.03em] tabular-nums whitespace-nowrap",
                  isLongValue
                    ? "text-[clamp(1.35rem,2.1cqw,2.35rem)]"
                    : "text-[clamp(1.7rem,2.6cqw,2.8rem)]",
                )}
                style={{
                  ...DISPLAY_FONT_STYLE,
                  ...METALLIC_GOLD_TEXT_STYLE,
                  filter: "drop-shadow(0 2px 10px rgba(247,223,138,0.22))",
                }}
              >
                {item.value}
              </span>
              {item.sublabel ? (
                <span className="mt-[0.15cqh] max-w-full truncate font-['Space_Grotesk'] text-[clamp(0.7rem,0.86cqw,0.96rem)] font-bold uppercase tracking-[0.06em] text-white/75">
                  {item.sublabel}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FranchiseParadeStrip({
  teams,
  centered = false,
}: {
  teams?: SpotlightTeamBadge[];
  centered?: boolean;
}) {
  const pages = useMemo(() => chunkTeamsForCarousel(teams, FRANCHISE_CHUNK_SIZE), [teams]);
  const [pageIdx, setPageIdx] = useState(0);

  useEffect(() => {
    setPageIdx(0);
  }, [pages.length]);

  useEffect(() => {
    if (pages.length <= 1) return undefined;
    const timer = setInterval(() => {
      setPageIdx((p) => (p + 1) % pages.length);
    }, FRANCHISE_SLIDE_MS);
    return () => clearInterval(timer);
  }, [pages.length]);

  if (pages.length === 0) return null;
  const activeTeams = pages[pageIdx] ?? pages[0];

  return (
    <div
      className={cn(
        "relative flex w-full flex-col gap-[0.45cqh] overflow-hidden border border-sky-400/20 px-[clamp(0.75rem,1.1cqw,1.1rem)] py-[clamp(0.5rem,1cqh,0.85rem)] shadow-[0_12px_28px_rgba(0,0,0,0.55)]",
        centered ? "max-w-4xl items-center" : "items-start",
      )}
      style={{
        clipPath: CHAMFER_CARD_CLIP,
        background:
          "linear-gradient(135deg, rgba(11, 24, 58, 0.88) 0%, rgba(5, 10, 24, 0.94) 100%)",
      }}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-[#F7DF8A] shadow-[0_0_8px_#F7DF8A]" />
          <span className="font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.04rem)] font-extrabold uppercase tracking-[0.16em] text-[#F7DF8A]">
            Competing Franchises
          </span>
        </div>

        {pages.length > 1 ? (
          <div className="flex items-center gap-1.5">
            {pages.map((_, idx) => (
              <span
                key={`team-dot-${idx}`}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300",
                  idx === pageIdx ? "w-5 bg-[#F7DF8A]" : "w-1.5 bg-white/25",
                )}
              />
            ))}
          </div>
        ) : null}
      </div>

      <div className="relative min-h-[clamp(3.2rem,6.4cqh,4.5rem)] w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={`team-page-${pageIdx}`}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "grid w-full gap-[clamp(0.45rem,0.8cqw,0.75rem)]",
              activeTeams.length === 1
                ? "grid-cols-1"
                : activeTeams.length === 2
                  ? "grid-cols-2"
                  : "grid-cols-3",
            )}
          >
            {activeTeams.map((team) => {
              const teamColor = team.color?.trim() || "#F7DF8A";
              const logoUrl = team.logoUrl ? cldUrl(team.logoUrl, "teamLogo") : "";
              const code = (team.short || team.name).slice(0, 3).toUpperCase();
              return (
                <div
                  key={team.id}
                  className="relative flex min-w-0 items-center gap-[clamp(0.45rem,0.75cqw,0.7rem)] overflow-hidden rounded-lg border bg-[#060E24]/90 px-[clamp(0.45rem,0.75cqw,0.7rem)] py-[clamp(0.32rem,0.6cqh,0.5rem)] shadow-sm"
                  style={{
                    borderColor: `color-mix(in srgb, ${teamColor} 58%, rgba(255,255,255,0.2))`,
                  }}
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-1"
                    style={{ backgroundColor: teamColor }}
                  />
                  {logoUrl ? (
                    <div className="ml-0.5 flex h-[clamp(2.1rem,4.4cqh,3.1rem)] w-[clamp(2.1rem,4.4cqh,3.1rem)] shrink-0 items-center justify-center rounded-md bg-white p-0.5 shadow">
                      <img
                        src={logoUrl}
                        alt={team.name}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  ) : (
                    <span
                      className="ml-0.5 flex h-[clamp(2.1rem,4.4cqh,3.1rem)] w-[clamp(2.1rem,4.4cqh,3.1rem)] shrink-0 items-center justify-center rounded-md text-[clamp(0.85rem,1.2cqw,1.25rem)] font-bold text-white shadow"
                      style={{ ...DISPLAY_FONT_STYLE, backgroundColor: teamColor }}
                    >
                      {code}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 text-left">
                    <p
                      className="line-clamp-2 text-[clamp(0.95rem,1.32cqw,1.42rem)] font-bold uppercase leading-[0.94] tracking-[0.03em] text-white"
                      style={DISPLAY_FONT_STYLE}
                    >
                      {team.name}
                    </p>
                  </div>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function LiveFanPassCard({
  tournamentId,
  auctionCode,
}: {
  tournamentId?: number;
  auctionCode?: string | null;
}) {
  const qr = useMemo(
    () => getLiveViewerQrTarget(tournamentId, auctionCode),
    [tournamentId, auctionCode],
  );
  if (!qr) return null;

  return (
    <div
      className="relative flex w-full items-center gap-[clamp(0.8rem,1.2cqw,1.2rem)] overflow-hidden border border-sky-400/25 px-[clamp(0.85rem,1.3cqw,1.3rem)] py-[clamp(0.5rem,1cqh,0.85rem)] text-left shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
      style={{
        clipPath: CHAMFER_CARD_CLIP,
        background:
          "linear-gradient(120deg, rgba(12, 26, 64, 0.92) 0%, rgba(7, 12, 28, 0.97) 100%)",
      }}
    >
      <div
        aria-hidden
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: "linear-gradient(180deg, #F7DF8A, var(--accent))" }}
      />

      <div className="shrink-0 rounded-lg bg-white p-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)] ring-1 ring-[#F7DF8A]/50">
        <QRCodeSVG
          value={qr.url}
          size={112}
          level="M"
          bgColor="#ffffff"
          fgColor="#071024"
          className="h-[clamp(3.3rem,7.2cqh,4.8rem)] w-[clamp(3.3rem,7.2cqh,4.8rem)]"
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <span className="font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.04rem)] font-extrabold uppercase tracking-[0.14em] text-[#F7DF8A]">
            Live Fan &amp; Squad Hub
          </span>
        </div>
        <p
          className="mt-[0.1cqh] text-[clamp(1.25rem,2cqw,2.1rem)] font-bold uppercase leading-[0.94] tracking-[0.03em] text-white"
          style={DISPLAY_FONT_STYLE}
        >
          Scan for Live Bids &amp; Rosters
        </p>
        <div className="mt-[0.25cqh] inline-flex max-w-full items-center rounded border border-[#F7DF8A]/45 bg-[#F7DF8A]/12 px-2.5 py-0.5">
          <span className="truncate font-mono text-[clamp(0.74rem,0.94cqw,1.06rem)] font-bold tracking-wide text-[#FFF3C4]">
            {qr.displayLabel}
          </span>
        </div>
      </div>
    </div>
  );
}

function getPodiumSurfaceStyle(tier: LiveSponsorTier) {
  if (tier === "title") {
    return {
      borderColor: "rgba(247, 223, 138, 0.65)",
      background:
        "radial-gradient(ellipse 85% 58% at 50% 25%, rgba(247, 223, 138, 0.24), transparent 62%), linear-gradient(165deg, rgba(52, 39, 10, 0.9) 0%, rgba(8, 13, 28, 0.97) 100%)",
      boxShadow:
        "0 0 64px rgba(247, 223, 138, 0.25), inset 0 1px 0 rgba(255, 240, 179, 0.42)",
      reticleColor: "#F7DF8A",
    };
  }
  if (tier === "co_sponsor") {
    return {
      borderColor: "rgba(186, 210, 240, 0.5)",
      background:
        "radial-gradient(ellipse 85% 55% at 50% 25%, rgba(148, 163, 184, 0.18), transparent 60%), linear-gradient(165deg, rgba(20, 34, 68, 0.9) 0%, rgba(7, 12, 26, 0.97) 100%)",
      boxShadow:
        "0 0 44px rgba(148, 163, 184, 0.2), inset 0 1px 0 rgba(226, 232, 240, 0.28)",
      reticleColor: "#CBD5E1",
    };
  }
  return {
    borderColor: "rgba(56, 189, 248, 0.38)",
    background:
      "radial-gradient(ellipse 85% 55% at 50% 25%, rgba(56, 189, 248, 0.16), transparent 60%), linear-gradient(165deg, rgba(14, 28, 64, 0.9) 0%, rgba(6, 11, 24, 0.97) 100%)",
    boxShadow:
      "0 0 42px rgba(14, 165, 233, 0.18), inset 0 1px 0 rgba(125, 211, 252, 0.25)",
    reticleColor: "var(--accent)",
  };
}

export const SponsorSpotlight = memo(function SponsorSpotlight({
  tournamentName,
  tournamentLogoUrl,
  sponsors,
  snapshot,
}: {
  tournamentName: string;
  tournamentLogoUrl?: string | null;
  sponsors: LiveSponsorDTO[];
  snapshot?: AuctionSpotlightSnapshot;
}) {
  const { theme } = useStageTheme();
  const isIplStyle = theme.designSystem === "ipl-style";
  const slides = useMemo(() => buildSpotlightSlides(sponsors), [sponsors]);
  const { index, activeSlide } = useSpotlightRotation(slides);
  const kpiItems = useMemo(() => buildSpotlightKpis(snapshot), [snapshot]);
  const watermarkUrl = tournamentLogoUrl ? cldUrl(tournamentLogoUrl, "teamLogo") : "";
  const isLive = isSpotlightAuctionLive(snapshot);

  const hasSponsors = slides.length > 0 && Boolean(activeSlide);

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden px-[4%] pt-[4.2cqh] pb-[1.8cqh]"
      style={{
        background: isIplStyle
          ? isLive
            ? "linear-gradient(160deg, rgba(30, 27, 110, 0.56) 0%, rgba(11, 10, 43, 0.34) 54%, rgba(28, 21, 74, 0.54) 100%)"
            : "linear-gradient(160deg, rgba(19, 18, 71, 0.54) 0%, rgba(11, 10, 43, 0.30) 54%, rgba(24, 15, 62, 0.52) 100%)"
          : isLive
            ? "linear-gradient(160deg, #0D1E47 0%, #060C1D 54%, #140920 100%)"
            : "linear-gradient(160deg, #081533 0%, #040814 54%, #0B0616 100%)",
      }}
    >
      {/* Animated Broadcast Status Tab centered directly below Top Header */}
      <TopCenterBroadcastBeacon snapshot={snapshot} />

      {/* IPL / OPL Stadium Floodlights, Particles & Broadcast Telemetry Texture */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: isLive
            ? `
            radial-gradient(ellipse 85% 55% at 18% 0%, rgba(247, 223, 138, 0.24) 0%, transparent 58%),
            radial-gradient(ellipse 85% 58% at 82% 0%, rgba(247, 223, 138, 0.28) 0%, transparent 56%),
            radial-gradient(ellipse 72% 60% at 50% 45%, rgba(247, 223, 138, 0.14) 0%, rgba(30, 64, 175, 0.18) 45%, transparent 72%)
          `
            : `
            radial-gradient(ellipse 80% 52% at 18% 0%, rgba(56, 189, 248, 0.2) 0%, transparent 58%),
            radial-gradient(ellipse 80% 54% at 82% 0%, rgba(247, 223, 138, 0.2) 0%, transparent 56%),
            radial-gradient(ellipse 68% 58% at 72% 52%, rgba(247, 223, 138, 0.14) 0%, rgba(30, 64, 175, 0.14) 45%, transparent 72%)
          `,
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-65"
        style={{
          backgroundImage:
            "repeating-linear-gradient(135deg, rgba(255,255,255,0.024) 0px, rgba(255,255,255,0.024) 1px, transparent 1px, transparent 14px)",
        }}
      />
      <div className="pointer-events-none absolute inset-0 team-wise-scene-particles opacity-35" />
      <div className="pointer-events-none absolute inset-0 team-wise-scene-vignette" />

      {watermarkUrl ? (
        <img
          src={watermarkUrl}
          alt=""
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 h-[66cqh] w-[66cqh] -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.04] blur-[0.5px]"
        />
      ) : null}

      {hasSponsors && activeSlide ? (
        <div className="relative z-10 grid h-full w-full grid-cols-1 items-center gap-[clamp(1.2rem,2.8cqw,3rem)] @md/stage:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          {/* Left Column */}
          <div className="flex min-w-0 flex-col justify-center gap-[clamp(0.55rem,1.25cqh,1.05rem)]">
            <TournamentHeroLockup
              tournamentName={tournamentName}
              tournamentLogoUrl={tournamentLogoUrl}
              venue={snapshot?.venue}
              date={snapshot?.date}
              align="left"
              isLive={isLive}
            />

            <BroadcastTelemetryPlate items={kpiItems} />

            <FranchiseParadeStrip teams={snapshot?.teams} />

            <LiveFanPassCard
              tournamentId={snapshot?.tournamentId}
              auctionCode={snapshot?.auctionCode}
            />
          </div>

          {/* Right Column */}
          <div className="relative flex min-w-0 flex-col items-center justify-center">
            <div
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-1/2 h-[min(35rem,45cqw)] w-[min(35rem,45cqw)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#F7DF8A]/10"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-1/2 h-[min(26rem,34cqw)] w-[min(26rem,34cqw)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/10"
            />

            <div className="relative mb-[clamp(0.4rem,0.9cqh,0.8rem)] flex items-center gap-3">
              <span className="h-[1px] w-10 bg-gradient-to-r from-transparent to-[#F7DF8A]/80" />
              <p className="font-['Space_Grotesk'] text-[clamp(0.76rem,1.02cqw,1.15rem)] font-extrabold uppercase tracking-[0.2em] text-[#F7DF8A]">
                {activeSlide.kind === "wall"
                  ? "Tournament Partners & Sponsors"
                  : "Partner Spotlight"}
              </p>
              <span className="h-[1px] w-10 bg-gradient-to-l from-transparent to-[#F7DF8A]/80" />
            </div>

            <div className="relative flex min-h-[clamp(16.5rem,44cqh,29rem)] w-full items-center justify-center">
              <AnimatePresence mode="wait">
                {activeSlide.kind === "spotlight" ? (
                  (() => {
                    const podium = getPodiumSurfaceStyle(activeSlide.tier);
                    return (
                      <motion.div
                        key={activeSlide.id}
                        initial={{ opacity: 0, y: 12, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.985 }}
                        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                        className="relative flex w-full max-w-[min(42rem,48cqw)] flex-col items-center justify-center overflow-hidden border px-[clamp(1.4rem,2.8cqw,2.6rem)] py-[clamp(1.1rem,2.6cqh,2rem)] backdrop-blur-md"
                        style={{
                          minHeight: "clamp(15.5rem, 42cqh, 27rem)",
                          borderColor: podium.borderColor,
                          background: podium.background,
                          boxShadow: podium.boxShadow,
                        }}
                      >
                        <BroadcastCornerReticles color={podium.reticleColor} />

                        <motion.div
                          key={`sheen-${activeSlide.id}-${index}`}
                          aria-hidden
                          className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
                          initial={{ left: "-45%" }}
                          animate={{ left: "135%" }}
                          transition={{ duration: 1.15, ease: "easeOut" }}
                        />

                        <TierRibbon sponsor={activeSlide.sponsor} tier={activeSlide.tier} />

                        <div className="mt-[clamp(0.7rem,1.7cqh,1.3rem)] flex w-full justify-center">
                          <SponsorLogoTray
                            sponsor={activeSlide.sponsor}
                            tier={activeSlide.tier}
                          />
                        </div>

                        <p
                          className={cn(
                            "mt-[clamp(0.7rem,1.5cqh,1.15rem)] max-w-full truncate font-bold uppercase leading-none tracking-[0.05em]",
                            "text-[clamp(1.95rem,3.3cqw,3.4rem)]",
                            activeSlide.tier === "title" && "text-[#F7DF8A]",
                            activeSlide.tier === "co_sponsor" && "text-[#EEF3FA]",
                            activeSlide.tier === "normal" && "text-white",
                          )}
                          style={{
                            ...DISPLAY_FONT_STYLE,
                            textShadow: "0 3px 16px rgba(0,0,0,0.75)",
                          }}
                        >
                          {activeSlide.sponsor.name.trim() || "\u00a0"}
                        </p>

                        {shouldShowSpotlightSubtitle(activeSlide.sponsor, activeSlide.tier) ? (
                          <p className="mt-[0.35cqh] font-['Space_Grotesk'] text-[clamp(0.78rem,1cqw,1.12rem)] font-bold uppercase tracking-[0.12em] text-sky-100/85">
                            {activeSlide.sponsor.type.trim()}
                          </p>
                        ) : null}

                        {slides.length > 1 ? (
                          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
                            <motion.div
                              key={`progress-${activeSlide.id}-${index}`}
                              className="h-full"
                              style={{
                                background:
                                  activeSlide.tier === "title"
                                    ? "linear-gradient(90deg, #D4AF37, #FFF1B8)"
                                    : "linear-gradient(90deg, var(--accent), #38BDF8)",
                              }}
                              initial={{ width: "0%" }}
                              animate={{ width: "100%" }}
                              transition={{
                                duration: activeSlide.durationMs / 1000,
                                ease: "linear",
                              }}
                            />
                          </div>
                        ) : null}
                      </motion.div>
                    );
                  })()
                ) : (
                  <motion.div
                    key={activeSlide.id}
                    initial={{ opacity: 0, y: 12, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.985 }}
                    transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                    className={cn(
                      "grid w-full max-w-[min(48rem,52cqw)] gap-[clamp(0.6rem,1.05cqw,1.05rem)]",
                      getWallColsClass(activeSlide.sponsors.length),
                    )}
                  >
                    {activeSlide.sponsors.map((sponsor, sIdx) => {
                      const tier = resolveTier(sponsor);
                      const podium = getPodiumSurfaceStyle(tier);
                      return (
                        <div
                          key={`wall-item-${sIdx}-${sponsor.name}`}
                          className="relative flex flex-col items-center justify-center overflow-hidden border px-[clamp(0.6rem,1cqw,0.95rem)] py-[clamp(0.6rem,1.25cqh,0.95rem)] backdrop-blur-md"
                          style={{
                            minHeight: "clamp(9.4rem, 19.5cqh, 13.6rem)",
                            borderColor: podium.borderColor,
                            background: podium.background,
                            boxShadow: podium.boxShadow,
                          }}
                        >
                          <BroadcastCornerReticles color={podium.reticleColor} />
                          <SponsorLogoTray sponsor={sponsor} compact tier={tier} />
                          <p
                            className={cn(
                              "mt-[0.65cqh] max-w-full line-clamp-2 text-center text-[clamp(1.08rem,1.58cqw,1.8rem)] font-bold uppercase leading-[1.0] tracking-[0.04em]",
                              tier === "title" && "text-[#F7DF8A]",
                              tier === "co_sponsor" && "text-[#EEF3FA]",
                              tier === "normal" && "text-white",
                            )}
                            style={DISPLAY_FONT_STYLE}
                          >
                            {sponsor.name.trim() || "Partner"}
                          </p>
                          <p
                            className={cn(
                              "mt-[0.22cqh] max-w-full truncate font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.04rem)] font-bold uppercase tracking-[0.1em]",
                              tier === "title" ? "text-[#F7DF8A]" : "text-sky-100/85",
                            )}
                          >
                            {sponsor.type.trim() || (tier === "title" ? "Title Sponsor" : "Partner")}
                          </p>
                        </div>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {slides.length > 1 ? (
              <div className="mt-[clamp(0.55rem,1.2cqh,0.95rem)] flex items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  {slides.map((s, sIdx) => {
                    const active = sIdx === index;
                    return (
                      <span
                        key={s.id}
                        className={cn(
                          "h-1.5 rounded-full transition-all duration-300",
                          active ? "w-6" : "w-1.5 bg-white/25",
                        )}
                        style={active ? { backgroundColor: "#F7DF8A" } : undefined}
                      />
                    );
                  })}
                </div>
                <span className="font-mono text-[clamp(0.72rem,0.88cqw,0.98rem)] font-semibold tracking-wider text-white/75 tabular-nums">
                  {index + 1} / {slides.length}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex w-full max-w-[78cqw] flex-col items-center justify-center gap-[clamp(0.9rem,2.1cqh,1.8rem)] text-center">
          <TournamentHeroLockup
            tournamentName={tournamentName}
            tournamentLogoUrl={tournamentLogoUrl}
            venue={snapshot?.venue}
            date={snapshot?.date}
            align="center"
            isLive={isLive}
          />

          <BroadcastTelemetryPlate items={kpiItems} centered />

          <FranchiseParadeStrip teams={snapshot?.teams} centered />

          <div className="flex flex-wrap items-stretch justify-center gap-[clamp(0.9rem,1.8cqw,1.6rem)]">
            <motion.div
              key={isLive ? "stage-card-live" : "stage-card-idle"}
              initial={{ opacity: 0.8, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                "relative flex flex-col items-center justify-center overflow-hidden border px-[clamp(1.6rem,2.8cqw,2.6rem)] py-[clamp(0.95rem,1.9cqh,1.4rem)]",
                isLive
                  ? "border-white/55 shadow-[0_14px_42px_var(--accent-glow),0_10px_28px_rgba(0,0,0,0.7)]"
                  : "border-[#F7DF8A]/35 backdrop-blur-md",
              )}
              style={
                isLive
                  ? REVERSE_LIVE_SURFACE_STYLE
                  : {
                      background:
                        "linear-gradient(135deg, rgba(14, 29, 68, 0.9) 0%, rgba(6, 11, 26, 0.96) 100%)",
                    }
              }
            >
              <BroadcastCornerReticles color={isLive ? "var(--accent-on, #060B18)" : "#F7DF8A"} />
              {isLive ? (
                <>
                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                    initial={{ left: "-45%" }}
                    animate={{ left: "145%" }}
                    transition={{ duration: 1.5, ease: "easeOut", repeat: Infinity, repeatDelay: 3 }}
                  />
                  <LiveOnAirChip
                    label="LIVE · ON AIR"
                    className="mb-1.5 px-3 text-[clamp(0.68rem,0.85cqw,0.95rem)] tracking-[0.18em]"
                  />
                  <p
                    className="relative z-10 font-['Space_Grotesk'] text-[clamp(1.15rem,1.55cqw,1.75rem)] font-black uppercase tracking-[0.14em]"
                    style={{ color: "var(--accent-on, #060B18)" }}
                  >
                    Auction is Live
                  </p>
                  <p
                    className="relative z-10 mt-0.5 font-['Space_Grotesk'] text-[clamp(0.78rem,1.02cqw,1.14rem)] font-extrabold uppercase tracking-[0.08em] opacity-85"
                    style={{ color: "var(--accent-on, #060B18)" }}
                  >
                    {(snapshot?.soldPlayers ?? 0) === 0
                      ? "Bidding Floor Open · First Player Coming Up"
                      : "Bidding Floor Open · Next Player Coming Up"}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-['Space_Grotesk'] text-[clamp(0.95rem,1.25cqw,1.4rem)] font-extrabold uppercase tracking-[0.16em] text-[#F7DF8A]">
                    Auction Stage Ready
                  </p>
                  <p className="mt-1 font-['Space_Grotesk'] text-[clamp(0.78rem,1cqw,1.12rem)] font-semibold uppercase tracking-[0.08em] text-sky-100/80">
                    Waiting for operator to start
                  </p>
                </>
              )}
            </motion.div>

            {snapshot?.tournamentId || snapshot?.auctionCode ? (
              <div className="w-[min(26rem,39cqw)]">
                <LiveFanPassCard
                  tournamentId={snapshot?.tournamentId}
                  auctionCode={snapshot?.auctionCode}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
});
