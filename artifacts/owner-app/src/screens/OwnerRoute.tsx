import { useEffect, useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useParams, useLocation } from "wouter";
import { useWakeLock } from "../hooks/useWakeLock";
import {
  useGetTeam, getGetTeamQueryKey,
  useGetTournament, getGetTournamentQueryKey,
  useGetAuctionState, getGetAuctionStateQueryKey,
  useGetTeamPurses, getGetTeamPursesQueryKey,
  placeBid as requestPlaceBid,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { AccessCode } from "@/components/AccessCode";
import {
  clearOwnerSession,
  getStoredOwnerAccessCode,
  isOwnerSessionVerified,
  teamNeedsAccessCode,
  establishOwnerServerSession,
  subscribeOwnerPush,
  logoutOwnerPushAndSession,
} from "@workspace/api-base/owner-auth";
import { Warmup } from "./Warmup";
import { LiveBid } from "./LiveBid";
import { Completed } from "./Completed";
import { Squad } from "./Squad";
import { Scout } from "./Scout";
import { PreAuctionWarRoom } from "./PreAuctionWarRoom";
import { upsertSavedAuction, removeSavedAuction } from "./Launcher";
import { loadOnboardingEntries } from "@/lib/owner-flow";
import { isPlayerOnAuctionStage, AUCTION_STAGE_NAV_MESSAGE } from "@/lib/auction-stage";
import { useAuctionSocket } from "@/hooks/use-auction-socket";
import { useMutationSync } from "@/hooks/use-mutation-sync";
import { sseAwareRefetchInterval } from "@/lib/sse-polling";
import { useBranding } from "@/hooks/useBranding";
import { resolveSplashLogoUrl } from "@/lib/brand-assets";
import { breakCountdownEndsAt, isAuctionPausedForBreak } from "@/lib/break-countdown";
import { selectAuthoritativeTeamPurse, shouldPreferEmbeddedTeamPurses } from "@workspace/api-base";
import { useTeamTheme } from "@/components/OwnerBroadcastBackdrop";

type Screen = "loading" | "gate" | "warmup" | "live" | "squad" | "scout" | "warroom" | "completed";

/** Extract bid error text from ApiError (customFetch) or axios-shaped errors. */
function extractBidErrorMessage(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const e = err as {
    data?: { error?: unknown };
    response?: { data?: { error?: unknown } };
    message?: unknown;
  };
  if (typeof e.data?.error === "string" && e.data.error.trim()) return e.data.error;
  if (typeof e.response?.data?.error === "string" && e.response.data.error.trim()) {
    return e.response.data.error;
  }
  if (typeof e.message === "string") {
    const idx = e.message.indexOf(": ");
    if (idx >= 0) {
      const rest = e.message.slice(idx + 2).trim();
      if (rest) return rest;
    }
  }
  return "";
}

// ── Component ─────────────────────────────────────────────────────────────────
export function OwnerRoute() {
  const [, setLocation] = useLocation();
  const params       = useParams<{ id: string; teamId: string }>();
  const tournamentId = parseInt(params.id || "0");
  const teamId       = parseInt(params.teamId || "0");
  const qc           = useQueryClient();
  const pushDoneRef  = useRef(false);
  const [serverVerified, setServerVerified] = useState(false);

  const [screen, setScreen] = useState<Screen>("loading");
  const { logos, brandName, miniBrandText } = useBranding();
  const splashSrc = resolveSplashLogoUrl(logos);

  // Keep the screen awake while the owner is active — critical during live bidding.
  // Released automatically when the page is hidden; re-acquired on visibility restore.
  useWakeLock(screen !== "loading" && screen !== "gate");

  const { data: team } = useGetTeam(tournamentId, teamId, {
    query: {
      queryKey: getGetTeamQueryKey(tournamentId, teamId),
      enabled:  !!tournamentId && !!teamId,
    },
  });

  const { data: tournament } = useGetTournament(tournamentId, {
    query: {
      queryKey: getGetTournamentQueryKey(tournamentId),
      enabled:  !!tournamentId,
    },
  });

  // Live SSE push + polling fallback only when disconnected
  const { connectionStatus } = useAuctionSocket(tournamentId);
  const { applyMutationResult, invalidateFallback } = useMutationSync(tournamentId, connectionStatus);

  const pollFallbackMs = screen === "live" || screen === "squad" || screen === "scout" ? 1000 : 5000;
  const { data: state, isFetching: stateFetching, isError: stateIsError } = useGetAuctionState(tournamentId, {
    query: {
      queryKey:       getGetAuctionStateQueryKey(tournamentId),
      enabled:        !!tournamentId && screen !== "loading" && screen !== "gate",
      refetchInterval: (query) => {
        const d = query.state.data as {
          status?: string;
          licenseStatus?: string;
          displayCountdown?: unknown;
          lastAction?: string | null;
        } | undefined;
        if (d?.licenseStatus === "completed" || d?.status === "completed") return false;

        const breakActive = !!breakCountdownEndsAt(d?.displayCountdown);
        const pausedForBreak = isAuctionPausedForBreak(d?.lastAction);
        if (breakActive || d?.status === "paused" || pausedForBreak) {
          return connectionStatus === "connected" ? 2000 : pollFallbackMs;
        }
        return sseAwareRefetchInterval(connectionStatus, pollFallbackMs);
      },
    },
  });

  // Save this auction to localStorage so the Launcher can find it later.
  // Never save (and actively remove) completed auctions.
  useEffect(() => {
    if (!tournamentId || !teamId) return;
    const completed = state?.status === "completed" || state?.licenseStatus === "completed";
    if (completed) {
      removeSavedAuction(tournamentId, teamId);
      return;
    }
    upsertSavedAuction({
      tournamentId,
      teamId,
      tournamentName: tournament?.name,
      teamName:       team?.name,
      teamColor:      team?.color ?? undefined,
      teamLogoUrl:    team?.logoUrl ?? undefined,
    });
  }, [tournamentId, teamId, tournament?.name, team?.name, team?.color, team?.logoUrl, state?.status, state?.licenseStatus]);

  // Determine if code is required and if already verified
  useEffect(() => {
    if (!team) return;
    if (!teamNeedsAccessCode(team) || isOwnerSessionVerified(teamId)) {
      if (screen === "loading") {
        setScreen(isOwnerSessionVerified(teamId) ? "live" : "warmup");
      }
    } else {
      setScreen("gate");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, teamId]);

  // Establish verified server session (httpOnly cookie) after passing the gate.
  useEffect(() => {
    if (!team || screen === "loading" || screen === "gate") return;

    let cancelled = false;
    void (async () => {
      const result = await establishOwnerServerSession(tournamentId, teamId);
      if (!cancelled && result.ok) {
        setServerVerified(true);
      }
    })();

    return () => { cancelled = true; };
  }, [team, screen, tournamentId, teamId]);

  // Subscribe to push only after verified server session exists.
  useEffect(() => {
    if (!serverVerified || pushDoneRef.current) return;
    pushDoneRef.current = true;
    void subscribeOwnerPush(tournamentId, teamId);
  }, [serverVerified, tournamentId, teamId]);

  // Detect auction completion
  useEffect(() => {
    if (!state) return;
    const done = state.licenseStatus === "completed" || state.status === "completed";
    if (done && screen === "live") setScreen("completed");
  }, [state, screen]);

  const effectiveOwnerBiddingEnabled =
    state?.ownerBiddingEnabled ?? (tournament as { ownerBiddingEnabled?: boolean } | null | undefined)?.ownerBiddingEnabled;
  const navLockState = state
    ? { ...state, ownerBiddingEnabled: effectiveOwnerBiddingEnabled }
    : state;

  // Auto-return from scout/squad/warroom to live when an online owner-eligible player goes on stage
  const [scoutAutoReturn, setScoutAutoReturn] = useState(false);
  useEffect(() => {
    if (screen !== "scout" && screen !== "squad" && screen !== "warroom") return;
    if (!isPlayerOnAuctionStage(navLockState)) return;

    if (screen === "scout" || screen === "warroom") {
      setScoutAutoReturn(true);
      const t = setTimeout(() => {
        setScoutAutoReturn(false);
        setScreen("live");
      }, 500);
      return () => clearTimeout(t);
    }

    setScreen("live");
    return;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state?.status,
    (state?.currentPlayer as { id?: number } | null | undefined)?.id,
    state?.manualBiddingStage,
    effectiveOwnerBiddingEnabled,
    screen,
  ]);

  const [navToast, setNavToast] = useState<string | null>(null);
  const dismissNavToast = useCallback(() => setNavToast(null), []);
  const [warRoomReturnScreen, setWarRoomReturnScreen] = useState<"live" | "warmup" | "scout">("live");

  function handleViewWarRoom(from?: "live" | "warmup" | "scout") {
    if (isPlayerOnAuctionStage(navLockState)) {
      setNavToast(AUCTION_STAGE_NAV_MESSAGE);
      return;
    }
    setWarRoomReturnScreen(from ?? (screen === "warmup" ? "warmup" : screen === "scout" ? "scout" : "live"));
    setScreen("warroom");
  }

  function handleViewScout() {
    if (isPlayerOnAuctionStage(navLockState)) {
      setNavToast(AUCTION_STAGE_NAV_MESSAGE);
      return;
    }
    setScreen("scout");
  }

  function handleViewSquad() {
    if (isPlayerOnAuctionStage(navLockState)) {
      setNavToast(AUCTION_STAGE_NAV_MESSAGE);
      return;
    }
    setScreen("squad");
  }

  const isCompleted = state?.licenseStatus === "completed" || state?.status === "completed";
  const embeddedPurses = state?.teamPurses;
  const preferEmbeddedPurses = shouldPreferEmbeddedTeamPurses(embeddedPurses);

  const { data: allPursesFromQuery } = useGetTeamPurses(tournamentId, {
    query: {
      queryKey:       getGetTeamPursesQueryKey(tournamentId),
      enabled:        !!tournamentId && (screen === "live" || screen === "completed") && !preferEmbeddedPurses,
      refetchInterval: isCompleted
        ? false
        : sseAwareRefetchInterval(connectionStatus, 10000),
    },
  });
  const teamPurse = selectAuthoritativeTeamPurse(teamId, embeddedPurses, allPursesFromQuery) ?? null;

  const [lastBidError, setLastBidError] = useState("");

  const teamColor = team?.color || "#F59E0B";
  const { setTeamColor } = useTeamTheme();

  useEffect(() => {
    setTeamColor(team?.color || null);
    return () => setTeamColor(null);
  }, [team?.color, setTeamColor]);

  // ── Sync / recover handler ────────────────────────────────────────────────
  function handleSync() {
    qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
    qc.invalidateQueries({ queryKey: getGetTeamQueryKey(tournamentId, teamId) });
    qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
  }

  function handleWarmupReady() {
    setScreen(isCompleted ? "completed" : "live");
  }

  async function handleBid(amount: number): Promise<"success" | "leading" | "error" | "connection_error" | "rejected"> {
    const pendingStorageKey = `bidwar:pending-bid:${tournamentId}:${teamId}`;
    const payload = { teamId, amount };
    const playerId = state?.currentPlayer?.id;
    let idempotencyKey: string = crypto.randomUUID();
    try {
      const stored = localStorage.getItem(pendingStorageKey);
      if (stored) {
        const pending = JSON.parse(stored) as { idempotencyKey?: string; teamId?: number; amount?: number; playerId?: number };
        if (pending.teamId !== teamId || pending.amount !== amount || pending.playerId !== playerId || !pending.idempotencyKey) {
          setLastBidError("A previous bid still needs reconciliation. Resolve it before starting another bid.");
          return "connection_error";
        }
        idempotencyKey = pending.idempotencyKey;
      }
      localStorage.setItem(pendingStorageKey, JSON.stringify({ ...payload, playerId, idempotencyKey }));
    } catch {
      // A new key still protects this submit if browser storage is unavailable.
    }
    try {
      const result = await requestPlaceBid(tournamentId, payload, {
        headers: { "Idempotency-Key": idempotencyKey },
      });
      applyMutationResult(result);
      setLastBidError("");
      try {
        const stored = localStorage.getItem(pendingStorageKey);
        if (stored && JSON.parse(stored).idempotencyKey === idempotencyKey) localStorage.removeItem(pendingStorageKey);
      } catch { /* Request already has an authoritative server acknowledgement. */ }
      return "success";
    } catch (err: unknown) {
      const msg = extractBidErrorMessage(err);
      const display = msg || "Bid failed. Please try again.";
      setLastBidError(display);
      invalidateFallback();
      if (/already the highest bidder/i.test(msg)) {
        return "leading";
      }
      const status = typeof err === "object" && err !== null && "status" in err ? Number((err as { status?: unknown }).status) : 0;
      if (status >= 500 || status === 0) return "connection_error";
      if (status >= 400 && status < 500 && status !== 409) {
        try {
          const stored = JSON.parse(localStorage.getItem(pendingStorageKey) ?? "null");
          if (stored?.idempotencyKey === idempotencyKey) localStorage.removeItem(pendingStorageKey);
        } catch { /* A definitive HTTP rejection cannot have committed this bid. */ }
      }
      return "rejected";
    }
  }

  async function retryPendingBid(): Promise<"success" | "leading" | "error" | "connection_error" | "rejected"> {
    const pendingStorageKey = `bidwar:pending-bid:${tournamentId}:${teamId}`;
    let pendingIdempotencyKey: string | undefined;
    try {
      const pending = JSON.parse(localStorage.getItem(pendingStorageKey) ?? "null") as { teamId?: number; amount?: number; playerId?: number; idempotencyKey?: string } | null;
      if (!pending || pending.teamId !== teamId || !Number.isInteger(pending.amount) || !pending.idempotencyKey) return "rejected";
      pendingIdempotencyKey = pending.idempotencyKey;
      if (pending.playerId !== state?.currentPlayer?.id) {
        setLastBidError("The auction has moved to another player. Sync the auction state before bidding again.");
        handleSync();
        return "connection_error";
      }
      const result = await requestPlaceBid(tournamentId, { teamId, amount: pending.amount! }, {
        headers: { "Idempotency-Key": pending.idempotencyKey },
      });
      applyMutationResult(result);
      setLastBidError("");
      const stored = JSON.parse(localStorage.getItem(pendingStorageKey) ?? "null");
      if (stored?.idempotencyKey === pending.idempotencyKey) localStorage.removeItem(pendingStorageKey);
      return "success";
    } catch (err: unknown) {
      const msg = extractBidErrorMessage(err);
      setLastBidError(msg || "Could not confirm the previous bid. Retry to reconcile.");
      invalidateFallback();
      const status = typeof err === "object" && err !== null && "status" in err ? Number((err as { status?: unknown }).status) : 0;
      if (status >= 400 && status < 500 && status !== 409) {
        const stored = JSON.parse(localStorage.getItem(pendingStorageKey) ?? "null");
        if (stored?.idempotencyKey === pendingIdempotencyKey) localStorage.removeItem(pendingStorageKey);
      }
      return status >= 500 || status === 0 || status === 409 ? "connection_error" : "rejected";
    }
  }

  const handleBackFromGate = useCallback(() => {
    const entries = loadOnboardingEntries();
    if (entries.length > 1) {
      setLocation("/join/teams");
      return;
    }
    if (entries.length === 1) {
      setLocation("/join");
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    setLocation("/");
  }, [setLocation]);

  // ── Render ────────────────────────────────────────────────────────────────
  if (screen === "loading" || !team) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-transparent gap-6">
        {splashSrc ? (
          <img
            src={splashSrc}
            alt={brandName}
            className="h-16 w-auto max-w-[240px] object-contain"
            onError={(e) => {
              const target = e.currentTarget;
              if (!target.dataset.triedFallback) {
                target.dataset.triedFallback = "1";
                target.src = "/assets/branding/bidwar-reverse-logo-official.png";
              } else if (target.dataset.triedFallback === "1") {
                target.dataset.triedFallback = "2";
                target.src = "/bidwar-reverse-logo.png";
              }
            }}
          />
        ) : logos.mini ? (
          <img src={logos.mini} alt={brandName} className="h-10 w-auto" />
        ) : (
          <div className="w-12 h-12 rounded-xl flex items-center justify-center font-display font-black text-sm bg-amber-400/20 text-amber-400 border border-amber-400/30">
            {miniBrandText}
          </div>
        )}
        <div className="w-8 h-8 border-2 border-[#F59E0B] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (screen === "gate") {
    return (
      <AccessCode
        tournamentId={tournamentId}
        teamId={teamId}
        teamName={team.name}
        teamShortCode={team.shortCode || "?"}
        teamColor={teamColor}
        teamLogoUrl={team.logoUrl}
        tournamentName={tournament?.name}
        onVerified={() => setScreen("warmup")}
        onBack={handleBackFromGate}
      />
    );
  }

  if (screen === "warmup") {
    return (
      <Warmup
        teamName={team.name}
        teamShortCode={team.shortCode || "?"}
        teamColor={teamColor}
        teamLogoUrl={team.logoUrl}
        onReady={handleWarmupReady}
        onSync={handleSync}
        onOpenWarRoom={() => handleViewWarRoom("warmup")}
      />
    );
  }

  if (screen === "completed") {
    return (
      <Completed
        teamName={team.name}
        teamColor={teamColor}
        tournamentName={tournament?.name}
        auctionDate={tournament?.auctionDate}
        auctionUnit={tournament?.auctionUnit}
        playersBought={teamPurse?.playersBought}
        purseSpent={teamPurse?.purseUsed}
      />
    );
  }

  const isDrawerOpen = screen === "squad" || screen === "scout" || screen === "warroom";

  return (
    <div className="relative w-full h-full overflow-hidden bg-transparent">
      <LiveBid
      state={state ?? null}
      team={team}
      tournament={tournament ?? null}
      teamPurse={teamPurse ?? null}
      teamId={teamId}
      tournamentId={tournamentId}
      connectionStatus={connectionStatus}
      bidErrorMsg={lastBidError}
      onBid={handleBid}
      onRetryBid={retryPendingBid}
      onViewSquad={handleViewSquad}
      onViewScout={handleViewScout}
      onViewWarRoom={() => handleViewWarRoom("live")}
      navToast={navToast}
      onNavToastDismiss={dismissNavToast}
      onSync={handleSync}
      isSyncError={stateIsError}
      onSignOut={() => {
        void logoutOwnerPushAndSession(tournamentId, teamId).finally(() => {
          clearOwnerSession(teamId);
          pushDoneRef.current = false;
          setServerVerified(false);
          setScreen("gate");
        });
      }}
    />

      {/* Slide-over Tactical Drawer for Squad / Rivals / War Room */}
      <AnimatePresence>
        {isDrawerOpen && (
          <motion.div
            key="tactical-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
            onClick={() => setScreen(screen === "warroom" ? warRoomReturnScreen : "live")}
          >
            <motion.div
              key="tactical-drawer-panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className={`w-full ${
                screen === "warroom"
                  ? "sm:max-w-2xl md:max-w-3xl lg:max-w-4xl"
                  : "sm:max-w-xl md:max-w-2xl"
              } h-full bg-[#1b1542] border-l border-[#4a4478] shadow-2xl flex flex-col overflow-hidden`}
              onClick={(e) => e.stopPropagation()}
            >
              {screen === "squad" ? (
                <Squad
                  tournamentId={tournamentId}
                  teamId={teamId}
                  team={team}
                  teamPurse={teamPurse ?? null}
                  auctionUnit={tournament?.auctionUnit}
                  onBack={() => setScreen("live")}
                />
              ) : screen === "scout" ? (
                <Scout
                  tournamentId={tournamentId}
                  teamId={teamId}
                  teamColor={teamColor}
                  auctionUnit={tournament?.auctionUnit}
                  onBack={() => setScreen("live")}
                  auctionStarted={scoutAutoReturn}
                  onViewWarRoom={() => handleViewWarRoom("scout")}
                />
              ) : screen === "warroom" ? (
                <PreAuctionWarRoom
                  tournamentId={tournamentId}
                  teamId={teamId}
                  team={team}
                  teamPurse={teamPurse ?? null}
                  tournament={tournament ?? null}
                  onBack={() => setScreen(warRoomReturnScreen)}
                  auctionStarted={scoutAutoReturn}
                  returnLabel={
                    warRoomReturnScreen === "warmup"
                      ? "Return to Waiting Room"
                      : warRoomReturnScreen === "scout"
                        ? "Return to Scout"
                        : "Return to Live Auction"
                  }
                />
              ) : null}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
