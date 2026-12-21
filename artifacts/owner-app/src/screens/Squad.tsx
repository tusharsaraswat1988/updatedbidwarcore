import { useEffect } from "react";
import { useListPlayers, getListPlayersQueryKey } from "@workspace/api-client-react";
import { resolveRetainedSpend } from "@workspace/api-base";
import { ChevronLeft, User, ShieldUser, X } from "lucide-react";
import { formatIndianRupee, formatShortIndianRupee, resolveAuctionUnit } from "@/lib/format";
import { useBranding } from "@/hooks/useBranding";
import { resolveHeaderBrandLogoUrl } from "@/lib/brand-assets";
import { TeamLogo } from "@/components/TeamLogo";

const BIDWAR_AMBER = "#F59E0B";

function playerAcquisitionAmount(player: {
  status?: string | null;
  soldPrice?: number | null;
  retainedPrice?: number | null;
  basePrice?: number | null;
}): number {
  if (player.status === "retained") {
    return resolveRetainedSpend({
      status: "retained",
      retainedPrice: player.retainedPrice,
      basePrice: player.basePrice,
    });
  }
  return player.soldPrice ?? 0;
}

interface Team {
  id: number;
  name: string;
  shortCode?: string | null;
  color?: string | null;
  logoUrl?: string | null;
  purse: number;
  purseUsed?: number;
}

interface TeamPurse {
  teamId: number;
  originalPurse?: number;
  boosterTotal?: number;
  effectiveCapacity?: number;
  purseRemaining: number;
  spendablePurse: number;
  playersBought?: number;
  purseUsed?: number;
  reservePurse?: number;
  futureReservePurse?: number;
  futureSlotsRequired?: number;
  maxAllowedBid?: number;
}

interface Props {
  tournamentId: number;
  teamId: number;
  team: Team;
  teamPurse: TeamPurse | null;
  auctionUnit?: string | null;
  onBack: () => void;
}

