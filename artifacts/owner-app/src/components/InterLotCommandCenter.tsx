import { useMemo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Radar, Users, ShieldUser, ArrowRight, Zap, Target, Sparkles, BarChart3 } from "lucide-react";
import { useGetTeamScout, getGetTeamScoutQueryKey, useListPlayers, getListPlayersQueryKey } from "@workspace/api-client-react";
import { formatShortIndianRupee, type resolveAuctionUnit } from "@/lib/format";
import { isRecognizedRole, computePlanBPivot } from "@/lib/war-room-engine";
import { useOwnerTargets } from "@/lib/owner-targets";
import { TeamLogo } from "@/components/TeamLogo";

interface InterLotCommandCenterProps {
  tournamentId: number;
  teamId: number;
  teamColor: string;
  isPaused: boolean;
  isIdle: boolean;
  unit: ReturnType<typeof resolveAuctionUnit>;
  onViewSquad: () => void;
  onViewScout: () => void;
  sport?: string | null;
  onViewWarRoom?: () => void;
  lastSoldPlayer?: {
    id?: number | null;
    name?: string | null;
    role?: string | null;
    photoUrl?: string | null;
    soldToTeamId?: number | null;
    soldToTeamName?: string | null;
    soldAmount?: number | null;
  } | null;
  purseRemaining?: number;
  futureMandatorySlots?: number;
  suppressPlanBPivot?: boolean;
  isPreAuction?: boolean;
  auctionDate?: string | null;
  auctionTime?: string | null;
  outcomeCard?: ReactNode;
}

