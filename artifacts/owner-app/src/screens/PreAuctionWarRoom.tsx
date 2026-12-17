import { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  BarChart3,
  Bookmark,
  Star,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Wallet,
  DollarSign,
  History,
  ArrowLeft,
  X,
  AlertCircle,
  Search,
  Plus,
  ShieldUser,
  Sparkles,
} from "lucide-react";
import {
  useListPlayers,
  getListPlayersQueryKey,
  useGetTeamScout,
  getGetTeamScoutQueryKey,
  useListTeams,
  getListTeamsQueryKey,
} from "@workspace/api-client-react";
import { formatIndianRupee, formatShortIndianRupee, resolveAuctionUnit } from "@/lib/format";
import { isOwnerAppHistoryEnabled } from "@workspace/api-base/tournament-features";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerTagBadge } from "@/components/PlayerTagBadge";
import { useBranding } from "@/hooks/useBranding";
import { resolveHeaderBrandLogoUrl } from "@/lib/brand-assets";
import { useOwnerTargets } from "@/lib/owner-targets";
import { OwnerPlayerAuctionHistory } from "@/components/OwnerPlayerAuctionHistory";
import {
  isRecognizedRole,
  normalizeSportRole,
  getSportBlueprintRules,
  calculatePurseDistribution40_40_20,
  computeDraftPoolScarcity,
  computeBudgetSimulation,
  computeCricketPoolIntelligence,
  playerMatchesCricketCapabilityOrRole,
  isAuctionEligiblePlayer,
} from "@/lib/war-room-engine";

interface TeamProps {
  id: number;
  name: string;
  shortCode?: string | null;
  color?: string | null;
  logoUrl?: string | null;
  purse: number;
  purseUsed?: number;
}

interface TeamPurseProps {
  teamId: number;
  originalPurse?: number;
  boosterTotal?: number;
  effectiveCapacity?: number;
  purseRemaining: number;
  spendablePurse: number;
  playersBought?: number;
  purseUsed?: number;
  reservePurse?: number;
  futureReservePurse?: number;
  futureSlotsRequired?: number;
  slotsRequired?: number;
  maxAllowedBid?: number;
  lowestBasePrice?: number;
}

interface TournamentProps {
  id?: number;
  name?: string;
  sport?: string | null;
  auctionUnit?: string | null;
  auctionDate?: string | null;
  minimumSquadSize?: number | null;
  maximumSquadSize?: number | null;
  minBidIncrement?: number | null;
  basePrice?: number | null;
  features?: any;
}

export interface PreAuctionWarRoomProps {
  tournamentId: number;
  teamId: number;
  team: TeamProps;
  teamPurse: TeamPurseProps | null;
  tournament?: TournamentProps | null;
  onBack: () => void;
  auctionStarted?: boolean;
  returnLabel?: string;
}

type WarRoomTab = "scarcity" | "targets" | "blueprint";

function AiInsightCard({
  keyInsight,
  teamImpact,
  suggestedAction,
  accent = "cyan",
}: {
  keyInsight: string;
  teamImpact: string;
  suggestedAction: string;
  accent?: "cyan" | "amber" | "emerald";
}) {
  const accentStyles = {
    cyan: "border-cyan-500/30 bg-cyan-950/20",
    amber: "border-amber-500/30 bg-amber-950/20",
    emerald: "border-emerald-500/30 bg-emerald-950/20",
  }[accent];
  const labelColor = {
    cyan: "text-cyan-300",
    amber: "text-amber-300",
    emerald: "text-emerald-300",
  }[accent];

  return (
    <div className={`rounded-xl border p-3.5 sm:p-4 space-y-2.5 ${accentStyles}`}>
      <div className="flex items-center gap-1.5">
        <Sparkles className={`w-3.5 h-3.5 ${labelColor} shrink-0`} />
        <span className={`text-[10px] font-bold uppercase tracking-widest ${labelColor}`}>
          AI Decision Support
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Key Insight</p>
          <p className="text-slate-100 leading-snug">{keyInsight}</p>
        </div>
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Team Impact</p>
          <p className="text-slate-200 leading-snug">{teamImpact}</p>
        </div>
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Suggested Action</p>
          <p className={`${labelColor} font-medium leading-snug`}>{suggestedAction}</p>
        </div>
      </div>
    </div>
  );
}

