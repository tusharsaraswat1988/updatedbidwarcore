import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Flame,
  Volume2,
  VolumeX,
  X,
  MessageCircle,
  Check,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { cldUrl } from "@/lib/cloudinary";
import { formatTeamDisplayName } from "@/lib/display-names";

export interface CheerTeam {
  id: number;
  name: string;
  shortCode?: string;
  color?: string | null;
  logoUrl?: string | null;
}

export interface FanCheerEntry {
  id: string;
  supporterLabel: string;
  message: string;
  teamId: number;
  teamName: string;
  teamColor?: string | null;
  shortCode?: string;
  timestamp: number;
}

export const DEFAULT_CHEER_PRESETS: string[] = [
  "What a bid! 🔥",
  "Go go go! 💪",
  "Excellent pick! 👏",
  "Bidding war! ⚔️",
  "Legend! 🏆",
  "Value pick! 💎",
  "Superb shot! 💥",
  "Unbelievable catch! ⚡",
  "Amazing! 🙌",
  "On fire! 🔥",
];

function playCheerChime() {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ac = new AudioContextClass();
    const t = ac.currentTime;

    const osc1 = ac.createOscillator();
    const gain1 = ac.createGain();
    osc1.connect(gain1);
    gain1.connect(ac.destination);
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(659.25, t);
    gain1.gain.setValueAtTime(0.08, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc1.start(t);
    osc1.stop(t + 0.18);

    const osc2 = ac.createOscillator();
    const gain2 = ac.createGain();
    osc2.connect(gain2);
    gain2.connect(ac.destination);
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, t + 0.06);
    gain2.gain.setValueAtTime(0.06, t + 0.06);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc2.start(t + 0.06);
    osc2.stop(t + 0.28);
  } catch {
    // Autoplay restrictions or unsupported audio
  }
}

