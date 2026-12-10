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
 * - 1–5 players:   Movement 4.0s, Focus 1.0s, Reveal 4.0s (Total: 9.0s)
 * - 6–15 players:  Movement 3.5s, Focus 1.0s, Reveal 4.0s (Total: 8.5s)
 * - 16–40 players: Movement 3.0s, Focus 1.0s, Reveal 4.0s (Total: 8.0s)
 * - 41–100 players: Movement 3.5s, Focus 1.0s, Reveal 4.0s (Total: 8.5s)
 * - 101–250 players: Movement 4.0s, Focus 1.0s, Reveal 4.0s (Total: 9.0s)
 * - 251+ players:  Movement 4.5s, Focus 1.0s, Reveal 4.0s (Total: 9.5s)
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
  const finalRevealMs = 4000;

  return {
    movementMs,
    focusLockMs,
    finalRevealMs,
    totalMs: movementMs + focusLockMs + finalRevealMs,
  };
}

export const MAX_REVEAL_DURATION_MS = 9500;
export const MAX_REVEAL_WINDOW_MS = 10500;

// Default constants for backward compatibility (based on default ~20 candidates)
const defaultDurations = getRevealDurations(20);
export const REVEAL_PHASE_A_MS = defaultDurations.movementMs; // 3000
export const REVEAL_PHASE_B_MS = defaultDurations.focusLockMs; // 1000
export const REVEAL_PHASE_C_MS = defaultDurations.finalRevealMs; // 4000
export const REVEAL_TOTAL_DURATION_MS = defaultDurations.totalMs; // 8000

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
    const idx = (trackHalfWidth + i) % eligibleOnly.length;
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
  designSystem?: "standard" | "ipl-style";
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
  designSystem = "standard",
}: RandomPlayerRevealProps) {
  const isIplStyle = designSystem === "ipl-style";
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
  // 20 full card steps (244px/card on sm+, 212px/card on <640px) across a 51-card track
  // gives a rich 20-card sweep before settling dead-center on targetIndex = 25.
  const totalScrollMs = durations.movementMs + Math.round(durations.focusLockMs * 0.45);
  const remainingScrollSec = Math.max(0.15, (totalScrollMs - initialElapsedMs) / 1000);
  const baseTravelPx =
    typeof window !== "undefined" && window.innerWidth < 640 ? 4240 : 4880;
  const scrollStartX = Math.round(
    baseTravelPx * Math.max(0, 1 - Math.min(1, initialElapsedMs / Math.max(1, totalScrollMs))),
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

  // Build a 51-card candidate stream (25 before target, target at center, 25 after)
  // so 20 distinct players sweep smoothly past the target frame.
  const displayStrip = useMemo(() => {
    return buildRevealDisplayStrip(selectedPlayer, candidatePool, 25);
  }, [candidatePool, selectedPlayer]);

  const showHeroPhoto =
    hasUsablePortrait(selectedPlayer.portrait) && !hasPhotoFailed;

  // -------------------------------------------------------------
  // REDUCED MOTION PRESENTATION
  // -------------------------------------------------------------
  if (shouldReduceMotion) {
    return (
      <div
        className="absolute inset-0 z-50 flex flex-col items-center justify-center text-white font-['Barlow_Condensed'] p-6"
        style={{
          background:
            "radial-gradient(ellipse 90% 70% at 50% 30%, #0D1F4D 0%, #060E26 60%, #030712 100%)",
        }}
        role="region"
        aria-label="Player selected for auction"
      >
        <div className="text-center max-w-lg w-full border border-[#E5B842]/50 bg-[#08122E]/95 rounded-lg p-7 shadow-2xl">
          <div className="text-[#F5D061] text-sm font-extrabold uppercase tracking-[0.2em] mb-2 font-['Space_Grotesk']">
            ON THE AUCTION BLOCK
          </div>
          <div className="text-4xl font-black uppercase text-white tracking-wide mb-1.5">
            {selectedPlayer.name}
          </div>
          <p className="text-base font-bold text-[#F5D061] uppercase tracking-wider mb-3 font-['Space_Grotesk']">
            #{selectedPlayer.serialNo} • {selectedPlayer.roleRaw || roleLabel}
            {selectedPlayer.city ? ` • ${selectedPlayer.city}` : ""}
          </p>
          <div className="text-2xl font-black text-emerald-400 tabular-nums">
            BASE PRICE: {formatINR(selectedPlayer.basePrice, auctionUnit)}
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // FULL BROADCAST REVEAL ANIMATION — IPL BROADCAST EDITION
  // -------------------------------------------------------------
  const metallicGoldBg = isIplStyle
    ? "linear-gradient(135deg, #BEF264 0%, #A3E635 55%, #84CC16 100%)"
    : "linear-gradient(135deg, #FCE38A 0%, #E5B842 48%, #B8861B 100%)";
  const accentHex = isIplStyle ? "#A3E635" : "#F5D061";
  const accentBorderHex = isIplStyle ? "rgba(163, 230, 53, 0.7)" : "rgba(229, 184, 66, 0.65)";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
      className="absolute inset-0 z-50 overflow-hidden flex flex-col justify-between text-white select-none pointer-events-none font-['Barlow_Condensed']"
      style={{
        background: isIplStyle
          ? "radial-gradient(ellipse 95% 70% at 50% 30%, #13256B 0%, #0B1442 48%, #060B24 100%)"
          : "radial-gradient(ellipse 90% 65% at 50% 25%, #0D1F4D 0%, #060E26 56%, #030712 100%)",
      }}
      data-testid="random-player-reveal"
      role="region"
      aria-label="Player Selection in Progress"
    >
      {/* Broadcast Stadium Floodlights (Royal Blue Rim + Warm Champagne Key Light) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 65% 45% at 50% 12%, rgba(229, 184, 66, 0.14) 0%, transparent 70%), radial-gradient(ellipse 80% 50% at 50% 95%, rgba(37, 99, 235, 0.16) 0%, transparent 70%)",
        }}
      />
      <div
        className="absolute -top-40 -left-24 w-[440px] h-[440px] pointer-events-none opacity-25 rotate-45 blur-3xl"
        style={{
          background: "linear-gradient(135deg, rgba(56, 189, 248, 0.35) 0%, transparent 70%)",
        }}
      />
      <div
        className="absolute -top-40 -right-24 w-[440px] h-[440px] pointer-events-none opacity-25 -rotate-45 blur-3xl"
        style={{
          background: "linear-gradient(225deg, rgba(229, 184, 66, 0.35) 0%, transparent 70%)",
        }}
      />

      {/* Subtle Broadcast Broadcast Sweep Line */}
      <div
        className="absolute inset-x-0 top-0 h-[2px] z-30"
        style={{ background: metallicGoldBg }}
      />

      {/* ── TOP BROADCAST HEADER ── */}
      <header className="relative z-20 flex items-center justify-between px-8 py-4 border-b border-white/15 bg-[#040A1C]/85">
        <div className="flex items-center gap-3.5">
          <div
            className="w-10 h-10 rounded-md flex items-center justify-center font-black shadow-md"
            style={{
              background: metallicGoldBg,
              color: "#060E26",
            }}
          >
            <Shuffle className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <div
              className="text-xs font-extrabold tracking-[0.22em] uppercase leading-none mb-1 font-['Space_Grotesk']"
              style={{ color: accentHex }}
            >
              LIVE PLAYER AUCTION
            </div>
            <div className="font-['Barlow_Condensed'] font-black text-2xl sm:text-3xl tracking-[0.04em] uppercase text-white leading-none">
              {tournamentName}
            </div>
          </div>
        </div>

        {/* Clean Broadcast Phase Plate */}
        <div
          className={`flex items-center gap-2.5 px-4 py-1.5 rounded-md border ${
            isIplStyle ? "border-[#60A5FA]/50 bg-[#0B1648]" : "border-[#E5B842]/45 bg-[#0B1738]"
          }`}
        >
          <span
            className="w-2.5 h-2.5 rounded-full bg-[#38BDF8]"
            style={{ animation: "auction-pulse-dot 1.2s ease-in-out infinite" }}
          />
          <span className="text-xs sm:text-sm font-extrabold tracking-[0.16em] uppercase text-white font-['Space_Grotesk']">
            {phase === "A" && "NEXT PLAYER DRAW"}
            {phase === "B" && "PLAYER SELECTED"}
            {phase === "C" && "ON THE BLOCK"}
          </span>
        </div>
      </header>

      {/* ── CENTER STAGE ── */}
      <main className="relative flex-1 flex items-center justify-center w-full px-4 overflow-hidden">
        <AnimatePresence mode="wait">
          {phase !== "C" ? (
            /* Phase A & B: Single Continuous Decelerating Broadcast Stream */
            <motion.div
              key="reveal-carousel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.25 } }}
              exit={{
                opacity: 0,
                scale: 1.03,
                transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
              }}
              className="relative w-full max-w-[1680px] py-10 flex items-center justify-center overflow-hidden"
              style={{
                maskImage:
                  "linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%)",
              }}
            >
              {/* Crisp Architectural Target Frame (no HUD clutter) */}
              <div
                className={`pointer-events-none absolute top-1 bottom-1 w-52 sm:w-60 z-30 flex flex-col justify-between items-center transition-transform duration-300 ${
                  phase === "B" ? "scale-105" : "scale-100"
                }`}
              >
                <div
                  className="flex items-center gap-1.5 text-xs font-extrabold tracking-[0.2em] uppercase font-['Space_Grotesk']"
                  style={{ color: accentHex }}
                >
                  <Crosshair className={`w-3.5 h-3.5 ${phase === "A" ? "animate-spin" : ""}`} />
                  <span>{phase === "B" ? "SELECTED" : "NEXT UP"}</span>
                </div>

                {/* Precision Frame with Corner Ticks + Laser Sweep */}
                <div
                  className="relative w-full h-72 sm:h-80 rounded-md overflow-hidden border-2 transition-colors duration-300"
                  style={{
                    borderColor: phase === "B" ? accentHex : accentBorderHex,
                    boxShadow:
                      phase === "B"
                        ? isIplStyle
                          ? "0 0 28px rgba(163, 230, 53, 0.35), inset 0 0 20px rgba(56, 189, 248, 0.16)"
                          : "0 0 28px rgba(229, 184, 66, 0.35), inset 0 0 20px rgba(56, 189, 248, 0.14)"
                        : "0 0 16px rgba(56, 189, 248, 0.16)",
                  }}
                >
                  <div
                    className="absolute inset-x-0 top-1/2 h-[2px] opacity-85"
                    style={{
                      background: isIplStyle
                        ? "linear-gradient(to right, transparent, #A3E635, transparent)"
                        : "linear-gradient(to right, transparent, #FCE38A, transparent)",
                      boxShadow: isIplStyle
                        ? "0 0 10px rgba(163, 230, 53, 0.8)"
                        : "0 0 10px rgba(252, 227, 138, 0.8)",
                      animation: "auction-reveal-scanline 1.1s ease-in-out infinite alternate",
                    }}
                  />
                </div>

                <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#93C5FD] font-['Space_Grotesk']">
                  {phase === "B" ? "ON DECK" : "AUCTION POOL"}
                </div>
              </div>

              {/* Horizontal Stream Cards — single continuous GPU deceleration curve */}
              <motion.div
                className="flex items-center gap-5 z-10 will-change-transform"
                initial={{ x: scrollStartX }}
                animate={{ x: 0 }}
                transition={{
                  duration: remainingScrollSec,
                  ease: [0.05, 0.9, 0.16, 1],
                }}
              >
                {displayStrip.cards.map((player, idx) => {
                  const isTarget = idx === displayStrip.targetIndex;
                  const hasPhoto = hasUsablePortrait(player.portrait);
                  const isLockedTarget = isTarget && phase === "B";

                  return (
                    <div
                      key={`${player.id}-${idx}`}
                      className={`relative w-48 sm:w-56 h-72 sm:h-80 rounded-md overflow-hidden border flex flex-col justify-between p-3 shrink-0 transition-[transform,opacity,border-color] duration-300 ${
                        isLockedTarget
                          ? "scale-105 opacity-100 z-20 border-[#F5D061]"
                          : phase === "B"
                            ? "scale-95 opacity-35 border-white/10"
                            : "scale-100 opacity-90 border-white/20"
                      }`}
                      style={{
                        background:
                          "linear-gradient(170deg, #10204A 0%, #071029 65%, #040917 100%)",
                        boxShadow: isLockedTarget
                          ? "0 16px 36px rgba(0, 0, 0, 0.65)"
                          : undefined,
                      }}
                    >
                      {/* Portrait photo */}
                      {hasPhoto ? (
                        <img
                          src={cldUrl(player.portrait, "soldCard")}
                          alt={player.name}
                          className={`absolute inset-0 w-full h-full object-cover object-[center_15%] transition-opacity duration-300 ${
                            isLockedTarget ? "opacity-100" : "opacity-85"
                          }`}
                          loading="eager"
                          decoding="async"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-[#0C193D]/80">
                          <User className="w-16 h-16 text-white/25" />
                        </div>
                      )}
                      {/* Clean navy-black bottom legibility scrim */}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            "linear-gradient(180deg, rgba(4,10,28,0.45) 0%, rgba(4,10,28,0.08) 42%, rgba(4,10,28,0.92) 100%)",
                        }}
                      />

                      {/* Top Serial Badge */}
                      <div className="relative z-10 flex justify-between items-start">
                        <span
                          className="px-2.5 py-0.5 rounded-sm font-['Barlow_Condensed'] font-black text-base tracking-wider shadow"
                          style={{
                            background: metallicGoldBg,
                            color: "#060E26",
                          }}
                        >
                          #{player.serialNo}
                        </span>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/80 font-['Space_Grotesk']">
                          {sport.toUpperCase()}
                        </span>
                      </div>

                      {/* Bottom Identity — Bold Thick LED Typography */}
                      <div className="relative z-10">
                        <div
                          className="text-xs font-extrabold uppercase tracking-wider truncate font-['Space_Grotesk']"
                          style={{ color: accentHex }}
                        >
                          {player.roleRaw || roleLabel}
                        </div>
                        <div className="font-['Barlow_Condensed'] font-black text-[26px] text-white uppercase tracking-[0.02em] leading-[1.02] line-clamp-1">
                          {player.name}
                        </div>
                        {player.city ? (
                          <div className="text-xs font-bold text-slate-200/80 tracking-wider truncate uppercase font-['Space_Grotesk'] mt-0.5">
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
            /* Phase C: IPL-Style Broadcast Showcase Slate */
            <motion.div
              key="reveal-hero"
              initial={{ scale: 0.95, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className={`relative flex flex-col md:flex-row items-stretch gap-7 sm:gap-9 max-w-5xl w-full p-6 sm:p-8 rounded-lg border z-30 overflow-hidden shadow-[0_28px_70px_rgba(0,0,0,0.75)] ${
                isIplStyle ? "border-[#60A5FA]/55" : "border-[#E5B842]/55"
              }`}
              style={{
                background: isIplStyle
                  ? "linear-gradient(135deg, #13256B 0%, #0B1442 58%, #060B24 100%)"
                  : "linear-gradient(135deg, #0D1E4A 0%, #07122E 58%, #04091A 100%)",
              }}
            >
              {/* Metallic Top Accent Bar */}
              <div
                className="absolute top-0 inset-x-0 h-1.5"
                style={{ background: metallicGoldBg }}
              />

              {/* Crisp Impact Ring */}
              <motion.div
                initial={{ opacity: 0.6, scale: 0.95 }}
                animate={{ opacity: 0, scale: 1.08 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className={`absolute inset-0 rounded-lg border-2 pointer-events-none ${
                  isIplStyle ? "border-[#A3E635]" : "border-[#FCE38A]"
                }`}
              />

              {/* Left Hero 4:5 Portrait Frame */}
              <div
                className={`relative w-48 sm:w-56 md:w-64 aspect-[4/5] shrink-0 rounded-md overflow-hidden border bg-[#040A1C] flex items-center justify-center self-center shadow-xl ${
                  isIplStyle ? "border-[#A3E635]/70" : "border-[#E5B842]/70"
                }`}
              >
                {showHeroPhoto ? (
                  <>
                    <img
                      src={cldUrl(selectedPlayer.portrait, "playerCard")}
                      alt=""
                      aria-hidden
                      className="absolute inset-0 w-full h-full object-cover blur-md scale-110 opacity-35"
                      loading="eager"
                    />
                    <motion.img
                      initial={{ scale: 1.0 }}
                      animate={{ scale: 1.04 }}
                      transition={{ duration: 1.5, ease: "easeOut" }}
                      src={cldUrl(selectedPlayer.portrait, "playerCard")}
                      alt={selectedPlayer.name}
                      className="relative z-10 w-full h-full object-cover object-[center_15%]"
                      loading="eager"
                      decoding="async"
                      onError={() => setHasPhotoFailed(true)}
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/3 z-20 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                      style={{ animation: "auction-reveal-sheen 1.1s ease-out 0.15s both" }}
                    />
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-white/10 to-black/60">
                    <User className="w-20 h-20 text-white/30 mb-2" />
                    <span className="text-xs font-bold text-white/50 uppercase tracking-widest font-['Space_Grotesk']">
                      No Photo
                    </span>
                  </div>
                )}

                {/* Metallic Gold Serial Number Tag */}
                <div
                  className="absolute top-3 right-3 z-20 px-3 py-0.5 rounded-sm font-['Barlow_Condensed'] font-black text-2xl tracking-wider shadow-lg"
                  style={{
                    background: metallicGoldBg,
                    color: "#060E26",
                  }}
                >
                  #{selectedPlayer.serialNo}
                </div>
              </div>

              {/* Right Hero Details — Thick, Clean Stadium Typography */}
              <div className="flex-1 flex flex-col justify-center min-w-0 text-center md:text-left">
                {/* Role, City & Age Broadcast Badges */}
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-3">
                  <span
                    className="px-3.5 py-1 rounded-sm text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] font-['Space_Grotesk'] shadow-sm"
                    style={{
                      background: metallicGoldBg,
                      color: "#060E26",
                    }}
                  >
                    {selectedPlayer.roleRaw || roleLabel}
                  </span>
                  {selectedPlayer.city ? (
                    <span className="px-3 py-1 rounded-sm bg-white/10 border border-white/20 text-white text-xs sm:text-sm font-bold tracking-wider uppercase font-['Space_Grotesk']">
                      {selectedPlayer.city}
                    </span>
                  ) : null}
                  {selectedPlayer.age > 0 ? (
                    <span className="px-3 py-1 rounded-sm bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[#BAE6FD] text-xs sm:text-sm font-bold uppercase font-['Space_Grotesk']">
                      AGE {selectedPlayer.age}
                    </span>
                  ) : null}
                </div>

                {/* Heavy Bold Player Name */}
                <h1
                  className="font-['Barlow_Condensed'] font-black text-5xl sm:text-6xl md:text-7xl uppercase tracking-[0.01em] text-white leading-[0.92] mb-4 break-words"
                  style={{ textShadow: "0 4px 20px rgba(0,0,0,0.65)" }}
                >
                  {selectedPlayer.name}
                </h1>

                {/* Player Specs Strip */}
                {heroSpecs.length > 0 ? (
                  <div className="grid grid-cols-2 gap-x-5 gap-y-2 mb-4 py-3 border-y border-white/15 text-left">
                    {heroSpecs.map((spec) => (
                      <div key={spec.label} className="min-w-0 truncate">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300 font-['Space_Grotesk']">
                          {spec.label}:{" "}
                        </span>
                        <span
                          className="text-sm sm:text-base font-extrabold uppercase font-['Space_Grotesk']"
                          style={{ color: accentHex }}
                        >
                          {spec.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Base Price & Entering Block Indicator */}
                <div className="pt-3 border-t border-white/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-[0.18em] text-slate-300 font-['Space_Grotesk'] mb-0.5">
                      STARTING BASE PRICE
                    </div>
                    <div className="font-['Barlow_Condensed'] font-black text-4xl sm:text-5xl text-emerald-400 tabular-nums leading-none tracking-wide">
                      {formatINR(selectedPlayer.basePrice, auctionUnit)}
                    </div>
                  </div>

                  <div className="flex flex-col items-center sm:items-end gap-1.5 min-w-[210px]">
                    <div
                      className="flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em] font-['Space_Grotesk']"
                      style={{ color: accentHex }}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>ENTERING AUCTION BLOCK</span>
                    </div>
                    <div className="w-full h-1.5 rounded-sm bg-white/15 overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: durations.finalRevealMs / 1000,
                          ease: "linear",
                        }}
                        className="h-full origin-left"
                        style={{ background: metallicGoldBg }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* ── CLEAN BROADCAST FOOTER (No technical/random-draw jargon) ── */}
      <footer className="relative z-20 px-8 py-3 border-t border-white/15 bg-[#040A1C]/90 flex items-center justify-between text-xs sm:text-sm font-['Space_Grotesk']">
        <div className="flex items-center gap-2.5">
          <span
            className="font-extrabold uppercase tracking-[0.14em]"
            style={{ color: accentHex }}
          >
            REMAINING POOL
          </span>
          <span className="text-white/30">•</span>
          <span className="font-extrabold uppercase tracking-wider text-white tabular-nums">
            {totalEligibleCount} PLAYERS
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-2 font-extrabold tracking-[0.18em] text-slate-300 uppercase text-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{tournamentName} • LIVE AUCTION</span>
        </div>
      </footer>
    </motion.div>
  );
});
