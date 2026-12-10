import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { User, UserRound } from "lucide-react";
import type { LedPlayer, LedTeam, LedView } from "@/lib/led-view/types";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import { cldUrl } from "@/lib/cloudinary";
import { EyesMascot } from "../v1/EyesMascot";
import { IplTopRail } from "./IplTopRail";
import { IplSponsorChyron } from "./IplSponsorChyron";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";

const MAX_DISPLAY_RANK = 5;
const PAGE_INTERVAL_MS = 10_000;
const MIN_ROW_HEIGHT_PX = 56;
const MAX_ROW_HEIGHT_PX = 136;

const LEADERBOARD_GRID_COLS =
  "grid-cols-[5.6cqw_minmax(0,2.35fr)_1.25fr_minmax(0,1.75fr)]";

const TOP_SOLD_MICRO_ANIM_CSS = `
@keyframes iplTopSoldRowSweep {
  0% { transform: translateX(-120%) skewX(-18deg); opacity: 0; }
  18% { opacity: 1; }
  82% { opacity: 1; }
  100% { transform: translateX(240%) skewX(-18deg); opacity: 0; }
}
@keyframes iplTopSoldHeroRim {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 0.92; }
}
@keyframes iplTopSoldEmptyRim {
  0%, 100% { opacity: 0.4; }
  50% { opacity: 0.85; }
}
.ipl-top-sold-sweep {
  animation: iplTopSoldRowSweep 8.5s ease-in-out infinite;
  will-change: transform, opacity;
}
.ipl-top-sold-hero-rim {
  animation: iplTopSoldHeroRim 5.5s ease-in-out infinite;
  will-change: opacity;
}
.ipl-top-sold-empty-rim {
  animation: iplTopSoldEmptyRim 6s ease-in-out infinite;
  will-change: opacity;
}
@media (prefers-reduced-motion: reduce) {
  .ipl-top-sold-sweep,
  .ipl-top-sold-hero-rim,
  .ipl-top-sold-empty-rim {
    animation: none !important;
    opacity: 0 !important;
  }
}
`;

export type TopSoldLeaderboardEntry = {
  rank: number;
  player: LedPlayer;
  soldPrice: number;
  team: LedTeam | null;
};

export type TopSoldLayout = {
  pageSize: number;
  rowHeightPx: number;
  gapPx: number;
  needsPagination: boolean;
};

/**
 * Computes the competition-ranked Top 5 Sold Players leaderboard.
 *
 * Rules:
 * - Includes SOLD players only (`status === "sold"` and positive `soldPrice`).
 * - Excludes unsold, retained, queued, and live players.
 * - Sorts by `soldPrice` descending, with deterministic secondary ordering by
 *   `serialNo` (lot number) ascending, then `name`, then `id`.
 * - Uses competition ranking (1, 2, 2, 4, 5, 5, 7).
 * - Returns every player whose computed rank is <= 5 (never slices tied players).
 */
export function computeTopSoldLeaderboard(
  players: readonly LedPlayer[],
  teams: readonly LedTeam[],
): TopSoldLeaderboardEntry[] {
  const teamById = new Map<string, LedTeam>();
  for (const team of teams) {
    teamById.set(String(team.id), team);
  }

  const soldPlayers = players
    .filter(
      (p) =>
        p.status === "sold" &&
        typeof p.soldPrice === "number" &&
        Number.isFinite(p.soldPrice) &&
        p.soldPrice > 0,
    )
    .sort((a, b) => {
      const priceDiff = (b.soldPrice ?? 0) - (a.soldPrice ?? 0);
      if (priceDiff !== 0) return priceDiff;
      const lotDiff = (a.serialNo ?? 0) - (b.serialNo ?? 0);
      if (lotDiff !== 0) return lotDiff;
      const nameDiff = a.name.localeCompare(b.name);
      if (nameDiff !== 0) return nameDiff;
      return String(a.id).localeCompare(String(b.id));
    });

  const entries: TopSoldLeaderboardEntry[] = [];
  let prevPrice: number | null = null;
  let currentRank = 0;

  for (let i = 0; i < soldPlayers.length; i++) {
    const player = soldPlayers[i]!;
    const soldPrice = player.soldPrice ?? 0;
    const rank = prevPrice !== null && soldPrice === prevPrice ? currentRank : i + 1;
    prevPrice = soldPrice;
    currentRank = rank;

    if (rank > MAX_DISPLAY_RANK) {
      break;
    }

    const team =
      player.soldToTeamId != null ? teamById.get(String(player.soldToTeamId)) ?? null : null;

    entries.push({
      rank,
      player,
      soldPrice,
      team,
    });
  }

  return entries;
}

