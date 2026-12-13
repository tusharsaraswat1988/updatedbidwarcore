import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { Search, Star, Crown, Shield, X, Users, ImageDown, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { cldUrl } from "@/lib/cloudinary";
import { formatShortAuctionAmount, type AuctionUnit } from "@/lib/format";
import {
  formatPlayerDisplayName,
  formatPlayerTagLabel,
  formatTeamDisplayName,
  resolvePlayerHighlightKind,
  type PlayerHighlightKind,
} from "@/lib/display-names";
import {
  computeTopSoldRankMap,
  resolveTopSoldMilestone,
  type PlayerCardSpecEntry,
  type PlayerCardTournamentInfo,
} from "@/components/fan/player-collector-card";

const LazyPlayerCardPreviewModal = lazy(() => import("@/components/fan/player-card-preview-modal"));

export interface DirectoryPlayer {
  id: number;
  serialNo?: number;
  name: string;
  role: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  specialization?: string | null;
  specifications?: PlayerCardSpecEntry[];
  photoUrl: string | null;
  basePrice: number | null;
  soldPrice: number | null;
  retainedPrice: number | null;
  status: string;
  teamId: number | null;
  playerTag?: string | null;
  city?: string | null;
  age?: number | null;
  jerseyNumber?: string | null;
}

export interface DirectoryTeamInfo {
  teamId: number;
  teamName: string;
  shortCode?: string;
  color?: string | null;
  logoUrl?: string | null;
}

export interface AuctionPlayersViewProps {
  players: DirectoryPlayer[];
  teamMap: Map<number, DirectoryTeamInfo>;
  selectedTeamFilterId?: number | null;
  onClearTeamFilter?: () => void;
  auctionUnit: AuctionUnit;
  isCompleted?: boolean;
  tournament?: PlayerCardTournamentInfo;
}

type PlayersStatusFilter = "all" | "sold" | "top10" | "others";

function normalizeStatus(raw?: string | null): string {
  return (raw || "").trim().toLowerCase();
}

export function isAcquiredPlayerStatus(status?: string | null): boolean {
  const s = normalizeStatus(status);
  return s === "sold" || s === "retained";
}

function getStatusBadgeMeta(status?: string | null): { label: string; className: string } {
  const s = normalizeStatus(status);
  if (s === "sold") {
    return {
      label: "SOLD",
      className:
        "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    };
  }
  if (s === "retained") {
    return {
      label: "RETAINED",
      className:
        "border-teal-500/30 bg-teal-500/12 text-teal-700 dark:text-teal-300",
    };
  }
  if (s === "unsold") {
    return {
      label: "UNSOLD",
      className:
        "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    };
  }
  if (s === "available" || s === "upcoming") {
    return {
      label: "UPCOMING",
      className:
        "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    };
  }
  if (s === "withdrawn") {
    return {
      label: "WITHDRAWN",
      className:
        "border-slate-300 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-400",
    };
  }
  return {
    label: s ? s.replace(/_/g, " ").toLocaleUpperCase() : "PENDING",
    className:
      "border-slate-300 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-300",
  };
}

function PlayerPortrait({
  photoUrl,
  name,
  accentColor,
  highlightKind,
}: {
  photoUrl?: string | null;
  name: string;
  accentColor?: string | null;
  highlightKind?: PlayerHighlightKind;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const displayName = formatPlayerDisplayName(name);
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const src = photoUrl ? cldUrl(photoUrl, "portrait") || photoUrl : null;
  const ringClass =
    highlightKind === "icon" || highlightKind === "star"
      ? "ring-2 ring-amber-400/90 border-amber-300"
      : highlightKind === "captain"
        ? "ring-2 ring-sky-400/85 border-sky-300"
        : "border-slate-200/80 dark:border-white/10";

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={displayName}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={cn(
          "h-[68px] w-[54px] shrink-0 rounded-xl object-cover object-top bg-slate-100 border dark:bg-white/5",
          ringClass,
        )}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-[68px] w-[54px] shrink-0 items-center justify-center rounded-xl text-sm font-black text-white shadow-2xs border",
        ringClass,
      )}
      style={{ backgroundColor: accentColor || "#475569" }}
    >
      {initials || "?"}
    </div>
  );
}

export function AuctionPlayersView({
  players,
  teamMap,
  selectedTeamFilterId = null,
  onClearTeamFilter,
  auctionUnit,
  isCompleted = false,
  tournament,
}: AuctionPlayersViewProps) {
  const [statusFilter, setStatusFilter] = useState<PlayersStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [cardPlayerId, setCardPlayerId] = useState<number | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const fmtAmount = (v: number | null | undefined) => {
    if (v == null || Number.isNaN(v)) return null;
    return formatShortAuctionAmount(v, auctionUnit);
  };

  const activeTeamFilter =
    selectedTeamFilterId != null ? teamMap.get(selectedTeamFilterId) ?? null : null;

  // Base pool: respect optional team context when navigated from Squad -> View Players
  const basePlayers = useMemo(() => {
    if (selectedTeamFilterId == null) return players;
    return players.filter(
      (p) => isAcquiredPlayerStatus(p.status) && p.teamId === selectedTeamFilterId,
    );
  }, [players, selectedTeamFilterId]);

  // Top 10 highest sold player rank map (computed from full tournament pool)
  const topSoldRankMap = useMemo(() => computeTopSoldRankMap(players), [players]);

  // Filter counts derived from the same base pool
  const counts = useMemo(() => {
    let sold = 0;
    let top10 = 0;
    let others = 0;
    for (const p of basePlayers) {
      if (isAcquiredPlayerStatus(p.status)) sold++;
      else others++;
      if (topSoldRankMap.has(p.id)) top10++;
    }
    return { all: basePlayers.length, sold, top10, others };
  }, [basePlayers, topSoldRankMap]);

  // Combined status + search filtering (instant local filtering, zero extra API calls)
  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return basePlayers
      .filter((p) => {
        const acquired = isAcquiredPlayerStatus(p.status);
        if (statusFilter === "sold" && !acquired) return false;
        if (statusFilter === "top10" && !topSoldRankMap.has(p.id)) return false;
        if (statusFilter === "others" && acquired) return false;

        if (!q) return true;
        const nameMatch = (p.name || "").toLowerCase().includes(q);
        const roleMatch = (p.role || "").toLowerCase().includes(q);
        const cityMatch = (p.city || "").toLowerCase().includes(q);
        const buyer = acquired && p.teamId != null ? teamMap.get(p.teamId) : undefined;
        const teamMatch = (buyer?.teamName || "").toLowerCase().includes(q);
        return nameMatch || roleMatch || cityMatch || teamMatch;
      })
      .sort((a, b) => {
        if (statusFilter === "top10") {
          return (topSoldRankMap.get(a.id) ?? 99) - (topSoldRankMap.get(b.id) ?? 99);
        }
        return (a.serialNo ?? a.id) - (b.serialNo ?? b.id);
      });
  }, [basePlayers, statusFilter, searchQuery, teamMap, topSoldRankMap]);

  const filterTabs: Array<{ id: PlayersStatusFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "sold", label: "Sold", count: counts.sold },
    ...(counts.top10 > 0 ? [{ id: "top10" as const, label: "Top 10", count: counts.top10 }] : []),
    { id: "others", label: "Others", count: counts.others },
  ];

  const isSearching = searchQuery.trim().length > 0;

  const selectedCardPlayer = useMemo(() => {
    if (cardPlayerId == null) return null;
    return players.find((p) => p.id === cardPlayerId) ?? null;
  }, [players, cardPlayerId]);

  const selectedCardTeam = useMemo(() => {
    if (!selectedCardPlayer || !isAcquiredPlayerStatus(selectedCardPlayer.status)) return null;
    return selectedCardPlayer.teamId != null
      ? teamMap.get(selectedCardPlayer.teamId) ?? null
      : null;
  }, [selectedCardPlayer, teamMap]);

  const cardTournamentInfo: PlayerCardTournamentInfo = tournament ?? {
    tournamentName: "Tournament",
  };

  return (
    <section aria-label="Players directory" className="space-y-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-8">
      {/* Header */}
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Users className="h-5 w-5 text-amber-500 shrink-0" />
          <span>Players</span>
        </h2>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
          {basePlayers.length} {basePlayers.length === 1 ? "Player" : "Players"}
        </span>
      </div>

      {/* Optional team filter pill when navigated from Squad -> View Players */}
      {activeTeamFilter && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
          <span className="font-bold text-slate-900 dark:text-white truncate">
            Team: {formatTeamDisplayName(activeTeamFilter.teamName)}
          </span>
          {onClearTeamFilter && (
            <button
              type="button"
              onClick={onClearTeamFilter}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white/80 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-white dark:bg-slate-900/70 dark:text-slate-200 cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>All Teams</span>
            </button>
          )}
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search player name, role or team..."
          aria-label="Search players"
          className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 dark:border-white/10 dark:bg-[#11192B] dark:text-white dark:placeholder:text-slate-500"
        />
        {isSearching && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Status Filters: All / Sold (includes Retained) / Others */}
      <div
        role="tablist"
        aria-label="Filter players by auction status"
        className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
      >
        {filterTabs.map((tab) => {
          const isActive = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                "shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[38px] text-xs font-bold transition-colors cursor-pointer",
                isActive
                  ? "bg-slate-900 !text-white dark:bg-amber-500 dark:!text-slate-950 font-black"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 dark:bg-white/[0.05] dark:text-slate-300 dark:border-white/10",
              )}
            >
              <span>{tab.label}</span>
              <span className="text-[11px] opacity-80 tabular-nums">({tab.count})</span>
            </button>
          );
        })}
      </div>

      {/* Player Directory List */}
      {filteredPlayers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center dark:border-white/10 dark:bg-[#11192B]">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {isSearching
              ? "No players match your search."
              : statusFilter === "sold"
                ? "No sold players yet."
                : statusFilter === "top10"
                  ? "No sold players ranked in Top 10 yet."
                  : statusFilter === "others"
                  ? "No other players to show."
                  : isCompleted
                    ? "No players were recorded in this archive."
                    : "No players registered yet."}
          </p>
          {isSearching && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-3 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 cursor-pointer"
            >
              Reset search
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredPlayers.map((player) => {
            const statusLower = normalizeStatus(player.status);
            const acquired = isAcquiredPlayerStatus(statusLower);
            const isRetained = statusLower === "retained";
            const isUpcoming = statusLower === "available" || statusLower === "upcoming";
            const showRightStatus = !isUpcoming;
            const badge = getStatusBadgeMeta(statusLower);
            const buyer = acquired && player.teamId != null ? teamMap.get(player.teamId) : undefined;
            const highlightKind = resolvePlayerHighlightKind(player.playerTag);
            const isPremiumTag = highlightKind === "star" || highlightKind === "icon";
            const topSoldRank = topSoldRankMap.get(player.id) ?? null;
            const topMilestone = resolveTopSoldMilestone(topSoldRank);

            // Authoritative amount only: retainedPrice for retained, soldPrice for sold
            const authoritativeAmount = isRetained
              ? fmtAmount(player.retainedPrice)
              : statusLower === "sold"
                ? fmtAmount(player.soldPrice)
                : fmtAmount(player.basePrice);

            const displayPlayerName = formatPlayerDisplayName(player.name);
            const displayTeamName = buyer ? formatTeamDisplayName(buyer.teamName) : "";
            const metaParts = [
              player.role ? formatPlayerDisplayName(player.role.replace(/_/g, " ")) : null,
              player.city ? formatPlayerDisplayName(player.city) : null,
            ].filter(Boolean);

            return (
              <article
                key={player.id}
                className={cn(
                  "min-w-0 flex items-center gap-2.5 sm:gap-3 rounded-2xl border bg-white p-2.5 sm:p-3 transition-colors dark:bg-[#11192B]",
                  isPremiumTag
                    ? "border-amber-400/70 bg-gradient-to-r from-amber-50/50 via-white to-white dark:border-amber-400/40 dark:from-amber-500/[0.07] dark:via-[#11192B] dark:to-[#11192B]"
                    : "border-slate-200/90 dark:border-white/10",
                )}
              >
                <PlayerPortrait
                  photoUrl={player.photoUrl}
                  name={player.name}
                  accentColor={buyer?.color}
                  highlightKind={highlightKind}
                />

                <div className="min-w-0 flex-1 space-y-0.5">
                  {/* Name + inline Star / Icon marker (no box) */}
                  <h3 className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                    <span>{displayPlayerName}</span>
                    {highlightKind === "star" && (
                      <Star
                        aria-label={formatPlayerTagLabel(player.playerTag)}
                        className={cn(
                          "h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500",
                          !prefersReducedMotion && "animate-pulse",
                        )}
                      />
                    )}
                    {highlightKind === "icon" && (
                      <Crown
                        aria-label={formatPlayerTagLabel(player.playerTag)}
                        className={cn(
                          "h-3.5 w-3.5 shrink-0 text-amber-500",
                          !prefersReducedMotion && "animate-pulse",
                        )}
                      />
                    )}
                    {highlightKind === "captain" && (
                      <Shield
                        aria-label={formatPlayerTagLabel(player.playerTag)}
                        className="h-3.5 w-3.5 shrink-0 text-sky-500"
                      />
                    )}
                  </h3>

                  {/* Role · City (only when present) */}
                  {metaParts.length > 0 && (
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug break-words">
                      {metaParts.join(" · ")}
                    </p>
                  )}

                  {/* Team acquired by (for sold/retained players) */}
                  {acquired && displayTeamName && (
                    <p className="flex items-center gap-1.5 pt-0.5 text-[11px] font-extrabold text-slate-800 dark:text-slate-100 min-w-0">
                      {buyer?.logoUrl ? (
                        <img
                          src={cldUrl(buyer.logoUrl, "teamLogo") || buyer.logoUrl}
                          alt=""
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 rounded-full object-contain bg-white border border-slate-200 dark:border-white/15"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: buyer?.color || "#f59e0b" }}
                        />
                      )}
                      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{displayTeamName}</span>
                    </p>
                  )}

                  {/* Authoritative price line */}
                  {acquired && authoritativeAmount ? (
                    <p className="text-xs font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {isRetained ? `Retained for ${authoritativeAmount}` : `Sold for ${authoritativeAmount}`}
                    </p>
                  ) : !acquired && authoritativeAmount ? (
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      Base {authoritativeAmount}
                    </p>
                  ) : null}
                </div>

                {/* Right-side status / Top-10 milestone badge + Player Card trigger */}
                <div className="shrink-0 flex items-center gap-1.5">
                  {topMilestone && (
                    <span
                      data-testid={`player-row-top-rank-${player.id}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-black uppercase tracking-wider tabular-nums",
                        topMilestone.rank === 1
                          ? "border-amber-400/70 bg-amber-400/20 text-amber-800 dark:text-amber-300"
                          : topMilestone.rank === 2
                            ? "border-slate-300 bg-slate-200/70 text-slate-800 dark:border-slate-500/50 dark:bg-slate-400/20 dark:text-slate-200"
                            : topMilestone.rank === 3
                              ? "border-orange-400/60 bg-orange-400/20 text-orange-800 dark:text-orange-300"
                              : topMilestone.rank <= 5
                                ? "border-sky-400/50 bg-sky-400/15 text-sky-800 dark:text-sky-300"
                                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
                      )}
                    >
                      {topMilestone.rank === 1 ? (
                        <Crown className="h-3 w-3 shrink-0" />
                      ) : (
                        <Trophy className="h-3 w-3 shrink-0" />
                      )}
                      <span>{topMilestone.directoryLabel}</span>
                    </span>
                  )}
                  {showRightStatus && !topMilestone && (
                    <span
                      className={cn(
                        "inline-flex items-center rounded-md border px-2 py-1 text-[10px] font-black uppercase tracking-wider",
                        badge.className,
                      )}
                    >
                      {badge.label}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setCardPlayerId(player.id)}
                    aria-label={`Player card for ${displayPlayerName}`}
                    title="View & download 4:5 Player Card"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 hover:border-slate-300 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.12] transition-colors cursor-pointer"
                  >
                    <ImageDown className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="hidden sm:inline">Card</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedCardPlayer && (
        <Suspense fallback={null}>
          <LazyPlayerCardPreviewModal
            open={Boolean(selectedCardPlayer)}
            onClose={() => setCardPlayerId(null)}
            player={selectedCardPlayer}
            team={selectedCardTeam}
            tournament={cardTournamentInfo}
            auctionUnit={auctionUnit}
            topSoldRank={topSoldRankMap.get(selectedCardPlayer.id) ?? null}
          />
        </Suspense>
      )}
    </section>
  );
}

export default AuctionPlayersView;
