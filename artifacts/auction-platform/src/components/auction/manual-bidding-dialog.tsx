import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAuctionStateQueryKey,
  getGetManualBidHistoryQueryKey,
  getListPlayersQueryKey,
  getListTeamsQueryKey,
  useGetManualBidHistory,
  useManualSell,
  usePlaceManualBid,
  useSetManualBiddingStage,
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
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AuditReasonField, isAuditReasonValid, isOptionalAuditReasonValid } from "@/components/audit-reason-field";
import { IndianAmountHint } from "@/components/ui/indian-amount-hint";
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
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Edit3,
  Gavel,
  History,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  User,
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
        className: "bg-slate-700/80 text-white/80 border-white/15",
      };
    case "bid":
      return {
        label: "BID",
        className: "bg-emerald-500/20 text-emerald-300 border-emerald-500/35",
      };
    case "correction":
      return {
        label: "CORRECTED",
        className: "bg-amber-500/20 text-amber-300 border-amber-500/40",
      };
    case "close":
      return {
        label: "CLOSED",
        className: "bg-sky-500/20 text-sky-300 border-sky-500/40",
      };
    case "reopen":
      return {
        label: "REOPENED",
        className: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
      };
  }
}

export function ManualBiddingDialog({
  open,
  onOpenChange,
  onMinimizeRound,
  variant = "v1",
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
  const isStage1 = manualStage === "bidding";
  const isStage2 = manualStage === "closed";
  const isRoundActive = isStage1 || isStage2;
  const currentRevision = state?.revision ?? 0;

  const accentPrimaryBtn =
    variant === "v2"
      ? "bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/40"
      : "bg-amber-500 hover:bg-amber-400 text-slate-950 font-black";
  const accentRing =
    variant === "v2"
      ? "border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50"
      : "border-yellow-400 bg-yellow-400/15 ring-1 ring-yellow-400/50";
  const accentText = variant === "v2" ? "text-sky-400" : "text-yellow-400";
  const dialogSurface =
    variant === "v2"
      ? "max-w-2xl sm:max-w-3xl max-h-[92vh] overflow-y-auto bg-[#0D1527] border border-white/20 text-white rounded-2xl p-5 sm:p-6 shadow-2xl"
      : "max-w-2xl sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl";

  const startManualMut = useStartManualBidding();
  const placeManualBidMut = usePlaceManualBid();
  const setStageMut = useSetManualBiddingStage();
  const manualSellMut = useManualSell();

  const {
    data: manualHistory,
    isFetching: historyFetching,
  } = useGetManualBidHistory(tournamentId, {
    query: {
      queryKey: getGetManualBidHistoryQueryKey(tournamentId),
      enabled: Boolean(tournamentId) && (open || isRoundActive),
      refetchOnWindowFocus: true,
    },
  });

  // Refresh history only when session revision has outpaced what the dialog already holds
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

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [confirmOverrideLeader, setConfirmOverrideLeader] = useState(false);
  const [startReason, setStartReason] = useState("");
  const [customBidInput, setCustomBidInput] = useState("");
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionInput, setCorrectionInput] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [reopenConfirmOpen, setReopenConfirmOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [minimizeConfirmOpen, setMinimizeConfirmOpen] = useState(false);
  const [selfDealConfirmOpen, setSelfDealConfirmOpen] = useState(false);
  const [selfDealConflictType, setSelfDealConflictType] = useState<
    "organizer_team" | "self_purchase" | null
  >(null);

  // Reset transient inputs when switching player or closing cleanly after sale
  const prevPlayerIdRef = useRef<number | null>(null);
  useEffect(() => {
    const pid = currentPlayer?.id ?? null;
    if (prevPlayerIdRef.current !== pid) {
      prevPlayerIdRef.current = pid;
      pendingReqRef.current = null;
      setErrorBanner(null);
      setConfirmOverrideLeader(false);
      setStartReason("");
      setCustomBidInput("");
      setCorrectionOpen(false);
      setCorrectionInput("");
      setCorrectionReason("");
      setSelectedTeamId("");
      setReopenConfirmOpen(false);
      setReopenReason("");
      setSelfDealConfirmOpen(false);
      setSelfDealConflictType(null);
    }
  }, [currentPlayer?.id]);

  // Reset selected team & correction form when entering Stage 2
  useEffect(() => {
    if (isStage2) {
      setCorrectionOpen(false);
      setErrorBanner(null);
    }
  }, [isStage2]);

  const isMutating =
    startManualMut.isPending ||
    placeManualBidMut.isPending ||
    setStageMut.isPending ||
    manualSellMut.isPending;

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

  // Authoritative history check for whether at least one manual bid/correction exists in this round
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
    : Boolean(isStage2 || (isStage1 && serverCurrentBid > basePrice));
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
        stepCount: 8,
        quickRaiseMultipliers: [1, 2, 5],
      }),
    [basePrice, serverCurrentBid, hasRecordedBid, activeBidTiers, fallbackIncrement],
  );

  const previousLeaderExists =
    manualStage == null &&
    state?.currentBidTeamId != null &&
    (state?.currentBid ?? 0) > 0;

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
      title: "Manual bidding action could not be completed",
      description: parsed.message,
      variant: "destructive",
    });
  };

  async function handleStartManualBidding() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      timerActive ||
      !currentPlayer
    ) {
      return;
    }
    if (previousLeaderExists && !confirmOverrideLeader) {
      setErrorBanner(
        "Confirm clearing the previous automatic bid leader before starting live manual bidding.",
      );
      return;
    }
    if (startReason.trim() && !isOptionalAuditReasonValid(startReason)) {
      setErrorBanner(
        "Reason must be at least 10 characters when provided.",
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
          ...(startReason.trim() ? { reason: startReason.trim() } : {}),
        },
      });
      syncAfterMutation(result);
      setConfirmOverrideLeader(false);
      setStartReason("");
    } catch (err) {
      handleMutationFailure(err, "Could not start live manual bidding.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleRecordManualBid(amount: number) {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !isStage1 ||
      !currentPlayer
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
      setCustomBidInput("");
    } catch (err) {
      handleMutationFailure(err, "Could not record manual bid.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleSubmitCustomBid() {
    const parsed = parseInt(customBidInput.trim(), 10);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
      setErrorBanner("Enter a valid whole-number bid amount.");
      return;
    }
    await handleRecordManualBid(parsed);
  }

  async function handleSubmitCorrection() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !isStage1 ||
      !hasRecordedBid ||
      !currentPlayer
    ) {
      return;
    }

    const parsed = parseInt(correctionInput.trim(), 10);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
      setErrorBanner("Enter a valid whole-number corrected bid amount.");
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
    if (!isAuditReasonValid(correctionReason)) {
      setErrorBanner(
        "A detailed audit reason (minimum 10 characters) is required for bid corrections.",
      );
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
          reason: correctionReason.trim(),
        },
      });
      syncAfterMutation(result);
      setCorrectionInput("");
      setCorrectionReason("");
      setCorrectionOpen(false);
      toast({
        title: "Floor bid corrected",
        description: `Current bid updated to ${formatAmount(parsed)} (audit logged).`,
      });
    } catch (err) {
      handleMutationFailure(err, "Could not apply bid correction.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleCloseBidding() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !isStage1 ||
      !hasRecordedBid ||
      !currentPlayer
    ) {
      return;
    }

    inFlightRef.current = true;
    const reqId = getStableRequestId(
      `stage:${roundIdForKey}:${currentRevision}:closed`,
    );
    try {
      const result = await setStageMut.mutateAsync({
        tournamentId,
        data: {
          stage: "closed",
          expectedRevision: currentRevision,
          clientRequestId: reqId,
        },
      });
      syncAfterMutation(result);
    } catch (err) {
      handleMutationFailure(err, "Could not close Stage 1 bidding.");
    } finally {
      inFlightRef.current = false;
    }
  }

  async function handleConfirmReopenBidding() {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !isStage2 ||
      !currentPlayer
    ) {
      return;
    }
    if (reopenReason.trim() && !isOptionalAuditReasonValid(reopenReason)) {
      setErrorBanner("Reason must be at least 10 characters when provided.");
      return;
    }

    inFlightRef.current = true;
    const reqId = getStableRequestId(
      `stage:${roundIdForKey}:${currentRevision}:bidding`,
    );
    try {
      const result = await setStageMut.mutateAsync({
        tournamentId,
        data: {
          stage: "bidding",
          expectedRevision: currentRevision,
          clientRequestId: reqId,
          ...(reopenReason.trim() ? { reason: reopenReason.trim() } : {}),
        },
      });
      setReopenConfirmOpen(false);
      setReopenReason("");
      setSelectedTeamId("");
      syncAfterMutation(result);
    } catch (err) {
      handleMutationFailure(err, "Could not reopen Stage 1 bidding.");
    } finally {
      inFlightRef.current = false;
    }
  }

  const lockedAmount = isStage2 ? serverCurrentBid : 0;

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
        lockedAmount,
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
    lockedAmount,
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

  async function handleConfirmSold(confirmSelfDeal = false) {
    if (
      inFlightRef.current ||
      isMutating ||
      controlsLocked ||
      isPaused ||
      !isStage2 ||
      !selectedTeamEntry ||
      !selectedTeamEntry.eligibility.eligible ||
      lockedAmount <= 0
    ) {
      return;
    }

    inFlightRef.current = true;
    try {
      const result = await manualSellMut.mutateAsync({
        tournamentId,
        data: {
          teamId: selectedTeamEntry.team.id,
          amount: lockedAmount,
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
      qc.invalidateQueries({
        queryKey: getGetManualBidHistoryQueryKey(tournamentId),
      });
      qc.invalidateQueries({
        queryKey: getListTeamsQueryKey(tournamentId),
      });
      qc.invalidateQueries({
        queryKey: getListPlayersQueryKey(tournamentId),
      });
      onOpenChange(false);
      toast({
        title: "Player Sold! 🔨",
        description: `${currentPlayer?.name ?? "Player"} sold to ${selectedTeamEntry.team.name} for ${formatAmount(lockedAmount)}.`,
      });
    } catch (err) {
      handleMutationFailure(err, "Could not confirm sale to selected team.");
    } finally {
      inFlightRef.current = false;
    }
  }

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isRoundActive) {
      setMinimizeConfirmOpen(true);
      return;
    }
    onOpenChange(nextOpen);
  };

  const confirmMinimizeDialog = () => {
    const dismissKey = getManualRoundRestoreDismissKey(state, manualHistory);
    setMinimizeConfirmOpen(false);
    if (dismissKey && onMinimizeRound) {
      onMinimizeRound(dismissKey);
    }
    onOpenChange(false);
  };

  // Custom bid preview feedback (non-blocking until user submits)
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

  const activeStepNumber = isStage2 ? 2 : 1;

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent
          className={dialogSurface}
          data-testid="manual-bidding-dialog"
          onInteractOutside={(e) => {
            if (isRoundActive) {
              e.preventDefault();
            }
          }}
          onEscapeKeyDown={(e) => {
            if (isRoundActive) {
              e.preventDefault();
              setMinimizeConfirmOpen(true);
            }
          }}
        >
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-black">
                <Gavel className={`w-5 h-5 ${accentText}`} />
                <span>Manual Floor Bidding</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 border border-white/15 font-mono uppercase tracking-wider text-white/80">
                  {isStage2
                    ? "Stage 2 · Team Selection"
                    : isStage1
                      ? "Stage 1 · Live Bidding"
                      : "Ready to Start"}
                </span>
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-white/60">
              {isStage2
                ? "Bidding is closed at the locked final amount. Select the winning team to settle the sale."
                : isStage1
                  ? "Record announced floor bids in real time. Displays show the current amount without exposing a winning team."
                  : "Start live manual floor bidding for the active player, then select the winning team after closing."}
            </DialogDescription>
          </DialogHeader>

          {/* 2-Stage Stepper */}
          <div
            className="grid grid-cols-2 gap-2"
            aria-label="Manual bidding workflow stages"
          >
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-bold ${
                activeStepNumber === 1
                  ? `${accentRing} text-white`
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              }`}
            >
              <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-white/10 font-mono text-[11px]">
                {isStage2 ? "✓" : "1"}
              </span>
              <span className="truncate">Stage 1 · Live Manual Bidding</span>
            </div>
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-bold ${
                activeStepNumber === 2
                  ? `${accentRing} text-white`
                  : "bg-white/[0.03] border-white/10 text-white/50"
              }`}
            >
              <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-white/10 font-mono text-[11px]">
                2
              </span>
              <span className="truncate">Stage 2 · Team Selection & SOLD</span>
            </div>
          </div>

          {/* Active Player Summary */}
          {currentPlayer ? (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.04] border border-white/10">
              <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-white/15 bg-white/5 flex items-center justify-center">
                {currentPlayer.photoUrl ? (
                  <img
                    src={cldUrl(currentPlayer.photoUrl, "playerCard")}
                    alt={currentPlayer.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-6 h-6 text-white/40" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-white text-sm sm:text-base truncate">
                    {currentPlayer.name}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/80 font-mono font-bold">
                    #{currentPlayer.serialNo ?? currentPlayer.jerseyNumber ?? currentPlayer.id}
                  </span>
                  {activeCategory?.name && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/70 font-semibold">
                      {activeCategory.name}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-white/60 mt-1 tabular-nums">
                  <span>
                    Base Price:{" "}
                    <strong className="text-white font-mono">
                      {formatAmount(basePrice)}
                    </strong>
                  </span>
                  <span>
                    Current Tier Step:{" "}
                    <strong className="text-white/90 font-mono">
                      +{formatShort(ladder.currentIncrement)}
                    </strong>
                  </span>
                  {currentPlayer.role && (
                    <span className="text-white/50">{currentPlayer.role}</span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>No active player loaded on stage. Load a player first.</span>
            </div>
          )}

          {/* Error Banner */}
          {errorBanner && (
            <div
              role="alert"
              data-testid="manual-bidding-error"
              className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span className="flex-1 leading-relaxed">{errorBanner}</span>
            </div>
          )}

          {/* Paused / Controls Locked Notice */}
          {(isPaused || controlsLocked) && (
            <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-200 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                {isPaused
                  ? "Auction is paused. Resume the auction to record manual bids or settle a sale."
                  : "Operator controls are currently locked in read-only mode."}
              </span>
            </div>
          )}

          {/* ═══════════════ PRE-START VIEW ═══════════════ */}
          {currentPlayer && manualStage == null && (
            <div className="space-y-4">
              {timerActive && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-200 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    An automatic bidding timer is currently running. Pause or stop the automatic timer before starting manual floor bidding.
                  </span>
                </div>
              )}

              {previousLeaderExists && (
                <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <div className="space-y-1">
                      <p className="font-bold text-amber-300">
                        Previous Automatic Leader Active: {state?.currentBidTeamName} ({formatAmount(state?.currentBid ?? 0)})
                      </p>
                      <p className="text-amber-100/80 leading-relaxed">
                        Starting manual floor bidding clears the automatic leader, resets the floor opening price to base price ({formatAmount(basePrice)}), and logs this override in the audit trail.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-white cursor-pointer pt-1">
                    <Checkbox
                      checked={confirmOverrideLeader}
                      onCheckedChange={(v) => setConfirmOverrideLeader(Boolean(v))}
                      data-testid="confirm-override-leader-checkbox"
                    />
                    <span>
                      I confirm clearing the automatic leader and starting manual bidding at base price
                    </span>
                  </label>
                  <AuditReasonField
                    optional
                    value={startReason}
                    onChange={setStartReason}
                    label="Override audit reason (optional)"
                    placeholder="Optional note explaining why online bidding was switched to manual floor bidding (min 10 chars if entered)…"
                  />
                </div>
              )}

              <div className="p-4 rounded-xl border border-white/10 bg-white/[0.03] space-y-2 text-xs text-white/75">
                <p className="font-bold text-white text-sm">
                  Two-Stage Manual Floor Bidding
                </p>
                <p>
                  1. Click <strong className="text-white">Start Manual Bidding</strong> to switch all live LED, OBS, Fan &amp; Owner screens to Floor Bidding mode without assigning a team.
                </p>
                <p>
                  2. Tap each announced floor bid on the dynamic ladder, close bidding when finished, then choose the winning team in Stage 2.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  data-testid="start-manual-bidding-btn"
                  disabled={
                    isMutating ||
                    controlsLocked ||
                    isPaused ||
                    timerActive ||
                    (previousLeaderExists && !confirmOverrideLeader)
                  }
                  onClick={handleStartManualBidding}
                  className={accentPrimaryBtn}
                >
                  <Play className="w-4 h-4 mr-1.5" />
                  {startManualMut.isPending
                    ? "Starting…"
                    : "Start Manual Bidding"}
                </Button>
              </div>
            </div>
          )}

          {/* ═══════════════ STAGE 1: LIVE MANUAL BIDDING ═══════════════ */}
          {currentPlayer && isStage1 && (
            <div className="space-y-4">
              {/* Dominant Current Announced Bid + Next Suggested Bid */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                {/* Current Announced Bid (3 cols) */}
                <div className="md:col-span-3 p-4 rounded-xl border border-white/15 bg-black/35 flex flex-col justify-between gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                      {hasRecordedBid
                        ? "Current Announced Bid"
                        : "Awaiting Opening Floor Bid"}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 border border-white/15 text-white/85">
                      <ShieldAlert className="w-3 h-3 text-amber-300" />
                      No team assigned yet
                    </span>
                  </div>

                  <div
                    data-testid="manual-current-bid-amount"
                    className={`text-3xl sm:text-4xl font-black font-mono tabular-nums tracking-tight ${
                      hasRecordedBid ? accentText : "text-white/75"
                    }`}
                  >
                    {hasRecordedBid
                      ? formatAmount(serverCurrentBid)
                      : formatAmount(basePrice)}
                  </div>

                  <div className="text-[11px] text-white/55">
                    {hasRecordedBid
                      ? "Synchronized across Operator, LED, OBS, Fan & Owner screens."
                      : `Floor bidding is live. Click ${formatAmount(ladder.nextSuggestedBid)} or enter any valid opening bid >= base price.`}
                  </div>
                </div>

                {/* Next Suggested Bid Callout (2 cols — Never Auto-Submitted) */}
                <div className="md:col-span-2 p-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      Next Suggested Bid
                    </span>
                    <span className="text-[10px] font-mono text-emerald-200/80">
                      {hasRecordedBid
                        ? `+${formatShort(ladder.currentIncrement)}`
                        : "Opening"}
                    </span>
                  </div>

                  <div
                    data-testid="manual-next-suggested-amount"
                    className="text-2xl font-black font-mono tabular-nums text-emerald-300"
                  >
                    {formatAmount(ladder.nextSuggestedBid)}
                  </div>

                  <Button
                    type="button"
                    data-testid="record-next-suggested-btn"
                    disabled={isMutating || controlsLocked || isPaused || historyFetching && !manualHistory}
                    onClick={() => handleRecordManualBid(ladder.nextSuggestedBid)}
                    className="w-full h-9 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                  >
                    {placeManualBidMut.isPending
                      ? "Recording…"
                      : `Record ${formatAmount(ladder.nextSuggestedBid)}`}
                  </Button>
                </div>
              </div>

              {/* Dynamic Quick Bid Ladder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold uppercase tracking-wider text-white/75">
                    Quick Bid Ladder
                  </Label>
                  <span className="text-[11px] text-white/50">
                    Click exact announced amount (jumps permitted)
                  </span>
                </div>
                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                  data-testid="manual-bid-ladder"
                >
                  {ladder.ladderAmounts.map((amt, index) => {
                    const isSuggested = amt === ladder.nextSuggestedBid;
                    const delta = hasRecordedBid
                      ? amt - serverCurrentBid
                      : amt - basePrice;
                    return (
                      <Button
                        key={amt}
                        type="button"
                        variant="outline"
                        data-testid={`ladder-bid-${amt}`}
                        disabled={isMutating || controlsLocked || isPaused}
                        onClick={() => handleRecordManualBid(amt)}
                        className={`h-auto py-2 px-2.5 flex flex-col items-start justify-center rounded-xl border text-left transition-all ${
                          isSuggested
                            ? "border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-white"
                            : "border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-white"
                        }`}
                      >
                        <span className="text-xs sm:text-sm font-black font-mono tabular-nums">
                          {formatAmount(amt)}
                        </span>
                        <span className="text-[10px] font-mono text-white/55">
                          {!hasRecordedBid && index === 0
                            ? "Opening Base"
                            : `+${formatShort(delta)}`}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Increment Options (+1x, +2x, +5x) */}
              {hasRecordedBid && ladder.incrementChoices.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold uppercase tracking-wider text-white/75">
                    Quick Raise Increments
                  </Label>
                  <div className="grid grid-cols-3 gap-2">
                    {ladder.incrementChoices.map((choice) => (
                      <Button
                        key={choice.multiplier}
                        type="button"
                        variant="outline"
                        data-testid={`quick-inc-${choice.multiplier}x`}
                        disabled={isMutating || controlsLocked || isPaused}
                        onClick={() => handleRecordManualBid(choice.targetAmount)}
                        className="h-auto py-2 px-2.5 flex flex-col items-start rounded-xl border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-white"
                      >
                        <span className="text-xs font-black font-mono text-sky-300">
                          +{formatShort(choice.delta)} ({choice.multiplier}x)
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-white/75">
                          → {formatAmount(choice.targetAmount)}
                        </span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom Manual Amount Entry */}
              <div className="p-3.5 rounded-xl border border-white/12 bg-white/[0.03] space-y-2">
                <Label
                  htmlFor="manual-custom-bid-input"
                  className="text-xs font-bold text-white/85"
                >
                  Custom Announced Bid Amount
                </Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1 space-y-1">
                    <Input
                      id="manual-custom-bid-input"
                      data-testid="manual-custom-bid-input"
                      type="number"
                      min={0}
                      placeholder={
                        hasRecordedBid
                          ? `Enter > ${serverCurrentBid}`
                          : `Enter >= ${basePrice}`
                      }
                      value={customBidInput}
                      onChange={(e) => setCustomBidInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSubmitCustomBid();
                        }
                      }}
                      className="h-10 font-mono text-sm font-bold bg-black/50 border-white/20"
                    />
                    <IndianAmountHint value={customBidInput} />
                  </div>
                  <Button
                    type="button"
                    data-testid="record-custom-bid-btn"
                    disabled={
                      isMutating ||
                      controlsLocked ||
                      isPaused ||
                      !customBidInput.trim() ||
                      (customBidPreview != null && !customBidPreview.ok)
                    }
                    onClick={handleSubmitCustomBid}
                    className={`h-10 px-4 shrink-0 rounded-xl ${accentPrimaryBtn}`}
                  >
                    Record Custom Bid
                  </Button>
                </div>
                {customBidPreview && !customBidPreview.ok && (
                  <p className="text-[11px] text-amber-300 font-medium">
                    {customBidPreview.error}
                  </p>
                )}
              </div>

              {/* Audited Amount Correction (Expandable) */}
              <div className="rounded-xl border border-white/12 bg-white/[0.02] overflow-hidden">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-white/80">
                    <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Audited Bid Correction</span>
                    <span className="text-[10px] font-normal text-white/50">
                      (lower or adjust misheard bid)
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="toggle-correction-btn"
                    disabled={!hasRecordedBid || isMutating || controlsLocked || isPaused}
                    onClick={() => {
                      setCorrectionOpen((prev) => !prev);
                      setErrorBanner(null);
                    }}
                    className="h-7 text-[11px]"
                  >
                    {correctionOpen ? "Hide" : "Correct Bid"}
                  </Button>
                </div>

                {correctionOpen && hasRecordedBid && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-3 bg-black/25">
                    <div className="space-y-1">
                      <Label
                        htmlFor="manual-correction-amount-input"
                        className="text-xs font-bold text-amber-300"
                      >
                        Corrected Amount (floor: {formatAmount(basePrice)})
                      </Label>
                      <Input
                        id="manual-correction-amount-input"
                        data-testid="manual-correction-amount-input"
                        type="number"
                        min={basePrice}
                        placeholder={`New amount (current: ${serverCurrentBid})`}
                        value={correctionInput}
                        onChange={(e) => setCorrectionInput(e.target.value)}
                        className="h-9 font-mono text-sm font-bold bg-black/50 border-amber-500/35"
                      />
                      <IndianAmountHint value={correctionInput} />
                      {correctionPreview && !correctionPreview.ok && (
                        <p className="text-[11px] text-rose-300">
                          {correctionPreview.error}
                        </p>
                      )}
                    </div>

                    <div data-testid="manual-correction-reason-field">
                      <AuditReasonField
                        value={correctionReason}
                        onChange={setCorrectionReason}
                        label="Audit Reason (required, private to organizers)"
                        placeholder="Explain why the floor bid is being corrected (min 10 characters)…"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-white/50">
                        Reason stays private — never sent to LED, OBS, Fan, or Owner screens.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        data-testid="apply-correction-btn"
                        disabled={
                          isMutating ||
                          controlsLocked ||
                          isPaused ||
                          !correctionInput.trim() ||
                          !isAuditReasonValid(correctionReason) ||
                          (correctionPreview != null && !correctionPreview.ok)
                        }
                        onClick={handleSubmitCorrection}
                        className="bg-amber-600 hover:bg-amber-500 text-white font-bold"
                      >
                        Apply Correction
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Organizer-Only Recent Bid Activity History */}
              <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white/80 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-white/60" />
                    Recent Floor Activity (Organizer Only)
                  </span>
                  <span className="text-[10px] font-mono text-white/45">
                    {historyEntries.length} event{historyEntries.length === 1 ? "" : "s"}
                  </span>
                </div>
                {historyEntries.length === 0 ? (
                  <p className="text-[11px] text-white/45 italic">
                    Loading round history…
                  </p>
                ) : (
                  <div
                    className="max-h-36 overflow-y-auto space-y-1.5 pr-1"
                    data-testid="manual-bid-history-list"
                  >
                    {historyEntries.map((entry) => {
                      const badge = actionBadgeProps(entry.action);
                      return (
                        <div
                          key={entry.id}
                          className="flex flex-col gap-0.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/10 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-mono text-white/40">
                                #{entry.sequenceNo}
                              </span>
                              <span
                                className={`text-[9px] px-1.5 py-0.5 rounded border font-bold uppercase ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span className="font-mono font-bold text-white tabular-nums">
                                {entry.action === "correction" && entry.previousAmount != null
                                  ? `${formatAmount(entry.previousAmount)} → ${formatAmount(entry.amount)}`
                                  : formatAmount(entry.amount)}
                              </span>
                            </div>
                            <span className="text-[10px] text-white/45 font-mono shrink-0">
                              {new Date(entry.createdAt).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              })}
                            </span>
                          </div>
                          {entry.reason && (
                            <p className="text-[10px] text-amber-200/80 pl-6 truncate">
                              Reason: {entry.reason}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Stage 1 Footer Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/10">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setMinimizeConfirmOpen(true)}
                  className="text-xs text-white/60 hover:text-white justify-start sm:justify-center"
                >
                  Minimize (Keep Floor Live)
                </Button>
                <div className="flex flex-col sm:items-end gap-1">
                  <Button
                    type="button"
                    data-testid="close-manual-bidding-btn"
                    disabled={
                      isMutating ||
                      controlsLocked ||
                      isPaused ||
                      !hasRecordedBid
                    }
                    onClick={handleCloseBidding}
                    className={`px-5 ${accentPrimaryBtn}`}
                  >
                    {setStageMut.isPending
                      ? "Closing…"
                      : "Close Bidding & Select Team"}
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                  {!hasRecordedBid && (
                    <span className="text-[10px] text-white/50">
                      Record at least 1 floor bid to proceed to team selection
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════ STAGE 2: TEAM SELECTION & CONFIRM SOLD ═══════════════ */}
          {currentPlayer && isStage2 && (
            <div className="space-y-4">
              {/* Locked Final Amount (Read-only, No Override) */}
              <div className="p-4 rounded-xl border border-sky-500/40 bg-sky-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200">
                      <Lock className="w-3 h-3" />
                      Locked Final Price
                    </span>
                    <span className="text-xs font-bold text-white/75">
                      Stage 1 Bidding Closed
                    </span>
                  </div>
                  <p className="text-[11px] text-white/65">
                    Derived exclusively from the server floor bid. Reopen bidding to modify this amount.
                  </p>
                </div>
                <div
                  data-testid="stage2-locked-amount"
                  className="text-3xl font-black font-mono tabular-nums text-white shrink-0"
                >
                  {formatAmount(lockedAmount)}
                </div>
              </div>

              {/* Team Selection Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold uppercase tracking-wider text-white/85">
                    Select Winning Team <span className="text-rose-400">*</span>
                  </Label>
                  <span className="text-[11px] text-white/50">
                    Showing purse, max permissible bid &amp; squad/category eligibility
                  </span>
                </div>

                <TooltipProvider delayDuration={120}>
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1"
                    data-testid="stage2-team-grid"
                  >
                    {teamEligibilityList.map(({ team, eligibility }) => {
                      const isSelected = selectedTeamId === String(team.id);
                      const shortCode = (team.shortCode || team.name)
                        .slice(0, 5)
                        .toUpperCase();

                      return (
                        <Tooltip key={team.id}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              data-testid={`stage2-team-card-${team.id}`}
                              disabled={!eligibility.eligible || isMutating}
                              onClick={() => {
                                if (!eligibility.eligible) return;
                                setSelectedTeamId(String(team.id));
                                setErrorBanner(null);
                              }}
                              style={{
                                borderLeftWidth: "4px",
                                borderLeftColor: team.color || "#64748b",
                              }}
                              className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                                isSelected
                                  ? `${accentRing} text-white shadow-sm`
                                  : !eligibility.eligible
                                    ? "border-white/10 bg-white/[0.02] opacity-45 cursor-not-allowed"
                                    : "border-white/12 bg-white/[0.04] hover:border-white/30 hover:bg-white/[0.08] cursor-pointer"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {team.logoUrl ? (
                                    <img
                                      src={team.logoUrl}
                                      alt={team.name}
                                      className="w-6 h-6 rounded object-contain shrink-0"
                                    />
                                  ) : (
                                    <span
                                      className="w-6 h-6 rounded flex items-center justify-center text-[10px] font-mono font-bold shrink-0"
                                      style={{
                                        backgroundColor: `${team.color || "#64748b"}33`,
                                        color: team.color || "#e2e8f0",
                                      }}
                                    >
                                      {shortCode.slice(0, 2)}
                                    </span>
                                  )}
                                  <span className="font-bold text-xs text-white truncate">
                                    {team.name}
                                  </span>
                                </div>
                                {!eligibility.eligible ? (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 font-black shrink-0">
                                    {eligibility.badgeLabel}
                                  </span>
                                ) : isSelected ? (
                                  <CheckCircle className={`w-4 h-4 shrink-0 ${accentText}`} />
                                ) : null}
                              </div>

                              <div className="grid grid-cols-2 gap-x-2 text-[10px] tabular-nums text-white/65">
                                <span>
                                  Purse:{" "}
                                  <strong className="font-mono text-white/90">
                                    {formatShort(eligibility.remainingPurse)}
                                  </strong>
                                </span>
                                <span>
                                  Max Bid:{" "}
                                  <strong
                                    className={`font-mono ${
                                      eligibility.maxAllowedBid >= lockedAmount
                                        ? "text-emerald-300"
                                        : "text-rose-300"
                                    }`}
                                  >
                                    {formatShort(eligibility.maxAllowedBid)}
                                  </strong>
                                </span>
                                <span>
                                  Squad:{" "}
                                  <strong className="font-mono text-white/85">
                                    {eligibility.playersBought}/
                                    {eligibility.maximumSquadSize || "∞"}
                                  </strong>
                                </span>
                                {eligibility.categoryMaxPlayers != null && (
                                  <span>
                                    Cat:{" "}
                                    <strong className="font-mono text-white/85">
                                      {eligibility.categoryCount ?? 0}/
                                      {eligibility.categoryMaxPlayers}
                                    </strong>
                                  </span>
                                )}
                              </div>
                            </button>
                          </TooltipTrigger>
                          <TooltipContent
                            side="top"
                            className="bg-slate-900 border border-slate-700 text-white p-2.5 text-[11px] space-y-1 max-w-xs z-[9999]"
                          >
                            <p className="font-bold">{team.name}</p>
                            <p>
                              Available Purse: {formatAmount(eligibility.remainingPurse)} · Max Bid:{" "}
                              {formatAmount(eligibility.maxAllowedBid)}
                            </p>
                            {eligibility.reasonText && (
                              <p className="text-rose-300 font-medium">
                                {eligibility.reasonText}
                              </p>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </TooltipProvider>
              </div>

              {/* Selected Team Summary */}
              {selectedTeamEntry && (
                <div className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-medium text-emerald-200">
                    <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>
                      Assigning <strong>{currentPlayer.name}</strong> to{" "}
                      <strong>{selectedTeamEntry.team.name}</strong> for{" "}
                      <strong className="font-mono">{formatAmount(lockedAmount)}</strong>
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-emerald-100/85 tabular-nums">
                    Purse left after sale:{" "}
                    <strong>
                      {formatAmount(
                        selectedTeamEntry.eligibility.remainingPurse -
                          lockedAmount,
                      )}
                    </strong>
                  </div>
                </div>
              )}

              {/* Stage 2 Footer Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="back-to-bidding-btn"
                    disabled={isMutating || controlsLocked || isPaused}
                    onClick={() => setReopenConfirmOpen(true)}
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                    Back to Bidding
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setMinimizeConfirmOpen(true)}
                    className="text-xs text-white/60 hover:text-white"
                  >
                    Minimize
                  </Button>
                </div>

                <Button
                  type="button"
                  data-testid="confirm-manual-sold-btn"
                  disabled={
                    isMutating ||
                    controlsLocked ||
                    isPaused ||
                    !selectedTeamEntry ||
                    !selectedTeamEntry.eligibility.eligible ||
                    lockedAmount <= 0
                  }
                  onClick={() => handleConfirmSold(false)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-5"
                >
                  <CheckCircle className="w-4 h-4 mr-1.5" />
                  {manualSellMut.isPending
                    ? "Confirming Sale…"
                    : `Confirm SOLD · ${formatAmount(lockedAmount)}`}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Reopen Bidding Confirmation */}
      <AlertDialog open={reopenConfirmOpen} onOpenChange={setReopenConfirmOpen}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-amber-400" />
              Reopen Live Manual Bidding?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  This unlocks the current price ({formatAmount(lockedAmount)}) and returns all displays to Stage 1 Live Floor Bidding without selling the player yet.
                </p>
                <AuditReasonField
                  optional
                  value={reopenReason}
                  onChange={setReopenReason}
                  label="Reopen reason (optional)"
                  placeholder="Optional note for reopening bidding (min 10 chars if provided)…"
                />
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isMutating}
              onClick={() => {
                setReopenConfirmOpen(false);
                setReopenReason("");
              }}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-reopen-bidding-btn"
              disabled={isMutating || !isOptionalAuditReasonValid(reopenReason)}
              onClick={(e) => {
                e.preventDefault();
                handleConfirmReopenBidding();
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white"
            >
              {setStageMut.isPending ? "Reopening…" : "Yes, Back to Bidding"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Minimize Accidental-Close Guard */}
      <AlertDialog
        open={minimizeConfirmOpen}
        onOpenChange={setMinimizeConfirmOpen}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
              Minimize Manual Floor Bidding?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Live manual bidding remains active ({isStage2 ? "Stage 2 · Closed" : "Stage 1 · Bidding"} at{" "}
              {formatAmount(hasRecordedBid ? serverCurrentBid : basePrice)}). You can reopen this dialog anytime from the operator bar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Open</AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-minimize-manual-dialog-btn"
              onClick={confirmMinimizeDialog}
            >
              Minimize Dialog
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Self-Deal Conflict-of-Interest Confirmation Dialog */}
      <AlertDialog
        open={selfDealConfirmOpen}
        onOpenChange={setSelfDealConfirmOpen}
      >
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
                <p>
                  As the organizer, you can override this restriction. This action will be recorded in the audit log.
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
                handleConfirmSold(true);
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
