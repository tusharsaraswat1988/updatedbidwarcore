import { apiFetch } from "@workspace/api-base/api-fetch";
import { scorerApiFetch } from "./scorer-api";
import { scorerAuthHeaders } from "./badminton-scorer-session";
import type {
  CricketAuthoritativeBroadcastEvent,
  CricketFullScorecard,
  CricketMatchSummary,
  CricketScoreboardState,
  LeaderboardCategory,
} from "@workspace/scoring-core";
export type {
  CricketAuthoritativeBroadcastEvent,
  CricketFullScorecard,
  CricketMatchSummary,
  CricketScoreboardState,
  LeaderboardCategory,
};

export function isTerminalCricketMatchStatus(status: string): boolean {
  return (
    status === "completed" ||
    status === "abandoned" ||
    status === "walkover" ||
    status === "no_result"
  );
}

/** Fixtures that have not started. Live and finished matches are excluded. */
export function isUpcomingCricketMatchStatus(status: string): boolean {
  return status === "upcoming" || status === "scheduled";
}

export type ScoringMatchRulesJson = {
  overs?: number;
  maxWickets?: number;
  playingSquadSize?: number;
  benchSize?: number;
  ballsPerOver?: number;
  ballType?: string;
  lbwEnabled?: boolean;
  freeHitEnabled?: boolean;
  retireAtRuns?: number | null;
  powerplayEnabled?: boolean;
  powerplayOvers?: number[];
  superOverEnabled?: boolean;
  superBallEnabled?: boolean;
  playingXiEnforced?: boolean;
  legByeEnabled?: boolean;
  cricketFormat?: string;
  superOverOvers?: number;
  superOverWickets?: number;
  superOverTrigger?: string;
  tiesAllowed?: boolean;
  source?: string;
};

export type ExecutionPolicyBindJson = {
  resolutionId: string | null;
  rulesHash: string | null;
  runtimeRulesVersion: string | null;
  snapshotVersion: number | null;
};

export type ScoringMatchJson = {
  id: number;
  tournamentId: number;
  fixtureId: number | null;
  /** Competition group of the linked fixture. Null when the fixture is ungrouped. */
  groupId?: number | null;
  /** Competition of the linked fixture. */
  drawId?: number | null;
  sportSlug: string;
  status: string;
  homeTeamId: number;
  awayTeamId: number;
  roundName: string | null;
  scheduledAt: string | null;
  venue: string | null;
  rules: ScoringMatchRulesJson | null;
  /** EPIC-Rule-Presets — selected rule preset */
  rulePresetId?: number | null;
  rulePresetName?: string | null;
  /**
   * EPIC-12 Phase 1 — Compatibility Adapter paint when Prepare-bound
   * (source === "presentation_execution_policy").
   */
  branding?: Record<string, unknown> | null;
  /** Bound at Runtime Prepare — Scoring Session identity without Rule Engine. */
  executionPolicyBind?: ExecutionPolicyBindJson | null;
  /** Bound at Runtime Prepare — presentation identity without Presentation Engine. */
  presentationPolicyBind?: {
    presentationResolutionId: string | null;
    presentationHash: string | null;
    presentationVersion: string | null;
    snapshotVersion: number | null;
  } | null;
  winnerTeamId: number | null;
  resultSummary: string | null;
  summaryJson?: CricketMatchSummary | Record<string, unknown> | null;
  stateJson?: CricketScoreboardState | Record<string, unknown> | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  /** Optional legacy match-level PIN when explicitly configured on the match row. */
  scorerPin?: string | null;
  /** Tournament-scoped sequential match number (1-based, null for getScoringMatch single-match endpoint). */
  tournamentMatchNumber?: number | null;
};

export type ScoringMatchRow = ScoringMatchJson;

export type ScoringMatchDetail = {
  match: ScoringMatchJson;
  state: CricketScoreboardState;
  summary?: CricketMatchSummary | null;
  eventCount: number;
  lastSequence: number;
};

export type ScoringLiveDisplay = {
  match: ScoringMatchJson | null;
  state: CricketScoreboardState | null;
  summary: CricketMatchSummary | null;
  broadcastEvent?: CricketAuthoritativeBroadcastEvent | null;
};

export type ScoringStandingRow = {
  teamId: number;
  /** Competition identity. Absent only on a legacy single table. */
  drawId?: number | null;
  drawName?: string | null;
  teamName: string;
  shortCode: string;
  color: string | null;
  teamLogoUrl?: string | null;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  pointsPercentage: number;
  netRunRate: number;
  /** Present on group standings rows. True when the server qualified this team. */
  qualified?: boolean;
  extrasJson?: {
    runsScored?: number;
    oversFaced?: number;
    runsConceded?: number;
    oversBowled?: number;
  } | null;
};

