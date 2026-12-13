import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import { broadcastSpecLabel } from "@/lib/led-view/portrait-footer-stats";
import type { LedPlayer } from "@/lib/led-view/types";
import type { GlobalCricketPlayerProfile } from "@/lib/scoring-api";
import type { PlayerAuctionHistorySummary } from "@/components/player-auction-history";

export type SideSpecTile = {
  id: string;
  label: string;
  shortLabel: string;
  value: string;
};

export type SideCareerMetric = {
  id: string;
  label: string;
  value: string;
  highlight?: boolean;
};

export type SideHistoryRow = {
  id: string;
  teamName: string;
  teamColor: string | null;
  tournamentName: string;
  soldPriceLabel: string;
  isTop5: boolean;
};

const GENERIC_ROLE_VALUES = new Set(["player", "athlete", "member", "unknown", "none", "n/a"]);

export function cleanSideValue(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === "—" || trimmed === "-") return null;
  return trimmed;
}

/** Returns true only when roleRaw is a real sport role (never generic "Player"). */
export function resolveNonGenericRole(roleRaw: string | null | undefined): string | null {
  const cleaned = cleanSideValue(roleRaw);
  if (!cleaned) return null;
  if (GENERIC_ROLE_VALUES.has(cleaned.toLowerCase())) return null;
  return cleaned;
}

/**
 * Extracts clean, non-empty player specifications in broadcast priority order.
 * Never emits generic "Player" values or em-dash placeholders.
 */
export function resolveSidePlayerSpecs(player: LedPlayer): SideSpecTile[] {
  const tiles: SideSpecTile[] = [];
  const seen = new Set<string>();

  const pushTile = (id: string, label: string, rawValue: string | null | undefined) => {
    const val = cleanSideValue(rawValue);
    if (!val) return;
    const key = label.trim().toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tiles.push({
      id,
      label,
      shortLabel: broadcastSpecLabel(label),
      value: val,
    });
  };

  const role = resolveNonGenericRole(player.roleRaw);
  if (role) {
    pushTile("role", "Playing Role", role);
  }

  for (const spec of player.specs ?? []) {
    const rawLabel = spec.label?.trim();
    if (!rawLabel) continue;
    if (rawLabel.toLowerCase() === "role" && GENERIC_ROLE_VALUES.has(spec.value.trim().toLowerCase())) {
      continue;
    }
    pushTile(`spec-${rawLabel.toLowerCase()}`, rawLabel, spec.value);
  }

  if (typeof player.age === "number" && player.age > 0) {
    pushTile("age", "Age", `${player.age} Yrs`);
  }

  pushTile("city", "City", player.city);
  pushTile(
    "jersey",
    "Jersey #",
    player.jerseyNumber ? `#${player.jerseyNumber.replace(/^#/, "")}` : null,
  );
  pushTile("category", "Category", player.categoryName);

  return tiles;
}

/**
 * Maps authoritative GlobalCricketPlayerProfile career stats into broadcast metric tiles.
 * Returns null if no real match history exists (never fabricates statistics).
 */
