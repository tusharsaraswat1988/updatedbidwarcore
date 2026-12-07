import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SPONSOR_MEDIA_COMPLETION_DISPLAY_MS,
  explainSurfaceReadiness,
} from "@workspace/scoring-core";
import {
  createSponsorDisplaySession,
  fetchSponsorMediaReadiness,
  fetchSponsorMediaSlots,
  rememberSponsorDisplayToken,
  sendAuctionSponsorCue,
  type SponsorMediaSlotDto,
  type SponsorSurfaceReportDto,
} from "@/lib/sponsor-media-api";

export const sponsorMediaSlotsQueryKey = (tournamentId: number) =>
  ["sponsorMediaSlots", tournamentId] as const;

export const sponsorMediaReadinessQueryKey = (tournamentId: number) =>
  ["sponsorMediaReadiness", tournamentId] as const;

export function hasConfiguredSponsorMedia(slot: SponsorMediaSlotDto): boolean {
  return Boolean(slot.id) && slot.processingStatus !== "empty";
}

export function isObsSponsorSlotReady(
  report: SponsorSurfaceReportDto | null,
  slot: SponsorMediaSlotDto,
): boolean {
  const item = report?.slots.find((entry) => entry.slotNumber === slot.slotNumber) ?? null;
  return (
    explainSurfaceReadiness({
      processingStatus: slot.processingStatus,
      active: slot.active,
      version: slot.version,
      surfaceOnline: Boolean(report),
      report: item,
    }) === "Ready"
  );
}

export type ObsPlaybackView = {
  obsOnline: boolean;
  phase: "playing" | "ended" | "stopped" | "error" | "idle";
  slotNumber: number | null;
  slotTitle: string | null;
  remainingSec: number | null;
  durationSec: number | null;
  progressPct: number | null;
  error: string | null;
};

export function formatPlaybackCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function deriveObsPlaybackView(
  obs: SponsorSurfaceReportDto | null,
  slots: SponsorMediaSlotDto[],
  now = Date.now(),
): ObsPlaybackView {
  const obsOnline = Boolean(obs);
  const playback = obs?.playback;
  if (!obs || !playback) {
    return {
      obsOnline: false,
      phase: "idle",
      slotNumber: null,
      slotTitle: null,
      remainingSec: null,
      durationSec: null,
      progressPct: null,
      error: null,
    };
  }

  const slot = playback.slotNumber != null
    ? slots.find((item) => item.slotNumber === playback.slotNumber) ?? null
    : null;
  const slotTitle = slot
    ? (slot.title || `Ad ${slot.slotNumber}`)
    : (playback.slotNumber != null ? `Ad ${playback.slotNumber}` : null);

  if (playback.status === "playing") {
    const durationMs =
      typeof playback.durationMs === "number" && playback.durationMs > 0
        ? playback.durationMs
        : (slot?.durationMs && slot.durationMs > 0 ? slot.durationMs : null);
    const startedAt =
      typeof playback.startedAt === "number" && playback.startedAt > 0
        ? playback.startedAt
        : null;
    let remainingSec: number | null = null;
    let progressPct: number | null = null;
    if (durationMs && startedAt) {
      const elapsedMs = Math.max(0, now - startedAt);
      remainingSec = Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000));
      progressPct = Math.min(100, Math.max(0, Math.round((elapsedMs / durationMs) * 100)));
    }
    return {
      obsOnline: true,
      phase: "playing",
      slotNumber: playback.slotNumber,
      slotTitle,
      remainingSec,
      durationSec: durationMs ? Math.round(durationMs / 1000) : null,
      progressPct,
      error: null,
    };
  }

  if (playback.status === "ended" || playback.status === "stopped") {
    const endedAt = typeof playback.endedAt === "number" ? playback.endedAt : null;
    const withinWindow = endedAt === null || now - endedAt <= SPONSOR_MEDIA_COMPLETION_DISPLAY_MS;
    if (withinWindow) {
      return {
        obsOnline: true,
        phase: playback.status,
        slotNumber: playback.slotNumber,
        slotTitle,
        remainingSec: null,
        durationSec: null,
        progressPct: null,
        error: null,
      };
    }
  }

  if (playback.status === "error") {
    return {
      obsOnline: true,
      phase: "error",
      slotNumber: playback.slotNumber,
      slotTitle,
      remainingSec: null,
      durationSec: null,
      progressPct: null,
      error: playback.error ?? "Playback failed",
    };
  }

  return {
    obsOnline: true,
    phase: "idle",
    slotNumber: null,
    slotTitle: null,
    remainingSec: null,
    durationSec: null,
    progressPct: null,
    error: null,
  };
}