function PlayerHistoryToggleButton({
  tournamentId,
  playerId,
  isExpanded,
  onToggle,
  features,
}: {
  tournamentId: number;
  playerId: number;
  isExpanded: boolean;
  onToggle: () => void;
  features?: any;
}) {
  const isEnabled = isOwnerAppHistoryEnabled(features);
  const { data } = useQuery<{ records?: any[] }>({
    queryKey: ["player-auction-history", tournamentId, playerId],
    queryFn: async () => {
      if (!playerId || !tournamentId) return null;
      const res = await fetch(
        `/api/tournaments/${tournamentId}/players/${playerId}/auction-history`,
        { credentials: "include" }
      );
      if (!res.ok) return null;
      return res.json();
    },
    enabled: Boolean(isEnabled && tournamentId && playerId),
    staleTime: 5 * 60 * 1000,
  });

  // Only show the history button if this player actually has auction history records!
  if (!isEnabled || !data || !Array.isArray(data.records) || data.records.length === 0) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`p-2 rounded-lg border transition-all active:scale-95 cursor-pointer text-xs ${
        isExpanded
          ? "bg-amber-400/20 border-amber-400 text-amber-300"
          : "bg-[#141A24] text-[#94A3B8] hover:text-white border-white/10"
      }`}
      title="Toggle Player Auction History"
    >
      <History className="w-4 h-4" />
    </button>
  );
}

