import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Shuffle, Sparkles, User, Crosshair } from "lucide-react";
import type { LedPlayer } from "@/lib/led-view/types";
import { formatINR } from "@/lib/led-view/format-inr";
import type { AuctionUnit } from "@workspace/api-base/auction-unit";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { cldUrl } from "@/lib/cloudinary";
import { broadcastSpecLabel } from "@/lib/led-view/portrait-footer-stats";

export type RevealDurations = {
  movementMs: number;
  focusLockMs: number;
  finalRevealMs: number;
  totalMs: number;
};

/**
 * Returns dynamic reveal phase durations based on eligible player pool size.
 *
 * Suggested timing policy:
 * - 1–5 players:   Movement 4.0s, Focus 1.0s, Reveal 1.0s (Total: 6.0s)
 * - 6–15 players:  Movement 3.5s, Focus 1.0s, Reveal 1.0s (Total: 5.5s)
 * - 16–40 players: Movement 3.0s, Focus 1.0s, Reveal 1.0s (Total: 5.0s)
 * - 41–100 players: Movement 3.5s, Focus 1.0s, Reveal 1.0s (Total: 5.5s)
 * - 101–250 players: Movement 4.0s, Focus 1.0s, Reveal 1.0s (Total: 6.0s)
 * - 251+ players:  Movement 4.5s, Focus 1.0s, Reveal 1.0s (Total: 6.5s)
 */
export function getRevealDurations(eligibleCount: number): RevealDurations {
  let movementMs = 3500;
  if (eligibleCount <= 5) {
    movementMs = 4000;
  } else if (eligibleCount <= 15) {
    movementMs = 3500;
  } else if (eligibleCount <= 40) {
    movementMs = 3000;
  } else if (eligibleCount <= 100) {
    movementMs = 3500;
  } else if (eligibleCount <= 250) {
    movementMs = 4000;
  } else {
    movementMs = 4500;
  }

  const focusLockMs = 1000;
  const finalRevealMs = 1000;

  return {
    movementMs,
    focusLockMs,
    finalRevealMs,
    totalMs: movementMs + focusLockMs + finalRevealMs,
  };
}

export const MAX_REVEAL_DURATION_MS = 6500;
export const MAX_REVEAL_WINDOW_MS = 7500;

// Default constants for backward compatibility (based on default ~20 candidates)
const defaultDurations = getRevealDurations(20);
export const REVEAL_PHASE_A_MS = defaultDurations.movementMs; // 3000
export const REVEAL_PHASE_B_MS = defaultDurations.focusLockMs; // 1000
export const REVEAL_PHASE_C_MS = defaultDurations.finalRevealMs; // 1000
export const REVEAL_TOTAL_DURATION_MS = defaultDurations.totalMs; // 5000

export type RevealDisplayStrip = {
  cards: LedPlayer[];
  targetIndex: number;
};

/**
 * Builds candidate stream strip:
 * - Only real eligible tournament players (status === "queue") are used.
 * - Ineligible players (sold, unsold, retained) are strictly excluded.
 * - For small pools (1-5 candidates): repeats eligible cards cyclically across the track
 *   with subtle variation so movement remains lively, full, and suspenseful.
 * - For larger pools: samples a bounded visual subset (21 cards) avoiding heavy DOM overhead.
 * - The backend-selected player is placed exactly at the center index (targetIndex) so deceleration
 *   locks squarely on the target.
 */
export function buildRevealDisplayStrip(
  selectedPlayer: LedPlayer,
  candidatePool: LedPlayer[],
  trackHalfWidth = 10,
): RevealDisplayStrip {
  const eligibleOnly = candidatePool.filter(
    (p) => p.status === "queue" && String(p.id) !== String(selectedPlayer.id),
  );

  const totalCards = trackHalfWidth * 2 + 1;
  const targetIndex = trackHalfWidth;

  if (eligibleOnly.length === 0) {
    // Single-player pool: repeat selected player across the track
    return {
      cards: Array.from({ length: totalCards }, () => selectedPlayer),
      targetIndex,
    };
  }

  const leftCards: LedPlayer[] = [];
  for (let i = 0; i < trackHalfWidth; i++) {
    const idx = (trackHalfWidth - 1 - i) % eligibleOnly.length;
    leftCards.unshift(eligibleOnly[idx]);
  }

  const rightCards: LedPlayer[] = [];
  for (let i = 0; i < trackHalfWidth; i++) {
    const idx = i % eligibleOnly.length;
    rightCards.push(eligibleOnly[idx]);
  }

  return {
    cards: [...leftCards, selectedPlayer, ...rightCards],
    targetIndex,
  };
}