type SponsorStatusEventDetail = {
  obs?: SponsorSurfaceReportDto | null;
  updatedSlot?: { slotNumber: number; playCount: number; lastPlayedAt: string | null };
  countsReset?: boolean;
};

export function useObsSponsorStatus(
  tournamentId: number,
  options?: { wakeObsWhenIdle?: boolean },
) {
  const qc = useQueryClient();
  const enabled = tournamentId > 0;

  const slotsQuery = useQuery({
    queryKey: sponsorMediaSlotsQueryKey(tournamentId),
    queryFn: () => fetchSponsorMediaSlots(tournamentId),
    enabled,
    refetchInterval: 6000,
    staleTime: 2500,
  });

  const readinessQuery = useQuery({
    queryKey: sponsorMediaReadinessQueryKey(tournamentId),
    queryFn: () => fetchSponsorMediaReadiness(tournamentId),
    enabled,
    refetchInterval: 4000,
    staleTime: 1500,
  });

  const slots = slotsQuery.data ?? [];
  const obs = readinessQuery.data?.obs ?? null;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const onStatus = (event: Event) => {
      const detail = (event as CustomEvent<SponsorStatusEventDetail>).detail;
      if (!detail) return;
      if (detail.obs !== undefined) {
        qc.setQueryData<{ obs: SponsorSurfaceReportDto | null; led: SponsorSurfaceReportDto | null }>(
          sponsorMediaReadinessQueryKey(tournamentId),
          (prev) => ({
            obs: detail.obs ?? null,
            led: prev?.led ?? null,
          }),
        );
      }
      if (detail.updatedSlot) {
        const { slotNumber, playCount, lastPlayedAt } = detail.updatedSlot;
        qc.setQueryData<SponsorMediaSlotDto[]>(
          sponsorMediaSlotsQueryKey(tournamentId),
          (prev) =>
            prev?.map((item) =>
              item.slotNumber === slotNumber ? { ...item, playCount, lastPlayedAt } : item,
            ),
        );
      }
      if (detail.countsReset) {
        void qc.invalidateQueries({ queryKey: sponsorMediaSlotsQueryKey(tournamentId) });
      }
    };
    window.addEventListener("bidwar_sponsor_media_status", onStatus);
    return () => window.removeEventListener("bidwar_sponsor_media_status", onStatus);
  }, [enabled, qc, tournamentId]);

  const rawStatus = obs?.playback.status ?? "idle";
  const needsClock = rawStatus === "playing" || rawStatus === "ended" || rawStatus === "stopped";
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!needsClock) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [needsClock, rawStatus, obs?.playback.cueId, obs?.playback.endedAt]);

  const playbackView = useMemo(
    () => deriveObsPlaybackView(obs, slots, now),
    [obs, slots, now],
  );

  const filledSlots = useMemo(
    () => slots.filter(hasConfiguredSponsorMedia),
    [slots],
  );

  const wakeObs = useCallback(async () => {
    const session = await createSponsorDisplaySession(tournamentId, "obs");
    rememberSponsorDisplayToken(tournamentId, "obs", session.token);
    await sendAuctionSponsorCue(
      tournamentId,
      {
        action: "prepare",
        slotId: 0,
        slotNumber: 1,
        version: 0,
      },
      { obs: session.token },
    );
    return session.token;
  }, [tournamentId]);

  const anyReady = useMemo(
    () => filledSlots.some((slot) => isObsSponsorSlotReady(obs, slot)),
    [filledSlots, obs],
  );

  useEffect(() => {
    if (!options?.wakeObsWhenIdle || !enabled || filledSlots.length === 0) return;
    let cancelled = false;
    const tick = () => {
      if (cancelled || anyReady) return;
      void wakeObs().catch(() => {});
    };
    tick();
    const timer = window.setInterval(tick, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [anyReady, enabled, filledSlots.length, options?.wakeObsWhenIdle, wakeObs]);

  const refetchReadiness = useCallback(() => {
    void readinessQuery.refetch();
  }, [readinessQuery]);

  const refetchSlots = useCallback(() => {
    void slotsQuery.refetch();
  }, [slotsQuery]);

  return {
    slots,
    filledSlots,
    obs,
    playbackView,
    wakeObs,
    refetchReadiness,
    refetchSlots,
  };
}