/**
 * Computes dynamic row height and spacing from available body height and qualifying row count.
 * Keeps rows evenly spaced and legible; only enables pagination if a large tie group cannot
 * fit legibly on one screen above MIN_ROW_HEIGHT_PX.
 */
export function computeTopSoldLayout(bodyHeight: number, totalRows: number): TopSoldLayout {
  const height = Math.max(160, bodyHeight);
  const gapPx = Math.round(Math.max(6, Math.min(12, height * 0.013)));

  if (totalRows <= 0) {
    return { pageSize: 0, rowHeightPx: 0, gapPx, needsPagination: false };
  }

  const requiredForAll = totalRows * MIN_ROW_HEIGHT_PX + (totalRows - 1) * gapPx;

  if (requiredForAll <= height) {
    const idealRowHeight = Math.floor((height - gapPx * (totalRows - 1)) / totalRows);
    const maxAllowed = Math.min(MAX_ROW_HEIGHT_PX, Math.round(Math.max(100, height * 0.22)));
    const rowHeightPx = Math.max(MIN_ROW_HEIGHT_PX, Math.min(maxAllowed, idealRowHeight));
    return {
      pageSize: totalRows,
      rowHeightPx,
      gapPx,
      needsPagination: false,
    };
  }

  const maxRowsPerPage = Math.max(5, Math.floor((height + gapPx) / (MIN_ROW_HEIGHT_PX + gapPx)));
  const rowHeightPx = Math.floor((height - gapPx * (maxRowsPerPage - 1)) / maxRowsPerPage);

  return {
    pageSize: maxRowsPerPage,
    rowHeightPx: Math.max(MIN_ROW_HEIGHT_PX, rowHeightPx),
    gapPx,
    needsPagination: true,
  };
}

function getRankPlateStyle(rank: number) {
  if (rank === 1) {
    return {
      bg: "linear-gradient(135deg, #BEF264 0%, #A3E635 55%, #84CC16 100%)",
      text: "#060B24",
      border: "1px solid #ECFCCB",
      shadow: "0 0 16px rgba(163, 230, 53, 0.42)",
    };
  }
  if (rank === 2) {
    return {
      bg: "linear-gradient(135deg, rgba(226, 232, 240, 0.24) 0%, rgba(148, 163, 184, 0.14) 100%)",
      text: "#F8FAFC",
      border: "1px solid rgba(226, 232, 240, 0.58)",
      shadow: "none",
    };
  }
  if (rank === 3) {
    return {
      bg: "linear-gradient(135deg, rgba(249, 115, 22, 0.26) 0%, rgba(194, 65, 12, 0.16) 100%)",
      text: "#FED7AA",
      border: "1px solid rgba(251, 146, 60, 0.58)",
      shadow: "none",
    };
  }
  return {
    bg: "rgba(19, 37, 107, 0.9)",
    text: "#E2E8F0",
    border: "1px solid rgba(96, 165, 250, 0.44)",
    shadow: "none",
  };
}