export type SquadReadinessRow = {
  teamId: number;
  name: string;
  shortCode: string;
  soldCount: number;
  retainedCount: number;
  eligibleCount: number;
  ready: boolean;
};

export type CricketTournamentRosterPlayer = {
  auctionPlayerId: number;
  masterPlayerId: string | null;
  tournamentPlayerProfileId: number | null;
  tournamentPlayerInitials: string | null;
  displayName: string;
  photoUrl: string | null;
  role: string | null;
  status: string;
  auctionTeamId: number | null;
  masterTeamId: string | null;
  teamName: string | null;
  teamLogoUrl: string | null;
  syncedToMaster: boolean;
  onRoster: boolean;
};

async function parseError(r: Response): Promise<string> {
  try {
    const data = await r.json();
    return data.error ?? r.statusText;
  } catch {
    return r.statusText;
  }
}

export class ScoringApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "ScoringApiError";
    this.code = code;
  }
}

async function parseErrorWithCode(r: Response): Promise<ScoringApiError> {
  try {
    const data = await r.json();
    return new ScoringApiError(data.error ?? r.statusText, data.code);
  } catch {
    return new ScoringApiError(r.statusText);
  }
}

export async function getScoringLive(
  tournamentId: number,
  matchId?: number | null,
): Promise<ScoringLiveDisplay> {
  const qs = matchId != null && matchId > 0 ? `?matchId=${matchId}` : "";
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/live${qs}`);
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export type CricketRulePresetJson = {
  id: number;
  tournamentId: number;
  name: string;
  description?: string | null;
  variantId: string;
  ruleProfileId: string;
  ruleProfileVersion: string;
  ruleOverridesJson?: Record<string, unknown> | null;
  squadRulesJson?: Record<string, unknown> | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export {
  resolveCricketRulePresetSummary,
  formatCricketRulePresetLabel,
  type CricketRulePresetSummary,
  type CricketRulePresetLike,
} from "@workspace/platform-core/competition";

export async function listCricketRulePresets(
  tournamentId: number,
): Promise<CricketRulePresetJson[]> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/rule-presets`);
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function createCricketRulePreset(
  tournamentId: number,
  body: {
    name: string;
    description?: string | null;
    variantId?: string;
    ruleProfileId?: string;
    ruleProfileVersion?: string;
    ruleOverridesJson?: Record<string, unknown> | null;
    squadRulesJson?: Record<string, unknown> | null;
    isDefault?: boolean;
  },
): Promise<CricketRulePresetJson> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/rule-presets`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!r.ok) throw await parseErrorWithCode(r);
  return r.json();
}

export async function updateCricketRulePreset(
  tournamentId: number,
  presetId: number,
  body: {
    name?: string;
    description?: string | null;
    variantId?: string;
    ruleProfileId?: string;
    ruleProfileVersion?: string;
    ruleOverridesJson?: Record<string, unknown> | null;
    squadRulesJson?: Record<string, unknown> | null;
    isDefault?: boolean;
  },
): Promise<CricketRulePresetJson> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/rule-presets/${presetId}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
  if (!r.ok) throw await parseErrorWithCode(r);
  return r.json();
}

export async function deleteCricketRulePreset(
  tournamentId: number,
  presetId: number,
): Promise<void> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/rule-presets/${presetId}`,
    {
      method: "DELETE",
    },
  );
  if (!r.ok) throw await parseErrorWithCode(r);
}

export async function listScoringMatches(
  tournamentId: number,
): Promise<ScoringMatchJson[]> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/matches`, {
    headers: scorerAuthHeaders(),
  });
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function createScoringMatch(
  tournamentId: number,
  body: {
    homeTeamId: number;
    awayTeamId: number;
    fixtureId?: number | null;
    rulePresetId?: number | null;
    oversLimit?: number;
    roundName?: string | null;
    scheduledAt?: string | null;
    venue?: string | null;
  },
): Promise<ScoringMatchDetail> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/matches`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!r.ok) throw await parseErrorWithCode(r);
  return r.json();
}