export type RandomPlayerRevealProps = {
  selectedPlayer: LedPlayer;
  candidatePool: LedPlayer[];
  roleLabel?: string;
  auctionUnit?: AuctionUnit;
  tournamentName?: string;
  startedAt?: number;
  onComplete: () => void;
  sport?: string;
};

export const RandomPlayerReveal = memo(function RandomPlayerReveal({
  selectedPlayer,
  candidatePool,
  roleLabel = "Player",
  auctionUnit = "points",
  tournamentName = "Auction",
  startedAt,
  onComplete,
  sport = "cricket",
}: RandomPlayerRevealProps) {
  const shouldReduceMotion = useReducedMotion();
  const baseTimeRef = useRef(startedAt ?? Date.now());
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // Determine eligible candidate count and dynamic durations
  const eligibleCandidates = useMemo(() => {
    return candidatePool.filter(
      (p) => p.status === "queue" && String(p.id) !== String(selectedPlayer.id),
    );
  }, [candidatePool, selectedPlayer.id]);

  const totalEligibleCount = eligibleCandidates.length + 1;
  const durations = useMemo(() => getRevealDurations(totalEligibleCount), [totalEligibleCount]);

  // Derived phase state
  const [initialElapsedMs] = useState(() =>
    Math.max(0, Date.now() - baseTimeRef.current),
  );
  const [phase, setPhase] = useState<"A" | "B" | "C">(() => {
    if (initialElapsedMs >= durations.movementMs + durations.focusLockMs) return "C";
    if (initialElapsedMs >= durations.movementMs) return "B";
    return "A";
  });

  const [hasPhotoFailed, setHasPhotoFailed] = useState(false);

  // Single continuous scroll timeline spanning Phase A + first 45% of Phase B so
  // deceleration never snaps at the Phase A -> Phase B boundary.
  const totalScrollMs = durations.movementMs + Math.round(durations.focusLockMs * 0.45);
  const remainingScrollSec = Math.max(0.15, (totalScrollMs - initialElapsedMs) / 1000);
  const scrollStartX = Math.round(
    1760 * Math.max(0, 1 - Math.min(1, initialElapsedMs / Math.max(1, totalScrollMs))),
  );
  const heroSpecs = useMemo(() => {
    const specs = selectedPlayer.specs ?? [];
    return specs
      .filter((s) => s.value && s.value.trim() && s.value.trim() !== "—")
      .slice(0, 4)
      .map((s) => ({
        label: broadcastSpecLabel(s.label),
        value: s.value.trim(),
      }));
  }, [selectedPlayer.specs]);

  // If already expired at mount time, complete immediately
  useEffect(() => {
    const elapsed = Date.now() - baseTimeRef.current;
    if (elapsed >= durations.totalMs) {
      onCompleteRef.current();
      return;
    }

    if (shouldReduceMotion) {
      // Gentle 800ms reveal for users who prefer reduced motion
      const timer = setTimeout(() => {
        onCompleteRef.current();
      }, 800);
      return () => clearTimeout(timer);
    }

    // Schedule phase transitions based on authoritative startedAt
    const timeToPhaseB = Math.max(0, durations.movementMs - elapsed);
    const timeToPhaseC = Math.max(0, durations.movementMs + durations.focusLockMs - elapsed);
    const timeToComplete = Math.max(0, durations.totalMs - elapsed);

    const timerB = setTimeout(() => setPhase("B"), timeToPhaseB);
    const timerC = setTimeout(() => setPhase("C"), timeToPhaseC);
    const timerEnd = setTimeout(() => onCompleteRef.current(), timeToComplete);

    return () => {
      clearTimeout(timerB);
      clearTimeout(timerC);
      clearTimeout(timerEnd);
    };
  }, [shouldReduceMotion, durations]);

  // Build the candidate stream strip: real eligible tournament players only
  const displayStrip = useMemo(() => {
    return buildRevealDisplayStrip(selectedPlayer, candidatePool, 10);
  }, [candidatePool, selectedPlayer]);

  const showHeroPhoto =
    hasUsablePortrait(selectedPlayer.portrait) && !hasPhotoFailed;

  // -------------------------------------------------------------
  // REDUCED MOTION PRESENTATION
  // -------------------------------------------------------------
  if (shouldReduceMotion) {
    return (
      <div
        className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#07090E] text-white font-['Barlow_Condensed'] p-6"
        role="region"
        aria-label="Random player selected"
      >
        <div className="text-center max-w-md w-full border-2 border-yellow-400 bg-black/90 rounded-2xl p-6 shadow-2xl">
          <div className="flex items-center justify-center gap-2 text-yellow-400 text-xs font-bold uppercase tracking-widest mb-3">
            <Shuffle className="w-4 h-4" />
            <span>Random Player Selected</span>
          </div>
          <div className="text-3xl font-black uppercase text-white mb-1">
            {selectedPlayer.name}
          </div>
          <p className="text-sm font-semibold text-yellow-300 uppercase tracking-wider mb-2">
            #{selectedPlayer.serialNo} • {selectedPlayer.roleRaw || roleLabel}
            {selectedPlayer.city ? ` • ${selectedPlayer.city}` : ""}
          </p>
          <div className="text-lg font-mono font-bold text-emerald-400">
            Base Price: {formatINR(selectedPlayer.basePrice, auctionUnit)}
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // FULL BROADCAST REVEAL ANIMATION
  // -------------------------------------------------------------
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
      className="absolute inset-0 z-50 overflow-hidden flex flex-col justify-between text-white select-none pointer-events-none font-['Barlow_Condensed']"
      style={{ backgroundColor: "var(--stage-bg, #06080D)" }}
      data-testid="random-player-reveal"
      role="region"
      aria-label="Random Player Selection in Progress"
    >
      {/* Stadium Ambient Lighting & Spotlight Cones (GPU-friendly static radial layers) */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% 18%, var(--accent-glow, rgba(234, 179, 8, 0.28)) 0%, transparent 70%), radial-gradient(circle at 50% 82%, var(--accent-glow, rgba(234, 179, 8, 0.14)) 0%, transparent 60%)",
        }}
      />

      {/* Top Angled Stadium Floodlights */}
      <div
        className="absolute -top-32 -left-20 w-96 h-96 pointer-events-none opacity-25 rotate-45 blur-3xl"
        style={{
          background: "linear-gradient(135deg, var(--accent-glow, rgba(250, 204, 21, 0.45)) 0%, transparent 70%)",
        }}
      />
      <div
        className="absolute -top-32 -right-20 w-96 h-96 pointer-events-none opacity-25 -rotate-45 blur-3xl"
        style={{
          background: "linear-gradient(225deg, var(--accent-glow, rgba(250, 204, 21, 0.45)) 0%, transparent 70%)",
        }}
      />

      {/* ── TOP BROADCAST BANNER ── */}
      <header className="relative z-20 flex items-center justify-between px-8 py-4 border-b border-white/10 bg-black/75">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center font-black shadow-lg"
            style={{
              backgroundColor: "var(--accent, #FACC15)",
              color: "var(--accent-on, #0c0c10)",
              boxShadow: "0 0 18px var(--accent-glow, rgba(234,179,8,0.45))",
            }}
          >
            <Shuffle className="w-5 h-5" />
          </div>
          <div>
            <div
              className="text-[10px] font-extrabold tracking-[0.25em] uppercase leading-none mb-1 font-['Space_Grotesk']"
              style={{ color: "var(--accent, #FACC15)" }}
            >
              BIDWAR BROADCAST • LIVE DRAW
            </div>
            <div className="font-['Bebas_Neue'] text-2xl sm:text-3xl tracking-wider uppercase text-white leading-none">
              {tournamentName}
            </div>
          </div>
        </div>

        {/* Phase Status Pill */}
        <div
          className="flex items-center gap-2.5 px-4 py-1.5 rounded-full border bg-black/60"
          style={{ borderColor: "var(--accent-glow, rgba(250,204,21,0.45))" }}
        >
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{
              backgroundColor: "var(--accent, #FACC15)",
              animation: "auction-pulse-dot 1.2s ease-in-out infinite",
            }}
          />
          <span
            className="text-xs sm:text-sm font-black tracking-widest uppercase font-['Space_Grotesk']"
            style={{ color: "var(--accent, #FACC15)" }}
          >
            {phase === "A" && "SAMPLING ELIGIBLE POOL"}
            {phase === "B" && "CONVERGING & FOCUS LOCK"}
            {phase === "C" && "OFFICIAL SELECTION LOCKED"}
          </span>
        </div>
      </header>

      {/* ── CENTER STAGE ── */}
      <main className="relative flex-1 flex items-center justify-center w-full px-4 overflow-hidden">
        <AnimatePresence mode="wait">
          {phase !== "C" ? (
            /* Phase A & B: Single Continuous Decelerating Stream */
            <motion.div
              key="reveal-carousel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.25 } }}
              exit={{
                opacity: 0,
                scale: 1.04,
                transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
              }}
              className="relative w-full max-w-6xl py-9 flex items-center justify-center overflow-hidden"
              style={{
                maskImage:
                  "linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%)",
              }}
            >
              {/* Precision Card-Matched Target Reticle (labels sit outside card bounds to prevent collisions) */}
              <div
                className={`pointer-events-none absolute top-1 bottom-1 w-52 sm:w-60 z-30 flex flex-col justify-between items-center transition-transform duration-300 ${
                  phase === "B" ? "scale-105" : "scale-100"
                }`}
              >
                {/* Top Label */}
                <div
                  className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.2em] uppercase font-['Space_Grotesk']"
                  style={{ color: "var(--accent, #FACC15)" }}
                >
                  <Crosshair className={`w-3.5 h-3.5 ${phase === "A" ? "animate-spin" : ""}`} />
                  <span>{phase === "B" ? "TARGET LOCKED" : "SELECTION TARGET"}</span>
                </div>

                {/* Corner Brackets + Vertical Laser Sweep */}
                <div
                  className="relative w-full h-72 sm:h-80 rounded-xl overflow-hidden border transition-colors duration-300"
                  style={{
                    borderColor:
                      phase === "B"
                        ? "var(--accent, #FACC15)"
                        : "var(--accent-glow, rgba(250,204,21,0.55))",
                    boxShadow:
                      phase === "B"
                        ? "0 0 42px var(--accent-glow, rgba(250,204,21,0.45)), inset 0 0 24px var(--accent-glow, rgba(250,204,21,0.18))"
                        : "0 0 24px var(--accent-glow, rgba(250,204,21,0.2))",
                  }}
                >
                  <div
                    className="absolute inset-x-0 top-1/2 h-0.5 opacity-80"
                    style={{
                      background:
                        "linear-gradient(to right, transparent, var(--accent, #FACC15), transparent)",
                      boxShadow: "0 0 12px var(--accent, #FACC15)",
                      animation: "auction-reveal-scanline 1.1s ease-in-out infinite alternate",
                    }}
                  />
                </div>

                {/* Bottom Status */}
                <div
                  className="text-[10px] font-mono font-bold tracking-[0.22em] uppercase opacity-80"
                  style={{ color: "var(--accent, #FACC15)" }}
                >
                  {phase === "B" ? "LOCK CONFIRMED" : "SCANNING POOL"}
                </div>
              </div>

              {/* Horizontal Stream Cards — single continuous GPU deceleration curve */}
              <motion.div
                className="flex items-center gap-5 z-10 will-change-transform"
                initial={{ x: scrollStartX }}
                animate={{ x: 0 }}
                transition={{
                  duration: remainingScrollSec,
                  ease: [0.06, 0.9, 0.18, 1],
                }}
              >
                {displayStrip.cards.map((player, idx) => {
                  const isTarget = idx === displayStrip.targetIndex;
                  const hasPhoto = hasUsablePortrait(player.portrait);
                  const isLockedTarget = isTarget && phase === "B";

                  return (
                    <div
                      key={`${player.id}-${idx}`}
                      className={`relative w-48 sm:w-56 h-72 sm:h-80 rounded-xl overflow-hidden border-2 flex flex-col justify-between p-3 shrink-0 transition-[transform,opacity,border-color] duration-300 ${
                        isLockedTarget
                          ? "scale-105 opacity-100 z-20"
                          : phase === "B"
                            ? "scale-95 opacity-35"
                            : "scale-100 opacity-85"
                      }`}
                      style={{
                        borderColor: isLockedTarget
                          ? "var(--accent, #FACC15)"
                          : "rgba(255,255,255,0.16)",
                        backgroundColor: "rgba(10, 12, 18, 0.92)",
                        boxShadow: isLockedTarget
                          ? "0 0 36px var(--accent-glow, rgba(234,179,8,0.55))"
                          : undefined,
                      }}
                    >
                      {/* Portrait photo (lighter soldCard preset for 60fps strip decoding) */}
                      {hasPhoto ? (
                        <img
                          src={cldUrl(player.portrait, "soldCard")}
                          alt={player.name}
                          className={`absolute inset-0 w-full h-full object-cover object-[center_15%] transition-opacity duration-300 ${
                            isLockedTarget ? "opacity-95" : "opacity-80"
                          }`}
                          loading="eager"
                          decoding="async"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-white/[0.04]">
                          <User className="w-16 h-16 text-white/20" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-black/45" />

                      {/* Top Serial Badge */}
                      <div className="relative z-10 flex justify-between items-start">
                        <span
                          className="px-2 py-0.5 rounded font-['Bebas_Neue'] text-sm tracking-wider shadow"
                          style={{
                            backgroundColor: "var(--accent, #FACC15)",
                            color: "var(--accent-on, #0c0c10)",
                          }}
                        >
                          #{player.serialNo}
                        </span>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/65 font-['Space_Grotesk']">
                          {sport.toUpperCase()}
                        </span>
                      </div>

                      {/* Bottom Identity */}
                      <div className="relative z-10">
                        <div
                          className="text-[10px] font-bold uppercase tracking-wider truncate font-['Space_Grotesk']"
                          style={{ color: "var(--accent, #FACC15)" }}
                        >
                          {player.roleRaw || roleLabel}
                        </div>
                        <div className="font-['Bebas_Neue'] text-2xl text-white uppercase tracking-wide leading-none line-clamp-1">
                          {player.name}
                        </div>
                        {player.city ? (
                          <div className="text-[10px] text-white/65 tracking-wider truncate uppercase font-mono mt-0.5">
                            {player.city}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            </motion.div>
          ) : (
            /* Phase C: Grand Theme-Synced Hero Reveal */
            <motion.div
              key="reveal-hero"
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex flex-col md:flex-row items-center gap-7 sm:gap-9 max-w-4xl w-full p-6 sm:p-8 rounded-2xl border-2 bg-gradient-to-br from-black via-[#12100a] to-black z-30 overflow-hidden"
              style={{
                borderColor: "var(--accent, #FACC15)",
                boxShadow: "0 0 75px var(--accent-glow, rgba(234,179,8,0.4))",
              }}
            >
              {/* Impact Flash Wave */}
              <motion.div
                initial={{ opacity: 0.75, scale: 0.92 }}
                animate={{ opacity: 0, scale: 1.18 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
                className="absolute inset-0 rounded-2xl border-4 pointer-events-none"
                style={{ borderColor: "var(--accent, #FACC15)" }}
              />

              {/* Left Hero 4:5 Portrait Frame with Ambient Fill & Metallic Sheen */}
              <div
                className="relative w-48 sm:w-56 md:w-64 aspect-[4/5] shrink-0 rounded-xl overflow-hidden border-2 bg-black flex items-center justify-center"
                style={{
                  borderColor: "var(--accent, #FACC15)",
                  boxShadow: "0 0 32px var(--accent-glow, rgba(234,179,8,0.3))",
                }}
              >
                {showHeroPhoto ? (
                  <>
                    <img
                      src={cldUrl(selectedPlayer.portrait, "playerCard")}
                      alt=""
                      aria-hidden
                      className="absolute inset-0 w-full h-full object-cover blur-md scale-110 opacity-30"
                      loading="eager"
                    />
                    <motion.img
                      initial={{ scale: 1.0 }}
                      animate={{ scale: 1.04 }}
                      transition={{ duration: 1.6, ease: "easeOut" }}
                      src={cldUrl(selectedPlayer.portrait, "playerCard")}
                      alt={selectedPlayer.name}
                      className="relative z-10 w-full h-full object-cover object-[center_15%]"
                      loading="eager"
                      decoding="async"
                      onError={() => setHasPhotoFailed(true)}
                    />
                    {/* Diagonal broadcast sheen */}
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/3 z-20 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                      style={{ animation: "auction-reveal-sheen 1.1s ease-out 0.15s both" }}
                    />
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-white/10 to-black/80">
                    <User className="w-20 h-20 text-white/30 mb-2" />
                    <span className="text-xs text-white/40 uppercase tracking-widest">No Photograph</span>
                  </div>
                )}

                {/* Accent Top Edge Glow */}
                <div
                  className="absolute top-0 inset-x-0 h-1 z-20"
                  style={{
                    backgroundColor: "var(--accent, #FACC15)",
                    boxShadow: "0 0 15px var(--accent, #FACC15)",
                  }}
                />

                {/* Big Serial Number Badge */}
                <div
                  className="absolute top-3 right-3 z-20 px-2.5 py-0.5 rounded font-['Bebas_Neue'] text-2xl tracking-wider shadow-lg"
                  style={{
                    backgroundColor: "var(--accent, #FACC15)",
                    color: "var(--accent-on, #0c0c10)",
                  }}
                >
                  #{selectedPlayer.serialNo}
                </div>
              </div>

              {/* Right Hero Details — Stadium Typography + Specs Dossier */}
              <div className="flex-1 flex flex-col justify-center min-w-0 text-center md:text-left">
                {/* Category, Role, City & Age Tags */}
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-2.5">
                  <span
                    className="px-3 py-0.5 rounded-full border text-xs font-black uppercase tracking-wider font-['Space_Grotesk']"
                    style={{
                      backgroundColor: "var(--accent-glow, rgba(250,204,21,0.18))",
                      borderColor: "var(--accent, #FACC15)",
                      color: "var(--accent, #FACC15)",
                    }}
                  >
                    {selectedPlayer.roleRaw || roleLabel}
                  </span>
                  {selectedPlayer.city ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-white/85 text-xs font-semibold tracking-wider uppercase font-mono">
                      {selectedPlayer.city}
                    </span>
                  ) : null}
                  {selectedPlayer.age > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-white/70 text-xs font-mono uppercase">
                      Age {selectedPlayer.age}
                    </span>
                  ) : null}
                </div>

                {/* Stadium Display Player Name */}
                <h1
                  className="font-['Bebas_Neue'] text-5xl sm:text-6xl md:text-7xl uppercase tracking-tight text-white leading-[0.88] mb-3 break-words"
                  style={{
                    textShadow: "0 4px 24px rgba(0,0,0,0.9), 0 0 28px var(--accent-glow, rgba(250,204,21,0.3))",
                  }}
                >
                  {selectedPlayer.name}
                </h1>

                {/* Player Specs Grid (fills dossier naturally when available) */}
                {heroSpecs.length > 0 ? (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mb-4 py-2.5 border-y border-white/10 text-left">
                    {heroSpecs.map((spec) => (
                      <div key={spec.label} className="min-w-0 truncate">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-white/55 font-['Space_Grotesk']">
                          {spec.label}:{" "}
                        </span>
                        <span
                          className="text-sm font-mono font-bold uppercase"
                          style={{ color: "var(--accent, #FACC15)" }}
                        >
                          {spec.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Base Price & Non-Button Auction Handoff Bar */}
                <div className="pt-2 border-t border-white/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/50 font-['Space_Grotesk']">
                      STARTING BASE PRICE
                    </div>
                    <div className="font-['Bebas_Neue'] text-4xl sm:text-5xl text-emerald-400 tabular-nums leading-none tracking-wide">
                      {formatINR(selectedPlayer.basePrice, auctionUnit)}
                    </div>
                  </div>

                  <div className="flex flex-col items-center sm:items-end gap-1.5 min-w-[190px]">
                    <div
                      className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.16em] font-['Space_Grotesk']"
                      style={{ color: "var(--accent, #FACC15)" }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>ENTERING AUCTION BLOCK</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: durations.finalRevealMs / 1000,
                          ease: "linear",
                        }}
                        className="h-full origin-left rounded-full"
                        style={{ backgroundColor: "var(--accent, #FACC15)" }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* ── BOTTOM TICKER ── */}
      <footer className="relative z-20 px-8 py-2.5 border-t border-white/10 bg-black/75 flex items-center justify-between text-xs text-white/60">
        <div className="flex items-center gap-2 font-mono">
          <span className="font-bold" style={{ color: "var(--accent, #FACC15)" }}>
            ELIGIBLE POOL:
          </span>
          <span>{totalEligibleCount} PLAYERS</span>
          <span className="text-white/20">•</span>
          <span className="text-emerald-400 font-bold">MODE:</span>
          <span>CERTIFIED RANDOM DRAW</span>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 font-bold tracking-widest text-white/40 uppercase text-[10px]">
          <span>BidWar Live Tournament Engine</span>
        </div>
      </footer>
    </motion.div>
  );
});
