import { useEffect } from "react";
import { useListPlayers, getListPlayersQueryKey } from "@workspace/api-client-react";
import { resolveRetainedSpend } from "@workspace/api-base";
import { ChevronLeft, User, ShieldUser, X } from "lucide-react";
import { formatIndianRupee, formatShortIndianRupee } from "@/lib/format";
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
  onBack: () => void;
}

export function Squad({ tournamentId, teamId, team, teamPurse, onBack }: Props) {
  const teamColor = team.color || "#F59E0B";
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
  const reserve = teamPurse?.futureReservePurse ?? teamPurse?.reservePurse ?? 0;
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
      <div className="border-b border-[#4a4478] flex-shrink-0">
        <div className="flex items-center justify-center px-4 py-2.5 bg-[#18123a] border-b border-[#4a4478]/70">
          <img
            src={brandLogoSrc}
            alt={brandName}
            className="h-10 w-auto max-w-[min(280px,70vw)] object-contain object-center"
            decoding="async"
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-3 bg-[#18123a] border-b border-[#4a4478]">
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
                <p className="font-display font-bold text-lg leading-none truncate" style={{ color: teamColor }}>
                  {team.name}
                </p>
                <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#4a4478] text-[#a8a0c4]">
                  ROSTER
                </span>
              </div>
              <p className="text-xs text-[#a8a0c4] mt-0.5">My Squad</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/35 border-2 border-red-500/50 text-red-200 font-black text-xs transition-all active:scale-95 shrink-0 shadow-lg cursor-pointer"
            title="Close roster and return to live auction (ESC)"
          >
            <X className="w-4 h-4 text-red-300 stroke-[3]" />
            <span>CLOSE</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[9px] font-mono bg-black/60 rounded border border-red-500/40 text-red-200 ml-1">
              ESC
            </kbd>
          </button>
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 border-b border-[#4a4478] flex-shrink-0">
        {[
          { label: "Players", value: String(count) },
          { label: "Spent",   value: formatShortIndianRupee(purseUsed) },
          { label: "Max Bid", value: formatShortIndianRupee(maxAllowedBid) },
        ].map(({ label, value }) => (
          <div key={label} className="text-center py-4 border-r border-[#4a4478] last:border-r-0">
            <p
              className="font-display font-black text-3xl leading-none"
              style={{ color: teamColor }}
            >
              {value}
            </p>
            <p className="text-xs text-[#6b6490] uppercase tracking-wider mt-1.5">{label}</p>
          </div>
        ))}
      </div>

      <div className="px-4 py-3 border-b border-[#4a4478] flex-shrink-0">
        <div className="rounded-xl border border-[#4a4478] bg-[#2a2458] p-4 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-[10px] text-[#6b6490] uppercase tracking-wider">Original</p>
            <p className="text-sm font-mono font-semibold mt-1" style={{ color: teamColor }}>{formatShortIndianRupee(originalPurse)}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#6b6490] uppercase tracking-wider">Boosters</p>
            <p className="text-sm font-mono font-semibold mt-1" style={{ color: BIDWAR_AMBER }}>+{formatShortIndianRupee(boosterTotal)}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#6b6490] uppercase tracking-wider">Total Purse</p>
            <p className="text-sm font-mono font-semibold mt-1" style={{ color: teamColor }}>{formatShortIndianRupee(capacity)}</p>
          </div>
        </div>
        {reserve > 0 && (
          <p className="text-[10px] text-[#a8a0c4] mt-2 text-center">
            {formatShortIndianRupee(reserve)} reserved after next purchase · {formatShortIndianRupee(maxAllowedBid)} max bid
          </p>
        )}
      </div>

      {/* Player list — scrolls inside fixed header/footer when squad grows */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y">
        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <div
              className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin"
              style={{ borderColor: `${teamColor}40`, borderTopColor: teamColor }}
            />
          </div>
        ) : myPlayers.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-[#6b6490] px-8 text-center">
            <User className="w-16 h-16 mb-4 opacity-20" />
            <p className="text-lg font-semibold">No players yet</p>
            <p className="text-sm text-[#3d3670] mt-1">Players you win will appear here</p>
          </div>
        ) : (
          <ul className="py-2">
            {myPlayers.map((player, idx) => (
              <li
                key={player.id}
                className="squad-player-row flex items-center gap-4 px-5 py-4 border-b border-[#2a2458] active:bg-[#2a2458] transition-colors"
              >
                {/* Rank */}
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-base font-black flex-shrink-0 tabular-nums"
                  style={{ backgroundColor: `${teamColor}20`, color: teamColor }}
                >
                  {idx + 1}
                </div>

                {/* Photo placeholder or initial */}
                <div className="w-12 h-14 rounded-xl bg-[#4a4478] border border-[#3d3670] flex-shrink-0 overflow-hidden flex items-center justify-center">
                  {(player as { photoUrl?: string | null }).photoUrl ? (
                    <img
                      src={(player as { photoUrl?: string | null }).photoUrl!}
                      alt={player.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-display font-black text-lg text-[#6b6490]">
                      {player.name?.charAt(0) || "?"}
                    </span>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-lg font-bold text-white uppercase truncate leading-tight">{player.name}</p>
                  <p className="text-sm text-[#a8a0c4] capitalize mt-0.5 flex items-center gap-2">
                    {player.role || "Player"}
                    {player.status === "retained" && (
                      <span className="text-xs font-bold text-amber-400 uppercase tracking-wide bg-amber-400/10 px-2 py-0.5 rounded-full border border-amber-400/30">
                        Retained
                      </span>
                    )}
                  </p>
                </div>

                {/* Price */}
                {playerAcquisitionAmount(player) > 0 && (
                  <div className="text-right flex-shrink-0">
                    <p className="text-lg font-black" style={{ color: teamColor }}>
                      {formatIndianRupee(playerAcquisitionAmount(player))}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="p-3 bg-[#161036] border-t border-[#4a4478] flex items-center justify-between gap-3 shrink-0">
        <p className="text-[11px] text-[#a8a0c4] uppercase tracking-wider font-semibold">
          {count} Players in Roster
        </p>
        <button
          type="button"
          onClick={onBack}
          className="py-2 px-4 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 font-bold text-xs transition-all active:scale-[0.98] flex items-center gap-2 cursor-pointer shadow-md"
        >
          <X className="w-4 h-4 text-red-400 stroke-[2.5]" />
          <span>Close & Return to Auction</span>
        </button>
      </div>
    </div>
  );
}