export function InterLotCommandCenter({
  tournamentId,
  teamId,
  teamColor,
  isPaused,
  isIdle,
  unit,
  onViewSquad,
  onViewScout,
  sport,
  onViewWarRoom,
  lastSoldPlayer,
  purseRemaining,
  futureMandatorySlots,
  suppressPlanBPivot = false,
  isPreAuction = false,
  auctionDate,
  auctionTime: _auctionTime,
  outcomeCard,
}: InterLotCommandCenterProps) {
  // Query squad players
  const { data: allPlayers } = useListPlayers(tournamentId, {
    query: {
      queryKey: getListPlayersQueryKey(tournamentId),
      enabled: !!tournamentId,
      staleTime: 15_000,
    },
  });

  // Query rival scout intelligence
  const { data: scoutData } = useGetTeamScout(tournamentId, {
    query: {
      queryKey: getGetTeamScoutQueryKey(tournamentId),
      enabled: !!tournamentId,
      staleTime: 20_000,
    },
  });

  // Owner target shortlist for Plan-B pivot detection
  const { targetIds } = useOwnerTargets(tournamentId, teamId);

  const planBPivot = useMemo(() => {
    if (!lastSoldPlayer) return null;
    return computePlanBPivot({
      lastSoldPlayer,
      myTeamId: teamId,
      targetPlayerIds: targetIds,
      allPlayers: allPlayers ?? [],
      sportName: sport ?? "cricket",
      purseRemaining: purseRemaining ?? 0,
      remainingMandatorySlots: futureMandatorySlots ?? 1,
      formatCurrencyFn: (amt) => formatShortIndianRupee(amt, unit),
    });
  }, [lastSoldPlayer, teamId, targetIds, allPlayers, sport, purseRemaining, futureMandatorySlots, unit]);

  // Compute current team role breakdown
  const roleBreakdown = useMemo(() => {
    const mine = (allPlayers ?? []).filter((p) => p.teamId === teamId && !p.isNonPlayingMember);
    const roles: Record<string, number> = {};
    for (const p of mine) {
      if (!isRecognizedRole(p.role)) continue;
      const r = p.role!.trim();
      roles[r] = (roles[r] || 0) + 1;
    }
    return {
      total: mine.length,
      roles: Object.entries(roles).slice(0, 4),
    };
  }, [allPlayers, teamId]);

  // Compute top rival purses
  const topRivals = useMemo(() => {
    if (!scoutData?.teams) return [];
    return scoutData.teams
      .filter((t) => t.id !== teamId)
      .sort((a, b) => b.purseRemaining - a.purseRemaining)
      .slice(0, 3);
  }, [scoutData, teamId]);

  // Format auction schedule date for pre-auction state
  const formattedAuctionDate = useMemo(() => {
    if (!auctionDate) return null;
    try {
      const d = new Date(auctionDate.includes("T") ? auctionDate : `${auctionDate}T12:00:00`);
      if (isNaN(d.getTime())) return auctionDate;
      return new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
      }).format(d);
    } catch {
      return auctionDate;
    }
  }, [auctionDate]);

  const statusHeadline = isPaused
    ? "AUCTION PAUSED BY OPERATOR"
    : isPreAuction
      ? "PRE-AUCTION STRATEGY HQ"
      : isIdle
        ? "AUCTION STANDBY"
        : "AWAITING NEXT LOT DRAW";

  const statusSubline = isPaused
    ? "Bidding suspended temporarily. Review squad & purse tactics."
    : isPreAuction
      ? formattedAuctionDate
        ? `Auction scheduled for ${formattedAuctionDate}. Review draft pool & build target shortlist.`
        : "Review draft pool & build target shortlist before bidding opens."
      : "Stage is clear. Prepare strategy for the upcoming lot.";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      className="w-full h-full min-h-[40vh] rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-4 sm:p-5 flex flex-col justify-between shadow-lg relative overflow-hidden select-none"
    >
      {/* ── Top Header / Standby Beacon ── */}
      <div className="flex-shrink-0 border-b border-slate-400/15 pb-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            {!isPreAuction && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            )}
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
            {statusHeadline}
          </span>
        </div>
        <p className="text-xs text-slate-400 mt-1 line-clamp-1">{statusSubline}</p>
      </div>

      {/* ── Center Content: Outcome + Tactical Grid ── */}
      <div className="my-3 space-y-3 flex-1 flex flex-col justify-center min-h-0 overflow-y-auto">
        {outcomeCard}

        {/* Target Lot Recovery Card */}
        {!suppressPlanBPivot && planBPivot?.isTargetLost && (
          <div className="bg-[#17233B] rounded-xl p-3 border border-amber-500/30">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  {planBPivot.headline}
                </span>
              </div>
              {onViewWarRoom && (
                <button
                  type="button"
                  onClick={onViewWarRoom}
                  className="px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-bold cursor-pointer transition-colors shrink-0"
                >
                  Adjust Plan
                </button>
              )}
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              {planBPivot.message}
            </p>
            <div className="mt-2 flex items-center justify-between text-[10px] gap-2">
              <span className="text-amber-300 font-medium truncate">
                {planBPivot.recommendedAction}
              </span>
              <button
                type="button"
                onClick={onViewScout}
                className="text-cyan-300 hover:text-white font-medium underline cursor-pointer shrink-0"
              >
                View Pool →
              </button>
            </div>
          </div>
        )}

        {/* Squad Composition Matrix */}
        <div className="bg-[#17233B]/80 rounded-xl p-3 border border-slate-400/15">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <ShieldUser className="w-3.5 h-3.5 text-cyan-400" />
              <span>Squad Needs ({roleBreakdown.total} In Roster)</span>
            </div>
            <button
              type="button"
              onClick={onViewSquad}
              className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>View Roster</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {roleBreakdown.roles.length > 0 ? (
              roleBreakdown.roles.map(([role, cnt]) => (
                <div
                  key={role}
                  className="bg-[#0F172A]/80 rounded-lg px-2.5 py-1.5 border border-slate-400/15 flex items-center justify-between"
                >
                  <span className="text-xs text-slate-200 font-medium truncate">{role}</span>
                  <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-slate-900/80 text-cyan-300 border border-cyan-500/25 tabular-nums">
                    {cnt}
                  </span>
                </div>
              ))
            ) : (
              <div className="col-span-2 py-2 text-center text-xs text-slate-400">
                Awaiting first squad acquisition
              </div>
            )}
          </div>
        </div>

        {/* Top Rivals Threat Radar */}
        <div className="bg-[#17233B]/80 rounded-xl p-3 border border-slate-400/15">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <Radar className="w-3.5 h-3.5 text-cyan-400" />
              <span>Rival Purse Radar</span>
            </div>
            <button
              type="button"
              onClick={onViewScout}
              className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>All Rivals</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-1.5">
            {topRivals.length > 0 ? (
              topRivals.map((rival) => (
                <div
                  key={rival.id}
                  className="bg-[#0F172A]/80 rounded-lg px-2.5 py-1.5 border border-slate-400/15 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <TeamLogo
                      logoUrl={rival.logoUrl}
                      shortCode={rival.shortCode}
                      teamName={rival.name}
                      teamColor={rival.color || "#64748b"}
                      className="w-5 h-5 rounded-md flex-shrink-0"
                      textClassName="text-[10px]"
                    />
                    <span className="text-xs text-slate-200 font-semibold truncate">
                      {rival.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[10px] text-slate-400">Purse:</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      {formatShortIndianRupee(rival.purseRemaining, unit)}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-2 text-center text-xs text-slate-400">
                Loading rival purses...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Bottom Actions: Unified Tactical Dock ── */}
      <div className="flex-shrink-0 pt-2.5 border-t border-slate-400/15 flex items-center gap-2">
        {onViewWarRoom && (
          <button
            type="button"
            onClick={onViewWarRoom}
            className="flex-1 py-2.5 px-3 rounded-xl bg-[#17233B] hover:bg-[#1E2D4A] border border-cyan-400/40 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
            title="Open Strategy Desk"
          >
            <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
            <span>STRATEGY DESK</span>
          </button>
        )}
        <button
          type="button"
          onClick={onViewSquad}
          className="flex-1 py-2.5 px-3 rounded-xl bg-[#17233B] hover:bg-[#1E2D4A] border border-slate-400/20 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
          title="View My Team Squad"
        >
          <ShieldUser className="w-3.5 h-3.5 text-emerald-400" />
          <span>MY SQUAD</span>
        </button>
        <button
          type="button"
          onClick={onViewScout}
          className="flex-1 py-2.5 px-3 rounded-xl bg-[#17233B] hover:bg-[#1E2D4A] border border-slate-400/20 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
          title="Scout Rival Teams"
        >
          <Radar className="w-3.5 h-3.5 text-amber-400" />
          <span>RIVALS</span>
        </button>
      </div>
    </motion.div>
  );
}
