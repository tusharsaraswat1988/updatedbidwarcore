import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { User, UserRound } from "lucide-react";
import {
  getLedPlayerFilterStatusLabel,
  type LedPlayer,
  type LedTeam,
  type LedView,
  type LivePlayerFilter,
} from "@/lib/led-view/types";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import { cldUrl } from "@/lib/cloudinary";
import {
  isPreloadedImageFailed,
  isPreloadedImageReady,
  usePlayerPoolImagePreloader,
} from "@/lib/led-view/player-pool-image-preloader";
import { EyesMascot } from "../v1/EyesMascot";
import { IplTopRail } from "./IplTopRail";
import { IplSponsorChyron } from "./IplSponsorChyron";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";

const GRID_COLS = 3;
const PAGE_INTERVAL_MS = 8_000;
const MIN_CARD_HEIGHT_PX = 136;
const MAX_CARD_HEIGHT_PX = 180;

export type IplPoolGridLayout = {
  rows: number;
  pageSize: number;
  gapPx: number;
  cardHeightPx: number;
};

/** Computes fixed-height 3-column card rows from available stage grid height. */
export function computeIplPoolGridLayout(gridHeight: number): IplPoolGridLayout {
  const height = Math.max(120, gridHeight);
  const gapPx = Math.round(Math.max(10, Math.min(18, height * 0.018)));
  const targetCardHeight = Math.round(
    Math.max(MIN_CARD_HEIGHT_PX, Math.min(MAX_CARD_HEIGHT_PX, height * 0.22)),
  );
  const rows = Math.max(1, Math.min(4, Math.floor((height + gapPx) / (targetCardHeight + gapPx))));
  const cardHeightPx = Math.floor((height - gapPx * (rows - 1)) / rows);
  return { rows, pageSize: rows * GRID_COLS, gapPx, cardHeightPx };
}

export type IplPoolHeader = {
  kicker?: string;
  headline: string;
  subheadline?: string;
  subheadlineColor?: string;
};

/** Resolves the broadcast header title and optional team/status context from active filters. */
export function resolveIplPoolHeader(
  filter: LivePlayerFilter | null,
  playerFilterLabel: string,
  teams: LedTeam[],
): IplPoolHeader {
  if (playerFilterLabel === "All Players") {
    return { headline: "All Players" };
  }

  const team = filter?.teamId
    ? teams.find((t) => String(t.id) === String(filter.teamId))
    : undefined;

  const statusLabel = getLedPlayerFilterStatusLabel(filter?.status);

  if (team && statusLabel) {
    return {
      kicker: statusLabel,
      headline: team.name,
      subheadlineColor: team.color,
    };
  }

  if (team) {
    return {
      kicker: "Team Roster",
      headline: team.name,
      subheadlineColor: team.color,
    };
  }

  return {
    headline: playerFilterLabel,
  };
}

type StatusVisual = {
  label: string;
  accent: string;
  badgeBg: string;
  badgeText: string;
};

function getIplStatusVisual(status: LedPlayer["status"]): StatusVisual {
  switch (status) {
    case "sold":
      return {
        label: "SOLD",
        accent: "#A3E635",
        badgeBg: "rgba(163, 230, 53, 0.16)",
        badgeText: "#A3E635",
      };
    case "retained":
      return {
        label: "RETAINED",
        accent: "#A855F7",
        badgeBg: "rgba(168, 85, 247, 0.18)",
        badgeText: "#D8B4FE",
      };
    case "unsold":
      return {
        label: "UNSOLD",
        accent: "#F87171",
        badgeBg: "rgba(248, 113, 113, 0.16)",
        badgeText: "#FCA5A5",
      };
    case "live":
      return {
        label: "LIVE",
        accent: "#F97316",
        badgeBg: "rgba(249, 115, 22, 0.22)",
        badgeText: "#FDBA74",
      };
    default:
      return {
        label: "AVAILABLE",
        accent: "#38BDF8",
        badgeBg: "rgba(56, 189, 248, 0.14)",
        badgeText: "#7DD3FC",
      };
  }
}

