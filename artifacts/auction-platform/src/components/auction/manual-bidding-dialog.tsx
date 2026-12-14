import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAuctionStateQueryKey,
  getGetManualBidHistoryQueryKey,
  getListPlayersQueryKey,
  getListTeamsQueryKey,
  useDeferPlayer,
  useGetManualBidHistory,
  useManualSell,
  useMarkUnsold,
  usePlaceManualBid,
  useStartManualBidding,
  type AuctionState,
  type Category,
  type ManualBidEntry,
  type Team,
  type TeamPurse,
  type Tournament,
} from "@workspace/api-client-react";
import {
  computeLiveManualBidLadder,
  resolveActiveBidTiers,
  validateManualFloorBid,
} from "@workspace/api-base/auction-bid";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { IndianAmountHint } from "@/components/ui/indian-amount-hint";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cldUrl } from "@/lib/cloudinary";
import { useToast } from "@/hooks/use-toast";
import {
  evaluateManualSellTeamEligibility,
  extractManualBiddingError,
  getManualRoundRestoreDismissKey,
  resolveStableClientRequestId,
  type PendingRequestRecord,
} from "@/lib/manual-bidding-helpers";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Edit3,
  Gavel,
  History,
  Sparkles,
  User,
  X,
} from "lucide-react";

export type ManualBiddingDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMinimizeRound?: (dismissKey: string) => void;
  variant?: "v1" | "v2";
  tournamentId: number;
  tournament?: Tournament | null;
  state?: AuctionState | null;
  teams?: Team[] | null;
  teamPurses?: TeamPurse[] | null;
  categories?: Category[] | null;
  controlsLocked: boolean;
  isPaused: boolean;
  timerActive: boolean;
  licenseStatus: string;
  trialTeamIds?: number[] | null;
  formatAmount: (n: number) => string;
  formatShort: (n: number) => string;
  applyMutationResult: (result?: unknown) => void;
};

