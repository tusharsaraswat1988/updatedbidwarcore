import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAuctionStateQueryKey,
  getGetTeamPursesQueryKey,
  getGetTournamentQueryKey,
  getListTeamsQueryKey,
} from "@workspace/api-client-react";
import {
  applyAuctionSseMessage,
  guardHttpAuctionStateSnapshot,
  recordLatestAuctionSnapshot,
  resetAuctionEventVersion,
  type SseAuctionMessage,
} from "@/lib/sync-auction-sse";
import { nextSseReconnectDelayMs } from "@/lib/sse-reconnect";

export type CheerMessage = {
  supporterLabel: string;
  message: string;
  teamColor: string | null;
  teamId: number;
  timestamp: number;
  heatLevel?: string;
  fanBattle?: Record<string, number>;
};
export type ConnectionStatus = "connected" | "disconnected" | "reconnecting";

export type UseAuctionSocketOptions = {
  enabled?: boolean;
  sessionKey?: number | string;
};

export function useAuctionSocket(
  tournamentId: number,
  onCheerMessageOrOptions?: ((msg: CheerMessage) => void) | UseAuctionSocketOptions,
  maybeOptions?: UseAuctionSocketOptions,
): { connectionStatus: ConnectionStatus } {
  const qc = useQueryClient();
  const onCheerMessage = typeof onCheerMessageOrOptions === "function" ? onCheerMessageOrOptions : undefined;
  const options = typeof onCheerMessageOrOptions === "object" && onCheerMessageOrOptions !== null
    ? onCheerMessageOrOptions
    : maybeOptions;
  const enabled = options?.enabled ?? true;
  const sessionKey = options?.sessionKey;
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(enabled ? "reconnecting" : "disconnected");

  const onCheerRef = useRef(onCheerMessage);
  useEffect(() => { onCheerRef.current = onCheerMessage; });

  const setStatusRef = useRef(setConnectionStatus);
  useEffect(() => { setStatusRef.current = setConnectionStatus; });

  useEffect(() => {
    if (!tournamentId || !enabled) {
      setConnectionStatus("disconnected");
      return;
    }

    let current: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout>;
    let disconnectedTimer: ReturnType<typeof setTimeout>;
    let watchdogTimer: ReturnType<typeof setTimeout>;
    let destroyed = false;
    let reconnectAttempt = 0;

    const HEARTBEAT_WATCHDOG_MS = 25_000;

    function resetWatchdog() {
      clearTimeout(watchdogTimer);
      if (destroyed) return;
      watchdogTimer = setTimeout(() => {
        if (destroyed) return;
        current?.close();
        current = null;
        markReconnecting();
        resetAuctionEventVersion(tournamentId);
        qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
        const delay = nextSseReconnectDelayMs(reconnectAttempt);
        reconnectAttempt += 1;
        retryTimer = setTimeout(connect, delay);
      }, HEARTBEAT_WATCHDOG_MS);
    }

    function markConnected() {
      reconnectAttempt = 0;
      clearTimeout(disconnectedTimer);
      setStatusRef.current("connected");
    }

    function markReconnecting() {
      clearTimeout(disconnectedTimer);
      setStatusRef.current("reconnecting");
      disconnectedTimer = setTimeout(() => {
        setStatusRef.current("disconnected");
      }, 5000);
    }

    function handleMessage(event: MessageEvent) {
      markConnected();
      try {
        const msg = JSON.parse(event.data) as SseAuctionMessage;

        if (
          msg.type === "auction_state" ||
          msg.type === "bid" ||
          msg.type === "sold" ||
          msg.type === "unsold"
        ) {
          applyAuctionSseMessage(qc, tournamentId, msg);
        }

        if (msg.type === "settings_changed") {
          qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
          qc.invalidateQueries({ queryKey: getGetTournamentQueryKey(tournamentId) });
          qc.invalidateQueries({ queryKey: getListTeamsQueryKey(tournamentId) });
          qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
        }

        if (msg.type === "sponsor_media" && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("cricket_obs_director", {
            detail: {
              sponsorMedia: msg.sponsorMedia,
              sponsorDisplayTokens: msg.sponsorDisplayTokens,
            },
          }));
        }

        if (msg.type === "sponsor_media_status" && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("bidwar_sponsor_media_status", {
            detail: msg,
          }));
        }

        if (msg.type === "cheer_message" && onCheerRef.current) {
          onCheerRef.current({
            supporterLabel: msg.supporterLabel as string,
            message: msg.message as string,
            teamColor: (msg.teamColor as string | null) ?? null,
            teamId: msg.teamId as number,
            timestamp: (msg.timestamp as number) ?? Date.now(),
            heatLevel: msg.heatLevel as string | undefined,
            fanBattle: msg.fanBattle as Record<string, number> | undefined,
          });
        }
      } catch {
        // ignore malformed messages
      }
    }

    function connect() {
      if (destroyed) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        markReconnecting();
        return;
      }
      clearTimeout(retryTimer);
      current?.close();

      const es = new EventSource(`/api/tournaments/${tournamentId}/auction/events`);
      current = es;
      resetWatchdog();

      es.onopen = () => {
        if (es !== current) return;
        const wasReconnect = reconnectAttempt > 0;
        markConnected();
        resetWatchdog();
        if (wasReconnect) {
          qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
        }
      };

      es.addEventListener("ping", () => {
        if (es !== current) return;
        markConnected();
        resetWatchdog();
      });

      es.onmessage = (event) => {
        if (es !== current) return;
        resetWatchdog();
        handleMessage(event);
      };

      es.onerror = () => {
        if (es !== current) return;
        clearTimeout(watchdogTimer);
        es.close();
        markReconnecting();
        resetAuctionEventVersion(tournamentId);
        if (!destroyed) {
          const delay = nextSseReconnectDelayMs(reconnectAttempt);
          reconnectAttempt += 1;
          retryTimer = setTimeout(connect, delay);
        }
      };
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        if (!current || current.readyState === EventSource.CLOSED) {
          resetAuctionEventVersion(tournamentId);
          qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
          reconnectAttempt = 0;
          connect();
        }
      }
    }

    function handleOffline() {
      clearTimeout(retryTimer);
      clearTimeout(watchdogTimer);
      current?.close();
      current = null;
      markReconnecting();
    }

    function handleOnline() {
      resetAuctionEventVersion(tournamentId);
      qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
      reconnectAttempt = 0;
      if (!current || current.readyState === EventSource.CLOSED) {
        connect();
      }
    }

    const auctionStateKey = getGetAuctionStateQueryKey(tournamentId);
    let wasPublicGated = Boolean(
      (qc.getQueryData(auctionStateKey) as { publicVisibilityGated?: boolean } | undefined)
        ?.publicVisibilityGated,
    );
    const unsubscribeCache = qc.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      if (JSON.stringify(event.query.queryKey) !== JSON.stringify(auctionStateKey)) return;
      const incoming = event.query.state.data as Record<string, unknown> | undefined;
      if ((event.action as { manual?: boolean }).manual) {
        recordLatestAuctionSnapshot(tournamentId, incoming);
      } else {
        guardHttpAuctionStateSnapshot(qc, tournamentId, incoming);
      }
      const isGated = Boolean(
        (incoming as { publicVisibilityGated?: boolean } | undefined)?.publicVisibilityGated,
      );
      if (wasPublicGated && !isGated) {
        wasPublicGated = false;
        resetAuctionEventVersion(tournamentId);
        reconnectAttempt = 0;
        connect();
      } else {
        wasPublicGated = isGated;
      }
    });

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    connect();

    return () => {
      destroyed = true;
      clearTimeout(retryTimer);
      clearTimeout(disconnectedTimer);
      clearTimeout(watchdogTimer);
      current?.close();
      current = null;
      unsubscribeCache();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [tournamentId, enabled, sessionKey, qc]);

  return { connectionStatus };
}