const PlayerPortraitFrame = memo(function PlayerPortraitFrame({
  player,
  isFirst,
  compact,
}: {
  player: LedPlayer;
  isFirst: boolean;
  compact: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [player.portrait]);

  const usablePhoto = hasUsablePortrait(player.portrait) && !imgFailed;
  // Use high-clarity soldCard (640x768 g_face) for Cloudinary URLs; local URLs pass through unchanged.
  const portraitSrc = usablePhoto ? cldUrl(player.portrait, "soldCard") || player.portrait : "";
  const FallbackIcon = player.gender === "female" ? UserRound : User;

  const sizeClass = compact
    ? isFirst
      ? "h-[5.2cqh] w-[5.2cqh]"
      : "h-[4.6cqh] w-[4.6cqh]"
    : isFirst
      ? "h-[7.4cqh] w-[7.4cqh]"
      : "h-[6.2cqh] w-[6.2cqh]";

  return (
    <div
      className={`${sizeClass} p-[1.5px] shrink-0`}
      style={{
        clipPath: IPL_CHAMFER_SM_CLIP,
        background: isFirst
          ? "linear-gradient(135deg, #ECFCCB 0%, #A3E635 55%, #38BDF8 100%)"
          : "linear-gradient(135deg, rgba(226,232,240,0.72) 0%, rgba(56,189,248,0.7) 100%)",
        boxShadow: isFirst ? "0 0 14px rgba(163, 230, 53, 0.25)" : undefined,
      }}
    >
      <div
        className="relative h-full w-full overflow-hidden flex items-center justify-center"
        style={{
          clipPath: IPL_CHAMFER_SM_CLIP,
          background:
            "radial-gradient(circle at 50% 28%, rgba(56, 189, 248, 0.36) 0%, rgba(6, 11, 36, 0.95) 84%)",
        }}
      >
        {usablePhoto ? (
          <img
            src={portraitSrc}
            alt={player.name}
            decoding="async"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-[center_14%]"
          />
        ) : (
          <div className="relative flex h-full w-full items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute h-[68%] w-[68%] rounded-full border border-blue-300/30 bg-blue-500/12"
            />
            <FallbackIcon
              className="relative z-[1] h-[54%] w-[54%] text-slate-200/75"
              strokeWidth={1.65}
            />
          </div>
        )}
      </div>
    </div>
  );
});

const FranchiseNameCell = memo(function FranchiseNameCell({
  team,
  compact,
  isFirst,
}: {
  team: LedTeam | null;
  compact: boolean;
  isFirst: boolean;
}) {
  const accentColor = team?.color || "#38BDF8";
  const displayName = team?.name ?? "Sold";

  return (
    <div className="flex items-center gap-[0.75cqw] min-w-0 py-[0.2cqh] pl-[0.6cqw] border-l border-white/12">
      <span
        aria-hidden="true"
        className={`${compact ? "h-[2.8cqh]" : "h-[3.6cqh]"} w-[4px] rounded-full shrink-0`}
        style={{ backgroundColor: accentColor }}
      />
      <span
        className={`led-team font-extrabold uppercase tracking-[0.025em] line-clamp-2 leading-[1.15] ${
          isFirst ? "text-[#FFFFFF]" : "text-[#F1F5F9]"
        }`}
        style={{
          fontSize: compact
            ? "clamp(0.92rem, 1.24cqw, 1.5rem)"
            : "clamp(1.06rem, 1.48cqw, 1.8rem)",
        }}
        title={displayName}
      >
        {displayName}
      </span>
    </div>
  );
});

