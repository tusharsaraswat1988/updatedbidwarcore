import { formatIndianRupee, type AuctionUnit } from "@/lib/format";

export type PlayerAuctionDisplayInput = {
  status?: string | null;
  soldPrice?: number | null;
  retainedPrice?: number | null;
  teamId?: number | null;
};

export type PlayerTeamInfo =
  | {
      name: string;
      color?: string | null;
    }
  | null
  | undefined;

export type PlayerAuctionDisplay = {
  amountLabel: "Sold" | "Retained";
  amountText: string;
  amountToneClass: string;
  hasAmount: boolean;
  teamName: string;
  teamColor?: string;
  hasAssignedTeam: boolean;
};

/**
 * Derive status-safe Sold/Retained price and Team display values for player cards.
 * Stale soldPrice, retainedPrice, or teamId values on non-sold/non-retained players
 * (e.g. available, unsold, withdrawn) are never surfaced as active acquisition data.
 */
export function resolvePlayerAuctionDisplay(
  player: PlayerAuctionDisplayInput,
  team: PlayerTeamInfo,
  unit: AuctionUnit = "points",
): PlayerAuctionDisplay {
  if (player.status === "sold") {
    const validPrice =
      typeof player.soldPrice === "number" && Number.isFinite(player.soldPrice) && player.soldPrice > 0
        ? player.soldPrice
        : null;
    return {
      amountLabel: "Sold",
      amountText: validPrice != null ? formatIndianRupee(validPrice, unit) : "—",
      amountToneClass: validPrice != null ? "text-emerald-700 font-bold" : "text-muted-foreground",
      hasAmount: validPrice != null,
      teamName: team?.name || "Unassigned",
      teamColor: team?.color || undefined,
      hasAssignedTeam: Boolean(team?.name),
    };
  }

  if (player.status === "retained") {
    const validPrice =
      typeof player.retainedPrice === "number" && Number.isFinite(player.retainedPrice) && player.retainedPrice > 0
        ? player.retainedPrice
        : null;
    return {
      amountLabel: "Retained",
      amountText: validPrice != null ? formatIndianRupee(validPrice, unit) : "—",
      amountToneClass: validPrice != null ? "text-purple-700 font-bold" : "text-muted-foreground",
      hasAmount: validPrice != null,
      teamName: team?.name || "Unassigned",
      teamColor: team?.color || undefined,
      hasAssignedTeam: Boolean(team?.name),
    };
  }

  return {
    amountLabel: "Sold",
    amountText: "—",
    amountToneClass: "text-muted-foreground",
    hasAmount: false,
    teamName: "Unassigned",
    teamColor: undefined,
    hasAssignedTeam: false,
  };
}
