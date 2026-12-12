import React, { useEffect, useMemo, useState } from "react";
import { Calendar, Clock, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AuctionCountdownPanelProps {
  auctionDate?: string | null;
  auctionTime?: string | null;
  auctionVenue?: string | null;
  displayCountdown?: {
    type?: string;
    endsAt?: string | null;
    message?: string | null;
  } | null;
  className?: string;
}

function parseScheduledTarget(
  auctionDate?: string | null,
  auctionTime?: string | null,
): { targetMs: number | null; hasExplicitTime: boolean } {
  if (!auctionDate || typeof auctionDate !== "string") {
    return { targetMs: null, hasExplicitTime: false };
  }

  const trimmedDate = auctionDate.trim();
  if (!trimmedDate) return { targetMs: null, hasExplicitTime: false };

  // Check for YYYY-MM-DD format
  const dateMatch = trimmedDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const hasExplicitTime = Boolean(auctionTime && auctionTime.trim().length > 0);

  if (dateMatch) {
    const year = parseInt(dateMatch[1], 10);
    const month = parseInt(dateMatch[2], 10) - 1;
    const day = parseInt(dateMatch[3], 10);

    if (hasExplicitTime) {
      const tStr = auctionTime!.trim();
      const t24 = tStr.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
      if (t24) {
        let hours = parseInt(t24[1], 10);
        const minutes = parseInt(t24[2], 10);
        const seconds = t24[3] ? parseInt(t24[3], 10) : 0;
        const mer = t24[4]?.toLowerCase();
        if (mer === "pm" && hours < 12) hours += 12;
        if (mer === "am" && hours === 12) hours = 0;
        const ms = new Date(year, month, day, hours, minutes, seconds).getTime();
        if (Number.isFinite(ms)) return { targetMs: ms, hasExplicitTime: true };
      }
    }

    const ms = new Date(year, month, day, 0, 0, 0).getTime();
    if (Number.isFinite(ms)) return { targetMs: ms, hasExplicitTime: false };
  }

  const parsed = Date.parse(trimmedDate);
  if (Number.isFinite(parsed)) {
    return { targetMs: parsed, hasExplicitTime };
  }
  return { targetMs: null, hasExplicitTime: false };
}

function formatScheduledLabel(
  auctionDate?: string | null,
  auctionTime?: string | null,
  hasExplicitTime?: boolean,
): string | null {
  if (!auctionDate) return null;
  const dateMatch = auctionDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  let dateLabel: string;
  if (dateMatch) {
    const d = new Date(
      parseInt(dateMatch[1], 10),
      parseInt(dateMatch[2], 10) - 1,
      parseInt(dateMatch[3], 10),
    );
    dateLabel = d.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } else {
    const d = new Date(auctionDate);
    if (Number.isNaN(d.getTime())) return null;
    dateLabel = d.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  if (hasExplicitTime && auctionTime?.trim()) {
    const tStr = auctionTime.trim();
    const t24 = tStr.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (t24) {
      let hours = parseInt(t24[1], 10);
      const minutes = parseInt(t24[2], 10);
      const mer = t24[4]?.toLowerCase();
      if (mer === "pm" && hours < 12) hours += 12;
      if (mer === "am" && hours === 12) hours = 0;
      const tmp = new Date();
      tmp.setHours(hours, minutes, 0, 0);
      const formattedTime = tmp.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      });
      return `${dateLabel} · ${formattedTime}`;
    }
    return `${dateLabel} · ${tStr}`;
  }

  return dateLabel;
}