const TopSoldRow = memo(function TopSoldRow({
  entry,
  rowIndex,
  rowHeightPx,
  auctionUnit,
}: {
  entry: TopSoldLeaderboardEntry;
  rowIndex: number;
  rowHeightPx: number;
  auctionUnit: ReturnType<typeof normalizeAuctionUnit>;
}) {
  const { rank, player, soldPrice, team } = entry;
  const isFirst = rank === 1;
  const compact = rowHeightPx < 74;
  const priceLabel = formatAuctionAmount(soldPrice, auctionUnit);
  const rankPlate = getRankPlateStyle(rank);

  const rowBg = isFirst
    ? "linear-gradient(100deg, rgba(163, 230, 53, 0.24) 0%, rgba(22, 48, 128, 0.86) 38%, rgba(8, 15, 52, 0.8) 100%)"
    : rowIndex % 2 === 0
      ? "linear-gradient(90deg, rgba(13, 25, 82, 0.68) 0%, rgba(8, 14, 48, 0.62) 100%)"
      : "linear-gradient(90deg, rgba(8, 16, 56, 0.62) 0%, rgba(6, 11, 36, 0.58) 100%)";

  const leftBorderColor = isFirst ? "#A3E635" : team?.color || "#38BDF8";
  const sweepDelaySec = `${(rowIndex * 1.15).toFixed(2)}s`;

  return (
    <div
      data-testid={`top-sold-row-${player.id}`}
      data-rank={rank}
      className={`relative grid ${LEADERBOARD_GRID_COLS} items-center gap-[1.1cqw] px-[1.5cqw] py-[0.35cqh] shrink-0 overflow-hidden`}
      style={{
        height: `${rowHeightPx}px`,
        clipPath: IPL_CHAMFER_SM_CLIP,
        background: rowBg,
        borderLeft: `5px solid ${leftBorderColor}`,
        boxShadow: isFirst
          ? "inset 0 0 0 1.5px rgba(163, 230, 53, 0.7), 0 10px 26px rgba(163, 230, 53, 0.12), 0 10px 24px rgba(2, 1, 16, 0.5)"
          : "inset 0 0 0 1px rgba(96, 165, 250, 0.24), 0 6px 16px rgba(2, 1, 16, 0.35)",
      }}
    >
      {/* Restrained staggered broadcast light sweep */}
      <div
        aria-hidden="true"
        className="ipl-top-sold-sweep pointer-events-none absolute inset-y-0 left-0 w-[34%] z-0"
        style={{
          animationDelay: sweepDelaySec,
          background: isFirst
            ? "linear-gradient(90deg, transparent 0%, rgba(163, 230, 53, 0.11) 50%, transparent 100%)"
            : "linear-gradient(90deg, transparent 0%, rgba(148, 163, 184, 0.07) 50%, transparent 100%)",
        }}
      />

      {/* Subtle animated lime rim illumination for Rank #1 */}
      {isFirst && (
        <div
          aria-hidden="true"
          className="ipl-top-sold-hero-rim pointer-events-none absolute inset-0 z-0"
          style={{
            clipPath: IPL_CHAMFER_SM_CLIP,
            boxShadow: "inset 0 0 18px rgba(163, 230, 53, 0.22)",
          }}
        />
      )}

      {isFirst && (
        <IplOrangeWave
          variant="deck-accent"
          className="pointer-events-none absolute left-0 bottom-0 h-[0.65cqh] w-[36%] opacity-85 z-0"
        />
      )}

      {/* RANK */}
      <div className="relative z-[1] flex items-center justify-center">
        <div
          className={`flex items-center justify-center font-['Barlow_Condensed'] font-extrabold tabular-nums leading-none ${
            compact ? "px-[0.8cqw] py-[0.35cqh]" : "px-[1cqw] py-[0.5cqh]"
          }`}
          style={{
            clipPath: IPL_CHAMFER_SM_CLIP,
            background: rankPlate.bg,
            color: rankPlate.text,
            border: rankPlate.border,
            boxShadow: rankPlate.shadow,
            fontSize: isFirst
              ? compact
                ? "clamp(1.35rem, 2cqw, 2.4rem)"
                : "clamp(1.65rem, 2.45cqw, 2.95rem)"
              : compact
                ? "clamp(1.2rem, 1.75cqw, 2.1rem)"
                : "clamp(1.4rem, 2.1cqw, 2.5rem)",
            minWidth: "4cqw",
          }}
        >
          #{rank}
        </div>
      </div>

      {/* PLAYER */}
      <div className="relative z-[1] flex items-center gap-[1.05cqw] min-w-0 pr-[0.5cqw] border-r border-white/10">
        <PlayerPortraitFrame player={player} isFirst={isFirst} compact={compact} />

        <div className="min-w-0 flex-1 py-[0.2cqh]">
          <div
            className={`led-player font-extrabold uppercase tracking-[0.02em] line-clamp-2 leading-[1.13] ${
              isFirst ? "text-[#FFFFFF]" : "text-[#F8FAFC]"
            }`}
            style={{
              fontSize: isFirst
                ? compact
                  ? "clamp(1.08rem, 1.55cqw, 1.88rem)"
                  : "clamp(1.28rem, 1.92cqw, 2.35rem)"
                : compact
                  ? "clamp(1rem, 1.42cqw, 1.72rem)"
                  : "clamp(1.15rem, 1.72cqw, 2.08rem)",
            }}
            title={player.name}
          >
            {player.name}
          </div>
        </div>
      </div>

      {/* SOLD PRICE */}
      <div className="relative z-[1] flex items-center justify-end min-w-0 pr-[0.4cqw]">
        <span
          className="font-['Barlow_Condensed'] font-extrabold tabular-nums whitespace-nowrap leading-none"
          style={{
            color: isFirst ? "#A3E635" : "#F8FAFC",
            textShadow: isFirst ? "0 2px 14px rgba(163, 230, 53, 0.28)" : undefined,
            fontSize: isFirst
              ? compact
                ? "clamp(1.4rem, 2.1cqw, 2.55rem)"
                : "clamp(1.7rem, 2.65cqw, 3.2rem)"
              : compact
                ? "clamp(1.22rem, 1.8cqw, 2.18rem)"
                : "clamp(1.42rem, 2.15cqw, 2.6rem)",
          }}
        >
          {priceLabel}
        </span>
      </div>

      {/* FRANCHISE */}
      <div className="relative z-[1] min-w-0">
        <FranchiseNameCell team={team} compact={compact} isFirst={isFirst} />
      </div>
    </div>
  );
});

