import { motion } from "framer-motion";
import { CheckCircle2, Clock, Trophy, XCircle } from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { formatIndianRupee, resolveAuctionUnit } from "@/lib/format";

export type AuctionOutcomeType = "sold" | "unsold" | "deferred";

export interface AuctionOutcomeCardProps {
  outcomeType: AuctionOutcomeType;
  playerName: string;
  playerRole?: string | null;
  photoUrl?: string | null;
  winningTeamName?: string | null;
  winningTeamColor?: string | null;
  wonByThisTeam?: boolean;
  soldAmount?: number | null;
  unit: ReturnType<typeof resolveAuctionUnit>;
  teamColor: string;
  compact?: boolean;
}

const OUTCOME_THEME: Record<
  AuctionOutcomeType,
  {
    label: string;
    subline: string;
    borderClass: string;
    badgeClass: string;
    textClass: string;
    accentHex: string;
  }
> = {
  sold: {
    label: "SOLD",
    subline: "Lot concluded",
    borderClass: "border-emerald-500/35",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
    textClass: "text-emerald-400",
    accentHex: "#10B981",
  },
  unsold: {
    label: "UNSOLD",
    subline: "Moved to unsold pool",
    borderClass: "border-red-500/35",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/35",
    textClass: "text-red-400",
    accentHex: "#EF4444",
  },
  deferred: {
    label: "DEFERRED",
    subline: "Moved to deferred queue",
    borderClass: "border-amber-500/35",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
    textClass: "text-amber-400",
    accentHex: "#F59E0B",
  },
};

/**
 * Shared auction result card for Sold, Unsold, and Deferred outcomes.
 * Rendered inside the right-side action container (and stacked mobile stage)
 * without full-screen or half-screen black overlays.
 */
export function AuctionOutcomeCard({
  outcomeType,
  playerName,
  playerRole,
  photoUrl,
  winningTeamName,
  winningTeamColor,
  wonByThisTeam = false,
  soldAmount,
  unit,
  teamColor,
  compact = false,
}: AuctionOutcomeCardProps) {
  const theme = OUTCOME_THEME[outcomeType];
  const isSold = outcomeType === "sold";
  const isUnsold = outcomeType === "unsold";
  const isDeferred = outcomeType === "deferred";

  const avatarAccent = isSold
    ? wonByThisTeam
      ? teamColor
      : "#10B981"
    : theme.accentHex;

  const badgeLabel = isSold && wonByThisTeam ? "WON BY YOU" : theme.label;

  return (
    <motion.div
      key={`outcome-${outcomeType}-${playerName}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className={`rounded-2xl border bg-[#111A2E]/95 ${theme.borderClass} ${
        compact ? "p-3.5" : "p-4"
      } shadow-lg relative overflow-hidden`}
    >
      {/* Subtle top status accent bar */}
      <div
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ backgroundColor: avatarAccent }}
      />

      <div className="flex items-center gap-3.5">
        <PlayerAvatar
          name={playerName}
          photoUrl={photoUrl}
          accentColor={avatarAccent}
          grayscale={isUnsold}
          className={`${compact ? "w-14 h-16" : "w-16 h-20"} rounded-xl shrink-0 border border-white/10`}
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${theme.badgeClass}`}
            >
              {isSold && wonByThisTeam && <Trophy className="w-3 h-3" />}
              {isSold && !wonByThisTeam && <CheckCircle2 className="w-3 h-3" />}
              {isUnsold && <XCircle className="w-3 h-3" />}
              {isDeferred && <Clock className="w-3 h-3" />}
              {badgeLabel}
            </span>
            {playerRole ? (
              <span className="text-[11px] font-medium text-slate-400 truncate">
                {playerRole}
              </span>
            ) : null}
          </div>

          <h3
            className={`font-display font-bold uppercase tracking-wide text-slate-50 truncate mt-1 ${
              compact ? "text-lg" : "text-xl"
            }`}
          >
            {playerName}
          </h3>

          {isSold ? (
            <div className="mt-1 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 min-w-0">
                {winningTeamColor ? (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: winningTeamColor }}
                  />
                ) : null}
                <span className="text-xs font-medium text-slate-300 truncate">
                  {wonByThisTeam
                    ? "Acquired by your squad"
                    : winningTeamName
                      ? `Sold to ${winningTeamName}`
                      : "Sold"}
                </span>
              </div>
              {soldAmount != null ? (
                <span className="font-display font-bold text-base sm:text-lg text-emerald-400 tabular-nums shrink-0">
                  {formatIndianRupee(soldAmount, unit)}
                </span>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-slate-400 mt-1">{theme.subline}</p>
          )}
        </div>
      </div>
    </motion.div>
  );
}
