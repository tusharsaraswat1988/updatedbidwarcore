import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { useRoute, useLocation, Link } from "wouter";

const FortuneWheelModal = lazy(() =>
  import("@/components/fortune-wheel-modal").then((m) => ({ default: m.FortuneWheelModal }))
);
import {
  useGetAuctionState,
  useGetTeamPurses,
  useListTeams,
  useListPlayers,
  useListBids,
  useListCategories,
  useStartAuction,
  usePauseAuction,
  useNextPlayer,
  usePlaceBid,
  useSellPlayer,
  useManualSell,
  useMarkUnsold,
  useReAuctionPlayer,
  useReAuctionAllUnsold,
  useConcludeAuction,
  useStartTimer,
  useStopTimer,
  useSetDisplayOverlay,
  useSetDisplayPlayerFilter,
  useSetCategoryFilter,
  useDeferPlayer,
  useSetBreakTimer,
  useSyncFortuneWheel,
  useUpdateAuctionSettings,
  getGetAuctionStateQueryKey,
  getGetTeamPursesQueryKey,
  getListBidsQueryKey,
  getListTeamsQueryKey,
  getListPlayersQueryKey,
  getListCategoriesQueryKey,
  useGetTournament,
  getGetTournamentQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useAuctionConnectionState } from "@/hooks/use-auction-connection-state";
import { DisplayConnectionBanner } from "@/components/display/display-connection-banner";
import { useMutationSync } from "@/hooks/use-mutation-sync";
import { useOperatorSessionLock } from "@/hooks/use-operator-session-lock";
import { AuctionObsBroadcastTools } from "@/components/auction/auction-obs-broadcast-tools";
import { parsePrizePlatePresets } from "@workspace/platform-core";
import { useSetPresentationContext } from "@/hooks/use-presentation-context";
import {
  parsePresentationContext,
  presentationContextLabel,
  type PresentationContextKind,
} from "@/lib/presentation-context";
import { sseAwareRefetchInterval } from "@/lib/sse-polling";
import { useTimerExpired } from "@/hooks/use-timer-expired";
import { ServerCountdown } from "@/components/server-countdown";
import { OperatorLayout } from "@/components/operator-layout";
import { LocalOperatorPinBar } from "@/components/local-operator-pin-bar";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  PrepareReAuctionDialog,
  SinglePlayerReAuctionDialog,
  type ReAuctionTargetPlayer,
} from "@/components/auction/re-auction-dialogs";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play, Pause, SkipForward, CheckCircle, XCircle,
  Shuffle, User, Trophy, Clock, Gavel, RotateCcw, AlertTriangle,
  Settings2, Timer, LayoutGrid, Tag, X, Search,
  Hourglass, Monitor, Users, Crown, ShieldAlert,
  PanelRightClose, PanelRightOpen, Tv2, Clapperboard,
  Coffee, PlusCircle, ChevronDown, Volume2, VolumeX, Info,
  Smartphone, Sparkles,
} from "lucide-react";
import { formatIndianRupee, formatShortIndianRupee } from "@/lib/format";
import { usePlayerAuctionHistory } from "@/components/player-auction-history";
import { isLiveAuctionHistoryEnabled } from "@workspace/platform-core";
import { cldUrl } from "@/lib/cloudinary";
import { useAuctionUnit } from "@/hooks/use-auction-unit";
import { useBranding } from "@/hooks/use-branding";
import { broadcastPlayerLoadReveal } from "@/lib/auction-reveal-broadcast";
import { getRevealDurations } from "@/components/display/random-player-reveal";
import { getBrandLogoSrc, getBrandWordmarkSrc } from "@/lib/brand-assets";
import { IndianAmountHint } from "@/components/ui/indian-amount-hint";
import {
  computeManualSellSuggestions,
  computeNextBidAmount,
  isValidAuctionBidStep,
  resolveActiveBidTiers,
} from "@workspace/api-base/auction-bid";
import { BID_ACK_TIMEOUT_MS, logBidLifecycle } from "@workspace/api-base/auction-bid-sync";
import {
  tournamentToReadinessInput,
  validateAuctionReadiness,
  type AuctionReadinessCheckId,
  type AuctionReadinessIssue,
} from "@workspace/api-base/auction-readiness";
import {
  MAX_AUCTION_TIMER_SECONDS,
  MIN_AUCTION_TIMER_SECONDS,
  parseOperatorTimerSeconds,
} from "@workspace/api-base/auction-timer";
import { getServerNowMs } from "@/lib/server-clock";
import { isAuctionLicenseActive, isTeamEligibleForTrialAuction } from "@workspace/api-base";
import { getTagTheme, TAG_PULSE_ANIMATION } from "@/lib/tag-theme";
import { readinessFixPath } from "@/lib/settings-navigation";
import { PurseBoosterDialog } from "@/components/purse-booster-dialog";
import { AuditReasonField } from "@/components/audit-reason-field";
import { useToast } from "@/hooks/use-toast";


function playerMatchesSearch(
  player: { id: number; serialNo?: number; name: string },
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  if (player.name.toLowerCase().includes(query)) return true;

  if (/^\d+$/.test(query) && String(player.serialNo ?? player.id) === query) return true;

  return false;
}

// ─── Countdown clock (live) ───────────────────────────────────────────────────

