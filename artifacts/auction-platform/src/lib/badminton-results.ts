/**
 * Results & Standings — read-only helpers.
 * Consumes completed matches / fixtures. Never edits scoring.
 */

import type { BadmintonMatchState, PairStandingsMatchInput, BadmintonRulesProfile, StandingsMatchRecord } from "@workspace/badminton-core";
import {
  buildPairStandingsFromMatches,
  comparePairStandings,
  isTerminalScoringMatchStatus,
  calculateUniversalStandings,
} from "@workspace/badminton-core";
import { matchDisplayLabel } from "@/lib/badminton-control-center";

export type ResultsMatch = {
  id: number;
  status: string;
  scheduledAt?: string | null;
  completedAt?: string | null;
  roundName?: string | null;
  resultSummary?: string | null;
  fixtureId?: number | null;
  detail: Record<string, unknown> | null;
  state: BadmintonMatchState | null;
};

export type ResultsCategory = {
  id: number;
  name: string;
  code?: string | null;
  matchType?: string;
  drawType?: string;
  phase?: string;
  sortOrder?: number;
  rulesProfileId?: number | null;
  rulesSnapshotJson?: unknown;
};

export type ResultsFixture = {
  id: number;
  categoryId: number;
  drawId: number;
  slotNumber?: number | null;
  registrationAId?: number | null;
  registrationBId?: number | null;
  winnerAdvancesTo?: number | null;
  loserAdvancesTo?: number | null;
  scoringMatchId?: number | null;
  courtId?: number | null;
  scheduledAt?: string | null;
  status: string;
  winnerRegistrationId?: number | null;
  resultSummary?: string | null;
};

export type ResultsCollection = {
  id: number;
  categoryId: number;
  roundName: string;
  roundNumber?: number | null;
  totalRounds?: number | null;
  drawKind?: string;
  status?: string;
};

export type ChampionInfo = {
  categoryId: number;
  categoryName: string;
  winnerLabel: string;
  /** Auction franchise when present on the winning side. */
  winnerTeamName?: string | null;
  winnerTeamLogoUrl?: string | null;
  winnerTeamColor?: string | null;
  roundLabel: string;
  gamesWonLine: string;
  gameScoreLines: string[];
  matchId: number;
  outcomeLabel: string;
};

export type CategoryResultsBlock = {
  category: ResultsCategory;
  champion: ChampionInfo | null;
  live: ResultsMatch[];
  upcoming: ResultsMatch[];
  upcomingFixtures: ResultsFixture[];
  completed: ResultsMatch[];
  remainingCount: number;
  collections: ResultsCollection[];
  fixtures: ResultsFixture[];
  hasProgressionLinks: boolean;
};

function categoryIdOf(m: ResultsMatch): number | null {
  const id = m.detail?.categoryId;
  return typeof id === "number" ? id : null;
}

function roundLabelOf(m: ResultsMatch): string {
  const fromDetail = m.detail?.roundName;
  if (typeof fromDetail === "string" && fromDetail.trim()) return fromDetail.trim();
  if (typeof m.roundName === "string" && m.roundName.trim()) return m.roundName.trim();
  return "";
}

/** Match has reached a terminal (finished) state — includes walkover, retired, DQ, abandoned. */
export function isCompletedMatch(m: ResultsMatch): boolean {
  return (
    isTerminalScoringMatchStatus(m.status) ||
    isTerminalScoringMatchStatus(m.state?.matchStatus ?? null)
  );
}

/** Alias — same as isCompletedMatch for finished/terminal matches. */
export function isFinishedMatch(m: ResultsMatch): boolean {
  return isCompletedMatch(m);
}

export function isLiveMatch(m: ResultsMatch): boolean {
  return m.status === "live";
}

export function isUpcomingMatch(m: ResultsMatch): boolean {
  return m.status === "scheduled";
}

