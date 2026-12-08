import { ArrowRight, CheckCircle, SkipForward, XCircle } from "lucide-react";
import {
  formatPoints,
  formatShortPoints,
  type DemoPlayer,
  type DemoTeam,
  type SimulatorScreen,
} from "./simulator-data";

export function SimulatorOperatorDesk({
  player,
  bid,
  status,
  teams,
  leadingTeam,
  hasTeamBid,
  timer,
  soldCount,
  remainingLots,
  activeScreen,
  ledSubView,
  rivalAutoBidNote,
  onSetLedSubView,
  onSold,
  onUnsold,
  onNext,
  onRaiseBid,
}: {
  player: DemoPlayer;
  bid: number;
  status: "active" | "sold" | "unsold";
  teams: DemoTeam[];
  leadingTeam: DemoTeam;
  hasTeamBid: boolean;
  timer: number;
  soldCount: number;
  remainingLots: number;
  activeScreen: SimulatorScreen;
  ledSubView: "main" | "top5";
  rivalAutoBidNote: string | null;
  onSetLedSubView: (view: "main" | "top5") => void;
  onSold: () => void;
  onUnsold: () => void;
  onNext: () => void;
  onRaiseBid: (increment: number, teamId: string) => void;
}) {
  const nextBid = hasTeamBid ? bid + 5000 : player.basePrice;

  return (
    <div
      className="h-full rounded-xl border border-white/15 bg-[#0a0f1d] p-3 flex flex-col justify-between gap-2.5 select-none"
      style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
    >
      {/* Top Status Strip */}
      <div>
        <div className="flex items-center justify-between pb-2 border-b border-white/10">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-white">
              Operator Desk
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-300 uppercase">
            <span className="text-emerald-400 font-bold">SOLD {soldCount}</span> ·{" "}
            <span className="text-amber-300 font-bold">LEFT {remainingLots}</span>
          </div>
        </div>

        {/* LED Sub-View Toggle (only when LED tab is active) */}
        {activeScreen === "led" && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] border border-white/10 px-2.5 py-1.5">
            <span className="text-[10px] font-mono uppercase text-slate-400 font-bold">
              LED Screen:
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSetLedSubView("main")}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-colors ${
                  ledSubView === "main"
                    ? "bg-emerald-500 text-black"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                MAIN View
              </button>
              <button
                type="button"
                onClick={() => onSetLedSubView("top5")}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-colors ${
                  ledSubView === "top5"
                    ? "bg-amber-400 text-black"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                Top 5 Sold
              </button>
            </div>
          </div>
        )}

        {/* Active Player Mini-Card */}
        <div className="mt-2 rounded-lg border border-white/10 bg-[#101729] p-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={player.photoUrl}
              alt={player.name}
              className="w-9 h-10 rounded object-cover object-top border border-amber-400/40 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[9px] font-mono text-amber-300 font-bold uppercase truncate">
                #{player.serialNo} {player.role}
              </div>
              <div className="text-xs font-black text-white uppercase truncate">{player.name}</div>
              <div className="text-[10px] font-mono text-emerald-300">
                {formatPoints(bid)} · {hasTeamBid ? leadingTeam.code : "OPEN"}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[8px] font-mono uppercase text-slate-400 block">Timer</span>
            <span className="font-mono text-base font-black text-amber-300 tabular-nums">
              00:{String(timer).padStart(2, "0")}
            </span>
          </div>
        </div>
      </div>

      {/* Hammer Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={status !== "active" || !hasTeamBid}
          onClick={onSold}
          className={`min-h-11 rounded-lg border px-2 py-1.5 flex flex-col items-center justify-center transition-all ${
            status === "active" && hasTeamBid
              ? "bg-emerald-600/25 border-emerald-400/60 hover:bg-emerald-600/40 text-emerald-200 cursor-pointer"
              : "bg-white/5 border-white/10 text-slate-500 cursor-not-allowed"
          }`}
        >
          <span className="flex items-center gap-1 text-xs font-black uppercase">
            <CheckCircle className="h-3.5 w-3.5" /> SOLD
          </span>
          <span className="text-[9px] font-mono uppercase opacity-80">
            {hasTeamBid ? `Hammer to ${leadingTeam.code}` : "Place a bid first"}
          </span>
        </button>

        <button
          type="button"
          disabled={status !== "active"}
          onClick={onUnsold}
          className={`min-h-11 rounded-lg border px-2 py-1.5 flex flex-col items-center justify-center transition-all ${
            status === "active"
              ? "bg-red-600/20 border-red-400/50 hover:bg-red-600/35 text-red-200 cursor-pointer"
              : "bg-white/5 border-white/10 text-slate-500 cursor-not-allowed"
          }`}
        >
          <span className="flex items-center gap-1 text-xs font-black uppercase">
            <XCircle className="h-3.5 w-3.5" /> UNSOLD
          </span>
          <span className="text-[9px] font-mono uppercase opacity-80">Pass lot</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          className="col-span-2 min-h-10 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
        >
          <SkipForward className="h-3.5 w-3.5" />
          <span>Next Player</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Quick Bid Controls */}
      <div>
        <div className="flex items-center justify-between text-[9px] font-mono uppercase text-slate-400 mb-1.5">
          <span>Quick Bid (Simulate Paddle)</span>
          <span className="text-amber-300 font-bold">Next: {formatPoints(nextBid)}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {teams.map((t) => {
            const isLead = hasTeamBid && t.id === leadingTeam.id;
            const disabled = status !== "active" || isLead || t.maxBid < nextBid;
            const inc = t.code === "LUC" ? 10000 : 5000;
            return (
              <button
                key={t.id}
                type="button"
                disabled={disabled}
                onClick={() => onRaiseBid(inc, t.id)}
                className={`min-h-10 rounded-lg border px-1.5 py-1 text-center font-mono transition-all ${
                  disabled
                    ? "bg-white/[0.03] border-white/10 text-slate-500 cursor-not-allowed"
                    : "bg-white/[0.07] hover:bg-white/15 border-white/20 text-white cursor-pointer active:scale-95"
                }`}
              >
                <div className="text-[10px] font-black">
                  {isLead ? "LEADING" : `+${inc / 1000}k`}
                </div>
                <div className="text-[9px] text-amber-300 font-bold">{t.code}</div>
              </button>
            );
          })}
        </div>
        {rivalAutoBidNote && (
          <div className="mt-1.5 text-[10px] font-mono text-cyan-300 text-center animate-pulse">
            ⚡ {rivalAutoBidNote}
          </div>
        )}
      </div>

      {/* Teams & Purse (Clean names, no duplicated codes) */}
      <div className="rounded-lg border border-white/10 bg-[#0d1324] p-2 space-y-1.5">
        <div className="flex items-center justify-between text-[9px] font-mono uppercase text-slate-400">
          <span>Teams &amp; Purse</span>
          <span>{teams.length} Franchises</span>
        </div>
        {teams.map((t) => {
          const isLead = hasTeamBid && t.id === leadingTeam.id;
          return (
            <div
              key={t.id}
              className={`flex items-center justify-between gap-2 rounded px-2 py-1 border text-[10px] font-mono ${
                isLead
                  ? "bg-white/10 border-amber-400/50"
                  : "bg-black/30 border-white/5"
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <img src={t.logoSvg} alt={t.code} className="w-4 h-4 object-contain shrink-0" />
                <span className="font-bold text-white truncate">{t.name}</span>
              </div>
              <div className="text-right shrink-0 leading-tight">
                <div className="text-emerald-300 font-bold">{formatPoints(t.purse)}</div>
                <div className="text-[8px] text-slate-400">Max {formatShortPoints(t.maxBid)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
