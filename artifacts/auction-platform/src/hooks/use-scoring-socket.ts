import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mergeObsDirectorSnapshot } from "@workspace/scoring-core/cricket";
import {
  preferNewerLiveDisplay,
  scoringEventsQueryKey,
  scoringLiveQueryKey,
  scoringMatchQueryKey,
  scoringMatchesQueryKey,
  scoringScorecardQueryKey,
  scoringStandingsQueryKey,
} from "@/hooks/use-scoring-match";
import type { ScoringLiveDisplay, ScoringMatchDetail } from "@/lib/scoring-api";

export type ScoringConnectionStatus = "connected" | "reconnecting" | "disconnected";

export type UseScoringSocketOptions = {
  matchId?: number | null;
};

type SocketEnvelope = {
  type?: string;
  sequence?: number;
  matchId?: number | null;
  isOversized?: boolean;
  match?: ScoringLiveDisplay["match"];
  state?: ScoringLiveDisplay["state"];
  summary?: ScoringLiveDisplay["summary"];
  broadcastEvent?: ScoringLiveDisplay["broadcastEvent"];
};

function isTerminalStatus(status: unknown): boolean {
  return (
    status === "completed" ||
    status === "abandoned" ||
    status === "walkover" ||
    status === "no_result"
  );
}

export function extractSocketMatchId(msg: SocketEnvelope): number | null {
  if (typeof msg.matchId === "number" && msg.matchId > 0) return msg.matchId;
  if (typeof msg.match?.id === "number" && msg.match.id > 0) return msg.match.id;
  if (typeof msg.state?.matchId === "number" && msg.state.matchId > 0) return msg.state.matchId;
  return null;
}

