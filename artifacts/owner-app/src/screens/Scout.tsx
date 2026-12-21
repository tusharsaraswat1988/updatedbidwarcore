import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Users, UserX, ChevronDown, ChevronRight, Zap, Radar, X, Target, Star } from "lucide-react";
import { useGetTeamScout, getGetTeamScoutQueryKey } from "@workspace/api-client-react";
import { resolveOwnerSquadProgressSummary } from "@workspace/api-base";
import { formatShortIndianRupee, resolveAuctionUnit, type AuctionUnit } from "@/lib/format";
import { TeamLogo } from "@/components/TeamLogo";
import { useBranding } from "@/hooks/useBranding";
import { resolveHeaderBrandLogoUrl } from "@/lib/brand-assets";
import { useOwnerTargets } from "@/lib/owner-targets";

interface Props {
  tournamentId: number;
  teamId: number;
  teamColor: string;
  auctionUnit?: string | null;
  onBack: () => void;
  auctionStarted: boolean;
  onViewWarRoom?: () => void;
}

type Tab = "teams" | "unsold";

function TeamRow({
  team,
  isOwn,
  teamColor,
  unit,
}: {
  team: {
    id: number;
    name: string;
    shortCode?: string | null;
    color?: string | null;
    logoUrl?: string | null;
    purse: number;
    purseRemaining: number;
    spendablePurse: number;
    reservePurse: number;
    futureReservePurse?: number;
    slotsRequired: number;
    futureSlotsRequired?: number;
    playersBought: number;
    maximumSquadSize: number;
    maxBidCapacity: number;
    players: { id: number; name: string; role?: string | null; status: string; soldPrice?: number | null; isNonPlayingMember?: boolean }[];
  };
  isOwn: boolean;
  teamColor: string;
  unit: AuctionUnit;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = isOwn ? teamColor : (team.color || "#6b7280");
  const purseUsed = team.purse - team.purseRemaining;
  const playingRetained = team.players.filter(
    (p) => !p.isNonPlayingMember && p.status === "retained"
  ).length;
  const playingBought = team.players.filter(
    (p) => !p.isNonPlayingMember && p.status === "sold"
  ).length;
  const squadSummary = resolveOwnerSquadProgressSummary({
    playersBought: team.playersBought,
    retainedPlayingCount: playingRetained,
    boughtPlayingCount: playingBought,
    rosterLoaded: true,
    minimumSquadSize: team.slotsRequired > 0 ? team.playersBought + team.slotsRequired : 0,
    maximumSquadSize: team.maximumSquadSize,
  });

  return (
    <div
      className="rounded-2xl border bg-[#111A2E]/95 overflow-hidden relative"
      style={{ borderColor: isOwn ? `${color}66` : "rgba(148, 163, 184, 0.18)" }}
    >
      {/* Subtle left team identity accent */}
      <div className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: color }} />

      <button
        className="w-full text-left pl-4 pr-3.5 py-3 flex items-center gap-3 hover:bg-[#17233B]/70 transition-colors cursor-pointer"
        onClick={() => setExpanded((v) => !v)}
      >
        {/* Team badge */}
        <TeamLogo
          logoUrl={team.logoUrl}
          shortCode={team.shortCode}
          teamName={team.name}
          teamColor={color}
          className="w-10 h-10 rounded-xl"
          textClassName="text-xs"
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-display font-bold text-sm text-slate-50 truncate">
              {team.name}
            </p>
            {isOwn && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide flex-shrink-0 bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                YOU
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            <span className="text-slate-200 font-semibold tabular-nums">
              {squadSummary.currentSquadCount ?? team.playersBought}
              {team.maximumSquadSize ? `/${team.maximumSquadSize}` : ""}
            </span>
            {" in squad"}
            {` · ${squadSummary.retainedPlayers} retained · ${squadSummary.auctionPurchasedPlayers} bought`}
            {team.slotsRequired > 0 ? (
              <span className="text-amber-300">{` · ${team.slotsRequired} to min`}</span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
          <p className="font-display font-bold text-sm text-emerald-400 tabular-nums">
            {formatShortIndianRupee(team.maxBidCapacity, unit)}
          </p>
          <p className="text-[10px] text-slate-400 uppercase tracking-wide">max bid</p>
        </div>

        <div className="ml-1.5 flex-shrink-0">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400" />
          )}
        </div>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            {/* Purse breakdown */}
            <div className="px-4 py-3 border-t border-slate-400/15 bg-[#0B1220]/70">
              <div className="grid grid-cols-2 gap-2 mb-2">
                {[
                  { label: "Total", value: formatShortIndianRupee(team.purse, unit) },
                  { label: "Spent", value: formatShortIndianRupee(purseUsed, unit) },
                ].map(({ label, value }) => (
                  <div key={label} className="text-center rounded-xl bg-[#17233B] border border-slate-400/10 py-2">
                    <p className="font-display font-bold text-sm text-slate-100 tabular-nums">{value}</p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">{label}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <div className="text-center rounded-xl bg-[#17233B] border border-slate-400/10 py-2 px-1.5">
                  <p className="font-display font-bold text-sm text-amber-200 tabular-nums">
                    {formatShortIndianRupee(team.reservePurse, unit)}
                  </p>
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">Current Reserve</p>
                </div>
                <div className="text-center rounded-xl bg-[#17233B] border border-slate-400/10 py-2 px-1.5">
                  <p className="font-display font-bold text-sm text-amber-300 tabular-nums">
                    {formatShortIndianRupee(team.futureReservePurse ?? team.reservePurse, unit)}
                  </p>
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">Reserved After Next Purchase</p>
                </div>
              </div>

              {/* Max bid capacity */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl mb-3 bg-[#17233B] border border-cyan-500/25">
                <Zap className="w-4 h-4 flex-shrink-0 text-cyan-400" />
                <p className="text-xs font-semibold text-cyan-300">
                  Max bid capacity: {formatShortIndianRupee(team.maxBidCapacity, unit)}
                </p>
              </div>

              {/* Squad list */}
              {team.players.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-2">No players yet</p>
              ) : (
                <div className="space-y-1.5">
                  {team.players.map((p) => (
                    <div key={p.id} className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#17233B] border border-slate-400/10">
                      <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                      <span className="text-sm text-[#e4e4e7] font-medium uppercase flex-1 min-w-0 truncate">{p.name}</span>
                      {p.role && <span className="text-[10px] text-[#6b6490] flex-shrink-0">{p.role}</span>}
                      {p.isNonPlayingMember && (
                        <span className="text-[10px] text-[#6b6490] flex-shrink-0">NPM</span>
                      )}
                      {p.soldPrice != null && (
                        <span className="text-[11px] font-semibold text-[#a8a0c4] flex-shrink-0">
                          {formatShortIndianRupee(p.soldPrice, unit)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Scout({ tournamentId, teamId, teamColor, auctionUnit, onBack, auctionStarted, onViewWarRoom }: Props) {
  const [tab, setTab] = useState<Tab>("teams");
  const unit = resolveAuctionUnit(auctionUnit);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onBack]);

  const { brandName, logos, iconVersion } = useBranding();
  const brandLogoSrc = resolveHeaderBrandLogoUrl(logos, iconVersion);
  const { toggleTarget, isTarget } = useOwnerTargets(tournamentId, teamId);

  const { data, isLoading, isError, refetch } = useGetTeamScout(tournamentId, {
    query: {
      queryKey: getGetTeamScoutQueryKey(tournamentId),
      enabled: !!tournamentId,
      refetchInterval: 30000,
    },
  });

  const ownTeam = data?.teams.find((t) => t.id === teamId);
  const rivals  = data?.teams.filter((t) => t.id !== teamId) ?? [];
  const sortedTeams = ownTeam ? [ownTeam, ...rivals] : (data?.teams ?? []);

  // Group unsold players by category
  type UnsoldPlayer = { id: number; name: string; role?: string | null; basePrice: number; categoryId?: number | null; categoryName?: string | null; categoryColor?: string | null };
  type GroupedCategory = { name: string | null; color: string | null; players: UnsoldPlayer[] };
  const categoryGroups: GroupedCategory[] = [];
  if (data?.unsoldPlayers) {
    for (const pl of data.unsoldPlayers) {
      const key = pl.categoryName ?? "__none__";
      let grp = categoryGroups.find((g) => (g.name ?? "__none__") === key);
      if (!grp) {
        grp = { name: pl.categoryName ?? null, color: pl.categoryColor ?? null, players: [] };
        categoryGroups.push(grp);
      }
      grp.players.push(pl);
    }
  }

  return (
    <div
      className="auction-surface h-full min-h-0 flex flex-col bg-transparent overflow-hidden safe-top safe-bottom select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Auto-return banner */}
      <AnimatePresence>
        {auctionStarted && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="flex-shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-500/20 border-b border-green-500/30"
          >
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            <p className="text-sm font-bold text-green-400">Player on stage — returning to bid screen</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="border-b border-[#4a4478] flex-shrink-0">
        <div className="flex items-center justify-center px-4 py-2.5 bg-[#18123a] border-b border-[#4a4478]/70">
          <img
            src={brandLogoSrc}
            alt={brandName}
            className="h-10 w-auto max-w-[min(280px,70vw)] object-contain object-center"
            decoding="async"
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-3 bg-[#18123a] border-b border-[#4a4478]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: `${teamColor}20`, color: teamColor, border: `2px solid ${teamColor}44` }}
            >
              <Radar className="w-4 h-4" strokeWidth={2.25} />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-lg text-slate-50 leading-none">Rival Intelligence</p>
              <p className="text-xs text-slate-400 mt-0.5">Purses, rosters & unsold pool</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onViewWarRoom && (
              <button
                type="button"
                onClick={onViewWarRoom}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#17233B] hover:bg-[#1E2D4A] border border-cyan-500/30 text-cyan-300 font-semibold text-xs transition-all active:scale-95 shrink-0 cursor-pointer"
                title="Open Strategy Desk"
              >
                <Target className="w-3.5 h-3.5 text-cyan-400" />
                <span>STRATEGY DESK</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111A2E] hover:bg-[#17233B] border border-slate-400/20 text-slate-100 font-semibold text-xs transition-all active:scale-95 shrink-0 cursor-pointer"
              title="Close scouting and return to live auction (ESC)"
            >
              <X className="w-4 h-4 text-slate-400" />
              <span>CLOSE</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[9px] font-mono bg-[#0B1220] rounded border border-slate-400/20 text-slate-400 ml-1">
                ESC
              </kbd>
            </button>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex flex-shrink-0 border-b border-slate-400/15 bg-[#0B1220]/85 backdrop-blur-sm">
        {(["teams", "unsold"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-3 text-sm font-bold uppercase tracking-wide transition-colors cursor-pointer ${
              tab === t ? "text-cyan-300 border-b-2 border-cyan-400" : "text-slate-400 hover:text-slate-200 border-b-2 border-transparent"
            }`}
          >
            {t === "teams" ? (
              <span className="flex items-center justify-center gap-2">
                <Users className="w-4 h-4" />
                Teams {data ? `(${data.teams.length})` : ""}
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <UserX className="w-4 h-4" />
                Unsold {data ? `(${data.unsoldPlayers.length})` : ""}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y bg-[#0B1220]/50">
        {isLoading && (
          <div className="px-4 py-4 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="rounded-2xl border border-slate-400/15 bg-[#111A2E] px-4 py-3.5 flex items-center gap-3 animate-pulse">
                <div className="w-10 h-10 rounded-xl bg-[#17233B] flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 rounded-full bg-[#17233B]" style={{ width: `${45 + i * 12}%` }} />
                  <div className="h-2.5 rounded-full bg-[#17233B] w-1/3" />
                </div>
                <div className="space-y-1.5 items-end flex flex-col flex-shrink-0">
                  <div className="h-3.5 w-14 rounded-full bg-[#17233B]" />
                  <div className="h-2 w-10 rounded-full bg-[#17233B]" />
                </div>
              </div>
            ))}
          </div>
        )}
        {isError && (
          <div className="flex flex-col items-center justify-center gap-4 h-48 px-6 text-center">
            <p className="text-sm text-slate-400">Failed to load scout data.</p>
            <button
              onClick={() => void refetch()}
              className="px-5 py-2.5 rounded-xl text-sm font-bold border border-slate-400/20 text-slate-300 hover:bg-[#17233B] hover:text-white transition-colors active:scale-95 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Teams tab */}
        {!isLoading && !isError && tab === "teams" && (
          <div className="px-4 py-4 space-y-2.5 max-w-4xl mx-auto">
            {sortedTeams.length === 0 && (
              <p className="text-center text-sm text-slate-400 py-10">No teams in this tournament yet.</p>
            )}
            {sortedTeams.map((team) => (
              <TeamRow
                key={team.id}
                team={team}
                isOwn={team.id === teamId}
                teamColor={teamColor}
                unit={unit}
              />
            ))}
          </div>
        )}

        {/* Unsold tab */}
        {!isLoading && !isError && tab === "unsold" && (
          <div className="px-4 py-4 space-y-5 max-w-4xl mx-auto">
            {data?.unsoldPlayers.length === 0 && (
              <p className="text-center text-sm text-slate-400 py-10">No unsold players.</p>
            )}
            {categoryGroups.map((grp) => (
              <div key={grp.name ?? "other"}>
                {grp.name && (
                  <div className="flex items-center gap-2 mb-2.5">
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: grp.color || "#64748b" }} />
                    <p className="text-xs font-bold uppercase tracking-widest" style={{ color: grp.color || "#94a3b8" }}>
                      {grp.name}
                    </p>
                    <div className="flex-1 h-px bg-slate-400/15" />
                    <span className="text-xs text-slate-400">{grp.players.length}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  {grp.players.map((pl) => {
                    const targeted = isTarget(pl.id);
                    return (
                      <div
                        key={pl.id}
                        className={`scout-player-row flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all ${
                          targeted
                            ? "bg-amber-500/10 border-amber-500/35"
                            : "bg-[#111A2E]/95 border-slate-400/15"
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-slate-100 truncate">{pl.name}</p>
                            {targeted && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                                TARGET
                              </span>
                            )}
                          </div>
                          {pl.role && <p className="text-[11px] text-slate-400 mt-0.5">{pl.role}</p>}
                        </div>
                        <p className="text-sm font-mono font-bold text-emerald-400 flex-shrink-0">
                          {formatShortIndianRupee(pl.basePrice, unit)}
                        </p>
                        <button
                          type="button"
                          onClick={() => toggleTarget(pl.id)}
                          className={`p-1.5 rounded-lg border transition-all active:scale-95 cursor-pointer shrink-0 ${
                            targeted
                              ? "bg-amber-400 text-slate-950 border-amber-300"
                              : "bg-[#17233B] text-slate-400 hover:text-white border-slate-400/20"
                          }`}
                          title={targeted ? "Remove target" : "Add target"}
                        >
                          <Star className={`w-3.5 h-3.5 ${targeted ? "fill-slate-950" : ""}`} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="p-3 bg-[#0B1220]/95 border-t border-slate-400/15 flex items-center justify-between gap-3 shrink-0">
        {onViewWarRoom ? (
          <button
            type="button"
            onClick={onViewWarRoom}
            className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Target className="w-3.5 h-3.5 text-cyan-400" />
            <span>Strategy Desk</span>
          </button>
        ) : (
          <p className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
            Rival Radar Active
          </p>
        )}
        <button
          type="button"
          onClick={onBack}
          className="py-2 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs transition-all active:scale-[0.98] flex items-center gap-2 cursor-pointer"
        >
          <span>Return to Auction</span>
        </button>
      </div>
    </div>
  );
}