/** Auction → Sports participant handoff (idempotent). Owned by Auction API. */
export async function handoffAuctionParticipantsToSports(
  tournamentId: number,
): Promise<{
  teamsReady: number;
  playersReady: number;
  readyForMatches: boolean;
  message: string;
}> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/auction/handoff-to-sports`,
    {
      method: "POST",
      body: "{}",
    },
  );
  if (!r.ok) throw await parseErrorWithCode(r);
  return r.json();
}

export async function getScoringMatch(
  tournamentId: number,
  matchId: number,
): Promise<ScoringMatchDetail> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/matches/${matchId}`,
    {
      headers: scorerAuthHeaders(),
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function appendScoringEvent(
  tournamentId: number,
  matchId: number,
  body: {
    eventType: string;
    payload: Record<string, unknown>;
    expectedSequence: number;
    correlationId?: string;
    leaseId?: string;
    leaseVersion?: number;
  },
): Promise<
  ScoringMatchDetail & {
    event: { id: number; eventType: string; sequence: number };
  }
> {
  // Uses scorerApiFetch to attach the dedicated scorer JWT — required by backend.
  return scorerApiFetch(
    `/api/tournaments/${tournamentId}/scoring/matches/${matchId}/events`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export type ScoringGroupResult = {
  id: number;
  name: string;
  drawId?: number | null;
  drawName?: string | null;
  displayName?: string | null;
  sortOrder: number;
  qualifiersPerGroup?: number;
  rows: ScoringStandingRow[];
};

export type ScoringStandingsWithGroups = ScoringStandingRow[] & {
  hasGroups?: boolean;
  groups?: ScoringGroupResult[];
};

export async function getScoringStandings(
  tournamentId: number,
): Promise<ScoringStandingsWithGroups> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/standings`);
  if (!r.ok) throw new Error(await parseError(r));
  const data = await r.json();
  const rows = (data.standings ?? []) as ScoringStandingsWithGroups;
  rows.hasGroups = Boolean(data.hasGroups && data.groups && data.groups.length > 0);
  rows.groups = data.groups ?? [];
  return rows;
}

export async function updateScoringMatch(
  tournamentId: number,
  matchId: number,
  body: {
    homeTeamId?: number;
    awayTeamId?: number;
    rulePresetId?: number | null;
    oversLimit?: number;
    roundName?: string | null;
    scheduledAt?: string | null;
    venue?: string | null;
    resultSummary?: string | null;
  },
): Promise<{
  match: ScoringMatchRow;
  state: CricketScoreboardState;
}> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/matches/${matchId}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
  if (!r.ok) {
    const msg = await parseError(r);
    const err = new Error(msg) as Error & { status?: number };
    err.status = r.status;
    throw err;
  }
  return r.json();
}

/** Organizer-level match deletion — allowed prior to toss only. */
export async function deleteScoringMatch(
  tournamentId: number,
  matchId: number,
): Promise<void> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/matches/${matchId}`,
    {
      method: "DELETE",
    },
  );
  if (!r.ok) {
    const msg = await parseError(r);
    const err = new Error(msg) as Error & { status?: number };
    err.status = r.status;
    throw err;
  }
}

export async function getSquadReadiness(tournamentId: number): Promise<{
  squads: SquadReadinessRow[];
  minPlayingXi: number;
}> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/squads`);
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function getCricketTournamentRoster(
  tournamentId: number,
  teamId?: number,
): Promise<CricketTournamentRosterPlayer[]> {
  const teamFilter = Number.isFinite(teamId) ? `?teamId=${teamId}` : "";
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/roster${teamFilter}`,
    {
      headers: scorerAuthHeaders(),
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export type CricketMasterTeam = {
  auctionTeamId: number;
  masterTeamId: string | null;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  squadCount: number;
  syncedToMaster: boolean;
};

export async function getCricketMasterTeams(
  tournamentId: number,
): Promise<CricketMasterTeam[]> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/master-teams`, {
    headers: scorerAuthHeaders(),
  });
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

/** Cricket Sports branding (same overlay shape as badminton LED/OBS branding). */
export async function getCricketBranding<T = unknown>(
  tournamentId: number,
): Promise<T> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/branding`);
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function patchCricketBranding<T = unknown>(
  tournamentId: number,
  body: Record<string, unknown>,
): Promise<T> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/branding`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function patchCricketBroadcastPresentation<T = unknown>(
  tournamentId: number,
  body: Record<string, unknown>,
): Promise<T> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/broadcast-presentation`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function importCricketTournamentBranding<T = unknown>(
  tournamentId: number,
): Promise<T> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/import-tournament-branding`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export function cricketBrandingQueryKey(tournamentId: number) {
  return ["cricket-branding", tournamentId] as const;
}

export type ScoringLeaderboardRow = {
  playerId: number;
  teamId: number;
  value: number;
  rank: number;
  playerName: string;
  teamName: string;
  shortCode: string;
};

export type PublicScorecardResponse = {
  match: {
    id: number;
    status: string;
    homeTeamId: number;
    awayTeamId: number;
    homeTeam: { id: number; name: string; shortCode: string } | null;
    awayTeam: { id: number; name: string; shortCode: string } | null;
    winnerTeamId: number | null;
    resultSummary: string | null;
    roundName: string | null;
    completedAt: string | null;
  };
  scorecard: CricketFullScorecard;
  players: Record<string, string>;
  manOfTheMatch?: {
    playerId: number;
    playerName: string;
    teamId: number;
    reason: string | null;
  } | null;
  battingCards?: Array<{
    innings: number;
    captainId: number | null;
    battingOrder: number[];
  }>;
};

export async function getScoringLeaderboard(
  tournamentId: number,
  category: LeaderboardCategory,
  limit = 20,
): Promise<ScoringLeaderboardRow[]> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/leaderboards/${category}?limit=${limit}`,
  );
  if (!r.ok) throw new Error(await parseError(r));
  const data = await r.json();
  return data.rows ?? [];
}

