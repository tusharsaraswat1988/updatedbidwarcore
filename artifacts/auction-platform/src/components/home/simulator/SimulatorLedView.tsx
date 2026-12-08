import { CheckCircle, XCircle, Trophy } from "lucide-react";
import { ActualBidwarLogo } from "../auction-experience-simulator";
import {
  formatPoints,
  formatShortPoints,
  SIMULATOR_SPONSORS,
  TOURNAMENT_NAME,
  type DemoPlayer,
  type DemoTeam,
  type SoldRecord,
} from "./simulator-data";
import type { BidLadderEntry } from "./useAuctionSimulatorEngine";

function formatClock(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function SimulatorLedView({
  player,
  bid,
  leadingTeam,
  teams,
  hasTeamBid,
  status,
  timer,
  remainingLots,
  totalLots,
  ledSubView,
  soldRecords,
  bidLadder,
}: {
  player: DemoPlayer;
  bid: number;
  leadingTeam: DemoTeam;
  teams: DemoTeam[];
  hasTeamBid: boolean;
  status: "active" | "sold" | "unsold";
  timer: number;
  remainingLots: number;
  totalLots: number;
  ledSubView: "main" | "top5";
  soldRecords: SoldRecord[];
  bidLadder: BidLadderEntry[];
}) {
  if (ledSubView === "top5") {
    const topPrice = soldRecords[0]?.price || 1;
    return (
      <div
        className="relative w-full h-full min-h-[380px] rounded-xl overflow-hidden bg-[#070b14] border border-amber-400/30 flex flex-col justify-between p-4 select-none"
        style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400 font-bold block">
              {TOURNAMENT_NAME}
            </span>
            <h3 className="text-xl font-black uppercase tracking-wide text-white flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-400" />
              <span>Top 5 Sold Players</span>
            </h3>
          </div>
          <ActualBidwarLogo className="h-6 w-auto object-contain" />
        </div>

        <div className="flex-1 flex flex-col justify-center gap-2.5 my-3">
          {soldRecords.slice(0, 5).map((item, idx) => {
            const pct = Math.max(20, Math.round((item.price / topPrice) * 100));
            return (
              <div
                key={item.id}
                className="relative rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 flex items-center justify-between gap-3 overflow-hidden"
              >
                <div
                  className="absolute inset-y-0 left-0 opacity-15 transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: item.teamColor }}
                />
                <div className="relative z-10 flex items-center gap-3 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 font-mono font-black text-xs flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </span>
                  {item.photoUrl && (
                    <img
                      src={item.photoUrl}
                      alt={item.playerName}
                      className="w-8 h-8 rounded object-cover object-top border border-white/15 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-black uppercase text-white truncate">
                      {item.playerName}
                    </div>
                    <div className="text-[10px] font-mono text-slate-300 uppercase">
                      {item.role} · <span style={{ color: item.teamColor }}>{item.teamName}</span>
                    </div>
                  </div>
                </div>
                <div className="relative z-10 text-right shrink-0">
                  <div className="text-base font-black text-amber-300 tabular-nums">
                    {formatPoints(item.price)}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 uppercase">{item.lotLabel}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-white/10 pt-2 flex items-center justify-between text-[10px] font-mono text-slate-400 uppercase">
          <span>Live Ledger Synced · Active lot excluded until sold</span>
          <span className="text-amber-400 font-bold">BidWar V1 LED Stage</span>
        </div>
      </div>
    );
  }

  const nextMin = hasTeamBid ? bid + 5000 : player.basePrice;
  const urgent = status === "active" && timer <= 5 && timer > 0;

  return (
    <div
      className="relative w-full h-full flex flex-col justify-between overflow-hidden rounded-xl border border-amber-400/25 bg-[#060911] text-white select-none"
      style={{ fontFamily: "'Barlow Condensed', 'Space Grotesk', system-ui, sans-serif" }}
    >
      {/* Mobile summary view for small viewports (preserves mobile chrome test contract) */}
      <div
        data-mobile-auction-preview=""
        className="md:hidden p-3 space-y-2.5 bg-[#070b14]"
        style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
            {TOURNAMENT_NAME}
          </span>
          <span className="text-[10px] font-mono text-emerald-400 font-bold">
            {status === "active" ? `LIVE · ${formatClock(timer)}` : status.toUpperCase()}
          </span>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-2.5">
          <img
            src={player.photoUrl}
            alt={player.name}
            className="w-14 h-16 rounded object-cover object-top border border-amber-400/40 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-mono text-amber-300 font-bold">{player.role}</div>
            <div className="text-base font-black uppercase truncate">{player.name}</div>
            <div className="text-lg font-black text-emerald-400 tabular-nums">{formatPoints(bid)}</div>
            <div className="text-[10px] font-mono text-slate-300">
              {hasTeamBid ? `Leading: ${leadingTeam.name}` : "Awaiting opening bid"}
            </div>
          </div>
        </div>
      </div>

      {/* Desktop V1 LED Stage (matches DisplayShell.tsx) */}
      <div className="hidden md:flex flex-col justify-between h-full min-h-0">
        {/* TopStrip */}
        <div className="flex items-center justify-between px-4 py-2 bg-[#0b101d] border-b border-amber-400/20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              TOURNAMENT
            </span>
            <span className="text-base font-extrabold uppercase tracking-wide text-white truncate">
              {TOURNAMENT_NAME}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <ActualBidwarLogo className="h-5 w-auto object-contain" />
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                status === "sold"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                  : status === "unsold"
                  ? "bg-purple-500/20 text-purple-300 border border-purple-400/40"
                  : "bg-red-500/20 text-red-300 border border-red-400/40"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              {status === "active"
                ? hasTeamBid
                  ? "LIVE · BIDDING OPEN"
                  : "LIVE · OPENING LOT"
                : status === "sold"
                ? `SOLD TO ${leadingTeam.code}`
                : "LOT UNSOLD"}
            </span>
          </div>

          <div className="text-right">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 block">
              PLAYERS REMAINING
            </span>
            <span className="text-base font-black font-mono text-amber-300">
              {remainingLots}/{totalLots}
            </span>
          </div>
        </div>

        {/* Main 3-Column Stage: PlayerPortrait (25%) | BidCenter (1fr) | TimerPanel + PurseBoard (28%) */}
        <div className="relative flex-1 grid grid-cols-[25%_1fr_28%] gap-3 p-3 min-h-0 overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.08)_0%,transparent_65%)]">
          {/* SOLD / UNSOLD Overlay */}
          {status !== "active" && (
            <div className="absolute inset-0 z-20 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div
                className={`rounded-2xl border-2 px-8 py-5 text-center shadow-2xl ${
                  status === "sold"
                    ? "bg-[#052e23]/95 border-emerald-400"
                    : "bg-[#230b38]/95 border-purple-400"
                }`}
              >
                <div className="flex justify-center mb-2">
                  {status === "sold" ? (
                    <CheckCircle className="h-10 w-10 text-emerald-400" />
                  ) : (
                    <XCircle className="h-10 w-10 text-purple-400" />
                  )}
                </div>
                <div className="text-xs font-mono uppercase tracking-[0.25em] text-amber-300 font-bold">
                  {status === "sold" ? "HAMMER DOWN · SOLD" : "LOT PASSED · UNSOLD"}
                </div>
                <div className="text-3xl font-black uppercase tracking-wide text-white mt-1">
                  {player.name}
                </div>
                {status === "sold" ? (
                  <div className="mt-2 flex items-center justify-center gap-2 text-lg font-extrabold text-emerald-300">
                    <img src={leadingTeam.logoSvg} alt="" className="w-6 h-6 object-contain" />
                    <span>
                      {leadingTeam.name} · {formatPoints(bid)}
                    </span>
                  </div>
                ) : (
                  <div className="mt-1 text-sm font-mono text-purple-200">
                    Returned to recall pool
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Left: PlayerPortrait */}
          <div className="flex flex-col justify-between rounded-xl border border-amber-400/35 bg-[#0c1220] p-2.5 min-h-0 overflow-hidden">
            <div className="relative flex-1 min-h-0 rounded-lg overflow-hidden bg-slate-900 border border-white/10">
              <img
                src={player.photoUrl}
                alt={player.name}
                className="w-full h-full object-cover object-top"
              />
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-amber-400 text-black font-mono font-black text-[10px]">
                #{player.serialNo}
              </span>
              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 border border-amber-400/40 text-amber-300 font-mono font-bold text-[9px] uppercase">
                {player.category}
              </span>
            </div>

            <div className="pt-2 shrink-0" style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
              <div className="text-[10px] font-mono text-amber-400 font-bold uppercase truncate">
                {player.role} · {player.city}
              </div>
              <div className="text-base font-black uppercase tracking-tight text-white leading-tight truncate">
                {player.name}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono text-slate-300">
                <div className="whitespace-nowrap">
                  <span className="text-slate-500">AGE:</span>{" "}
                  <span className="font-bold text-white">{player.age}</span>
                </div>
                <div className="whitespace-nowrap truncate">
                  <span className="text-slate-500">BAT:</span>{" "}
                  <span className="font-bold text-white">{player.batStyle.replace("Right-Hand ", "RHB ").replace("Left-Hand ", "LHB ")}</span>
                </div>
                <div className="col-span-2 truncate">
                  <span className="text-slate-500">BOWL:</span>{" "}
                  <span className="font-bold text-white">{player.bowlStyle || "—"}</span>
                </div>
              </div>
              <div className="mt-1.5 pt-1 border-t border-white/10 text-[10px] font-mono text-emerald-300 font-bold truncate">
                {player.specs.matches} M
                {player.specs.runs ? ` · ${player.specs.runs} R` : ""}
                {player.specs.wickets ? ` · ${player.specs.wickets} W` : ""}
                {player.specs.strikeRate ? ` · SR ${player.specs.strikeRate}` : ""}
              </div>
            </div>
          </div>

          {/* Center: BidCenter */}
          <div className="flex flex-col items-center justify-center text-center px-2 min-w-0">
            <span
              className="text-xs font-extrabold uppercase tracking-[0.16em] text-amber-400"
              style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
            >
              {hasTeamBid ? "Current Bid" : "Bid Starts At"}
            </span>

            <div className="text-5xl xl:text-6xl font-black tracking-tight text-white tabular-nums leading-none mt-1">
              {formatPoints(bid)}
            </div>

            {hasTeamBid ? (
              <div className="mt-4 flex flex-col items-center gap-2 max-w-full">
                <div
                  className="flex items-center gap-3 px-4 py-2 bg-white text-black rounded-r-md shadow-lg border-l-4 max-w-full"
                  style={{ borderLeftColor: leadingTeam.color }}
                >
                  <img src={leadingTeam.logoSvg} alt={leadingTeam.code} className="w-7 h-7 object-contain shrink-0" />
                  <div className="h-5 w-px bg-black/20 shrink-0" />
                  <span className="text-lg font-black uppercase tracking-wide truncate">
                    {leadingTeam.name}
                  </span>
                </div>
                <div
                  className="px-3 py-0.5 rounded text-[10px] font-mono font-black uppercase tracking-widest text-white flex items-center gap-1.5 shadow"
                  style={{ backgroundColor: leadingTeam.color }}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  Highest Bidder
                </div>
              </div>
            ) : (
              <div className="mt-4 px-4 py-2 rounded-lg border border-white/15 bg-white/5 text-xs font-mono uppercase tracking-wider text-slate-300">
                Waiting for first bid…
              </div>
            )}

            <div className="mt-3 text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Base Price: <span className="text-slate-200 font-bold">{formatPoints(player.basePrice)}</span>
            </div>
          </div>

          {/* Right: TimerPanel + TeamsPurseBoard */}
          <div
            className="flex flex-col justify-between gap-2 min-h-0"
            style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
          >
            <div className="text-right shrink-0">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-slate-300 block">
                Hammer Time
              </span>
              <div
                className={`font-mono text-3xl font-black leading-none tabular-nums mt-0.5 ${
                  status !== "active"
                    ? "text-slate-600"
                    : urgent
                    ? "text-red-400 animate-pulse"
                    : "text-amber-400"
                }`}
              >
                {status === "active" ? formatClock(timer) : "--:--"}
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${urgent ? "bg-red-500" : "bg-amber-400"}`}
                  style={{ width: status === "active" ? `${Math.min(100, (timer / 15) * 100)}%` : "0%" }}
                />
              </div>
            </div>

            {/* TeamsPurseBoard */}
            <div className="rounded-lg border border-white/10 bg-[#0b101d] p-2 space-y-1.5 flex-1 flex flex-col justify-center min-h-0">
              <div className="flex items-center justify-between text-[9px] font-mono uppercase text-slate-400 border-b border-white/10 pb-1">
                <span>Teams Purse &amp; Max Bid</span>
                <span>{teams.length} Teams</span>
              </div>
              {teams.map((t) => {
                const isLead = hasTeamBid && t.id === leadingTeam.id;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-1.5 rounded px-2 py-1 border text-[10px] font-mono ${
                      isLead
                        ? "bg-white/10 border-amber-400/50"
                        : "bg-black/30 border-white/5"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <img src={t.logoSvg} alt={t.code} className="w-4 h-4 object-contain shrink-0" />
                      <span className="font-bold text-white">{t.code}</span>
                      {isLead && (
                        <span className="px-1 rounded bg-red-500 text-[8px] font-black text-white">
                          HIGH
                        </span>
                      )}
                    </div>
                    <div className="text-right leading-tight shrink-0">
                      <div className="text-emerald-300 font-bold">{formatShortPoints(t.purse)}</div>
                      <div className="text-[8px] text-slate-400">MAX {formatShortPoints(t.maxBid)}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-right shrink-0">
              <span className="text-[9px] font-mono uppercase text-slate-300 block">Next Minimum</span>
              <span className="text-sm font-black font-mono text-amber-300">{formatPoints(nextMin)}</span>
              <span className="text-[9px] font-mono text-slate-400 block">Increment +5,000 PT.</span>
            </div>
          </div>
        </div>

        {/* BidLadder */}
        <div
          className="px-4 py-1.5 bg-[#090d18] border-t border-white/10 flex items-center gap-3 overflow-x-auto no-scrollbar shrink-0"
          style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
        >
          <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-slate-400 shrink-0">
            Bid Ladder
          </span>
          {bidLadder.length === 0 ? (
            <span className="text-[10px] font-mono text-slate-500">No bids placed on this lot yet</span>
          ) : (
            <div className="flex items-center gap-2">
              {bidLadder.map((entry, idx) => (
                <span
                  key={entry.id}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                    idx === 0
                      ? "bg-white/10 border-amber-400/50 text-white font-bold"
                      : "bg-black/40 border-white/10 text-slate-300"
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: entry.teamColor }}
                  />
                  <span>{entry.teamName}</span>
                  <span className="text-amber-300">{formatPoints(entry.amount)}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* ChyronStrip */}
        <div
          className="px-4 py-1.5 bg-black border-t border-amber-400/20 flex items-center gap-3 overflow-hidden shrink-0"
          style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
        >
          <span className="px-2 py-0.5 rounded bg-amber-400 text-black text-[9px] font-mono font-black uppercase shrink-0">
            Our Sponsors
          </span>
          <div className="flex items-center gap-4 text-[10px] font-mono text-slate-300 whitespace-nowrap overflow-hidden">
            {SIMULATOR_SPONSORS.map((sp) => (
              <span key={sp.name} className="inline-flex items-center gap-1.5">
                <span className="text-white font-bold">{sp.name}</span>
                <span className="text-amber-400/80 text-[9px]">({sp.tier})</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
