import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import {
  Gavel,
  Timer,
  Users,
  Trophy,
  History,
  Search,
  CheckCircle2,
  XCircle,
  Pause,
  AlertCircle,
  ChevronRight,
  TrendingUp,
  Radio,
  Eye,
  Shield,
  Clock,
  Sparkles,
  User,
  X,
  Award,
  Feather,
  Swords,
  Target,
  Flame,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { usePolledJson } from "@/lib/api/use-polled-json";
import { cn } from "@/lib/utils";
import { cldUrl } from "@/lib/cloudinary";
import {
  formatAuctionAmount,
  formatShortAuctionAmount,
  normalizeAuctionUnit,
  type AuctionUnit,
} from "@/lib/format";
import {
  AnimatedNumberDisplay,
  BroadcastSignalBars,
  HammerTimerRing,
  PlayerAvatar,
  fanPublicAsset,
} from "./broadcast-primitives";
import { useFanNavigation } from "./fan-navigation-context";
import { AuctionSponsorsView } from "./auction-sponsors-view";
import { parseSponsorLogos } from "@workspace/api-base/sponsor-priority";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export interface AuctionFanRendererProps {
  tournamentId: number;
  sponsorLogos?: string | null;
  tournamentName?: string;
}

export interface AuctionPlayer {
  id?: number;
  serialNo?: number;
  name?: string;
  role?: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  specialization?: string | null;
  photoUrl?: string | null;
  basePrice?: number | null;
  jerseyNumber?: string | null;
  playerTag?: string | null;
  specifications?: Array<{ groupName: string; value: string }>;
  city?: string | null;
  age?: number | null;
}

export interface PurseRow {
  teamId: number;
  teamName: string;
  shortCode?: string;
  color?: string | null;
  logoUrl?: string | null;
  originalPurse?: number;
  boosterTotal?: number;
  effectiveCapacity?: number;
  purse?: number;
  purseUsed?: number;
  purseRemaining?: number;
  playersBought?: number;
  retainedCount?: number;
  slotsRequired?: number;
  maxAllowedBid?: number;
  topPlayerName?: string | null;
  topPlayerAmount?: number | null;
}

export interface AuctionOutcome {
  type: "sold" | "unsold" | "deferred";
  playerId: number | null;
  playerName: string;
  photoUrl?: string | null;
  teamId?: number | null;
  teamName?: string | null;
  teamShortCode?: string | null;
  teamColor?: string | null;
  teamLogoUrl?: string | null;
  amount?: number | null;
  basePrice?: number | null;
  role?: string | null;
  city?: string | null;
  age?: number | null;
}

export interface AuctionSnapshot {
  status?: string;
  auctionUnit?: string | null;
  revision?: number;
  currentPlayer?: AuctionPlayer | null;
  currentBid?: number | null;
  currentBidTeamId?: number | null;
  currentBidTeamName?: string | null;
  currentBidTeamColor?: string | null;
  currentBidTeamLogoUrl?: string | null;
  bidIncrement?: number;
  timerSeconds?: number;
  bidTimerSeconds?: number;
  timerEndsAt?: string | null;
  pausedTimeRemaining?: number | null;
  soldPlayersCount?: number;
  unsoldPlayersCount?: number;
  remainingPlayersCount?: number;
  lastAction?: string | null;
  outcome?: AuctionOutcome | null;
  lastSoldPlayer?: {
    id: number;
    name: string;
    role?: string | null;
    photoUrl?: string | null;
    soldToTeamId?: number;
    soldToTeamName?: string | null;
    soldToTeamColor?: string | null;
    soldAmount?: number;
  } | null;
  displayCountdown?: {
    type: string;
    endsAt: string;
    message: string | null;
  } | null;
  teamPurses?: PurseRow[];
}

export interface TournamentPlayer {
  id: number;
  serialNo?: number;
  name: string;
  role: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  specialization?: string | null;
  photoUrl: string | null;
  basePrice: number | null;
  soldPrice: number | null;
  retainedPrice: number | null;
  status: "available" | "sold" | "unsold" | "retained" | "withdrawn" | string;
  teamId: number | null;
  jerseyNumber?: string | null;
  playerTag?: string | null;
  specifications?: Array<{ groupName: string; value: string }>;
  city?: string | null;
  age?: number | null;
}

function formatUnitAmount(value: number | null | undefined, unit: AuctionUnit): string {
  if (value == null || Number.isNaN(value)) return "—";
  return formatShortAuctionAmount(value, unit);
}

function formatUnitAmountFull(value: number | null | undefined, unit: AuctionUnit): string {
  if (value == null || Number.isNaN(value)) return "—";
  return formatAuctionAmount(value, unit);
}

function statusLabel(status: string | undefined): string {
  if (status === "active") return "Live Auction";
  if (status === "paused") return "Paused";
  if (status === "completed") return "Completed";
  if (!status || status === "idle") return "Waiting";
  return status;
}

function useSecondsLeft(endsAt: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - now;
  return Math.max(0, Math.ceil(ms / 1000));
}

/**
 * Electrifying Hammer Drop Outcome Result Banner
 * Renders bold SOLD / UNSOLD notification card with player portrait, buyer badge, and winning bid.
 */
export function OutcomeResultCard({
  outcome,
  teamShortCode,
  auctionUnit: auctionUnitProp,
  onDismiss,
  autoCloseMs,
}: {
  outcome: AuctionOutcome;
  teamShortCode?: string | null;
  auctionUnit?: AuctionUnit;
  onDismiss?: () => void;
  autoCloseMs?: number;
}) {
  const nav = useFanNavigation();
  const unit = normalizeAuctionUnit(auctionUnitProp ?? nav.auctionUnit);
  const inr = (v: number | null | undefined) => formatUnitAmount(v, unit);
  const inrFull = (v: number | null | undefined) => formatUnitAmountFull(v, unit);
  const prefersReduced = useReducedMotion();
  const isSold = outcome.type === "sold";
  const isDeferred = outcome.type === "deferred";
  const accent = isSold
    ? outcome.teamColor || "#22c55e"
    : isDeferred
    ? "#f59e0b"
    : "#ef4444";
  const verdictLabel = isSold ? "SOLD" : isDeferred ? "DEFERRED" : "UNSOLD";
  const eyebrowLabel = isSold
    ? "Hammer Down · Lot Concluded"
    : isDeferred
    ? "Lot Deferred · Returning Later"
    : "Hammer Down · Returning to Pool";

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={prefersReduced ? undefined : { opacity: 0, scale: 0.97, y: -6 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-3xl border-2 p-4 sm:p-6 shadow-2xl transition-all duration-300 bg-white text-slate-900 dark:bg-slate-950 dark:text-white"
      style={{
        borderColor: accent,
        boxShadow: `0 0 36px ${accent}2b`,
      }}
      data-testid="auction-outcome-card"
    >
      <img
        src={fanPublicAsset("assets/branding/auction-stage-backdrop.jpg")}
        alt=""
        aria-hidden="true"
        className="pointer-events-none hidden dark:block absolute inset-0 h-full w-full object-cover opacity-20"
      />
      {/* Background glow watermark */}
      <div
        className="pointer-events-none absolute -top-12 -right-12 h-64 w-64 rounded-full blur-3xl opacity-15"
        style={{ backgroundColor: accent }}
      />

      <div className="relative flex flex-col md:flex-row items-center gap-4 sm:gap-6">
        {/* Unobstructed Player Portrait + Docked Bottom Verdict Plaque */}
        <div className="relative shrink-0 pb-3">
          <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl">
            <PlayerAvatar
              src={outcome.photoUrl ? cldUrl(outcome.photoUrl, "soldCard") : null}
              name={outcome.playerName}
              accentColor={accent}
              grayscale={!isSold && !isDeferred}
              className="h-24 w-24 sm:h-36 sm:w-36 rounded-2xl sm:rounded-3xl border-4 shadow-xl"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/60 to-transparent" />
          </div>

          <motion.div
            initial={prefersReduced ? false : { scale: 1.25, y: 6, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 22, delay: 0.08 }}
            className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10 pointer-events-none whitespace-nowrap"
          >
            <span
              className={cn(
                "inline-flex items-center gap-1.5 font-display font-black text-xs sm:text-base px-3 py-0.5 sm:px-3.5 sm:py-1 rounded-full border-2 shadow-xl tracking-widest uppercase",
                isSold
                  ? "bg-emerald-600 text-white border-emerald-200/80 shadow-emerald-500/40"
                  : isDeferred
                  ? "bg-amber-500 text-slate-950 border-amber-200/90 shadow-amber-500/40"
                  : "bg-rose-600 text-white border-rose-200/80 shadow-rose-500/40"
              )}
            >
              {isSold && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
              {!isSold && !isDeferred && <XCircle className="h-3.5 w-3.5 shrink-0" />}
              {isDeferred && <Clock className="h-3.5 w-3.5 shrink-0" />}
              <span>{verdictLabel}</span>
            </span>
          </motion.div>
        </div>

        {/* Info Column */}
        <div className="flex-1 min-w-0 text-center md:text-left space-y-2">
          <div
            className="inline-flex items-center gap-2 rounded-full px-3 py-0.5 text-[11px] font-black uppercase tracking-widest"
            style={{
              backgroundColor: `${accent}20`,
              color: accent,
              border: `1px solid ${accent}40`,
            }}
          >
            <Gavel className="h-3 w-3" />
            <span>{eyebrowLabel}</span>
          </div>

          <h2 className="font-display font-black text-xl sm:text-3xl text-slate-900 dark:text-white tracking-tight leading-tight break-words">
            {outcome.playerName}
          </h2>

          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            {outcome.role && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300 font-semibold capitalize">
                {outcome.role}
              </span>
            )}
            {outcome.basePrice && outcome.basePrice > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Base: {inr(outcome.basePrice)}
              </span>
            )}
          </div>

          {isSold ? (
            <div className="pt-1 flex flex-col sm:flex-row items-center gap-3 sm:gap-5 justify-center md:justify-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Winning Bid</p>
                <p className="font-display font-black text-2xl sm:text-4xl leading-none text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {inrFull(outcome.amount ?? 0)}
                </p>
              </div>

              {outcome.teamName && (
                <div
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl border"
                  style={{
                    backgroundColor: `${accent}15`,
                    borderColor: `${accent}50`,
                  }}
                >
                  {outcome.teamLogoUrl ? (
                    <img
                      src={cldUrl(outcome.teamLogoUrl, "teamLogo")}
                      alt=""
                      className="h-7 w-7 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span
                      className="h-7 px-1.5 min-w-[28px] rounded-full flex items-center justify-center text-[10px] font-black text-white shrink-0"
                      style={{ background: accent }}
                    >
                      {teamShortCode || outcome.teamShortCode || outcome.teamName.slice(0, 3).toUpperCase()}
                    </span>
                  )}
                  <div className="text-left min-w-0">
                    <p className="text-[9px] uppercase font-bold text-slate-500 dark:text-slate-400">Acquired By</p>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">{outcome.teamName}</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-rose-200/90 font-medium">
              {isDeferred
                ? "Temporarily deferred; returns later in this auction session."
                : "No winning bids placed. Returns to the pool for re-auction."}
            </p>
          )}
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close outcome banner"
            className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-900 dark:bg-white/10 dark:text-slate-400 dark:hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Auto-clear broadcast stinger bar */}
      {autoCloseMs && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-200/60 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full animate-outcome-timer"
            style={{ backgroundColor: accent }}
          />
        </div>
      )}
    </motion.div>
  );
}

/**
 * Interactive Team Squad Sheet Modal
 * Displays complete purchased player roster, total purse spent, and squad capacity.
 */
export function TeamSquadDialog({
  isOpen,
  onClose,
  team,
  squad,
  allTeams,
  onSelectTeam,
  auctionUnit: auctionUnitProp,
}: {
  isOpen: boolean;
  onClose: () => void;
  team: PurseRow | null;
  squad: TournamentPlayer[];
  allTeams: PurseRow[];
  onSelectTeam: (teamId: number) => void;
  auctionUnit?: AuctionUnit;
}) {
  const nav = useFanNavigation();
  const unit = normalizeAuctionUnit(auctionUnitProp ?? nav.auctionUnit);
  const inr = (v: number | null | undefined) => formatUnitAmount(v, unit);
  if (!team) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl bg-white text-slate-900 border-slate-200 dark:bg-slate-950 dark:text-white dark:border-slate-800 p-0 overflow-hidden rounded-3xl shadow-2xl">
        {/* Header */}
        <DialogHeader className="p-5 sm:p-6 pr-12 sm:pr-14 border-b border-slate-200 bg-slate-50/90 dark:border-white/10 dark:bg-gradient-to-r dark:from-slate-900 dark:to-slate-950">
          <div className="flex items-center gap-3">
            {team.logoUrl ? (
              <img
                src={cldUrl(team.logoUrl, "teamLogo")}
                alt=""
                className="h-12 w-12 rounded-2xl object-cover border border-slate-200 dark:border-white/20"
              />
            ) : (
              <div
                className="h-12 w-12 rounded-2xl flex items-center justify-center font-display font-black text-sm text-white"
                style={{ background: team.color || "#f59e0b" }}
              >
                {team.shortCode || team.teamName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-tight break-words text-left">
                {team.teamName}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 text-left">
                Official Auction Roster · {squad.length} {squad.length === 1 ? "Player" : "Players"} Acquired
              </DialogDescription>
            </div>
          </div>

          {/* Quick Team Switching Tabs (Wrapped so zero pills clip at edge) */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {allTeams.map((t) => (
              <button
                key={t.teamId}
                type="button"
                onClick={() => onSelectTeam(t.teamId)}
                className={cn(
                  "flex items-center gap-1.5 shrink-0 px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer",
                  t.teamId === team.teamId
                    ? "bg-amber-500 text-slate-950 font-black shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200/80 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10 dark:border-transparent"
                )}
              >
                <span className="h-2 w-2 rounded-full shrink-0" style={{ background: t.color || "#f59e0b" }} />
                <span>{t.shortCode || t.teamName}</span>
                <span className="text-[10px] opacity-75">({t.playersBought ?? 0})</span>
              </button>
            ))}
          </div>
        </DialogHeader>

        {/* Stats Row */}
        <div className="grid grid-cols-3 gap-2 p-4 bg-slate-50/60 dark:bg-white/[0.02] border-b border-slate-200 dark:border-white/10 text-center">
          <div className="rounded-xl bg-white border border-slate-200/80 dark:border-transparent dark:bg-white/[0.03] p-2.5 shadow-xs">
            <p className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Purse Left</p>
            <p className="font-display font-black text-base text-amber-600 dark:text-amber-400">{inr(team.purseRemaining)}</p>
          </div>
          <div className="rounded-xl bg-white border border-slate-200/80 dark:border-transparent dark:bg-white/[0.03] p-2.5 shadow-xs">
            <p className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Purse Spent</p>
            <p className="font-display font-black text-base text-slate-800 dark:text-slate-200">{inr(team.purseUsed)}</p>
          </div>
          <div className="rounded-xl bg-white border border-slate-200/80 dark:border-transparent dark:bg-white/[0.03] p-2.5 shadow-xs">
            <p className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Max Bid Left</p>
            <p className="font-display font-black text-base text-emerald-600 dark:text-emerald-400">{inr(team.maxAllowedBid)}</p>
          </div>
        </div>

        {/* Squad List */}
        <div className="max-h-[50vh] overflow-y-auto p-4 sm:p-6 space-y-2.5">
          {squad.length > 0 ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {squad.map((player) => (
                <div
                  key={player.id}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs transition hover:border-amber-500/40 hover:bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20 dark:hover:bg-white/[0.05]"
                >
                  <PlayerAvatar
                    src={player.photoUrl ? cldUrl(player.photoUrl, "thumbnail") : null}
                    name={player.name}
                    jerseyNumber={player.jerseyNumber}
                    accentColor={team.color}
                    size="md"
                    className="h-11 w-11"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <p className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words">{player.name}</p>
                      {player.playerTag && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                          {player.playerTag}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{player.role || "Squad Member"}</p>
                    <p className="text-xs font-black text-amber-600 dark:text-amber-400 mt-0.5">
                      {inr(player.soldPrice || player.retainedPrice || player.basePrice)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-sm">
              <User className="h-10 w-10 mx-auto text-slate-400 dark:text-slate-600 mb-2" />
              <p className="font-semibold text-slate-800 dark:text-slate-300">No players acquired yet</p>
              <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
                Winning bids from the auction floor will automatically appear here.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AuctionFanRenderer({ tournamentId, sponsorLogos, tournamentName }: AuctionFanRendererProps) {
  const nav = useFanNavigation();
  // 1. Polled fallback / initial snapshot
  const { data: polledData, error, loading } = usePolledJson<AuctionSnapshot>(
    tournamentId > 0 ? `/api/tournaments/${tournamentId}/auction` : null,
    3000,
  );

  // 2. Real-time authoritative state (merges polled data + SSE live updates)
  const [liveData, setLiveData] = useState<AuctionSnapshot | null>(null);
  const [isSseConnected, setIsSseConnected] = useState(false);

  // 3. Tournament player pool for squads
  const [players, setPlayers] = useState<TournamentPlayer[]>([]);

  // 4. Active view tab & UI states (synced with FanNavigationContext in Auction-Only mode)
  const [localView, setLocalView] = useState<"floor" | "purses" | "squads" | "sponsors">("floor");
  const activeView = nav.isAuctionOnly ? nav.activeAuctionView : localView;
  const setActiveView = useCallback(
    (view: "floor" | "purses" | "squads" | "sponsors") => {
      if (nav.isAuctionOnly) {
        nav.onAuctionViewChange(view);
      } else {
        setLocalView(view);
      }
    },
    [nav]
  );
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
  const [expandedPurseIds, setExpandedPurseIds] = useState<Record<number, boolean>>({});
  const [dismissedOutcomeKey, setDismissedOutcomeKey] = useState<string | null>(null);
  const [autoExpiredOutcomeKey, setAutoExpiredOutcomeKey] = useState<string | null>(null);
  const [bidDelta, setBidDelta] = useState<{ key: number; amount: number } | null>(null);
  const prevBidRef = useRef<{ playerId?: number | null; bid?: number | null }>({});
  const prefersReduced = useReducedMotion();

  // 5. Squad sheet dialog state
  const [squadModalTeamId, setSquadModalTeamId] = useState<number | null>(null);

  // Clear stale state immediately when switching tournaments
  useEffect(() => {
    setLiveData(null);
    setPlayers([]);
    setBidDelta(null);
    setDismissedOutcomeKey(null);
    setAutoExpiredOutcomeKey(null);
    prevBidRef.current = {};
  }, [tournamentId]);

  // Keep liveData synced with polled fallback when newer or when public visibility is gated
  useEffect(() => {
    if (polledData) {
      if ((polledData as any).publicVisibilityGated) {
        setLiveData(polledData);
        setBidDelta(null);
        prevBidRef.current = {};
        return;
      }
      setLiveData((prev) => {
        if (!prev || (prev as any).publicVisibilityGated) return polledData;
        if ((polledData.revision ?? 0) >= (prev.revision ?? 0)) {
          return { ...prev, ...polledData };
        }
        return prev;
      });
    }
  }, [polledData]);

  // Fetch auction snapshot directly when needed
  const fetchAuctionState = useCallback(async () => {
    if (!tournamentId || tournamentId <= 0) return;
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/auction`);
      if (res.ok) {
        const json = await res.json();
        setLiveData((prev) => ({ ...(prev || {}), ...json }));
      }
    } catch {
      // ignore
    }
  }, [tournamentId]);

  // Fetch full tournament player pool for squad rosters and completed lots
  const fetchPlayers = useCallback(async () => {
    if (!tournamentId || tournamentId <= 0) return;
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/players`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json)) {
          setPlayers(json);
        }
      }
    } catch {
      // ignore fetch errors
    }
  }, [tournamentId]);

  useEffect(() => {
    fetchPlayers();
  }, [fetchPlayers]);

  // Real-time SSE Connection to /api/tournaments/:tournamentId/auction/events (skip when concluded)
  useEffect(() => {
    if (!tournamentId || tournamentId <= 0 || nav.isCompleted) return;

    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/tournaments/${tournamentId}/auction/events`);

      es.onopen = () => {
        setIsSseConnected(true);
      };

      es.onmessage = (event) => {
        try {
          if (!event.data || event.data.trim() === ": heartbeat" || event.data.trim() === ": connected") {
            return;
          }
          const payload = JSON.parse(event.data);

          if (payload?.type === "auction_state" && payload?.state) {
            if (payload.state.publicVisibilityGated) {
              setLiveData(payload.state);
              setBidDelta(null);
              prevBidRef.current = {};
            } else {
              setLiveData((prev) => ({
                ...((prev && !(prev as any).publicVisibilityGated) ? prev : {}),
                ...payload.state,
                revision: payload.version ?? payload.state?.revision ?? prev?.revision,
              }));
            }
            fetchPlayers();
          } else if (payload?.type === "bid") {
            setLiveData((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                currentBid: payload.currentBid ?? payload.amount ?? prev.currentBid,
                currentBidTeamId: payload.currentBidTeamId ?? payload.teamId ?? prev.currentBidTeamId,
                currentBidTeamName: payload.currentBidTeamName ?? payload.teamName ?? prev.currentBidTeamName,
                currentBidTeamColor: payload.currentBidTeamColor ?? payload.teamColor ?? prev.currentBidTeamColor,
                currentBidTeamLogoUrl: payload.currentBidTeamLogoUrl ?? payload.teamLogoUrl ?? prev.currentBidTeamLogoUrl,
              };
            });
          } else if (payload?.type === "cheer_message") {
            window.dispatchEvent(
              new CustomEvent("bidwar_fan_cheer", {
                detail: {
                  id: `cheer-${payload.timestamp || Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                  supporterLabel: payload.supporterLabel || "FAN SUPPORTERS",
                  message: payload.message || "Cheer!",
                  teamId: payload.teamId,
                  teamName: payload.supporterLabel || "Team",
                  teamColor: payload.teamColor,
                  timestamp: payload.timestamp || Date.now(),
                },
              })
            );
          } else if (payload?.type === "sold" || payload?.type === "unsold") {
            fetchAuctionState();
            fetchPlayers();
          }
        } catch {
          // parse error
        }
      };

      es.onerror = () => {
        setIsSseConnected(false);
      };
    } catch {
      setIsSseConnected(false);
    }

    return () => {
      if (es) {
        es.close();
      }
    };
  }, [tournamentId, fetchPlayers, fetchAuctionState, nav.isCompleted]);

  const data = liveData || polledData;
  const auctionUnit = normalizeAuctionUnit(data?.auctionUnit ?? nav.auctionUnit);
  const inr = useCallback((v: number | null | undefined) => formatUnitAmount(v, auctionUnit), [auctionUnit]);
  const inrFull = useCallback((v: number | null | undefined) => formatUnitAmountFull(v, auctionUnit), [auctionUnit]);
  const secondsLeft = useSecondsLeft(data?.timerEndsAt);
  const isCompleted = data?.status === "completed" || Boolean(nav.isCompleted);
  const live = !isCompleted && data?.status === "active";
  const isPaused = !isCompleted && data?.status === "paused";
  const currentPlayer = data?.currentPlayer;

  // Lock document vertical scroll on mobile when live/idle Floor view is active
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncScrollLock = () => {
      const isMobile = window.innerWidth < 640;
      const shouldLock = isMobile && activeView === "floor" && !isCompleted;
      document.documentElement.style.overflowY = shouldLock ? "hidden" : "";
      document.body.style.overflowY = shouldLock ? "hidden" : "";
    };
    syncScrollLock();
    window.addEventListener("resize", syncScrollLock);
    return () => {
      window.removeEventListener("resize", syncScrollLock);
      document.documentElement.style.overflowY = "";
      document.body.style.overflowY = "";
    };
  }, [activeView, isCompleted]);

  // Track bid jump deltas for shockwave & floating +Bid animation
  useEffect(() => {
    const pid = currentPlayer?.id ?? null;
    const bid = data?.currentBid ?? null;
    const prev = prevBidRef.current;
    if (pid && bid != null && prev.playerId === pid && prev.bid != null && bid > prev.bid) {
      setBidDelta({ key: Date.now(), amount: bid - prev.bid });
    } else if (pid !== prev.playerId) {
      setBidDelta(null);
    }
    prevBidRef.current = { playerId: pid, bid };
  }, [currentPlayer?.id, data?.currentBid]);

  // Auto-expire SOLD / UNSOLD / DEFERRED stinger after 5.2s so stale UNSOLD never stays stuck forever
  const outcomeKey = data?.outcome
    ? `${data.outcome.playerId ?? "x"}-${data.outcome.type}-${data.outcome.amount ?? 0}`
    : null;

  useEffect(() => {
    if (!outcomeKey) return;
    setAutoExpiredOutcomeKey(null);
    const t = window.setTimeout(() => {
      setAutoExpiredOutcomeKey(outcomeKey);
    }, 5200);
    return () => window.clearTimeout(t);
  }, [outcomeKey]);

  const isOutcomeVisible =
    Boolean(data?.outcome) &&
    outcomeKey !== dismissedOutcomeKey &&
    outcomeKey !== autoExpiredOutcomeKey;
  const activeOutcome = isOutcomeVisible ? data?.outcome ?? null : null;
  const collapsedOutcome =
    !isOutcomeVisible && data?.outcome ? data.outcome : null;

  // Breakdown & Progress derivation (Reconciled across Sold / Retained / Unsold)
  const boughtOnlyCount = players.length > 0
    ? players.filter((p) => p.status === "sold").length
    : (data?.soldPlayersCount ?? 0);
  const retainedCount = players.filter((p) => p.status === "retained").length;
  const soldCount = players.length > 0
    ? boughtOnlyCount + retainedCount
    : (data?.soldPlayersCount ?? 0);
  const unsoldCount = players.length > 0
    ? players.filter((p) => p.status === "unsold").length
    : (data?.unsoldPlayersCount ?? 0);
  const remainingCount = players.length > 0
    ? players.filter((p) => p.status === "available").length
    : (data?.remainingPlayersCount ?? 0);
  const totalLots = soldCount + unsoldCount + remainingCount || players.length;
  const completedLots = soldCount + unsoldCount;
  const progressPercent =
    totalLots > 0 ? Math.min(100, Math.round((completedLots / totalLots) * 100)) : 0;

  // Team lookup map
  const teamPurses = data?.teamPurses || [];
  const teamMap = useMemo(() => {
    const map = new Map<number, PurseRow>();
    for (const t of teamPurses) {
      map.set(t.teamId, t);
    }
    return map;
  }, [teamPurses]);

  // Highest remaining purse team (for live intermission excitement)
  const richestPurseTeam = useMemo(() => {
    if (teamPurses.length === 0) return null;
    return [...teamPurses].sort(
      (a, b) => (b.purseRemaining ?? 0) - (a.purseRemaining ?? 0)
    )[0];
  }, [teamPurses]);

  // Top roles still waiting in the available pool
  const poolRoleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of players) {
      if (p.status === "available" && p.role) {
        const key = p.role.trim();
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [players]);

  // Team-wise purchased players list
  const teamPurchasedPlayers = useMemo(() => {
    const map = new Map<number, TournamentPlayer[]>();
    for (const p of players) {
      if ((p.status === "sold" || p.status === "retained") && p.teamId != null) {
        const list = map.get(p.teamId) || [];
        list.push(p);
        map.set(p.teamId, list);
      }
    }
    return map;
  }, [players]);

  // Top Buys Leaderboard for Completed Summary & Analytics
  const topBuys = useMemo(() => {
    return players
      .filter((p) => (p.status === "sold" || p.status === "retained") && p.soldPrice && p.soldPrice > 0)
      .sort((a, b) => (b.soldPrice ?? 0) - (a.soldPrice ?? 0))
      .slice(0, 6);
  }, [players]);

  // Total money spent across all teams
  const totalMoneySpent = useMemo(() => {
    return teamPurses.reduce((acc, t) => acc + (t.purseUsed ?? 0), 0);
  }, [teamPurses]);

  // Auto-select first team when entering Squads view from top/bottom nav
  useEffect(() => {
    if (activeView === "squads" && !selectedTeamId && teamPurses[0]) {
      setSelectedTeamId(teamPurses[0].teamId);
    }
  }, [activeView, selectedTeamId, teamPurses]);

  // Publish live auction counts to UnifiedModuleNav / MobileFanBottomNav
  const setNavAuctionCounts = nav.setAuctionCounts;
  const sponsorsCount = useMemo(() => parseSponsorLogos(sponsorLogos).length, [sponsorLogos]);
  useEffect(() => {
    setNavAuctionCounts?.({
      teamsCount: teamPurses.length,
      sponsorsCount,
      isLive: live,
    });
  }, [teamPurses.length, sponsorsCount, live, setNavAuctionCounts]);

  // Selected team squad for inspector view
  const currentSelectedTeam = selectedTeamId ? teamMap.get(selectedTeamId) : null;
  const currentSelectedSquad = selectedTeamId ? teamPurchasedPlayers.get(selectedTeamId) || [] : [];

  // Squad modal target team & players
  const modalTargetTeam = squadModalTeamId ? teamMap.get(squadModalTeamId) ?? null : null;
  const modalTargetSquad = squadModalTeamId ? teamPurchasedPlayers.get(squadModalTeamId) || [] : [];

  if (!tournamentId || tournamentId <= 0) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center dark:border-white/10 dark:bg-[#131B2E]">
        <AlertCircle className="mx-auto h-10 w-10 text-amber-500 mb-3" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Auction Unavailable</h3>
        <p className="mt-1 text-sm text-slate-500">The auction module for this tournament is not configured or offline.</p>
      </div>
    );
  }

  if (loading && !data && players.length === 0) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center dark:border-white/10 dark:bg-[#131B2E]">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-amber-500 border-t-transparent mb-4" />
        <h3 className="text-base font-bold text-slate-900 dark:text-white">Connecting to the Live Auction Floor…</h3>
        <p className="mt-1 text-xs text-slate-500">Retrieving official team purses and player lots</p>
      </div>
    );
  }

  if (error && !data && players.length === 0) {
    return (
      <div className="rounded-3xl border border-red-500/20 bg-red-500/5 p-8 text-center text-sm text-red-600 dark:text-red-400">
        <AlertCircle className="mx-auto h-8 w-8 mb-2" />
        <p className="font-semibold">{error}</p>
        <button
          onClick={() => {
            fetchAuctionState();
            fetchPlayers();
          }}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 transition"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "w-full flex flex-col gap-3 sm:gap-5",
        activeView === "floor" && !isCompleted && "flex-1 min-h-0 overflow-hidden sm:overflow-visible"
      )}
      data-testid="auction-fan-renderer"
    >

      {/* ── Sub-Navigation Bar (In Hybrid mode shows tabs; in Auction-Only floor hides extra row) ── */}
      {(!nav.isAuctionOnly || activeView !== "floor") && (
      <div
        className={cn(
          "flex flex-col sm:flex-row sm:items-center gap-2.5",
          nav.isAuctionOnly
            ? "justify-end"
            : "justify-between border-b border-slate-200 pb-3 dark:border-white/10"
        )}
      >
        {!nav.isAuctionOnly && (
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-white/[0.04] max-w-full">
          <button
            type="button"
            onClick={() => setActiveView("floor")}
            className={cn(
              "shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeView === "floor"
                ? "bg-slate-900 text-white shadow-sm dark:bg-amber-500 dark:text-slate-950 font-black"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Gavel className="h-3.5 w-3.5 shrink-0" />
            <span>{isCompleted ? "Summary" : "Auction Floor"}</span>
            {live && <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveView("purses")}
            className={cn(
              "shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeView === "purses"
                ? "bg-slate-900 text-white shadow-sm dark:bg-amber-500 dark:text-slate-950 font-black"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>Purses ({teamPurses.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!selectedTeamId && teamPurses[0]) {
                setSelectedTeamId(teamPurses[0].teamId);
              }
              setActiveView("squads");
            }}
            className={cn(
              "shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeView === "squads"
                ? "bg-slate-900 text-white shadow-sm dark:bg-amber-500 dark:text-slate-950 font-black"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Shield className="h-3.5 w-3.5 shrink-0" />
            <span>Squads</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView("sponsors")}
            className={cn(
              "shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeView === "sponsors"
                ? "bg-slate-900 text-white shadow-sm dark:bg-amber-500 dark:text-slate-950 font-black"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Award className="h-3.5 w-3.5 shrink-0" />
            <span>Sponsors{sponsorsCount > 0 ? ` (${sponsorsCount})` : ""}</span>
          </button>
        </div>
        )}

        {/* Status Indicator (Suppress "LIVE SYNC" when tournament is completed) */}
        <div className="flex items-center gap-2 shrink-0">
          {!isCompleted ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase",
                isSseConnected
                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25"
                  : "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-400"
              )}
            >
              <Radio className={cn("h-3 w-3", isSseConnected && "text-emerald-500 animate-pulse")} />
              {isSseConnected ? "Live Sync Active" : "Polled Sync"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase bg-slate-200/80 text-slate-700 border border-slate-300/60 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/10">
              <CheckCircle2 className="h-3 w-3 text-emerald-500" />
              Official Archive
            </span>
          )}

          <span
            className={cn(
              "rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider",
              live
                ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 animate-pulse"
                : isPaused
                ? "bg-amber-500 text-slate-950 font-black"
                : isCompleted
                ? "bg-emerald-600 text-white"
                : "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300"
            )}
          >
            {isCompleted ? "Concluded" : statusLabel(data?.status)}
          </span>
        </div>
      </div>
      )}

      {/* ── Main Auction Floor View ───────────────────────────────────── */}
      {activeView === "floor" && (
        <div
          className={cn(
            "flex flex-col gap-2 sm:gap-4",
            !isCompleted &&
              "flex-1 min-h-0 justify-between overflow-hidden sm:overflow-visible"
          )}
        >
          {/* HAMMER DROP OUTCOME BANNER (5s Broadcast Stinger -> Auto-Collapses) */}
          <AnimatePresence mode="wait">
            {activeOutcome && (
              <OutcomeResultCard
                key={outcomeKey || "outcome"}
                outcome={activeOutcome}
                teamShortCode={activeOutcome.teamId ? teamMap.get(activeOutcome.teamId)?.shortCode : undefined}
                auctionUnit={auctionUnit}
                autoCloseMs={5200}
                onDismiss={() => {
                  if (outcomeKey) {
                    setDismissedOutcomeKey(outcomeKey);
                  }
                }}
              />
            )}
          </AnimatePresence>

          {/* Compact Collapsed Outcome Pill (after 5s stinger settles) */}
          {collapsedOutcome && !currentPlayer && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/90 px-3.5 py-2 text-xs shadow-xs dark:border-white/10 dark:bg-[#11192B]">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider",
                    collapsedOutcome.type === "sold"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : collapsedOutcome.type === "deferred"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  )}
                >
                  {collapsedOutcome.type.toUpperCase()}
                </span>
                <span className="font-bold text-slate-800 dark:text-white leading-snug break-words">
                  Last Hammer: {collapsedOutcome.playerName}
                </span>
                {collapsedOutcome.type === "sold" && collapsedOutcome.amount ? (
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {inr(collapsedOutcome.amount)}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDismissedOutcomeKey(null);
                  setAutoExpiredOutcomeKey(null);
                }}
                className="shrink-0 text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Replay
              </button>
            </div>
          )}

          {/* PAUSED BANNER */}
          {isPaused && (
            <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/15 p-4 text-amber-900 dark:text-amber-200">
              <Pause className="h-6 w-6 text-amber-500 shrink-0" />
              <div>
                <p className="font-bold text-sm">Auction Floor Paused</p>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  The auctioneer has temporarily paused bidding. All current lots and purse balances are preserved.
                  {data?.pausedTimeRemaining ? ` Resumes in approximately ${data.pausedTimeRemaining}s.` : ""}
                </p>
              </div>
            </div>
          )}

          {/* DISPLAY COUNTDOWN / INTERMISSION BANNER */}
          {data?.displayCountdown && (
            <div className="flex items-center justify-between rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-sky-900 dark:text-sky-200">
              <div className="flex items-center gap-2.5">
                <Clock className="h-5 w-5 text-sky-500" />
                <div>
                  <p className="text-xs uppercase font-bold text-sky-600 dark:text-sky-400">Scheduled Break</p>
                  <p className="font-bold text-sm">{data.displayCountdown.message || "Intermission in Progress"}</p>
                </div>
              </div>
              <div className="rounded-xl bg-sky-500/20 px-3 py-1 font-mono text-sm font-black text-sky-700 dark:text-sky-300">
                Resuming Shortly
              </div>
            </div>
          )}

          {/* COMPLETED DASHBOARD */}
          {isCompleted && (
            <section className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-[#0A111F] p-6 text-white shadow-xl sm:p-8">
              <img
                src={fanPublicAsset("assets/branding/auction-stage-backdrop.jpg")}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-28"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-950/50 via-[#0A111F]/85 to-[#070B14]/95" />
              <div className="relative z-10">
              <div className="flex items-center gap-3 mb-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Trophy className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-black text-white sm:text-3xl">Auction Concluded</h2>
                  <p className="text-xs text-emerald-300/80">All scheduled player lots have been finalized.</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-8">
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Spent</p>
                  <p className="mt-1 font-display text-2xl font-black text-amber-400">{inr(totalMoneySpent)}</p>
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Players Sold</p>
                  <p className="mt-1 font-display text-2xl font-black text-emerald-400">{soldCount}</p>
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Unsold Lots</p>
                  <p className="mt-1 font-display text-2xl font-black text-slate-400">{unsoldCount}</p>
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Teams</p>
                  <p className="mt-1 font-display text-2xl font-black text-sky-400">{teamPurses.length}</p>
                </div>
              </div>

              {/* Top Buys Podium */}
              {topBuys.length > 0 && (
                <div>
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-amber-400 uppercase tracking-wider">
                    <Sparkles className="h-4 w-4" /> Top Buys of the Auction
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {topBuys.map((p, idx) => {
                      const buyerTeam = p.teamId ? teamMap.get(p.teamId) : null;
                      return (
                        <div
                          key={p.id}
                          className="flex items-center gap-3 rounded-2xl bg-white/[0.03] border border-white/10 p-3"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-xs font-black text-amber-300">
                            #{idx + 1}
                          </span>
                          <PlayerAvatar
                            src={p.photoUrl ? cldUrl(p.photoUrl, "thumbnail") : null}
                            name={p.name}
                            jerseyNumber={p.jerseyNumber}
                            accentColor={buyerTeam?.color}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-white leading-snug break-words">{p.name}</p>
                            <p className="text-[11px] text-slate-400 leading-snug break-words">
                              {buyerTeam ? buyerTeam.teamName : p.role || "Player"}
                            </p>
                            <p className="text-xs font-black text-amber-400">{inr(p.soldPrice)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              </div>
            </section>
          )}

          {/* ── CURRENT PLAYER LOT (IPL-GRADE ZERO-SCROLL BROADCAST STAGE) ── */}
          {currentPlayer ? (
            <AnimatePresence mode="wait">
              <motion.section
                key={currentPlayer.id || currentPlayer.serialNo || "lot"}
                initial={prefersReduced ? false : { opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, x: -18 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-3.5 sm:p-6 shadow-xl transition-all dark:border-white/10 dark:bg-[#0B1222]"
                style={
                  data?.currentBidTeamColor
                    ? { boxShadow: `0 8px 40px ${data.currentBidTeamColor}20` }
                    : undefined
                }
              >
                {/* Atmospheric Gala Auction Stage Backdrop */}
                <img
                  src={fanPublicAsset("assets/branding/auction-stage-backdrop.jpg")}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.04] dark:opacity-[0.22]"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/75 via-white/85 to-white/95 dark:from-[#0B1222]/75 dark:via-[#0B1222]/85 dark:to-[#0B1222]/96" />

                {/* Dynamic Team-Color Floodlight Top Beam */}
                <div
                  className="relative z-10 -mx-3.5 sm:-mx-6 -mt-3.5 sm:-mt-6 mb-3 h-1 transition-colors duration-300"
                  style={{
                    background: data?.currentBidTeamColor
                      ? `linear-gradient(90deg, transparent, ${data.currentBidTeamColor}, transparent)`
                      : "linear-gradient(90deg, transparent, #f59e0b, transparent)",
                  }}
                />

                {/* Merged Compact Broadcast Stage Header (Zero wasted pills above card) */}
                <div className="relative z-10 mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-white/[0.07]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] sm:text-xs font-black uppercase tracking-wider",
                        live
                          ? "bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                          : "bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
                      )}
                    >
                      {live && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />}
                      <Gavel className="h-3 w-3" />
                      <span>Lot #{currentPlayer.serialNo || currentPlayer.id}</span>
                    </span>
                    {!isCompleted && (
                      <span className="hidden xs:inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Radio className={cn("h-3 w-3", isSseConnected ? "text-emerald-500" : "text-slate-400")} />
                        {isSseConnected ? "Live Sync" : "Sync"}
                      </span>
                    )}
                  </div>

                  {secondsLeft != null && live ? (
                    <HammerTimerRing
                      secondsLeft={secondsLeft}
                      maxSeconds={data?.bidTimerSeconds || data?.timerSeconds || 30}
                    />
                  ) : (
                    <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {statusLabel(data?.status)}
                    </span>
                  )}
                </div>

                <div className="relative z-10 grid gap-3.5 sm:gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-stretch">
                  {/* Left: Compact Horizontal Player Broadcast Card (fits cleanly on 390px mobile) */}
                  <div className="flex items-center sm:items-start gap-3.5 sm:gap-5">
                    {/* Spotlight Player Portrait */}
                    <div className="relative shrink-0">
                      <div
                        className="pointer-events-none absolute -inset-1.5 rounded-3xl opacity-35 blur-md transition-colors duration-500"
                        style={{ backgroundColor: data?.currentBidTeamColor || "#f59e0b" }}
                      />
                      <PlayerAvatar
                        src={currentPlayer.photoUrl ? cldUrl(currentPlayer.photoUrl, "soldCard") : null}
                        name={currentPlayer.name}
                        jerseyNumber={currentPlayer.jerseyNumber}
                        accentColor={data?.currentBidTeamColor}
                        size="lg"
                        className="relative z-10 h-24 w-24 sm:h-40 sm:w-40 rounded-2xl sm:rounded-3xl border-2 border-amber-500/50 shadow-lg"
                      />

                      {currentPlayer.jerseyNumber && currentPlayer.photoUrl && (
                        <span className="absolute -bottom-1 -right-1 sm:bottom-2 sm:right-2 z-20 rounded-lg bg-slate-950/95 px-1.5 py-0.5 text-[10px] sm:text-xs font-mono font-black text-amber-400 border border-white/15 shadow">
                          #{currentPlayer.jerseyNumber}
                        </span>
                      )}
                    </div>

                    {/* Player Identity & Specs */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        {currentPlayer.playerTag && (
                          <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                            {currentPlayer.playerTag.replace("_", " ")}
                          </span>
                        )}
                        {currentPlayer.city && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
                            📍 {currentPlayer.city}
                          </span>
                        )}
                      </div>

                      <h2 className="font-display text-xl sm:text-3xl font-black text-slate-900 dark:text-white leading-tight break-words uppercase tracking-tight">
                        {currentPlayer.name || "Next Player"}
                      </h2>

                      {currentPlayer.role && (
                        <p className="text-xs sm:text-sm font-bold capitalize text-amber-600 dark:text-amber-400">
                          {currentPlayer.role}
                        </p>
                      )}

                      {/* Compact Sport-Aware Specs Strip (Vector Icons, Zero Emojis) */}
                      <div className="mt-1.5 sm:mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                        {currentPlayer.battingStyle && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-white/[0.06] dark:text-slate-300">
                            {(nav.sport || "").toLowerCase() === "badminton" ? (
                              <Feather className="h-3 w-3 text-sky-500 shrink-0" />
                            ) : (
                              <Swords className="h-3 w-3 text-amber-500 shrink-0" />
                            )}
                            <span>{currentPlayer.battingStyle}</span>
                          </span>
                        )}
                        {currentPlayer.bowlingStyle && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-white/[0.06] dark:text-slate-300">
                            <Target className="h-3 w-3 text-emerald-500 shrink-0" />
                            <span>{currentPlayer.bowlingStyle}</span>
                          </span>
                        )}
                        {currentPlayer.specialization && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-white/[0.06] dark:text-slate-300">
                            <Award className="h-3 w-3 text-amber-500 shrink-0" />
                            <span>{currentPlayer.specialization}</span>
                          </span>
                        )}
                      </div>

                      <div className="mt-2 sm:mt-3.5 border-t border-slate-100 pt-2 dark:border-white/5 flex items-center justify-between text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>Base: <strong className="text-slate-900 dark:text-white font-bold">{inr(currentPlayer.basePrice)}</strong></span>
                        {(data?.bidIncrement ?? 0) > 0 && (
                          <span>Step: <strong className="text-amber-600 dark:text-amber-400 font-bold">+{inr(data?.bidIncrement)}</strong></span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: High-Drama Broadcast Bid Console (Fits above fold on Mobile!) */}
                  <div
                    key={bidDelta?.key || "bid-box"}
                    className={cn(
                      "relative overflow-hidden flex flex-col justify-between rounded-2xl sm:rounded-3xl p-4 sm:p-5 border transition-all duration-300",
                      "bg-slate-50 text-slate-900 dark:bg-black/60 dark:text-white shadow-inner",
                      bidDelta && "animate-bid-shockwave"
                    )}
                    style={{
                      borderColor: data?.currentBidTeamColor
                        ? `${data.currentBidTeamColor}70`
                        : undefined,
                    }}
                  >
                    {data?.currentBidTeamColor && (
                      <div
                        className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full opacity-20 blur-2xl transition-colors duration-500"
                        style={{ backgroundColor: data.currentBidTeamColor }}
                      />
                    )}

                    <div className="relative z-10">
                      <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                        <span>Current Hammer Bid</span>
                        <div className="flex items-center gap-1.5">
                          <AnimatePresence>
                            {bidDelta && (
                              <motion.span
                                key={bidDelta.key}
                                initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.9 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -8 }}
                                className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow"
                              >
                                +{inr(bidDelta.amount)}
                              </motion.span>
                            )}
                          </AnimatePresence>
                          {data?.currentBidTeamName && (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Leading
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-1 sm:mt-2 font-display text-3xl sm:text-5xl font-black text-amber-600 dark:text-amber-400 tracking-tight leading-none">
                        <AnimatedNumberDisplay value={inrFull(data?.currentBid || currentPlayer.basePrice)} />
                      </div>

                      {/* Leading Bidder Showcase */}
                      {data?.currentBidTeamName ? (
                        <motion.div
                          key={data.currentBidTeamId || data.currentBidTeamName}
                          initial={prefersReduced ? false : { opacity: 0.6, scale: 0.98 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.2 }}
                          className="mt-3 flex items-center gap-2.5 rounded-2xl bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 p-2.5 shadow-xs"
                        >
                          {data.currentBidTeamLogoUrl ? (
                            <img
                              src={cldUrl(data.currentBidTeamLogoUrl, "teamLogo")}
                              alt={data.currentBidTeamName}
                              className="h-8 w-8 sm:h-9 sm:w-9 rounded-full object-cover border border-slate-200 dark:border-white/20 shrink-0"
                            />
                          ) : (
                            <span
                              className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
                              style={{ background: data.currentBidTeamColor || "#f59e0b" }}
                            >
                              {data.currentBidTeamName.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[9px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">High Bidder</p>
                            <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-snug break-words uppercase">
                              {data.currentBidTeamName}
                            </p>
                          </div>
                        </motion.div>
                      ) : (
                        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] sm:text-xs font-semibold text-amber-800 dark:text-amber-200">
                          <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping shrink-0" />
                          <span>Open on the floor — awaiting first bid</span>
                        </div>
                      )}
                    </div>

                    {/* Live Multiplier Telemetry inside Console (No duplicate counts!) */}
                    <div className="mt-3 border-t border-slate-200/80 dark:border-white/10 pt-2 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {currentPlayer.basePrice &&
                      (data?.currentBid ?? 0) > currentPlayer.basePrice ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                          <Flame className="h-3 w-3 text-amber-500" />
                          {(
                            (data?.currentBid ?? currentPlayer.basePrice) /
                            currentPlayer.basePrice
                          ).toFixed(1)}
                          × {auctionUnit === "points" ? "Base Value" : "Base Price"}
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-600 dark:text-slate-400">
                          Opening Base Value
                        </span>
                      )}
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        Base {inr(currentPlayer.basePrice)}
                      </span>
                    </div>
                  </div>
                </div>
              </motion.section>
            </AnimatePresence>
          ) : !isCompleted && !activeOutcome ? (
            /* ── BETWEEN LOTS / WAITING FOR ACTIVATION STAGE ─────────────── */
            <motion.section
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="relative flex-1 sm:flex-none flex flex-col items-center justify-center overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-8 text-center shadow-sm dark:border-white/10 dark:bg-[#0B1222]"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-amber-600 dark:bg-white/[0.06] dark:text-amber-400">
                <Gavel className="h-6 w-6" />
              </div>

              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">
                {live && <BroadcastSignalBars color="amber" className="h-2.5" />}
                <span>
                  {(data as any)?.publicVisibilityGated
                    ? "Standing By"
                    : live
                      ? "Next Lot Incoming"
                      : isPaused
                        ? "Auction Paused"
                        : "Floor Standing By"}
                </span>
              </div>

              <h3 className="mt-2 font-display text-lg sm:text-2xl font-black uppercase tracking-tight text-slate-900 dark:text-white">
                {(data as any)?.publicVisibilityGated
                  ? "Waiting for Official Activation"
                  : live
                    ? "Auctioneer Preparing Next Lot"
                    : isPaused
                      ? "Auction Temporarily Paused"
                      : "Auction Will Appear Here Once Live"}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                {(data as any)?.publicVisibilityGated
                  ? "Live bidding and player lots will appear here as soon as the tournament is officially activated."
                  : live
                    ? "The next player enters the spotlight momentarily."
                    : "Stay tuned — live bids and player lots update automatically."}
              </p>
            </motion.section>
          ) : null}

          {/* ── MINIMAL COMPACT AUCTION PROGRESS STRIP (Only when officially active/paused with real counts) ── */}
          {!isCompleted && !(data as any)?.publicVisibilityGated && totalLots > 0 && (
            <section
              aria-label="Auction progress"
              className="shrink-0 rounded-2xl border border-slate-200/90 bg-white pl-3.5 pr-16 sm:pr-3.5 py-2.5 shadow-2xs dark:border-white/10 dark:bg-[#0D1526]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span className="text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  Progress · {completedLots}/{totalLots}
                </span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">Sold {soldCount}</span>
                  <span className="text-rose-600 dark:text-rose-400">Unsold {unsoldCount}</span>
                  <span className="text-slate-600 dark:text-slate-300">Left {remainingCount}</span>
                </div>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.08] flex">
                <div
                  style={{ width: `${(soldCount / totalLots) * 100}%` }}
                  className="h-full bg-emerald-500 transition-all duration-500"
                />
                <div
                  style={{ width: `${(unsoldCount / totalLots) * 100}%` }}
                  className="h-full bg-rose-500 transition-all duration-500"
                />
              </div>
            </section>
          )}
        </div>
      )}

      {/* ── VIEW 2: TEAM PURSES DETAILED BREAKDOWN ────────────────────── */}
      {activeView === "purses" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-amber-500" />
              Official Team Purses & Spending
            </h3>
            <span className="text-xs text-slate-400">Total Teams: {teamPurses.length}</span>
          </div>

          {teamPurses.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#131B2E]">
              {isCompleted
                ? "No franchise purses were recorded in this concluded auction archive."
                : "Franchise purses will appear once teams are configured for this auction."}
            </div>
          ) : (
          <div
            className={cn(
              "grid gap-4",
              teamPurses.length === 1
                ? "grid-cols-1"
                : teamPurses.length === 2
                ? "grid-cols-1 sm:grid-cols-2"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
            )}
          >
            {teamPurses.map((team) => {
              const boughtCount = team.playersBought ?? 0;
              const totalBudget = team.effectiveCapacity || team.purse || team.originalPurse || 1;
              const used = team.purseUsed ?? 0;
              const remaining = Math.max(0, team.purseRemaining ?? (totalBudget - used));
              const remainingPercent = Math.max(0, Math.min(100, Math.round((remaining / totalBudget) * 100)));
              const hasBooster = Boolean(team.boosterTotal && team.boosterTotal > 0);
              const isExhausted = remaining <= 0;
              const fuelBarColor = isExhausted
                ? "bg-slate-400 dark:bg-slate-600"
                : remainingPercent < 15
                ? "bg-rose-500"
                : remainingPercent < 40
                ? "bg-amber-500"
                : "bg-emerald-500";

              const isExpanded = Boolean(expandedPurseIds[team.teamId]);

              return (
                <div
                  key={team.teamId}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-300 dark:border-white/10 dark:bg-[#11192B]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {team.logoUrl ? (
                        <img
                          src={cldUrl(team.logoUrl, "teamLogo")}
                          alt={team.teamName}
                          className="h-10 w-10 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0 bg-white"
                        />
                      ) : (
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white"
                          style={{ background: team.color || "#f59e0b" }}
                        >
                          {team.shortCode || team.teamName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-snug truncate">
                          {team.teamName}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {boughtCount} {boughtCount === 1 ? "Player" : "Players"}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Remaining</p>
                      <div className="flex items-center justify-end gap-1.5">
                        {isExhausted && (
                          <span className="rounded bg-slate-200 dark:bg-white/10 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-600 dark:text-slate-300">
                            Out
                          </span>
                        )}
                        <span
                          className={cn(
                            "font-display text-lg font-black tabular-nums",
                            isExhausted
                              ? "text-slate-400 dark:text-slate-500"
                              : remainingPercent < 15
                              ? "text-rose-500"
                              : "text-amber-600 dark:text-amber-400"
                          )}
                        >
                          {inr(remaining)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Slim usage bar */}
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                    <div
                      style={{ width: `${remainingPercent}%` }}
                      className={cn("h-full rounded-full transition-all duration-500", fuelBarColor)}
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPurseIds((prev) => ({ ...prev, [team.teamId]: !prev[team.teamId] }))
                      }
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      {isExpanded ? "Hide details" : "Details"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSquadModalTeamId(team.teamId)}
                      className="text-xs font-bold text-amber-600 hover:text-amber-700 dark:text-amber-400 cursor-pointer"
                    >
                      Squad ({boughtCount}) →
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2.5 text-xs dark:border-white/5">
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Spent</span>
                        <span className="font-semibold tabular-nums">{inr(used)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Total Budget</span>
                        <span className="font-semibold tabular-nums">
                          {inr(totalBudget)}
                          {hasBooster ? " (incl. booster)" : ""}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Max Allowed Bid</span>
                        <span className="font-semibold tabular-nums">{inr(team.maxAllowedBid)}</span>
                      </div>
                      {team.topPlayerName && (
                        <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                          <span className="truncate">Top Buy ({team.topPlayerName})</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                            {inr(team.topPlayerAmount)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}
        </section>
      )}

      {/* ── VIEW 3: TEAM-WISE PURCHASED PLAYERS (SQUADS) ────────────── */}
      {activeView === "squads" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Shield className="h-5 w-5 text-amber-500" />
                Team Roster & Squad Inspector
              </h3>
              <p className="text-xs text-slate-400">Select any team to view their purchased players</p>
            </div>

            {/* Team selector pills */}
            <div className="flex flex-wrap gap-1.5">
              {teamPurses.map((t) => (
                <button
                  key={t.teamId}
                  type="button"
                  onClick={() => setSelectedTeamId(t.teamId)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold transition cursor-pointer",
                    selectedTeamId === t.teamId
                      ? "bg-amber-500 text-slate-950 font-black shadow-md"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/10"
                  )}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: t.color || "#f59e0b" }} />
                  <span>{t.shortCode || t.teamName}</span>
                  <span className="text-[10px] opacity-75">({t.playersBought ?? 0})</span>
                </button>
              ))}
            </div>
          </div>

          {currentSelectedTeam ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#131B2E]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/5">
                <div className="flex items-center gap-3">
                  {currentSelectedTeam.logoUrl ? (
                    <img
                      src={cldUrl(currentSelectedTeam.logoUrl, "teamLogo")}
                      alt={currentSelectedTeam.teamName}
                      className="h-10 w-10 rounded-xl object-cover bg-white border border-slate-200 dark:border-white/10"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white"
                      style={{ background: currentSelectedTeam.color || "#f59e0b" }}
                    >
                      {currentSelectedTeam.shortCode || currentSelectedTeam.teamName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h4 className="font-display font-black text-base sm:text-lg text-slate-900 dark:text-white">
                      {currentSelectedTeam.teamName}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {currentSelectedSquad.length} {currentSelectedSquad.length === 1 ? "Player" : "Players"} · Purse Left: {inr(currentSelectedTeam.purseRemaining)}
                    </p>
                  </div>
                </div>
              </div>

              {currentSelectedSquad.length > 0 ? (
                <div
                  className={cn(
                    "grid gap-3",
                    currentSelectedSquad.length === 1
                      ? "grid-cols-1"
                      : currentSelectedSquad.length === 2
                      ? "grid-cols-1 sm:grid-cols-2"
                      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                  )}
                >
                  {currentSelectedSquad.map((player) => (
                    <div
                      key={player.id}
                      className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 dark:border-white/5 dark:bg-white/[0.02]"
                    >
                      <PlayerAvatar
                        src={player.photoUrl ? cldUrl(player.photoUrl, "thumbnail") : null}
                        name={player.name}
                        jerseyNumber={player.jerseyNumber}
                        accentColor={currentSelectedTeam.color}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <p className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words">{player.name}</p>
                          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            {player.status === "retained" ? "Retained" : "Bought"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 capitalize">{player.role || "Squad Player"}</p>
                        <p className="text-xs font-black text-amber-600 dark:text-amber-400 mt-0.5">
                          {inr(player.soldPrice || player.retainedPrice || player.basePrice)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500">
                  This team has not acquired any players under the hammer yet.
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#131B2E]">
              {teamPurses.length === 0
                ? isCompleted
                  ? "No franchise rosters were recorded in this concluded auction archive."
                  : "Franchise rosters will appear once teams join the auction."
                : "Please choose a team above to view their squad details."}
            </div>
          )}
        </section>
      )}

      {/* ── VIEW 4: SPONSORS DIRECTORY ────────────────────────────────── */}
      {activeView === "sponsors" && (
        <AuctionSponsorsView
          sponsorLogos={sponsorLogos}
          tournamentName={tournamentName}
        />
      )}

      {/* ── INTERACTIVE SQUAD SHEET DIALOG ────────────────────────────── */}
      <TeamSquadDialog
        isOpen={squadModalTeamId != null}
        onClose={() => setSquadModalTeamId(null)}
        team={modalTargetTeam}
        squad={modalTargetSquad}
        allTeams={teamPurses}
        onSelectTeam={(teamId) => setSquadModalTeamId(teamId)}
        auctionUnit={auctionUnit}
      />
    </div>
  );
}

export default AuctionFanRenderer;
