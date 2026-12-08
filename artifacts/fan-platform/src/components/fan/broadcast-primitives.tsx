import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Clock, Gavel } from "lucide-react";
import { cn } from "@/lib/utils";

function resolveFanAssetBase(): string {
  const envBase = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/");
  if (envBase !== "/") return envBase;
  if (
    typeof window !== "undefined" &&
    (window.location.pathname === "/fan" || window.location.pathname.startsWith("/fan/"))
  ) {
    return "/fan/";
  }
  return "/";
}

const NORMALIZED_BASE = resolveFanAssetBase();

/**
 * Resolves static files in `public/` cleanly regardless of whether Vite base is `/` or `/fan/`
 * (including runtime `/fan/` mounts on staging / single-origin servers).
 */
export function fanPublicAsset(relativePath: string): string {
  return `${NORMALIZED_BASE}${relativePath.replace(/^\/+/, "")}`;
}

/**
 * Animated 3-bar live broadcast equalizer indicator.
 */
export function BroadcastSignalBars({
  color = "emerald",
  className,
}: {
  color?: "emerald" | "amber";
  className?: string;
}) {
  const barColor = color === "amber" ? "bg-amber-400" : "bg-emerald-400";
  return (
    <span className={cn("inline-flex items-end gap-[2px] h-3", className)} aria-hidden="true">
      <span className={cn("w-[2.5px] h-full rounded-full animate-eq-bar-1", barColor)} />
      <span className={cn("w-[2.5px] h-full rounded-full animate-eq-bar-2", barColor)} />
      <span className={cn("w-[2.5px] h-full rounded-full animate-eq-bar-3", barColor)} />
    </span>
  );
}

/**
 * Glowing rotating floodlight crest for intermission / next-lot holding stage.
 */
export function BroadcastRadarCrest({ live = true }: { live?: boolean }) {
  return (
    <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
      {/* Outer pulsing stadium ring */}
      {live && (
        <span className="absolute inset-0 rounded-full border border-amber-400/35 animate-ping [animation-duration:2.6s]" />
      )}
      {/* Rotating conic floodlight sweep */}
      <div
        className={cn(
          "absolute inset-1 rounded-full opacity-75 blur-[1px]",
          live && "animate-[spin_6s_linear_infinite]"
        )}
        style={{
          background:
            "conic-gradient(from 0deg, rgba(245,158,11,0.55), transparent 35%, rgba(56,189,248,0.4) 65%, transparent 90%, rgba(245,158,11,0.55))",
        }}
      />
      {/* Inner obsidian/porcelain medallion */}
      <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 text-slate-950 shadow-xl shadow-amber-500/30 ring-2 ring-white/30">
        <Gavel className="h-7 w-7 stroke-[2.4]" />
      </div>
    </div>
  );
}

/**
 * Odometer-style animated value display for live bids and scores.
 * Uses GPU-composited transforms and tabular numerals so digits never jitter.
 */