export function resolveSideCareerMetrics(
  profile: GlobalCricketPlayerProfile | null | undefined,
): SideCareerMetric[] | null {
  const stats = profile?.careerStats as
    | (NonNullable<GlobalCricketPlayerProfile["careerStats"]> & {
        innings?: number;
        notOuts?: number;
        balls?: number;
        highestScore?: number | null;
        highestScoreNotOut?: boolean;
        fifties?: number;
        hundreds?: number;
        oversBowled?: number;
        runsConceded?: number;
        bestBowlingWickets?: number | null;
        bestBowlingRuns?: number | null;
      })
    | null
    | undefined;

  if (!stats || typeof stats.matches !== "number" || stats.matches <= 0) {
    return null;
  }

  const metrics: SideCareerMetric[] = [
    { id: "matches", label: "Matches", value: String(stats.matches), highlight: true },
    { id: "runs", label: "Runs", value: stats.runs.toLocaleString("en-IN"), highlight: true },
  ];

  // Batting Average
  let batAvg = stats.battingAverage;
  if (batAvg == null && typeof stats.innings === "number" && stats.innings > 0) {
    const dismissals = Math.max(0, stats.innings - (stats.notOuts ?? 0));
    if (dismissals > 0) {
      batAvg = stats.runs / dismissals;
    }
  }
  if (typeof batAvg === "number" && Number.isFinite(batAvg) && batAvg > 0) {
    metrics.push({ id: "bat-avg", label: "Bat Avg", value: batAvg.toFixed(1) });
  }

  // Strike Rate
  let sr = stats.strikeRate;
  if (sr == null && typeof stats.balls === "number" && stats.balls > 0) {
    sr = (stats.runs / stats.balls) * 100;
  }
  if (typeof sr === "number" && Number.isFinite(sr) && sr > 0) {
    metrics.push({ id: "sr", label: "Strike Rate", value: sr.toFixed(1) });
  }

  // Highest Score
  if (typeof stats.highestScore === "number" && stats.highestScore >= 0) {
    metrics.push({
      id: "hs",
      label: "High Score",
      value: `${stats.highestScore}${stats.highestScoreNotOut ? "*" : ""}`,
    });
  }

  // Wickets
  if (typeof stats.wickets === "number" && stats.wickets > 0) {
    metrics.push({
      id: "wickets",
      label: "Wickets",
      value: String(stats.wickets),
      highlight: true,
    });
  }

  // Economy
  if (typeof stats.economy === "number" && Number.isFinite(stats.economy) && stats.economy > 0) {
    metrics.push({ id: "econ", label: "Economy", value: stats.economy.toFixed(2) });
  }

  // Best Bowling
  if (
    typeof stats.bestBowlingWickets === "number" &&
    typeof stats.bestBowlingRuns === "number"
  ) {
    metrics.push({
      id: "best-bowl",
      label: "Best Bowl",
      value: `${stats.bestBowlingWickets}/${stats.bestBowlingRuns}`,
    });
  }

  if (typeof stats.hundreds === "number" && stats.hundreds > 0) {
    metrics.push({ id: "100s", label: "100s", value: String(stats.hundreds) });
  }
  if (typeof stats.fifties === "number" && stats.fifties > 0) {
    metrics.push({ id: "50s", label: "50s", value: String(stats.fifties) });
  }

  if (typeof profile?.manOfTheMatchCount === "number" && profile.manOfTheMatchCount > 0) {
    metrics.push({
      id: "mom",
      label: "POTM",
      value: String(profile.manOfTheMatchCount),
      highlight: true,
    });
  }

  return metrics.slice(0, 8);
}

/**
 * Formats prior auction records into team/tournament history rows.
 */
export function resolveSideAuctionHistoryRows(
  history: PlayerAuctionHistorySummary | null | undefined,
  fallbackAuctionUnit?: string | null,
): SideHistoryRow[] {
  const records = history?.records ?? [];
  if (records.length === 0) return [];

  return records.slice(0, 4).map((rec, idx) => {
    const unit = normalizeAuctionUnit(rec.auctionUnit ?? fallbackAuctionUnit);
    return {
      id: `${rec.tournamentId}-${idx}`,
      teamName: rec.buyingTeamName?.trim() || "Acquired",
      teamColor: rec.buyingTeamColor ?? null,
      tournamentName: rec.tournamentName?.trim() || "Past Tournament",
      soldPriceLabel: formatAuctionAmount(rec.soldPrice, unit),
      isTop5: Boolean(rec.isTop5),
    };
  });
}

/**
 * Parses player achievements into concise broadcast highlight lines (max 3).
 */
export function resolveSideHighlights(achievements: string | null | undefined): string[] {
  const raw = cleanSideValue(achievements);
  if (!raw) return [];
  return raw
    .split(/[\n;|•]+/)
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 3);
}
