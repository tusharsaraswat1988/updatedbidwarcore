import { Video } from "lucide-react";
import { ActualBidwarLogo } from "../auction-experience-simulator";
import {
  formatPoints,
  SIMULATOR_SPONSORS,
  TOURNAMENT_NAME,
  type DemoPlayer,
  type DemoTeam,
} from "./simulator-data";

export function SimulatorObsView({
  player,
  bid,
  leadingTeam,
  teams,
  hasTeamBid,
  status,
}: {
  player: DemoPlayer;
  bid: number;
  leadingTeam: DemoTeam;
  teams: DemoTeam[];
  hasTeamBid: boolean;
  status: "active" | "sold" | "unsold";
}) {
  return (
    <div
      className="relative w-full h-full min-h-[380px] rounded-xl overflow-hidden bg-black border border-amber-400/30 shadow-2xl flex flex-col justify-between select-none"
      style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
    >
      {/* Top HeaderFrame (0-96px equivalent in BroadcastStage.tsx) */}
      <div className="relative z-20 px-4 py-2 bg-gradient-to-r from-[#070b14] via-[#0e1526] to-[#070b14] border-b border-amber-400/40 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <ActualBidwarLogo className="h-5 w-auto object-contain" />
          <div className="h-4 w-px bg-white/20" />
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-300">
            {TOURNAMENT_NAME}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-white/5 border border-white/10 text-[9px] font-mono">
            <span className="text-slate-400">JERSEY SPONSOR:</span>
            <span className="text-white font-bold">DHAMMAWAT GEMS</span>
          </div>
          <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[9px] font-mono font-black uppercase tracking-wider flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
        </div>
      </div>

      {/* Camera Safe Area (96-880px equivalent — intentionally uncluttered) */}
      <div className="relative flex-1 bg-slate-950 flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(30,41,59,0.55)_0%,rgba(2,6,23,0.95)_75%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#ffffff0a_1px,transparent_1px)] [background-size:22px_22px]" />

        <div className="relative z-10 flex flex-col items-center text-center px-4">
          <div className="w-12 h-12 rounded-full bg-white/5 border border-white/15 flex items-center justify-center mb-2">
            <Video className="h-5 w-5 text-amber-400/80" />
          </div>
          <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-white/75 font-bold">
            OBS 1080p60 Camera Safe Zone
          </span>
          <span className="text-[10px] font-mono text-slate-400 mt-0.5">
            Your stage / auctioneer camera feed fills this transparent area
          </span>
        </div>
      </div>

      {/* Lower-Third (880-1040px equivalent: AuctionScene / SoldScene / UnsoldScene) */}
      <div className="relative z-20 shrink-0">
        <div className="bg-[#090d18]/95 border-t-2 border-amber-400 px-4 py-2.5 flex items-center justify-between gap-4">
          {/* Left: Player Identity + Non-truncating Stats */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="relative w-14 h-16 rounded-md border-2 border-amber-400 bg-black overflow-hidden shrink-0 shadow-lg">
              <img
                src={player.photoUrl}
                alt={player.name}
                className="w-full h-full object-cover object-top"
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[10px] font-mono font-bold uppercase tracking-wider">
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${
                    status === "sold"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : status === "unsold"
                      ? "bg-purple-500/20 text-purple-300"
                      : "bg-amber-400/20 text-amber-300"
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
                  {status === "sold" ? "LOT SOLD" : status === "unsold" ? "UNSOLD" : "ON THE BLOCK"}
                </span>
                <span className="text-slate-400">
                  {player.role} · {player.city}
                </span>
              </div>

              <div className="text-lg sm:text-xl font-black uppercase tracking-wide text-white leading-tight mt-0.5">
                {player.name}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono mt-0.5">
                <span className="text-cyan-300 font-bold">
                  {player.specs.matches} M
                  {player.specs.runs ? ` · ${player.specs.runs} R` : ""}
                  {player.specs.wickets ? ` · ${player.specs.wickets} W` : ""}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-300">{player.specs.speciality}</span>
                <span className="text-slate-500">·</span>
                <span className="text-amber-300 font-bold">
                  BASE {formatPoints(player.basePrice)}
                </span>
              </div>
            </div>
          </div>

          {/* Center: Readable Team Status Pills */}
          <div className="hidden xl:flex flex-col items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5">
              {teams.map((t) => {
                const isLead = hasTeamBid && t.id === leadingTeam.id;
                return (
                  <span
                    key={t.id}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                      isLead
                        ? "bg-white text-black border-white shadow"
                        : "bg-white/5 text-slate-300 border-white/10"
                    }`}
                  >
                    <img src={t.logoSvg} alt={t.code} className="w-3.5 h-3.5 object-contain" />
                    <span>{t.code}</span>
                  </span>
                );
              })}
            </div>
            {status === "sold" && (
              <span className="text-[10px] font-mono font-bold uppercase text-emerald-300">
                Sold to {leadingTeam.name}
              </span>
            )}
          </div>

          {/* Right: Current / Final Bid */}
          <div className="text-right shrink-0 pl-3 border-l border-white/10">
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 block font-bold">
              {status === "sold" ? "Final Sold Price" : hasTeamBid ? "Current Bid" : "Base Price"}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-none tabular-nums mt-0.5">
              {formatPoints(bid)}
            </div>
            <div className="flex items-center justify-end gap-1.5 text-[10px] font-mono text-amber-300 mt-1">
              {hasTeamBid ? (
                <>
                  <img src={leadingTeam.logoSvg} alt="" className="w-3.5 h-3.5 object-contain" />
                  <span className="font-bold">
                    {status === "sold" ? `Winner: ${leadingTeam.name}` : `Leading: ${leadingTeam.name}`}
                  </span>
                </>
              ) : (
                <span className="text-slate-400">Awaiting first bid</span>
              )}
            </div>
          </div>
        </div>

        {/* FooterBar: Clean Single-Line SponsorTicker (1040-1080px equivalent) */}
        <div className="bg-black px-4 py-1.5 border-t border-white/10 flex items-center justify-between gap-4 overflow-hidden">
          <div className="flex items-center gap-3 text-[10px] font-mono text-slate-300 whitespace-nowrap overflow-hidden">
            {SIMULATOR_SPONSORS.map((sp, idx) => (
              <span key={sp.name} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="text-slate-600">•</span>}
                <span className="text-white font-bold">{sp.name}</span>
                <span className="text-amber-400/90">({sp.tier})</span>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-amber-400 font-bold whitespace-nowrap shrink-0">
            <span>Powered by</span>
            <ActualBidwarLogo className="h-3.5 w-auto object-contain" />
          </div>
        </div>
      </div>
    </div>
  );
}