export function AuctionCountdownPanel({
  auctionDate,
  auctionTime,
  auctionVenue,
  displayCountdown,
  className,
}: AuctionCountdownPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Priority 1: Active operator/intermission displayCountdown
  const operatorTargetMs = useMemo(() => {
    if (!displayCountdown?.endsAt) return null;
    const ms = Date.parse(displayCountdown.endsAt);
    return Number.isFinite(ms) ? ms : null;
  }, [displayCountdown?.endsAt]);

  // Priority 2: Scheduled tournament auction date & time
  const scheduled = useMemo(
    () => parseScheduledTarget(auctionDate, auctionTime),
    [auctionDate, auctionTime],
  );

  const isOperatorActive = operatorTargetMs != null && operatorTargetMs > nowMs;
  const activeTargetMs = isOperatorActive ? operatorTargetMs : scheduled.targetMs;

  useEffect(() => {
    if (activeTargetMs == null) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTargetMs]);

  const scheduledLabel = useMemo(
    () => formatScheduledLabel(auctionDate, auctionTime, scheduled.hasExplicitTime),
    [auctionDate, auctionTime, scheduled.hasExplicitTime],
  );

  if (activeTargetMs == null && !scheduledLabel) {
    return null;
  }

  const diffMs = activeTargetMs != null ? activeTargetMs - nowMs : -1;
  const isFuture = diffMs > 0;

  const totalSeconds = isFuture ? Math.floor(diffMs / 1000) : 0;
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const showClockCountdown =
    isOperatorActive || (isFuture && scheduled.hasExplicitTime);
  const showDateCountdown = !isOperatorActive && isFuture && !scheduled.hasExplicitTime;

  const pad = (n: number) => String(n).padStart(2, "0");

  const segments = showClockCountdown
    ? days > 0
      ? [
          { label: "Days", value: pad(days) },
          { label: "Hrs", value: pad(hours) },
          { label: "Min", value: pad(minutes) },
          { label: "Sec", value: pad(seconds) },
        ]
      : [
          { label: "Hrs", value: pad(hours) },
          { label: "Min", value: pad(minutes) },
          { label: "Sec", value: pad(seconds) },
        ]
    : null;

  return (
    <div
      className={cn(
        "mt-5 w-full max-w-xs sm:max-w-sm rounded-2xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.04]",
        className,
      )}
      aria-live="off"
      data-testid="auction-countdown-panel"
    >
      {/* Eyebrow label */}
      <div className="flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-amber-700 dark:text-amber-400">
        {isOperatorActive || showClockCountdown ? (
          <Clock className="h-3 w-3 shrink-0" />
        ) : (
          <Calendar className="h-3 w-3 shrink-0" />
        )}
        <span>
          {isOperatorActive
            ? displayCountdown?.message?.trim() || "Resuming In"
            : showClockCountdown
              ? "Auction Starts In"
              : showDateCountdown
                ? days === 0
                  ? "Auction Day Today"
                  : days === 1
                    ? "1 Day To Go"
                    : `${days} Days To Go`
                : "Starting Shortly"}
        </span>
      </div>

      {/* Countdown tiles (only when real exact target time exists) */}
      {segments && (
        <div
          className={cn(
            "mt-2.5 grid gap-2",
            segments.length === 4 ? "grid-cols-4" : "grid-cols-3",
          )}
        >
          {segments.map((seg) => (
            <div
              key={seg.label}
              className="flex flex-col items-center justify-center rounded-xl border border-slate-200/80 bg-white px-2 py-2 shadow-2xs dark:border-white/10 dark:bg-[#0D1526]"
            >
              <span className="font-display text-xl sm:text-2xl font-black leading-none text-slate-900 dark:text-white tabular-nums">
                {seg.value}
              </span>
              <span className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {seg.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Scheduled date/time & optional venue */}
      {!isOperatorActive && (scheduledLabel || auctionVenue) && (
        <div className="mt-2.5 flex flex-col items-center gap-0.5 text-[11px] text-slate-600 dark:text-slate-300">
          {scheduledLabel && (
            <span className="font-semibold flex items-center gap-1">
              <Calendar className="h-3 w-3 text-slate-400 shrink-0" />
              <span>{scheduledLabel}</span>
            </span>
          )}
          {auctionVenue && (
            <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
              <span className="break-words">{auctionVenue}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default AuctionCountdownPanel;