const IplPlayerPoolCard = memo(function IplPlayerPoolCard({
  player,
  team,
  auctionUnit,
  isCurrentLive,
}: {
  player: LedPlayer;
  team: LedTeam | undefined;
  auctionUnit: ReturnType<typeof normalizeAuctionUnit>;
  isCurrentLive: boolean;
}) {
  const visual = getIplStatusVisual(player.status);
  const usablePhoto = hasUsablePortrait(player.portrait);
  const portraitSrc = usablePhoto ? cldUrl(player.portrait, "poolPortrait") : "";
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [portraitSrc]);

  const showPhoto =
    usablePhoto &&
    !imgFailed &&
    Boolean(portraitSrc) &&
    !isPreloadedImageFailed(portraitSrc);
  const FallbackIcon = player.gender === "female" ? UserRound : User;

  const primaryRole = player.roleRaw?.trim() || null;

  const isSoldOrRetained = player.status === "sold" || player.status === "retained";
  const soldAmountLabel =
    isSoldOrRetained && player.soldPrice != null
      ? formatAuctionAmount(player.soldPrice, auctionUnit)
      : null;
  const basePriceLabel = formatAuctionAmount(player.basePrice, auctionUnit);

  return (
    <div
      className="relative flex h-full w-full min-w-0 overflow-hidden"
      style={{
        clipPath: IPL_CHAMFER_SM_CLIP,
        background:
          "linear-gradient(150deg, rgba(13, 25, 82, 0.82) 0%, rgba(6, 11, 36, 0.88) 100%)",
        boxShadow: isCurrentLive
          ? "inset 0 0 0 1.5px rgba(163, 230, 53, 0.72), 0 8px 20px rgba(2, 1, 16, 0.45)"
          : "inset 0 0 0 1px rgba(96, 165, 250, 0.26), 0 8px 20px rgba(2, 1, 16, 0.4)",
        borderLeft: `4px solid ${isSoldOrRetained && team?.color ? team.color : visual.accent}`,
      }}
    >
      {/* Portrait Column */}
      <div
        className="relative h-full w-[29%] max-w-[110px] shrink-0 overflow-hidden flex items-center justify-center border-r border-white/10"
        style={{
          background:
            "radial-gradient(circle at 50% 35%, rgba(37, 99, 235, 0.36) 0%, rgba(7, 11, 38, 0.94) 80%)",
        }}
      >
        {showPhoto ? (
          <img
            src={portraitSrc}
            alt={player.name}
            loading="eager"
            decoding={isPreloadedImageReady(portraitSrc) ? "sync" : "async"}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-[center_15%]"
          />
        ) : (
          <FallbackIcon className="h-[44%] w-[44%] text-slate-300/60" strokeWidth={1.5} />
        )}
      </div>

      {/* Info Column */}
      <div className="flex-1 min-w-0 flex flex-col justify-between px-[0.85cqw] pt-[0.75cqh] pb-[0.65cqh]">
        <div className="min-w-0 flex flex-col">
          {/* Top Row: Player Number Badge + Status Pill */}
          <div className="flex items-center justify-between gap-[0.5cqw] min-w-0">
            {player.serialNo != null ? (
              <span className="shrink-0 px-[0.45cqw] py-[0.22cqh] rounded-[3px] bg-[#060B24]/92 border border-white/30 font-mono text-[clamp(0.7rem,0.86cqw,1.04rem)] font-extrabold text-white tabular-nums leading-none">
                #{player.serialNo}
              </span>
            ) : (
              <span />
            )}

            <span
              className="shrink-0 px-[0.58cqw] py-[0.28cqh] rounded-[3px] font-['Space_Grotesk'] text-[clamp(0.7rem,0.86cqw,1.04rem)] font-extrabold uppercase tracking-[0.06em] leading-none"
              style={{
                backgroundColor: visual.badgeBg,
                color: visual.badgeText,
                border: `1px solid ${visual.accent}66`,
              }}
            >
              {visual.label}
            </span>
          </div>

          {/* Second & Third Rows: Player Name + Role */}
          <div
            className="mt-[0.45cqh] led-player text-[clamp(1.02rem,1.38cqw,1.68rem)] font-extrabold text-[#F8FAFC] leading-[1.16] tracking-[0.015em] line-clamp-2"
            title={player.name}
          >
            {player.name}
          </div>
          {primaryRole && (
            <div className="mt-[0.28cqh] text-[clamp(0.78rem,0.98cqw,1.18rem)] font-semibold leading-[1.16] text-slate-200 truncate">
              {primaryRole}
            </div>
          )}
        </div>

        {/* Bottom Financial / Franchise Row */}
        <div className="flex items-center justify-between gap-[0.55cqw] pt-[0.5cqh] border-t border-white/15 min-w-0">
          {isSoldOrRetained ? (
            <>
              <div className="flex items-center gap-[0.45cqw] min-w-0">
                {team?.logoUrl ? (
                  <img
                    src={cldUrl(team.logoUrl, "teamLogo")}
                    alt={team.name}
                    className="h-[2.2cqh] w-[2.2cqh] max-h-[26px] max-w-[26px] shrink-0 object-contain"
                  />
                ) : team ? (
                  <span
                    className="h-[2.1cqh] px-[0.45cqw] rounded-[3px] shrink-0 flex items-center justify-center font-['Space_Grotesk'] text-[clamp(0.7rem,0.86cqw,1.04rem)] font-extrabold text-white leading-none"
                    style={{ backgroundColor: team.color || "#1D4ED8" }}
                  >
                    {team.short}
                  </span>
                ) : null}
                <span className="text-[clamp(0.78rem,0.98cqw,1.18rem)] font-semibold leading-[1.12] text-slate-100 line-clamp-2">
                  {team?.name ?? (player.status === "retained" ? "Retained" : "Sold")}
                </span>
              </div>
              <span
                className="shrink-0 font-mono text-[clamp(0.95rem,1.25cqw,1.5rem)] font-extrabold tabular-nums whitespace-nowrap"
                style={{ color: visual.badgeText }}
              >
                {soldAmountLabel ?? "—"}
              </span>
            </>
          ) : (
            <>
              <span className="font-['Space_Grotesk'] text-[clamp(0.72rem,0.88cqw,1.06rem)] font-bold uppercase tracking-[0.06em] text-slate-200">
                Base Price
              </span>
              <span className="shrink-0 font-mono text-[clamp(0.95rem,1.25cqw,1.5rem)] font-extrabold text-[#F8FAFC] tabular-nums whitespace-nowrap">
                {basePriceLabel}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

/**
 * IPL PLAYER POOL / ALL PLAYERS SCREEN
 * Dedicated 3-column broadcast directory rendered inside IplHybridFrame over
 * Broadcast Texture C, preserving all existing filter, pinning, and pagination contracts.
 */
export const IplPlayerPoolScreen = memo(function IplPlayerPoolScreen({ view }: { view: LedView }) {
  const {
    filteredPlayers: players,
    state,
    playerFilterLabel,
    displayPlayerFilter,
    currentPlayer,
    tournament,
    purseBoosterOverlay,
  } = view;

  const teams = state.teams ?? [];
  const totalPlayers = state.players.length;
  const currentPlayerId = currentPlayer?.id ?? null;
  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);

  const gridAreaRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<IplPoolGridLayout>(() => computeIplPoolGridLayout(720));
  const [pageIndex, setPageIndex] = useState(0);
  const pinnedLivePlayerIdRef = useRef<string | null>(null);

  const teamById = useMemo(() => {
    const map = new Map<string, LedTeam>();
    for (const t of teams) map.set(String(t.id), t);
    return map;
  }, [teams]);

  const totalPages = Math.max(1, Math.ceil(players.length / layout.pageSize));
  const clampPage = useCallback((idx: number) => ((idx % totalPages) + totalPages) % totalPages, [totalPages]);

  const activePlayerPage = useMemo(() => {
    if (!currentPlayerId) return null;
    const idx = players.findIndex((p) => String(p.id) === String(currentPlayerId));
    if (idx < 0) return null;
    return Math.floor(idx / layout.pageSize);
  }, [players, currentPlayerId, layout.pageSize]);

  useEffect(() => {
    const el = gridAreaRef.current;
    if (!el) return;

    const measure = () => {
      const cs = window.getComputedStyle(el);
      const padY =
        (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const innerHeight = el.clientHeight - padY;
      if (innerHeight > 0) {
        setLayout(computeIplPoolGridLayout(innerHeight));
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setPageIndex((prev) => clampPage(prev));
  }, [totalPages, layout.pageSize, clampPage]);

  useEffect(() => {
    if (!currentPlayerId) {
      pinnedLivePlayerIdRef.current = null;
      return;
    }
    if (activePlayerPage == null) return;
    if (pinnedLivePlayerIdRef.current === currentPlayerId) return;
    pinnedLivePlayerIdRef.current = currentPlayerId;
    setPageIndex(activePlayerPage);
  }, [activePlayerPage, currentPlayerId]);

  const pagesImageUrls = useMemo(() => {
    const pages: string[][] = Array.from({ length: totalPages }, () => []);
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i]!;
      const pageIdx = Math.floor(i / layout.pageSize);
      const bucket = pages[pageIdx];
      if (!bucket) continue;
      if (hasUsablePortrait(p.portrait)) {
        const src = cldUrl(p.portrait, "poolPortrait");
        if (src) bucket.push(src);
      }
      if (p.soldToTeamId != null) {
        const t = teamById.get(String(p.soldToTeamId));
        if (t?.logoUrl) {
          const logoSrc = cldUrl(t.logoUrl, "teamLogo");
          if (logoSrc) bucket.push(logoSrc);
        }
      }
    }
    return pages;
  }, [players, teamById, layout.pageSize, totalPages]);

  const preload = usePlayerPoolImagePreloader(pagesImageUrls);

  const isPaused = purseBoosterOverlay != null;
  const safePage = pageIndex % totalPages;
  const nextPage = (safePage + 1) % totalPages;
  const nextPageReady = preload.pages[nextPage]?.ready ?? true;
  const nextPageReadyRef = useRef(nextPageReady);
  nextPageReadyRef.current = nextPageReady;

  const [waitingForNextPage, setWaitingForNextPage] = useState(false);

  useEffect(() => {
    if (isPaused || !preload.firstPageReady || totalPages <= 1) {
      setWaitingForNextPage(false);
      return;
    }

    const id = window.setTimeout(() => {
      if (nextPageReadyRef.current) {
        setWaitingForNextPage(false);
        setPageIndex((prev) => (prev + 1) % totalPages);
      } else {
        setWaitingForNextPage(true);
      }
    }, PAGE_INTERVAL_MS);

    return () => window.clearTimeout(id);
  }, [safePage, isPaused, preload.firstPageReady, totalPages]);

  useEffect(() => {
    if (!waitingForNextPage || !nextPageReady || isPaused || !preload.firstPageReady || totalPages <= 1) {
      return;
    }
    setWaitingForNextPage(false);
    setPageIndex((prev) => (prev + 1) % totalPages);
  }, [waitingForNextPage, nextPageReady, isPaused, preload.firstPageReady, totalPages]);

  const filterKey = `${playerFilterLabel}|${displayPlayerFilter?.status ?? ""}|${displayPlayerFilter?.teamId ?? ""}|${displayPlayerFilter?.categoryId ?? ""}`;
  const prevFilterKeyRef = useRef(filterKey);

  useEffect(() => {
    if (prevFilterKeyRef.current === filterKey) return;
    prevFilterKeyRef.current = filterKey;
    pinnedLivePlayerIdRef.current = null;
    setWaitingForNextPage(false);
    setPageIndex(0);
  }, [filterKey]);

  const pagePlayers = useMemo(() => {
    const start = safePage * layout.pageSize;
    return players.slice(start, start + layout.pageSize);
  }, [players, safePage, layout.pageSize]);

  const rangeStart = players.length === 0 ? 0 : safePage * layout.pageSize + 1;
  const rangeEnd = Math.min((safePage + 1) * layout.pageSize, players.length);

  const header = useMemo(
    () => resolveIplPoolHeader(displayPlayerFilter, playerFilterLabel, teams),
    [displayPlayerFilter, playerFilterLabel, teams],
  );

  return (
    <div className="relative z-30 grid h-full w-full grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)] pointer-events-none">
      <IplTopRail view={view} />

      <main className="flex items-center justify-center px-[2.6cqw] py-[1.6cqh] min-h-0 overflow-hidden">
        <IplHybridFrame className="h-full w-full max-w-[1780px]">
          <div className="relative flex h-full w-full flex-col min-h-0 overflow-hidden">
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[24%] w-[58%] opacity-35 z-0"
            />

            {/* Screen Header Bar */}
            <header className="relative z-[1] flex items-center justify-between gap-[1.5cqw] px-[2cqw] py-[1.25cqh] bg-[#0B1648]/88 border-b border-blue-400/35 shrink-0 overflow-hidden">
              <IplOrangeWave
                variant="header-ribbon"
                className="absolute left-0 bottom-0 h-[0.7cqh] w-[42%] opacity-90 z-0"
              />

              <div className="relative z-[1] flex items-center gap-[1cqw] min-w-0">
                {header.subheadlineColor && (
                  <span
                    className="h-[2.6cqh] w-[0.35cqw] rounded-full shrink-0"
                    style={{ backgroundColor: header.subheadlineColor }}
                  />
                )}
                <div className="min-w-0">
                  {header.kicker && (
                    <div className="font-['Space_Grotesk'] text-[clamp(0.62rem,0.78cqw,0.9rem)] font-bold uppercase tracking-[0.14em] text-[#A3E635] leading-none mb-[0.25cqh]">
                      {header.kicker}
                    </div>
                  )}
                  <div
                    role="heading"
                    aria-level={1}
                    className="led-player text-[clamp(1.4rem,2.3cqw,2.75rem)] font-extrabold uppercase tracking-[0.04em] text-[#F8FAFC] leading-none truncate"
                  >
                    {header.headline}
                  </div>
                </div>
              </div>

              {/* Right: Matched Count + Page/Range Indicator */}
              <div className="relative z-[1] flex items-center gap-[0.8cqw] shrink-0">
                <div
                  className="px-[0.85cqw] py-[0.45cqh] bg-[#060B24]/80 border border-[#A3E635]/40 font-mono text-[clamp(0.74rem,0.95cqw,1.12rem)] font-extrabold text-[#A3E635] tabular-nums leading-none"
                  style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                >
                  {players.length} {players.length === 1 ? "PLAYER" : "PLAYERS"}
                  {totalPlayers > 0 && players.length !== totalPlayers ? ` / ${totalPlayers}` : ""}
                </div>

                {players.length > 0 && (
                  <div
                    className="px-[0.85cqw] py-[0.45cqh] bg-[#13256B]/80 border border-blue-400/35 font-mono text-[clamp(0.72rem,0.9cqw,1.06rem)] font-bold text-slate-100 tabular-nums leading-none"
                    style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                  >
                    {rangeStart}–{rangeEnd} • PAGE {safePage + 1} / {totalPages}
                  </div>
                )}
              </div>
            </header>

            {/* Grid / Empty Body */}
            <div
              ref={gridAreaRef}
              className="relative z-[1] flex-1 min-h-0 px-[2cqw] py-[1.4cqh] overflow-hidden flex flex-col"
            >
              {players.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-[1.4cqh]">
                  <div
                    className="px-[3.5cqw] py-[3cqh] bg-[#060B24]/78 border border-blue-400/30 flex flex-col items-center gap-[1.2cqh]"
                    style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                  >
                    <EyesMascot idle />
                    <div className="led-player text-[clamp(1.3rem,2cqw,2.4rem)] font-extrabold uppercase tracking-[0.04em] text-[#F8FAFC]">
                      No Players Match This Filter
                    </div>
                    <div className="flex items-center gap-[0.8cqw]">
                      <span className="px-[0.8cqw] py-[0.35cqh] rounded bg-[#13256B]/85 border border-blue-400/35 font-['Space_Grotesk'] text-[clamp(0.7rem,0.88cqw,1.02rem)] font-bold uppercase tracking-[0.08em] text-slate-200">
                        {playerFilterLabel}
                      </span>
                      <span className="font-mono text-[clamp(0.7rem,0.88cqw,1.02rem)] font-bold text-[#A3E635] tabular-nums">
                        0 / {totalPlayers}
                      </span>
                    </div>
                  </div>
                </div>
              ) : !preload.firstPageReady ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-[1.2cqh]">
                  <div
                    className="px-[2.8cqw] py-[2.2cqh] bg-[#060B24]/78 border border-blue-400/30 flex flex-col items-center gap-[0.9cqh]"
                    style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                  >
                    <div className="h-[3.2cqh] w-[3.2cqh] rounded-full border-2 border-[#38BDF8]/30 border-t-[#38BDF8] animate-spin" />
                    <div className="font-['Space_Grotesk'] text-[clamp(0.8rem,1.05cqw,1.2rem)] font-bold uppercase tracking-[0.12em] text-slate-200">
                      Preparing Player Portraits…
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  key={`pool-page-${safePage}-${layout.pageSize}-${playerFilterLabel}`}
                  className="grid grid-cols-3 w-full"
                  style={{
                    gap: `${layout.gapPx}px`,
                    gridTemplateRows: `repeat(${layout.rows}, ${layout.cardHeightPx}px)`,
                  }}
                >
                  {pagePlayers.map((player) => (
                    <IplPlayerPoolCard
                      key={player.id}
                      player={player}
                      team={
                        player.soldToTeamId != null
                          ? teamById.get(String(player.soldToTeamId))
                          : undefined
                      }
                      auctionUnit={auctionUnit}
                      isCurrentLive={
                        currentPlayerId != null && String(player.id) === String(currentPlayerId)
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </IplHybridFrame>
      </main>

      <IplSponsorChyron view={view} />
    </div>
  );
});