export function useScoringSocket(
  tournamentId: number,
  enabled = true,
  options?: UseScoringSocketOptions,
): { connectionStatus: ScoringConnectionStatus } {
  const qc = useQueryClient();
  const scopedMatchId =
    options?.matchId != null && options.matchId > 0 ? options.matchId : null;
  const [connectionStatus, setConnectionStatus] = useState<ScoringConnectionStatus>("reconnecting");
  const setStatusRef = useRef(setConnectionStatus);
  const lastProcessedTournamentSeqRef = useRef<number>(0);
  const lastProcessedSequenceByMatchRef = useRef<Map<number, number>>(new Map());
  const lastDispatchedBroadcastByMatchRef = useRef<
    Map<number, { seq: number; eventId?: string }>
  >(new Map());
  const lastStatusByMatchRef = useRef<Map<number, string>>(new Map());

  useEffect(() => {
    setStatusRef.current = setConnectionStatus;
  });

  useEffect(() => {
    if (!tournamentId || !enabled) return;

    let current: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout>;
    let disconnectedTimer: ReturnType<typeof setTimeout>;
    let destroyed = false;

    function markConnected() {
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

    function handleMessagePayload(rawString: string, frameEventId?: string) {
      try {
        const msg = JSON.parse(rawString) as SocketEnvelope & Record<string, unknown>;
        const msgMatchId = extractSocketMatchId(msg);

        // Enforce strict match-level isolation when subscribed to a specific match
        if (
          scopedMatchId != null &&
          (msg.type === "scoring_state" || msg.type === "scoring_replay")
        ) {
          if (msgMatchId == null || msgMatchId !== scopedMatchId) {
            return;
          }
        }

        const parsedFrameId = frameEventId ? parseInt(frameEventId, 10) : undefined;
        const msgSeq =
          typeof msg.sequence === "number"
            ? msg.sequence
            : typeof msg.state?.lastSequence === "number"
              ? msg.state.lastSequence
              : Number.isFinite(parsedFrameId)
                ? parsedFrameId
                : undefined;

        if (msgSeq !== undefined && Number.isFinite(msgSeq)) {
          if (msgMatchId != null) {
            const prevMatchSeq = lastProcessedSequenceByMatchRef.current.get(msgMatchId) ?? 0;
            lastProcessedSequenceByMatchRef.current.set(
              msgMatchId,
              Math.max(prevMatchSeq, msgSeq),
            );
          }
          if (scopedMatchId == null) {
            lastProcessedTournamentSeqRef.current = Math.max(
              lastProcessedTournamentSeqRef.current,
              msgSeq,
            );
          }
        }

        if (msg.type === "scoring_state") {
          const payload: ScoringLiveDisplay = {
            match: msg.match ?? null,
            state: msg.state ?? null,
            summary: msg.summary ?? null,
            broadcastEvent: msg.broadcastEvent ?? null,
          };
          const targetMatchId = scopedMatchId ?? msgMatchId;
          let accepted = false;
          let incomingSeq: number | undefined =
            typeof msg.state?.lastSequence === "number" ? msg.state.lastSequence : msgSeq;

          // 1. Update match-scoped caches strictly for targetMatchId (never other matches)
          if (targetMatchId != null) {
            const matchLiveKey = scoringLiveQueryKey(tournamentId, targetMatchId);
            const cachedMatchLive = qc.getQueryData<ScoringLiveDisplay>(matchLiveKey);
            const nextMatchLive = preferNewerLiveDisplay(
              cachedMatchLive,
              payload,
              targetMatchId,
            );
            const matchAccepted = nextMatchLive !== cachedMatchLive;

            const cachedMatchSeq = cachedMatchLive?.state?.lastSequence;
            const staleForMatch =
              typeof incomingSeq === "number" &&
              typeof cachedMatchSeq === "number" &&
              incomingSeq < cachedMatchSeq;

            if (msg.isOversized) {
              if (!staleForMatch) {
                void qc.invalidateQueries({ queryKey: matchLiveKey });
                void qc.invalidateQueries({
                  queryKey: scoringMatchQueryKey(tournamentId, targetMatchId),
                });
                void qc.invalidateQueries({
                  queryKey: scoringScorecardQueryKey(tournamentId, targetMatchId),
                });
                void qc.invalidateQueries({
                  queryKey: scoringEventsQueryKey(tournamentId, targetMatchId),
                });
              }
            } else if (matchAccepted) {
              qc.setQueryData(matchLiveKey, nextMatchLive);
              qc.setQueryData<ScoringMatchDetail | undefined>(
                scoringMatchQueryKey(tournamentId, targetMatchId),
                (existing) => {
                  if (!existing || existing.match?.id !== targetMatchId || !payload.match || !payload.state) {
                    return existing;
                  }
                  const existingSeq =
                    typeof existing.lastSequence === "number"
                      ? existing.lastSequence
                      : existing.state?.lastSequence ?? -1;
                  const payloadSeq = payload.state.lastSequence ?? -1;
                  if (payloadSeq < existingSeq) return existing;
                  return {
                    ...existing,
                    match: payload.match,
                    state: payload.state,
                    summary: payload.summary ?? existing.summary ?? null,
                    lastSequence: payload.state.lastSequence ?? existing.lastSequence,
                  };
                },
              );
              void qc.invalidateQueries({
                queryKey: scoringScorecardQueryKey(tournamentId, targetMatchId),
              });
              void qc.invalidateQueries({
                queryKey: scoringEventsQueryKey(tournamentId, targetMatchId),
              });
            }
            accepted = matchAccepted;
          }

          // 2. Update tournament-level aggregate live display ONLY when unscoped
          if (scopedMatchId == null) {
            const cached = qc.getQueryData<ScoringLiveDisplay>(scoringLiveQueryKey(tournamentId));
            const next = preferNewerLiveDisplay(cached, payload);
            const tournamentAccepted = next !== cached;
            if (msg.isOversized) {
              const cachedSeq = cached?.state?.lastSequence;
              const sameMatch =
                !cached?.state?.matchId ||
                !msg.state?.matchId ||
                cached.state.matchId === msg.state.matchId;
              const stale =
                sameMatch &&
                typeof incomingSeq === "number" &&
                typeof cachedSeq === "number" &&
                incomingSeq < cachedSeq;
              if (!stale) {
                void qc.invalidateQueries({ queryKey: scoringLiveQueryKey(tournamentId) });
              }
            } else if (tournamentAccepted) {
              qc.setQueryData(scoringLiveQueryKey(tournamentId), next);
            }
            accepted = accepted || tournamentAccepted;
          }

          // 3. Refresh match list / standings on status changes & clear terminal state cleanly
          const incomingStatus = msg.match?.status;
          if (targetMatchId != null && typeof incomingStatus === "string") {
            const prevStatus = lastStatusByMatchRef.current.get(targetMatchId);
            if (prevStatus !== incomingStatus) {
              lastStatusByMatchRef.current.set(targetMatchId, incomingStatus);
              if (prevStatus !== undefined || isTerminalStatus(incomingStatus)) {
                void qc.invalidateQueries({ queryKey: scoringMatchesQueryKey(tournamentId) });
                if (isTerminalStatus(incomingStatus)) {
                  void qc.invalidateQueries({ queryKey: scoringStandingsQueryKey(tournamentId) });
                  void qc.invalidateQueries({
                    queryKey: scoringScorecardQueryKey(tournamentId, targetMatchId),
                  });
                  if (scopedMatchId == null) {
                    void qc.invalidateQueries({ queryKey: scoringLiveQueryKey(tournamentId) });
                  }
                }
              }
            }
          }

          // 4. Deduplicate broadcast animation events per matchId & sequence/id
          if (accepted && msg.broadcastEvent && typeof window !== "undefined") {
            const bMatchKey = targetMatchId ?? 0;
            const prevDispatched = lastDispatchedBroadcastByMatchRef.current.get(bMatchKey);
            const bSeq = msg.broadcastEvent.sequence;
            const bId =
              typeof msg.broadcastEvent.id === "string" ? msg.broadcastEvent.id : undefined;
            const isDuplicateId = bId != null && prevDispatched?.eventId === bId;
            const isOlderOrDuplicateSeq =
              bSeq != null && prevDispatched != null && bSeq <= prevDispatched.seq;

            if (!isDuplicateId && !isOlderOrDuplicateSeq) {
              lastDispatchedBroadcastByMatchRef.current.set(bMatchKey, {
                seq: bSeq ?? prevDispatched?.seq ?? 0,
                eventId: bId,
              });
              window.dispatchEvent(
                new CustomEvent("cricket_scoring_broadcast_event", {
                  detail: msg.broadcastEvent,
                }),
              );
            }
          }
        } else if (msg.type === "scoring_replay") {
          const replayMatchId = scopedMatchId ?? msgMatchId;
          if (replayMatchId != null) {
            void qc.invalidateQueries({
              queryKey: scoringEventsQueryKey(tournamentId, replayMatchId),
            });
          }
          // Replay frames update sequence tracking, never overwrite live display with null
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("cricket_scoring_replay_event", { detail: msg }),
            );
          }
        } else if (msg.type === "cricket_obs_director") {
          qc.setQueryData(
            ["cricket-obs-director", tournamentId],
            (current: { stageOrGroup?: string | null; type?: string } | undefined) =>
              mergeObsDirectorSnapshot(current, msg),
          );
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("cricket_obs_director", { detail: msg }),
            );
          }
        }
      } catch {
        // ignore malformed messages
      }
    }

    function connect() {
      if (destroyed) return;
      clearTimeout(retryTimer);
      current?.close();

      const params = new URLSearchParams();
      if (scopedMatchId != null) {
        params.set("matchId", String(scopedMatchId));
        const matchLastSeq = lastProcessedSequenceByMatchRef.current.get(scopedMatchId) ?? 0;
        if (matchLastSeq > 0) params.set("lastEventId", String(matchLastSeq));
      } else {
        const lastSeq = lastProcessedTournamentSeqRef.current;
        if (lastSeq > 0) params.set("lastEventId", String(lastSeq));
      }

      const qs = params.toString();
      const url = `/api/tournaments/${tournamentId}/scoring/events${qs ? `?${qs}` : ""}`;

      const es = new EventSource(url);
      current = es;

      es.onopen = () => {
        if (es !== current) return;
        markConnected();
      };

      es.onmessage = (event) => {
        if (es !== current) return;
        markConnected();
        handleMessagePayload(event.data, event.lastEventId);
      };

      es.addEventListener("scoring_state", (event: MessageEvent) => {
        if (es !== current) return;
        markConnected();
        handleMessagePayload(event.data, event.lastEventId);
      });

      es.addEventListener("scoring_replay", (event: MessageEvent) => {
        if (es !== current) return;
        markConnected();
        handleMessagePayload(event.data, event.lastEventId);
      });

      es.addEventListener("obs_director", (event: MessageEvent) => {
        if (es !== current) return;
        markConnected();
        handleMessagePayload(event.data, event.lastEventId);
      });

      es.onerror = () => {
        if (es !== current) return;
        es.close();
        markReconnecting();
        if (!destroyed) {
          retryTimer = setTimeout(connect, 3000);
        }
      };
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        if (scopedMatchId != null) {
          void qc.invalidateQueries({ queryKey: scoringLiveQueryKey(tournamentId, scopedMatchId) });
          void qc.invalidateQueries({ queryKey: scoringMatchQueryKey(tournamentId, scopedMatchId) });
          void qc.invalidateQueries({ queryKey: scoringScorecardQueryKey(tournamentId, scopedMatchId) });
          void qc.invalidateQueries({ queryKey: scoringEventsQueryKey(tournamentId, scopedMatchId) });
        } else {
          void qc.invalidateQueries({ queryKey: scoringLiveQueryKey(tournamentId) });
          void qc.invalidateQueries({ queryKey: scoringMatchesQueryKey(tournamentId) });
        }
        connect();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    connect();

    return () => {
      destroyed = true;
      clearTimeout(retryTimer);
      clearTimeout(disconnectedTimer);
      current?.close();
      current = null;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [tournamentId, enabled, scopedMatchId, qc]);

  return { connectionStatus };
}