export function PreAuctionWarRoom({
  tournamentId,
  teamId,
  team,
  teamPurse,
  tournament,
  onBack,
  auctionStarted = false,
  returnLabel,
}: PreAuctionWarRoomProps) {
  const [tab, setTab] = useState<WarRoomTab>("scarcity");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [expandedHistoryPlayerId, setExpandedHistoryPlayerId] = useState<number | null>(null);
  const [expandedPlayerId, setExpandedPlayerId] = useState<number | null>(null);
  const [showPoolDetails, setShowPoolDetails] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const teamColor = team.color || "#F59E0B";
  const { brandName, logos, iconVersion } = useBranding();
  const brandLogoSrc = resolveHeaderBrandLogoUrl(logos, iconVersion);

  const { targetIds, toggleTarget, isTarget } = useOwnerTargets(tournamentId, teamId);

  // Scroll to top when tab changes
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [tab]);

  // Keyboard navigation: Escape to exit
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onBack]);

  // Query tournament players pool
  const { data: allPlayers } = useListPlayers(tournamentId, {
    query: {
      queryKey: getListPlayersQueryKey(tournamentId),
      enabled: !!tournamentId,
      staleTime: 10_000,
    },
  });

  // Query tournament scouting intelligence
  const { data: scoutData } = useGetTeamScout(tournamentId, {
    query: {
      queryKey: getGetTeamScoutQueryKey(tournamentId),
      enabled: !!tournamentId,
      staleTime: 20_000,
    },
  });

  // Query list of teams
  const { data: teamsList } = useListTeams(tournamentId, {
    query: {
      queryKey: getListTeamsQueryKey(tournamentId),
      enabled: !!tournamentId,
      staleTime: 60_000,
    },
  });

  const sportName = tournament?.sport || "Cricket";
  const displaySportName = sportName
    ? sportName.charAt(0).toUpperCase() + sportName.slice(1).toLowerCase()
    : "Cricket";
  const unit = resolveAuctionUnit(tournament?.auctionUnit);
  const totalPurse = teamPurse?.effectiveCapacity ?? teamPurse?.originalPurse ?? team.purse;
  const purseRemaining = teamPurse?.purseRemaining ?? team.purse;
  const playersBought = teamPurse?.playersBought ?? 0;
  const minSquad = tournament?.minimumSquadSize ?? 11;
  const remainingMandatorySlots =
    teamPurse?.slotsRequired ??
    Math.max(0, minSquad - playersBought);

  const teamsCount = Math.max(1, teamsList?.length || scoutData?.teams?.length || 8);
  const minBasePrice = tournament?.basePrice ?? teamPurse?.lowestBasePrice ?? 100000;

  const isCricket11 = sportName.toLowerCase().includes("cricket") && minSquad >= 11;
  const mainTeamLabel = isCricket11 ? "Starting XI" : "Starting Squad";

  // 40-40-20 Purse Distribution Rule calculations
  const {
    anchorStars: purseAnchorStars,
    coreXI: purseCoreXI,
    valueBench: purseValueBench,
  } = useMemo(() => calculatePurseDistribution40_40_20(totalPurse), [totalPurse]);

  // Available players pool in tournament (excludes sold, retained, withdrawn, and non-playing members)
  const availablePlayers = useMemo(() => {
    return (allPlayers ?? []).filter(isAuctionEligiblePlayer);
  }, [allPlayers]);

  // My current acquired players
  const myRoster = useMemo(() => {
    return (allPlayers ?? []).filter(
      (p) => p.teamId === teamId && (p.status === "sold" || p.status === "retained")
    );
  }, [allPlayers, teamId]);

  // Current team role counts
  const currentRoleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of myRoster) {
      if (p.isNonPlayingMember) continue;
      const norm = normalizeSportRole(p.role, sportName);
      counts[norm] = (counts[norm] || 0) + 1;
    }
    return counts;
  }, [myRoster, sportName]);

  // Sport squad blueprint definitions
  const blueprintRules = useMemo(() => {
    return getSportBlueprintRules(sportName);
  }, [sportName]);

  // Scaled squad blueprint for small/box tournaments
  const adaptiveBlueprintRules = useMemo(() => {
    const baseRules = getSportBlueprintRules(sportName);
    if (minSquad >= 11) return baseRules;
    const scale = minSquad / 11;
    return baseRules.map((r) => {
      const min = Math.max(1, Math.round(r.min * scale));
      const max = Math.max(min, Math.round(r.max * scale));
      return { ...r, min, max };
    });
  }, [sportName, minSquad]);

  // Scarcity calculations
  const scarcityAlerts = useMemo(() => {
    return computeDraftPoolScarcity({
      availablePlayers,
      teamsCount,
      sportName,
      blueprintRules,
    });
  }, [availablePlayers, teamsCount, sportName, blueprintRules]);

  const cricketPoolIntel = useMemo(() => {
    if (!sportName.toLowerCase().includes("cricket")) return null;
    return computeCricketPoolIntelligence(availablePlayers);
  }, [availablePlayers, sportName]);

  // Target shortlist (only auction-eligible players count toward active shortlist & budget simulation)
  const targetedAvailable = useMemo(() => {
    const idSet = new Set(targetIds);
    return availablePlayers.filter((p) => idSet.has(p.id));
  }, [availablePlayers, targetIds]);

  const activeTargetCount = allPlayers ? targetedAvailable.length : targetIds.length;

  // Live Budget Simulation result
  const simulation = useMemo(() => {
    return computeBudgetSimulation({
      purseRemaining,
      targetedAvailablePlayers: targetedAvailable,
      remainingMandatorySlots,
      minBasePrice,
      formatCurrencyFn: (amt) => formatShortIndianRupee(amt, unit),
    });
  }, [purseRemaining, targetedAvailable, remainingMandatorySlots, minBasePrice, unit]);

  // Tournament and League-wide economy metrics for Tab 1
  const totalLeaguePurse = useMemo(() => {
    if (teamsList && teamsList.length > 0) {
      return teamsList.reduce((acc, t) => acc + (t.purse || 0), 0);
    }
    return totalPurse * teamsCount;
  }, [teamsList, totalPurse, teamsCount]);

  const totalSlotsRemaining = useMemo(() => {
    const totalNeeded = teamsCount * minSquad;
    const soldCount = (allPlayers ?? []).filter(
      (p) => p.status === "sold" || p.status === "retained"
    ).length;
    return Math.max(0, totalNeeded - soldCount);
  }, [teamsCount, minSquad, allPlayers]);

  const spentPurse = Math.max(0, totalPurse - purseRemaining);
  const maxSingleBidSafe = Math.max(
    minBasePrice,
    purseRemaining - Math.max(0, remainingMandatorySlots - 1) * minBasePrice
  );
  const avgPerSlot =
    remainingMandatorySlots > 0 ? Math.round(purseRemaining / remainingMandatorySlots) : 0;

  const priceTiers = useMemo(() => {
    let tierHigh = 0;
    let tierMid = 0;
    let tierBase = 0;
    for (const p of availablePlayers) {
      const bp = p.basePrice || minBasePrice;
      if (bp >= 100000) tierHigh++;
      else if (bp >= 25000) tierMid++;
      else tierBase++;
    }
    return { tierHigh, tierMid, tierBase };
  }, [availablePlayers, minBasePrice]);

  // Filtered players list for target management tab (strictly auction-eligible pool)
  const filteredPlayers = useMemo(() => {
    return availablePlayers.filter((p) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (p.name || "").toLowerCase().includes(q);
        const matchesSerial = String(p.serialNo || "").includes(q);
        const matchesCity = (p.city || "").toLowerCase().includes(q);
        if (!matchesName && !matchesSerial && !matchesCity) return false;
      }

      if (roleFilter === "targets") {
        return targetIds.includes(p.id);
      }
      if (roleFilter !== "all") {
        const rf = roleFilter.toLowerCase();
        const norm = normalizeSportRole(p.role, sportName).toLowerCase();
        const isCricketSport = sportName.toLowerCase().includes("cricket");
        const matchesCap =
          isCricketSport &&
          ((rf === "keeper" && (p as any).canKeep === true) ||
            (rf === "batter" && (p as any).canBat === true) ||
            (rf === "bowler" && (p as any).canBowl === true));
        if (!norm.includes(rf) && !matchesCap) return false;
      }

      return true;
    });
  }, [availablePlayers, searchQuery, roleFilter, targetIds, sportName]);

  const toggleExpandHistory = (id: number) => {
    setExpandedHistoryPlayerId((prev) => (prev === id ? null : id));
  };

  return (
    <div
      className="auction-surface h-full min-h-0 flex flex-col bg-[#0B1220]/70 text-slate-100 overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* ── Auto-return alert banner when a player goes on stage ── */}
      <AnimatePresence>
        {auctionStarted && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="flex-shrink-0 flex items-center justify-center gap-2 px-4 py-2 bg-emerald-500/15 border-b border-emerald-500/30 text-emerald-400 z-50 text-xs font-semibold"
          >
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Player on stage — returning to live bidding</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Top Header ── */}
      <div className="border-b border-slate-400/15 flex-shrink-0 bg-[#0B1220]/90 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3 px-3.5 sm:px-5 py-2.5 sm:py-3">
          <div className="flex items-center gap-3 min-w-0">
            {team.logoUrl ? (
              <img
                src={team.logoUrl}
                alt={team.name}
                className="w-9 h-9 rounded-xl object-contain bg-[#17233B] border border-slate-400/20 p-0.5 shrink-0"
              />
            ) : (
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-[#17233B] border border-slate-400/20 font-bold text-xs"
                style={{ color: teamColor }}
              >
                {team.shortCode || team.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold text-lg sm:text-xl text-slate-50 leading-tight truncate">
                  Strategy Desk
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#17233B] text-slate-300 border border-slate-400/20 shrink-0">
                  {auctionStarted ? "Live" : "Pre-Auction"}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {team.name} · {displaySportName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#111A2E] hover:bg-[#17233B] border border-slate-400/20 text-slate-100 font-medium text-xs sm:text-sm transition-colors active:scale-95 shrink-0 cursor-pointer"
            title="Return to Auction Room (ESC)"
          >
            <ArrowLeft className="w-4 h-4 text-slate-400" />
            <span className="hidden sm:inline">Back to Auction</span>
            <span className="sm:hidden">Back</span>
          </button>
        </div>

        {/* ── Segmented Pill Navigation: Tab 1: Stats · Tab 2: Targets · Tab 3: Blueprint ── */}
        <div className="px-3.5 sm:px-5 pb-3">
          <div className="bg-[#111A2E] p-1 rounded-xl border border-slate-400/15 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab("scarcity")}
              className={`flex-1 py-2 px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer relative ${
                tab === "scarcity"
                  ? "bg-[#17233B] text-cyan-300 border border-cyan-400/30"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="truncate">Pool Stats</span>
              {scarcityAlerts.some((a) => a.isCritical) && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab("targets")}
              className={`flex-1 py-2 px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === "targets"
                  ? "bg-[#17233B] text-cyan-300 border border-cyan-400/30"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <Bookmark className="w-4 h-4 shrink-0" />
              <span className="truncate">Shortlist ({activeTargetCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("blueprint")}
              className={`flex-1 py-2 px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === "blueprint"
                  ? "bg-[#17233B] text-cyan-300 border border-cyan-400/30"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">Squad Blueprint</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Main Tab Content ── */}
      <div
        ref={contentRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-3.5 sm:p-5 space-y-4"
      >
        {/* ══════════════ TAB 3: SQUAD BLUEPRINT & LIVE FORMATION ══════════════ */}
        {tab === "blueprint" && (() => {
          const missingRoles = adaptiveBlueprintRules.filter((rule) => {
            const cnt = myRoster.filter(
              (p) => !p.isNonPlayingMember && playerMatchesCricketCapabilityOrRole(p, rule.role, sportName)
            ).length;
            return cnt < rule.min;
          });
          return (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-4 max-w-4xl mx-auto"
          >
            {/* Compact Squad & Purse Summary Strip */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-4 grid grid-cols-3 divide-x divide-slate-400/15">
              <div className="text-center px-2">
                <p className="font-display font-bold text-xl sm:text-2xl text-slate-50 tabular-nums">
                  {myRoster.length} <span className="text-sm font-normal text-slate-400">/ {minSquad}</span>
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">Current Squad</p>
              </div>
              <div className="text-center px-2">
                <p className={`font-display font-bold text-xl sm:text-2xl tabular-nums ${remainingMandatorySlots > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                  {remainingMandatorySlots}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">Slots Needed</p>
              </div>
              <div className="text-center px-2">
                <p className="font-display font-bold text-xl sm:text-2xl text-emerald-400 tabular-nums">
                  {formatShortIndianRupee(purseRemaining, unit)}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">Available Purse</p>
              </div>
            </div>

            {/* AI Squad & Budget Recommendation */}
            <AiInsightCard
              accent={remainingMandatorySlots > 0 ? "cyan" : "emerald"}
              keyInsight={
                missingRoles.length > 0
                  ? `${missingRoles.length} role${missingRoles.length > 1 ? "s" : ""} below minimum (${missingRoles.map((r) => r.role).join(", ")}).`
                  : "All mandatory role minimums are satisfied."
              }
              teamImpact={
                remainingMandatorySlots > 0
                  ? `${formatShortIndianRupee(avgPerSlot, unit)} average budget per remaining slot across ${remainingMandatorySlots} open spots.`
                  : `Safe to target marquee upgrades with ${formatShortIndianRupee(purseRemaining, unit)} remaining.`
              }
              suggestedAction={
                missingRoles.length > 0
                  ? `Prioritize ${missingRoles[0].role} targets while keeping ${formatShortIndianRupee(maxSingleBidSafe, unit)} max single-bid ceiling.`
                  : "Use remaining purse selectively on high-impact bench depth."
              }
            />

            {/* Role-wise Requirements */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-slate-50 flex items-center gap-2">
                  <Users className="w-4 h-4 text-cyan-400" />
                  <span>{displaySportName} Role Requirements</span>
                </h3>
                <span className="text-xs text-slate-400">
                  {missingRoles.length === 0 ? "All roles met" : `${missingRoles.length} missing`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {adaptiveBlueprintRules.map((rule) => {
                  const rolePlayers = myRoster.filter(
                    (p) => !p.isNonPlayingMember && playerMatchesCricketCapabilityOrRole(p, rule.role, sportName)
                  );
                  const isMet = rolePlayers.length >= rule.min;
                  const neededCount = Math.max(0, rule.min - rolePlayers.length);

                  return (
                    <div
                      key={rule.role}
                      className="rounded-xl bg-[#17233B] border border-slate-400/15 p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-sm text-slate-50 truncate">{rule.role}</span>
                          <span className="text-[11px] font-mono text-slate-400">
                            ({rolePlayers.length}/{rule.min})
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border shrink-0 ${
                            isMet
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {isMet ? "Secured" : `${neededCount} Needed`}
                        </span>
                      </div>

                      {rolePlayers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {rolePlayers.map((player) => (
                            <span
                              key={player.id}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0B1220]/80 border border-slate-400/15 text-[11px] text-slate-200"
                            >
                              <span className="font-medium uppercase">{player.name}</span>
                              <span className="font-mono text-emerald-400">
                                {formatShortIndianRupee(player.soldPrice || player.retainedPrice || player.basePrice || 0, unit)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-400/10">
                        <span className="text-[11px] text-slate-400 truncate">
                          Target {rule.min}{rule.max > rule.min ? `–${rule.max}` : ""} players
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRoleFilter(rule.role.toLowerCase());
                            setTab("targets");
                          }}
                          className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <span>Browse</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Compact Visual Budget Allocation Component */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-cyan-400" />
                  <h3 className="font-display font-bold text-base text-slate-50">
                    40 / 40 / 20 Purse Allocation Guide
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-400">
                  Cap: {formatShortIndianRupee(totalPurse, unit)}
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-[#0B1220] border border-slate-400/15">
                <div style={{ width: "40%" }} className="h-full bg-amber-400" title="Star Targets: 40%" />
                <div style={{ width: "40%" }} className="h-full bg-cyan-400" title="Starting Squad: 40%" />
                <div style={{ width: "20%" }} className="h-full bg-emerald-400" title="Reserve Buffer: 20%" />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-[#17233B] border border-slate-400/10 p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">40% Stars</p>
                  <p className="font-mono font-bold text-slate-50 mt-0.5">{formatShortIndianRupee(purseAnchorStars, unit)}</p>
                </div>
                <div className="rounded-lg bg-[#17233B] border border-slate-400/10 p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">40% Core</p>
                  <p className="font-mono font-bold text-slate-50 mt-0.5">{formatShortIndianRupee(purseCoreXI, unit)}</p>
                </div>
                <div className="rounded-lg bg-[#17233B] border border-slate-400/10 p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">20% Reserve</p>
                  <p className="font-mono font-bold text-slate-50 mt-0.5">{formatShortIndianRupee(purseValueBench, unit)}</p>
                </div>
              </div>
            </div>
          </motion.div>
          );
        })()}

        {/* ══════════════ TAB 1: TOURNAMENT POOL STATS & SCARCITY ══════════════ */}
        {tab === "scarcity" && (() => {
          const criticalAlerts = scarcityAlerts.filter((a) => a.isCritical || a.availableCount === 0);
          const topScarcity = criticalAlerts[0] ?? scarcityAlerts[0] ?? null;

          return (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-4 max-w-4xl mx-auto"
          >
            {/* Compact Pool Summary Header */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-4 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
                  <BarChart3 className="w-5 h-5 text-cyan-400" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Available Pool</p>
                  <p className="font-display font-bold text-2xl text-slate-50 leading-none tabular-nums mt-0.5">
                    {availablePlayers.length} <span className="text-sm font-normal text-slate-400">Players · {teamsCount} Teams</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab("targets")}
                className="py-2 px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <span>Open Shortlist</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* One Concise AI Tournament Insight */}
            <AiInsightCard
              accent={topScarcity ? "amber" : "emerald"}
              keyInsight={
                topScarcity
                  ? `${topScarcity.role}: ${topScarcity.availableCount === 0 ? "depleted" : `only ${topScarcity.availableCount} available`} across ${teamsCount} teams.`
                  : `Balanced pool with ${availablePlayers.length} players available across ${teamsCount} teams.`
              }
              teamImpact={
                topScarcity
                  ? `${criticalAlerts.length > 1 ? `${criticalAlerts.length} roles face supply pressure` : `${topScarcity.role} bidding may spike early`}; you still have ${remainingMandatorySlots} slots to fill.`
                  : `Supply covers all ${remainingMandatorySlots} remaining mandatory slots without acute role bottlenecks.`
              }
              suggestedAction={
                topScarcity
                  ? `Shortlist backup ${topScarcity.role} options now and set a strict walk-away price.`
                  : "Shortlist value picks in Target Shortlist to lock in early bargains."
              }
            />

            {/* High-Demand Roles & Scarcity Insights */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-slate-50">
                  Role Supply &amp; Capability Intelligence
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#17233B] text-slate-300 border border-slate-400/15">
                  {scarcityAlerts.length > 0 ? `${scarcityAlerts.length} Alerts` : "Balanced"}
                </span>
              </div>

              {cricketPoolIntel && (
                <div className="rounded-xl bg-[#17233B]/80 border border-slate-400/15 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-200 uppercase tracking-wider">
                      Primary Role vs Confirmed Capability Supply
                    </span>
                    <span className="text-slate-400 font-mono">
                      Unique Pool: {cricketPoolIntel.uniqueAvailablePoolCount}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      cricketPoolIntel.capabilitySupply.batting,
                      cricketPoolIntel.capabilitySupply.bowling,
                      cricketPoolIntel.capabilitySupply.wicketkeeping,
                    ].map((cap) => (
                      <div
                        key={cap.capability}
                        className="rounded-lg bg-[#0B1220]/70 border border-slate-400/15 p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-100">{cap.label}</span>
                          <span className="text-xs font-mono font-bold text-cyan-300">
                            {cap.confirmedYes} confirmed
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {cap.primaryRoleCount} Primary Role · +{cap.additionalOutsidePrimary} outside primary
                          {cap.unknown > 0 ? ` · ${cap.unknown} unknown` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {scarcityAlerts.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {scarcityAlerts.map((alert, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl p-3 border bg-[#17233B] border-slate-400/15 flex flex-col justify-between gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-50">{alert.role}</span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                            alert.availableCount === 0
                              ? "bg-red-500/15 text-red-300 border-red-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {alert.availableCount === 0 ? "Depleted" : "High Demand"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-snug">{alert.message}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-[#17233B] border border-slate-400/15 p-3.5 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-100">Pool supply is balanced</p>
                    <p className="text-xs text-slate-400">Adequate availability across all required squad roles.</p>
                  </div>
                </div>
              )}
            </div>

            {/* Expandable Macro Economics & Price Tiers */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPoolDetails((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#17233B]/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    League Economics & Base Price Tiers
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${showPoolDetails ? "rotate-180" : ""}`}
                />
              </button>

              {showPoolDetails && (
                <div className="p-4 pt-0 space-y-3 border-t border-slate-400/15">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3">
                    <div className="rounded-xl bg-[#17233B] border border-slate-400/10 p-3 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Available</p>
                      <p className="font-display font-bold text-lg text-cyan-300 tabular-nums mt-0.5">{availablePlayers.length}</p>
                    </div>
                    <div className="rounded-xl bg-[#17233B] border border-slate-400/10 p-3 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Franchises</p>
                      <p className="font-display font-bold text-lg text-slate-50 tabular-nums mt-0.5">{teamsCount}</p>
                    </div>
                    <div className="rounded-xl bg-[#17233B] border border-slate-400/10 p-3 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">League Purse</p>
                      <p className="font-display font-bold text-lg text-emerald-400 tabular-nums mt-0.5">
                        {formatShortIndianRupee(totalLeaguePurse, unit)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#17233B] border border-slate-400/10 p-3 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Open Slots</p>
                      <p className="font-display font-bold text-lg text-slate-50 tabular-nums mt-0.5">{totalSlotsRemaining}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-[#17233B] p-2.5 border border-slate-400/10">
                      <span className="text-[10px] font-bold text-amber-300 uppercase">Marquee (≥ 1L)</span>
                      <p className="font-mono font-bold text-slate-50 mt-0.5">{priceTiers.tierHigh}</p>
                    </div>
                    <div className="rounded-lg bg-[#17233B] p-2.5 border border-slate-400/10">
                      <span className="text-[10px] font-bold text-cyan-300 uppercase">Core (25K–1L)</span>
                      <p className="font-mono font-bold text-slate-50 mt-0.5">{priceTiers.tierMid}</p>
                    </div>
                    <div className="rounded-lg bg-[#17233B] p-2.5 border border-slate-400/10">
                      <span className="text-[10px] font-bold text-emerald-300 uppercase">Value (&lt; 25K)</span>
                      <p className="font-mono font-bold text-slate-50 mt-0.5">{priceTiers.tierBase}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
          );
        })()}

        {/* ══════════════ TAB 2: TARGET SHORTLIST & BUDGET CALCULATOR ══════════════ */}
        {tab === "targets" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-4 max-w-4xl mx-auto"
          >
            {/* Compact Budget Simulation Strip */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-cyan-400" />
                  <h3 className="font-display font-bold text-base text-slate-50">
                    Shortlist Budget Impact
                  </h3>
                </div>
                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${simulation.status.color}`}>
                  {simulation.status.badge}
                </span>
              </div>

              <div className="grid grid-cols-4 divide-x divide-slate-400/15 bg-[#17233B] rounded-xl border border-slate-400/10 py-2">
                <div className="text-center px-1.5">
                  <p className="font-mono font-bold text-sm sm:text-base text-amber-300">{activeTargetCount}</p>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Targets</p>
                </div>
                <div className="text-center px-1.5">
                  <p className="font-mono font-bold text-sm sm:text-base text-slate-50">
                    {formatShortIndianRupee(simulation.estimatedTargetSpend, unit)}
                  </p>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Est. Base</p>
                </div>
                <div className="text-center px-1.5">
                  <p className={`font-mono font-bold text-sm sm:text-base ${simulation.purseAfterTargets < 0 ? "text-red-400" : "text-emerald-400"}`}>
                    {formatShortIndianRupee(simulation.purseAfterTargets, unit)}
                  </p>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Purse After</p>
                </div>
                <div className="text-center px-1.5">
                  <p className="font-mono font-bold text-sm sm:text-base text-cyan-300">
                    {simulation.unfilledSlotsAfterTargets === 0
                      ? formatShortIndianRupee(simulation.surplusPurse, unit)
                      : formatShortIndianRupee(simulation.remainingPursePerSlot, unit)}
                  </p>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    {simulation.unfilledSlotsAfterTargets === 0 ? "Surplus" : "Per Slot"}
                  </p>
                </div>
              </div>
            </div>

            {/* Target Filter & Search Toolbar */}
            <div className="rounded-2xl bg-[#111A2E]/95 border border-slate-400/15 p-3.5 sm:p-4 space-y-3">
              {/* Search Bar */}
              <div className="relative w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by player name, serial #, city..."
                  className="w-full pl-10 pr-16 py-2 rounded-xl bg-[#17233B] border border-slate-400/15 text-xs sm:text-sm text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-cyan-400 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer px-2 py-0.5 rounded bg-slate-800 border border-slate-400/20"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {[
                  { id: "all", label: "All Players" },
                  { id: "targets", label: `Shortlisted (${activeTargetCount})` },
                  { id: "batter", label: "Batters" },
                  { id: "keeper", label: "Keepers" },
                  { id: "bowler", label: "Bowlers" },
                  { id: "all-rounder", label: "All-Rounders" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRoleFilter(f.id)}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg border whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                      roleFilter === f.id
                        ? "bg-cyan-400 text-slate-950 border-cyan-400"
                        : "bg-[#17233B] text-slate-300 hover:text-white border-slate-400/15"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Compact Players List */}
              <div className="space-y-2 pt-1">
                {filteredPlayers.length === 0 ? (
                  <div className="py-8 text-center text-xs sm:text-sm text-slate-400">
                    No players found matching current filters.
                  </div>
                ) : (
                  filteredPlayers.map((player) => {
                    const targeted = isTarget(player.id);
                    const isDetailOpen = expandedPlayerId === player.id;

                    return (
                      <div
                        key={player.id}
                        className={`rounded-xl border px-3 py-2.5 transition-all ${
                          targeted
                            ? "bg-amber-500/10 border-amber-500/35"
                            : "bg-[#17233B] border-slate-400/15"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => setExpandedPlayerId(isDetailOpen ? null : player.id)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <PlayerAvatar
                              name={player.name ?? "Player"}
                              photoUrl={(player as any).photoUrl}
                              className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/10"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="font-display font-bold text-sm text-slate-50 uppercase truncate">
                                  {player.name}
                                </p>
                                {targeted && (
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                                    Shortlisted
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 flex-wrap">
                                <span className="truncate">{player.role || "Player"}</span>
                                {(player as any).canKeep === true && !/keeper|wk|wicket/i.test(player.role || "") && (
                                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                    + WK
                                  </span>
                                )}
                                <span>·</span>
                                <span className="text-emerald-400 font-mono font-semibold shrink-0">
                                  {formatIndianRupee(player.basePrice || minBasePrice, unit)}
                                </span>
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <PlayerHistoryToggleButton
                              tournamentId={tournamentId}
                              playerId={player.id}
                              isExpanded={expandedHistoryPlayerId === player.id}
                              onToggle={() => toggleExpandHistory(player.id)}
                              features={tournament?.features}
                            />

                            <button
                              type="button"
                              onClick={() => toggleTarget(player.id)}
                              className={`p-2 rounded-lg border transition-all active:scale-95 cursor-pointer shrink-0 ${
                                targeted
                                  ? "bg-amber-400 text-slate-950 border-amber-400"
                                  : "bg-[#111A2E] text-slate-400 hover:text-white border-slate-400/20"
                              }`}
                              title={
                                targeted
                                  ? "Remove from target shortlist"
                                  : "Add to target shortlist"
                              }
                            >
                              <Star className={`w-4 h-4 ${targeted ? "fill-slate-950" : ""}`} />
                            </button>
                          </div>
                        </div>

                        {isDetailOpen && (
                          <div className="mt-2.5 pt-2.5 border-t border-slate-400/15 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                            <span>Lot #{(player as any).serialNo || player.id}</span>
                            {player.city && <span>City: {player.city}</span>}
                            {(player as any).battingStyle && <span>Bat: {(player as any).battingStyle}</span>}
                            {(player as any).bowlingStyle && <span>Bowl: {(player as any).bowlingStyle}</span>}
                          </div>
                        )}

                        {expandedHistoryPlayerId === player.id && (
                          <div className="mt-2 pt-2 border-t border-slate-400/15">
                            <OwnerPlayerAuctionHistory
                              tournamentId={tournamentId}
                              playerId={player.id}
                              unit={unit}
                              features={tournament?.features}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* ── Footer ── */}
      <div className="p-3 sm:p-3.5 bg-[#0B1220]/95 border-t border-slate-400/15 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="hidden sm:inline">Private Strategy Desk · Only visible to your device</span>
          <span className="sm:hidden">Private Strategy Desk</span>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="py-2 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs sm:text-sm transition-all active:scale-[0.98] flex items-center gap-2 cursor-pointer"
        >
          <span>{returnLabel || "Return to Live Auction"}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