export function Squad({ tournamentId, teamId, team, teamPurse, auctionUnit, onBack }: Props) {
  const teamColor = team.color || "#F59E0B";
  const unit = resolveAuctionUnit(auctionUnit);
  const { poweredByText, brandName, logos, iconVersion } = useBranding();
  const brandLogoSrc = resolveHeaderBrandLogoUrl(logos, iconVersion);

  const { data: allPlayers, isLoading } = useListPlayers(tournamentId, {
    query: {
      queryKey: getListPlayersQueryKey(tournamentId),
      enabled: !!tournamentId,
    },
  });

  const myPlayers = (allPlayers ?? [])
    .filter(p => p.teamId === teamId && (p.status === "sold" || p.status === "retained"))
    .sort((a, b) => playerAcquisitionAmount(b) - playerAcquisitionAmount(a));

  const purseUsed = teamPurse?.purseUsed ?? team.purseUsed ?? 0;
  const capacity = teamPurse?.effectiveCapacity ?? team.purse;
  const boosterTotal = teamPurse?.boosterTotal ?? 0;
  const originalPurse = teamPurse?.originalPurse ?? team.purse;
  const currentReserve = teamPurse?.reservePurse ?? 0;
  const futureReserve = teamPurse?.futureReservePurse ?? currentReserve;
  const maxAllowedBid = teamPurse?.maxAllowedBid ?? Math.max(0, capacity - purseUsed);
  const count     = myPlayers.length;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onBack]);


  return (
    <div
      className="auction-surface h-full min-h-0 flex flex-col bg-transparent overflow-hidden safe-top safe-bottom select-none"
      style={{ background: `radial-gradient(ellipse at top, ${teamColor}10 0%, transparent 50%)` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Header */}
      <div className="border-b border-slate-400/15 flex-shrink-0 bg-[#0B1220]/90 backdrop-blur-md">
        <div className="flex items-center justify-center px-4 py-2 border-b border-slate-400/10">
          <img
            src={brandLogoSrc}
            alt={brandName}
            className="h-9 w-auto max-w-[min(260px,70vw)] object-contain object-center"
            decoding="async"
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <TeamLogo
              logoUrl={team.logoUrl}
              shortCode={team.shortCode}
              teamName={team.name}
              teamColor={teamColor}
              className="w-10 h-10 rounded-xl flex-shrink-0"
              textClassName="text-sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-display font-bold text-lg leading-none truncate text-slate-50">
                  {team.name}
                </p>
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#17233B] text-cyan-300 border border-cyan-500/25">
                  ROSTER
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">My Squad</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111A2E] hover:bg-[#17233B] border border-slate-400/20 text-slate-100 font-semibold text-xs transition-all active:scale-95 shrink-0 cursor-pointer"
            title="Close roster and return to live auction (ESC)"
          >
            <X className="w-4 h-4 text-slate-400" />
            <span>CLOSE</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[9px] font-mono bg-[#0B1220] rounded border border-slate-400/20 text-slate-400 ml-1">
              ESC
            </kbd>
          </button>
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 border-b border-slate-400/15 bg-[#111A2E]/90 flex-shrink-0">
        {[
          { label: "Players", value: String(count), colorClass: "text-slate-50" },
          { label: "Spent", value: formatShortIndianRupee(purseUsed, unit), colorClass: "text-emerald-400" },
          { label: "Max Bid", value: formatShortIndianRupee(maxAllowedBid, unit), colorClass: "text-cyan-300" },
        ].map(({ label, value, colorClass }) => (
          <div key={label} className="text-center py-3.5 border-r border-slate-400/15 last:border-r-0">
            <p className={`font-display font-bold text-2xl sm:text-3xl leading-none tabular-nums ${colorClass}`}>
              {value}
            </p>
            <p className="text-[11px] text-slate-400 uppercase tracking-wider mt-1.5 font-semibold">{label}</p>
          </div>
        ))}
      </div>

      <div className="px-4 py-3 border-b border-slate-400/15 flex-shrink-0 bg-[#0B1220]/60">
        <div className="rounded-xl border border-slate-400/15 bg-[#111A2E]/95 p-3 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Original</p>
            <p className="text-sm font-mono font-semibold mt-0.5 text-slate-200">{formatShortIndianRupee(originalPurse, unit)}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Boosters</p>
            <p className="text-sm font-mono font-semibold mt-0.5 text-amber-400">+{formatShortIndianRupee(boosterTotal, unit)}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Total Purse</p>
            <p className="text-sm font-mono font-semibold mt-0.5 text-cyan-300">{formatShortIndianRupee(capacity, unit)}</p>
          </div>
        </div>
        {(currentReserve > 0 || futureReserve > 0) && (
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg border border-slate-400/10 bg-[#111A2E]/80 px-2.5 py-1.5">
              <p className="text-[9px] text-slate-400 uppercase tracking-wider font-semibold">Current Reserve</p>
              <p className="text-xs font-mono font-semibold text-amber-200 mt-0.5">{formatShortIndianRupee(currentReserve, unit)}</p>
            </div>
            <div className="rounded-lg border border-slate-400/10 bg-[#111A2E]/80 px-2.5 py-1.5">
              <p className="text-[9px] text-slate-400 uppercase tracking-wider font-semibold">Reserved After Next Purchase</p>
              <p className="text-xs font-mono font-semibold text-amber-300 mt-0.5">{formatShortIndianRupee(futureReserve, unit)}</p>
            </div>
          </div>
        )}
      </div>

      {/* Player list — scrolls inside fixed header/footer when squad grows */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y bg-[#0B1220]/50">
        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <div className="w-8 h-8 border-2 border-slate-600 border-t-cyan-400 rounded-full animate-spin" />
          </div>
        ) : myPlayers.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400 px-8 text-center">
            <User className="w-14 h-14 mb-3 opacity-25" />
            <p className="text-base font-semibold text-slate-200">No players yet</p>
            <p className="text-xs text-slate-400 mt-1">Players you win will appear here</p>
          </div>
        ) : (
          <ul className="p-3 sm:p-4 space-y-2 max-w-4xl mx-auto">
            {myPlayers.map((player, idx) => (
              <li
                key={player.id}
                className="squad-player-row flex items-center gap-3.5 px-3.5 py-3 rounded-xl border border-slate-400/15 bg-[#111A2E]/95 transition-colors"
              >
                {/* Rank */}
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 tabular-nums bg-[#17233B] text-cyan-300 border border-slate-400/15">
                  {idx + 1}
                </div>

                {/* Photo placeholder or initial */}
                <div className="w-11 h-12 rounded-xl bg-[#17233B] border border-slate-400/20 flex-shrink-0 overflow-hidden flex items-center justify-center">
                  {(player as { photoUrl?: string | null }).photoUrl ? (
                    <img
                      src={(player as { photoUrl?: string | null }).photoUrl!}
                      alt={player.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-display font-bold text-base text-slate-400">
                      {player.name?.charAt(0) || "?"}
                    </span>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-base font-bold text-slate-50 uppercase truncate leading-tight">{player.name}</p>
                  <p className="text-xs text-slate-400 capitalize mt-0.5 flex items-center gap-2">
                    {player.role || "Player"}
                    {player.status === "retained" && (
                      <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wide bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">
                        Retained
                      </span>
                    )}
                  </p>
                </div>

                {/* Price */}
                {playerAcquisitionAmount(player) > 0 && (
                  <div className="text-right flex-shrink-0">
                    <p className="text-base font-mono font-bold text-emerald-400">
                      {formatIndianRupee(playerAcquisitionAmount(player), unit)}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="p-3 bg-[#0B1220]/95 border-t border-slate-400/15 flex items-center justify-between gap-3 shrink-0">
        <p className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
          {count} Players in Roster
        </p>
        <button
          type="button"
          onClick={onBack}
          className="py-2 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs transition-all active:scale-[0.98] flex items-center gap-2 cursor-pointer"
        >
          <span>Return to Auction</span>
        </button>
      </div>
    </div>
  );
}