function actionBadgeProps(action: ManualBidEntry["action"]): {
  label: string;
  className: string;
} {
  switch (action) {
    case "start":
      return {
        label: "START",
        className: "bg-slate-100 text-slate-600 border-slate-200",
      };
    case "bid":
      return {
        label: "BID",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "correction":
      return {
        label: "ADJUSTED",
        className: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "close":
      return {
        label: "CLOSED",
        className: "bg-sky-50 text-sky-700 border-sky-200",
      };
    case "reopen":
      return {
        label: "REOPENED",
        className: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    default:
      return {
        label: "EVENT",
        className: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}

export function ManualBiddingDialog({
  open,
  onOpenChange,
  onMinimizeRound,
  tournamentId,
  tournament,
  state,
  teams,
  teamPurses,
  categories,
  controlsLocked,
  isPaused,
  timerActive,
  licenseStatus,
  trialTeamIds,
  formatAmount,
  formatShort,
  applyMutationResult,
}: ManualBiddingDialogProps) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const currentPlayer = state?.currentPlayer ?? null;
  const manualStage = state?.manualBiddingStage ?? null; // "bidding" | "closed" | null
  const isRoundActive = manualStage === "bidding" || manualStage === "closed";
  const currentRevision = state?.revision ?? 0;

  const startManualMut = useStartManualBidding();
  const placeManualBidMut = usePlaceManualBid();
  const manualSellMut = useManualSell();
  const deferPlayerMut = useDeferPlayer();
  const markUnsoldMut = useMarkUnsold();

  const { data: manualHistory, isFetching: historyFetching } =
    useGetManualBidHistory(tournamentId, {
      query: {
        queryKey: getGetManualBidHistoryQueryKey(tournamentId),
        enabled: Boolean(tournamentId) && (open || isRoundActive),
        refetchOnWindowFocus: true,
      },
    });

  // Refresh history whenever session revision moves ahead
  const lastFetchedRevRef = useRef<number>(0);
  useEffect(() => {
    if (!tournamentId || (!open && !isRoundActive) || !isRoundActive) return;
    if (lastFetchedRevRef.current !== currentRevision) {
      lastFetchedRevRef.current = currentRevision;
      qc.invalidateQueries({ queryKey: getGetManualBidHistoryQueryKey(tournamentId) });
    }
  }, [tournamentId, open, isRoundActive, currentRevision, qc]);

  const inFlightRef = useRef(false);
  const pendingReqRef = useRef<PendingRequestRecord | null>(null);
  const autoStartedPlayerIdRef = useRef<number | null>(null);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [confirmOverrideLeader, setConfirmOverrideLeader] = useState(false);
  const [customBidInput, setCustomBidInput] = useState("");
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionInput, setCorrectionInput] = useState("");
  const [correctionNote, setCorrectionNote] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [selfDealConfirmOpen, setSelfDealConfirmOpen] = useState(false);
  const [selfDealConflictType, setSelfDealConflictType] = useState<
    "organizer_team" | "self_purchase" | null
  >(null);

  // Reset transient inputs when switching active player (preserving state across minimize/reopen)
  const prevPlayerIdRef = useRef<number | null>(null);
  useEffect(() => {
    const pid = currentPlayer?.id ?? null;
    if (prevPlayerIdRef.current !== pid) {
      prevPlayerIdRef.current = pid;
      autoStartedPlayerIdRef.current = null;
      pendingReqRef.current = null;
      setErrorBanner(null);
      setConfirmOverrideLeader(false);
      setCustomBidInput("");
      setCorrectionOpen(false);
      setCorrectionInput("");
      setCorrectionNote("");
      setHistoryOpen(false);
      setSelectedTeamId("");
      setSelfDealConfirmOpen(false);
      setSelfDealConflictType(null);
    }
  }, [currentPlayer?.id]);

  const isMutating =
    startManualMut.isPending ||
    placeManualBidMut.isPending ||
    manualSellMut.isPending ||
    deferPlayerMut.isPending ||
    markUnsoldMut.isPending;

  const basePrice = Math.max(
    0,
    currentPlayer?.basePrice ?? tournament?.minBid ?? 0,
  );
  const activeCategory = useMemo(() => {
    if (!currentPlayer?.categoryId || !categories) return null;
    return categories.find((c) => c.id === currentPlayer.categoryId) ?? null;
  }, [currentPlayer?.categoryId, categories]);

  const fallbackIncrement =
    (state?.bidIncrement && state.bidIncrement > 0
      ? state.bidIncrement
      : tournament?.bidIncrement) ?? 50_000;

  const activeBidTiers = useMemo(
    () =>
      resolveActiveBidTiers({
        tournament: tournament as any,
        category: activeCategory as any,
        fallbackIncrement,
      }),
    [tournament, activeCategory, fallbackIncrement],
  );

  const historyMatchesCurrentPlayer =
    manualHistory != null &&
    currentPlayer != null &&
    manualHistory.playerId === currentPlayer.id &&
    manualHistory.manualBiddingStage != null;

  const historyEntries = useMemo(() => {
    if (!historyMatchesCurrentPlayer || !manualHistory?.entries) return [];
    return [...manualHistory.entries].sort(
      (a, b) => b.sequenceNo - a.sequenceNo,
    );
  }, [historyMatchesCurrentPlayer, manualHistory]);

  const serverCurrentBid = state?.currentBid ?? 0;
  const hasRecordedBid = historyMatchesCurrentPlayer
    ? Boolean(manualHistory?.hasRecordedBid)
    : Boolean(manualStage === "closed" || (isRoundActive && serverCurrentBid > basePrice));

  const roundIdForKey =
    (historyMatchesCurrentPlayer && manualHistory?.roundId) ||
    `player-${currentPlayer?.id ?? "none"}`;

  const ladder = useMemo(
    () =>
      computeLiveManualBidLadder({
        basePrice,
        currentBid: hasRecordedBid ? serverCurrentBid : 0,
        hasRecordedBid,
        activeTiers: activeBidTiers,
        fallbackIncrement,
        stepCount: 9,
      }),
    [basePrice, serverCurrentBid, hasRecordedBid, activeBidTiers, fallbackIncrement],
  );

  const alternativeLadderAmounts = useMemo(
    () =>
      ladder.ladderAmounts
        .filter((amt) => amt !== ladder.nextSuggestedBid)
        .slice(0, 8),
    [ladder.ladderAmounts, ladder.nextSuggestedBid],
  );

  const previousLeaderExists =
    manualStage == null &&
    state?.currentBidTeamId != null &&
    (state?.currentBid ?? 0) > 0;

  const needsTakeoverConfirm =
    manualStage == null && (timerActive || previousLeaderExists);

  const getStableRequestId = (signature: string) => {
    const rec = resolveStableClientRequestId(pendingReqRef.current, signature);
    pendingReqRef.current = rec;
    return rec.clientRequestId;
  };

  const syncAfterMutation = (result: AuctionState) => {
    pendingReqRef.current = null;
    setErrorBanner(null);
    applyMutationResult(result);
    qc.invalidateQueries({
      queryKey: getGetManualBidHistoryQueryKey(tournamentId),
    });
  };

  const handleMutationFailure = (err: unknown, fallback: string) => {
    const parsed = extractManualBiddingError(err, fallback);
    if (parsed.errorCode === "CONFLICT_OF_INTEREST_CONFIRMATION_REQUIRED") {
      setSelfDealConflictType(
        ((err as any)?.data?.conflictType as
          | "organizer_team"
          | "self_purchase") ?? "self_purchase",
      );
      setSelfDealConfirmOpen(true);
      return;
    }
    setErrorBanner(parsed.message);
    if (
      parsed.status === 409 ||
      parsed.hint === "stale_revision" ||
      parsed.hint === "locked_amount_mismatch" ||
      parsed.hint === "previous_leader_exists"
    ) {
      pendingReqRef.current = null;
      qc.invalidateQueries({
        queryKey: getGetAuctionStateQueryKey(tournamentId),
      });
      qc.invalidateQueries({
        queryKey: getGetManualBidHistoryQueryKey(tournamentId),
      });
    }
    toast({
      title: "Action could not be completed",
      description: parsed.message,
      variant: "destructive",
    });
  };

  async function handleStartManualBidding(overrideLeaderConfirmed = false) {
    if (
      inFlightRef.current ||
      controlsLocked ||
      isPaused ||
      timerActive ||
      !currentPlayer ||
      manualStage != null
    ) {
      return;
    }
    if (previousLeaderExists && !overrideLeaderConfirmed && !confirmOverrideLeader) {
      setErrorBanner(
        "Confirm clearing the automatic leader before starting manual bidding.",
      );
      return;
    }

    inFlightRef.current = true;
    const reqId = getStableRequestId(
      `start:${currentPlayer.id}:${currentRevision}:${previousLeaderExists ? "override" : "fresh"}`,
    );
    try {
      const result = await startManualMut.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: currentRevision,
          clientRequestId: reqId,
          ...(previousLeaderExists ? { confirmOverridePreviousLeader: true } : {}),
        },
      });
      syncAfterMutation(result);
      setConfirmOverrideLeader(false);
    } catch (err) {
      handleMutationFailure(err, "Could not start manual bidding.");
    } finally {
      inFlightRef.current = false;
    }
  }

  // Auto-start immediately when opening on a clean player (no second Start click!)
  useEffect(() => {
    if (
      !open ||
      !currentPlayer ||
      manualStage != null ||
      timerActive ||
      previousLeaderExists ||
      controlsLocked ||
      isPaused ||
      inFlightRef.current ||
      startManualMut.isPending
    ) {
      return;
    }
    if (autoStartedPlayerIdRef.current === currentPlayer.id) return;
    autoStartedPlayerIdRef.current = currentPlayer.id;
    void handleStartManualBidding(false);
  }, [
    open,
    currentPlayer?.id,
    manualStage,
    timerActive,
    previousLeaderExists,
    controlsLocked,
    isPaused,
    startManualMut.isPending,
  ]);

  async function handleRecordManualBid(amount: number) {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !currentPlayer ||
      manualStage !== "bidding"
    ) {
      return;
    }

    const validation = validateManualFloorBid({
      amount,
      action: "bid",
      basePrice,
      currentBid: hasRecordedBid ? serverCurrentBid : 0,
      hasRecordedBid,
    });
    if (!validation.ok) {
      setErrorBanner(validation.error);
      return;
    }

    inFlightRef.current = true;
    const reqId = getStableRequestId(
      `bid:${roundIdForKey}:${currentRevision}:${amount}`,
    );
    try {
      const result = await placeManualBidMut.mutateAsync({
        tournamentId,
        data: {
          amount,
          action: "bid",
          expectedRevision: currentRevision,
          clientRequestId: reqId,
        },
      });
      syncAfterMutation(result);
    } catch (err) {
      handleMutationFailure(err, "Could not record bid.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleSubmitCustomBid() {
    const parsed = parseInt(customBidInput.trim(), 10);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
      setErrorBanner("Enter a valid whole-number amount.");
      return;
    }
    const validation = validateManualFloorBid({
      amount: parsed,
      action: "bid",
      basePrice,
      currentBid: hasRecordedBid ? serverCurrentBid : 0,
      hasRecordedBid,
    });
    if (!validation.ok) {
      setErrorBanner(validation.error);
      return;
    }
    await handleRecordManualBid(parsed);
    setCustomBidInput("");
  }

  async function handleSubmitCorrection() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !currentPlayer ||
      manualStage !== "bidding" ||
      !hasRecordedBid
    ) {
      return;
    }

    const parsed = parseInt(correctionInput.trim(), 10);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
      setErrorBanner("Enter a valid whole-number amount.");
      return;
    }
    const validation = validateManualFloorBid({
      amount: parsed,
      action: "correction",
      basePrice,
      currentBid: serverCurrentBid,
      hasRecordedBid,
    });
    if (!validation.ok) {
      setErrorBanner(validation.error);
      return;
    }

    inFlightRef.current = true;
    const reqId = getStableRequestId(
      `correction:${roundIdForKey}:${currentRevision}:${parsed}`,
    );
    try {
      const result = await placeManualBidMut.mutateAsync({
        tournamentId,
        data: {
          amount: parsed,
          action: "correction",
          expectedRevision: currentRevision,
          clientRequestId: reqId,
          ...(correctionNote.trim() ? { reason: correctionNote.trim() } : {}),
        },
      });
      syncAfterMutation(result);
      setCorrectionInput("");
      setCorrectionNote("");
      setCorrectionOpen(false);
      toast({
        title: "Bid adjusted",
        description: `Updated to ${formatAmount(parsed)}.`,
      });
    } catch (err) {
      handleMutationFailure(err, "Could not adjust bid.");
    } finally {
      inFlightRef.current = false;
    }
  }

  const authoritativeBid = isRoundActive ? serverCurrentBid : 0;
  const effectiveBidForEligibility = hasRecordedBid ? serverCurrentBid : basePrice;

  const teamEligibilityList = useMemo(() => {
    const categoryMax =
      (state as any)?.currentCategoryMaxPlayers != null
        ? Number((state as any).currentCategoryMaxPlayers)
        : null;
    const categoryName =
      typeof (state as any)?.currentCategoryName === "string"
        ? (state as any).currentCategoryName
        : activeCategory?.name ?? null;
    const counts =
      ((state as any)?.teamCategoryPlayerCounts as
        | Record<string, number>
        | undefined) ?? null;

    return (teams || []).map((team) => {
      const purseData = teamPurses?.find((p) => p.teamId === team.id) ?? null;
      const eligibility = evaluateManualSellTeamEligibility({
        team,
        purseData,
        lockedAmount: effectiveBidForEligibility,
        licenseStatus,
        trialTeamIds,
        currentCategoryMaxPlayers: categoryMax,
        currentCategoryName: categoryName,
        teamCategoryPlayerCounts: counts,
        formatAmount,
      });
      return { team, eligibility };
    });
  }, [
    teams,
    teamPurses,
    effectiveBidForEligibility,
    licenseStatus,
    trialTeamIds,
    state,
    activeCategory?.name,
    formatAmount,
  ]);

  const selectedTeamEntry = useMemo(() => {
    if (!selectedTeamId) return null;
    const idNum = parseInt(selectedTeamId, 10);
    return teamEligibilityList.find((item) => item.team.id === idNum) ?? null;
  }, [selectedTeamId, teamEligibilityList]);

  const saleAmount = hasRecordedBid ? authoritativeBid : 0;

  async function handleConfirmSold(confirmSelfDeal = false) {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !isRoundActive ||
      !hasRecordedBid ||
      !selectedTeamEntry ||
      !selectedTeamEntry.eligibility.eligible ||
      saleAmount <= 0
    ) {
      return;
    }

    inFlightRef.current = true;
    try {
      const result = await manualSellMut.mutateAsync({
        tournamentId,
        data: {
          teamId: selectedTeamEntry.team.id,
          amount: saleAmount,
          expectedRevision: currentRevision,
          ...(confirmSelfDeal ? { confirmSelfDeal: true } : {}),
        },
      });
      setSelfDealConfirmOpen(false);
      setSelfDealConflictType(null);
      setSelectedTeamId("");
      pendingReqRef.current = null;
      setErrorBanner(null);
      applyMutationResult(result);
      qc.setQueryData<
        Array<{ id: number; status: string; teamId?: number | null; soldPrice?: number | null }>
      >(getListPlayersQueryKey(tournamentId), (prev) =>
        Array.isArray(prev)
          ? prev.map((p) =>
              p.id === currentPlayer?.id
                ? {
                    ...p,
                    status: "sold",
                    teamId: selectedTeamEntry.team.id,
                    soldPrice: saleAmount,
                  }
                : p,
            )
          : prev,
      );
      qc.invalidateQueries({ queryKey: getGetManualBidHistoryQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getListTeamsQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      onOpenChange(false);
      toast({
        title: "Player Sold! 🔨",
        description: `${currentPlayer?.name ?? "Player"} → ${selectedTeamEntry.team.name} for ${formatAmount(saleAmount)}.`,
      });
    } catch (err) {
      handleMutationFailure(err, "Could not complete sale.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleDefer() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !currentPlayer
    ) {
      return;
    }
    inFlightRef.current = true;
    try {
      const result = await deferPlayerMut.mutateAsync({ tournamentId });
      setSelectedTeamId("");
      pendingReqRef.current = null;
      setErrorBanner(null);
      applyMutationResult(result);
      qc.invalidateQueries({ queryKey: getGetManualBidHistoryQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      onOpenChange(false);
      toast({
        title: "Player deferred",
        description: `${currentPlayer.name} moved to later in the pool.`,
      });
    } catch (err) {
      handleMutationFailure(err, "Could not defer player.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleUnsold() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !currentPlayer ||
      hasRecordedBid ||
      manualStage === "closed"
    ) {
      return;
    }
    inFlightRef.current = true;
    try {
      const result = await markUnsoldMut.mutateAsync({
        tournamentId,
        data: { expectedRevision: currentRevision },
      });
      setSelectedTeamId("");
      pendingReqRef.current = null;
      setErrorBanner(null);
      applyMutationResult(result);
      qc.setQueryData<Array<{ id: number; status: string }>>(
        getListPlayersQueryKey(tournamentId),
        (prev) =>
          Array.isArray(prev)
            ? prev.map((p) =>
                p.id === currentPlayer.id ? { ...p, status: "unsold" } : p,
              )
            : prev,
      );
      qc.invalidateQueries({ queryKey: getGetManualBidHistoryQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      onOpenChange(false);
      toast({
        title: "Marked Unsold",
        description: `${currentPlayer.name} marked unsold.`,
      });
    } catch (err) {
      handleMutationFailure(err, "Could not mark player unsold.");
    } finally {
      inFlightRef.current = false;
    }
  }

  // Instant minimize/close with zero confirmation dialog
  const minimizeImmediately = () => {
    const dismissKey = getManualRoundRestoreDismissKey(state, manualHistory);
    if (dismissKey && onMinimizeRound) {
      onMinimizeRound(dismissKey);
    }
    setCorrectionOpen(false);
    setHistoryOpen(false);
    onOpenChange(false);
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      minimizeImmediately();
      return;
    }
    onOpenChange(true);
  };

  const customBidParsed = customBidInput.trim()
    ? parseInt(customBidInput.trim(), 10)
    : null;
  const customBidPreview =
    customBidParsed != null && !Number.isNaN(customBidParsed)
      ? validateManualFloorBid({
          amount: customBidParsed,
          action: "bid",
          basePrice,
          currentBid: hasRecordedBid ? serverCurrentBid : 0,
          hasRecordedBid,
        })
      : null;

  const correctionParsed = correctionInput.trim()
    ? parseInt(correctionInput.trim(), 10)
    : null;
  const correctionPreview =
    correctionParsed != null && !Number.isNaN(correctionParsed)
      ? validateManualFloorBid({
          amount: correctionParsed,
          action: "correction",
          basePrice,
          currentBid: serverCurrentBid,
          hasRecordedBid,
        })
      : null;

  const eligibleCount = teamEligibilityList.filter((t) => t.eligibility.eligible).length;
  const teamCount = teamEligibilityList.length;
  const isDenseTeams = teamCount > 12;
  const teamGridColsClass =
    teamCount <= 6
      ? "grid-cols-1 sm:grid-cols-2"
      : teamCount <= 12
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3"
        : teamCount <= 20
          ? "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

  const canMarkUnsold =
    !isMutating &&
    !controlsLocked &&
    !isPaused &&
    Boolean(currentPlayer) &&
    !hasRecordedBid &&
    manualStage !== "closed";

  const canSell =
    !isMutating &&
    !controlsLocked &&
    !isPaused &&
    isRoundActive &&
    hasRecordedBid &&
    Boolean(selectedTeamEntry?.eligibility.eligible) &&
    saleAmount > 0;

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent
          data-testid="manual-bidding-dialog"
          className="w-[96vw] max-w-[1220px] max-h-[90vh] rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden flex flex-col p-0 gap-0 [&>button.absolute]:hidden"
          onInteractOutside={() => {
            minimizeImmediately();
          }}
          onEscapeKeyDown={(e) => {
            const tag = (document.activeElement?.tagName ?? "").toLowerCase();
            if (tag === "input" || tag === "textarea") {
              e.preventDefault();
              (document.activeElement as HTMLElement)?.blur();
              return;
            }
            if (correctionOpen || historyOpen) {
              e.preventDefault();
              setCorrectionOpen(false);
              setHistoryOpen(false);
              return;
            }
            e.preventDefault();
            minimizeImmediately();
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Manual Bidding</DialogTitle>
            <DialogDescription>
              Tap the announced bid amount, choose the winning team, and click SOLD.
            </DialogDescription>
          </DialogHeader>

          {/* Compact Header */}
          <header className="h-14 shrink-0 px-4 border-b border-slate-200 bg-white flex items-center justify-between gap-3">
            {currentPlayer ? (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-slate-200 bg-slate-100 flex items-center justify-center">
                  {currentPlayer.photoUrl ? (
                    <img
                      src={cldUrl(currentPlayer.photoUrl, "playerCard")}
                      alt={currentPlayer.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <Gavel className="w-4 h-4 shrink-0 text-blue-600" />
                  <h2 className="font-black text-sm sm:text-base text-slate-900 truncate">
                    {currentPlayer.name}
                  </h2>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold shrink-0">
                    #{currentPlayer.serialNo ?? currentPlayer.jerseyNumber ?? currentPlayer.id}
                  </span>
                  {activeCategory?.name && (
                    <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold shrink-0">
                      {activeCategory.name}
                    </span>
                  )}
                </div>
                <div className="hidden md:flex items-center gap-3 text-xs text-slate-600 tabular-nums ml-2 pl-3 border-l border-slate-200 shrink-0">
                  <span>
                    Base <strong className="text-slate-900 font-mono">{formatAmount(basePrice)}</strong>
                  </span>
                  <span>
                    Step <strong className="text-slate-900 font-mono">+{formatShort(ladder.currentIncrement)}</strong>
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-700 text-xs font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Load a player onto the stage first</span>
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              {isRoundActive && (
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold uppercase tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-sm bg-emerald-600 animate-pulse" />
                  Live
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="minimize-manual-bidding-btn"
                onClick={minimizeImmediately}
                className="h-8 px-3 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 hover:text-slate-950 shadow-xs"
              >
                <X className="w-3.5 h-3.5 mr-1 text-slate-600" />
                Minimize
              </Button>
            </div>
          </header>

          {/* Slim Error / Lock Strip */}
          {(errorBanner || isPaused || controlsLocked) && (
            <div className="shrink-0 px-4 py-1.5 bg-rose-50 border-b border-rose-200 flex items-center gap-2 text-xs text-rose-800">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
              <span className="truncate flex-1" role="alert" data-testid="manual-bidding-error">
                {errorBanner ||
                  (isPaused
                    ? "Auction is paused. Resume to record bids or sell."
                    : "Controls are locked in read-only mode.")}
              </span>
              {errorBanner && (
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-[11px] underline text-rose-700 hover:text-rose-900 shrink-0"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* MAIN TWO-COLUMN BODY (Light Blue Zone 1 + Light Green Zone 2) */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
            {/* ═══════════════ ZONE 1: BID AMOUNT (Light Slate-Blue) ═══════════════ */}
            <section className="lg:col-span-5 bg-[#EFF6FF] border-b lg:border-b-0 lg:border-r border-blue-200/80 p-3.5 flex flex-col gap-2.5 min-h-0 relative">
              {!currentPlayer ? (
                <div className="flex-1 rounded-xl border border-amber-200 bg-amber-50 p-5 flex items-center justify-center text-amber-800 text-sm font-medium">
                  No player loaded on stage.
                </div>
              ) : needsTakeoverConfirm ? (
                <div className="flex-1 rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col justify-center gap-3">
                  <div className="flex items-start gap-2 text-amber-900 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <p className="font-semibold">
                      {timerActive
                        ? "Automatic timer is running. Pause or stop it first before switching to manual bidding."
                        : `Automatic leader active: ${state?.currentBidTeamName} (${formatAmount(state?.currentBid ?? 0)}).`}
                    </p>
                  </div>
                  {previousLeaderExists && !timerActive && (
                    <>
                      <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                        <Checkbox
                          checked={confirmOverrideLeader}
                          onCheckedChange={(v) => setConfirmOverrideLeader(Boolean(v))}
                          data-testid="confirm-override-leader-checkbox"
                        />
                        <span>Clear automatic leader and open at {formatAmount(basePrice)}</span>
                      </label>
                      <Button
                        type="button"
                        data-testid="start-manual-bidding-btn"
                        disabled={isMutating || controlsLocked || isPaused || !confirmOverrideLeader}
                        onClick={() => handleStartManualBidding(true)}
                        className="h-10 bg-blue-600 hover:bg-blue-700 text-white font-bold"
                      >
                        {startManualMut.isPending ? "Starting…" : "Switch to Manual Bidding"}
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-950">
                      1. Set Bid Amount
                    </span>
                    <span className="text-[11px] font-mono font-semibold text-blue-700">
                      +{formatShort(ladder.currentIncrement)} step
                    </span>
                  </div>

                  {/* Current Bid + Next Suggested */}
                  <div className="grid grid-cols-12 gap-2.5 shrink-0">
                    <div className="col-span-6 sm:col-span-7 rounded-xl border border-blue-200 bg-white p-3 flex flex-col justify-between shadow-sm">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                        Current Bid
                      </span>
                      <div
                        data-testid="manual-current-bid-amount"
                        className="text-2xl xl:text-3xl font-black font-mono tabular-nums tracking-tight text-slate-900 leading-tight my-1"
                      >
                        {hasRecordedBid ? formatAmount(serverCurrentBid) : formatAmount(basePrice)}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {hasRecordedBid ? "Highest bid recorded" : "No bid recorded yet"}
                      </span>
                    </div>

                    <div className="col-span-6 sm:col-span-5 rounded-xl border border-emerald-400 bg-emerald-50 p-3 flex flex-col justify-between shadow-sm">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        Next Bid
                      </span>
                      <div
                        data-testid="manual-next-suggested-amount"
                        className="text-lg xl:text-xl font-black font-mono tabular-nums text-emerald-900 my-0.5"
                      >
                        {formatAmount(ladder.nextSuggestedBid)}
                      </div>
                      <Button
                        type="button"
                        data-testid="record-next-suggested-btn"
                        disabled={
                          isMutating ||
                          controlsLocked ||
                          isPaused ||
                          manualStage !== "bidding" ||
                          (historyFetching && !manualHistory)
                        }
                        onClick={() => handleRecordManualBid(ladder.nextSuggestedBid)}
                        className="w-full h-9 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-xs disabled:opacity-50"
                      >
                        {placeManualBidMut.isPending ? "Saving…" : `Bid ${formatShort(ladder.nextSuggestedBid)}`}
                      </Button>
                    </div>
                  </div>

                  {/* Dynamic Amount Buttons */}
                  <div className="space-y-2 flex-1 min-h-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wider">
                          Or Tap Jump Amount
                        </span>
                      </div>
                      <div
                        className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2"
                        data-testid="manual-bid-ladder"
                      >
                        {alternativeLadderAmounts.map((amt) => (
                          <Button
                            key={amt}
                            type="button"
                            variant="ghost"
                            data-testid={`ladder-bid-${amt}`}
                            disabled={
                              isMutating ||
                              controlsLocked ||
                              isPaused ||
                              manualStage !== "bidding"
                            }
                            onClick={() => handleRecordManualBid(amt)}
                            className="min-h-[46px] h-auto py-2 px-2.5 rounded-xl border border-blue-200 bg-white hover:bg-blue-600 hover:text-white hover:border-blue-600 text-slate-900 font-mono font-black text-xs tabular-nums shadow-xs transition-colors"
                          >
                            {formatAmount(amt)}
                          </Button>
                        ))}
                      </div>
                    </div>

                    {/* Always-visible Custom / Direct Amount Entry */}
                    <div className="space-y-1.5 pt-2 border-t border-blue-200/80">
                      <label
                        htmlFor="manual-custom-bid-input"
                        className="block text-[10px] font-bold uppercase tracking-wider text-blue-900"
                      >
                        Enter Custom Amount
                      </label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id="manual-custom-bid-input"
                          data-testid="manual-custom-bid-input"
                          type="number"
                          min={basePrice}
                          disabled={
                            isMutating ||
                            controlsLocked ||
                            isPaused ||
                            manualStage !== "bidding"
                          }
                          placeholder={
                            hasRecordedBid
                              ? `e.g. ${Math.max(serverCurrentBid + ladder.currentIncrement, 200000)}`
                              : `e.g. ${Math.max(basePrice, 200000)}`
                          }
                          value={customBidInput}
                          onChange={(e) => setCustomBidInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSubmitCustomBid();
                            }
                          }}
                          className="h-9 flex-1 bg-white border-blue-300 font-mono text-sm font-bold text-slate-900"
                        />
                        <Button
                          type="button"
                          data-testid="record-custom-bid-btn"
                          disabled={
                            isMutating ||
                            controlsLocked ||
                            isPaused ||
                            manualStage !== "bidding" ||
                            !customBidInput.trim() ||
                            (customBidPreview != null && !customBidPreview.ok)
                          }
                          onClick={() => void handleSubmitCustomBid()}
                          className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shrink-0"
                        >
                          Set Bid
                        </Button>
                      </div>
                      {customBidInput.trim() && (
                        <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
                          <IndianAmountHint value={customBidInput} />
                          {customBidPreview && !customBidPreview.ok && (
                            <span className="text-rose-600 font-medium truncate">
                              {customBidPreview.error}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Fast Adjust + History */}
                    <div className="space-y-2 pt-2 border-t border-blue-200/80">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          data-testid="toggle-correction-btn"
                          disabled={!hasRecordedBid || isMutating || controlsLocked || isPaused || manualStage !== "bidding"}
                          onClick={() => {
                            setHistoryOpen(false);
                            setCorrectionOpen((prev) => !prev);
                            setErrorBanner(null);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {correctionOpen ? "Hide adjust" : "Adjust amount"}
                        </button>

                        <button
                          type="button"
                          data-testid="toggle-activity-btn"
                          onClick={() => {
                            setCorrectionOpen(false);
                            setHistoryOpen((prev) => !prev);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        >
                          <History className="w-3.5 h-3.5" />
                          History ({historyEntries.length})
                        </button>
                      </div>

                      {/* Fast Correction (NO mandatory 10-char reason!) */}
                      {correctionOpen && hasRecordedBid && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <Input
                              id="manual-correction-amount-input"
                              data-testid="manual-correction-amount-input"
                              type="number"
                              min={basePrice}
                              placeholder={`New amount (min ${basePrice})`}
                              value={correctionInput}
                              onChange={(e) => setCorrectionInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSubmitCorrection();
                                }
                              }}
                              className="h-8 flex-1 bg-white border-amber-300 font-mono text-xs font-bold text-slate-900"
                            />
                            <Button
                              type="button"
                              size="sm"
                              data-testid="apply-correction-btn"
                              disabled={
                                isMutating ||
                                controlsLocked ||
                                isPaused ||
                                !correctionInput.trim() ||
                                (correctionPreview != null && !correctionPreview.ok)
                              }
                              onClick={() => void handleSubmitCorrection()}
                              className="h-8 px-3 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0"
                            >
                              Apply
                            </Button>
                          </div>
                          <Input
                            type="text"
                            placeholder="Optional note (auto-logged privately)"
                            value={correctionNote}
                            onChange={(e) => setCorrectionNote(e.target.value)}
                            className="h-7 bg-white border-amber-200 text-[11px] text-slate-800"
                          />
                          {correctionPreview && !correctionPreview.ok && (
                            <p className="text-[11px] text-rose-600">{correctionPreview.error}</p>
                          )}
                        </div>
                      )}

                      {/* Compact Private History Popover */}
                      {historyOpen && (
                        <div
                          className="rounded-xl border border-slate-200 bg-white p-2 max-h-36 overflow-y-auto space-y-1 shadow-sm"
                          data-testid="manual-bid-history-list"
                        >
                          {historyEntries.length === 0 ? (
                            <p className="text-[11px] text-slate-400 italic px-1">No entries yet.</p>
                          ) : (
                            historyEntries.map((entry) => {
                              const badge = actionBadgeProps(entry.action);
                              return (
                                <div
                                  key={entry.id}
                                  className="flex items-center justify-between gap-2 text-[11px] px-1.5 py-1 rounded bg-slate-50 border border-slate-100"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className={`text-[9px] px-1.5 py-0.5 rounded border font-bold uppercase ${badge.className}`}
                                    >
                                      {badge.label}
                                    </span>
                                    <span className="font-mono font-bold text-slate-900 tabular-nums truncate">
                                      {entry.action === "correction" && entry.previousAmount != null
                                        ? `${formatAmount(entry.previousAmount)} → ${formatAmount(entry.amount)}`
                                        : formatAmount(entry.amount)}
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                    {new Date(entry.createdAt).toLocaleTimeString("en-IN", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      second: "2-digit",
                                    })}
                                  </span>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* ═══════════════ ZONE 2: TEAM SELECTION (Light Neutral-Green) ═══════════════ */}
            <section className="lg:col-span-7 bg-[#F0FDF4] p-3.5 sm:p-4 flex flex-col min-h-0">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-emerald-200/80 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-950">
                    2. Select Winning Team
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-200 text-emerald-800 font-mono font-bold">
                    {eligibleCount}/{teamCount} eligible
                  </span>
                </div>
                <span className="text-[11px] font-medium text-emerald-800/85">
                  Tap a team, then click SOLD
                </span>
              </div>

              <TooltipProvider delayDuration={120}>
                <div
                  className={`flex-1 min-h-0 overflow-y-auto pr-0.5 grid ${teamGridColsClass} gap-2 content-start`}
                  data-testid="stage2-team-grid"
                >
                  {teamEligibilityList.map(({ team, eligibility }) => {
                    const isSelected = selectedTeamId === String(team.id);
                    const isDisabled = !eligibility.eligible || isMutating;
                    const shortCode = (team.shortCode || team.name)
                      .slice(0, 5)
                      .toUpperCase();
                    const hasCategoryCap = eligibility.categoryMaxPlayers != null;

                    return (
                      <Tooltip key={team.id}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            data-testid={`stage2-team-card-${team.id}`}
                            disabled={isDisabled}
                            aria-disabled={isDisabled}
                            aria-label={`${team.name}: ${eligibility.eligible ? "Eligible" : eligibility.badgeLabel}`}
                            onClick={() => {
                              if (!eligibility.eligible) return;
                              setSelectedTeamId(String(team.id));
                              setErrorBanner(null);
                            }}
                            style={{
                              borderLeftWidth: "4px",
                              borderLeftColor: team.color || "#64748b",
                            }}
                            className={`${isDenseTeams ? "p-2" : "p-2.5 sm:p-3"} rounded-xl border text-left transition-all flex flex-col justify-between gap-2 min-w-0 ${
                              isSelected
                                ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500 shadow-sm text-slate-900"
                                : !eligibility.eligible
                                  ? "border-slate-200 bg-slate-100/85 opacity-60 cursor-not-allowed text-slate-500"
                                  : "border-emerald-200 bg-white hover:border-emerald-500 hover:shadow-sm cursor-pointer text-slate-900"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                {team.logoUrl ? (
                                  <img
                                    src={team.logoUrl}
                                    alt={team.name}
                                    className={`${isDenseTeams ? "w-5 h-5" : "w-7 h-7"} rounded-md object-contain shrink-0 bg-slate-50 border border-slate-200/70 p-0.5`}
                                  />
                                ) : (
                                  <span
                                    className={`${isDenseTeams ? "w-5 h-5 text-[9px]" : "w-7 h-7 text-[11px]"} rounded-md flex items-center justify-center font-mono font-bold shrink-0`}
                                    style={{
                                      backgroundColor: `${team.color || "#64748b"}22`,
                                      color: team.color || "#334155",
                                    }}
                                  >
                                    {shortCode.slice(0, 2)}
                                  </span>
                                )}
                                <span
                                  className={`font-extrabold text-slate-900 leading-tight min-w-0 ${
                                    isDenseTeams ? "text-[11px] truncate" : "text-xs line-clamp-2"
                                  }`}
                                >
                                  {isDenseTeams ? shortCode : team.name}
                                </span>
                              </div>

                              {!eligibility.eligible ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-700 font-black shrink-0 leading-none">
                                  {isDenseTeams
                                    ? eligibility.reasonCode === "bidding_disabled"
                                      ? "OFF"
                                      : eligibility.reasonCode === "insufficient_purse"
                                        ? "LOW ₹"
                                        : eligibility.reasonCode === "squad_full"
                                          ? "FULL"
                                          : eligibility.reasonCode === "category_limit"
                                            ? "CAT"
                                            : "TRIAL"
                                    : eligibility.badgeLabel}
                                </span>
                              ) : isSelected ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                              ) : null}
                            </div>

                            {isDenseTeams ? (
                              <div className="flex flex-col gap-0.5 tabular-nums text-slate-600 text-[10px] leading-tight">
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-500">Purse</span>
                                  <strong className="font-mono text-slate-900 truncate">
                                    {formatShort(eligibility.remainingPurse)}
                                  </strong>
                                </div>
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-500">Max</span>
                                  <strong
                                    className={`font-mono truncate ${
                                      eligibility.maxAllowedBid >= effectiveBidForEligibility
                                        ? "text-emerald-700"
                                        : "text-rose-600"
                                    }`}
                                  >
                                    {formatShort(eligibility.maxAllowedBid)}
                                  </strong>
                                </div>
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-500">Squad</span>
                                  <strong className="font-mono text-slate-800">
                                    {eligibility.playersBought}/{eligibility.maximumSquadSize || "∞"}
                                  </strong>
                                </div>
                                {hasCategoryCap && (
                                  <div className="flex items-center justify-between gap-2 min-w-0">
                                    <span className="text-slate-500">Cat</span>
                                    <strong className="font-mono text-slate-800">
                                      {eligibility.categoryCount ?? 0}/{eligibility.categoryMaxPlayers}
                                    </strong>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div
                                className={`grid ${hasCategoryCap ? "grid-cols-2" : "grid-cols-3"} gap-1.5 tabular-nums`}
                              >
                                <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2 py-1 min-w-0">
                                  <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 leading-none">
                                    Purse
                                  </div>
                                  <div className="font-mono text-[11px] font-extrabold text-slate-900 mt-0.5 truncate">
                                    {formatShort(eligibility.remainingPurse)}
                                  </div>
                                </div>
                                <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2 py-1 min-w-0">
                                  <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 leading-none">
                                    Max Bid
                                  </div>
                                  <div
                                    className={`font-mono text-[11px] font-extrabold mt-0.5 truncate ${
                                      eligibility.maxAllowedBid >= effectiveBidForEligibility
                                        ? "text-emerald-700"
                                        : "text-rose-600"
                                    }`}
                                  >
                                    {formatShort(eligibility.maxAllowedBid)}
                                  </div>
                                </div>
                                <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2 py-1 min-w-0">
                                  <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 leading-none">
                                    Squad
                                  </div>
                                  <div className="font-mono text-[11px] font-extrabold text-slate-800 mt-0.5 truncate">
                                    {eligibility.playersBought}/{eligibility.maximumSquadSize || "∞"}
                                  </div>
                                </div>
                                {hasCategoryCap && (
                                  <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2 py-1 min-w-0">
                                    <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 leading-none">
                                      Cat
                                    </div>
                                    <div className="font-mono text-[11px] font-extrabold text-slate-800 mt-0.5 truncate">
                                      {eligibility.categoryCount ?? 0}/{eligibility.categoryMaxPlayers}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="top"
                          className="bg-slate-900 border border-slate-700 text-white p-2.5 text-[11px] space-y-1 max-w-xs z-[9999]"
                        >
                          <p className="font-bold">{team.name}</p>
                          <p>
                            Purse: {formatAmount(eligibility.remainingPurse)} · Max Bid:{" "}
                            {formatAmount(eligibility.maxAllowedBid)}
                          </p>
                          {eligibility.reasonText && (
                            <p className="text-rose-300 font-medium">{eligibility.reasonText}</p>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </TooltipProvider>
            </section>
          </div>

          {/* ═══════════════ ZONE 3: FINAL ACTIONS (Fixed White Bar) ═══════════════ */}
          <footer className="h-16 shrink-0 px-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="ghost"
                data-testid="manual-defer-btn"
                disabled={isMutating || controlsLocked || isPaused || !currentPlayer}
                onClick={() => void handleDefer()}
                className="h-10 px-3.5 text-xs font-bold rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
              >
                <Clock className="w-3.5 h-3.5 mr-1.5" />
                DEFER
              </Button>

              <TooltipProvider delayDuration={120}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        type="button"
                        variant="ghost"
                        data-testid="manual-unsold-btn"
                        disabled={!canMarkUnsold}
                        onClick={() => void handleUnsold()}
                        className="h-10 px-3.5 text-xs font-bold rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 disabled:opacity-45"
                      >
                        <Ban className="w-3.5 h-3.5 mr-1.5" />
                        UNSOLD
                      </Button>
                    </span>
                  </TooltipTrigger>
                  {hasRecordedBid && (
                    <TooltipContent side="top" className="text-xs">
                      Cannot mark unsold after a floor bid is recorded. Use SOLD or DEFER.
                    </TooltipContent>
                  )}
                </Tooltip>
              </TooltipProvider>
            </div>

            <div className="hidden sm:flex items-center justify-center min-w-0 flex-1 text-xs">
              {selectedTeamEntry ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate font-semibold">
                    {selectedTeamEntry.team.name}
                  </span>
                  {hasRecordedBid && (
                    <span className="font-mono text-emerald-700 shrink-0">
                      · {formatAmount(saleAmount)}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-slate-500">
                  {hasRecordedBid
                    ? "Select winning team, then click SOLD"
                    : "Tap announced bid amount, then pick team"}
                </span>
              )}
            </div>

            <Button
              type="button"
              data-testid="confirm-manual-sold-btn"
              disabled={!canSell}
              onClick={() => void handleConfirmSold(false)}
              className="h-11 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-sm shrink-0 disabled:bg-slate-200 disabled:text-slate-500 disabled:border disabled:border-slate-300 disabled:opacity-100 disabled:shadow-none"
            >
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              {manualSellMut.isPending
                ? "Selling…"
                : hasRecordedBid
                  ? `SOLD · ${formatAmount(saleAmount)}`
                  : "SOLD"}
            </Button>
          </footer>
        </DialogContent>
      </Dialog>

      {/* Self-Deal Conflict-of-Interest Confirmation Dialog (genuine safety guard) */}
      <AlertDialog
        open={selfDealConfirmOpen}
        onOpenChange={setSelfDealConfirmOpen}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Conflict of Interest Warning
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  {selfDealConflictType === "organizer_team"
                    ? "This team is associated with the organizer's own account."
                    : "This player is tagged as the team owner or shares the same mobile number as the team owner."}
                </p>
                <p>
                  You can override this restriction. This action will be recorded in the audit log.
                </p>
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
              data-testid="confirm-self-deal-override-btn"
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmSold(true);
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white"
            >
              Confirm Override &amp; Sell
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
