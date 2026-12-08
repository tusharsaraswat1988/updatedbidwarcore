import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Gavel, ShieldCheck, Sparkles, Trophy, Users, Wallet } from "lucide-react";
import { ActualBidwarLogo } from "../auction-experience-simulator";
import {
  formatPoints,
  formatShortPoints,
  TOURNAMENT_NAME,
  type DemoPlayer,
  type DemoTeam,
  type SoldRecord,
} from "./simulator-data";

export function SimulatorTeamBidView({
  player,
  bid,
  leadingTeam,
  userTeam,
  teams,
  hasTeamBid,
  status,
  timer,
  soldRecords,
  onQuickBid,
}: {
  player: DemoPlayer;
  bid: number;
  leadingTeam: DemoTeam;
  userTeam: DemoTeam;
  teams: DemoTeam[];
  hasTeamBid: boolean;
  status: "active" | "sold" | "unsold";
  timer: number;
  soldRecords: SoldRecord[];
  onQuickBid: () => void;
}) {
  const [subTab, setSubTab] = useState<"bid" | "squad" | "rivals">("bid");
  const isLeading = hasTeamBid && leadingTeam.id === userTeam.id;
  const nextBidAmount = hasTeamBid ? bid + 5000 : player.basePrice;
  const canAfford = userTeam.maxBid >= nextBidAmount;
  const mySquad = soldRecords.filter((r) => r.teamCode === userTeam.code);

  return (
    <div className="h-full w-full flex items-center justify-center bg-[#09081b] rounded-xl border border-indigo-500/25 p-2 sm:p-3">
      {/* Mirrors artifacts/owner-app/src/screens/LiveBid.tsx (#1e1845 deep indigo surface + framer-motion transitions) */}
      <div
        className="relative w-full max-w-sm h-full rounded-2xl border border-[#4a4478] p-3 flex flex-col justify-between select-none shadow-2xl overflow-hidden"
        style={{
          background: `radial-gradient(ellipse at top left, ${userTeam.color}24 0%, transparent 55%), #1e1845`,
          fontFamily: "'Space Grotesk', system-ui, sans-serif",
        }}
      >
        {/* LiveBidHeader */}
        <div className="shrink-0">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div className="flex items-center gap-1.5">
              <ActualBidwarLogo className="h-4 w-auto object-contain" />
              <span className="text-[9px] font-mono text-amber-300 font-bold uppercase">
                {TOURNAMENT_NAME}
              </span>
            </div>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[9px] font-mono font-bold text-emerald-300 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              SYNCED
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-950/90 border border-emerald-400/40 p-0.5 flex items-center justify-center shrink-0">
                <img src={userTeam.logoSvg} alt={userTeam.code} className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">{userTeam.name}</div>
                <div className="text-[9px] font-mono text-emerald-300 font-bold uppercase">
                  Owner Console · Live
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSubTab("bid")}
                className={`px-2 py-1 rounded text-[9px] font-mono font-bold uppercase transition-colors cursor-pointer ${
                  subTab === "bid"
                    ? "bg-amber-400 text-black"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                Bid
              </button>
              <button
                type="button"
                onClick={() => setSubTab("squad")}
                className={`px-2 py-1 rounded text-[9px] font-mono font-bold uppercase transition-colors cursor-pointer ${
                  subTab === "squad"
                    ? "bg-amber-400 text-black"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                Squad ({mySquad.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab("rivals")}
                className={`px-2 py-1 rounded text-[9px] font-mono font-bold uppercase transition-colors cursor-pointer ${
                  subTab === "rivals"
                    ? "bg-amber-400 text-black"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                Rivals
              </button>
            </div>
          </div>

          {/* TimerBar */}
          <div className="mt-2.5 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-black/50 overflow-hidden">
              <motion.div
                className={`h-full rounded-full ${
                  status !== "active"
                    ? "bg-slate-600"
                    : timer <= 4
                    ? "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]"
                    : timer <= 7
                    ? "bg-amber-400"
                    : "bg-emerald-400"
                }`}
                animate={{
                  width: status === "active" ? `${Math.min(100, (timer / 15) * 100)}%` : "100%",
                }}
                transition={{ duration: 0.35, ease: "easeOut" }}
              />
            </div>
            <span
              className={`font-mono font-black text-xs tabular-nums ${
                status === "active" && timer <= 4 ? "text-red-400 animate-pulse" : "text-amber-300"
              }`}
            >
              {status === "active" ? `${timer}s` : "0s"}
            </span>
          </div>
        </div>

        {/* Center Content: Live Bid Card OR Squad OR Rivals */}
        {subTab === "squad" ? (
          <div className="flex-1 my-2.5 rounded-xl bg-[#2a2458]/80 border border-[#4a4478] p-3 overflow-y-auto space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-amber-300 font-bold">
              <span className="flex items-center gap-1">
                <Users className="h-3.5 w-3.5" /> {userTeam.name} Squad
              </span>
              <span>{mySquad.length} Players</span>
            </div>
            {mySquad.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-black/30 border border-white/10 px-2.5 py-2 text-xs"
              >
                <div>
                  <div className="font-bold text-white">{p.playerName}</div>
                  <div className="text-[10px] font-mono text-slate-300">{p.role}</div>
                </div>
                <div className="font-mono font-bold text-emerald-300">{formatPoints(p.price)}</div>
              </div>
            ))}
          </div>
        ) : subTab === "rivals" ? (
          <div className="flex-1 my-2.5 rounded-xl bg-[#2a2458]/80 border border-[#4a4478] p-3 overflow-y-auto space-y-2">
            <div className="text-[10px] font-mono uppercase text-amber-300 font-bold">
              Rival Purse Tracker (Live)
            </div>
            {teams.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-lg bg-black/30 border border-white/10 px-2.5 py-2"
              >
                <div className="flex items-center gap-2">
                  <img src={t.logoSvg} alt={t.code} className="w-5 h-5 object-contain" />
                  <div>
                    <div className="text-xs font-bold text-white">{t.name}</div>
                    <div className="text-[9px] font-mono text-slate-400">
                      Max Bid: {formatShortPoints(t.maxBid)}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono text-xs font-bold text-emerald-300">
                  {formatShortPoints(t.purse)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="relative flex-1 my-2.5 rounded-xl bg-[#2a2458] border border-[#4a4478] p-3 flex flex-col justify-between overflow-hidden">
            {/* Animated Outcome Overlay (matches LiveBid.tsx) */}
            <AnimatePresence>
              {status !== "active" && (
                <motion.div
                  key={`outcome-${status}-${player.id}`}
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ type: "spring", stiffness: 320, damping: 24 }}
                  className={`absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-4 backdrop-blur-sm ${
                    status === "sold" && isLeading
                      ? "bg-gradient-to-b from-emerald-950/95 via-[#052e23]/95 to-black/95 border-2 border-emerald-400"
                      : status === "sold"
                      ? "bg-gradient-to-b from-red-950/95 via-[#2a070f]/95 to-black/95 border-2 border-red-400"
                      : "bg-gradient-to-b from-purple-950/95 via-[#1d0b33]/95 to-black/95 border-2 border-purple-400"
                  } rounded-xl`}
                >
                  <motion.div
                    initial={{ scale: 0.5, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 400, damping: 16 }}
                    className={`w-11 h-11 rounded-full flex items-center justify-center mb-2 border-2 ${
                      status === "sold" && isLeading
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.55)]"
                        : status === "sold"
                        ? "bg-red-500/20 border-red-400 text-red-300"
                        : "bg-purple-500/20 border-purple-400 text-purple-300"
                    }`}
                  >
                    {status === "sold" && isLeading ? (
                      <Trophy className="h-5 w-5" />
                    ) : (
                      <Gavel className="h-5 w-5" />
                    )}
                  </motion.div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase ${
                      status === "sold" && isLeading
                        ? "bg-emerald-400 text-black"
                        : status === "sold"
                        ? "bg-red-500 text-white"
                        : "bg-purple-500 text-white"
                    }`}
                  >
                    {status === "sold" ? (isLeading ? "LOT WON!" : "LOT SOLD") : "UNSOLD"}
                  </span>
                  <div className="text-lg font-black uppercase text-white mt-2">
                    {status === "sold"
                      ? isLeading
                        ? "CONGRATULATIONS!"
                        : `SOLD TO ${leadingTeam.name}`
                      : player.name}
                  </div>
                  <div className="text-xs font-mono text-amber-300 mt-1">
                    {status === "sold"
                      ? `${player.name} · ${formatPoints(bid)}`
                      : "Returned to recall pool"}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              <motion.div
                key={player.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="flex items-start gap-3"
              >
                <img
                  src={player.photoUrl}
                  alt={player.name}
                  className="w-16 h-20 rounded-lg object-cover object-top border border-amber-400/50 shrink-0 bg-black"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-[9px] font-mono font-bold text-amber-300 inline-flex items-center gap-1">
                      <Sparkles className="h-2.5 w-2.5" /> #{player.serialNo} · {player.category}
                    </span>
                  </div>
                  <div className="text-base font-black uppercase text-white leading-tight mt-1 truncate">
                    {player.name}
                  </div>
                  <div className="text-[10px] font-mono text-indigo-200 uppercase">
                    {player.role} · {player.city}
                  </div>
                  <div className="text-[10px] font-mono text-cyan-300 mt-1">
                    {player.specs.matches} M
                    {player.specs.runs ? ` · ${player.specs.runs} R` : ""}
                    {player.specs.wickets ? ` · ${player.specs.wickets} W` : ""}
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* BidAmount with scale-pop flash on every bid */}
            <motion.div
              key={`${bid}-${leadingTeam.id}`}
              initial={{ scale: 0.96, borderColor: "rgba(245,158,11,0.75)" }}
              animate={{ scale: 1, borderColor: "rgba(255,255,255,0.12)" }}
              transition={{ duration: 0.3 }}
              className="rounded-xl bg-black/35 border p-2.5 text-center"
            >
              <span className="text-[9px] font-mono uppercase tracking-widest text-slate-300 block">
                {hasTeamBid ? "Current Bid" : "Opening Base"}
              </span>
              <div className="text-2xl font-black text-white tabular-nums mt-0.5">
                {formatPoints(bid)}
              </div>
              <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] font-mono">
                {hasTeamBid ? (
                  <span className={`font-bold ${isLeading ? "text-emerald-300" : "text-amber-300"}`}>
                    {isLeading ? "★ YOU ARE LEADING" : `Leading: ${leadingTeam.name}`}
                  </span>
                ) : (
                  <span className="text-slate-400">No bids yet</span>
                )}
              </div>
            </motion.div>

            {/* Purse Protection Strip (Unified PT.) */}
            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
              <div className="rounded-lg bg-black/30 border border-white/10 px-2.5 py-1.5">
                <span className="text-slate-400 flex items-center gap-1">
                  <Wallet className="h-3 w-3 text-emerald-400" /> Purse Left
                </span>
                <span className="text-xs font-bold text-white block mt-0.5">
                  {formatPoints(userTeam.purse)}
                </span>
              </div>
              <div className="rounded-lg bg-black/30 border border-white/10 px-2.5 py-1.5">
                <span className="text-slate-400 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-amber-400" /> Max Allowed
                </span>
                <span className="text-xs font-bold text-amber-300 block mt-0.5">
                  {formatPoints(userTeam.maxBid)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Primary Action Button */}
        <motion.button
          type="button"
          whileTap={status === "active" && !isLeading && canAfford ? { scale: 0.96 } : undefined}
          disabled={status !== "active" || isLeading || !canAfford}
          onClick={onQuickBid}
          className={`w-full min-h-11 rounded-xl font-extrabold text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all shrink-0 cursor-pointer ${
            status !== "active"
              ? "bg-slate-700/60 text-slate-400 cursor-not-allowed"
              : isLeading
              ? "bg-emerald-500/20 border-2 border-emerald-400 text-emerald-300 cursor-default"
              : !canAfford
              ? "bg-red-500/20 border border-red-400/40 text-red-300 cursor-not-allowed"
              : "bg-emerald-500 hover:bg-emerald-400 text-black shadow-lg shadow-emerald-500/25"
          }`}
        >
          <Gavel className="h-4 w-4" />
          {status !== "active"
            ? "Awaiting Next Lot"
            : isLeading
            ? "You Are Leading (Highest Bidder)"
            : !canAfford
            ? "Max Bid Limit Reached"
            : `Bid ${formatPoints(nextBidAmount)}`}
        </motion.button>
      </div>
    </div>
  );
}
