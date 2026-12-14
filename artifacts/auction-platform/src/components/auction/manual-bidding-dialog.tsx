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
  const [activityOpen, setActivityOpen] = useState(false);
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
      setActivityOpen(false);
      setSelfDealConfirmOpen(false);
      setSelfDealConflictType(null);
    }
  }, [currentPlayer?.id]);

  // Reset correction/activity overlays when entering Stage 2
  useEffect(() => {
    if (isStage2) {
      setCorrectionOpen(false);
      setActivityOpen(false);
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
        stepCount: 9,
      }),
    [basePrice, serverCurrentBid, hasRecordedBid, activeBidTiers, fallbackIncrement],
  );

  // Alternative quick-ladder amounts excluding the primary Next Suggested Bid to avoid duplicate controls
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

  async function handleReopenBidding() {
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
        },
      });
      setSelectedTeamId("");
      syncAfterMutation(result);
    } catch (err) {
      handleMutationFailure(err, "Could not reopen Stage 1 bidding.");
    } finally {
      inFlightRef.current = false;
    }
  }

  const lockedAmount = isStage2 ? serverCurrentBid : 0;
  // Live eligibility updates on every recorded bid/correction in Stage 1 as well as locked Stage 2
  const effectiveBidForEligibility = isStage2
    ? lockedAmount
    : hasRecordedBid
      ? serverCurrentBid
      : basePrice;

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
      // Optimistically update players cache so sidebar/header counts reflect SOLD immediately
      qc.setQueryData<Array<{ id: number; status: string; teamId?: number | null; soldPrice?: number | null }>>(
        getListPlayersQueryKey(tournamentId),
        (prev) =>
          Array.isArray(prev)
            ? prev.map((p) =>
                p.id === currentPlayer?.id
                  ? { ...p, status: "sold", teamId: selectedTeamEntry.team.id, soldPrice: lockedAmount }
                  : p,
              )
            : prev,
      );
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

  const eligibleCount = teamEligibilityList.filter((t) => t.eligibility.eligible).length;
  const teamCount = teamEligibilityList.length;
  const isDenseTeams = teamCount > 12;
  const teamGridColsClass =
    teamCount <= 6
      ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
      : teamCount <= 12
        ? "grid-cols-2 lg:grid-cols-3"
        : teamCount <= 20
          ? "grid-cols-2 lg:grid-cols-4"
          : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";

  const latestActivity = historyEntries[0] ?? null;

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent
          className="fixed inset-0 left-0 top-0 translate-x-0 translate-y-0 w-screen h-screen max-w-none max-h-none rounded-none border-0 p-0 m-0 overflow-hidden flex flex-col bg-[#080E1C] text-white [&>button.absolute]:hidden"
          data-testid="manual-bidding-dialog"
          onInteractOutside={(e) => {
            if (isRoundActive) {
              e.preventDefault();
            }
          }}
          onEscapeKeyDown={(e) => {
            if (correctionOpen || activityOpen) {
              e.preventDefault();
              setCorrectionOpen(false);
              setActivityOpen(false);
              return;
            }
            if (isRoundActive) {
              e.preventDefault();
              setMinimizeConfirmOpen(true);
            }
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Manual Floor Bidding Cockpit</DialogTitle>
            <DialogDescription>
              Single-screen manual floor bidding and team selection workspace.
            </DialogDescription>
          </DialogHeader>

          {/* ═══════════════ A. COMPACT PLAYER HEADER (56px fixed) ═══════════════ */}
          <header className="h-14 shrink-0 px-4 border-b border-white/10 bg-[#0B1224] flex items-center justify-between gap-3">
            {currentPlayer ? (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-white/15 bg-white/5 flex items-center justify-center">
                  {currentPlayer.photoUrl ? (
                    <img
                      src={cldUrl(currentPlayer.photoUrl, "playerCard")}
                      alt={currentPlayer.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-5 h-5 text-white/40" />
                  )}
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <Gavel className={`w-4 h-4 shrink-0 ${accentText}`} />
                  <h2 className="font-black text-sm sm:text-base text-white truncate">
                    {currentPlayer.name}
                  </h2>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-white/85 font-mono font-bold shrink-0">
                    #{currentPlayer.serialNo ?? currentPlayer.jerseyNumber ?? currentPlayer.id}
                  </span>
                  {activeCategory?.name && (
                    <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-white/10 text-white/75 font-semibold shrink-0">
                      {activeCategory.name}
                    </span>
                  )}
                </div>
                <div className="hidden md:flex items-center gap-4 text-xs text-white/65 tabular-nums ml-3 pl-3 border-l border-white/10 shrink-0">
                  <span>
                    Base: <strong className="text-white font-mono">{formatAmount(basePrice)}</strong>
                  </span>
                  <span>
                    Step: <strong className="text-white font-mono">+{formatShort(ladder.currentIncrement)}</strong>
                  </span>
                  {currentPlayer.role && (
                    <span className="text-white/50">{currentPlayer.role}</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>No active player loaded on stage</span>
              </div>
            )}

            <div className="flex items-center gap-2.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border font-mono font-bold uppercase tracking-wider ${
                  isStage2
                    ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                    : isStage1
                      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                      : "bg-white/10 border-white/15 text-white/75"
                }`}
              >
                {isStage1 && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
                {isStage2 ? "Closed · Select Team" : isStage1 ? "Live Floor" : "Ready"}
              </span>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  isRoundActive ? setMinimizeConfirmOpen(true) : onOpenChange(false)
                }
                className="h-8 px-3 text-xs border-white/15 bg-white/5 hover:bg-white/10 text-white/80"
              >
                {isRoundActive ? "Minimize" : "Close"}
              </Button>
            </div>
          </header>

          {/* Slim Floating Error / Lock Strip (does not shift layout) */}
          {(errorBanner || isPaused || controlsLocked) && (
            <div className="shrink-0 px-4 py-1.5 bg-rose-950/80 border-b border-rose-500/35 flex items-center gap-2 text-xs text-rose-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
              <span className="truncate flex-1" role="alert" data-testid="manual-bidding-error">
                {errorBanner ||
                  (isPaused
                    ? "Auction is paused. Resume the auction to record bids or settle a sale."
                    : "Operator controls are currently locked in read-only mode.")}
              </span>
              {errorBanner && (
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-[11px] underline text-rose-300 hover:text-white shrink-0"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* ═══════════════ TWO-COLUMN COCKPIT BODY ═══════════════ */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-y-auto lg:overflow-hidden">
            {/* LEFT PANE: BIDDING ENGINE */}
            <section className="lg:col-span-5 flex flex-col gap-2.5 min-h-0">
              {!currentPlayer ? (
                <div className="flex-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 flex items-center justify-center text-amber-200 text-sm">
                  Load a player onto the stage to start manual floor bidding.
                </div>
              ) : manualStage == null ? (
                <div className="flex-1 rounded-xl border border-white/12 bg-white/[0.03] p-5 flex flex-col justify-center gap-4">
                  {timerActive && (
                    <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-200 text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <span>
                        Automatic bidding timer is running. Pause or stop it before starting manual floor bidding.
                      </span>
                    </div>
                  )}

                  {previousLeaderExists && (
                    <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2.5">
                      <p className="text-xs font-bold text-amber-300">
                        Previous Automatic Leader: {state?.currentBidTeamName} ({formatAmount(state?.currentBid ?? 0)})
                      </p>
                      <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                        <Checkbox
                          checked={confirmOverrideLeader}
                          onCheckedChange={(v) => setConfirmOverrideLeader(Boolean(v))}
                          data-testid="confirm-override-leader-checkbox"
                        />
                        <span>Clear automatic leader and start at base price ({formatAmount(basePrice)})</span>
                      </label>
                      <AuditReasonField
                        optional
                        value={startReason}
                        onChange={setStartReason}
                        label="Override audit reason (optional)"
                        placeholder="Optional note (min 10 chars if entered)…"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <div>
                      <p className="text-sm font-bold text-white">Ready to Start Floor Bidding</p>
                      <p className="text-xs text-white/60">
                        Opens at {formatAmount(basePrice)} with no team assigned.
                      </p>
                    </div>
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
                      className={`h-11 px-5 ${accentPrimaryBtn}`}
                    >
                      <Play className="w-4 h-4 mr-1.5" />
                      {startManualMut.isPending ? "Starting…" : "Start Manual Bidding"}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* B. LIVE BID PANEL + C. NEXT SUGGESTED BID */}
                  <div className="grid grid-cols-12 gap-2.5 shrink-0">
                    {/* B. Live Bid Panel (7 cols) */}
                    <div
                      className={`col-span-7 p-3.5 rounded-xl border flex flex-col justify-between min-h-[116px] ${
                        isStage2
                          ? "border-amber-400/50 bg-amber-500/10"
                          : "border-white/15 bg-black/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-white/65 flex items-center gap-1.5">
                          {isStage2 && <Lock className="w-3 h-3 text-amber-300" />}
                          {isStage2
                            ? "Locked Final Price"
                            : hasRecordedBid
                              ? "Live Bid"
                              : "Opening Floor"}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 border border-white/15 text-white/85">
                          No team assigned yet
                        </span>
                      </div>

                      <div
                        data-testid={isStage2 ? "stage2-locked-amount" : "manual-current-bid-amount"}
                        className={`text-3xl xl:text-4xl font-black font-mono tabular-nums tracking-tight my-auto ${
                          isStage2
                            ? "text-amber-300"
                            : hasRecordedBid
                              ? accentText
                              : "text-white/75"
                        }`}
                      >
                        {isStage2
                          ? formatAmount(lockedAmount)
                          : hasRecordedBid
                            ? formatAmount(serverCurrentBid)
                            : formatAmount(basePrice)}
                      </div>

                      <div className="text-[11px] text-white/55">
                        {isStage2
                          ? "Bidding closed · Select winning team →"
                          : hasRecordedBid
                            ? "Authoritative floor price"
                            : "Awaiting first recorded bid"}
                      </div>
                    </div>

                    {/* C. Next Suggested Bid (5 cols — Never Auto-Submitted) */}
                    <div
                      className={`col-span-5 p-3.5 rounded-xl border border-dashed flex flex-col justify-between min-h-[116px] transition-opacity ${
                        isStage2
                          ? "border-white/10 bg-white/[0.02] opacity-45"
                          : "border-emerald-400/60 bg-emerald-500/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Suggested
                        </span>
                        <span className="text-[10px] font-mono text-emerald-200/80">
                          {hasRecordedBid ? `+${formatShort(ladder.currentIncrement)}` : "Open"}
                        </span>
                      </div>

                      <div
                        data-testid="manual-next-suggested-amount"
                        className="text-xl xl:text-2xl font-black font-mono tabular-nums text-emerald-300"
                      >
                        {formatAmount(ladder.nextSuggestedBid)}
                      </div>

                      <Button
                        type="button"
                        data-testid="record-next-suggested-btn"
                        disabled={
                          !isStage1 ||
                          isMutating ||
                          controlsLocked ||
                          isPaused ||
                          (historyFetching && !manualHistory)
                        }
                        onClick={() => handleRecordManualBid(ladder.nextSuggestedBid)}
                        className="w-full h-10 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                      >
                        {placeManualBidMut.isPending
                          ? "Recording…"
                          : `Record ${formatAmount(ladder.nextSuggestedBid)}`}
                      </Button>
                    </div>
                  </div>

                  {/* D. QUICK BID LADDER (Alternative jumps only — no duplicate of Next Suggested) */}
                  <div
                    className={`flex-1 min-h-0 flex flex-col justify-between gap-2.5 p-3 rounded-xl border border-white/10 bg-white/[0.02] transition-opacity ${
                      isStage2 ? "opacity-45 pointer-events-none" : ""
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                          Quick Bid Ladder (Alternative Jumps)
                        </Label>
                        <span className="text-[10px] text-white/50 font-mono">
                          Step +{formatShort(ladder.currentIncrement)}
                        </span>
                      </div>

                      <div
                        className="grid grid-cols-4 gap-2"
                        data-testid="manual-bid-ladder"
                      >
                        {alternativeLadderAmounts.map((amt) => {
                          const delta = hasRecordedBid
                            ? amt - serverCurrentBid
                            : amt - basePrice;
                          return (
                            <Button
                              key={amt}
                              type="button"
                              variant="outline"
                              data-testid={`ladder-bid-${amt}`}
                              disabled={!isStage1 || isMutating || controlsLocked || isPaused}
                              onClick={() => handleRecordManualBid(amt)}
                              className="min-h-[48px] h-auto py-1.5 px-2 flex flex-col items-start justify-center rounded-xl border-white/15 bg-white/[0.04] hover:bg-white/[0.12] hover:border-white/30 text-white text-left"
                            >
                              <span className="text-xs font-black font-mono tabular-nums leading-tight">
                                {formatAmount(amt)}
                              </span>
                              <span className="text-[10px] font-mono text-white/55">
                                {delta === 0 ? "Base" : `+${formatShort(delta)}`}
                              </span>
                            </Button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom Announced Amount */}
                    <div className="pt-2 border-t border-white/10 space-y-1">
                      <div className="flex items-center gap-2">
                        <Input
                          id="manual-custom-bid-input"
                          data-testid="manual-custom-bid-input"
                          type="number"
                          min={0}
                          disabled={!isStage1 || isMutating || controlsLocked || isPaused}
                          placeholder={
                            hasRecordedBid
                              ? `Custom > ${serverCurrentBid}`
                              : `Custom >= ${basePrice}`
                          }
                          value={customBidInput}
                          onChange={(e) => setCustomBidInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSubmitCustomBid();
                            }
                          }}
                          className="h-10 flex-1 font-mono text-sm font-bold bg-black/50 border-white/20"
                        />
                        <Button
                          type="button"
                          data-testid="record-custom-bid-btn"
                          disabled={
                            !isStage1 ||
                            isMutating ||
                            controlsLocked ||
                            isPaused ||
                            !customBidInput.trim() ||
                            (customBidPreview != null && !customBidPreview.ok)
                          }
                          onClick={handleSubmitCustomBid}
                          className={`h-10 px-4 shrink-0 rounded-xl ${accentPrimaryBtn}`}
                        >
                          Record Custom
                        </Button>
                      </div>
                      <div className="min-h-[16px] flex items-center justify-between gap-2 text-[11px]">
                        <IndianAmountHint value={customBidInput} />
                        {customBidPreview && !customBidPreview.ok && (
                          <span className="text-amber-300 font-medium truncate">
                            {customBidPreview.error}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* RIGHT PANE: E. PERSISTENT TEAM SELECTION PANEL (Zero-scroll adaptive grid) */}
            <section className="lg:col-span-7 flex flex-col min-h-0 rounded-xl border border-white/12 bg-white/[0.025] p-3">
              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10 shrink-0">
                <div className="flex items-center gap-2">
                  <Label className="text-xs font-black uppercase tracking-wider text-white/90">
                    Teams ({teamCount})
                  </Label>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-bold">
                    {eligibleCount} eligible
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-white/60">
                  {isStage2
                    ? "Select winning team to Confirm SOLD"
                    : isStage1
                      ? "Live eligibility · Unlocks on Close Bidding"
                      : "Team readiness preview"}
                </span>
              </div>

              <TooltipProvider delayDuration={120}>
                <div
                  className={`flex-1 min-h-0 grid ${teamGridColsClass} gap-1.5 content-start`}
                  data-testid="stage2-team-grid"
                >
                  {teamEligibilityList.map(({ team, eligibility }) => {
                    const isSelected = selectedTeamId === String(team.id);
                    const isDisabled = isStage2
                      ? !eligibility.eligible || isMutating
                      : true;
                    const shortCode = (team.shortCode || team.name)
                      .slice(0, 5)
                      .toUpperCase();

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
                              if (!isStage2 || !eligibility.eligible) return;
                              setSelectedTeamId(String(team.id));
                              setErrorBanner(null);
                            }}
                            style={{
                              borderLeftWidth: "4px",
                              borderLeftColor: team.color || "#64748b",
                            }}
                            className={`${isDenseTeams ? "p-2" : "p-2.5"} rounded-lg border text-left transition-all flex flex-col justify-between gap-1 ${
                              isSelected
                                ? `${accentRing} text-white shadow-sm`
                                : !eligibility.eligible
                                  ? "border-white/10 bg-white/[0.015] opacity-45 cursor-not-allowed"
                                  : isStage1
                                    ? "border-white/12 bg-white/[0.035] opacity-85 cursor-default"
                                    : "border-white/15 bg-white/[0.05] hover:border-white/35 hover:bg-white/[0.1] cursor-pointer"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {team.logoUrl ? (
                                  <img
                                    src={team.logoUrl}
                                    alt={team.name}
                                    className={`${isDenseTeams ? "w-4 h-4" : "w-5 h-5"} rounded object-contain shrink-0`}
                                  />
                                ) : (
                                  <span
                                    className={`${isDenseTeams ? "w-4 h-4 text-[9px]" : "w-5 h-5 text-[10px]"} rounded flex items-center justify-center font-mono font-bold shrink-0`}
                                    style={{
                                      backgroundColor: `${team.color || "#64748b"}33`,
                                      color: team.color || "#e2e8f0",
                                    }}
                                  >
                                    {shortCode.slice(0, 2)}
                                  </span>
                                )}
                                <span
                                  className={`font-bold text-white truncate ${
                                    isDenseTeams ? "text-[11px]" : "text-xs"
                                  }`}
                                >
                                  {isDenseTeams ? shortCode : team.name}
                                </span>
                              </div>

                              {!eligibility.eligible ? (
                                <span className="text-[9px] px-1 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 font-black shrink-0 leading-none">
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
                                <CheckCircle className={`w-4 h-4 shrink-0 ${accentText}`} />
                              ) : null}
                            </div>

                            <div
                              className={
                                isDenseTeams
                                  ? "flex flex-col gap-0.5 tabular-nums text-white/70 text-[10px] leading-tight"
                                  : "grid grid-cols-2 gap-x-1 tabular-nums text-white/65 leading-tight text-[11px]"
                              }
                            >
                              <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                                <span>{isDenseTeams ? "P" : "Purse:"}</span>
                                <strong className="font-mono text-white/95">
                                  {formatShort(eligibility.remainingPurse)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                                <span>{isDenseTeams ? "M" : "Max:"}</span>
                                <strong
                                  className={`font-mono ${
                                    eligibility.maxAllowedBid >= effectiveBidForEligibility
                                      ? "text-emerald-300"
                                      : "text-rose-300"
                                  }`}
                                >
                                  {formatShort(eligibility.maxAllowedBid)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                                <span>Sq</span>
                                <strong className="font-mono text-white/85">
                                  {eligibility.playersBought}/{eligibility.maximumSquadSize || "∞"}
                                </strong>
                              </div>
                              {eligibility.categoryMaxPlayers != null && (
                                <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                                  <span>Cat</span>
                                  <strong className="font-mono text-white/85">
                                    {eligibility.categoryCount ?? 0}/{eligibility.categoryMaxPlayers}
                                  </strong>
                                </div>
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

          {/* ═══════════════ F. FIXED ACTION BAR (64px fixed) ═══════════════ */}
          {currentPlayer && isRoundActive && (
            <footer className="h-16 shrink-0 px-4 border-t border-white/10 bg-[#0B1224] flex items-center justify-between gap-3 relative">
              {/* Anchored Correction Popover (Zero Layout Shift) */}
              {correctionOpen && isStage1 && hasRecordedBid && (
                <div className="absolute bottom-[calc(100%+8px)] left-3 w-[380px] max-w-[calc(100vw-24px)] rounded-xl border border-amber-500/45 bg-[#0D1527] p-3.5 shadow-2xl z-40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Edit3 className="w-3.5 h-3.5" />
                      Audited Bid Correction (Floor: {formatAmount(basePrice)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setCorrectionOpen(false)}
                      className="text-[11px] text-white/60 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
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
                    <p className="text-[11px] text-rose-300">{correctionPreview.error}</p>
                  )}
                  <div data-testid="manual-correction-reason-field">
                    <AuditReasonField
                      value={correctionReason}
                      onChange={setCorrectionReason}
                      label="Audit Reason (private, min 10 chars)"
                      placeholder="Explain why the floor bid is being corrected…"
                    />
                  </div>
                  <div className="flex justify-end">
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

              {/* Anchored Recent Activity Popover (Zero Layout Shift) */}
              {activityOpen && (
                <div className="absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[420px] max-w-[calc(100vw-24px)] rounded-xl border border-white/20 bg-[#0D1527] p-3 shadow-2xl z-40 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white/90 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-white/60" />
                      Recent Floor Activity (Organizer Only)
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivityOpen(false)}
                      className="text-[11px] text-white/60 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <div
                    className="max-h-56 overflow-y-auto space-y-1.5 pr-1"
                    data-testid="manual-bid-history-list"
                  >
                    {historyEntries.length === 0 ? (
                      <p className="text-[11px] text-white/45 italic">No activity yet.</p>
                    ) : (
                      historyEntries.map((entry) => {
                        const badge = actionBadgeProps(entry.action);
                        return (
                          <div
                            key={entry.id}
                            className="flex flex-col gap-0.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-xs"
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
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Left Action */}
              <div className="flex items-center gap-2 shrink-0">
                {isStage1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="toggle-correction-btn"
                    disabled={!hasRecordedBid || isMutating || controlsLocked || isPaused}
                    onClick={() => {
                      setActivityOpen(false);
                      setCorrectionOpen((prev) => !prev);
                      setErrorBanner(null);
                    }}
                    className="h-10 px-3.5 text-xs border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200"
                  >
                    <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                    {correctionOpen ? "Hide Correction" : "Correct Bid"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="back-to-bidding-btn"
                    disabled={isMutating || controlsLocked || isPaused}
                    onClick={handleReopenBidding}
                    className="h-10 px-4 text-xs border-white/20 bg-white/5 hover:bg-white/10 text-white"
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                    {setStageMut.isPending ? "Reopening…" : "Back to Bidding"}
                  </Button>
                )}
              </div>

              {/* Center Status / Compact Activity */}
              <div className="hidden sm:flex items-center justify-center min-w-0 flex-1">
                {isStage1 ? (
                  <button
                    type="button"
                    data-testid="toggle-activity-btn"
                    onClick={() => {
                      setCorrectionOpen(false);
                      setActivityOpen((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs text-white/80 max-w-full"
                  >
                    <History className="w-3.5 h-3.5 text-white/55 shrink-0" />
                    <span className="truncate font-mono">
                      {latestActivity
                        ? `#${latestActivity.sequenceNo} ${latestActivity.action.toUpperCase()} ${formatAmount(latestActivity.amount)}`
                        : "Activity"}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 font-mono text-white/70 shrink-0">
                      {historyEntries.length}
                    </span>
                  </button>
                ) : selectedTeamEntry ? (
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-200 truncate">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      <strong>{selectedTeamEntry.team.name}</strong> · Purse left:{" "}
                      <strong className="font-mono">
                        {formatAmount(
                          selectedTeamEntry.eligibility.remainingPurse - lockedAmount,
                        )}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-white/55">
                    Select an eligible team on the right, then Confirm SOLD
                  </span>
                )}
              </div>

              {/* Right Primary CTA */}
              <div className="flex items-center gap-2 shrink-0">
                {isStage1 ? (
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
                    className={`h-11 px-5 ${accentPrimaryBtn}`}
                  >
                    {setStageMut.isPending ? "Closing…" : "Close Bidding"}
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                ) : (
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
                    className="h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-black px-5"
                  >
                    <CheckCircle className="w-4 h-4 mr-1.5" />
                    {manualSellMut.isPending
                      ? "Confirming…"
                      : `Confirm SOLD · ${formatAmount(lockedAmount)}`}
                  </Button>
                )}
              </div>
            </footer>
          )}
        </DialogContent>
      </Dialog>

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
              Live manual bidding remains active ({isStage2 ? "Closed" : "Live"} at{" "}
              {formatAmount(hasRecordedBid ? serverCurrentBid : basePrice)}). You can reopen this cockpit anytime from the operator bar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Open</AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-minimize-manual-dialog-btn"
              onClick={confirmMinimizeDialog}
            >
              Minimize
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