export type ScoringAwardRow = {
  id: number;
  matchId: number;
  awardType: string;
  reason: string | null;
  score: number | null;
  awardedAt: string;
  playerId: number;
  playerName: string;
  teamId: number;
  teamName: string;
  shortCode: string;
};

export async function listScoringAwards(
  tournamentId: number,
): Promise<ScoringAwardRow[]> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/awards`);
  if (!r.ok) throw new Error(await parseError(r));
  const data = await r.json();
  return data.awards ?? [];
}

/** Shared cache key so the scorebug and the full-card slate read one card. */
export function publicMatchScorecardQueryKey(
  tournamentId: number,
  matchId: number,
  sequence?: number | null,
) {
  return ["public-match-scorecard", tournamentId, matchId, sequence ?? 0] as const;
}

export async function getPublicMatchScorecard(
  tournamentId: number,
  matchId: number,
): Promise<PublicScorecardResponse> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/matches/${matchId}/scorecard`,
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export type TournamentPlayerProfile = {
  player: {
    id: number;
    name: string;
    role: string | null;
    photoUrl: string | null;
    globalPlayerId: string | null;
  };
  team: {
    id: number;
    name: string;
    shortCode: string;
    color: string | null;
  } | null;
  stats: {
    matches: number;
    runs: number;
    wickets: number;
    strikeRate: number;
    fours: number;
    sixes: number;
    economy: number;
  } | null;
  manOfTheMatchAwards: Array<{
    matchId: number;
    reason: string | null;
    awardedAt: string;
  }>;
  recentMatches: Array<{
    id: number;
    homeTeamId: number;
    awayTeamId: number;
    status: string;
    resultSummary: string | null;
    completedAt: string | null;
  }>;
};

export async function getTournamentPlayerProfile(
  tournamentId: number,
  playerId: number,
): Promise<TournamentPlayerProfile> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/public/players/${playerId}`,
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export type TournamentTeamProfile = {
  team: {
    id: number;
    name: string;
    shortCode: string;
    color: string | null;
    logoUrl: string | null;
  };
  standing: {
    drawId?: number | null;
    drawName?: string | null;
    played: number;
    won: number;
    lost: number;
    tied: number;
    noResult: number;
    rank: number | null;
    points: number;
    pointsPercentage: number;
    netRunRate: number;
    /** True if the team qualified from at least one group. Null when the team is in no group. */
    qualified: boolean | null;
    groupQualifications: Array<{
      groupId: number;
      groupName: string;
      qualified: boolean;
    }>;
  } | null;
  /** One entry per competition. Several entries are not collapsed to the first row. */
  competitions?: Array<{
    drawId: number | null;
    drawName: string | null;
    rank: number | null;
    played: number;
    won: number;
    lost: number;
    tied: number;
    noResult: number;
    points: number;
    pointsPercentage: number;
    netRunRate: number;
    qualified: boolean | null;
    groupQualifications: Array<{
      groupId: number;
      groupName: string;
      qualified: boolean;
    }>;
  }>;
  squad: Array<{
    id: number;
    name: string;
    role: string | null;
    status: string;
    soldPrice: number | null;
  }>;
  recentResults: Array<{
    id: number;
    homeTeamId: number;
    awayTeamId: number;
    winnerTeamId: number | null;
    resultSummary: string | null;
    completedAt: string | null;
    won: boolean;
  }>;
  topBatsmen: Array<{
    playerId: number;
    playerName: string;
    runs: number;
    matches: number;
    strikeRate: number;
  }>;
};

export async function getTournamentTeamProfile(
  tournamentId: number,
  teamId: number,
  drawId?: number | null,
): Promise<TournamentTeamProfile> {
  const query = drawId != null ? `?drawId=${drawId}` : "";
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/public/teams/${teamId}${query}`,
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export type GlobalCricketPlayerProfile = {
  globalPlayer: {
    id: string;
    name: string;
    city?: string | null;
  };
  careerStats: {
    matches: number;
    runs: number;
    wickets: number;
    strikeRate?: number | null;
    economy?: number | null;
    battingAverage?: number | null;
  } | null;
  tournamentStats?: Array<{ tournamentId: number; stats: Record<string, unknown> }>;
  manOfTheMatchCount: number;
  tournaments: Array<{ id: number; name: string }>;
};