/**
 * IPL TOP 5 SOLD PLAYERS LEADERBOARD SCREEN
 * Dedicated broadcast leaderboard rendered inside IplHybridFrame over Broadcast Texture C.
 * Uses competition ranking (1, 2, 2, 4, 5...) and displays every SOLD player with rank <= 5.
 */
export const IplTopSoldPlayersScreen = memo(function IplTopSoldPlayersScreen({
  view,
}: {
  view: LedView;
}) {
  const { state, tournament, purseBoosterOverlay } = view;
  const players = state.players ?? [];
  const teams = state.teams ?? [];
  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);

  const entries = useMemo(() => computeTopSoldLeaderboard(players, teams), [players, teams]);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<TopSoldLayout>(() =>
    computeTopSoldLayout(720, entries.length),
  );
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) {
      setLayout(computeTopSoldLayout(720, entries.length));
      return;
    }

    const measure = () => {
      const cs = window.getComputedStyle(el);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const innerHeight = el.clientHeight - padY;
      if (innerHeight > 0) {
        setLayout(computeTopSoldLayout(innerHeight, entries.length));
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [entries.length]);

  const totalPages =
    layout.pageSize > 0 ? Math.max(1, Math.ceil(entries.length / layout.pageSize)) : 1;

  useEffect(() => {
    if (totalPages <= 1) {
      setPageIndex(0);
      return;
    }
    if (purseBoosterOverlay != null) return;
    const id = window.setInterval(() => {
      setPageIndex((prev) => (prev + 1) % totalPages);
    }, PAGE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [totalPages, purseBoosterOverlay]);

  const safePage = pageIndex % totalPages;
  const visibleEntries = useMemo(() => {
    if (!layout.needsPagination || layout.pageSize <= 0) return entries;
    const start = safePage * layout.pageSize;
    return entries.slice(start, start + layout.pageSize);
  }, [entries, layout.needsPagination, layout.pageSize, safePage]);

  const hasTiesExpandingCount = entries.length > MAX_DISPLAY_RANK;

  return (
    <div className="relative z-30 grid h-full w-full grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)] pointer-events-none">
      <style>{TOP_SOLD_MICRO_ANIM_CSS}</style>
      <IplTopRail view={view} />

      <main className="flex items-center justify-center px-[3.2cqw] py-[2cqh] min-h-0 overflow-hidden">
        <IplHybridFrame className="h-full w-full max-w-[1720px]">
          <div className="relative flex h-full w-full flex-col min-h-0 overflow-hidden">
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[26%] w-[62%] opacity-40 z-0"
            />

            {/* Heading Bar */}
            <header className="relative z-[1] flex items-center justify-between gap-[1.5cqw] px-[2cqw] py-[1.45cqh] bg-[#0B1648]/88 border-b border-blue-400/35 shrink-0 overflow-hidden">
              <IplOrangeWave
                variant="header-ribbon"
                className="absolute left-0 bottom-0 h-[0.75cqh] w-[42%] opacity-90 z-0"
              />
              <div
                role="heading"
                aria-level={1}
                className="relative z-[1] led-player text-[clamp(1.65rem,2.6cqw,3.15rem)] font-extrabold uppercase tracking-[0.04em] leading-none"
              >
                <span style={{ color: "#A3E635" }}>TOP 5</span>{" "}
                <span style={{ color: "#F8FAFC" }}>SOLD PLAYERS</span>
              </div>

              {(hasTiesExpandingCount || layout.needsPagination) && (
                <div className="relative z-[1] flex items-center gap-[0.8cqw] shrink-0">
                  {hasTiesExpandingCount && (
                    <div
                      data-testid="top-sold-player-count"
                      className="px-[0.9cqw] py-[0.45cqh] bg-[#060B24]/85 border border-[#A3E635]/45 font-mono text-[clamp(0.76rem,0.96cqw,1.14rem)] font-extrabold text-[#A3E635] tabular-nums leading-none"
                      style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                    >
                      {entries.length} PLAYERS
                    </div>
                  )}
                  {layout.needsPagination && (
                    <div
                      className="px-[0.9cqw] py-[0.45cqh] bg-[#13256B]/85 border border-blue-400/40 font-mono text-[clamp(0.74rem,0.92cqw,1.08rem)] font-bold text-slate-100 tabular-nums leading-none"
                      style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                    >
                      PAGE {safePage + 1} / {totalPages}
                    </div>
                  )}
                </div>
              )}
            </header>

            {/* Column Header Row — aligns 1:1 with TopSoldRow tracks */}
            {entries.length > 0 && (
              <div className="relative z-[1] px-[1.6cqw] bg-[#13256B]/85 border-b-2 border-blue-400/45 shrink-0">
                <div
                  className={`grid ${LEADERBOARD_GRID_COLS} items-center gap-[1.1cqw] px-[1.5cqw] py-[1cqh] font-['Space_Grotesk'] text-[clamp(0.78rem,0.98cqw,1.16rem)] font-extrabold uppercase tracking-[0.1em] text-slate-100`}
                >
                  <span className="text-center">Rank</span>
                  <span>Player</span>
                  <span className="text-right text-[#A3E635] pr-[0.4cqw]">Sold Price</span>
                  <span className="pl-[0.6cqw]">Franchise</span>
                </div>
              </div>
            )}

            {/* Dynamic Leaderboard Body */}
            <div
              ref={bodyRef}
              className="relative z-[1] flex-1 min-h-0 px-[1.6cqw] py-[1.2cqh] overflow-hidden flex flex-col"
            >
              {entries.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center">
                  <div
                    className="relative overflow-hidden px-[3.5cqw] py-[3.2cqh] bg-[#060B24]/74 border border-blue-400/40 flex flex-col items-center gap-[1.3cqh]"
                    style={{
                      clipPath: IPL_CHAMFER_SM_CLIP,
                      boxShadow:
                        "inset 0 0 0 1px rgba(96, 165, 250, 0.24), 0 12px 30px rgba(2, 1, 16, 0.45)",
                    }}
                  >
                    <div
                      aria-hidden="true"
                      className="ipl-top-sold-sweep pointer-events-none absolute inset-y-0 left-0 w-[38%] z-0"
                      style={{
                        background:
                          "linear-gradient(90deg, transparent 0%, rgba(163, 230, 53, 0.08) 45%, rgba(56, 189, 248, 0.1) 65%, transparent 100%)",
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="ipl-top-sold-empty-rim pointer-events-none absolute inset-0 z-0"
                      style={{
                        clipPath: IPL_CHAMFER_SM_CLIP,
                        boxShadow: "inset 0 0 18px rgba(56, 189, 248, 0.25)",
                      }}
                    />
                    <div className="relative z-[1]">
                      <EyesMascot idle />
                    </div>
                    <div className="relative z-[1] led-player text-[clamp(1.5rem,2.4cqw,2.8rem)] font-extrabold uppercase tracking-[0.05em] text-[#F8FAFC]">
                      NO SOLD PLAYERS YET
                    </div>
                  </div>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`top-sold-page-${safePage}-${visibleEntries.length}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22 }}
                    className={`flex-1 min-h-0 flex flex-col ${
                      visibleEntries.length >= 5 ? "justify-between" : "justify-center"
                    }`}
                    style={{ gap: `${layout.gapPx}px` }}
                  >
                    {visibleEntries.map((entry, idx) => (
                      <TopSoldRow
                        key={entry.player.id}
                        entry={entry}
                        rowIndex={idx}
                        rowHeightPx={layout.rowHeightPx}
                        auctionUnit={auctionUnit}
                      />
                    ))}
                  </motion.div>
                </AnimatePresence>
              )}
            </div>
          </div>
        </IplHybridFrame>
      </main>

      <IplSponsorChyron view={view} />
    </div>
  );
});
