import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Flame,
  Volume2,
  VolumeX,
  Send,
  X,
  MessageCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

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
  const [customText, setCustomText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastDismissed, setToastDismissed] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; left: number }>
  >([]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const fabButtonRef = useRef<HTMLButtonElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const teamStorageKey = `bidwar_fan_team_${tournamentId}`;

  // Supported team selection (persisted per tournament)
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(teamStorageKey);
      if (saved) return parseInt(saved, 10);
    } catch {}
    return teams[0]?.id ?? null;
  });

  useEffect(() => {
    if (!selectedTeamId && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    }
  }, [teams, selectedTeamId]);

  const selectedTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) ?? teams[0] ?? null,
    [teams, selectedTeamId],
  );

  const handleSelectTeam = (id: number) => {
    setSelectedTeamId(id);
    try {
      localStorage.setItem(teamStorageKey, id.toString());
    } catch {}
  };

  const presets = useMemo(() => {
    if (customPresets && Array.isArray(customPresets) && customPresets.length > 0) {
      return customPresets;
    }
    return DEFAULT_CHEER_PRESETS;
  }, [customPresets]);

  // Honest in-memory live feed: starts empty until real server-confirmed cheers arrive
  const [messages, setMessages] = useState<FanCheerEntry[]>([]);

  // Reset message feed when switching tournaments
  useEffect(() => {
    setMessages([]);
    setHasUnread(false);
    setErrorMessage(null);
    seenIdsRef.current.clear();
  }, [tournamentId]);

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

      const emojis = ["🔥", "💥", "🎯", "⚡", "👏", "🏆"];
      const picked = emojis[Math.floor(Math.random() * emojis.length)];
      const reactionId = `react-${Date.now()}-${Math.random()}`;
      const leftPos = 15 + Math.random() * 70;
      setFloatingReactions((prev) => [...prev.slice(-6), { id: reactionId, emoji: picked, left: leftPos }]);
      window.setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((r) => r.id !== reactionId));
      }, 2200);

      if (soundEnabled) {
        playCheerChime();
      }
    };

    window.addEventListener("bidwar_fan_cheer", handleSseCheer);
    return () => window.removeEventListener("bidwar_fan_cheer", handleSseCheer);
  }, [soundEnabled, isOpen]);

  // Listen for programmatic open requests
  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
      setHasUnread(false);
    };
    window.addEventListener("bidwar_open_cheer", handleOpen);
    return () => window.removeEventListener("bidwar_open_cheer", handleOpen);
  }, []);

  // Escape key & focus management for top-down dialog
  useEffect(() => {
    if (!isOpen) return;
    setHasUnread(false);
    const focusTimer = window.setTimeout(() => {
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
  }, [isOpen]);

  const closePanel = useCallback(() => {
    setIsOpen(false);
    window.setTimeout(() => {
      fabButtonRef.current?.focus();
    }, 0);
  }, []);

  // Auto-scroll chat feed
  useEffect(() => {
    if (scrollRef.current && isOpen) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  // Dispatch cheer to server; only show in feed after server accepts
  const sendCheer = useCallback(
    async (text: string, presetIndex?: number) => {
      if (!text.trim() || cooldown || isSending || !selectedTeam || tournamentId <= 0) return;

      setIsSending(true);
      setErrorMessage(null);

      try {
        const reactionId = presetIndex != null && presetIndex >= 0 ? presetIndex : 0;
        const res = await fetch(`/api/tournaments/${tournamentId}/cheer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: selectedTeam.id,
            reactionId: Math.min(reactionId, 9),
          }),
        });

        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          setErrorMessage(
            typeof payload?.error === "string"
              ? payload.error
              : "Could not send cheer right now. Please wait a moment.",
          );
          return;
        }

        if (soundEnabled) {
          playCheerChime();
        }
        setCooldown(true);
        window.setTimeout(() => setCooldown(false), 2000);
      } catch {
        setErrorMessage("Network error while sending cheer.");
      } finally {
        setIsSending(false);
      }
    },
    [cooldown, isSending, selectedTeam, tournamentId, soundEnabled],
  );

  const recentMessage = messages[messages.length - 1];

  useEffect(() => {
    if (!recentMessage) return;
    setToastDismissed(false);
    const t = window.setTimeout(() => setToastDismissed(true), 5000);
    return () => window.clearTimeout(t);
  }, [recentMessage?.id]);

  const momentumStats = useMemo(() => {
    if (teams.length < 2 || messages.length === 0) return [];
    const counts = new Map<number, number>();
    for (const m of messages) {
      counts.set(m.teamId, (counts.get(m.teamId) || 0) + 1);
    }
    const total = messages.length || 1;
    return teams.slice(0, 4).map((t) => ({
      team: t,
      count: counts.get(t.id) || 0,
      pct: Math.round(((counts.get(t.id) || 0) / total) * 100),
    }));
  }, [teams, messages]);

  if (!cheerEnabled) return null;

  return (
    <>
      {/* Subtle Non-Blocking Floating Reactions near top edge */}
      {floatingReactions.length > 0 && (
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

      {/* Ephemeral real cheer toast near top-right (non-blocking, auto-dismissed) */}
      {!isOpen && recentMessage && !toastDismissed && (
        <div className="fixed top-16 right-3 sm:right-5 z-30 max-w-[230px] rounded-xl border border-slate-200 bg-white/95 p-2.5 pr-7 shadow-lg backdrop-blur-md text-[11px] text-slate-900 dark:border-white/15 dark:bg-slate-950/92 dark:text-white">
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
              <span className="truncate">{recentMessage.supporterLabel}</span>
            </div>
            <p className="truncate text-amber-600 dark:text-amber-300 font-medium">{recentMessage.message}</p>
          </button>
        </div>
      )}

      {/* Persistent Circular Floating Action Button (Mobile above bottom nav + Desktop bottom-right) */}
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
          "fixed z-40 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-500 text-slate-950 shadow-lg shadow-orange-500/30 border border-white/40 transition-transform hover:scale-105 active:scale-95 cursor-pointer",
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

      {/* Top-Down Cheer Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live Fan Cheer"
          className="fixed inset-0 z-50 flex items-start justify-center sm:justify-end bg-black/45 backdrop-blur-xs transition-all"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePanel();
          }}
        >
          <div className="w-full sm:w-[400px] max-h-[82dvh] sm:max-h-[540px] sm:mt-4 sm:mr-5 rounded-b-3xl sm:rounded-3xl border border-slate-200 bg-white/98 dark:border-white/20 dark:bg-[#0e1726]/98 backdrop-blur-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-white animate-in slide-in-from-top duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 dark:border-white/10 dark:bg-slate-950/80 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center shadow">
                  <Flame className="h-4 w-4 text-slate-950 fill-slate-950" />
                </div>
                <div>
                  <h4 className="font-display font-black text-sm text-slate-900 dark:text-white">Live Fan Cheer</h4>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Cheer live for your team</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {onToggleSound && (
                  <button
                    type="button"
                    onClick={onToggleSound}
                    className="p-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                    title={soundEnabled ? "Mute cheer chimes" : "Enable cheer chimes"}
                    aria-label={soundEnabled ? "Mute cheer chimes" : "Enable cheer chimes"}
                  >
                    {soundEnabled ? <Volume2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <VolumeX className="h-4 w-4" />}
                  </button>
                )}
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closePanel}
                  className="p-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  aria-label="Close cheer drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Team Picker Selector + Momentum Bar */}
            {teams.length > 0 && (
              <div className="border-b border-slate-200 bg-slate-50/50 dark:border-white/10 dark:bg-white/[0.02]">
                <div className="flex flex-col gap-1.5 px-4 py-2.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold uppercase tracking-wider">
                    My Team
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {teams.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectTeam(t.id)}
                        className={cn(
                          "shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold uppercase transition-all border flex items-center gap-1.5 cursor-pointer",
                          t.id === selectedTeamId
                            ? "bg-amber-500 text-slate-950 border-amber-400 font-black shadow-xs"
                            : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300 dark:border-white/10 dark:hover:bg-white/10",
                        )}
                      >
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: t.color || "#f59e0b" }} />
                        <span>{t.shortCode || t.name.slice(0, 4)}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {momentumStats.length >= 2 && (
                  <div className="px-4 pb-2">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                      {momentumStats.map((item) => (
                        <div
                          key={item.team.id}
                          style={{
                            width: `${Math.max(item.pct, 4)}%`,
                            backgroundColor: item.team.color || "#f59e0b",
                          }}
                          className="h-full transition-all duration-500"
                          title={`${item.team.name}: ${item.pct}% cheers`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Cheer Chat Feed (Honest empty state until real cheers arrive) */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-4 space-y-2.5 min-h-[140px] max-h-[240px]"
            >
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <MessageCircle className="h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    No live cheers yet
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                    Pick a reaction below to cheer for your team.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMyTeam = m.teamId === selectedTeamId;
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "rounded-2xl p-2.5 text-xs border transition-all",
                        isMyTeam
                          ? "bg-amber-500/10 border-amber-500/30 ml-4"
                          : "bg-slate-50 border-slate-200 text-slate-800 dark:bg-white/[0.04] dark:border-white/10 dark:text-slate-200 mr-4",
                      )}
                    >
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="font-bold flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: m.teamColor || "#f59e0b" }}
                          />
                          <span className="text-slate-900 dark:text-white font-bold">{m.supporterLabel}</span>
                        </span>
                        <span className="text-slate-400 text-[9px]">
                          {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 font-medium break-words leading-relaxed">{m.message}</p>
                    </div>
                  );
                })
              )}
            </div>

            {errorMessage && (
              <div className="mx-4 mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {errorMessage}
              </div>
            )}

            {/* Quick Presets */}
            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-100/60 dark:border-white/10 dark:bg-black/40">
              <div className="flex flex-wrap items-center gap-1.5">
                {presets.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={cooldown || isSending}
                    onClick={() => sendCheer(preset, idx)}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white/90 dark:hover:bg-white/15 active:scale-95 disabled:opacity-50 cursor-pointer transition shadow-2xs"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customText.trim()) {
                  sendCheer(customText);
                  setCustomText("");
                }
              }}
              className="flex items-center gap-2 p-3 border-t border-slate-200 bg-white dark:border-white/10 dark:bg-slate-950"
            >
              <input
                type="text"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                maxLength={100}
                placeholder={
                  selectedTeam
                    ? `Cheer for ${selectedTeam.shortCode || selectedTeam.name}...`
                    : "Type a cheer..."
                }
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={!customText.trim() || cooldown || isSending}
                aria-label="Send cheer"
                className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-xs font-black text-slate-950 shadow-md disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default FanCheerWidget;