export async function getGlobalCricketPlayerProfile(
  globalPlayerId: string,
): Promise<GlobalCricketPlayerProfile> {
  const r = await apiFetch(`/global-players/${globalPlayerId}/cricket-profile`);
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export type GlobalLeaderboardRow = {
  rank: number;
  globalPlayerId: string;
  playerName: string;
  value: number;
};

export async function getGlobalCricketLeaderboard(
  category: LeaderboardCategory,
  limit = 20,
): Promise<GlobalLeaderboardRow[]> {
  const r = await apiFetch(
    `/cricket/global-leaderboards/${category}?limit=${limit}`,
  );
  if (!r.ok) throw new Error(await parseError(r));
  const data = await r.json();
  return data.rows ?? [];
}

export async function undoScoringEvent(
  tournamentId: number,
  matchId: number,
  expectedSequence: number,
  correlationId?: string,
): Promise<
  ScoringMatchDetail & {
    event: { id: number; eventType: string; sequence: number };
  }
> {
  // Uses scorerApiFetch to attach the dedicated scorer JWT — required by backend.
  return scorerApiFetch(
    `/api/tournaments/${tournamentId}/scoring/matches/${matchId}/undo`,
    {
      method: "POST",
      body: JSON.stringify(
        correlationId ? { expectedSequence, correlationId } : { expectedSequence },
      ),
    },
  );
}

export type CricketMatchRepairMode = "rebuild" | "reset";

export type CricketMatchRepairResponse = {
  mode: CricketMatchRepairMode;
  repaired: Array<{
    matchId: number;
    status: string;
    winnerTeamId: number | null;
    resultSummary: string | null;
  }>;
  skipped: Array<{ matchId: number; reason: string }>;
  tableRefreshError: string | null;
};

/** Rebuild derived scores from the ball log, or wipe a finished match so it can be scored again. */
export async function repairCompletedScoringMatches(
  tournamentId: number,
  matchIds: number[],
  mode: CricketMatchRepairMode,
): Promise<CricketMatchRepairResponse> {
  const r = await apiFetch(`/tournaments/${tournamentId}/scoring/matches/repair`, {
    method: "POST",
    body: JSON.stringify({ matchIds, mode }),
  });
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function resetScoringMatch(
  tournamentId: number,
  matchId: number,
): Promise<ScoringMatchDetail> {
  // Uses scorerApiFetch to attach the dedicated scorer JWT — required by backend.
  return scorerApiFetch(
    `/api/tournaments/${tournamentId}/scoring/matches/${matchId}/reset`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

export type CricketBroadcastMessageTemplate = {
  id: number;
  tournamentId: number;
  name: string;
  details: string;
  createdAt: string;
  updatedAt: string;
};

export async function getCricketBroadcastMessageTemplates(
  tournamentId: number,
): Promise<CricketBroadcastMessageTemplate[]> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/broadcast-message-templates`,
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function createCricketBroadcastMessageTemplate(
  tournamentId: number,
  name: string,
  details: string,
): Promise<CricketBroadcastMessageTemplate> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/broadcast-message-templates`,
    {
      method: "POST",
      body: JSON.stringify({ name, details }),
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function updateCricketBroadcastMessageTemplate(
  tournamentId: number,
  id: number,
  name: string,
  details: string,
): Promise<CricketBroadcastMessageTemplate> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/broadcast-message-templates/${id}`,
    {
      method: "PUT",
      body: JSON.stringify({ name, details }),
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}

export async function deleteCricketBroadcastMessageTemplate(
  tournamentId: number,
  id: number,
): Promise<{ ok: boolean }> {
  const r = await apiFetch(
    `/tournaments/${tournamentId}/scoring/broadcast-message-templates/${id}`,
    {
      method: "DELETE",
    },
  );
  if (!r.ok) throw new Error(await parseError(r));
  return r.json();
}