export function AnimatedNumberDisplay({
  value,
  className,
}: {
  value: string | number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const displayValue = String(value);

  if (prefersReduced) {
    return <span className={cn("tabular-nums", className)}>{displayValue}</span>;
  }

  return (
    <span className={cn("inline-flex overflow-hidden tabular-nums align-baseline", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={displayValue}
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -12, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block tabular-nums"
        >
          {displayValue}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Athletic monogram/silhouette avatar for players without photos.
 * Prevents blank dark boxes across Top Buys, Squads, and Lot History.
 */
export function PlayerAvatar({
  src,
  name,
  jerseyNumber,
  accentColor,
  size = "md",
  grayscale = false,
  className,
}: {
  src?: string | null;
  name?: string | null;
  jerseyNumber?: string | null;
  accentColor?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  grayscale?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials = React.useMemo(() => {
    const clean = (name || "PL").trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }, [name]);

  const sizeClass =
    size === "xl"
      ? "h-36 w-36 sm:h-44 sm:w-44 rounded-3xl text-3xl"
      : size === "lg"
      ? "h-16 w-16 rounded-2xl text-lg"
      : size === "md"
      ? "h-12 w-12 rounded-xl text-sm"
      : "h-10 w-10 rounded-xl text-xs";

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name || "Player"}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn(
          sizeClass,
          "object-cover object-top shrink-0 border border-slate-200/80 dark:border-white/15 bg-slate-900",
          grayscale && "grayscale-[45%] saturate-75 brightness-95",
          className
        )}
      />
    );
  }

  const ringColor = accentColor || "#f59e0b";

  return (
    <div
      className={cn(
        sizeClass,
        "relative shrink-0 overflow-hidden flex flex-col items-center justify-center font-display font-black uppercase tracking-wider select-none border",
        "bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-white border-white/15 shadow-inner",
        grayscale && "opacity-75 grayscale",
        className
      )}
      style={{
        boxShadow: `inset 0 0 18px ${ringColor}28`,
        borderColor: `${ringColor}45`,
      }}
      aria-label={name || "Player avatar"}
    >
      <div
        className="pointer-events-none absolute -top-4 -right-4 h-12 w-12 rounded-full opacity-25 blur-md"
        style={{ backgroundColor: ringColor }}
      />
      <span className="relative z-10 leading-none text-amber-300 drop-shadow-xs">
        {initials}
      </span>
      {jerseyNumber && size !== "sm" && (
        <span className="relative z-10 mt-0.5 text-[9px] font-mono font-bold text-slate-400">
          #{jerseyNumber}
        </span>
      )}
    </div>
  );
}

/**
 * Circular SVG urgency ring for live auction countdown timers.
 */
export function HammerTimerRing({
  secondsLeft,
  maxSeconds = 30,
}: {
  secondsLeft: number;
  maxSeconds?: number;
}) {
  const safeMax = Math.max(maxSeconds, secondsLeft, 1);
  const progress = Math.max(0, Math.min(1, secondsLeft / safeMax));
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const isCritical = secondsLeft <= 5;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 border transition-colors",
        isCritical
          ? "bg-rose-500/20 border-rose-500/60 text-rose-500 dark:text-rose-300 animate-pulse shadow-md shadow-rose-500/25"
          : "bg-slate-100 border-slate-200 text-slate-800 dark:bg-white/[0.08] dark:border-white/15 dark:text-amber-300"
      )}
      aria-label={`${secondsLeft} seconds remaining`}
    >
      <div className="relative flex h-6 w-6 items-center justify-center">
        <svg className="h-6 w-6 -rotate-90" viewBox="0 0 40 40">
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.2}
            strokeWidth="3.5"
          />
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300 ease-linear"
          />
        </svg>
      </div>
      <span className="font-display text-xs font-black uppercase tracking-wider tabular-nums">
        {secondsLeft}s Left
      </span>
    </div>
  );
}

function parseTargetTimestamp(dateStr?: string | null, timeStr?: string | null): number | null {
  if (!dateStr) return null;
  const raw = dateStr.trim();
  const parsedBase = new Date(raw);
  if (Number.isNaN(parsedBase.getTime())) return null;

  if (timeStr && /^\d{1,2}:\d{2}/.test(timeStr.trim())) {
    const [hh, mm] = timeStr.trim().split(":").map((v) => parseInt(v, 10));
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      const combined = new Date(parsedBase);
      combined.setHours(hh, mm, 0, 0);
      return combined.getTime();
    }
  }
  return parsedBase.getTime();
}

/**
 * Live T-Minus Broadcast Countdown for upcoming featured tournaments.
 */
export function BroadcastCountdown({
  targetDate,
  targetTime,
  variant = "dark",
}: {
  targetDate?: string | null;
  targetTime?: string | null;
  variant?: "dark" | "light";
}) {
  const targetMs = parseTargetTimestamp(targetDate, targetTime);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!targetMs) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [targetMs]);

  if (!targetMs) return null;

  const diff = targetMs - now;
  if (diff <= 0) {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-black uppercase tracking-wider",
          variant === "light"
            ? "bg-amber-500/15 text-amber-800 border border-amber-500/30"
            : "bg-amber-500/20 text-amber-300 border border-amber-400/40"
        )}
      >
        <Clock className="h-3.5 w-3.5 animate-pulse" />
        <span>Matchday Ready · Opening Soon</span>
      </div>
    );
  }

  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const segments = [
    { label: "Days", val: String(days).padStart(2, "0") },
    { label: "Hrs", val: String(hours).padStart(2, "0") },
    { label: "Min", val: String(mins).padStart(2, "0") },
    { label: "Sec", val: String(secs).padStart(2, "0") },
  ];

  return (
    <div className="grid grid-cols-4 gap-2" aria-label="Tournament countdown">
      {segments.map((seg) => (
        <div
          key={seg.label}
          className={cn(
            "flex flex-col items-center justify-center rounded-xl border py-2 px-1.5 backdrop-blur-sm",
            variant === "light"
              ? "bg-white/90 border-slate-200/90 shadow-xs"
              : "bg-slate-950/80 border-white/10 shadow-inner"
          )}
        >
          <span
            className={cn(
              "font-display text-xl sm:text-2xl font-black leading-none tabular-nums",
              variant === "light" ? "text-slate-900" : "text-amber-400"
            )}
          >
            {seg.val}
          </span>
          <span
            className={cn(
              "mt-1 text-[9px] font-extrabold uppercase tracking-widest",
              variant === "light" ? "text-slate-500" : "text-slate-400"
            )}
          >
            {seg.label}
          </span>
        </div>
      ))}
    </div>
  );
}