function readSavedTeamId(storageKey: string): number | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = parseInt(raw, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function TeamBadge({ team, size = "sm" }: { team: CheerTeam; size?: "sm" | "md" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const logoSrc = team.logoUrl ? cldUrl(team.logoUrl, "teamLogo") || team.logoUrl : null;
  const dim = size === "md" ? "h-6 w-6" : "h-5 w-5";

  if (logoSrc && !imgFailed) {
    return (
      <img
        src={logoSrc}
        alt=""
        aria-hidden="true"
        onError={() => setImgFailed(true)}
        className={cn(dim, "shrink-0 rounded-full object-contain bg-white border border-slate-200 dark:border-white/15")}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        size === "md" ? "h-3 w-3" : "h-2.5 w-2.5",
        "shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/20",
      )}
      style={{ backgroundColor: team.color || "#f59e0b" }}
    />
  );
}

export interface FanCheerWidgetProps {
  tournamentId: number;
  teams?: CheerTeam[];
  cheerEnabled?: boolean;
  presets?: string[] | null;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  activeModule?: "auction" | "scoring" | "overview";
}

export function FanCheerWidget({
  tournamentId,
  teams = [],
  cheerEnabled = true,
  presets: customPresets,
  soundEnabled = true,
  onToggleSound,
}: FanCheerWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [isChangingTeam, setIsChangingTeam] = useState(false);
  const [sendingIndex, setSendingIndex] = useState<number | null>(null);
  const [lastSentIndex, setLastSentIndex] = useState<number | null>(null);
  const [cooldown, setCooldown] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastDismissed, setToastDismissed] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; left: number }>
  >([]);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const fabButtonRef = useRef<HTMLButtonElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  const teamStorageKey = `bidwar_fan_team_${tournamentId}`;

  // NEVER auto-select teams[0]. Start null unless a saved valid ID exists.
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(() =>
    tournamentId > 0 ? readSavedTeamId(`bidwar_fan_team_${tournamentId}`) : null,
  );

  // Re-read per-tournament preference on tournament switch
  useEffect(() => {
    setSelectedTeamId(tournamentId > 0 ? readSavedTeamId(teamStorageKey) : null);
    setIsChangingTeam(false);
    setMessages([]);
    setHasUnread(false);
    setSuccessBanner(null);
    setErrorMessage(null);
    setSendingIndex(null);
    setLastSentIndex(null);
    seenIdsRef.current.clear();
  }, [tournamentId, teamStorageKey]);

  // Validate saved selection against current tournament teams; clear stale/invalid IDs
  useEffect(() => {
    if (selectedTeamId == null || teams.length === 0) return;
    const stillExists = teams.some((t) => t.id === selectedTeamId);
    if (!stillExists) {
      setSelectedTeamId(null);
      try {
        localStorage.removeItem(teamStorageKey);
      } catch {
        // ignore storage errors
      }
    }
  }, [teams, selectedTeamId, teamStorageKey]);

  const teamById = useMemo(() => {
    const map = new Map<number, CheerTeam>();
    for (const t of teams) map.set(t.id, t);
    return map;
  }, [teams]);

  const selectedTeam = useMemo(
    () => (selectedTeamId != null ? teamById.get(selectedTeamId) ?? null : null),
    [teamById, selectedTeamId],
  );

  const handleSelectTeam = useCallback(
    (id: number) => {
      if (!teamById.has(id)) return;
      setSelectedTeamId(id);
      setIsChangingTeam(false);
      setErrorMessage(null);
      try {
        localStorage.setItem(teamStorageKey, id.toString());
      } catch {
        // Private browsing / storage unavailable
      }
    },
    [teamById, teamStorageKey],
  );

  const presets = useMemo(() => {
    if (customPresets && Array.isArray(customPresets) && customPresets.length > 0) {
      return customPresets;
    }
    return DEFAULT_CHEER_PRESETS;
  }, [customPresets]);

  // Honest in-memory live feed: starts empty until real server-confirmed cheers arrive
  const [messages, setMessages] = useState<FanCheerEntry[]>([]);

  // Listen for server-confirmed SSE cheers
  useEffect(() => {
    const handleSseCheer = (e: Event) => {
      const detail = (e as CustomEvent<FanCheerEntry>).detail;
      if (!detail || !detail.message) return;

      const dedupeKey = `${detail.teamId}:${detail.timestamp}:${detail.message}`;
      if (seenIdsRef.current.has(dedupeKey)) return;
      seenIdsRef.current.add(dedupeKey);

      setMessages((prev) => [...prev.slice(-30), detail]);
      if (!isOpen) {
        setHasUnread(true);
      }

      if (!prefersReducedMotion) {
        const emojis = ["🔥", "💥", "🎯", "⚡", "👏", "🏆"];
        const picked = emojis[Math.floor(Math.random() * emojis.length)];
        const reactionId = `react-${Date.now()}-${Math.random()}`;
        const leftPos = 15 + Math.random() * 70;
        setFloatingReactions((prev) => [...prev.slice(-6), { id: reactionId, emoji: picked, left: leftPos }]);
        scheduleTimer(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== reactionId));
        }, 2000);
      }

      if (soundEnabled) {
        playCheerChime();
      }
    };

    window.addEventListener("bidwar_fan_cheer", handleSseCheer);
    return () => window.removeEventListener("bidwar_fan_cheer", handleSseCheer);
  }, [soundEnabled, isOpen, prefersReducedMotion, scheduleTimer]);

  // Listen for programmatic open requests
  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
      setHasUnread(false);
    };
    window.addEventListener("bidwar_open_cheer", handleOpen);
    return () => window.removeEventListener("bidwar_open_cheer", handleOpen);
  }, []);

  // Escape key & focus management for dialog
  useEffect(() => {
    if (!isOpen) return;
    setHasUnread(false);
    const focusTimer = scheduleTimer(() => {
      closeButtonRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        fabButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, scheduleTimer]);

  const closePanel = useCallback(() => {
    setIsOpen(false);
    scheduleTimer(() => {
      fabButtonRef.current?.focus();
    }, 0);
  }, [scheduleTimer]);

  // Keep newest live cheer visible when messages arrive
  useEffect(() => {
    if (scrollRef.current && isOpen && messages.length > 0) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  // Dispatch cheer preset to server; NO optimistic feed entry before server acceptance
  const sendCheer = useCallback(
    async (presetIndex: number) => {
      if (!selectedTeam || cooldown || sendingIndex !== null || tournamentId <= 0) return;

      setSendingIndex(presetIndex);
      setErrorMessage(null);
      setSuccessBanner(null);

      try {
        const res = await fetch(`/api/tournaments/${tournamentId}/cheer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: selectedTeam.id,
            reactionId: Math.min(Math.max(presetIndex, 0), 9),
          }),
        });

        const payload = await res.json().catch(() => ({}));

        if (!res.ok) {
          if (res.status === 429) {
            const waitSec =
              typeof payload?.cooldownSeconds === "number" && payload.cooldownSeconds > 0
                ? payload.cooldownSeconds
                : 2;
            setErrorMessage(`Hold on — wait ${waitSec}s before cheering again.`);
            setCooldown(true);
            scheduleTimer(() => setCooldown(false), waitSec * 1000);
          } else {
            setErrorMessage(
              typeof payload?.error === "string"
                ? payload.error
                : "Could not send cheer right now. Please try again.",
            );
          }
          return;
        }

        // Immediate confirmation feedback (visual + optional sound)
        setLastSentIndex(presetIndex);
        setSuccessBanner(`Cheer sent for ${formatTeamDisplayName(selectedTeam.name)}!`);
        scheduleTimer(() => setLastSentIndex(null), 900);
        scheduleTimer(() => setSuccessBanner(null), 2600);

        if (!prefersReducedMotion) {
          const reactionId = `sent-${Date.now()}-${Math.random()}`;
          const presetText = presets[presetIndex] ?? "🔥";
          const emojiMatch = presetText.match(/\p{Extended_Pictographic}/u);
          const emoji = emojiMatch ? emojiMatch[0] : "🔥";
          setFloatingReactions((prev) => [
            ...prev.slice(-6),
            { id: reactionId, emoji, left: 25 + Math.random() * 50 },
          ]);
          scheduleTimer(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== reactionId));
          }, 1800);
        }

        if (soundEnabled) {
          playCheerChime();
        }

        // Match backend default 2s cooldown (server remains authoritative)
        setCooldown(true);
        scheduleTimer(() => setCooldown(false), 2000);
      } catch {
        setErrorMessage("Network error. Check your connection and try again.");
      } finally {
        setSendingIndex(null);
      }
    },
    [selectedTeam, cooldown, sendingIndex, tournamentId, soundEnabled, prefersReducedMotion, presets, scheduleTimer],
  );

  const recentMessage = messages[messages.length - 1];

  useEffect(() => {
    if (!recentMessage) return;
    setToastDismissed(false);
    const t = scheduleTimer(() => setToastDismissed(true), 5000);
    return () => window.clearTimeout(t);
  }, [recentMessage?.id, scheduleTimer]);

  if (!cheerEnabled) return null;

  const showTeamPicker = teams.length > 0 && (!selectedTeam || isChangingTeam);

  return (
    <>
      {/* Subtle Non-Blocking Floating Reactions near top edge */}
      {floatingReactions.length > 0 && !prefersReducedMotion && (
        <div className="pointer-events-none fixed inset-x-0 top-14 z-[60] h-16 overflow-hidden">
          {floatingReactions.map((r) => (
            <span
              key={r.id}
              className="absolute top-2 text-xl sm:text-2xl animate-bounce opacity-90 drop-shadow"
              style={{ left: `${r.left}%` }}
            >
              {r.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Ephemeral real cheer toast near top-right when closed */}
      {!isOpen && recentMessage && !toastDismissed && (
        <div className="fixed top-16 right-3 sm:right-5 z-30 max-w-[240px] rounded-xl border border-slate-200 bg-white/95 p-2.5 pr-7 shadow-lg backdrop-blur-md text-[11px] text-slate-900 dark:border-white/15 dark:bg-slate-950/92 dark:text-white">
          <button
            type="button"
            onClick={() => setToastDismissed(true)}
            aria-label="Dismiss cheer preview"
            className="absolute top-1.5 right-1.5 rounded-full p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
              setHasUnread(false);
            }}
            className="w-full text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5 font-bold mb-0.5">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: recentMessage.teamColor || "#f59e0b" }}
              />
              <span className="truncate">
                {formatTeamDisplayName(
                  teamById.get(recentMessage.teamId)?.name || recentMessage.teamName || recentMessage.supporterLabel,
                )}
              </span>
            </div>
            <p className="truncate text-amber-600 dark:text-amber-300 font-medium">{recentMessage.message}</p>
          </button>
        </div>
      )}

      {/* Persistent Circular Floating Action Button */}
      <button
        ref={fabButtonRef}
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          setHasUnread(false);
        }}
        aria-label="Open Cheer"
        aria-expanded={isOpen}
        className={cn(
          "fixed z-40 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-500 text-slate-950 shadow-lg shadow-orange-500/30 border border-white/40 cursor-pointer",
          !prefersReducedMotion && "transition-transform hover:scale-105 active:scale-95",
          "right-3.5 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-5 sm:right-5",
        )}
      >
        <Flame className="h-5 w-5 fill-slate-950 text-slate-950" />
        {hasUnread && (
          <span
            aria-label="New cheers available"
            className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#070B14]"
          />
        )}
      </button>

      {/* Top-Down Live Fan Cheer Drawer */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live Fan Cheer"
          className="fixed inset-0 z-50 flex items-start justify-center sm:justify-end bg-black/45 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePanel();
          }}
        >
          <div
            className={cn(
              "w-full sm:w-[400px] max-h-[88dvh] sm:max-h-[620px] sm:mt-4 sm:mr-5 rounded-b-3xl sm:rounded-3xl border border-slate-200 bg-white dark:border-white/15 dark:bg-[#0e1726] shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-white",
              !prefersReducedMotion && "animate-in slide-in-from-top duration-200",
            )}
          >
            {/* A. Compact Header */}
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/90 bg-slate-50/90 dark:border-white/10 dark:bg-slate-950/70 px-3.5 py-2.5 pt-[max(0.65rem,env(safe-area-inset-top))]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 shrink-0 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center shadow-sm">
                  <Flame className="h-4 w-4 text-slate-950 fill-slate-950" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-display font-black text-sm leading-tight text-slate-900 dark:text-white">
                    Live Fan Cheer
                  </h4>
                  <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                    Back your team. Feel the crowd.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onToggleSound && (
                  <button
                    type="button"
                    onClick={onToggleSound}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                    title={soundEnabled ? "Mute cheer chimes" : "Enable cheer chimes"}
                    aria-label={soundEnabled ? "Mute cheer chimes" : "Enable cheer chimes"}
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                )}
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closePanel}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  aria-label="Close cheer drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body (keeps reactions reachable on short screens) */}
            <div className="flex-1 overflow-y-auto overscroll-contain pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {/* B. Live Crowd Activity (directly below header, compact empty state) */}
              <section aria-label="Live crowd activity" className="border-b border-slate-200/80 dark:border-white/10 px-3.5 py-2.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                    Live Crowd
                  </span>
                  {messages.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      {messages.length}
                    </span>
                  )}
                </div>

                {messages.length === 0 ? (
                  <div className="flex items-center gap-2.5 rounded-xl bg-slate-50/80 px-3 py-2.5 dark:bg-white/[0.03]">
                    <MessageCircle className="h-5 w-5 shrink-0 text-amber-500/80" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight">
                        The crowd is warming up
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        Be the first to cheer!
                      </p>
                    </div>
                  </div>
                ) : (
                  <div
                    ref={scrollRef}
                    className="max-h-[156px] overflow-y-auto space-y-1.5 pr-0.5"
                  >
                    {messages.map((m) => {
                      const isMyTeam = selectedTeam != null && m.teamId === selectedTeam.id;
                      const fullTeamName = formatTeamDisplayName(
                        teamById.get(m.teamId)?.name || m.teamName || m.supporterLabel,
                      );
                      return (
                        <div
                          key={m.id}
                          className={cn(
                            "rounded-xl px-2.5 py-2 text-xs border",
                            isMyTeam
                              ? "bg-amber-500/10 border-amber-500/30 dark:bg-amber-500/15"
                              : "bg-slate-50 border-slate-200/80 dark:bg-white/[0.04] dark:border-white/10",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="flex items-center gap-1.5 font-bold min-w-0">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: m.teamColor || "#f59e0b" }}
                              />
                              <span className="truncate text-slate-900 dark:text-white">
                                {fullTeamName}
                              </span>
                            </span>
                            <span className="shrink-0 text-slate-400 tabular-nums">
                              {new Date(m.timestamp).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-slate-700 dark:text-slate-200 break-words leading-snug">
                            {m.message}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* C. Team Selection (No auto-default; full team names) */}
              <section aria-label="Choose your team" className="border-b border-slate-200/80 dark:border-white/10 px-3.5 py-3">
                {teams.length === 0 ? (
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 text-center py-2">
                    Team cheering will be available once teams are added.
                  </p>
                ) : showTeamPicker ? (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
                        Choose your team
                      </span>
                      {selectedTeam && isChangingTeam && (
                        <button
                          type="button"
                          onClick={() => setIsChangingTeam(false)}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
                      {teams.map((t) => {
                        const isSelected = t.id === selectedTeamId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleSelectTeam(t.id)}
                            aria-pressed={isSelected}
                            className={cn(
                              "flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer transition-colors",
                              isSelected
                                ? "border-amber-500 bg-amber-500/15 text-slate-950 dark:text-white dark:bg-amber-500/20"
                                : "border-slate-200 bg-white text-slate-800 hover:border-amber-400 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 dark:hover:bg-white/[0.08]",
                            )}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <TeamBadge team={t} />
                              <span className="leading-snug break-words">{formatTeamDisplayName(t.name)}</span>
                            </span>
                            {isSelected && (
                              <Check className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : selectedTeam ? (
                  <div className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 dark:bg-amber-500/15">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamBadge team={selectedTeam} size="md" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 leading-tight">
                          Cheering for
                        </p>
                        <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-snug break-words">
                          {formatTeamDisplayName(selectedTeam.name)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsChangingTeam(true)}
                      className="shrink-0 min-h-[44px] rounded-lg border border-amber-500/30 bg-white/80 px-3 text-[11px] font-bold text-slate-800 hover:bg-white dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900 cursor-pointer"
                    >
                      Change team
                    </button>
                  </div>
                ) : null}
              </section>

              {/* D. Reaction Buttons (Primary, thumb-friendly 2-column grid) */}
              {teams.length > 0 && (
                <section aria-label="Send a cheer" className="px-3.5 pt-3 pb-1">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-700 dark:text-amber-400">
                      Send a cheer
                    </span>
                    {!selectedTeam && (
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Choose your team to cheer
                      </span>
                    )}
                  </div>

                  {successBanner && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mb-2 flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300"
                    >
                      <Check className="h-4 w-4 shrink-0" />
                      <span className="break-words">{successBanner}</span>
                    </div>
                  )}

                  {errorMessage && (
                    <div
                      role="alert"
                      className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      <span className="break-words">{errorMessage}</span>
                      {!cooldown && selectedTeam && (
                        <button
                          type="button"
                          onClick={() => setErrorMessage(null)}
                          aria-label="Dismiss error"
                          className="shrink-0 p-1 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {presets.map((preset, idx) => {
                      const isSendingThis = sendingIndex === idx;
                      const isJustSent = lastSentIndex === idx;
                      const isDisabled = !selectedTeam || cooldown || sendingIndex !== null;

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => sendCheer(idx)}
                          className={cn(
                            "flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-center text-xs font-bold leading-snug break-words",
                            !prefersReducedMotion && "transition-all duration-150",
                            isJustSent
                              ? "border-emerald-500 bg-emerald-500/20 text-emerald-900 dark:text-emerald-200 scale-[0.97]"
                              : selectedTeam && !isDisabled
                                ? "border-amber-500/35 bg-amber-500/10 text-slate-900 hover:bg-amber-500/20 hover:border-amber-500 active:scale-[0.97] dark:bg-amber-500/12 dark:text-white dark:hover:bg-amber-500/25 cursor-pointer"
                                : "border-slate-200 bg-slate-100/70 text-slate-400 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-500 cursor-not-allowed",
                          )}
                        >
                          {isSendingThis ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-600 dark:text-amber-400" />
                          ) : isJustSent ? (
                            <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : null}
                          <span className="break-words">{preset}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default FanCheerWidget;