function CountdownClock({ endsAt, className }: { endsAt: string; className?: string }) {
  const [display, setDisplay] = useState(() => {
    const ms = Math.max(0, new Date(endsAt).getTime() - getServerNowMs());
    const s = Math.ceil(ms / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  });
  useEffect(() => {
    const tick = () => {
      const ms = Math.max(0, new Date(endsAt).getTime() - getServerNowMs());
      const s = Math.ceil(ms / 1000);
      setDisplay(`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`);
    };
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [endsAt]);
  return (
    <span className={className ?? "font-display font-black tabular-nums text-lg leading-none"}>
      {display}
    </span>
  );
}

// ─── Circular timer ring ──────────────────────────────────────────────────────

function CircularTimer({
  endsAt,
  totalSeconds,
  running,
  embedded = false,
}: {
  endsAt?: string | null;
  totalSeconds: number;
  running: boolean;
  embedded?: boolean;
}) {
  const R = embedded ? 32 : 46;
  const circ = 2 * Math.PI * R;
  const size = embedded ? 72 : 112;
  const svgClass = embedded ? "w-[72px] h-[72px]" : "w-28 h-28";
  const cx = embedded ? 36 : 56;

  const [remaining, setRemaining] = useState<number>(() => {
    if (!endsAt || !running) return totalSeconds;
    return Math.max(0, Math.ceil((new Date(endsAt).getTime() - getServerNowMs()) / 1000));
  });

  useEffect(() => {
    if (!running || !endsAt) {
      setRemaining(totalSeconds);
      return;
    }
    const tick = () => {
      const ms = Math.max(0, new Date(endsAt).getTime() - getServerNowMs());
      setRemaining(Math.ceil(ms / 1000));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt, running, totalSeconds]);

  const pct = totalSeconds > 0 ? Math.min(1, remaining / totalSeconds) : 0;
  const dash = pct * circ;
  const urgent = running && remaining <= 10;

  const ring = (
    <div className={`relative shrink-0 ${embedded ? "w-[72px] h-[72px]" : "w-28 h-28"}`}>
      <svg className={`${svgClass} -rotate-90`} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cx} r={R} fill="none" stroke="white" strokeOpacity="0.06" strokeWidth={embedded ? 5 : 7} />
        <circle
          cx={cx} cy={cx} r={R} fill="none"
          stroke={urgent ? "#f87171" : running ? "#facc15" : "#ffffff20"}
          strokeWidth={embedded ? 5 : 7} strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          className="transition-all duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-black tabular-nums leading-none ${embedded ? "text-2xl" : "text-5xl"} ${urgent ? "text-red-400" : running ? "text-white" : "text-white/30"}`}>
          {remaining}
        </span>
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div
        className={`flex items-center gap-2 lg:gap-3 w-full min-w-0 rounded-xl px-2 py-2 lg:px-3 lg:py-2.5 transition-colors ${
          urgent
            ? "bg-red-500/10 border border-red-500/35"
            : running
            ? "bg-yellow-500/10 border border-yellow-500/30"
            : "bg-white/5 border border-white/8"
        }`}
      >
        {/* Scale ring via CSS so narrow mobile bid columns don't clip status text */}
        <div className={`relative shrink-0 w-12 h-12 lg:w-[72px] lg:h-[72px]`}>
          <svg className="w-full h-full -rotate-90" viewBox={`0 0 ${size} ${size}`}>
            <circle cx={cx} cy={cx} r={R} fill="none" stroke="white" strokeOpacity="0.06" strokeWidth={embedded ? 5 : 7} />
            <circle
              cx={cx} cy={cx} r={R} fill="none"
              stroke={urgent ? "#f87171" : running ? "#facc15" : "#ffffff20"}
              strokeWidth={embedded ? 5 : 7} strokeLinecap="round"
              strokeDasharray={`${dash} ${circ}`}
              className="transition-all duration-300"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={`font-black tabular-nums leading-none text-lg lg:text-2xl ${urgent ? "text-red-400" : running ? "text-white" : "text-white/30"}`}>
              {remaining}
            </span>
          </div>
        </div>
        <div className="flex-1 min-w-0 overflow-hidden">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className={`w-2 h-2 rounded-full shrink-0 ${running ? (urgent ? "bg-red-400 animate-ping" : "bg-yellow-400 animate-pulse") : "bg-white/15"}`} />
            <span className={`text-xs lg:text-sm font-bold truncate ${running ? (urgent ? "text-red-300" : "text-yellow-300") : "text-white/40"}`}>
              {running ? (urgent ? "Ending soon" : "Bidding open") : "Timer paused"}
            </span>
          </div>
          <p className="text-[10px] lg:text-xs text-white/35 mt-0.5 truncate">{totalSeconds}s window</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-4 rounded-2xl border border-white/8 bg-card">
      {ring}
      <div className="flex items-center gap-1.5 mt-2">
        <div className={`w-1.5 h-1.5 rounded-full ${running ? (urgent ? "bg-red-400 animate-ping" : "bg-yellow-400 animate-pulse") : "bg-white/15"}`} />
        <span className={`text-sm font-semibold ${running ? (urgent ? "text-red-300" : "text-yellow-300") : "text-white/25"}`}>
          {running ? (urgent ? "Ending soon" : "Bidding open") : "Timer paused"}
        </span>
      </div>
      <p className="text-xs text-white/25 mt-0.5">of {totalSeconds}s window</p>
    </div>
  );
}

export function OperatorPlayerAuctionHistory({
  tournamentId,
  playerId,
  features,
  unit,
}: {
  tournamentId?: number;
  playerId?: number | string | null;
  features?: unknown;
  unit?: any;
}) {
  const numericPlayerId = typeof playerId === "string" ? parseInt(playerId, 10) : playerId;
  const isEnabled = Boolean(
    tournamentId &&
    numericPlayerId &&
    !isNaN(numericPlayerId) &&
    numericPlayerId > 0 &&
    isLiveAuctionHistoryEnabled(features as any)
  );

  const { data: history } = usePlayerAuctionHistory({
    tournamentId: tournamentId ?? 0,
    playerId: numericPlayerId,
    enabled: isEnabled,
  });

  if (!isEnabled || !history?.bestSoldRecord) return null;

  const { bestSoldRecord, lastSoldRecord, hasTop5Badge, isBestTop5 } = history;
  const isTop5 = hasTop5Badge || isBestTop5 || bestSoldRecord.isTop5 || lastSoldRecord?.isTop5;
  const isSameEvent = Boolean(
    bestSoldRecord &&
    lastSoldRecord &&
    (
      (history.records && history.records.length <= 1) ||
      (history.totalSoldAppearances && history.totalSoldAppearances <= 1) ||
      String(bestSoldRecord.tournamentId) === String(lastSoldRecord.tournamentId) ||
      (bestSoldRecord.soldPrice === lastSoldRecord.soldPrice && bestSoldRecord.tournamentName === lastSoldRecord.tournamentName)
    )
  );

  return (
    <div
      data-operator-player-history
      className="mt-1 pt-1 border-t border-amber-500/25 flex flex-col gap-0.5 text-[10px] leading-tight"
      title="Player Auction Performance History"
    >
      {isSameEvent ? (
        <div className="flex flex-wrap items-center gap-1 font-bold text-amber-400">
          <span className="font-semibold text-white/60 shrink-0">PAST HIGHEST &amp; LAST AUCTION:</span>
          <span className="font-mono text-emerald-400 shrink-0">
            {formatShortIndianRupee(bestSoldRecord.soldPrice, unit)}
          </span>
          {lastSoldRecord?.buyingTeamName ? (
            <span className="text-[9px] text-white/90 truncate max-w-[150px]" title={`BOUGHT BY ${lastSoldRecord.buyingTeamName}`}>
              · BOUGHT BY {lastSoldRecord.buyingTeamName}
            </span>
          ) : null}
          {bestSoldRecord.tournamentName ? (
            <span className="text-white/50 text-[9px] truncate max-w-[120px]" title={bestSoldRecord.tournamentName}>
              ({bestSoldRecord.tournamentName})
            </span>
          ) : null}
          {isTop5 ? (
            <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-amber-400/20 text-amber-300 text-[9px] font-black shrink-0 uppercase tracking-wide">
              🏆 PAST TOURNAMENT TOP 5
            </span>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1 font-bold text-amber-400">
            <span className="font-semibold text-white/60 shrink-0">PAST HIGHEST:</span>
            <span className="font-mono text-emerald-400 shrink-0">
              {formatShortIndianRupee(bestSoldRecord.soldPrice, unit)}
            </span>
            {isTop5 ? (
              <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-amber-400/20 text-amber-300 text-[9px] font-black shrink-0 uppercase tracking-wide">
                🏆 PAST TOURNAMENT TOP 5
              </span>
            ) : null}
            {bestSoldRecord.tournamentName ? (
              <span className="text-white/40 text-[9px] truncate max-w-[130px]" title={bestSoldRecord.tournamentName}>
                ({bestSoldRecord.tournamentName})
              </span>
            ) : null}
          </div>

          {lastSoldRecord ? (
            <div className="flex flex-wrap items-center gap-1 font-medium text-white/80">
              <span className="font-semibold text-white/60 shrink-0">LAST AUCTION PRICE:</span>
              <span className="font-mono text-amber-200 shrink-0">
                {formatShortIndianRupee(lastSoldRecord.soldPrice, unit)}
              </span>
              {lastSoldRecord.buyingTeamName ? (
                <span className="text-[9px] text-white/70 truncate max-w-[150px]" title={`BOUGHT BY ${lastSoldRecord.buyingTeamName}`}>
                  · BOUGHT BY {lastSoldRecord.buyingTeamName}
                </span>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

function mutationErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export default function AuctionOperator() {
  const [, params] = useRoute("/tournament/:id/auction");
  const [, navigate] = useLocation();
  const tournamentId = parseInt(params?.id || "0");
  const qc = useQueryClient();
  const { logos, brandName, iconVersion } = useBranding();
  const brandLogoSrc =
    getBrandWordmarkSrc(logos, ["mainReverse", "main"]) ||
    getBrandLogoSrc(logos, ["mainReverse", "main"], iconVersion) ||
    "/assets/branding/bidwar-reverse-logo-official.png";

  const readinessFixLinks: Partial<Record<AuctionReadinessCheckId, string>> = {
    teams: readinessFixPath(tournamentId, "teams"),
    players: readinessFixPath(tournamentId, "players"),
    minBid: readinessFixPath(tournamentId, "minBid"),
    openingTimer: readinessFixPath(tournamentId, "openingTimer"),
    bidTimer: readinessFixPath(tournamentId, "bidTimer"),
    playerOrder: readinessFixPath(tournamentId, "playerOrder"),
    bidTiers: readinessFixPath(tournamentId, "bidTiers"),
    minSquad: readinessFixPath(tournamentId, "minSquad"),
  };

  const [manualSellOpen, setManualSellOpen] = useState(false);
  const [manualTeamId, setManualTeamId] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualAnchorAmounts, setManualAnchorAmounts] = useState<number[]>([]);
  const [manualSellReason, setManualSellReason] = useState("");
  const [showAdvancedReason, setShowAdvancedReason] = useState(false);
  // Self-deal conflict-of-interest confirmation state
  const [selfDealConfirmOpen, setSelfDealConfirmOpen] = useState(false);
  const [selfDealConflictType, setSelfDealConflictType] = useState<"organizer_team" | "self_purchase" | null>(null);
  const [selfBidConfirmState, setSelfBidConfirmState] = useState<{
    teamId: number;
    teamName: string;
    playerId: number;
    playerName: string;
    conflictType: "organizer_self_bid" | "owner_self_bid";
  } | null>(null);
  const confirmedSelfBidsRef = useRef<Set<string>>(new Set());
  const [showBatchReAuctionConfirm, setShowBatchReAuctionConfirm] = useState(false);
  const [reAuctionTargetPlayer, setReAuctionTargetPlayer] = useState<ReAuctionTargetPlayer | null>(null);
  const [concludeDialogOpen, setConcludeDialogOpen] = useState(false);
  const [readinessModalOpen, setReadinessModalOpen] = useState(false);
  const [readinessIssues, setReadinessIssues] = useState<AuctionReadinessIssue[]>([]);
  const [resumeBidDialogOpen, setResumeBidDialogOpen] = useState(false);
  const [currentBidPaused, setCurrentBidPaused] = useState(false);
  const [openingTimerSecs, setOpeningTimerSecs] = useState("30");
  const [bidTimerSecs, setBidTimerSecs] = useState("15");
  const [playerSearch, setPlayerSearch] = useState("");
  const [categoryFilterOpen, setCategoryFilterOpen] = useState(false);
  const [pendingCategoryIds, setPendingCategoryIds] = useState<number[]>([]);
  const [mobilePanel, setMobilePanel] = useState<"auction" | "broadcast" | "reference" | "menu">("auction");
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [bidHistoryOpen, setBidHistoryOpen] = useState(false);
  // Pre Auction & Break Timer dialog
  const [showFortuneWheel, setShowFortuneWheel] = useState(false);
  const [showPurseBooster, setShowPurseBooster] = useState(false);
  const syncFortuneWheel = useSyncFortuneWheel();
  const wheelResetOnMountRef = useRef(false);
  const [countdownDialogOpen, setCountdownDialogOpen] = useState(false);
  const [countdownMinutes, setCountdownMinutes] = useState("5");
  const [countdownSeconds, setCountdownSeconds] = useState("0");
  const [countdownLabel, setCountdownLabel] = useState("");
  const { toast } = useToast();
  // Status-based left panel filter
  const [statusFilter, setStatusFilter] = useState("available");
  // Player view filter popup
  const [playerFilterOpen, setPlayerFilterOpen] = useState(false);
  const [playerFilterStatus, setPlayerFilterStatus] = useState<"all" | "sold" | "unsold" | "available" | "retained">("all");
  const [playerFilterTeamId, setPlayerFilterTeamId] = useState<number | null>(null);
  const [playerFilterStatusPicked, setPlayerFilterStatusPicked] = useState(false);
  const [playerFilterTeamPicked, setPlayerFilterTeamPicked] = useState(false);
  const playerFilterContainerRef = useRef<HTMLDivElement>(null);
  const ledOverlayEpochRef = useRef(0);
  // Per-team bid debounce
  const bidDebounce = useRef<Map<number, number>>(new Map());
  /** Local bid gate — never rely solely on placeBid.isPending (can stick if fetch hangs). */
  const [bidGateLocked, setBidGateLocked] = useState(false);
  const bidGateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmDisableOwnerBiddingOpen, setConfirmDisableOwnerBiddingOpen] = useState(false);
  const [confirmEnableOwnerBiddingOpen, setConfirmEnableOwnerBiddingOpen] = useState(false);

  // Drop stale fortune-wheel broadcast from a prior session so the LED shows
  // the auction main view when the operator opens auction control.
  useEffect(() => {
    if (!tournamentId || wheelResetOnMountRef.current) return;
    wheelResetOnMountRef.current = true;
    syncFortuneWheel.mutate({
      tournamentId,
      data: { active: false, winner: null, spinning: false },
    });
  }, [tournamentId, syncFortuneWheel]);

  // Close filter panels when clicking outside
  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (playerFilterContainerRef.current && !playerFilterContainerRef.current.contains(e.target as Node)) {
        setPlayerFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const { connectionStatus } = useAuctionSocket(tournamentId);
  const { applyMutationResult, invalidateFallback } = useMutationSync(tournamentId, connectionStatus);
  const {
    readOnly: operatorReadOnly,
    lockStatus: operatorLockStatus,
    takeover: operatorTakeover,
  } = useOperatorSessionLock(tournamentId);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { unit, formatAmount, formatShort, symbol: unitSymbol } = useAuctionUnit(tournament);
  const { data: state } = useGetAuctionState(tournamentId, {
    query: { queryKey: getGetAuctionStateQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const feed = useAuctionConnectionState(
    connectionStatus,
    tournamentId,
    typeof (state as any)?.lastAuctionActivityAt === "string" ? (state as any).lastAuctionActivityAt : null,
    { audience: "operator" },
  );

  useEffect(() => {
    const f = state?.displayPlayerFilter;
    if (!f) return;
    setPlayerFilterStatus(f.status ?? "all");
    setPlayerFilterTeamId(f.teamId ?? null);
  }, [state?.displayPlayerFilter?.status, state?.displayPlayerFilter?.teamId]);

  const { data: teams } = useListTeams(tournamentId, {
    query: { queryKey: getListTeamsQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: players } = useListPlayers(tournamentId, {
    query: { queryKey: getListPlayersQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: bids } = useListBids(tournamentId, {
    query: {
      queryKey: getListBidsQueryKey(tournamentId),
      enabled: !!tournamentId,
      refetchInterval: sseAwareRefetchInterval(connectionStatus, 5000),
    },
  });
  const lastSoldPlayer = (state as {
    lastSoldPlayer?: { id: number; name: string; soldAmount: number } | null;
  } | undefined)?.lastSoldPlayer ?? null;
  const { data: categories } = useListCategories(tournamentId, {
    query: { queryKey: getListCategoriesQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: teamPurses } = useGetTeamPurses(tournamentId, {
    query: {
      queryKey: getGetTeamPursesQueryKey(tournamentId),
      enabled: !!tournamentId,
      refetchInterval: sseAwareRefetchInterval(connectionStatus, 5000),
    },
  });

  const startAuction       = useStartAuction();
  const pauseAuction       = usePauseAuction();
  const nextPlayer         = useNextPlayer();
  const placeBid           = usePlaceBid();
  const sellPlayer         = useSellPlayer();
  const manualSellMut      = useManualSell();
  const markUnsold         = useMarkUnsold();
  const reAuction          = useReAuctionPlayer();
  const reAuctionAllUnsoldMut = useReAuctionAllUnsold();
  const concludeAuctionMut = useConcludeAuction();
  const startTimerMut      = useStartTimer();
  const stopTimerMut       = useStopTimer();
  const setDisplayOverlay  = useSetDisplayOverlay();
  const setDisplayPlayerFilterMut = useSetDisplayPlayerFilter();
  const setPresentationMut = useSetPresentationContext();
  const setCategoryFilter  = useSetCategoryFilter();
  const deferPlayerMut     = useDeferPlayer();
  const setBreakTimerMut   = useSetBreakTimer();
  const updateAuctionSettingsMut = useUpdateAuctionSettings();
  const [isPlayerRevealing, setIsPlayerRevealing] = useState(false);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    };
  }, []);

  const ownerBiddingEnabled =
    (state as { ownerBiddingEnabled?: boolean } | undefined)?.ownerBiddingEnabled ??
    (tournament as { ownerBiddingEnabled?: boolean } | undefined)?.ownerBiddingEnabled ??
    true;

  const handleToggleOwnerBidding = () => {
    if (ownerBiddingEnabled) {
      setConfirmDisableOwnerBiddingOpen(true);
    } else {
      setConfirmEnableOwnerBiddingOpen(true);
    }
  };

  const handleConfirmDisableOwnerBidding = async () => {
    setConfirmDisableOwnerBiddingOpen(false);
    try {
      const res = await updateAuctionSettingsMut.mutateAsync({
        tournamentId,
        data: { ownerBiddingEnabled: false },
      });
      applyMutationResult(res);
      qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetTournamentQueryKey(tournamentId) });
      toast({
        title: "Online Owner Bidding Disabled",
        description: "Team owners can no longer bid online. Use manual sell to record bids.",
      });
    } catch (err: unknown) {
      toast({
        title: "Failed to disable owner bidding",
        description: mutationErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    }
  };

  const handleConfirmEnableOwnerBidding = async () => {
    setConfirmEnableOwnerBiddingOpen(false);
    try {
      const res = await updateAuctionSettingsMut.mutateAsync({
        tournamentId,
        data: { ownerBiddingEnabled: true },
      });
      applyMutationResult(res);
      qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetTournamentQueryKey(tournamentId) });
      toast({
        title: "Online Owner Bidding Enabled",
        description: "Team owners can now submit bids from their devices.",
      });
    } catch (err: unknown) {
      toast({
        title: "Failed to enable owner bidding",
        description: mutationErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    }
  };

  const auctionMutationPending =
    bidGateLocked ||
    sellPlayer.isPending ||
    markUnsold.isPending ||
    nextPlayer.isPending ||
    startAuction.isPending ||
    pauseAuction.isPending ||
    deferPlayerMut.isPending ||
    reAuction.isPending ||
    updateAuctionSettingsMut.isPending;

  const controlsLocked = operatorReadOnly || auctionMutationPending;

  const playerLedActive = state?.displayOverlay === "player";
  const presentationContext = useMemo(
    () =>
      parsePresentationContext(
        (state as { presentationContext?: unknown } | undefined)?.presentationContext,
      ),
    [(state as { presentationContext?: unknown } | undefined)?.presentationContext],
  );
  const prizePlates = useMemo(
    () => parsePrizePlatePresets((tournament as any)?.prizePlates ?? (tournament as any)?.prizePlatesJson),
    [tournament],
  );

  async function setOnAirPresentation(
    context: PresentationContextKind,
    selectedTeamId: number | null = null,
  ) {
    if (controlsLocked || setPresentationMut.isPending) return;
    try {
      const result = await setPresentationMut.mutateAsync({
        tournamentId,
        data: {
          context,
          selectedTeamId,
          expectedRevision: presentationContext.revision ?? 0,
        },
      });
      applyMutationResult(result);
    } catch (err: unknown) {
      invalidateFallback();
      toast({
        title: "OBS did not change",
        description: err instanceof Error ? err.message : "The broadcast changed on another screen. Try again.",
        variant: "destructive",
      });
    }
  }

  async function handleLedOverlay(mode: "off" | "team" | "player" | "top5" | "banner") {
    if (operatorReadOnly) return;
    const epoch = ++ledOverlayEpochRef.current;
    const overlay = mode === "off" ? null : mode;
    qc.setQueryData(getGetAuctionStateQueryKey(tournamentId), (prev) => {
      if (!prev) return prev;
      const currentPresentation = parsePresentationContext(
        (prev as { presentationContext?: unknown }).presentationContext,
      );
      return {
        ...prev,
        displayOverlay: overlay,
        teamPurseViewActive: overlay !== null,
        fortuneWheelActive: false,
        wheelSpinning: false,
            ...(mode === "off"
              ? {
                  presentationContext: {
                    context: "auction" as const,
                    selectedTeamId: currentPresentation.selectedTeamId,
                    revision: (currentPresentation.revision ?? 0) + 1,
                    ...(currentPresentation.prize ? { prize: currentPresentation.prize } : {}),
                  },
                }
              : {}),
      };
    });
    try {
      const result = await setDisplayOverlay.mutateAsync({
        tournamentId,
        data: {
          mode,
          ...(mode === "off" ? { expectedRevision: presentationContext.revision ?? 0 } : {}),
        },
      });
      if (epoch !== ledOverlayEpochRef.current) return;
      applyMutationResult(result);
    } catch (err: unknown) {
      if (epoch !== ledOverlayEpochRef.current) return;
      invalidateFallback();
      toast({
        title: "LED screen did not change",
        description: err instanceof Error ? err.message : "Could not switch the display. Try again.",
        variant: "destructive",
      });
    }
  }

  async function pushPlayerFilterToLed(
    status: typeof playerFilterStatus,
    teamId: number | null,
  ) {
    const filterResult = await setDisplayPlayerFilterMut.mutateAsync({
      tournamentId,
      data: { status, teamId },
    });
    applyMutationResult(filterResult);
    if (!playerLedActive) {
      const overlayResult = await setDisplayOverlay.mutateAsync({
        tournamentId,
        data: { mode: "player" },
      });
      applyMutationResult(overlayResult);
    }
  }

  async function handlePlayerFilterStatus(opt: typeof playerFilterStatus) {
    if (operatorReadOnly || setDisplayPlayerFilterMut.isPending) return;
    setPlayerFilterStatus(opt);
    setPlayerFilterStatusPicked(true);

    // Available players are not team-assigned — show pool total only, no team filter.
    if (opt === "available") {
      setPlayerFilterTeamId(null);
      setPlayerFilterTeamPicked(true);
      await pushPlayerFilterToLed(opt, null);
      return;
    }

    const hasTeams = (teams?.length ?? 0) > 0;
    if (hasTeams && !playerLedActive) {
      setPlayerFilterTeamPicked(false);
      return;
    }

    await pushPlayerFilterToLed(opt, playerFilterTeamId);
  }

  async function handlePlayerFilterTeam(teamId: number | null) {
    if (operatorReadOnly || setDisplayPlayerFilterMut.isPending) return;
    setPlayerFilterTeamId(teamId);
    setPlayerFilterTeamPicked(true);
    if (playerFilterStatusPicked || playerLedActive) {
      await pushPlayerFilterToLed(playerFilterStatus, teamId);
    }
  }

  async function handleNextPlayer(mode: "sequential" | "random", playerId?: number) {
    if (controlsLocked || state?.currentPlayer || nextPlayer.isPending || isPlayerRevealing) return;
    try {
      const result = await nextPlayer.mutateAsync({ tournamentId, data: { mode, playerId } });
      setCurrentBidPaused(false);
      // The server returns LED and OBS to the live auction in this same snapshot.
      applyMutationResult(result);
      const reveal = broadcastPlayerLoadReveal(tournamentId, result as {
        currentPlayer?: { id: number } | null;
        randomPlayerReveal?: { startedAt?: number } | null;
      });
      if (reveal) {
        const poolCount = state?.remainingPlayersCount ?? 1;
        const remainingMs = Math.max(
          0,
          getRevealDurations(poolCount).totalMs - Math.max(0, Date.now() - reveal.startedAt),
        );
        if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
        setIsPlayerRevealing(remainingMs > 0);
        if (remainingMs > 0) {
          revealTimerRef.current = setTimeout(() => {
            revealTimerRef.current = null;
            setIsPlayerRevealing(false);
          }, remainingMs);
        }
      }
    } catch (err) {
      setIsPlayerRevealing(false);
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
      throw err;
    }
  }

  function handleBid(teamId: number, confirmSelfBidOverride = false) {
    if (controlsLocked || bidGateLocked) return;
    if (!hasPlayer) return;
    if (!timerActive) {
      toast({
        title: "Bidding not started",
        description: "Click START BIDDING (or press Space) before placing bids.",
        variant: "destructive",
      });
      return;
    }
    const now = Date.now();
    if (!confirmSelfBidOverride && (bidDebounce.current.get(teamId) ?? 0) + 150 > now) return;
    bidDebounce.current.set(teamId, now);
    const activePlayerId = state?.currentPlayer?.id ?? 0;
    const selfBidKey = `${activePlayerId}:${teamId}`;
    const confirmSelfBid = confirmSelfBidOverride || confirmedSelfBidsRef.current.has(selfBidKey);
    const nextBid = computeNextBidAmount({
      currentBid: state?.currentBid,
      bidIncrement: state?.bidIncrement ?? 50000,
      currentBidTeamId: state?.currentBidTeamId,
    });
    const bidTeam = teamMap[teamId];
    qc.setQueryData(getGetAuctionStateQueryKey(tournamentId), (old: any) => {
      if (!old) return old;
      return { ...old, currentBid: nextBid, currentBidTeamId: teamId, currentBidTeamName: bidTeam?.name ?? old.currentBidTeamName, currentBidTeamColor: bidTeam?.color ?? old.currentBidTeamColor };
    });

    setBidGateLocked(true);
    if (bidGateTimerRef.current) clearTimeout(bidGateTimerRef.current);
    bidGateTimerRef.current = setTimeout(() => {
      setBidGateLocked(false);
      logBidLifecycle({
        event: "ack_timeout",
        tournamentId,
        teamId,
        amount: nextBid,
        detail: "operator_bid_gate_timeout",
      });
      // Clear a hung React Query mutation so isPending cannot wedge other UI.
      if (placeBid.isPending) placeBid.reset();
    }, BID_ACK_TIMEOUT_MS);

    const startedAt = Date.now();
    logBidLifecycle({
      event: "submit_start",
      tournamentId,
      teamId,
      amount: nextBid,
      detail: "operator",
    });

    placeBid
      .mutateAsync({
        tournamentId,
        data: {
          teamId,
          amount: nextBid,
          ...(confirmSelfBid ? { confirmSelfBid: true } : {}),
        } as any,
      })
      .then((result) => {
        applyMutationResult(result);
        logBidLifecycle({
          event: "submit_success",
          tournamentId,
          teamId,
          amount: nextBid,
          elapsedMs: Date.now() - startedAt,
          detail: "operator",
        });
      })
      .catch((err: any) => {
        invalidateFallback();
        if (err?.data?.error === "SELF_BIDDING_CONFIRMATION_REQUIRED") {
          setSelfBidConfirmState({
            teamId,
            teamName: bidTeam?.name ?? "This team",
            playerId: activePlayerId,
            playerName: state?.currentPlayer?.name ?? "the current player",
            conflictType: err?.data?.conflictType === "organizer_self_bid" ? "organizer_self_bid" : "owner_self_bid",
          });
          return;
        }
        toast({
          title: "Bid not placed",
          description: mutationErrorMessage(err, "Could not place bid"),
          variant: "destructive",
        });
        logBidLifecycle({
          event: "submit_error",
          tournamentId,
          teamId,
          amount: nextBid,
          elapsedMs: Date.now() - startedAt,
          error: err instanceof Error ? err.message : "unknown",
          detail: "operator",
        });
      })
      .finally(() => {
        if (bidGateTimerRef.current) {
          clearTimeout(bidGateTimerRef.current);
          bidGateTimerRef.current = null;
        }
        setBidGateLocked(false);
      });
  }

  async function handleSell() {
    if (controlsLocked || sellPlayer.isPending) return;
    try {
      const result = await sellPlayer.mutateAsync({
        tournamentId,
        ...(state?.currentBidTeamId != null ? { expectedBidTeamId: state.currentBidTeamId as number } : {}),
        ...(state?.currentBid != null ? { expectedBidAmount: state.currentBid as number } : {}),
      });
      applyMutationResult(result);
    } catch (err) {
      toast({
        title: "Could not mark sold",
        description: mutationErrorMessage(err, "Sell failed"),
        variant: "destructive",
      });
    }
  }
  async function handleUnsold() {
    if (controlsLocked || markUnsold.isPending) return;
    const currentRev = (state as { revision?: number } | undefined)?.revision ?? 0;
    try {
      const result = await markUnsold.mutateAsync({
        tournamentId,
        data: { expectedRevision: currentRev },
      });
      applyMutationResult(result);
    } catch (err) {
      toast({
        title: "Could not mark unsold",
        description: mutationErrorMessage(err, "Unsold failed"),
        variant: "destructive",
      });
    }
  }
  async function handleManualSell(confirmSelfDeal = false) {
    if (!manualTeamId || !manualAmount || controlsLocked || isPaused) return;
    const teamId = parseInt(manualTeamId, 10);
    if (
      !isTeamEligibleForTrialAuction(teamId, {
        licenseStatus,
        trialTeamIds,
      })
    ) {
      toast({
        title: "Trial locked",
        description: "Only the first 2 teams can receive players during trial. Activate the live license for full auction.",
        variant: "destructive",
      });
      return;
    }
    try {
      const result = await manualSellMut.mutateAsync({
        tournamentId,
        data: {
          teamId,
          amount: parseInt(manualAmount) || 0,
          ...(manualSellReason.trim() ? { reason: manualSellReason.trim() } : {}),
          ...(confirmSelfDeal ? { confirmSelfDeal: true } : {}),
        } as any,
      });
      setManualSellOpen(false);
      setSelfDealConfirmOpen(false);
      setManualTeamId("");
      setManualAmount("");
      setManualSellReason("");
      setSelfDealConflictType(null);
      applyMutationResult(result);
    } catch (err: any) {
      // ── Conflict-of-Interest: requires explicit organizer confirmation ──────
      const errorCode = err?.data?.error ?? "";
      if (errorCode === "CONFLICT_OF_INTEREST_CONFIRMATION_REQUIRED") {
        setSelfDealConflictType(err?.data?.conflictType ?? "self_purchase");
        setSelfDealConfirmOpen(true);
        return;
      }
      toast({
        title: "Manual sell failed",
        description: mutationErrorMessage(err, "Could not sell player to the selected team."),
        variant: "destructive",
      });
    }
  }

  function openManualSellDialog() {
    manualSellMut.reset();
    const basePrice = state?.currentPlayer?.basePrice || 0;
    setManualAmount("");
    setManualAnchorAmounts([]);

    let initialTeamId = "";
    if (state?.currentBidTeamId) {
      const pData = teamPurses?.find((p) => p.teamId === state.currentBidTeamId);
      const teamObj = (teams || []).find((t) => t.id === state.currentBidTeamId);
      const cap = pData?.effectiveCapacity ?? (teamObj?.purse || 0);
      const pUsed = teamObj?.purseUsed || 0;
      const rem = Math.max(0, cap - pUsed);
      const maxB = pData?.maxAllowedBid ?? rem;
      const bgt = pData?.playersBought ?? 0;
      const mSq = pData?.maximumSquadSize ?? 0;
      const full = mSq > 0 && bgt >= mSq;
      const trialLk = !isTeamEligibleForTrialAuction(state.currentBidTeamId, {
        licenseStatus,
        trialTeamIds,
      });
      if (!trialLk && !full && maxB >= basePrice && maxB > 0 && teamObj?.isBiddingEnabled !== false) {
        initialTeamId = String(state.currentBidTeamId);
      }
    }
    setManualTeamId(initialTeamId);
    setManualSellReason("");
    setManualSellOpen(true);
  }

  async function handleReAuction(
    playerId: number,
    startFromBase: boolean,
    reason?: string,
    startingBid?: number,
  ): Promise<boolean> {
    if (controlsLocked || reAuction.isPending) return false;
    const currentId = state?.currentPlayer?.id;
    if (currentId && currentId !== playerId) {
      toast({
        title: "Player on block",
        description: "Finish or defer the current player before starting a re-auction.",
        variant: "destructive",
      });
      return false;
    }
    try {
      const result = await reAuction.mutateAsync({
        tournamentId,
        data: {
          playerId,
          startFromBase,
          ...(startingBid != null ? { startingBid } : {}),
          ...(reason?.trim() ? { reason: reason.trim() } : {}),
        },
      });
      setCurrentBidPaused(false);
      applyMutationResult(result);
      return true;
    } catch (err) {
      toast({
        title: "Could not re-auction player",
        description: mutationErrorMessage(err, "Re-auction failed"),
        variant: "destructive",
      });
      return false;
    }
  }

  function resolveTimerSecondsForPhase(): number {
    const inBidPhase = !!state?.currentBidTeamId || state?.timerType === "bid";
    return inBidPhase
      ? parseOperatorTimerSeconds(bidTimerSecs, state?.bidTimerSeconds ?? 15)
      : parseOperatorTimerSeconds(openingTimerSecs, state?.timerSeconds ?? 30);
  }

  async function handleStartTimer() {
    if (controlsLocked || isPlayerRevealing) return;
    const secs = resolveTimerSecondsForPhase();
    const result = await startTimerMut.mutateAsync({ tournamentId, data: { seconds: secs } });
    applyMutationResult(result);
  }

  async function handleExtendTimer() {
    if (controlsLocked || isPlayerRevealing) return;
    const secs = resolveTimerSecondsForPhase() + 30;
    const result = await startTimerMut.mutateAsync({ tournamentId, data: { seconds: secs } });
    applyMutationResult(result);
  }

  async function handleStopTimer() {
    if (controlsLocked) return;
    const result = await stopTimerMut.mutateAsync({ tournamentId });
    applyMutationResult(result);
    setCurrentBidPaused(true);
  }

  function handleStartBiddingClick() {
    if (!isActive || isPlayerRevealing) return;
    if (currentBidPaused && hasPlayer) {
      setResumeBidDialogOpen(true);
      return;
    }
    void handleStartTimer();
  }

  async function handleResumeBidContinue() {
    setResumeBidDialogOpen(false);
    setCurrentBidPaused(false);
    await handleStartTimer();
  }

  async function handleResumeBidRestart() {
    const playerId = state?.currentPlayer?.id;
    if (!playerId) return;
    setResumeBidDialogOpen(false);
    await handleReAuction(playerId, true);
  }

  function openSingleReAuctionDialog(playerId?: number) {
    if (state?.currentPlayer) {
      toast({
        title: "Player on block",
        description: "Finish or defer the current player before re-auctioning another player.",
        variant: "destructive",
      });
      return;
    }
    const targetId = playerId ?? lastSoldPlayer?.id;
    if (!targetId || controlsLocked || reAuction.isPending || isPaused) return;
    const matched = (players || []).find((p) => p.id === targetId);
    setReAuctionTargetPlayer(
      matched
        ? {
            id: matched.id,
            name: matched.name,
            status: matched.status,
            basePrice: matched.basePrice,
            soldPrice: matched.soldPrice,
            teamId: matched.teamId,
          }
        : {
            id: targetId,
            name: lastSoldPlayer?.name ?? `Player #${targetId}`,
            status: "sold",
            basePrice: tournament?.minBid ?? 0,
            soldPrice: lastSoldPlayer?.soldAmount ?? null,
          },
    );
  }

  function handleInstantReauction(playerId?: number) {
    openSingleReAuctionDialog(playerId);
  }

  async function handleDeferPlayer() {
    if (controlsLocked || deferPlayerMut.isPending || !hasPlayer) return;
    const result = await deferPlayerMut.mutateAsync({ tournamentId });
    applyMutationResult(result);
    toast({
      title: "Player deferred",
      description: "Player sent back to the queue. Click Next Player when ready.",
    });
  }

  function openCountdownDialog() {
    if (currentCountdown?.endsAt) {
      setCountdownDialogOpen(true);
      return;
    }
    if (state?.status === "active" && state?.currentPlayer) {
      toast({
        title: "Player on block",
        description: "Sold, unsold, or defer the current player before starting a break timer.",
        variant: "destructive",
      });
      return;
    }
    setCountdownMinutes("5");
    setCountdownSeconds("0");
    setCountdownLabel("");
    setCountdownDialogOpen(true);
  }

  function parseCountdownDuration(): number | null {
    const mins = Math.max(0, parseInt(countdownMinutes, 10) || 0);
    const secs = Math.max(0, Math.min(59, parseInt(countdownSeconds, 10) || 0));
    const total = mins * 60 + secs;
    if (total < 10 || total > 3600) return null;
    return total;
  }

  async function handleStartCountdown() {
    if (state?.status === "active" && state?.currentPlayer) {
      toast({
        title: "Player on block",
        description: "Sold, unsold, or defer the current player before starting a break timer.",
        variant: "destructive",
      });
      return;
    }
    const message = countdownLabel.trim() || undefined;
    const durationSeconds = parseCountdownDuration();
    if (!durationSeconds) {
      toast({
        title: "Invalid duration",
        description: "Enter at least 10 seconds and at most 60 minutes.",
        variant: "destructive",
      });
      return;
    }
    try {
      const result = await setBreakTimerMut.mutateAsync({ tournamentId, data: { action: "start", durationSeconds, message } });
      applyMutationResult(result);
      setCountdownDialogOpen(false);
      toast({
        title: "Countdown started",
        description: isActive ? "Auction paused — countdown is live on all displays." : "Countdown is live on all displays.",
      });
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error ?? "Could not start countdown.";
      toast({ title: "Countdown failed", description: msg, variant: "destructive" });
    }
  }

  async function handleCancelCountdown() {
    try {
      const result = await setBreakTimerMut.mutateAsync({ tournamentId, data: { action: "cancel" } });
      applyMutationResult(result);
      setCountdownDialogOpen(false);
      toast({
        title: "Break timer cancelled",
        description:
          result.status === "active"
            ? "Auction resumed on all screens."
            : "Countdown cleared on all displays.",
      });
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error ?? "Could not cancel countdown.";
      toast({ title: "Cancel failed", description: msg, variant: "destructive" });
    }
  }

  async function handleBatchReAuction(payload: {
    strategy: "keep_existing" | "reset_defaults" | "fixed";
    fixedAmount?: number;
  }) {
    try {
      const result = await reAuctionAllUnsoldMut.mutateAsync({ tournamentId, data: payload });
      applyMutationResult(result);
      setShowBatchReAuctionConfirm(false);
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error ?? "Could not bring unsold players.";
      toast({ title: "Re-auction failed", description: msg, variant: "destructive" });
    }
  }

  async function handleConcludeAuction(force = false) {
    try {
      const result = await concludeAuctionMut.mutateAsync({ tournamentId, data: { force } });
      setConcludeDialogOpen(false);
      applyMutationResult(result);
    } catch (err: unknown) {
      const data = (err as { data?: { requiresConfirmation?: boolean } })?.data;
      if (data?.requiresConfirmation) {
        setConcludeDialogOpen(true);
      }
    }
  }

  async function handleStartAuction() {
    if (controlsLocked) return;
    if (isPaused) {
      const result = await startAuction.mutateAsync({ tournamentId });
      applyMutationResult(result);
      return;
    }

    if (tournament && Array.isArray(teams) && Array.isArray(players)) {
      const readinessInput = tournamentToReadinessInput(
        tournament,
        teams.length,
        players.length,
      );
      const issues = validateAuctionReadiness(readinessInput, isTrialMode ? "trial" : "live");
      if (issues.length > 0) {
        setReadinessIssues(issues);
        setReadinessModalOpen(true);
        return;
      }
    }

    try {
      const result = await startAuction.mutateAsync({ tournamentId });
      applyMutationResult(result);
    } catch (err: unknown) {
      const issues = (err as { data?: { issues?: string[] } })?.data?.issues;
      if (issues?.length) {
        setReadinessIssues(issues.map((message) => ({ id: "teams" as AuctionReadinessCheckId, message })));
        setReadinessModalOpen(true);
      }
    }
  }

  function openCategoryFilter() {
    const current: number[] = (state?.activeCategoryIds as number[] | null) ?? [];
    setPendingCategoryIds(current);
    setCategoryFilterOpen(true);
  }

  async function applyCategoryFilter() {
    const result = await setCategoryFilter.mutateAsync({ tournamentId, data: { categoryIds: pendingCategoryIds.length > 0 ? pendingCategoryIds : null } as any });
    setCategoryFilterOpen(false);
    applyMutationResult(result);
  }

  async function clearCategoryFilter() {
    const result = await setCategoryFilter.mutateAsync({ tournamentId, data: { categoryIds: null } as any });
    applyMutationResult(result);
  }

  useEffect(() => {
    setCurrentBidPaused(false);
  }, [state?.currentPlayer?.id]);

  const openingTimerUserEdited = useRef(false);
  const bidTimerUserEdited = useRef(false);
  useEffect(() => {
    if (!openingTimerUserEdited.current && state?.timerSeconds) {
      setOpeningTimerSecs(String(state.timerSeconds));
    }
  }, [state?.timerSeconds]);

  useEffect(() => {
    if (!bidTimerUserEdited.current && state?.bidTimerSeconds != null) {
      setBidTimerSecs(String(state.bidTimerSeconds));
    }
  }, [state?.bidTimerSeconds]);

  const timerExpired = useTimerExpired(state?.timerEndsAt);

  const isActive   = state?.status === "active";
  const isPaused   = state?.status === "paused";
  const isCompleted = state?.status === "completed";
  const isPreAuction = !isActive && !isPaused && !isCompleted;
  const hasPlayer  = !!state?.currentPlayer;
  const canReauctionLastSale = !!lastSoldPlayer?.id && !hasPlayer && isActive && !isPaused;
  const hasBid     = !!state?.currentBidTeamId;
  const timerActive = !!state?.timerEndsAt && !timerExpired;
  const inBidPhase = !!state?.currentBidTeamId || state?.timerType === "bid";
  const openingTimerSecsNum = parseOperatorTimerSeconds(openingTimerSecs, state?.timerSeconds ?? 30);
  const bidTimerSecsNum = parseOperatorTimerSeconds(bidTimerSecs, state?.bidTimerSeconds ?? 15);
  const activeTimerSecsNum = inBidPhase ? bidTimerSecsNum : openingTimerSecsNum;
  const livePlayerAuctionActive = isActive && hasPlayer;
  const allPlayers  = players || [];
  const available   = allPlayers.filter(p => p.status === "available");
  const soldPlayers   = allPlayers.filter(p => p.status === "sold");
  const unsoldPlayers = allPlayers.filter(p => p.status === "unsold");
  const retainedPlayers = allPlayers.filter(p => p.status === "retained");
  const auctionLive = isActive || isPaused;
  const mainRoundExhausted =
    (state as { mainRoundExhausted?: boolean } | undefined)?.mainRoundExhausted
    ?? (auctionLive && available.length === 0 && !hasPlayer && (soldPlayers.length > 0 || unsoldPlayers.length > 0));
  const allPlayersSold =
    (state as { allPlayersSold?: boolean } | undefined)?.allPlayersSold
    ?? (auctionLive && available.length === 0 && unsoldPlayers.length === 0 && soldPlayers.length > 0 && !hasPlayer);
  const bringUnsoldDisabled =
    controlsLocked ||
    reAuctionAllUnsoldMut.isPending ||
    unsoldPlayers.length === 0 ||
    isPaused;
  const increment   = state?.bidIncrement ?? 50000;
  const nextBidAmount = computeNextBidAmount({
    currentBid: state?.currentBid,
    bidIncrement: increment,
    currentBidTeamId: state?.currentBidTeamId,
  });
  const teamMap     = Object.fromEntries((teams || []).map(t => [t.id, t]));
  const activeCategoryIds: number[] | null = (state?.activeCategoryIds as number[] | null) ?? null;
  const categoryMap = Object.fromEntries((categories || []).map(c => [c.id, c]));
  const selectionMode = (state as any)?.playerSelectionMode ?? "sequential";
  const licenseStatus: string = (state as any)?.licenseStatus ?? "trial";
  const isTrialMode = !isAuctionLicenseActive(licenseStatus);
  const trialTeamIds: number[] | null = (state as any)?.trialTeamIds ?? null;
  const deferredPlayerIds: number[] | null = (state as any)?.deferredPlayerIds ?? null;
  useEffect(() => {
    if (!manualSellOpen) {
      setManualAnchorAmounts([]);
    }
  }, [manualSellOpen]);

  useEffect(() => {
    setManualAnchorAmounts([]);
  }, [state?.currentPlayer?.id, state?.currentBid]);

  const currentCountdown = (state as { displayCountdown?: { type?: string; endsAt?: string; message?: string | null; musicMuted?: boolean } | null } | undefined)?.displayCountdown ?? null;

  async function handleToggleBreakMusic() {
    const muted = currentCountdown?.musicMuted === true;
    try {
      const result = await setBreakTimerMut.mutateAsync({
        tournamentId,
        data: { action: muted ? "unmute_music" : "mute_music" },
      });
      applyMutationResult(result);
      toast({
        title: muted ? "Break music resumed" : "Break music stopped",
        description: muted
          ? "Music is playing again on LED displays."
          : "Break timer continues — music is off on LED displays.",
      });
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error ?? "Could not update break music.";
      toast({ title: "Update failed", description: msg, variant: "destructive" });
    }
  }

  // Keyboard shortcuts — declared here so derived vars are in scope
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (controlsLocked) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      switch (e.key.toLowerCase()) {
        case "enter":
          if (isPreAuction && !controlsLocked && !startAuction.isPending) {
            handleStartAuction();
          } else if (!timerActive && hasBid && isActive && !sellPlayer.isPending) {
            handleSell();
          }
          break;
        case "s": if (!timerActive && hasBid && isActive && !sellPlayer.isPending) handleSell(); break;
        case "u": if (!timerActive && hasPlayer && !hasBid && isActive && !markUnsold.isPending) handleUnsold(); break;
        case "d": if (!timerActive && hasPlayer && isActive && !deferPlayerMut.isPending) handleDeferPlayer(); break;
        case "m": if (!timerActive && hasPlayer && !isPaused) openManualSellDialog(); break;
        case "n": if (!timerActive && !hasPlayer && isActive && !nextPlayer.isPending && selectionMode !== "manual") handleNextPlayer(selectionMode === "random" ? "random" : "sequential"); break;
        case "z": if (canReauctionLastSale && !reAuction.isPending) void handleInstantReauction(); break;
        case " ": e.preventDefault(); if (isActive && hasPlayer) { timerActive ? handleStopTimer() : handleStartBiddingClick(); } break;
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, hasPlayer, timerActive, hasBid, controlsLocked, isPreAuction, selectionMode, openingTimerSecs, bidTimerSecs, currentBidPaused, state?.timerType, state?.timerSeconds, state?.bidTimerSeconds]);

  // Category-filtered available queue (used for category filter context)
  const filteredQueue = activeCategoryIds && activeCategoryIds.length > 0
    ? available.filter(p => p.categoryId && activeCategoryIds.includes(p.categoryId))
    : available;

  // Status counts for the filter flyout
  const statusCounts = {
    all:       allPlayers.length,
    available: filteredQueue.length,
    sold:      soldPlayers.length,
    unsold:    unsoldPlayers.length,
    retained:  retainedPlayers.length,
  };

  // Left panel list — filtered by status then search (name or player #, same as Players page)
  const filterBySearch = <T extends { id: number; name: string }>(list: T[]): T[] =>
    playerSearch.trim()
      ? list.filter(p => playerMatchesSearch(p, playerSearch))
      : list;

  const statusBasedList = statusFilter === "all"       ? allPlayers
    : statusFilter === "available" ? filteredQueue
    : statusFilter === "sold"      ? soldPlayers
    : statusFilter === "unsold"    ? unsoldPlayers
    : retainedPlayers;

  const leftPanelList = filterBySearch(statusBasedList);
  const ledPlayerFilterPanelContent = (
    <>
      {!playerLedActive && (teams?.length ?? 0) > 0 && playerFilterStatus !== "available" && (!playerFilterStatusPicked || !playerFilterTeamPicked) && (
        <p className="text-[10px] text-white/45 leading-snug">
          Pick one status and one team to show the player list on the LED screen.
        </p>
      )}
      {!playerLedActive && !(teams?.length ?? 0) && !playerFilterStatusPicked && (
        <p className="text-[10px] text-white/45 leading-snug">
          Pick a status to show the player list on the LED screen.
        </p>
      )}
      {!playerLedActive && playerFilterStatus === "available" && !playerFilterStatusPicked && (
        <p className="text-[10px] text-white/45 leading-snug">
          Available shows the full unassigned player pool on the LED screen.
        </p>
      )}
      <div className="space-y-1.5">
        <p className="text-[9px] font-bold uppercase tracking-wider text-white/30">Status</p>
        <div className="flex flex-wrap gap-1.5 lg:gap-1">
          {(["all", "available", "sold", "unsold", "retained"] as const).map(opt => (
            <button
              key={opt}
              type="button"
              onClick={() => void handlePlayerFilterStatus(opt)}
              disabled={operatorReadOnly || setDisplayPlayerFilterMut.isPending}
              className={`px-2.5 py-1 lg:px-2 lg:py-0.5 rounded text-xs lg:text-[10px] font-semibold capitalize transition-all disabled:opacity-40 ${
                playerFilterStatus === opt
                  ? "bg-blue-600 text-white"
                  : "bg-white/8 text-white/60 hover:text-white hover:bg-white/14"
              }`}
            >
              {opt === "all" ? "All" : opt.charAt(0).toUpperCase() + opt.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {teams && teams.length > 0 && playerFilterStatus !== "available" && (
        <div className="space-y-1.5">
          <p className="text-[9px] font-bold uppercase tracking-wider text-white/30">Team</p>
          <div className="flex flex-wrap gap-1.5 lg:gap-1">
            <button
              type="button"
              onClick={() => void handlePlayerFilterTeam(null)}
              disabled={operatorReadOnly || setDisplayPlayerFilterMut.isPending}
              className={`px-2.5 py-1 lg:px-2 lg:py-0.5 rounded text-xs lg:text-[10px] font-semibold transition-all disabled:opacity-40 ${
                playerFilterTeamId === null ? "bg-blue-600 text-white" : "bg-white/8 text-white/60 hover:text-white hover:bg-white/14"
              }`}
            >
              All
            </button>
            {teams.map(team => (
              <button
                key={team.id}
                type="button"
                onClick={() => void handlePlayerFilterTeam(team.id)}
                disabled={operatorReadOnly || setDisplayPlayerFilterMut.isPending}
                className={`px-2.5 py-1 lg:px-2 lg:py-0.5 rounded text-xs lg:text-[10px] font-semibold transition-all disabled:opacity-40 ${
                  playerFilterTeamId === team.id ? "bg-blue-600 text-white" : "bg-white/8 text-white/60 hover:text-white hover:bg-white/14"
                }`}
                style={{ borderLeft: `2px solid ${team.color || "#888"}` }}
              >
                {team.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  // LED overlay buttons
  const ledOverlayButtons = [
    { mode: "team"   as const, label: "Team",   icon: LayoutGrid,  bg: "bg-primary text-black"    },
    { mode: "player" as const, label: "Player", icon: Users,       bg: "bg-blue-600 text-white"   },
    { mode: "top5"   as const, label: "Top5",   icon: Crown,       bg: "bg-purple-600 text-white" },
    { mode: "banner" as const, label: "Banner", icon: Clapperboard, bg: "bg-amber-600 text-white" },
  ];

  const timerPillClass = (active: boolean) =>
    `flex items-center gap-1.5 px-2 py-1 rounded-md border transition-colors flex-shrink-0 ${
      active
        ? "border-yellow-400/45 bg-yellow-400/10 ring-1 ring-yellow-400/20"
        : "border-white/10 bg-white/[0.03]"
    }`;

  // ══ Reusable Auction-tab sections ══════════════════════════════════════
  // Extracted so the desktop (lg+, unchanged) and mobile (reordered per the
  // mobile-first UX spec) layouts can each compose them in their own order
  // without duplicating business logic.

  const timerAndUtilitiesBar = (
    /* Mobile: single horizontal row under header (no wrap). Desktop may wrap utilities. */
    <div className="flex-shrink-0 flex items-center gap-1 lg:gap-2 px-2 lg:px-4 py-1.5 lg:py-2 bg-card/90 border-b border-white/8 flex-nowrap lg:flex-wrap overflow-x-auto">
      <Clock className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-white/25 flex-shrink-0" />
      <ServerCountdown
        variant="operator"
        timerEndsAt={state?.timerEndsAt}
        timerType={state?.timerType}
        fallback={
          <span className="text-[10px] lg:text-xs text-white/30 whitespace-nowrap flex-shrink-0">
            <span className="lg:hidden">{hasPlayer ? "Ready" : "Idle"}</span>
            <span className="hidden lg:inline">{hasPlayer ? "Ready to bid" : "No player"}</span>
          </span>
        }
      />

      <div className={`${timerPillClass(!inBidPhase)} gap-1 lg:gap-1.5 px-1.5 lg:px-2`} title="Before the first bid — operator Start uses this duration">
        <span className={`text-[8px] lg:text-[9px] font-bold uppercase tracking-wider ${!inBidPhase ? "text-yellow-300" : "text-white/35"}`}>
          Opening
        </span>
        <input
          type="number"
          value={openingTimerSecs}
          onChange={e => { openingTimerUserEdited.current = true; setOpeningTimerSecs(e.target.value); }}
          className="w-11 lg:w-12 px-1 h-6 lg:h-7 text-center text-xs lg:text-sm font-mono font-bold bg-white/6 border border-white/12 rounded text-white/70 outline-none focus:border-yellow-400/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          min={MIN_AUCTION_TIMER_SECONDS}
          max={MAX_AUCTION_TIMER_SECONDS}
          aria-label="Opening timer seconds"
        />
        <span className="hidden lg:inline text-[10px] text-white/30">sec</span>
      </div>

      <div className={`${timerPillClass(inBidPhase)} gap-1 lg:gap-1.5 px-1.5 lg:px-2`} title="After each bid — countdown resets to this duration">
        <span className={`text-[8px] lg:text-[9px] font-bold uppercase tracking-wider ${inBidPhase ? "text-yellow-300" : "text-white/35"}`}>
          Bid
        </span>
        <input
          type="number"
          value={bidTimerSecs}
          onChange={e => { bidTimerUserEdited.current = true; setBidTimerSecs(e.target.value); }}
          className="w-11 lg:w-12 px-1 h-6 lg:h-7 text-center text-xs lg:text-sm font-mono font-bold bg-white/6 border border-white/12 rounded text-white/70 outline-none focus:border-yellow-400/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          min={MIN_AUCTION_TIMER_SECONDS}
          max={MAX_AUCTION_TIMER_SECONDS}
          aria-label="Bid timer seconds"
        />
        <span className="hidden lg:inline text-[10px] text-white/30">sec</span>
      </div>

      {timerActive && (
        <button
          onClick={handleExtendTimer}
          disabled={startTimerMut.isPending || isPlayerRevealing}
          title={isPlayerRevealing ? "Wait for the player reveal to finish" : undefined}
          className="h-6 lg:h-7 px-1.5 lg:px-2.5 text-[10px] lg:text-xs font-semibold bg-white/5 border border-white/10 rounded text-white/40 hover:text-white/65 transition-all disabled:opacity-30 flex-shrink-0"
        >
          +30s
        </button>
      )}

      <div className="hidden lg:block flex-1 min-w-[0.5rem]" />

      {/* Break Timer + Fortune Wheel: desktop only — already available in Broadcast tab on mobile */}
      <div className="hidden lg:flex items-center gap-2 flex-shrink-0">
        {currentCountdown?.endsAt ? (
          <div
            role="button"
            tabIndex={0}
            onClick={openCountdownDialog}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openCountdownDialog();
              }
            }}
            title={currentCountdown.message ?? "Pre Auction & Break — click to manage"}
            className="h-7 px-2.5 flex items-center gap-1.5 text-xs font-semibold rounded border border-amber-500/40 bg-amber-500/15 text-amber-300 flex-shrink-0 hover:bg-amber-500/25 transition-colors cursor-pointer"
          >
            <Coffee className="w-3 h-3 flex-shrink-0" />
            <CountdownClock
              endsAt={currentCountdown.endsAt}
              className="font-mono font-bold tabular-nums text-sm leading-none min-w-[2.75rem] text-center"
            />
            {(currentCountdown.musicMuted) ? (
              <VolumeX className="w-3 h-3 flex-shrink-0 text-amber-200/70" />
            ) : null}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleCancelCountdown();
              }}
              disabled={setBreakTimerMut.isPending}
              title="Cancel break timer"
              className="h-5 w-5 flex items-center justify-center rounded bg-amber-500/25 hover:bg-red-500/35 hover:text-red-300 transition-colors disabled:opacity-40 flex-shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={openCountdownDialog}
            disabled={livePlayerAuctionActive || controlsLocked}
            title={
              livePlayerAuctionActive
                ? "Finish or defer the current player before starting a break timer"
                : "Start pre-auction or break countdown on all displays"
            }
            className="h-7 px-2.5 flex items-center gap-1.5 text-xs font-semibold rounded border border-amber-500/35 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Coffee className="w-3 h-3" /> Start Break Timer
          </button>
        )}
        <button
          onClick={() => setShowFortuneWheel(true)}
          disabled={timerActive}
          title="Open Fortune Wheel"
          className="h-7 px-2.5 flex items-center gap-1.5 text-xs font-semibold rounded border border-purple-500/35 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Shuffle className="w-3 h-3" /> Fortune Wheel
        </button>
      </div>
    </div>
  );

  const ownerBiddingControlCard = (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-2.5 px-3 py-2 sm:py-1.5 rounded-lg border transition-all ${
        ownerBiddingEnabled
          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
          : "bg-red-500/10 border-red-500/30 text-red-300"
      }`}
    >
      <div className="flex items-start sm:items-center gap-2 min-w-0">
        <span className="text-sm shrink-0 leading-none mt-0.5 sm:mt-0">
          {ownerBiddingEnabled ? "🟢" : "🔴"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] sm:text-xs font-black tracking-wide uppercase whitespace-nowrap">
              {ownerBiddingEnabled ? "OWNER BIDDING ENABLED" : "OWNER BIDDING DISABLED"}
            </span>
            <span
              className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase whitespace-nowrap shrink-0 ${
                ownerBiddingEnabled
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  : "bg-red-500/20 text-red-300 border border-red-500/30"
              }`}
            >
              {ownerBiddingEnabled ? "Online Active" : "Paddle Mode"}
            </span>
          </div>
          <p className="text-[11px] sm:text-[10px] text-white/60 sm:text-white/50 sm:truncate leading-snug mt-0.5 sm:mt-0">
            {ownerBiddingEnabled
              ? "Team owners can submit bids from mobile devices."
              : "Online bids blocked. Conduct physically & use Manual Sell."}
          </p>
        </div>
      </div>
      <Button
        size="sm"
        disabled={controlsLocked || updateAuctionSettingsMut.isPending}
        onClick={handleToggleOwnerBidding}
        className={`w-full sm:w-auto shrink-0 font-bold text-[11px] h-8 sm:h-7 px-2.5 rounded border transition-all ${
          ownerBiddingEnabled
            ? "bg-red-600/20 hover:bg-red-600/30 text-red-300 border-red-500/40"
            : "bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/40"
        }`}
      >
        {updateAuctionSettingsMut.isPending
          ? "Updating…"
          : ownerBiddingEnabled
          ? "Disable Bidding"
          : "Enable Bidding"}
      </Button>
    </div>
  );

  const currentPlayerAndBidCards = (
    /* Player card: full-bleed photo + bottom gradient identity. Bid column stays action-focused. */
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-2 lg:gap-3 items-stretch">
      <AnimatePresence mode="wait">
        {hasPlayer ? (
          <motion.div
            key={state?.currentPlayer?.id}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
            className={`relative rounded-xl border overflow-hidden min-h-[110px] lg:min-h-[135px] bg-card flex flex-row items-stretch transition-all ${isPlayerRevealing ? "border-yellow-400 shadow-[0_0_24px_rgba(234,179,8,0.35)]" : "border-white/10"}`}
          >
            {isPlayerRevealing && (
              <div className="absolute top-1 right-2 z-20 flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-400 text-black text-[9px] font-black uppercase tracking-wider animate-pulse">
                <Shuffle className="w-2.5 h-2.5" />
                <span>Player Reveal on LED</span>
              </div>
            )}
            {/* Dedicated player portrait frame — preserves exact 4:5 crop with centered alignment */}
            <div className="relative w-[95px] sm:w-[115px] lg:w-[130px] shrink-0 bg-black/40 overflow-hidden border-r border-white/10 flex items-center justify-center">
              {state?.currentPlayer?.photoUrl ? (
                <img
                  src={cldUrl(state.currentPlayer.photoUrl, "playerCard")}
                  alt={state.currentPlayer.name}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-white/5">
                  <User className="w-8 h-8 lg:w-10 lg:h-10 text-white/20" />
                </div>
              )}
            </div>

            {/* Player details on right — un-obscured with clear contrast */}
            <div className="flex-1 flex flex-col justify-between p-2 lg:p-2.5 min-w-0 bg-gradient-to-r from-card to-card/90">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-white/70 truncate drop-shadow-sm">
                  #{state?.currentPlayer?.id}
                  {state?.currentPlayer?.jerseyNumber ? (
                    <span className="ml-1.5 font-mono tracking-normal text-white/55">· J{state.currentPlayer.jerseyNumber}</span>
                  ) : null}
                  {state?.currentPlayer?.categoryId && categoryMap[state.currentPlayer.categoryId] && (
                    <span className="ml-1.5 tracking-normal font-semibold normal-case" style={{ color: categoryMap[state.currentPlayer.categoryId].colorCode || undefined }}>
                      · {categoryMap[state.currentPlayer.categoryId].name}
                    </span>
                  )}
                </p>
                <h2
                  className="text-sm sm:text-base lg:text-lg font-display font-black leading-tight text-white line-clamp-1 mt-0.5"
                  style={{ textShadow: "0 1px 6px rgba(0,0,0,0.65)" }}
                >
                  {state?.currentPlayer?.name}
                </h2>
                {(state?.currentPlayer?.age || state?.currentPlayer?.city) && (
                  <p className="text-[10px] text-white/50 truncate mt-0.5">
                    {[
                      state?.currentPlayer?.age ? `Age ${state.currentPlayer.age}` : null,
                      state?.currentPlayer?.city || null,
                    ].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>

              <div className="mt-1 pt-1 border-t border-white/10 flex items-end justify-between gap-1.5">
                <div className="min-w-0">
                  <p className="text-[8px] font-bold uppercase tracking-[0.12em] text-white/45">Base</p>
                  <p
                    className="text-base lg:text-lg font-display font-black text-emerald-400 leading-none tabular-nums"
                    style={{ textShadow: "0 1px 8px rgba(0,0,0,0.55)" }}
                  >
                    {formatAmount(state?.currentPlayer?.basePrice || 0)}
                  </p>
                </div>
                <p className="text-[10px] text-white/45 text-right shrink-0 pb-0.5">
                  +{formatShort(increment)}/raise
                </p>
              </div>

              <OperatorPlayerAuctionHistory
                tournamentId={tournament?.id}
                playerId={state?.currentPlayer?.id}
                features={(tournament as any)?.featuresJson ?? (tournament as any)?.features}
                unit={tournament?.auctionUnit}
              />
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="no-player"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="rounded-xl border border-white/8 bg-card flex items-center justify-center min-h-[110px] lg:min-h-[135px] text-white/40 text-xs text-center px-2 lg:px-4"
          >
            {isCompleted
              ? "Auction concluded — all squad assignments finalized."
              : mainRoundExhausted
                ? unsoldPlayers.length === 0
                  ? "All players sold! Ready to conclude auction."
                  : `${unsoldPlayers.length} unsold player(s) remaining. Conclude or bring unsold.`
                : isActive
                  ? "Click Next Player to load a player"
                  : "Start the auction to begin"}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-col rounded-xl border border-white/8 bg-card overflow-hidden min-w-0">
        <div className="flex flex-col items-center justify-center flex-1 py-1.5 px-2 lg:py-2 text-center min-w-0">
          <p className="text-[8px] lg:text-[9px] font-black uppercase tracking-[0.18em] text-white/30 mb-0.5">Current Bid</p>
          <motion.div
            key={state?.currentBid}
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 300 }}
            className="text-xl sm:text-2xl lg:text-3xl font-display font-black text-yellow-400 leading-none mb-0.5 lg:mb-1"
            style={{ textShadow: "0 0 24px rgba(250,204,21,0.35)" }}
          >
            {formatAmount(state?.currentBid || 0)}
          </motion.div>
          {hasBid ? (
            <div className="flex items-center gap-1.5 justify-center min-w-0 max-w-full">
              <div className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ backgroundColor: state?.currentBidTeamColor || "#fff" }} />
              <span className="text-xs font-bold truncate" style={{ color: state?.currentBidTeamColor || "inherit" }}>
                {state?.currentBidTeamName}
              </span>
            </div>
          ) : hasPlayer ? (
            <p className="text-[10px] text-white/25">No bid yet</p>
          ) : null}
        </div>
        <div className="border-t border-white/8 p-1.5 lg:p-2 min-w-0">
          <CircularTimer
            endsAt={state?.timerEndsAt}
            totalSeconds={activeTimerSecsNum}
            running={timerActive}
            embedded
          />
        </div>
      </div>
    </div>
  );

  const reauctionLastPlayerButton = (
    <button
      onClick={() => void handleInstantReauction()}
      disabled={controlsLocked || !canReauctionLastSale || reAuction.isPending}
      title={
        isPaused
          ? "Resume auction before re-auctioning"
          : hasPlayer
          ? "Finish or defer the current player before re-auctioning the last sale"
          : !lastSoldPlayer
          ? "Available only immediately after a sale, before the next player is loaded"
          : `Reverse ${lastSoldPlayer.name}'s sale and start a reauction [Z]`
      }
      className="w-full flex flex-row items-center justify-center gap-2 py-1 px-3 rounded-lg border border-orange-500/35 bg-orange-500/10 text-orange-300 font-bold text-xs transition-all disabled:opacity-30 disabled:cursor-not-allowed hover:bg-orange-500/20"
    >
      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
      <span>Reauction Last Player</span>
      <span className="text-[10px] font-normal opacity-55">
        {isPaused
          ? "Resume first [Z]"
          : hasPlayer
          ? "Player on block [Z]"
          : !lastSoldPlayer
          ? "No recent sale [Z]"
          : "Undo last sale [Z]"}
      </span>
    </button>
  );

  /* Mobile: compact action chips (min 48px). Desktop keeps labeled cards with compact padding. */
  const primaryActionsGrid = (
    <div className="grid grid-cols-4 gap-1.5 lg:gap-2">
      {[
        {
          label: "SOLD",
          shortLabel: "SOLD",
          icon: CheckCircle,
          sub: isPaused ? "Resume first [S]" : timerActive ? "Pause bid first [S]" : !hasBid ? "Bid first [S]" : `${state?.currentBidTeamName ?? ""} [S]`.trim(),
          title: isPaused ? "Resume auction before concluding a player" : timerActive ? "Pause current bid first, then click SOLD" : !hasBid ? "Place a bid first — use Start Bidding, then a team bid button" : undefined,
          disabled: controlsLocked || isPaused || !hasBid || timerActive || sellPlayer.isPending,
          onClick: handleSell,
          bg: "bg-green-600/15", border: "border-green-600/50", text: "text-green-400",
        },
        {
          label: "UNSOLD",
          shortLabel: "UNSOLD",
          icon: XCircle,
          sub: isPaused ? "Resume first [U]" : timerActive ? "Pause bid first [U]" : hasBid ? "Bid active [U]" : "No bid [U]",
          title: isPaused ? "Resume auction before concluding a player" : timerActive ? "Pause current bid first" : hasBid ? "Cannot mark unsold while a bid is active. Mark SOLD or DEFER." : undefined,
          disabled: controlsLocked || isPaused || !hasPlayer || timerActive || hasBid || markUnsold.isPending,
          onClick: handleUnsold,
          bg: "bg-red-600/10", border: "border-red-600/45", text: "text-red-400",
        },
        {
          label: "DEFER",
          shortLabel: "DEFER",
          icon: Hourglass,
          sub: isPaused ? "Resume first [D]" : timerActive ? "Pause bid first [D]" : "Return back to Available Pool(D)",
          title: isPaused ? "Resume auction before deferring a player" : timerActive ? "Pause current bid first" : !hasPlayer ? "Load a player with Next Player first" : undefined,
          disabled: controlsLocked || isPaused || !hasPlayer || timerActive || deferPlayerMut.isPending,
          onClick: handleDeferPlayer,
          bg: "bg-yellow-500/10", border: "border-yellow-500/40", text: "text-yellow-400",
        },
        {
          label: "SELL MANUALLY",
          shortLabel: "MANUAL",
          icon: Settings2,
          sub: isPaused ? "Resume first [M]" : timerActive ? "Pause bid first [M]" : "Set amount [M]",
          title: isPaused ? "Resume auction before manual sell" : timerActive ? "Pause current bid first" : undefined,
          disabled: controlsLocked || isPaused || !hasPlayer || timerActive,
          onClick: openManualSellDialog,
          bg: "bg-white/5", border: "border-white/15", text: "text-white/70",
        },
      ].map(({ label, shortLabel, icon: Icon, sub, title, disabled, onClick, bg, border, text }) => (
        <button
          key={label}
          disabled={disabled}
          onClick={onClick}
          title={title}
          className={`col-span-1 flex flex-col items-center justify-center gap-0.5 min-h-[42px] lg:min-h-0 py-1.5 lg:py-2 rounded-lg lg:rounded-xl border font-bold text-[10px] lg:text-xs transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${bg} ${border} ${text} lg:hover:scale-[1.01]`}
        >
          <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          <span className="lg:hidden">{shortLabel}</span>
          <span className="hidden lg:inline">{label}</span>
          <span className="hidden lg:inline text-[9px] font-normal opacity-55 leading-none">{sub}</span>
        </button>
      ))}
    </div>
  );

  /* Priority: Next Player (largest) → Start Bidding → compact Sold/Unsold row above */
  const nextPlayerAndStartRow = (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-1.5 lg:gap-2">
      {mainRoundExhausted && !hasPlayer ? (
        <button
          disabled={controlsLocked || concludeAuctionMut.isPending}
          onClick={() => setConcludeDialogOpen(true)}
          className={`lg:col-span-3 flex items-center justify-center gap-2 min-h-[48px] lg:min-h-0 py-2.5 lg:py-3 rounded-xl font-display font-black text-base lg:text-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed text-white cursor-pointer ${
            unsoldPlayers.length === 0
              ? "bg-emerald-600 hover:bg-emerald-500 shadow-[0_0_16px_rgba(16,185,129,0.35)]"
              : "bg-orange-600 hover:bg-orange-500 shadow-[0_0_16px_rgba(234,88,12,0.35)]"
          }`}
        >
          <CheckCircle className="w-5 h-5" />
          {unsoldPlayers.length === 0 ? "ALL PLAYERS SOLD · CONCLUDE AUCTION" : "ROUND COMPLETE · CONCLUDE AUCTION"}
        </button>
      ) : (
        <button
          disabled={controlsLocked || !isActive || hasPlayer || timerActive || nextPlayer.isPending || isPlayerRevealing || selectionMode === "manual"}
          onClick={() => handleNextPlayer(selectionMode === "random" ? "random" : "sequential")}
          title={hasPlayer ? "Sold, unsold, or defer the current player first" : timerActive ? "Stop bidding first" : selectionMode === "manual" ? "Manual Pick mode — click 'Go' on a player in the queue" : undefined}
          className="lg:col-span-3 flex items-center justify-center gap-2 min-h-[48px] lg:min-h-0 py-2.5 lg:py-3 rounded-xl font-display font-black text-base lg:text-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-yellow-400 text-black hover:bg-yellow-300 enabled:shadow-[0_0_16px_rgba(234,179,8,0.3)]"
        >
          {selectionMode === "random" ? <Shuffle className="w-4 h-4 lg:w-5 lg:h-5" /> : <SkipForward className="w-4 h-4 lg:w-5 lg:h-5" />}
          NEXT PLAYER
          {nextPlayer.isPending || isPlayerRevealing
            ? <span className="text-xs font-normal opacity-60">{isPlayerRevealing ? "LED reveal…" : "Loading…"}</span>
            : selectionMode === "random"
            ? <span className="text-xs font-normal opacity-60">(Random)</span>
            : selectionMode === "manual"
            ? <span className="text-xs font-normal opacity-60">(Pick from Queue)</span>
            : <span className="hidden lg:inline text-xs font-normal opacity-60 font-mono">N</span>
          }
        </button>
      )}

      {timerActive ? (
        <button
          onClick={handleStopTimer}
          disabled={stopTimerMut.isPending}
          title="Freeze current player, bid, and timer — for disputes or interruptions"
          className="lg:col-span-2 flex items-center justify-center gap-2 min-h-[44px] lg:min-h-0 py-2 lg:py-2.5 rounded-xl font-display font-black text-xs lg:text-sm transition-all disabled:opacity-40 bg-yellow-500/15 border border-yellow-400/50 text-yellow-300 hover:bg-yellow-500/25"
        >
          <Pause className="w-4 h-4" />
          <span className="lg:hidden">PAUSE BID</span>
          <span className="hidden lg:inline">PAUSE CURRENT BID</span>
        </button>
      ) : mainRoundExhausted && !hasPlayer && unsoldPlayers.length > 0 ? (
        <button
          onClick={() => setShowBatchReAuctionConfirm(true)}
          disabled={bringUnsoldDisabled}
          title="Return unsold players to available pool for re-auction"
          className="lg:col-span-2 flex items-center justify-center gap-2 min-h-[44px] lg:min-h-0 py-2 lg:py-2.5 rounded-xl font-display font-black text-xs lg:text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-orange-600/90 text-white hover:bg-orange-500 enabled:shadow-[0_0_14px_rgba(234,88,12,0.3)] cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          BRING UNSOLD ({unsoldPlayers.length})
        </button>
      ) : (
        <button
          onClick={handleStartBiddingClick}
          disabled={!hasPlayer || !isActive || startTimerMut.isPending || isPlayerRevealing}
          title={isPlayerRevealing ? "Wait for the player reveal to finish" : isPaused ? "Resume auction before starting bidding" : undefined}
          className="lg:col-span-2 flex items-center justify-center gap-2 min-h-[44px] lg:min-h-0 py-2 lg:py-2.5 rounded-xl font-display font-black text-xs lg:text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-green-600 text-white hover:bg-green-500 enabled:shadow-[0_0_14px_rgba(16,185,129,0.3)]"
        >
          <Play className="w-4 h-4" />
          {currentBidPaused ? "RESUME BIDDING" : "START BIDDING"}
        </button>
      )}
    </div>
  );

  const quickBidSection = teams && teams.length > 0 && (
    <div>
      <p className="text-[9px] font-bold uppercase tracking-wider text-white/35 mb-1">
        Quick Bid · Next: <span className="text-yellow-400 font-mono">{formatShort(nextBidAmount)}</span>
      </p>
      {/* Mobile: compact chips (code + max bid). Desktop: existing cards with logos. */}
      <div className="flex flex-wrap gap-1.5 lg:hidden">
        {teams.map(team => {
          const purseData = teamPurses?.find(p => p.teamId === team.id);
          const capacity = purseData?.effectiveCapacity ?? team.purse;
          const maxAllowedBid = purseData?.maxAllowedBid ?? (capacity - (team.purseUsed || 0));
          const bought = purseData?.playersBought ?? 0;
          const maxSquad = purseData?.maximumSquadSize ?? 0;
          const maxReached = maxSquad > 0 && bought >= maxSquad;
          const isLeading = state?.currentBidTeamId === team.id;
          const isTrialRestricted = !isTeamEligibleForTrialAuction(team.id, {
            licenseStatus,
            trialTeamIds,
          });
          const canBid = isActive && hasPlayer && timerActive && maxAllowedBid >= nextBidAmount && !!team.isBiddingEnabled && !isLeading && !isTrialRestricted && !maxReached && !controlsLocked && !bidGateLocked;
          const code = (team.shortCode || team.name).slice(0, 4).toUpperCase();
          const tooltipText = `${team.name}${team.shortCode ? ` (${team.shortCode})` : ""} · ${
            isLeading ? "Currently Leading" : maxReached ? "Squad Full" : isTrialRestricted ? "Trial Locked" : canBid ? `Click to Bid ${formatShort(nextBidAmount)}` : `Purse low (${formatShort(maxAllowedBid)} max)`
          }`;
          return (
            <button
              key={team.id}
              disabled={!canBid}
              onClick={() => handleBid(team.id)}
              title={tooltipText}
              className={`inline-flex items-center gap-1.5 h-10 px-2.5 rounded-md border text-left transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                isLeading ? "border-yellow-400/50 bg-yellow-400/10" : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <span className="text-[11px] font-bold text-white/80 tabular-nums">{code}</span>
              <span className={`text-[11px] font-mono font-semibold ${maxReached ? "text-red-400" : "text-white/55"}`}>
                {maxReached ? "FULL" : formatShort(maxAllowedBid)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="hidden lg:grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {teams.map(team => {
          const purseData = teamPurses?.find(p => p.teamId === team.id);
          const capacity = purseData?.effectiveCapacity ?? team.purse;
          const maxAllowedBid = purseData?.maxAllowedBid ?? (capacity - (team.purseUsed || 0));
          const reserved  = purseData?.futureReservePurse ?? purseData?.reservePurse ?? 0;
          const slotsNeeded = purseData?.futureSlotsRequired ?? purseData?.slotsRequired ?? 0;
          const bought    = purseData?.playersBought ?? 0;
          const maxSquad  = purseData?.maximumSquadSize ?? 0;
          const maxReached = maxSquad > 0 && bought >= maxSquad;
          const isLeading = state?.currentBidTeamId === team.id;
          const nextBid   = nextBidAmount;
          const isTrialRestricted = !isTeamEligibleForTrialAuction(team.id, {
            licenseStatus,
            trialTeamIds,
          });
          const canBid = isActive && hasPlayer && timerActive && maxAllowedBid >= nextBid && !!team.isBiddingEnabled && !isLeading && !isTrialRestricted && !maxReached && !controlsLocked && !bidGateLocked;
          const tooltipText = `${team.name}${team.shortCode ? ` (${team.shortCode})` : ""} · ${
            isLeading ? "Currently Leading" : maxReached ? "Squad Full" : isTrialRestricted ? "Trial Locked" : canBid ? `Click to Bid ${formatShort(nextBid)}` : `Purse low (${formatShort(maxAllowedBid)} max)`
          }`;
          return (
            <button
              key={team.id}
              disabled={!canBid}
              onClick={() => handleBid(team.id)}
              title={tooltipText}
              className={`relative px-2.5 py-2 rounded-lg border text-left transition-all ${isLeading ? "border-yellow-400 bg-yellow-400/15 ring-1 ring-yellow-400/40" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"} ${!canBid ? "opacity-35 cursor-not-allowed" : "cursor-pointer"}`}
              style={{ borderLeftWidth: "3px", borderLeftColor: team.color || (isLeading ? "#facc15" : "#3b82f6") }}
            >
              {isLeading && (
                <div className="absolute top-1.5 right-2 flex items-center gap-0.5">
                  <span className="w-1.5 h-1.5 rounded-full animate-pulse bg-yellow-400" />
                  <span className="text-[8px] font-bold text-yellow-300">LEAD</span>
                </div>
              )}
              {isTrialRestricted && (
                <div className="absolute inset-0 rounded-lg bg-background/60 flex items-center justify-center">
                  <span className="text-[8px] font-bold text-yellow-400/70 uppercase">Trial</span>
                </div>
              )}
              {maxReached && !isTrialRestricted && (
                <div className="absolute top-1.5 right-2"><span className="text-[8px] font-bold text-red-400 uppercase">Full</span></div>
              )}
              <div className="flex items-center gap-1.5 mb-0.5 min-w-0 pr-8">
                {team.logoUrl ? (
                  <img src={team.logoUrl} alt={team.name} className="w-4 h-4 rounded object-contain flex-shrink-0" />
                ) : (
                  <div className="w-4 h-4 rounded flex items-center justify-center text-[8px] font-mono font-bold flex-shrink-0" style={{ backgroundColor: `${team.color}33`, color: team.color || "#fff" }}>
                    {team.shortCode?.slice(0, 2) || team.name.slice(0, 2)}
                  </div>
                )}
                <span className="text-xs font-bold truncate text-white/90" title={team.name}>
                  {team.name || team.shortCode}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-white/45">
                <span>{formatShort(maxAllowedBid)} max</span>
                {reserved > 0 && (
                  <span title={`${formatShort(reserved)} reserved for ${slotsNeeded} slot${slotsNeeded !== 1 ? "s" : ""}`} className="flex-shrink-0">
                    <ShieldAlert className="w-2.5 h-2.5 text-yellow-400/70 inline ml-0.5" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const subtleEngineWatermark = (
    <div
      aria-hidden="true"
      className="pt-4 pb-1 flex flex-col items-center justify-center pointer-events-none select-none opacity-80 transition-opacity"
    >
      <span className="text-[9px] font-bold tracking-[0.28em] text-white/70 uppercase leading-none">
        Powered by
      </span>
      <img
        src={brandLogoSrc}
        alt={brandName || "BidWar"}
        className="h-7 sm:h-8 max-w-[140px] object-contain my-1 filter drop-shadow-md"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).src = "/assets/branding/bidwar-reverse-logo-official.png";
        }}
      />
      <span className="text-[9px] font-black tracking-[0.32em] text-white/60 uppercase leading-none">
        Engine
      </span>
    </div>
  );

  const preAuctionReadinessIssues = useMemo(() => {
    if (!isPreAuction || !tournament || !Array.isArray(teams) || !Array.isArray(players)) {
      return [];
    }
    const input = tournamentToReadinessInput(
      tournament,
      teams.length,
      players.length,
    );
    return validateAuctionReadiness(input, isTrialMode ? "trial" : "live");
  }, [isPreAuction, tournament, teams, players, isTrialMode]);

  const preAuctionLaunchpad = (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="rounded-2xl border border-emerald-500/35 bg-gradient-to-b from-emerald-950/30 via-card to-card p-4 sm:p-7 shadow-2xl relative overflow-hidden flex flex-col justify-between"
    >
      {/* Ambient background glow */}
      <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10">
        {/* Header Badge & Auction Code */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/25">
              Pre-Auction Stage · Ready to Launch
            </span>
          </div>

          {(tournament as { auctionCode?: string | null } | undefined)?.auctionCode && (
            <div className="flex items-center gap-1.5 text-xs text-white/50">
              <span>Code:</span>
              <span className="font-mono font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded text-[11px]">
                {(tournament as { auctionCode?: string | null }).auctionCode}
              </span>
            </div>
          )}
        </div>

        {/* Hero Headline */}
        <div className="pt-4 pb-5 text-center sm:text-left">
          <h2 className="text-xl sm:text-2xl font-display font-black text-white tracking-tight">
            Ready to Start the Auction?
          </h2>
          <p className="text-xs sm:text-sm text-white/60 mt-1 max-w-xl leading-relaxed">
            All teams and player pools are staged. Launching the auction will synchronize venue LED screens, connect team owner mobile pads, and open the player nomination deck.
          </p>
        </div>

        {/* Pre-Flight Vitals Grid (4 informative cards) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 mb-5">
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-left">
            <div className="flex items-center gap-1.5 text-white/40 mb-1">
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-[9px] font-black uppercase tracking-wider">Teams</span>
            </div>
            <p className="text-sm sm:text-base font-bold text-white leading-tight">
              {teams?.length || 0} Registered
            </p>
            <p className="text-[10px] text-white/40 truncate mt-0.5">
              Purses configured
            </p>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-left">
            <div className="flex items-center gap-1.5 text-white/40 mb-1">
              <Trophy className="w-3.5 h-3.5 text-yellow-400" />
              <span className="text-[9px] font-black uppercase tracking-wider">Player Pool</span>
            </div>
            <p className="text-sm sm:text-base font-bold text-white leading-tight">
              {available.length} Available
            </p>
            <p className="text-[10px] text-white/40 truncate mt-0.5">
              {allPlayers.length} total players
            </p>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-left">
            <div className="flex items-center gap-1.5 text-white/40 mb-1">
              {selectionMode === "random" ? (
                <Shuffle className="w-3.5 h-3.5 text-purple-400" />
              ) : (
                <SkipForward className="w-3.5 h-3.5 text-purple-400" />
              )}
              <span className="text-[9px] font-black uppercase tracking-wider">Draw Mode</span>
            </div>
            <p className="text-sm sm:text-base font-bold text-white capitalize leading-tight">
              {selectionMode === "random" ? "Random Draw" : selectionMode === "manual" ? "Manual Pick" : "Sequential"}
            </p>
            <p className="text-[10px] text-white/40 truncate mt-0.5">
              {activeCategoryIds?.length ? `${activeCategoryIds.length} categories` : "All categories"}
            </p>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-left">
            <div className="flex items-center gap-1.5 text-white/40 mb-1">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[9px] font-black uppercase tracking-wider">Owner Bidding</span>
            </div>
            <p className="text-sm sm:text-base font-bold text-white leading-tight">
              {tournament?.ownerBiddingEnabled ? "Online Active" : "Auctioneer Only"}
            </p>
            <p className="text-[10px] text-white/40 truncate mt-0.5">
              {tournament?.ownerBiddingEnabled ? "Phones enabled" : "Paddle mode"}
            </p>
          </div>
        </div>

        {/* Readiness Warning / Green Health Pill */}
        {preAuctionReadinessIssues.length > 0 ? (
          <div className="mb-5 p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs text-amber-200 font-medium">
                {preAuctionReadinessIssues.length} item{preAuctionReadinessIssues.length !== 1 ? "s" : ""} need attention before official launch
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setReadinessIssues(preAuctionReadinessIssues);
                setReadinessModalOpen(true);
              }}
              className="text-xs font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer shrink-0"
            >
              Review checklist →
            </button>
          </div>
        ) : (
          <div className="mb-5 p-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>All pre-flight rules validated (squad sizes, budgets, and player pool ready).</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setReadinessIssues([]);
                setReadinessModalOpen(true);
              }}
              className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 underline cursor-pointer shrink-0"
            >
              View checklist
            </button>
          </div>
        )}
      </div>

      {/* Grand CTA Area */}
      <div className="pt-2 text-center relative z-10">
        <button
          type="button"
          onClick={handleStartAuction}
          disabled={controlsLocked || startAuction.isPending}
          className="w-full sm:w-auto sm:min-w-[300px] h-12 sm:h-16 px-6 sm:px-8 rounded-xl bg-gradient-to-r from-emerald-500 via-green-500 to-emerald-600 hover:from-emerald-400 hover:to-green-500 text-black font-display font-black text-base sm:text-xl shadow-[0_0_35px_rgba(16,185,129,0.35)] hover:shadow-[0_0_50px_rgba(16,185,129,0.55)] active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2.5 sm:gap-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mx-auto"
        >
          <Play className="w-6 h-6 fill-current" />
          <span>{startAuction.isPending ? "Starting Auction…" : "START LIVE AUCTION"}</span>
        </button>

        <p className="text-[11px] text-white/40 mt-2.5">
          Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white/70 text-[10px]">Enter</kbd> or click to begin the auction
        </p>
      </div>
    </motion.div>
  );

  const headerSessionAction = mainRoundExhausted ? (
    <button
      type="button"
      className={`h-10 px-2.5 flex items-center gap-1 text-[11px] font-semibold rounded-md border text-white disabled:opacity-50 cursor-pointer ${
        unsoldPlayers.length === 0
          ? "border-emerald-500/50 bg-emerald-600 hover:bg-emerald-500 shadow-sm"
          : "border-white/20 text-white/80 active:bg-white/8"
      }`}
      onClick={() => setConcludeDialogOpen(true)}
      disabled={concludeAuctionMut.isPending}
    >
      <CheckCircle className="w-3.5 h-3.5" />
      Conclude
    </button>
  ) : isPreAuction ? (
    <button
      type="button"
      className="h-9 sm:h-10 px-2.5 sm:px-3 flex items-center gap-1.5 text-[11px] sm:text-xs font-bold rounded-md bg-emerald-600 active:bg-emerald-500 text-white shadow-sm ring-1 ring-emerald-400/40 disabled:opacity-50 whitespace-nowrap"
      onClick={handleStartAuction}
      disabled={controlsLocked || startAuction.isPending}
      title="Launch Live Auction"
    >
      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
      <span className="sm:hidden">Start Live</span>
      <span className="hidden sm:inline">Start Live Auction</span>
    </button>
  ) : isPaused ? (
    <button
      type="button"
      className="h-10 px-2.5 flex items-center gap-1 text-[11px] font-semibold rounded-md bg-green-600 text-white disabled:opacity-50"
      onClick={handleStartAuction}
      disabled={controlsLocked || startAuction.isPending}
    >
      <Play className="w-3.5 h-3.5" />
      Resume
    </button>
  ) : isActive ? (
    <button
      type="button"
      className="h-10 px-2.5 flex items-center gap-1 text-[11px] font-semibold rounded-md border border-yellow-500/50 text-yellow-400 active:bg-yellow-500/10 disabled:opacity-50"
      onClick={async () => {
        if (controlsLocked || pauseAuction.isPending) return;
        const result = await pauseAuction.mutateAsync({ tournamentId });
        applyMutationResult(result);
      }}
      disabled={controlsLocked || pauseAuction.isPending}
      title="Pause the entire auction for a break"
    >
      <Pause className="w-3.5 h-3.5" />
      Pause
    </button>
  ) : null;

  return (
    <OperatorLayout
      tournamentId={tournamentId}
      connectionStatus={connectionStatus}
      feedState={feed.state}
      secondsSinceLastActivity={feed.secondsSinceLastActivity}
      auctionStatus={state?.status || "idle"}
      isTrialMode={isTrialMode}
      soldCount={state?.soldPlayersCount || 0}
      remainingCount={state?.remainingPlayersCount || 0}
      headerSessionAction={headerSessionAction}
      headerMobileAction={
        <a
          href={`/tournament/${tournamentId}/auction?v=2`}
          className="inline-flex items-center gap-1 h-8 px-2 rounded-md text-[11px] font-bold text-amber-300 bg-amber-400/15 border border-amber-400/35 hover:bg-amber-400/25 transition-all whitespace-nowrap"
          title="Switch to modern V2 Tactical Console"
        >
          ⚡ V2
        </a>
      }
    >
      <div className="flex flex-col h-full overflow-hidden bg-transparent text-foreground">

        <DisplayConnectionBanner
          feedState={feed.state}
          secondsSinceLastActivity={feed.secondsSinceLastActivity}
          placement="inline"
        />

        <LocalOperatorPinBar tournamentId={tournamentId} />

        {/* Phase 4: nuanced lock-state banners (fail-closed, retrying, locked with takeover) */}
        {operatorLockStatus === "retrying" && (
          <div className="flex-shrink-0 flex items-center gap-2 px-3 py-1.5 text-xs border-b z-20 bg-yellow-500/10 border-yellow-500/25 text-yellow-300">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 animate-pulse" />
            Acquiring operator lock… (network issue — retrying)
          </div>
        )}

        {operatorLockStatus === "locked" && (
          <div className="flex-shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 text-xs border-b z-20 bg-orange-500/10 border-orange-500/25 text-orange-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              Read-only — another operator tab is controlling this auction.
            </div>
            <button
              onClick={() => { void operatorTakeover(); }}
              className="ml-2 px-2 py-0.5 rounded text-xs font-semibold bg-orange-500/20 hover:bg-orange-500/40 border border-orange-500/40 transition-colors"
              title="Force-take control of this auction (use only if the other tab is unresponsive)"
            >
              Take Over
            </button>
          </div>
        )}

        {operatorLockStatus === "unavailable" && (
          <div className="flex-shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 text-xs border-b z-20 bg-yellow-500/10 border-yellow-500/25 text-yellow-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              Read-only — could not verify operator lock (network issue).
            </div>
            <button
              onClick={() => { void operatorTakeover(); }}
              className="ml-2 px-2 py-0.5 rounded text-xs font-semibold bg-yellow-500/20 hover:bg-yellow-500/40 border border-yellow-500/40 transition-colors"
              title="Retry taking control of this auction"
            >
              Retry
            </button>
          </div>
        )}

        {isPaused && (
          <div className="flex-shrink-0 flex flex-col items-center justify-center gap-1 lg:gap-2 px-3 py-2 lg:px-4 lg:py-8 border-b border-yellow-500/40 lg:border-b-2 lg:border-amber-500/50 bg-yellow-500/10 lg:bg-gradient-to-b lg:from-amber-500/20 lg:to-amber-500/8 z-20">
            <div className="flex items-center gap-2 lg:gap-3">
              <Pause className="w-4 h-4 lg:w-9 lg:h-9 text-yellow-300 flex-shrink-0" />
              <span className="font-display font-black text-sm lg:text-4xl tracking-wider text-yellow-200 uppercase">
                AUCTION PAUSED
              </span>
            </div>
            <p className="hidden lg:block text-sm sm:text-base text-amber-100/75 font-medium">
              Resume Auction to continue.
            </p>
          </div>
        )}

        {mainRoundExhausted && !isPaused && (
          <div className={`flex-shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 border-b z-20 ${
            unsoldPlayers.length === 0
              ? "border-emerald-500/30 bg-emerald-500/10"
              : "border-orange-500/30 bg-orange-500/10"
          }`}>
            <div className="min-w-0">
              <p className={`text-sm font-bold ${unsoldPlayers.length === 0 ? "text-emerald-300" : "text-orange-200"}`}>
                {unsoldPlayers.length === 0 ? "All players sold" : "Main round complete"}
              </p>
              <p className={`text-xs ${unsoldPlayers.length === 0 ? "text-emerald-100/70" : "text-orange-100/70"}`}>
                {unsoldPlayers.length === 0
                  ? "Every available player has been sold to teams. Conclude the auction to finalize squad rosters."
                  : `${unsoldPlayers.length} unsold player${unsoldPlayers.length !== 1 ? "s" : ""} remaining — bring them back or conclude the auction.`
                }
              </p>
            </div>
            <button
              type="button"
              className={`h-8 px-3.5 w-full sm:w-auto justify-center flex items-center gap-1.5 text-xs font-bold rounded-md text-white shadow-sm transition-all cursor-pointer shrink-0 ${
                unsoldPlayers.length === 0 ? "bg-emerald-600 hover:bg-emerald-500" : "bg-orange-600 hover:bg-orange-500"
              }`}
              onClick={() => setConcludeDialogOpen(true)}
              disabled={concludeAuctionMut.isPending}
            >
              <CheckCircle className="w-3.5 h-3.5" />
              {concludeAuctionMut.isPending ? "Concluding…" : "Conclude Auction"}
            </button>
          </div>
        )}

        {isCompleted && (
          <div className="flex-shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-blue-500/30 bg-blue-500/10 z-20">
            <div className="min-w-0">
              <p className="text-sm font-bold text-blue-200">Auction Concluded</p>
              <p className="text-xs text-blue-100/70">
                All player assignments and squad rosters are finalized. You can review team rosters and tournament debrief in Overview.
              </p>
            </div>
            <Link
              to={`/tournament/${tournamentId}`}
              className="h-8 px-3.5 w-full sm:w-auto justify-center flex items-center gap-1.5 text-xs font-bold rounded-md bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition-all shrink-0"
            >
              View Overview →
            </Link>
          </div>
        )}

        {/* ══════════ AUCTION CONTROL BAR (desktop only — session + LED/OBS) ═ */}
        {/* Mobile/tablet: Pause/Start lives in OperatorLayout header; Broadcast tab owns LED/OBS. */}
        <div className="hidden lg:flex flex-shrink-0 items-center gap-2 px-3 py-1.5 bg-card/90 border-b border-white/8 flex-wrap min-h-[44px] z-10">

          {/* Stats — mirrored in the persistent mobile app header, so desktop-only here */}
          <div className="hidden lg:flex items-center gap-2 text-xs font-medium flex-shrink-0">
            <span className="text-white/40">SOLD <span className="text-green-400 font-bold">{state?.soldPlayersCount || 0}</span></span>
            <span className="text-white/40 hidden sm:inline">UNSOLD <span className="text-red-400 font-bold">{state?.unsoldPlayersCount || 0}</span></span>
            <span className="text-white/40">LEFT <span className="text-white font-bold">{state?.remainingPlayersCount || 0}</span></span>
            {retainedPlayers.length > 0 && (
              <span className="text-white/40 hidden sm:inline">RET <span className="text-purple-400 font-bold">{retainedPlayers.length}</span></span>
            )}
          </div>

          {(tournament as { auctionCode?: string | null } | undefined)?.auctionCode && (
            <span className="font-mono text-xs tracking-widest text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded px-1.5 py-0.5 flex-shrink-0 hidden sm:inline">
              {(tournament as { auctionCode?: string | null }).auctionCode}
            </span>
          )}

          <div className="hidden lg:block w-px h-4 bg-white/12 flex-shrink-0" />

          {/* Category filter — full control lives in the Queue tab on mobile */}
          {categories && categories.length > 0 && (
            <button
              onClick={openCategoryFilter}
              disabled={timerActive}
              className={`hidden lg:flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-semibold transition-colors flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                activeCategoryIds && activeCategoryIds.length > 0
                  ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                  : "border-white/15 text-white/50 hover:text-white hover:bg-white/8"
              }`}
            >
              <Tag className="w-3 h-3" />
              {activeCategoryIds && activeCategoryIds.length > 0
                ? activeCategoryIds.length === 1 ? (categoryMap[activeCategoryIds[0]]?.name ?? "1 Category") : `${activeCategoryIds.length} Categories`
                : "All Categories"}
            </button>
          )}

          {/* Bring unsold back to pool — mirrored by "Re-auction all unsold" in the Queue tab on mobile */}
          {auctionLive && !isCompleted && (
            <button
              className="hidden lg:flex h-7 px-3 items-center gap-1.5 text-xs font-semibold rounded-md border border-orange-500/40 bg-orange-600/90 hover:bg-orange-500 text-white transition-all flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={() => setShowBatchReAuctionConfirm(true)}
              disabled={bringUnsoldDisabled}
              title={
                isPaused
                  ? "Resume auction before bringing unsold players back"
                  : unsoldPlayers.length === 0
                    ? "No unsold players in the pool"
                    : "Return unsold players to the available queue for re-auction"
              }
            >
              <RotateCcw className="w-3 h-3" />
              Bring Unsold{unsoldPlayers.length > 0 ? ` (${unsoldPlayers.length})` : ""}
            </button>
          )}

          {/* Start / Pause / Conclude (session-level) */}
          {mainRoundExhausted ? (
            <button
              className={`h-7 px-3 flex items-center gap-1.5 text-xs font-semibold rounded-md border transition-all flex-shrink-0 disabled:opacity-50 cursor-pointer ${
                unsoldPlayers.length === 0
                  ? "border-emerald-500/40 bg-emerald-600 hover:bg-emerald-500 text-white"
                  : "border-white/20 text-white/80 hover:bg-white/8"
              }`}
              onClick={() => setConcludeDialogOpen(true)}
              disabled={concludeAuctionMut.isPending}
            >
              <CheckCircle className="w-3 h-3" />
              Conclude Auction
            </button>
          ) : isPreAuction ? (
            <button
              className="h-7 px-3 flex items-center gap-1.5 text-xs font-bold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm ring-1 ring-emerald-400/40 transition-all flex-shrink-0 disabled:opacity-50"
              onClick={handleStartAuction}
              disabled={controlsLocked || startAuction.isPending}
              title="Launch Live Auction (also available on the center stage)"
            >
              <Play className="w-3 h-3 fill-current" />
              Start Live Auction
            </button>
          ) : isPaused ? (
            <button
              className="h-7 px-3 flex items-center gap-1.5 text-xs font-semibold rounded-md bg-green-600 hover:bg-green-500 text-white transition-all flex-shrink-0 disabled:opacity-50"
              onClick={handleStartAuction}
              disabled={controlsLocked || startAuction.isPending}
            >
              <Play className="w-3 h-3" />
              Resume Auction
            </button>
          ) : isActive ? (
            <button
              className="h-7 px-3 flex items-center gap-1.5 text-xs font-semibold rounded-md border border-yellow-500/50 text-yellow-400 hover:bg-yellow-500/10 transition-all flex-shrink-0"
              onClick={async () => {
                if (controlsLocked || pauseAuction.isPending) return;
                const result = await pauseAuction.mutateAsync({ tournamentId });
                applyMutationResult(result);
              }}
              disabled={controlsLocked || pauseAuction.isPending}
              title="Pause the entire auction for a break — shown on LED, owner panels, and displays"
            >
              <Pause className="w-3 h-3" /> Pause Auction
            </button>
          ) : null}

          <div className="flex-1 min-w-0" aria-hidden />

          {/* Trial badge */}
          {isTrialMode && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 flex-shrink-0 font-semibold uppercase tracking-wide">
              Trial
            </span>
          )}

          {/* LED SCREEN controls — full control lives in the Broadcast tab on mobile */}
          <div className="hidden lg:flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-white/10 bg-white/4 flex-shrink-0">
            <span className="text-[9px] font-bold uppercase tracking-wider text-white/30 pr-1.5 border-r border-white/10 mr-0.5 leading-tight">LED<br/>SCREEN</span>
            <button
              onClick={() => { void handleLedOverlay("off"); }}
              disabled={operatorReadOnly}
              className={`flex items-center gap-1.5 h-7 px-3 rounded text-xs font-black transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                !state?.displayOverlay
                  ? "bg-green-600 text-white shadow-md ring-1 ring-white/20"
                  : "text-white/40 hover:text-white hover:bg-white/8"
              }`}
            >
              <Tv2 className="w-3.5 h-3.5" /> MAIN View
            </button>
            <div className="w-px h-5 bg-white/10 mx-0.5" />
            {ledOverlayButtons.map(({ mode, label, icon: Icon, bg }) => {
              const active = state?.displayOverlay === mode;
              if (mode === "player") {
                return (
                  <div key="player" className="relative" ref={playerFilterContainerRef}>
                    <button
                      title={
                        active
                          ? "Player view active — click to filter"
                          : "Show the player list on the LED screen"
                      }
                      onClick={() => {
                        if (operatorReadOnly) return;
                        const opening = !playerFilterOpen;
                        if (opening && !active) {
                          setPlayerFilterStatusPicked(false);
                          setPlayerFilterTeamPicked(false);
                          void handleLedOverlay("player");
                        }
                        setPlayerFilterOpen(opening);
                      }}
                      disabled={operatorReadOnly}
                      className={`flex items-center gap-1 h-7 px-2.5 rounded text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        active ? `${bg} shadow-md ring-1 ring-white/20` : "text-white/35 hover:text-white hover:bg-white/8"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {label}
                      <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                    </button>
                    {playerFilterOpen && (
                      <div className="absolute top-full right-0 mt-1 w-56 rounded-xl border border-white/15 bg-secondary shadow-2xl z-50 p-3 space-y-3">
                        {ledPlayerFilterPanelContent}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <button key={mode}
                  title={active ? `Showing ${label} on LED — click to return to live` : `Show ${label} on LED screen`}
                  onClick={() => { void handleLedOverlay(active ? "off" : mode); }}
                  disabled={operatorReadOnly}
                  className={`flex items-center gap-1 h-7 px-2.5 rounded text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                    active ? `${bg} shadow-md ring-1 ring-white/20` : "text-white/35 hover:text-white hover:bg-white/8"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {label}
                </button>
              );
            })}
          </div>

          {/* OBS controls — full control lives in the Broadcast tab on mobile */}
          <div className="hidden lg:flex items-center gap-1 px-1.5 py-1 rounded-lg border border-red-500/25 bg-red-500/5 flex-shrink-0">
            <span className="text-[9px] font-bold uppercase tracking-wider text-red-300/70 pr-1.5 border-r border-red-500/20 mr-0.5 leading-tight">
              ON<br/>OBS
            </span>
            {(
              [
                { context: "auction" as const, label: "Live Auction", icon: Gavel, activeClass: "bg-emerald-600 text-white" },
                { context: "top5" as const, label: "Top 5", icon: Crown, activeClass: "bg-amber-600 text-white" },
                { context: "team" as const, label: "Team Details", icon: Users, activeClass: "bg-blue-600 text-white" },
              ] as const
            ).map(({ context, label, icon: Icon, activeClass }) => {
              const active = presentationContext.context === context;
              return (
                <button
                  key={context}
                  type="button"
                  onClick={() => { void setOnAirPresentation(context); }}
                  disabled={controlsLocked || setPresentationMut.isPending}
                  title={
                    context === "auction"
                      ? "Return OBS to live auction lower-third"
                      : context === "top5"
                        ? "Show Top 5 on OBS"
                        : "Show team overview on OBS"
                  }
                  className={`flex items-center gap-1 h-7 px-2.5 rounded text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                    active ? `${activeClass} shadow-md ring-1 ring-white/20` : "text-white/40 hover:text-white hover:bg-white/8"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              );
            })}
            <span className="hidden xl:inline text-[10px] text-white/40 pl-1 border-l border-white/10 ml-0.5">
              {presentationContextLabel(presentationContext.context)}
            </span>
          </div>

          <AuctionObsBroadcastTools
            tournamentId={tournamentId}
            revision={presentationContext.revision ?? 0}
            prize={presentationContext.prize ?? null}
            prizePlates={prizePlates}
            disabled={operatorReadOnly}
            layout="bar"
            onApplied={applyMutationResult}
          />

          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              type="button"
              onClick={() => setShowPurseBooster(true)}
              className="flex items-center gap-1 h-7 px-2.5 rounded text-xs font-bold transition-all text-yellow-300/80 hover:text-yellow-200 hover:bg-yellow-500/10 border border-yellow-500/20"
              title="Apply purse booster"
            >
              💰 Booster
            </button>
          </div>

          {/* Switch to V2 Tactical Console */}
          <a
            href={`/tournament/${tournamentId}/auction?v=2`}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-bold text-amber-300 bg-amber-400/15 border border-amber-400/35 hover:bg-amber-400/25 transition-all flex-shrink-0"
            title="Try modern V2 Tactical Console"
          >
            ⚡ Try V2
          </a>

          {/* Right panel toggle */}
          <button
            title={rightCollapsed ? "Show Teams & Purse" : "Hide Teams & Purse"}
            onClick={() => setRightCollapsed(v => !v)}
            className={`hidden lg:flex items-center justify-center h-7 w-7 rounded border transition-colors flex-shrink-0 ${
              rightCollapsed ? "border-yellow-400/50 text-yellow-400 bg-yellow-400/10" : "border-white/15 text-white/35 hover:text-white hover:bg-white/8"
            }`}
          >
            {rightCollapsed ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelRightClose className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* ══════════ 3-COLUMN MAIN ═════════════════════════════════════════ */}
        <div className={`flex-1 grid grid-cols-1 min-h-0 overflow-hidden ${rightCollapsed ? "lg:grid-cols-[310px_1fr]" : "lg:grid-cols-[310px_1fr_295px] xl:grid-cols-[330px_1fr_310px]"}`}>

          {/* ══ LEFT: PLAYER QUEUE ══════════════════════════════════════════ */}
          <aside className={`border-r border-white/8 flex-col min-h-0 overflow-hidden bg-card/90 ${mobilePanel === "menu" ? "flex" : "hidden"} lg:flex`}>

            {/* Header */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-white/8 flex-shrink-0">
              <span className="text-xs font-black uppercase tracking-widest text-white/40">
                Players
                <span className="ml-1.5 text-white/25 font-normal normal-case tracking-normal">({leftPanelList.length})</span>
              </span>
              <div className="ml-auto flex items-center gap-1.5">
                {categories && categories.length > 0 && (
                  <button
                    type="button"
                    onClick={openCategoryFilter}
                    disabled={timerActive}
                    className={`lg:hidden flex items-center gap-1 h-7 px-2 rounded-md border text-[10px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      activeCategoryIds && activeCategoryIds.length > 0
                        ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                        : "border-white/15 text-white/60 hover:text-white hover:bg-white/8"
                    }`}
                    title="Filter queue by category"
                  >
                    <Tag className="w-3 h-3" />
                    {activeCategoryIds && activeCategoryIds.length > 0
                      ? activeCategoryIds.length === 1
                        ? (categoryMap[activeCategoryIds[0]]?.name ?? "1 Cat")
                        : `${activeCategoryIds.length} Cats`
                      : "Categories"}
                  </button>
                )}
                {selectionMode === "manual" && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-yellow-400/12 text-yellow-400/70 border border-yellow-400/20 font-bold uppercase tracking-wide">Manual</span>
                )}
              </div>
            </div>

            {/* Mobile-only: Automatic order — queue editing is disabled, browsing only */}
            {selectionMode !== "manual" && (
              <div className="lg:hidden flex-shrink-0 flex items-start gap-2 px-2.5 py-1.5 border-b border-white/10 bg-white/[0.03]">
                <Info className="w-3.5 h-3.5 text-white/40 flex-shrink-0 mt-0.5" />
                <p className="text-[10px] text-white/45 leading-snug">
                  Order is <span className="font-semibold text-white/70">{selectionMode === "random" ? "Random" : "Sequential"}</span> — queue push only in Manual mode.
                </p>
              </div>
            )}

            {/* Search */}
            <div className="px-2 py-1.5 flex-shrink-0 border-b border-white/5">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25 pointer-events-none" />
                <input
                  value={playerSearch}
                  onChange={e => setPlayerSearch(e.target.value)}
                  placeholder="Search name or serial no…"
                  className="w-full h-12 lg:h-7 pl-8 lg:pl-6 pr-8 lg:pr-6 bg-white/5 border border-white/8 rounded text-sm lg:text-xs text-white/70 placeholder:text-white/25 outline-none focus:border-yellow-400/30"
                />
                {playerSearch && (
                  <button onClick={() => setPlayerSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/25 hover:text-white/55 h-8 w-8 lg:h-auto lg:w-auto flex items-center justify-center">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Status filters — always visible in a clean 5-column grid */}
            <div className="px-2.5 py-1.5 lg:py-2 flex-shrink-0 border-b border-white/5 space-y-1">
              <p className="hidden lg:block text-[9px] font-bold uppercase tracking-wider text-white/30">Filter by status</p>
              <div className="grid grid-cols-5 gap-1">
                {([
                  { k: "all",       l: "All",       c: statusCounts.all,       active: "bg-white/15 text-white border-white/25" },
                  { k: "available", l: "Avail",     c: statusCounts.available, active: "bg-white/12 text-white border-white/25" },
                  { k: "sold",      l: "Sold",      c: statusCounts.sold,      active: "bg-green-500/25 text-green-200 border-green-400/40" },
                  { k: "unsold",    l: "Unsold",    c: statusCounts.unsold,    active: "bg-red-500/25 text-red-200 border-red-400/40" },
                  { k: "retained",  l: "Ret",       c: statusCounts.retained,  active: "bg-purple-500/25 text-purple-200 border-purple-400/40" },
                ] as const).map(({ k, l, c, active }) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => { setStatusFilter(k); setPlayerSearch(""); }}
                    className={`flex flex-col items-center justify-center py-1 px-0.5 rounded border text-[10px] font-semibold transition-colors leading-tight ${
                      statusFilter === k
                        ? active
                        : "bg-white/5 border-white/10 text-white/45 hover:text-white/70 hover:bg-white/8"
                    }`}
                  >
                    <span>{l}</span>
                    <span className="font-mono text-[9px] opacity-75">{c}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Active category filter chips */}
            {activeCategoryIds && activeCategoryIds.length > 0 && (
              <div className="px-2 py-1 flex-shrink-0 border-b border-white/5 flex items-center gap-1 flex-wrap">
                <span className="text-[9px] text-blue-400 font-semibold">CAT:</span>
                {activeCategoryIds.map(id => (
                  <span key={id} className="text-[9px] px-1 rounded" style={{ color: categoryMap[id]?.colorCode || "#60a5fa", backgroundColor: `${categoryMap[id]?.colorCode || "#60a5fa"}15` }}>
                    {categoryMap[id]?.name || `#${id}`}
                  </span>
                ))}
                <button onClick={clearCategoryFilter} className="text-[9px] text-white/30 hover:text-red-400 ml-0.5">
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}

            {/* Re-auction all unsold — contextual button */}
            {statusFilter === "unsold" && statusCounts.unsold > 0 && (
              <div className="px-2 py-1.5 border-b border-white/6 flex-shrink-0">
                <button
                  onClick={() => setShowBatchReAuctionConfirm(true)}
                  disabled={bringUnsoldDisabled}
                  title={isPaused ? "Resume auction before re-auctioning" : "Same as Bring Unsold in the top control bar"}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded border border-orange-500/30 bg-orange-500/10 text-orange-400 text-xs font-semibold hover:bg-orange-500/20 transition-all disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3 h-3" /> Re-auction all {statusCounts.unsold} unsold
                </button>
              </div>
            )}

            {/* Player list */}
            <ScrollArea className="flex-1 min-h-0">
              <div className="py-1 px-1.5 pr-2.5 sm:pr-3">
                {leftPanelList.length === 0 ? (
                  <p className="text-center text-white/25 text-xs py-8">
                    {playerSearch ? "No matches" : statusFilter === "all" ? "No players" : `No ${statusFilter} players`}
                  </p>
                ) : leftPanelList.map((player) => {
                  const cat        = player.categoryId ? categoryMap[player.categoryId] : null;
                  const team       = player.teamId ? teamMap[player.teamId] : null;
                  const isNowOn    = state?.currentPlayer?.id === player.id;
                  const pStatus    = player.status ?? "available";
                  const isAvail    = pStatus === "available";
                  const isSold     = pStatus === "sold";
                  const isUnsold   = pStatus === "unsold";
                  const isRetained = pStatus === "retained";
                  const isDeferred = isAvail && deferredPlayerIds?.includes(player.id);

                  return (
                    <div key={player.id}
                      className={`px-2 py-1.5 rounded-lg mb-1 border transition-all ${
                        isNowOn ? "bg-yellow-400/10 border-yellow-400/30 shadow-[0_0_8px_rgba(234,179,8,0.2)]" : "border-white/5 bg-white/[0.015] hover:bg-white/[0.04]"
                      }`}>

                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        {/* Player # — matches Players page serial column */}
                        <span className="text-[10px] text-white/80 font-bold w-4 text-right flex-shrink-0 font-mono">{player.serialNo ?? player.id}</span>

                        {/* Jersey */}
                        {player.jerseyNumber && (
                          <span className="text-[9px] font-mono font-bold text-white/40 w-5 text-right flex-shrink-0">#{player.jerseyNumber}</span>
                        )}

                        {/* Info */}
                        <div className="flex-1 min-w-0 pr-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <p className={`text-xs font-semibold truncate leading-tight ${
                              isNowOn ? "text-yellow-200" : isSold ? "text-white/80" : isUnsold ? "text-white/40" : isRetained ? "text-purple-200" : "text-white/80"
                            }`} title={player.name}>
                              {player.name}
                            </p>
                            {isDeferred && <Hourglass className="w-2.5 h-2.5 text-amber-400 flex-shrink-0 opacity-70" />}
                            {(player as any).playerTag && (() => {
                              const tt = getTagTheme((player as any).playerTag);
                              if (!tt) return null;
                              return (
                                <span style={{
                                  flexShrink: 0,
                                  padding: "1px 5px",
                                  borderRadius: 999,
                                  fontSize: "7px",
                                  fontWeight: 800,
                                  letterSpacing: "0.06em",
                                  background: tt.bg,
                                  border: `1px solid ${tt.border}`,
                                  color: tt.color,
                                  animation: TAG_PULSE_ANIMATION,
                                  whiteSpace: "nowrap",
                                  lineHeight: 1,
                                }}>
                                  {tt.label}
                                </span>
                              );
                            })()}
                            {(player as any).isNonPlayingMember && (
                              <span className="flex-shrink-0 text-[7px] font-bold tracking-wider px-1 py-0.5 rounded bg-slate-500/15 border border-slate-400/20 text-slate-400 uppercase leading-none">NP</span>
                            )}
                            {cat && <span className="text-[8px] font-semibold flex-shrink-0 truncate max-w-[3.5rem]" style={{ color: cat.colorCode || "#888" }}>{cat.name}</span>}
                          </div>

                          {/* Contextual second line */}
                          {isSold && (
                            <p className="text-[10px] leading-tight mt-0.5 truncate">
                              <span className="text-green-400 font-mono font-bold">{formatShort(player.soldPrice || player.basePrice)}</span>
                              {team && <><span className="text-white/30 mx-1">→</span><span className="text-white/60">{team.shortCode || team.name}</span></>}
                            </p>
                          )}
                          {isRetained && (
                            <p className="text-[10px] leading-tight mt-0.5 truncate">
                              <span className="text-purple-400 font-mono font-bold">{formatShort((player as any).retainedPrice || player.basePrice)}</span>
                              {team && <><span className="text-white/30 mx-1">→</span><span className="font-semibold" style={{ color: team.color || "#a78bfa" }}>{team.shortCode || team.name}</span></>}
                              {!team && <span className="text-white/40 ml-1">No team assigned</span>}
                            </p>
                          )}
                          {isUnsold && (
                            <p className="text-[10px] text-red-400/70 leading-tight mt-0.5 truncate">Unsold · base {formatShort(player.basePrice)}</p>
                          )}
                          {(isAvail || isNowOn) && !isSold && !isRetained && !isUnsold && (
                            <p className="text-[10px] text-white/35 leading-tight mt-0.5 truncate">base {formatShort(player.basePrice)}</p>
                          )}
                        </div>

                        {/* Status + actions — right column, inline with player info */}
                        {(isNowOn || isSold || isUnsold || isRetained || (isAvail && !isNowOn)) && (
                          <div className="flex flex-col items-end justify-center gap-1 flex-shrink-0">
                            {isNowOn && <div className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />}
                            {isSold    && <span className="text-[8px] font-black text-green-400 bg-green-400/12 px-1.5 py-0.5 rounded leading-none">SOLD</span>}
                            {isUnsold  && <span className="text-[8px] font-black text-red-400/70 bg-red-400/10 px-1.5 py-0.5 rounded leading-none">UNSOLD</span>}
                            {isRetained && <span className="text-[8px] font-black text-purple-400 bg-purple-400/12 px-1.5 py-0.5 rounded leading-none">RET</span>}

                            {isAvail && !isNowOn && (
                              <button
                                disabled={controlsLocked || !isActive || hasPlayer || timerActive || nextPlayer.isPending || isPlayerRevealing || selectionMode !== "manual"}
                                title={isPlayerRevealing ? "Wait for the player reveal to finish" : hasPlayer ? "Sold, unsold, or defer the current player first" : timerActive ? "Pause current bid first" : selectionMode !== "manual" ? "Switch to Manual mode to pick from queue" : "Load this player"}
                                onClick={() => handleNextPlayer("sequential", player.id)}
                                className="inline-flex items-center justify-center min-h-7 min-w-11 px-3 text-xs font-black tracking-wide rounded-md border border-yellow-400/55 bg-yellow-400/20 text-yellow-200 cursor-pointer shadow-sm transition-all duration-150 hover:bg-yellow-400 hover:text-black hover:border-yellow-200 hover:shadow-[0_0_14px_rgba(250,204,21,0.5)] hover:-translate-y-px active:translate-y-0 active:scale-[0.97] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-yellow-400/20 disabled:hover:text-yellow-200 disabled:hover:border-yellow-400/55 disabled:hover:shadow-none disabled:hover:translate-y-0 leading-none"
                              >
                                Go
                              </button>
                            )}
                            {(isSold || isUnsold) && (
                              <button
                                disabled={controlsLocked || reAuction.isPending || isPaused || hasPlayer}
                                title={hasPlayer ? "Finish the current player before re-auctioning" : isPaused ? "Resume auction before re-auctioning" : "Re-auction this player"}
                                onClick={() => void handleInstantReauction(player.id)}
                                className="text-[8px] px-1.5 py-0.5 rounded bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/25 disabled:opacity-30 font-bold inline-flex items-center gap-0.5 transition-all whitespace-nowrap leading-none"
                              >
                                <RotateCcw className="w-2 h-2 shrink-0" />
                                <span>Re-auc</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </aside>

          {/* ══ CENTER: AUCTION CONTROL (Desktop) ═════════════════════════ */}
          <main className="hidden lg:flex flex-col min-h-0 overflow-hidden">
            {timerAndUtilitiesBar}
            <div className="flex-1 overflow-y-auto">
              <div className="px-4 py-2.5 space-y-2 lg:space-y-2.5 max-w-2xl mx-auto flex flex-col min-h-full">
                <div className="space-y-2 lg:space-y-2.5 flex-1">
                  {isPreAuction ? (
                    <>
                      {ownerBiddingControlCard}
                      {preAuctionLaunchpad}
                    </>
                  ) : (
                    <>
                      {ownerBiddingControlCard}
                      {currentPlayerAndBidCards}
                      {reauctionLastPlayerButton}
                      {primaryActionsGrid}
                      {nextPlayerAndStartRow}
                      {quickBidSection}
                    </>
                  )}
                </div>
                {subtleEngineWatermark}
              </div>
            </div>
          </main>

          {/* ══ CENTER: AUCTION CONTROL (Mobile — primary workspace) ═══════
              Timer bar pinned under header (single row). Primary actions follow. */}
          <main className={`flex-col min-h-0 overflow-hidden lg:hidden ${mobilePanel === "auction" ? "flex" : "hidden"}`}>
            {timerAndUtilitiesBar}
            <div className="flex-1 overflow-y-auto">
              <div className="px-3 py-2 space-y-2 flex flex-col min-h-full">
                <div className="space-y-2 flex-1">
                  {isPreAuction ? (
                    <>
                      {ownerBiddingControlCard}
                      {preAuctionLaunchpad}
                    </>
                  ) : (
                    <>
                      {ownerBiddingControlCard}
                      {currentPlayerAndBidCards}
                      {nextPlayerAndStartRow}
                      {primaryActionsGrid}
                      {quickBidSection}
                      {reauctionLastPlayerButton}
                    </>
                  )}
                </div>
                {subtleEngineWatermark}
              </div>
            </div>
          </main>

          {/* ══ MOBILE BROADCAST PANEL ══════════════════════════════════════════ */}
          {/* Dedicated mobile workspace for screen controls — hidden on desktop   */}
          <div className={`flex-col min-h-0 overflow-y-auto bg-background ${mobilePanel === "broadcast" ? "flex" : "hidden"} lg:hidden`}>
            <div className="p-3 space-y-4 pb-4">

              {/* ── LED SCREEN ──────────────────────────────────────────────────── */}
              <section>
                <div className="flex items-center gap-2 mb-2">
                  <Tv2 className="w-3.5 h-3.5 text-white/40" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-white/40">LED Screen</span>
                  {state?.displayOverlay && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-green-500/15 text-green-400 border border-green-500/25 font-semibold uppercase ml-1">
                      {state.displayOverlay.toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { mode: "off" as const, label: "MAIN", icon: Tv2 },
                      { mode: "team" as const, label: "Team", icon: LayoutGrid },
                      { mode: "player" as const, label: "Player", icon: Users },
                      { mode: "top5" as const, label: "Top 5", icon: Crown },
                      { mode: "banner" as const, label: "Banner", icon: Clapperboard },
                    ] as const
                  ).map(({ mode, label, icon: Icon }) => {
                    const active = mode === "off" ? !state?.displayOverlay : state?.displayOverlay === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          if (mode === "player") {
                            if (!active) {
                              setPlayerFilterStatusPicked(false);
                              setPlayerFilterTeamPicked(false);
                              setPlayerFilterOpen(true);
                              void handleLedOverlay("player");
                            } else {
                              setPlayerFilterOpen(false);
                              void handleLedOverlay("off");
                            }
                            return;
                          }
                          const nextMode = mode === "off" ? "off" : active ? "off" : mode;
                          void handleLedOverlay(nextMode);
                        }}
                        disabled={operatorReadOnly}
                        className={`flex flex-col items-center justify-center gap-1 min-h-[48px] py-2 rounded-lg border font-bold text-[11px] transition-colors disabled:opacity-40 ${
                          active
                            ? mode === "player"
                              ? "bg-blue-600/20 border-blue-500/50 text-blue-300"
                              : "bg-green-600/20 border-green-500/50 text-green-400"
                            : "border-white/10 bg-white/[0.03] text-white/50"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="inline-flex items-center gap-0.5">
                          {label}
                          {mode === "player" && <ChevronDown className="w-3 h-3 opacity-70" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {playerLedActive && (
                  <div className="mt-2.5 rounded-xl border border-blue-500/35 bg-blue-500/[0.06] p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-blue-300 truncate">
                        Player Choices ·{" "}
                        <span className="text-white/85">
                          {playerFilterStatus === "all" ? "All" : playerFilterStatus.toUpperCase()}
                          {playerFilterTeamId && teamMap[playerFilterTeamId]
                            ? ` · ${teamMap[playerFilterTeamId].name}`
                            : ""}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPlayerFilterOpen(false);
                          void handleLedOverlay("off");
                        }}
                        disabled={operatorReadOnly}
                        className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 text-white/75 hover:text-white disabled:opacity-40 shrink-0"
                      >
                        MAIN View
                      </button>
                    </div>
                    {ledPlayerFilterPanelContent}
                  </div>
                )}
              </section>

              {/* ── OBS STREAM ──────────────────────────────────────────────────── */}
              <section>
                <div className="flex items-center gap-2 mb-2">
                  <Clapperboard className="w-3.5 h-3.5 text-white/40" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-white/40">OBS</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { context: "auction" as const, label: "Live", icon: Gavel },
                      { context: "top5" as const, label: "Top 5", icon: Crown },
                      { context: "team" as const, label: "Team", icon: Users },
                    ] as const
                  ).map(({ context, label, icon: Icon }) => {
                    const active = presentationContext.context === context;
                    return (
                      <button
                        key={context}
                        onClick={() => void setOnAirPresentation(context)}
                        disabled={controlsLocked || setPresentationMut.isPending}
                        className={`flex flex-col items-center justify-center gap-1 min-h-[48px] py-2 rounded-lg border font-bold text-[11px] transition-colors disabled:opacity-40 ${
                          active
                            ? "bg-yellow-500/15 border-yellow-500/45 text-yellow-300"
                            : "border-white/10 bg-white/[0.03] text-white/50"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <AuctionObsBroadcastTools
                tournamentId={tournamentId}
                revision={presentationContext.revision ?? 0}
                prize={presentationContext.prize ?? null}
                prizePlates={prizePlates}
                disabled={operatorReadOnly}
                layout="panel"
                onApplied={applyMutationResult}
              />

              {/* ── UTILITIES ────── */}
              <section>
                <div className="flex items-center gap-2 mb-2">
                  <Coffee className="w-3.5 h-3.5 text-white/40" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-white/40">Utilities</span>
                  {currentCountdown?.endsAt && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 font-semibold uppercase ml-1">Live</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {currentCountdown?.endsAt ? (
                    <button
                      onClick={openCountdownDialog}
                      className="flex flex-col items-center justify-center gap-1 min-h-[48px] py-2 rounded-lg border border-yellow-500/45 bg-yellow-500/10 text-yellow-300 font-bold text-[11px]"
                    >
                      <Coffee className="w-4 h-4" />
                      <CountdownClock endsAt={currentCountdown.endsAt} className="font-mono font-bold tabular-nums text-xs" />
                    </button>
                  ) : (
                    <button
                      onClick={openCountdownDialog}
                      disabled={livePlayerAuctionActive || controlsLocked}
                      className="flex flex-col items-center justify-center gap-1 min-h-[48px] py-2 rounded-lg border border-white/10 bg-white/[0.03] text-white/60 font-bold text-[11px] disabled:opacity-40"
                    >
                      <Coffee className="w-4 h-4" />
                      <span>Break</span>
                    </button>
                  )}
                  <button
                    onClick={() => setShowFortuneWheel(true)}
                    disabled={timerActive}
                    className="flex flex-col items-center justify-center gap-1 min-h-[48px] py-2 rounded-lg border border-white/10 bg-white/[0.03] text-white/60 font-bold text-[11px] disabled:opacity-40"
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>Wheel</span>
                  </button>
                  <button
                    onClick={() => setShowPurseBooster(true)}
                    className="flex flex-col items-center justify-center gap-1 min-h-[48px] py-2 rounded-lg border border-white/10 bg-white/[0.03] text-white/60 font-bold text-[11px]"
                  >
                    <span className="text-sm leading-none">💰</span>
                    <span>Booster</span>
                  </button>
                </div>
              </section>

              {/* ── CONSOLE VERSION SWITCH ──────────────────────────────────────── */}
              <section>
                <a
                  href={`/tournament/${tournamentId}/auction?v=2`}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl border border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/15 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-amber-300">⚡ Switch to V2 Tactical Console</p>
                    <p className="text-[10px] text-white/60 mt-0.5">Modern layout with slide-out Broadcast Studio &amp; Draw Mode bar</p>
                  </div>
                  <span className="text-xs font-black text-amber-300 shrink-0">Open →</span>
                </a>
              </section>

            </div>
          </div>

          {/* ══ RIGHT: TEAMS + BID HISTORY ══════════════════════════════════ */}
          <aside className={`border-l border-white/8 flex-col min-h-0 overflow-hidden bg-card/90 ${mobilePanel === "reference" ? "flex" : "hidden"} ${rightCollapsed ? "lg:hidden" : "lg:flex"}`}>

            {/* Teams & Purse Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-amber-500/20 bg-amber-500/[0.07] flex-shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider text-amber-100/90">Teams &amp; Purse</span>
              </div>
              <span className="text-[10px] font-mono font-bold text-amber-300/80 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-full">
                {teams?.length || 0} {teams?.length === 1 ? "Team" : "Teams"}
              </span>
            </div>

            {/* Responsive Scrollable Teams List with Right Edge Breathing Room */}
            <ScrollArea className="flex-1 min-h-0 bg-card/90">
              {(() => {
                const teamList = teams || [];
                const isDense = teamList.length > 7;
                const purseFigure = (amount: number) => {
                  const text = formatAmount(amount);
                  const splitAt = text.lastIndexOf(" ");
                  if (splitAt === -1) return { value: text, unit: "" };
                  return { value: text.slice(0, splitAt), unit: text.slice(splitAt + 1) };
                };
                return (
                  <div className={`p-2.5 sm:p-3 pr-3.5 sm:pr-4 flex flex-col ${isDense ? "gap-1.5" : "gap-2.5"} min-h-full`}>
                    {teamList.map(team => {
                      const purseData = teamPurses?.find(p => p.teamId === team.id);
                      const spent = purseData?.purseUsed ?? team.purseUsed ?? 0;
                      const maxAllowedBid = purseData?.maxAllowedBid ?? ((purseData?.effectiveCapacity ?? team.purse) - spent);
                      const reserved = purseData?.futureReservePurse ?? purseData?.reservePurse ?? 0;
                      const bought = purseData?.playersBought ?? 0;
                      const maxSquad = purseData?.maximumSquadSize || tournament?.maximumSquadSize || 0;
                      const minSquad = purseData?.minimumSquadSize || tournament?.minimumSquadSize || 0;
                      const squadTarget = maxSquad > 0 ? maxSquad : minSquad;
                      const maxReached = maxSquad > 0 && bought >= maxSquad;
                      const isLeading = state?.currentBidTeamId === team.id;
                      const capacity = purseData?.effectiveCapacity ?? team.purse;
                      const purseRemaining = purseData?.purseRemaining ?? Math.max(0, capacity - spent);
                      const availFigure = purseFigure(purseRemaining);
                      const maxFigure = purseFigure(maxAllowedBid);
                      const reserveFigure = purseFigure(reserved);
                      const squadLabel = squadTarget > 0 ? `${bought}/${squadTarget}` : String(bought);
                      return (
                        <div
                          key={team.id}
                          className={`rounded-xl ${isDense ? "px-3 py-2.5" : "p-3 sm:p-3.5"} border transition-all ${
                            isLeading
                              ? "border-yellow-400 bg-yellow-500/10 shadow-[0_0_12px_rgba(234,179,8,0.25)] ring-1 ring-yellow-400/50"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                          }`}
                          style={{
                            borderLeftWidth: "3.5px",
                            borderLeftColor: team.color || (isLeading ? "#facc15" : "#3b82f6"),
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              {team.logoUrl ? (
                                <img
                                  src={team.logoUrl}
                                  alt={team.name}
                                  className={`${isDense ? "w-5 h-5" : "w-6 h-6"} rounded object-contain flex-shrink-0 bg-white/10 p-0.5`}
                                />
                              ) : (
                                <div
                                  className={`${isDense ? "w-5 h-5 text-[10px]" : "w-6 h-6 text-xs"} rounded font-black flex items-center justify-center flex-shrink-0`}
                                  style={{ backgroundColor: `${team.color || "#3b82f6"}33`, color: team.color || "#fff" }}
                                >
                                  {team.name.slice(0, 1)}
                                </div>
                              )}
                              <span className="font-bold text-white truncate leading-tight text-sm" title={team.name}>
                                {team.name}
                              </span>
                              {isLeading && (
                                <span className="px-1 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-yellow-400 text-black flex-shrink-0 animate-pulse leading-none">
                                  LEAD
                                </span>
                              )}
                            </div>
                            <div className="flex-shrink-0 text-right leading-none" title={`Squad ${squadLabel}`}>
                              <p className="text-[9px] font-bold uppercase tracking-wider text-white/35">Squad</p>
                              <p className={`mt-1 font-mono font-black tabular-nums text-white ${isDense ? "text-sm" : "text-base"}`}>
                                {squadLabel}
                              </p>
                            </div>
                          </div>

                          <div className={`${isDense ? "mt-1.5" : "mt-2"}`} title={`Available Purse: ${formatAmount(purseRemaining)}`}>
                            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-200/50">Avail</p>
                            <p className={`mt-0.5 font-mono font-bold tabular-nums text-amber-300 leading-none ${isDense ? "text-sm" : "text-base"}`}>
                              {availFigure.value}
                              {availFigure.unit ? (
                                <span className="ml-1 text-[0.7em] font-semibold text-amber-200/70">{availFigure.unit}</span>
                              ) : null}
                            </p>
                          </div>

                          <div className={`${isDense ? "mt-1.5 pt-1.5" : "mt-2 pt-2"} grid grid-cols-2 gap-3 border-t border-white/8`}>
                            <div title={`Max Allowed Bid: ${formatAmount(maxAllowedBid)}`}>
                              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/35">Max</p>
                              <p className={`mt-0.5 font-mono font-bold tabular-nums leading-none ${isDense ? "text-sm" : "text-base"} ${maxReached ? "text-red-400" : "text-emerald-400"}`}>
                                {maxReached ? "FULL" : maxFigure.value}
                                {!maxReached && maxFigure.unit ? (
                                  <span className="ml-1 text-[0.7em] font-semibold text-emerald-200/60">{maxFigure.unit}</span>
                                ) : null}
                              </p>
                            </div>
                            <div title={`Reserved: ${formatAmount(reserved)}`}>
                              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/35">Reserve</p>
                              <p className={`mt-0.5 font-mono font-bold tabular-nums leading-none text-amber-100/90 ${isDense ? "text-sm" : "text-base"}`}>
                                {reserveFigure.value}
                                {reserveFigure.unit ? (
                                  <span className="ml-1 text-[0.7em] font-semibold text-amber-100/50">{reserveFigure.unit}</span>
                                ) : null}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {!teamList.length && <p className="text-center text-sm text-white/30 py-6">No teams</p>}
                  </div>
                );
              })()}
            </ScrollArea>

            {/* Footer Trigger for Last Biddings Actions */}
            <div className="p-2 border-t border-white/10 bg-black/25 flex-shrink-0">
              <button
                type="button"
                onClick={() => setBidHistoryOpen(true)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-yellow-500/30 bg-yellow-500/10 hover:bg-yellow-500/20 active:scale-[0.99] text-yellow-300 text-xs font-bold transition-all shadow-sm group"
                title="Click to view full bid history & last actions"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Gavel className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0 group-hover:rotate-12 transition-transform" />
                  <span className="truncate">Last Bid Actions</span>
                  {bids && bids.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-yellow-400/20 text-yellow-200 border border-yellow-400/30">
                      {bids.length}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold text-yellow-400/80 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 shrink-0">
                  Open ↗
                </span>
              </button>
            </div>
          </aside>
        </div>

        {/* ══ MOBILE WORKSPACE NAV ════════════════════════════════════════════ */}
        {/* 4 workflow-first tabs — Auction, Broadcast, Reference, Queue        */}
        <div className="flex-shrink-0 flex lg:hidden border-t border-white/8 bg-card/90">
          {([
            { id: "auction",   label: "Auction",   icon: Gavel,      hint: "Bidding"   },
            { id: "broadcast", label: "Broadcast", icon: Tv2,        hint: "Screens"   },
            { id: "reference", label: "Teams",     icon: Trophy,     hint: "Purse"   },
            { id: "menu",      label: "Queue",     icon: LayoutGrid, hint: "Players" },
          ] as const).map(({ id, label, icon: Icon, hint }) => {
            const active = mobilePanel === id;
            return (
              <button
                key={id}
                onClick={() => setMobilePanel(id)}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 min-h-[54px] py-2 px-1 transition-colors border-t-2 ${
                  active
                    ? "text-yellow-300 border-yellow-400 bg-yellow-400/5"
                    : "text-white/40 border-transparent active:text-white/70"
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span className="text-[9px] font-bold uppercase tracking-wide leading-none whitespace-nowrap">{label}</span>
                <span className={`text-[8px] leading-none whitespace-nowrap ${active ? "text-yellow-400/75" : "text-white/25"}`}>{hint}</span>
              </button>
            );
          })}
        </div>

        {/* ══ DIALOGS ══════════════════════════════════════════════════════ */}

        {/* Bid History / Last Actions dialog */}
        <Dialog open={bidHistoryOpen} onOpenChange={setBidHistoryOpen}>
          <DialogContent className="max-w-md sm:max-w-lg max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden bg-background border-white/15">
            <DialogHeader className="px-4 sm:px-5 py-4 pr-11 border-b border-white/10 bg-white/[0.02] flex-shrink-0 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DialogTitle className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
                  <Gavel className="w-4 h-4 text-yellow-400 shrink-0" />
                  <span>Last Biddings Actions &amp; History</span>
                </DialogTitle>
                <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-yellow-400/10 text-yellow-300 border border-yellow-400/25 whitespace-nowrap shrink-0">
                  {bids?.length || 0} {bids?.length === 1 ? "bid" : "bids"}
                </span>
              </div>
              <DialogDescription className="text-xs text-white/50 mt-1">
                Real-time chronological log of recent bids placed during this auction.
              </DialogDescription>
            </DialogHeader>

            {/* Latest Bid Banner */}
            {bids && bids.length > 0 && (
              <div className="px-5 py-2.5 bg-yellow-500/10 border-b border-yellow-500/20 flex items-center justify-between gap-3 flex-shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-yellow-400 animate-ping flex-shrink-0" />
                  <p className="text-xs text-yellow-200 font-semibold truncate">
                    {bids[0]?.teamName ? `${bids[0].teamName} holds ${formatAmount(bids[0].amount)}` : "Latest bid placed"}
                  </p>
                </div>
                {bids[0]?.playerName && (
                  <span className="text-[11px] text-yellow-300/70 truncate flex-shrink-0">
                    for {bids[0].playerName}
                  </span>
                )}
              </div>
            )}

            {/* Scrollable Bid List */}
            <ScrollArea className="flex-1 min-h-0 max-h-[50vh] p-3 sm:p-4">
              {bids && bids.length > 0 ? (
                <div className="space-y-1.5">
                  {bids.map((bid, i) => {
                    const t = teamMap[bid.teamId];
                    return (
                      <div
                        key={i}
                        className={`flex items-center justify-between p-2.5 rounded-lg border transition-colors ${
                          i === 0
                            ? "bg-yellow-500/[0.08] border-yellow-500/30 shadow-sm"
                            : "bg-white/[0.02] border-white/5 hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-3 h-3 rounded-full flex-shrink-0 ring-2 ring-white/10"
                            style={{ backgroundColor: t?.color || "#888" }}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">
                              {bid.playerName || "Current Player"}
                            </p>
                            <p className="text-[11px] text-white/45 truncate">
                              {bid.teamName || t?.name || "Unknown Team"}
                            </p>
                          </div>
                        </div>

                        <div className="text-right flex-shrink-0 ml-3">
                          <div className="text-xs font-mono font-black text-yellow-300">
                            {formatAmount(bid.amount)}
                          </div>
                          {i === 0 && (
                            <span className="text-[9px] font-bold text-yellow-400/80 uppercase">
                              Latest
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center text-white/30 space-y-2">
                  <Gavel className="w-8 h-8 opacity-40" />
                  <p className="text-sm font-medium">No bids recorded yet</p>
                  <p className="text-xs text-white/20">Bids placed during the live session will show up here in real time.</p>
                </div>
              )}
            </ScrollArea>

            <div className="p-3 border-t border-white/10 bg-white/[0.02] flex justify-end flex-shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBidHistoryOpen(false)}
                className="text-xs"
              >
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Manual Sell dialog */}
        <Dialog open={manualSellOpen} onOpenChange={setManualSellOpen}>
          <DialogContent className="max-w-xl sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Settings2 className="w-5 h-5 text-yellow-400" /> Manual Sell Player
              </DialogTitle>
              <DialogDescription className="text-xs text-white/50">
                Directly award the active player to a specific team at a designated price.
              </DialogDescription>
            </DialogHeader>

            {/* Current Player on Block Summary */}
            {state?.currentPlayer && (
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border border-white/20 bg-white/5 flex items-center justify-center">
                  {state.currentPlayer.photoUrl ? (
                    <img
                      src={cldUrl(state.currentPlayer.photoUrl, "playerCard")}
                      alt={state.currentPlayer.name}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <User className="w-6 h-6 text-white/40" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm sm:text-base truncate">
                      {state.currentPlayer.name}
                    </span>
                    {state.currentPlayer.jerseyNumber && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-400/20 text-yellow-300 font-mono font-bold">
                        #{state.currentPlayer.jerseyNumber}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-white/50 mt-0.5">
                    <span>
                      Base: <strong className="text-white/80 font-mono">{formatAmount(state.currentPlayer.basePrice || 0)}</strong>
                    </span>
                    {state.currentBid ? (
                      <span>
                        Current Bid: <strong className="text-yellow-400 font-mono">{formatAmount(state.currentBid)}</strong>
                      </span>
                    ) : null}
                    <span>
                      Increment: <strong className="text-white/70 font-mono">+{formatShort(increment)}</strong>
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-4 py-1">
              {manualSellMut.error && (
                <p className="text-xs text-destructive bg-destructive/10 rounded px-3 py-2">
                  {mutationErrorMessage(manualSellMut.error, "Manual sell failed")}
                </p>
              )}

              {/* 1. Team Selection via Chips */}
              {(() => {
                const selectedTeamIdNum = manualTeamId ? parseInt(manualTeamId, 10) : null;
                const selectedTeam = (teams || []).find((t) => t.id === selectedTeamIdNum);
                const selectedPurseData = teamPurses?.find((p) => p.teamId === selectedTeamIdNum);
                const selectedCapacity = selectedPurseData?.effectiveCapacity ?? (selectedTeam?.purse || 0);
                const selectedPurseUsed = selectedTeam?.purseUsed || 0;
                const selectedRemainingPurse = Math.max(0, selectedCapacity - selectedPurseUsed);
                const selectedMaxAllowedBid = selectedPurseData?.maxAllowedBid ?? selectedRemainingPurse;
                const selectedBought = selectedPurseData?.playersBought ?? 0;
                const selectedMaxSquad = selectedPurseData?.maximumSquadSize ?? 0;
                const selectedSquadFull = selectedMaxSquad > 0 && selectedBought >= selectedMaxSquad;
                const selectedReservePurse = selectedPurseData?.futureReservePurse ?? selectedPurseData?.reservePurse ?? 0;
                const selectedSlotsRequired = selectedPurseData?.futureSlotsRequired ?? selectedPurseData?.slotsRequired ?? 0;

                const enteredAmountNum = parseInt(manualAmount, 10) || 0;
                const isOverMaxBid = selectedTeamIdNum != null && enteredAmountNum > selectedMaxAllowedBid;
                const isZeroOrNegative = enteredAmountNum <= 0;

                // 2. Quick Amount Suggestions (Strictly multiples/steps per auction & category bid settings)
                const basePrice = state?.currentPlayer?.basePrice || tournament?.minBid || 0;
                const currentBid = state?.currentBid || 0;
                const currentInc = increment > 0 ? increment : 50000;
                const activeCategory = state?.currentPlayer?.categoryId
                  ? categoryMap[state.currentPlayer.categoryId]
                  : null;
                const activeBidTiers = resolveActiveBidTiers({
                  tournament,
                  category: activeCategory,
                  fallbackIncrement: currentInc,
                });
                const smartAmountChips = computeManualSellSuggestions({
                  basePrice,
                  currentBid,
                  activeTiers: activeBidTiers,
                  fallbackIncrement: currentInc,
                  maxAllowedBid: selectedTeamIdNum != null ? selectedMaxAllowedBid : null,
                  anchorAmounts: manualAnchorAmounts,
                  limit: 8,
                });

                const applyManualAmountInput = (nextRaw: string) => {
                  setManualAmount(nextRaw);
                  const nextNum = parseInt(nextRaw, 10) || 0;
                  if (
                    nextNum > 0 &&
                    isValidAuctionBidStep(nextNum, {
                      basePrice,
                      currentBid,
                      activeTiers: activeBidTiers,
                      fallbackIncrement: currentInc,
                    })
                  ) {
                    setManualAnchorAmounts((prev) =>
                      prev.includes(nextNum) ? prev : [...prev, nextNum],
                    );
                  }
                };

                return (
                  <>
                    {/* Team Selection Section */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-white/80">
                          1. Select Winning Team <span className="text-red-400">*</span>
                        </Label>
                        {isTrialMode && (
                          <span className="text-[10px] text-amber-400 font-medium">
                            Trial: first 2 teams only
                          </span>
                        )}
                      </div>

                      <TooltipProvider delayDuration={150}>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                          {(teams || []).map((t) => {
                            const purseData = teamPurses?.find((p) => p.teamId === t.id);
                            const capacity = purseData?.effectiveCapacity ?? t.purse;
                            const purseUsed = t.purseUsed || 0;
                            const remPurse = Math.max(0, capacity - purseUsed);
                            const maxBid = purseData?.maxAllowedBid ?? remPurse;
                            const bought = purseData?.playersBought ?? 0;
                            const maxSquad = purseData?.maximumSquadSize ?? 0;
                            const isFull = maxSquad > 0 && bought >= maxSquad;
                            const trialLocked = !isTeamEligibleForTrialAuction(t.id, {
                              licenseStatus,
                              trialTeamIds,
                            });
                            const isBiddingDisabled = t.isBiddingEnabled === false;
                            const cannotAffordBase = maxBid <= 0 || (basePrice > 0 && maxBid < basePrice);
                            const isNotEligible = trialLocked || isFull || isBiddingDisabled || cannotAffordBase;
                            const isSelected = manualTeamId === String(t.id);
                            const code = (t.shortCode || t.name).slice(0, 4).toUpperCase();

                            return (
                              <Tooltip key={t.id}>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    disabled={isNotEligible}
                                    onClick={() => {
                                      if (isNotEligible) return;
                                      setManualTeamId(String(t.id));
                                    }}
                                    className={`relative flex items-center gap-2 p-2 rounded-lg border text-left transition-all ${
                                      isSelected
                                        ? "border-yellow-400 bg-yellow-400/15 shadow-[0_0_12px_rgba(250,204,21,0.25)] ring-1 ring-yellow-400"
                                        : isNotEligible
                                        ? "border-white/5 bg-white/[0.01] opacity-25 grayscale cursor-not-allowed"
                                        : "border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08] cursor-pointer"
                                    }`}
                                  >
                                    {t.logoUrl ? (
                                      <img
                                        src={t.logoUrl}
                                        alt={t.name}
                                        className="w-6 h-6 rounded object-contain shrink-0"
                                      />
                                    ) : (
                                      <div
                                        className="w-6 h-6 rounded flex items-center justify-center text-[10px] font-mono font-bold shrink-0"
                                        style={{
                                          backgroundColor: `${t.color || "#eab308"}33`,
                                          color: t.color || "#eab308",
                                        }}
                                      >
                                        {code.slice(0, 2)}
                                      </div>
                                    )}

                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-xs font-bold truncate text-white">
                                          {code}
                                        </span>
                                        {isSelected && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 shrink-0" />
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1 text-[10px] tabular-nums">
                                        {isFull ? (
                                          <span className="text-red-400 font-semibold">FULL</span>
                                        ) : trialLocked ? (
                                          <span className="text-amber-400 font-semibold">TRIAL</span>
                                        ) : cannotAffordBase ? (
                                          <span className="text-red-400 font-semibold">NO PURSE</span>
                                        ) : isBiddingDisabled ? (
                                          <span className="text-white/40 font-semibold">OFF</span>
                                        ) : (
                                          <span className="text-white/60">
                                            Max {formatShort(maxBid)}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="top"
                                  className="bg-slate-900 border border-slate-700 text-white p-2.5 space-y-1 shadow-xl max-w-xs z-[9999]"
                                >
                                  <div className="font-bold text-xs text-yellow-400 flex items-center gap-1.5">
                                    <span>{t.name}</span>
                                    {t.shortCode && (
                                      <span className="text-[10px] text-white/50">({t.shortCode})</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] grid grid-cols-2 gap-x-2 gap-y-0.5 text-white/80">
                                    <span className="text-white/50">Max Allowed Bid:</span>
                                    <span className="font-mono font-semibold text-green-400">
                                      {formatAmount(maxBid)}
                                    </span>
                                    <span className="text-white/50">Purse Remaining:</span>
                                    <span className="font-mono">{formatAmount(remPurse)}</span>
                                    <span className="text-white/50">Squad:</span>
                                    <span>
                                      {bought} / {maxSquad || "∞"} players
                                    </span>
                                  </div>
                                  {cannotAffordBase && (
                                    <p className="text-[10px] text-red-400 font-medium">
                                      ⚠️ Insufficient purse (cannot afford base price {formatAmount(basePrice)})
                                    </p>
                                  )}
                                  {isFull && (
                                    <p className="text-[10px] text-red-400 font-medium">
                                      ⚠️ Squad is full ({bought}/{maxSquad})
                                    </p>
                                  )}
                                  {trialLocked && (
                                    <p className="text-[10px] text-amber-400 font-medium">
                                      ⚠️ Trial mode locked
                                    </p>
                                  )}
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                      </TooltipProvider>

                      {/* Selected Team Summary Bar */}
                      {selectedTeam && (
                        <div className="p-2.5 rounded-lg border border-white/10 bg-slate-900/60 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {selectedTeam.logoUrl ? (
                              <img
                                src={selectedTeam.logoUrl}
                                alt={selectedTeam.name}
                                className="w-8 h-8 rounded object-contain shrink-0"
                              />
                            ) : (
                              <div
                                className="w-8 h-8 rounded flex items-center justify-center text-xs font-mono font-bold shrink-0"
                                style={{
                                  backgroundColor: `${selectedTeam.color || "#eab308"}33`,
                                  color: selectedTeam.color || "#eab308",
                                }}
                              >
                                {(selectedTeam.shortCode || selectedTeam.name).slice(0, 2)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate text-sm">
                                {selectedTeam.name}
                              </p>
                              <p className="text-[10px] text-white/50">
                                Squad: {selectedBought} / {selectedMaxSquad || "∞"} · Total Purse: {formatAmount(selectedRemainingPurse)}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[9px] text-white/50 uppercase font-medium">Max Allowed Bid</p>
                            <p className="text-sm font-bold font-mono text-green-400">
                              {formatAmount(selectedMaxAllowedBid)}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 2. Amount Section with Intelligent Chips */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-white/80">
                          2. Selling Amount ({unitSymbol || "₹"}) <span className="text-red-400">*</span>
                        </Label>
                        <span className="text-[10px] text-white/40">
                          Base: {formatAmount(basePrice)} · Step: +{formatShort(currentInc)}
                        </span>
                      </div>

                      {/* Smart Amount Chips */}
                      {smartAmountChips.length > 0 ? (
                        <div className="space-y-1">
                          <p className="text-[10px] text-white/40 font-medium">
                            {selectedTeam
                              ? `Quick Amounts for ${selectedTeam.shortCode || selectedTeam.name}:`
                              : "Quick Amount Suggestions:"}
                          </p>
                          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                            {smartAmountChips.map((chipAmt) => {
                              const isSelected = enteredAmountNum === chipAmt;

                              return (
                                <button
                                  key={chipAmt}
                                  type="button"
                                  onClick={() => applyManualAmountInput(String(chipAmt))}
                                  className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold transition-all border ${
                                    isSelected
                                      ? "border-yellow-400 bg-yellow-400 text-black font-bold shadow-[0_0_8px_rgba(250,204,21,0.3)]"
                                      : "border-white/10 bg-white/[0.05] text-white/80 hover:bg-white/15 hover:border-white/30"
                                  }`}
                                >
                                  {formatAmount(chipAmt)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : selectedTeam ? (
                        <p className="text-[11px] text-amber-400/90 italic">
                          No affordable bids available for this team (Max bid: {formatAmount(selectedMaxAllowedBid)}).
                        </p>
                      ) : null}

                      {/* Custom Amount Input */}
                      <div className="space-y-1">
                        <Input
                          type="number"
                          value={manualAmount}
                          onChange={(e) => applyManualAmountInput(e.target.value)}
                          className={`font-mono text-sm ${
                            isOverMaxBid ? "border-red-500 text-red-300 focus-visible:ring-red-500" : ""
                          }`}
                        />
                        <IndianAmountHint value={manualAmount} className="text-[10px]" />
                      </div>
                    </div>

                    {/* 3. Real-time Purse & Max Allowed Bid Validation Feedback */}
                    {selectedTeamIdNum != null && enteredAmountNum > 0 && (
                      <div className="space-y-1">
                        {isOverMaxBid ? (
                          <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-xs space-y-1">
                            <div className="flex items-center gap-1.5 font-bold text-red-400">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              <span>Amount exceeds team's max allowed bid!</span>
                            </div>
                            <p className="text-[11px] leading-relaxed text-red-200/90">
                              <strong>{selectedTeam?.name}</strong> can only bid up to{" "}
                              <strong>{formatAmount(selectedMaxAllowedBid)}</strong>.
                              {selectedRemainingPurse >= enteredAmountNum ? (
                                <span>
                                  {" "}
                                  Team has {formatAmount(selectedRemainingPurse)} total purse, but must reserve{" "}
                                  {formatAmount(selectedReservePurse)} for {selectedSlotsRequired} remaining squad slot(s).
                                </span>
                              ) : (
                                <span>
                                  {" "}
                                  Team only has {formatAmount(selectedRemainingPurse)} available purse.
                                </span>
                              )}
                            </p>
                          </div>
                        ) : selectedSquadFull ? (
                          <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-xs flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                            <span>
                              Squad Full: This team cannot buy any more players ({selectedBought}/{selectedMaxSquad}).
                            </span>
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-lg border border-green-500/30 bg-green-500/10 text-green-300 text-xs flex items-center justify-between">
                            <div className="flex items-center gap-1.5 font-medium">
                              <CheckCircle className="w-4 h-4 shrink-0 text-green-400" />
                              <span>Within Allowed Budget</span>
                            </div>
                            <div className="text-right text-[11px] text-green-200/80 font-mono">
                              Purse left after sell: <strong>{formatAmount(selectedRemainingPurse - enteredAmountNum)}</strong>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-2 pt-2">
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => setManualSellOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        className="flex-1 font-bold"
                        disabled={
                          !manualTeamId ||
                          !manualAmount ||
                          isZeroOrNegative ||
                          isOverMaxBid ||
                          selectedSquadFull ||
                          manualSellMut.isPending ||
                          controlsLocked ||
                          isPaused ||
                          !isTeamEligibleForTrialAuction(parseInt(manualTeamId, 10), {
                            licenseStatus,
                            trialTeamIds,
                          })
                        }
                        onClick={() => handleManualSell()}
                      >
                        {manualSellMut.isPending ? "Selling…" : "Confirm Sell"}
                      </Button>
                    </div>
                  </>
                );
              })()}
            </div>
          </DialogContent>
        </Dialog>

        {/* Self-Bid Proxy Confirmation Dialog */}
        <AlertDialog
          open={Boolean(selfBidConfirmState)}
          onOpenChange={(open) => {
            if (!open) setSelfBidConfirmState(null);
          }}
        >
          <AlertDialogContent className="sm:max-w-lg">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-amber-500">
                <AlertTriangle className="w-5 h-5" />
                Self-Bidding Confirmation
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm text-muted-foreground">
                  <p>
                    <strong className="text-foreground">{selfBidConfirmState?.teamName}</strong> is associated with{" "}
                    <strong className="text-foreground">{selfBidConfirmState?.playerName}</strong>
                    {selfBidConfirmState?.conflictType === "organizer_self_bid"
                      ? " (matches organizer contact)."
                      : " (player is tagged as owner/co-owner or shares the owner's mobile number)."}
                  </p>
                  <p>
                    Confirm to place this proxy bid for this player, or enable owner self-bidding for the entire tournament.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-col sm:flex-row gap-2">
              <AlertDialogCancel onClick={() => setSelfBidConfirmState(null)}>
                Cancel
              </AlertDialogCancel>
              <Button
                type="button"
                variant="outline"
                disabled={updateAuctionSettingsMut.isPending}
                onClick={async () => {
                  if (!selfBidConfirmState) return;
                  const pending = selfBidConfirmState;
                  try {
                    const res = await updateAuctionSettingsMut.mutateAsync({
                      tournamentId,
                      data: { allowOwnerSelfBidding: true } as any,
                    });
                    applyMutationResult(res);
                    confirmedSelfBidsRef.current.add(`${pending.playerId}:${pending.teamId}`);
                    setSelfBidConfirmState(null);
                    toast({ title: "Owner self-bidding enabled for tournament" });
                    handleBid(pending.teamId, true);
                  } catch (err) {
                    toast({
                      title: "Could not update setting",
                      description: mutationErrorMessage(err, "Failed to enable self-bidding."),
                      variant: "destructive",
                    });
                  }
                }}
              >
                Allow for Entire Auction
              </Button>
              <AlertDialogAction
                onClick={() => {
                  if (!selfBidConfirmState) return;
                  const pending = selfBidConfirmState;
                  confirmedSelfBidsRef.current.add(`${pending.playerId}:${pending.teamId}`);
                  setSelfBidConfirmState(null);
                  handleBid(pending.teamId, true);
                }}
                className="bg-amber-600 hover:bg-amber-500 text-white"
              >
                Place Proxy Bid
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Self-Deal Conflict-of-Interest Confirmation Dialog */}
        <AlertDialog open={selfDealConfirmOpen} onOpenChange={setSelfDealConfirmOpen}>
          <AlertDialogContent className="sm:max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
                Conflict of Interest Warning
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm text-muted-foreground">
                  <p>
                    {selfDealConflictType === "organizer_team"
                      ? "This team is associated with the organizer's own account."
                      : "This player is tagged as the team owner or shares the same mobile number as the team owner."}
                  </p>
                  <p>As the organizer, you can override this restriction. This action will be recorded in the audit log.</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                onClick={() => {
                  setSelfDealConfirmOpen(false);
                  setSelfDealConflictType(null);
                }}
              >
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => handleManualSell(true)}
                className="bg-amber-600 hover:bg-amber-500 text-white"
              >
                Confirm Override &amp; Sell
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Category filter dialog */}
        <Dialog open={categoryFilterOpen} onOpenChange={setCategoryFilterOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Tag className="w-4 h-4" /> Filter by Category</DialogTitle>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <button
                onClick={() => setPendingCategoryIds([])}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-semibold border transition-all ${pendingCategoryIds.length === 0 ? "border-yellow-400/40 bg-yellow-400/10 text-yellow-300" : "border-border text-muted-foreground hover:bg-accent"}`}
              >
                All Categories
              </button>
              {(categories || []).map(cat => {
                const sel = pendingCategoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    onClick={() => setPendingCategoryIds(prev => sel ? prev.filter(id => id !== cat.id) : [...prev, cat.id])}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-semibold border transition-all flex items-center gap-2 ${sel ? "border-blue-400/40 bg-blue-400/10 text-blue-300" : "border-border text-muted-foreground hover:bg-accent"}`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.colorCode || "#888" }} />
                    {cat.name}
                  </button>
                );
              })}
              <div className="flex gap-2 pt-2">
                <Button variant="outline" className="flex-1" onClick={() => setCategoryFilterOpen(false)}>Cancel</Button>
                <Button className="flex-1" onClick={applyCategoryFilter}>Apply</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Pre Auction & Break Timer dialog */}
        <Dialog open={countdownDialogOpen} onOpenChange={setCountdownDialogOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Coffee className="w-4 h-4 text-amber-400" />
                {currentCountdown?.endsAt ? "Break in progress" : "Pre Auction & Break Timer"}
              </DialogTitle>
            </DialogHeader>
            {currentCountdown?.endsAt ? (
              <div className="space-y-4 py-2">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center">
                  <p className="text-xs uppercase tracking-widest text-amber-200/70 mb-1">
                    {currentCountdown.message?.trim() || "Break countdown"}
                  </p>
                  <CountdownClock
                    endsAt={currentCountdown.endsAt}
                    className="font-mono text-3xl font-bold tabular-nums text-amber-100"
                  />
                </div>
                {currentCountdown.type === "break" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full gap-2"
                    disabled={setBreakTimerMut.isPending}
                    onClick={handleToggleBreakMusic}
                  >
                    {(currentCountdown.musicMuted) ? (
                      <>
                        <Volume2 className="w-4 h-4" />
                        Resume break music
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-4 h-4" />
                        Stop break music
                      </>
                    )}
                  </Button>
                ) : null}
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setCountdownDialogOpen(false)}>
                    Close
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    disabled={setBreakTimerMut.isPending}
                    onClick={handleCancelCountdown}
                  >
                    End break
                  </Button>
                </div>
              </div>
            ) : (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Minutes</Label>
                  <Input type="number" value={countdownMinutes} onChange={e => setCountdownMinutes(e.target.value)} min={0} max={60} step={1} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Seconds</Label>
                  <Input type="number" value={countdownSeconds} onChange={e => setCountdownSeconds(e.target.value)} min={0} max={59} step={1} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Label (optional)</Label>
                <Input value={countdownLabel} onChange={e => setCountdownLabel(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setCountdownDialogOpen(false)}>Cancel</Button>
                <Button className="flex-1" disabled={setBreakTimerMut.isPending || livePlayerAuctionActive} onClick={handleStartCountdown}>
                  Start
                </Button>
              </div>
            </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Resume current bid — after Pause Current Bid */}
        <Dialog open={resumeBidDialogOpen} onOpenChange={setResumeBidDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Resume bidding</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <p className="text-sm text-muted-foreground">
                Current player and bid are frozen. Choose how to continue:
              </p>
              <div className="space-y-2">
                <Button
                  className="w-full justify-start h-auto py-3"
                  variant="outline"
                  disabled={reAuction.isPending}
                  onClick={handleResumeBidRestart}
                >
                  <div className="text-left">
                    <p className="font-semibold text-sm">Restart this player auction</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Reset to {formatAmount(state?.currentPlayer?.basePrice ?? 0)} with no leading bidder.
                    </p>
                  </div>
                </Button>
                <Button
                  className="w-full justify-start h-auto py-3 bg-amber-500 hover:bg-amber-400 text-black border-amber-400/60 shadow-md ring-1 ring-amber-300/40"
                  onClick={handleResumeBidContinue}
                >
                  <div className="text-left">
                    <p className="font-semibold text-sm">Continue from current state</p>
                    <p className="text-xs text-black/65 mt-0.5">
                      Keep {state?.currentBidTeamName ?? "current bid"} at {formatAmount(state?.currentBid ?? 0)} and restart the timer.
                    </p>
                  </div>
                </Button>
              </div>
              <Button variant="ghost" className="w-full" onClick={() => setResumeBidDialogOpen(false)}>Cancel</Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Auction readiness gate */}
        <Dialog open={readinessModalOpen} onOpenChange={setReadinessModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {readinessIssues.length > 0 ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400" /> Auction is not ready
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-400" /> Pre-Flight Readiness Checklist
                  </>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              {readinessIssues.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-2.5">
                    <CheckCircle className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-foreground">All Pre-Flight Checks Passed</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                    Teams, player pool, minimum squad sizes, bid tiers, and timers are verified. You are completely ready to launch the live auction!
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Complete these before starting:</p>
                  <ul className="space-y-2 text-sm">
                    {readinessIssues.map((issue) => {
                      const fixLink = readinessFixLinks[issue.id];
                      return (
                        <li key={`${issue.id}-${issue.message}`} className="flex items-start justify-between gap-3 rounded-md border border-border/50 px-3 py-2">
                          <span className="flex items-start gap-2 min-w-0">
                            <span className="text-primary mt-0.5">•</span>
                            <span>{issue.message}</span>
                          </span>
                          {fixLink && (
                            <button
                              type="button"
                              onClick={() => {
                                setReadinessModalOpen(false);
                                navigate(fixLink);
                              }}
                              className="text-xs text-primary font-semibold hover:underline flex-shrink-0"
                            >
                              Fix →
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {readinessIssues[0] && readinessFixLinks[readinessIssues[0].id] && (
                    <Button
                      className="w-full"
                      onClick={() => {
                        setReadinessModalOpen(false);
                        navigate(readinessFixLinks[readinessIssues[0].id]!);
                      }}
                    >
                      Fix first issue →
                    </Button>
                  )}
                </>
              )}
              <Button variant="outline" className="w-full" onClick={() => setReadinessModalOpen(false)}>
                {readinessIssues.length === 0 ? "Got it" : "Close"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Prepare re-auction — strategy for unsold round */}
        <PrepareReAuctionDialog
          open={showBatchReAuctionConfirm}
          onOpenChange={setShowBatchReAuctionConfirm}
          unsoldCount={unsoldPlayers.length}
          tournamentMinBid={tournament?.minBid}
          unit={unit}
          unitSymbol={unitSymbol}
          formatAmount={formatAmount}
          isPending={reAuctionAllUnsoldMut.isPending}
          onConfirm={handleBatchReAuction}
        />

        {/* Single-player re-auction — Base Point / Last Sold Point / Custom Point */}
        <SinglePlayerReAuctionDialog
          open={!!reAuctionTargetPlayer}
          onOpenChange={(open) => {
            if (!open) setReAuctionTargetPlayer(null);
          }}
          player={reAuctionTargetPlayer}
          previousTeamName={
            reAuctionTargetPlayer?.teamId
              ? teamMap[reAuctionTargetPlayer.teamId]?.name ?? null
              : null
          }
          tournamentMinBid={tournament?.minBid}
          unit={unit}
          unitSymbol={unitSymbol}
          formatAmount={formatAmount}
          isPending={reAuction.isPending}
          onConfirm={async ({ playerId, startFromBase, startingBid }) => {
            const ok = await handleReAuction(playerId, startFromBase, undefined, startingBid);
            if (ok) setReAuctionTargetPlayer(null);
          }}
        />

        {/* Conclude auction */}
        <Dialog open={concludeDialogOpen} onOpenChange={setConcludeDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-green-400" /> Conclude Auction
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-border/50 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Sold</p>
                  <p className="text-2xl font-black text-green-400">{soldPlayers.length}</p>
                </div>
                <div className="rounded-lg border border-border/50 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Unsold remaining</p>
                  <p className="text-2xl font-black text-red-400">{unsoldPlayers.length}</p>
                </div>
              </div>
              {unsoldPlayers.length > 0 ? (
                <p className="text-sm text-muted-foreground">
                  Unsold players will stay unsold. You can run another unsold round first, or conclude anyway.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">All players are sold. Ready to conclude.</p>
              )}
              <div className="flex flex-col gap-2">
                {unsoldPlayers.length > 0 && (
                  <Button variant="outline" className="w-full" onClick={() => { setConcludeDialogOpen(false); setShowBatchReAuctionConfirm(true); }}>
                    Continue Unsold Round
                  </Button>
                )}
                <Button
                  className="w-full bg-green-600 hover:bg-green-500"
                  disabled={concludeAuctionMut.isPending}
                  onClick={() => void handleConcludeAuction(unsoldPlayers.length > 0)}
                >
                  {concludeAuctionMut.isPending ? "Concluding…" : unsoldPlayers.length > 0 ? "Conclude Auction Anyway" : "Conclude Auction"}
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => setConcludeDialogOpen(false)}>Cancel</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Disable Owner Bidding Confirmation */}
        <Dialog open={confirmDisableOwnerBiddingOpen} onOpenChange={setConfirmDisableOwnerBiddingOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-red-400">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                Disable Online Bidding?
              </DialogTitle>
              <DialogDescription className="text-sm text-white/70 pt-2 leading-relaxed">
                This will immediately prevent all team owners from submitting bids from their devices.
                You can conduct bidding manually and use Manual Sell to assign players.
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-2 pt-3">
              <Button
                variant="outline"
                className="flex-1"
                disabled={updateAuctionSettingsMut.isPending}
                onClick={() => setConfirmDisableOwnerBiddingOpen(false)}
              >
                Cancel
              </Button>
              <Button
                className="flex-1 bg-red-600 hover:bg-red-500 text-white font-bold"
                disabled={updateAuctionSettingsMut.isPending}
                onClick={() => void handleConfirmDisableOwnerBidding()}
              >
                {updateAuctionSettingsMut.isPending ? "Disabling…" : "Disable Bidding"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Enable Owner Bidding Confirmation */}
        <Dialog open={confirmEnableOwnerBiddingOpen} onOpenChange={setConfirmEnableOwnerBiddingOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-emerald-400">
                <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
                Enable Online Bidding?
              </DialogTitle>
              <DialogDescription className="text-sm text-white/70 pt-2 leading-relaxed">
                Team owners with valid bidding permissions will be able to submit bids from their devices.
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-2 pt-3">
              <Button
                variant="outline"
                className="flex-1"
                disabled={updateAuctionSettingsMut.isPending}
                onClick={() => setConfirmEnableOwnerBiddingOpen(false)}
              >
                Cancel
              </Button>
              <Button
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                disabled={updateAuctionSettingsMut.isPending}
                onClick={() => void handleConfirmEnableOwnerBidding()}
              >
                {updateAuctionSettingsMut.isPending ? "Enabling…" : "Enable Bidding"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

      </div>

      {/* Fortune Wheel inline modal — lazy loaded, no new tab */}
      {showFortuneWheel && (
        <Suspense fallback={null}>
          <FortuneWheelModal
            open={showFortuneWheel}
            onClose={() => setShowFortuneWheel(false)}
            tournamentId={tournamentId}
          />
        </Suspense>
      )}

      <PurseBoosterDialog
        open={showPurseBooster}
        onOpenChange={setShowPurseBooster}
        tournamentId={tournamentId}
        teams={(teams ?? []).map(t => ({ id: t.id, name: t.name, shortCode: t.shortCode ?? "" }))}
      />

    </OperatorLayout>
  );
}