export function completedAtMs(m: ResultsMatch): number {
  const raw =
    m.completedAt ||
    m.state?.endedAt ||
    m.scheduledAt ||
    null;
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function scheduledMs(m: ResultsMatch): number {
  if (!m.scheduledAt) return Number.MAX_SAFE_INTEGER;
  const t = new Date(m.scheduledAt).getTime();
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

function isSameLocalDay(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function winnerLabel(m: ResultsMatch): string | null {
  const side = m.state?.winnerSide;
  if (!side || !m.state) return null;
  const info = side === "left" ? m.state.leftSide : m.state.rightSide;
  return info.label?.trim() || info.shortLabel?.trim() || null;
}

export function loserLabel(m: ResultsMatch): string | null {
  const side = m.state?.winnerSide;
  if (!side || !m.state) return null;
  const info = side === "left" ? m.state.rightSide : m.state.leftSide;
  return info.label?.trim() || info.shortLabel?.trim() || null;
}

/**
 * Side scores for list / board UI.
 * Walkover / early terminal outcomes store margin in `assignedMarginPoints`
 * (not leftScore/rightScore), so map that onto the winner for display.
 */
export function displayMatchSideScores(
  state:
    | Pick<
        Partial<BadmintonMatchState>,
        "games" | "leftScore" | "rightScore" | "matchStatus" | "winnerSide" | "assignedMarginPoints"
      >
    | null
    | undefined,
): { left: number; right: number; fromAssignedMargin: boolean } {
  if (!state) return { left: 0, right: 0, fromAssignedMargin: false };

  const hasScoredGame = (state.games ?? []).some(
    (g) => g.phase === "completed" || Boolean(g.winner),
  );
  if (hasScoredGame) {
    return {
      left: state.leftScore ?? 0,
      right: state.rightScore ?? 0,
      fromAssignedMargin: false,
    };
  }

  const status = state.matchStatus;
  const isTerminal =
    status === "walkover" ||
    status === "retired" ||
    status === "disqualified" ||
    status === "abandoned" ||
    status === "completed";
  const margin = state.assignedMarginPoints;
  if (
    isTerminal &&
    state.winnerSide &&
    margin != null &&
    Number.isInteger(margin) &&
    margin > 0
  ) {
    return {
      left: state.winnerSide === "left" ? margin : 0,
      right: state.winnerSide === "right" ? margin : 0,
      fromAssignedMargin: true,
    };
  }

  return {
    left: state.leftScore ?? 0,
    right: state.rightScore ?? 0,
    fromAssignedMargin: false,
  };
}

/**
 * Net rally-point difference for the match winner across completed games
 * (sum of winnerScore − loserScore per game). Positive = winner scored more.
 * Falls back to director-assigned margin when no games were completed.
 */
export function winnerPointDifference(m: ResultsMatch): number | null {
  if (!m.state?.winnerSide) return null;
  const side = m.state.winnerSide;
  let total = 0;
  let counted = 0;
  for (const g of m.state.games) {
    if (g.phase !== "completed" && !g.winner) continue;
    const won = side === "left" ? g.leftScore : g.rightScore;
    const lost = side === "left" ? g.rightScore : g.leftScore;
    total += won - lost;
    counted += 1;
  }
  if (counted > 0) return total;
  const assigned = m.state.assignedMarginPoints;
  if (assigned != null && Number.isInteger(assigned) && assigned > 0) return assigned;
  return null;
}

export function formatPointDifference(diff: number | null | undefined): string {
  if (diff == null || !Number.isFinite(diff)) return "—";
  if (diff > 0) return `+${diff}`;
  return String(diff);
}

export function winnerTeamFields(m: ResultsMatch): {
  teamName: string | null;
  teamLogoUrl: string | null;
  teamColor: string | null;
} {
  const side = m.state?.winnerSide;
  if (!side || !m.state) {
    return { teamName: null, teamLogoUrl: null, teamColor: null };
  }
  const info = side === "left" ? m.state.leftSide : m.state.rightSide;
  const teamName =
    info.franchiseName?.trim() ||
    info.teamName?.trim() ||
    null;
  const teamLogoUrl =
    info.franchiseLogoUrl?.trim() ||
    info.teamLogoUrl?.trim() ||
    null;
  return {
    teamName,
    teamLogoUrl,
    teamColor: info.teamColor?.trim() || null,
  };
}

export function gamesWonLine(m: ResultsMatch): string {
  if (!m.state) return "—";
  return `${m.state.gamesLeft}–${m.state.gamesRight}`;
}

export function winnerGamesWonLine(m: ResultsMatch): string {
  if (!m.state) return "—";
  if (m.state.winnerSide === "right") {
    return `${m.state.gamesRight}–${m.state.gamesLeft}`;
  }
  return `${m.state.gamesLeft}–${m.state.gamesRight}`;
}

export function gameScoreLines(m: ResultsMatch): string[] {
  if (!m.state?.games?.length) return [];
  return m.state.games
    .filter((g) => g.phase === "completed" || g.winner)
    .map((g) => `${g.leftScore}–${g.rightScore}`);
}

export function winnerGameScores(m: ResultsMatch): string[] {
  if (!m.state?.games?.length) return [];
  const w = m.state.winnerSide;
  return m.state.games
    .filter((g) => g.phase === "completed" || g.winner)
    .map((g) => (w === "right" ? `${g.rightScore}–${g.leftScore}` : `${g.leftScore}–${g.rightScore}`));
}

/** True when at least one game was actually scored (not walkover 0–0). */
export function hasScoredGames(m: ResultsMatch): boolean {
  return gameScoreLines(m).length > 0;
}

/**
 * Games line for boards/results UI — null when there are no real game scores
 * so unplayed / walkover rows never show a fake `0–0`.
 */
export function gamesWonDisplayLine(m: ResultsMatch): string | null {
  if (!hasScoredGames(m)) return null;
  return gamesWonLine(m);
}

export function outcomeLabel(m: ResultsMatch): string {
  const status = m.state?.matchStatus;
  const reason = m.state?.resultReason;
  if (status === "walkover" || reason === "walkover") return "Walkover";
  if (status === "retired" || reason === "retirement") return "Retired";
  if (status === "disqualified" || reason === "disqualification") return "Disqualified";
  if (status === "abandoned" || reason === "abandoned") return "Abandoned";
  return "Completed";
}

/**
 * Safe to show on Results moment / summary: finished with a winner, and either
 * real game scores or an explicit non-scored outcome (WO / retired / DQ / abandoned).
 * Excludes unfinished rows that would otherwise render `0–0` / `—`.
 */
export function isBroadcastableResult(m: ResultsMatch): boolean {
  if (!isCompletedMatch(m) || !m.state?.winnerSide) return false;
  if (hasScoredGames(m)) return true;
  if (outcomeLabel(m) !== "Completed") return true;
  // Row status may mark WO/retired while state labels still say completed.
  return (
    m.status === "walkover" ||
    m.status === "retired" ||
    m.status === "disqualified" ||
    m.status === "abandoned"
  );
}

export function formatCompletedWhen(m: ResultsMatch): string {
  const raw = m.completedAt || m.state?.endedAt || m.scheduledAt;
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Who won today? — completed matches finishing today. */
export function listWonToday(matches: ResultsMatch[], limit = 12): ResultsMatch[] {
  return matches
    .filter((m) => {
      if (!isCompletedMatch(m)) return false;
      return (
        isSameLocalDay(m.completedAt) ||
        isSameLocalDay(m.state?.endedAt) ||
        (!m.completedAt && !m.state?.endedAt && isSameLocalDay(m.scheduledAt))
      );
    })
    .sort((a, b) => completedAtMs(b) - completedAtMs(a))
    .slice(0, limit);
}

/** Recent completed matches with a winner — prefer today, else latest overall. */
export function listRecentCompleted(matches: ResultsMatch[], limit = 30): ResultsMatch[] {
  const today = listWonToday(matches, limit).filter(isBroadcastableResult);
  if (today.length > 0) return today;
  return matches
    .filter(isBroadcastableResult)
    .sort((a, b) => completedAtMs(b) - completedAtMs(a))
    .slice(0, limit);
}

/** Who is playing now? */
export function listPlayingNow(matches: ResultsMatch[]): ResultsMatch[] {
  return matches.filter(isLiveMatch).sort((a, b) => a.id - b.id);
}

function openFixture(f: ResultsFixture): boolean {
  if (f.scoringMatchId != null) return false;
  return f.status !== "walkover" && f.status !== "cancelled" && f.status !== "completed";
}

/** Who is left? — scheduled matches + open fixtures still to play. */
export function listRemaining(
  matches: ResultsMatch[],
  fixtures: ResultsFixture[],
): { matches: ResultsMatch[]; fixtures: ResultsFixture[]; total: number } {
  const upcoming = matches
    .filter(isUpcomingMatch)
    .sort((a, b) => scheduledMs(a) - scheduledMs(b));
  const open = fixtures
    .filter(openFixture)
    .sort((a, b) => {
      const ta = a.scheduledAt ? new Date(a.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.scheduledAt ? new Date(b.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
  return { matches: upcoming, fixtures: open, total: upcoming.length + open.length };
}

function isFinalRoundName(name: string): boolean {
  const n = name.trim().toLowerCase();
  if (!n) return false;
  if (/semi|quarter|consolation|bronze|play.?off|group/.test(n)) return false;
  return /\bfinals?\b/.test(n) || n === "final";
}

/**
 * Champion detection (no new engine):
 * Category is finished when phase=completed OR no remaining matches/open fixtures.
 * Prefer Final-round completed match; else latest completed with a winner.
 */
export function detectCategoryChampion(
  category: ResultsCategory,
  matches: ResultsMatch[],
  fixtures: ResultsFixture[],
  standings?: Array<{
    registrationId: number;
    rank?: number | null;
    won?: number | null;
    lost?: number | null;
    marginPoints?: number | null;
    tiedWithNext?: boolean | null;
  }> | null,
): ChampionInfo | null {
  const catMatches = matches.filter((m) => categoryIdOf(m) === category.id);
  const catFixtures = fixtures.filter((f) => f.categoryId === category.id);

  const remainingMatches = catMatches.filter(
    (m) => isLiveMatch(m) || isUpcomingMatch(m),
  );
  const remainingFixtures = catFixtures.filter(openFixture);
  const finished =
    category.phase === "completed" ||
    (remainingMatches.length === 0 && remainingFixtures.length === 0);

  if (!finished) return null;

  const completed = catMatches
    .filter((m) => isCompletedMatch(m) && m.state?.winnerSide)
    .sort((a, b) => completedAtMs(b) - completedAtMs(a));

  if (completed.length === 0) return null;

  // P0-05: Handle Round-Robin Category Champion
  if (category.drawType === "round_robin") {
    let topRegId: number | null = null;
    let leaderStanding: { won: number; lost: number; marginPoints: number } | null = null;

    if (standings && standings.length > 0) {
      const sorted = [...standings].sort((a, b) => {
        if (a.rank != null && b.rank != null && a.rank !== b.rank) return a.rank - b.rank;
        if ((b.won ?? 0) !== (a.won ?? 0)) return (b.won ?? 0) - (a.won ?? 0);
        return (b.marginPoints ?? 0) - (a.marginPoints ?? 0);
      });

      if (sorted.length > 1) {
        const s1 = sorted[0]!;
        const s2 = sorted[1]!;
        const tiedRank = s1.rank != null && s2.rank != null && s1.rank === s2.rank;
        const tiedStats = (s1.won ?? 0) === (s2.won ?? 0) && (s1.marginPoints ?? 0) === (s2.marginPoints ?? 0);
        if (tiedRank || tiedStats || Boolean(s1.tiedWithNext)) {
          // Unresolved tie — do not guess or pick arbitrarily
          return null;
        }
      }

      topRegId = sorted[0]!.registrationId;
      leaderStanding = {
        won: sorted[0]!.won ?? 0,
        lost: sorted[0]!.lost ?? 0,
        marginPoints: sorted[0]!.marginPoints ?? 0,
      };
    } else {
      // Build standings directly from matches & fixtures
      const regIds = [
        ...new Set(
          catFixtures
            .flatMap((f) => [f.registrationAId, f.registrationBId])
            .filter((id): id is number => id != null),
        ),
      ];

      if (regIds.length === 0) return null;

      const matchInputs: PairStandingsMatchInput[] = [];
      for (const fix of catFixtures) {
        if (!fix.registrationAId || !fix.registrationBId) continue;
        const match = catMatches.find((m) => m.id === fix.scoringMatchId);
        matchInputs.push({
          matchId: match?.id ?? fix.scoringMatchId ?? fix.id,
          registrationAId: fix.registrationAId,
          registrationBId: fix.registrationBId,
          status: fix.status,
          winnerRegistrationId: fix.winnerRegistrationId ?? null,
          winnerSide: match?.state?.winnerSide ?? undefined,
          games: match?.state?.games ?? [],
          assignedMarginPoints: match?.state?.assignedMarginPoints ?? undefined,
        });
      }

      if (category.rulesSnapshotJson) {
        const profile = category.rulesSnapshotJson as BadmintonRulesProfile;
        const records: StandingsMatchRecord[] = [];
        for (const fix of catFixtures) {
          if (!fix.registrationAId || !fix.registrationBId) continue;
          const match = catMatches.find((m) => m.id === fix.scoringMatchId);
          if (!match || !isCompletedMatch(match)) continue;
          records.push({
            matchId: match.id,
            registrationAId: fix.registrationAId,
            registrationBId: fix.registrationBId,
            status: match.status || "completed",
            winnerRegistrationId: (fix.winnerRegistrationId ?? (match.state?.winnerSide === "left" ? fix.registrationAId : match.state?.winnerSide === "right" ? fix.registrationBId : null)) ?? null,
            winnerSide: match.state?.winnerSide ?? undefined,
            assignedMarginPoints: match.state?.assignedMarginPoints ?? undefined,
            games: (match.state?.games ?? []).map((g) => ({
              leftScore: g.leftScore ?? 0,
              rightScore: g.rightScore ?? 0,
              phase: g.phase,
              winner: g.winner,
            })),
          });
        }
        const universalResult = calculateUniversalStandings(regIds, records, profile);
        if (universalResult.hasUnresolvedTies && universalResult.rows[0]?.tiedWithNext) {
          return null;
        }
        if (universalResult.rows.length > 0) {
          topRegId = universalResult.rows[0]!.registrationId;
          leaderStanding = {
            won: universalResult.rows[0]!.won,
            lost: universalResult.rows[0]!.lost,
            marginPoints: universalResult.rows[0]!.marginPoints,
          };
        }
      } else {
        const computed = buildPairStandingsFromMatches(regIds, matchInputs);
        computed.sort(comparePairStandings);

        if (computed.length > 1) {
          const c1 = computed[0]!;
          const c2 = computed[1]!;
          if (c1.won === c2.won && c1.marginPoints === c2.marginPoints) {
            // Unresolved tie at the top — do not guess
            return null;
          }
        }

        topRegId = computed[0]!.registrationId;
        leaderStanding = {
          won: computed[0]!.won,
          lost: computed[0]!.lost,
          marginPoints: computed[0]!.marginPoints,
        };
      }
    }

    if (!topRegId) return null;

    // Find a match featuring the standings leader to extract label & franchise/team
    const leaderMatch = catMatches.find((m) => {
      const fix = catFixtures.find((f) => f.scoringMatchId === m.id);
      return (
        fix != null &&
        (fix.registrationAId === topRegId || fix.registrationBId === topRegId)
      );
    });

    if (!leaderMatch || !leaderMatch.state) return null;

    const leaderFix = catFixtures.find((f) => f.scoringMatchId === leaderMatch.id);
    const leaderSide: "left" | "right" =
      leaderFix?.registrationAId === topRegId ? "left" : "right";
    const info =
      leaderSide === "left"
        ? leaderMatch.state.leftSide
        : leaderMatch.state.rightSide;

    const winner =
      info.label?.trim() || info.shortLabel?.trim() || `Pair #${topRegId}`;

    const team = {
      teamName: info.franchiseName?.trim() || info.teamName?.trim() || null,
      teamLogoUrl: info.franchiseLogoUrl?.trim() || info.teamLogoUrl?.trim() || null,
      teamColor: info.teamColor?.trim() || null,
    };

    return {
      categoryId: category.id,
      categoryName: category.code?.trim() || category.name,
      winnerLabel: winner,
      winnerTeamName: team.teamName,
      winnerTeamLogoUrl: team.teamLogoUrl,
      winnerTeamColor: team.teamColor,
      roundLabel: "League Winner",
      gamesWonLine: leaderStanding ? `${leaderStanding.won}W – ${leaderStanding.lost}L` : gamesWonLine(leaderMatch),
      gameScoreLines: leaderStanding ? [`Diff: ${leaderStanding.marginPoints >= 0 ? `+${leaderStanding.marginPoints}` : leaderStanding.marginPoints}`] : gameScoreLines(leaderMatch),
      matchId: leaderMatch.id,
      outcomeLabel: "League Winner",
    };
  }

  // Knockout format: Final match or progression terminal match
  const finalMatch =
    completed.find((m) => isFinalRoundName(roundLabelOf(m))) ??
    completed.find((m) => {
      const fix = catFixtures.find((f) => f.scoringMatchId === m.id);
      return fix != null && fix.winnerAdvancesTo == null;
    }) ??
    completed[0];

  const winner = winnerLabel(finalMatch);
  if (!winner) return null;

  const round = roundLabelOf(finalMatch) || "Final";
  const team = winnerTeamFields(finalMatch);

  return {
    categoryId: category.id,
    categoryName: category.code?.trim() || category.name,
    winnerLabel: winner,
    winnerTeamName: team.teamName,
    winnerTeamLogoUrl: team.teamLogoUrl,
    winnerTeamColor: team.teamColor,
    roundLabel: round,
    gamesWonLine: winnerGamesWonLine(finalMatch),
    gameScoreLines: winnerGameScores(finalMatch),
    matchId: finalMatch.id,
    outcomeLabel: outcomeLabel(finalMatch),
  };
}

export function hasProgressionLinks(fixtures: ResultsFixture[]): boolean {
  return fixtures.some((f) => f.winnerAdvancesTo != null || f.loserAdvancesTo != null);
}

const ROUND_RANK: Array<{ re: RegExp; rank: number }> = [
  { re: /round\s*of\s*64|r64/i, rank: 10 },
  { re: /round\s*of\s*32|r32/i, rank: 20 },
  { re: /round\s*of\s*16|r16|pre.?quarter/i, rank: 30 },
  { re: /quarter|qf/i, rank: 40 },
  { re: /semi|sf/i, rank: 50 },
  { re: /bronze|3rd|consolation/i, rank: 55 },
  { re: /\bfinals?\b/i, rank: 60 },
];

function collectionSortKey(c: ResultsCollection): number {
  if (typeof c.roundNumber === "number" && c.roundNumber > 0) return c.roundNumber * 100;
  for (const { re, rank } of ROUND_RANK) {
    if (re.test(c.roundName)) return rank;
  }
  return 1000 + c.id;
}

export type BracketRoundOverlay = {
  collection: ResultsCollection;
  fixtures: Array<{
    fixture: ResultsFixture;
    match: ResultsMatch | null;
    label: string;
    resultLine: string | null;
    winner: string | null;
  }>;
};

/** Overlay completed results onto fixture collections — no fake edges. */
export function buildBracketOverlay(
  collections: ResultsCollection[],
  fixtures: ResultsFixture[],
  matches: ResultsMatch[],
  sideLabel?: (registrationId: number | null | undefined) => string,
): BracketRoundOverlay[] {
  const matchById = new Map(matches.map((m) => [m.id, m]));
  const sorted = [...collections].sort(
    (a, b) => collectionSortKey(a) - collectionSortKey(b) || a.id - b.id,
  );

  return sorted.map((collection) => {
    const rows = fixtures
      .filter((f) => f.drawId === collection.id)
      .sort((a, b) => (a.slotNumber ?? a.id) - (b.slotNumber ?? b.id))
      .map((fixture) => {
        const match =
          fixture.scoringMatchId != null
            ? matchById.get(fixture.scoringMatchId) ?? null
            : null;
        let label: string;
        if (match) {
          label = matchDisplayLabel(match);
        } else {
          const a = sideLabel?.(fixture.registrationAId) ?? (fixture.registrationAId ? `Entry #${fixture.registrationAId}` : "TBD");
          const b = sideLabel?.(fixture.registrationBId) ?? (fixture.registrationBId ? `Entry #${fixture.registrationBId}` : "TBD");
          label = `${a} vs ${b}`;
        }
        const winner = match && isCompletedMatch(match) ? winnerLabel(match) : null;
        const resultLine =
          match && isCompletedMatch(match)
            ? `${gamesWonLine(match)}${
                gameScoreLines(match).length
                  ? ` (${gameScoreLines(match).join(", ")})`
                  : ""
              }`
            : null;
        return { fixture, match, label, resultLine, winner };
      });

    return { collection, fixtures: rows };
  });
}

export function buildCategoryResultsBlocks(
  categories: ResultsCategory[],
  matches: ResultsMatch[],
  fixtures: ResultsFixture[],
  collections: ResultsCollection[],
): CategoryResultsBlock[] {
  const sortedCats = [...categories].sort(
    (a, b) =>
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      a.name.localeCompare(b.name),
  );

  return sortedCats.map((category) => {
    const catMatches = matches.filter((m) => categoryIdOf(m) === category.id);
    const catFixtures = fixtures.filter((f) => f.categoryId === category.id);
    const catCollections = collections.filter((c) => c.categoryId === category.id);
    const live = catMatches.filter(isLiveMatch);
    const upcoming = catMatches
      .filter(isUpcomingMatch)
      .sort((a, b) => scheduledMs(a) - scheduledMs(b));
    const upcomingFixtures = catFixtures.filter(openFixture);
    const completed = catMatches
      .filter(isCompletedMatch)
      .sort((a, b) => completedAtMs(b) - completedAtMs(a));

    return {
      category,
      champion: detectCategoryChampion(category, matches, fixtures),
      live,
      upcoming,
      upcomingFixtures,
      completed,
      remainingCount: upcoming.length + live.length + upcomingFixtures.length,
      collections: catCollections,
      fixtures: catFixtures,
      hasProgressionLinks: hasProgressionLinks(catFixtures),
    };
  });
}

export function categoryDisplayName(c: ResultsCategory): string {
  return c.code?.trim() || c.name;
}
