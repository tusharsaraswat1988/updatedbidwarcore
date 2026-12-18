import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import {
  getGetAuctionStateQueryKey,
  getGetTeamPursesQueryKey,
  getListPlayersQueryKey,
  getListTeamsQueryKey,
} from "@workspace/api-client-react";
import { isBidWarLocalHost } from "@/lib/local-mode-host";
import { resetAuctionEventVersion } from "@/lib/sync-auction-sse";

type AutoDisplaySessionOptions = {
  auctionCode?: string | null;
  tournamentLoaded?: boolean;
  enabled?: boolean;
};

/**
 * Establishes a scoped `bidwar_display` session cookie on non-interactive
 * broadcast surfaces (OBS Browser Source, Stage Ribbon LED) when the URL
 * carries `?code=` or when the tournament has no auction code.
 */
export function useAutoDisplaySession(
  tournamentId: number,
  options: AutoDisplaySessionOptions = {},
): { sessionKey: number } {
  const { auctionCode, tournamentLoaded = false, enabled = true } = options;
  const qc = useQueryClient();
  const search = useSearch();
  const [sessionKey, setSessionKey] = useState(0);
  const attemptedKeyRef = useRef<string | null>(null);

  const codeParam = (() => {
    try {
      const raw = search || (typeof window !== "undefined" ? window.location.search : "");
      return new URLSearchParams(raw).get("code")?.trim() || "";
    } catch {
      return "";
    }
  })();

  const shouldEstablish = Boolean(
    enabled &&
      tournamentId > 0 &&
      !isBidWarLocalHost() &&
      (codeParam.length > 0 || (tournamentLoaded && !auctionCode)),
  );
  const submittedCode = codeParam || "";
  const attemptKey = shouldEstablish ? `${tournamentId}:${submittedCode}` : null;

  useEffect(() => {
    if (!attemptKey) return;
    if (attemptedKeyRef.current === attemptKey) return;
    attemptedKeyRef.current = attemptKey;

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/tournaments/${tournamentId}/display-session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ code: submittedCode }),
        });
        if (cancelled || !res.ok) return;
        resetAuctionEventVersion(tournamentId);
        setSessionKey((prev) => prev + 1);
        void qc.invalidateQueries({ queryKey: getGetAuctionStateQueryKey(tournamentId) });
        void qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
        void qc.invalidateQueries({ queryKey: getListTeamsQueryKey(tournamentId) });
        void qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
      } catch {
        // Leave existing connection untouched if display-session fails
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attemptKey, qc, submittedCode, tournamentId]);

  return { sessionKey };
}
