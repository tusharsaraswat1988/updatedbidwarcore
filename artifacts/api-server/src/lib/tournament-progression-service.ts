import {
  db,
  scoringDrawsTable,
  scoringFixturesTable,
  scoringGroupMembersTable,
  scoringGroupsTable,
  scoringMatchesTable,
  scoringSessionsTable,
  tournamentsTable,
  type ScoringDrawConfigJson,
} from "@workspace/db";
import {
  buildLeagueKnockoutStages,
  resolveCompetitionParticipant,
  resolveGroupQualifications,
  createInitialCricketState,
  type GroupStandingsMap,
  type ParticipantSource,
  type PlannedFixtureTemplate,
} from "@workspace/scoring-core";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  isKnockoutMatch,
  loadTieFlags,
  projectGroupStandings,
  type CompetitionMatchRef,
} from "./scoring-standings";
import type { CricketMatchSummary } from "@workspace/scoring-core";

export type FixtureFormatJson = {
  stageId?: string;
  stageName?: string;
  bracketRound?: number;
  bracketSlot?: number;
  homeSource?: ParticipantSource;
  awaySource?: ParticipantSource;
  winnerAdvancesToSlot?: "home" | "away";
  winnerAdvancesToFixtureId?: number;
  targetBracketRound?: number;
  targetBracketSlot?: number;
  targetRoundName?: string;
};

type ProgressionDbExecutor = Pick<typeof db, "select" | "insert" | "update">;

/**
 * Generate knockout placeholder fixtures (and optional matches) for a stage progression graph.
 */
export async function createKnockoutStageFixtures(input: {
  tournamentId: number;
  drawId: number;
  fixtures: PlannedFixtureTemplate[];
  rulePresetId?: number | null;
  venueId?: number | null;
  venueName?: string | null;
  createMatches?: boolean;
  oversLimit?: number;
  startFixtureNumber: number;
  /** Unique group name → id inside the draw being created. Duplicate names are omitted. */
  groupIdByName?: Map<string, number>;
  tx?: ProgressionDbExecutor;
}) {
  const executor = input.tx ?? db;
  const createdFixtures: Array<typeof scoringFixturesTable.$inferSelect> = [];
  const fixtureByRoundName = new Map<string, number>();
  const fixtureByBracketPos = new Map<string, number>();

  const roundNameCounts = new Map<string, number>();
  for (const template of input.fixtures) {
    roundNameCounts.set(template.roundName, (roundNameCounts.get(template.roundName) ?? 0) + 1);
  }

  for (let i = 0; i < input.fixtures.length; i++) {
    const template = input.fixtures[i]!;
    const formatJson: FixtureFormatJson = {
      bracketRound: template.bracketRound,
      bracketSlot: template.bracketSlot,
      homeSource: template.homeSource,
      awaySource: template.awaySource,
      winnerAdvancesToSlot: template.winnerAdvancesToSlot,
      targetRoundName: template.targetRoundName,
    };

    const [fixture] = await executor
      .insert(scoringFixturesTable)
      .values({
        tournamentId: input.tournamentId,
        drawId: input.drawId,
        rulePresetId: input.rulePresetId ?? null,
        fixtureNumber: input.startFixtureNumber + i,
        roundName: template.roundName,
        bracketRound: template.bracketRound ?? null,
        bracketSlot: template.bracketSlot ?? null,
        homeTeamId: template.homeSource.type === "direct" ? template.homeSource.teamId : 0,
        awayTeamId: template.awaySource.type === "direct" ? template.awaySource.teamId : 0,
        status: "scheduled",
        venueId: input.venueId ?? null,
        venue: input.venueName ?? null,
        formatJson: formatJson as Record<string, unknown>,
      })
      .returning();

    createdFixtures.push(fixture);
    fixtureByRoundName.set(template.roundName, fixture.id);
    if (template.bracketRound != null && template.bracketSlot != null) {
      fixtureByBracketPos.set(`${template.bracketRound}:${template.bracketSlot}`, fixture.id);
    }

    if (input.createMatches) {
      const [match] = await executor
        .insert(scoringMatchesTable)
        .values({
          tournamentId: input.tournamentId,
          fixtureId: fixture.id,
          rulePresetId: input.rulePresetId ?? null,
          sportSlug: "cricket",
          homeTeamId: fixture.homeTeamId,
          awayTeamId: fixture.awayTeamId,
          homeSideJson: { teamId: fixture.homeTeamId },
          awaySideJson: { teamId: fixture.awayTeamId },
          rulesJson: { overs: input.oversLimit ?? 20, maxWickets: 10 },
          roundName: template.roundName,
          venueId: input.venueId ?? null,
          venue: input.venueName ?? null,
          status: "scheduled",
        })
        .returning();

      const initialState = createInitialCricketState({
        matchId: match.id,
        tournamentId: input.tournamentId,
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        oversLimit: input.oversLimit ?? 20,
        maxWickets: 10,
      });

      await executor.insert(scoringSessionsTable).values({
        matchId: match.id,
        tournamentId: input.tournamentId,
        status: "idle",
        stateJson: initialState,
        lastEventSeq: 0,
      });
    }
  }

  // Wire slot identity inside this draw. Round names stay display labels.
  for (const fixture of createdFixtures) {
    const fmt = fixture.formatJson as FixtureFormatJson | null;
    if (!fmt) continue;
    let changed = false;

    if (
      fmt.targetBracketRound != null &&
      fmt.targetBracketSlot != null &&
      fixtureByBracketPos.has(`${fmt.targetBracketRound}:${fmt.targetBracketSlot}`)
    ) {
      fmt.winnerAdvancesToFixtureId = fixtureByBracketPos.get(
        `${fmt.targetBracketRound}:${fmt.targetBracketSlot}`,
      )!;
      changed = true;
    } else if (fmt.targetRoundName && fixtureByRoundName.has(fmt.targetRoundName)) {
      const targetFixtureId = fixtureByRoundName.get(fmt.targetRoundName)!;
      if ((roundNameCounts.get(fmt.targetRoundName) ?? 0) === 1) {
        fmt.winnerAdvancesToFixtureId = targetFixtureId;
        changed = true;
      }
    }

    for (const side of ["homeSource", "awaySource"] as const) {
      const source = fmt[side];
      if (!source) continue;
      if (
        source.type === "group_rank" &&
        source.groupId == null &&
        input.groupIdByName &&
        input.groupIdByName.has(source.groupName)
      ) {
        source.groupId = input.groupIdByName.get(source.groupName)!;
        changed = true;
      }
      if (source.type === "winner_of" && source.fixtureId == null) {
        if (
          source.bracketRound != null &&
          source.bracketSlot != null &&
          fixtureByBracketPos.has(`${source.bracketRound}:${source.bracketSlot}`)
        ) {
          source.fixtureId = fixtureByBracketPos.get(`${source.bracketRound}:${source.bracketSlot}`)!;
          changed = true;
        } else if (
          source.roundName &&
          (roundNameCounts.get(source.roundName) ?? 0) === 1 &&
          fixtureByRoundName.has(source.roundName)
        ) {
          source.fixtureId = fixtureByRoundName.get(source.roundName)!;
          changed = true;
        }
      }
    }

    if (changed) {
      await executor
        .update(scoringFixturesTable)
        .set({ formatJson: fmt as Record<string, unknown> })
        .where(eq(scoringFixturesTable.id, fixture.id));
    }
  }

  return createdFixtures;
}

/**
 * Transactional and idempotent progression solver for tournaments.
 *
 * Called whenever a match finishes:
 * 1. Settle group standings & evaluate group completion.
 * 2. If group stage is complete, resolve qualification rules and populate knockout slots.
 * 3. If a knockout match completed, advance winner to the downstream fixture/match slot.
 * 4. Idempotent and concurrency-safe via database transactions.
 */
export async function advanceTournamentProgression(
  tournamentId: number,
  _triggerMatchId?: number,
): Promise<{
  advancedCount: number;
  qualificationsResolved: boolean;
  winnersAdvanced: number;
}> {
  return await db.transaction(async (tx) => {
    let advancedCount = 0;
    let qualificationsResolved = false;
    let winnersAdvanced = 0;

    // 0. Serialize concurrent progression runs for this tournament at the DB transaction boundary
    await tx
      .select({ id: tournamentsTable.id })
      .from(tournamentsTable)
      .where(eq(tournamentsTable.id, tournamentId))
      .for("update");

    // Load active draws with exclusive lock
    const draws = await tx
      .select()
      .from(scoringDrawsTable)
      .where(eq(scoringDrawsTable.tournamentId, tournamentId))
      .for("update");

    for (const draw of draws) {
      const drawConfig = (draw.configJson ?? {}) as ScoringDrawConfigJson;
      const groups = await tx
        .select()
        .from(scoringGroupsTable)
        .where(eq(scoringGroupsTable.drawId, draw.id))
        .orderBy(asc(scoringGroupsTable.sortOrder));

      // ─── 1. Group Stage → Qualification → Knockout Slot Resolution ───────────
      if (groups.length > 0) {
        // Load all group fixtures with row lock
        const groupFixtures = await tx
          .select()
          .from(scoringFixturesTable)
          .where(
            and(
              eq(scoringFixturesTable.drawId, draw.id),
              sql`${scoringFixturesTable.groupId} IS NOT NULL`,
            ),
          )
          .for("update");

        // Check if every group fixture is completed
        const terminalStatuses = new Set(["completed", "abandoned", "no_result", "walkover"]);
        const allGroupMatchesCompleted =
          groupFixtures.length > 0 &&
          groupFixtures.every((f) => terminalStatuses.has(f.status));

        if (allGroupMatchesCompleted) {
          const groupIds = groups.map((group) => group.id);
          const members = await tx
            .select()
            .from(scoringGroupMembersTable)
            .where(inArray(scoringGroupMembersTable.groupId, groupIds));
          const drawFixtures = await tx
            .select({
              id: scoringFixturesTable.id,
              drawId: scoringFixturesTable.drawId,
              groupId: scoringFixturesTable.groupId,
              roundName: scoringFixturesTable.roundName,
            })
            .from(scoringFixturesTable)
            .where(eq(scoringFixturesTable.drawId, draw.id));
          const leagueFixtureIds = drawFixtures
            .filter((fixture) => fixture.groupId != null && !isKnockoutMatch(fixture))
            .map((fixture) => fixture.id);
          const finishedMatches =
            leagueFixtureIds.length === 0
              ? []
              : await tx
                  .select()
                  .from(scoringMatchesTable)
                  .where(
                    and(
                      eq(scoringMatchesTable.tournamentId, tournamentId),
                      eq(scoringMatchesTable.sportSlug, "cricket"),
                      inArray(scoringMatchesTable.fixtureId, leagueFixtureIds),
                    ),
                  );
          const tieFlags = await loadTieFlags(finishedMatches.map((match) => match.id));
          const matchInputs: CompetitionMatchRef[] = finishedMatches
            .filter((match) =>
              ["completed", "abandoned", "no_result", "walkover"].includes(match.status),
            )
            .map((match) => ({
              matchId: match.id,
              fixtureId: match.fixtureId,
              status: match.status,
              homeTeamId: match.homeTeamId,
              awayTeamId: match.awayTeamId,
              summary: (match.summaryJson as CricketMatchSummary | null) ?? null,
              isTie: tieFlags.get(match.id),
            }));

          const groupStandingsMap: GroupStandingsMap = {};
          for (const group of groups) {
            const teamIds = members
              .filter((member) => member.groupId === group.id)
              .map((member) => member.teamId);
            const computedRows = projectGroupStandings({
              drawId: draw.id,
              groupId: group.id,
              teamIds,
              fixtures: drawFixtures,
              matches: matchInputs,
            });
            groupStandingsMap[`id:${group.id}`] = {
              groupName: group.name,
              groupId: group.id,
              standings: computedRows,
              isComplete: true,
            };
          }

          const qualifiersPerGroup = drawConfig.knockoutTeamsPerGroup ?? 2;
          const qualResult = resolveGroupQualifications(
            groups.map((group) => ({ name: group.name, groupId: group.id })),
            { type: "top_n_per_group", count: qualifiersPerGroup },
            groupStandingsMap,
          );

          if (qualResult.isReady) {
            qualificationsResolved = true;

            // Find all knockout fixtures waiting for group qualifiers with row lock
            const knockoutFixtures = await tx
              .select()
              .from(scoringFixturesTable)
              .where(
                and(
                  eq(scoringFixturesTable.drawId, draw.id),
                  isNull(scoringFixturesTable.groupId),
                ),
              )
              .for("update");

            for (const kf of knockoutFixtures) {
              const fmt = (kf.formatJson ?? {}) as FixtureFormatJson;
              let changed = false;
              let nextHomeId = kf.homeTeamId;
              let nextAwayId = kf.awayTeamId;

              const drawGroups = groups.map((group) => ({ id: group.id, name: group.name }));
              const slotContext = {
                drawId: draw.id,
                groups: drawGroups,
                fixtures: knockoutFixtures.map((fixture) => ({
                  id: fixture.id,
                  drawId: fixture.drawId,
                  roundName: fixture.roundName,
                })),
                qualifiersBySlotKey: qualResult.qualifiersBySlotKey,
                winnersByFixtureId: {},
              };

              if (fmt.homeSource?.type === "group_rank" && kf.homeTeamId === 0) {
                const homeRes = resolveCompetitionParticipant({
                  ...slotContext,
                  source: fmt.homeSource,
                });
                if (homeRes.resolved && homeRes.teamId > 0) {
                  nextHomeId = homeRes.teamId;
                  changed = true;
                }
              }

              if (fmt.awaySource?.type === "group_rank" && kf.awayTeamId === 0) {
                const awayRes = resolveCompetitionParticipant({
                  ...slotContext,
                  source: fmt.awaySource,
                });
                if (awayRes.resolved && awayRes.teamId > 0) {
                  nextAwayId = awayRes.teamId;
                  changed = true;
                }
              }

              if (changed) {
                advancedCount++;
                await tx
                  .update(scoringFixturesTable)
                  .set({
                    homeTeamId: nextHomeId,
                    awayTeamId: nextAwayId,
                    updatedAt: new Date(),
                  })
                  .where(eq(scoringFixturesTable.id, kf.id));

                // Also update any attached scoring match
                const [attachedMatch] = await tx
                  .select()
                  .from(scoringMatchesTable)
                  .where(eq(scoringMatchesTable.fixtureId, kf.id))
                  .limit(1);

                if (attachedMatch) {
                  await tx
                    .update(scoringMatchesTable)
                    .set({
                      homeTeamId: nextHomeId,
                      awayTeamId: nextAwayId,
                      homeSideJson: { teamId: nextHomeId },
                      awaySideJson: { teamId: nextAwayId },
                    })
                    .where(eq(scoringMatchesTable.id, attachedMatch.id));

                  // Refresh session initial state if not tossed
                  if (attachedMatch.status === "scheduled") {
                    const newState = createInitialCricketState({
                      matchId: attachedMatch.id,
                      tournamentId,
                      homeTeamId: nextHomeId,
                      awayTeamId: nextAwayId,
                      oversLimit: (attachedMatch.rulesJson as { overs?: number })?.overs ?? 20,
                      maxWickets: (attachedMatch.rulesJson as { maxWickets?: number })?.maxWickets ?? 10,
                    });

                    await tx
                      .update(scoringSessionsTable)
                      .set({ stateJson: newState, updatedAt: new Date() })
                      .where(eq(scoringSessionsTable.matchId, attachedMatch.id));
                  }
                }
              }
            }
          }
        }
      }

      // ─── 2. Knockout Winner Advancement (e.g. Semis → Final) ─────────────────
      const allKnockoutFixtures = await tx
        .select()
        .from(scoringFixturesTable)
        .where(
          and(
            eq(scoringFixturesTable.drawId, draw.id),
            isNull(scoringFixturesTable.groupId),
          ),
        )
        .for("update");

      const knockoutFixtureIds = allKnockoutFixtures.map((fixture) => fixture.id);
      const completedKnockoutMatches =
        knockoutFixtureIds.length === 0
          ? []
          : await tx
              .select({
                matchId: scoringMatchesTable.id,
                fixtureId: scoringMatchesTable.fixtureId,
                winnerTeamId: scoringMatchesTable.winnerTeamId,
              })
              .from(scoringMatchesTable)
              .where(
                and(
                  inArray(scoringMatchesTable.fixtureId, knockoutFixtureIds),
                  sql`${scoringMatchesTable.winnerTeamId} IS NOT NULL AND ${scoringMatchesTable.winnerTeamId} > 0`,
                ),
              );

      const winnersByFixtureId: Record<number, number> = {};
      for (const kf of allKnockoutFixtures) {
        if (kf.winnerTeamId != null && kf.winnerTeamId > 0) {
          winnersByFixtureId[kf.id] = kf.winnerTeamId;
        }
      }
      for (const match of completedKnockoutMatches) {
        if (match.fixtureId != null && match.winnerTeamId) {
          winnersByFixtureId[match.fixtureId] = match.winnerTeamId;
        }
      }

      const sortedKnockoutFixtures = [...allKnockoutFixtures].sort(
        (a, b) =>
          (a.bracketRound ?? 0) - (b.bracketRound ?? 0) ||
          (a.bracketSlot ?? 0) - (b.bracketSlot ?? 0) ||
          a.id - b.id,
      );

      const drawFixtureRefs = sortedKnockoutFixtures.map((fixture) => ({
        id: fixture.id,
        drawId: fixture.drawId,
        roundName: fixture.roundName,
        bracketRound: fixture.bracketRound,
        bracketSlot: fixture.bracketSlot,
      }));
      const drawGroups = groups.map((group) => ({ id: group.id, name: group.name }));

      for (const kf of sortedKnockoutFixtures) {
        const fmt = (kf.formatJson ?? {}) as FixtureFormatJson;
        let changed = false;
        let nextHomeId = kf.homeTeamId;
        let nextAwayId = kf.awayTeamId;

        if (fmt.homeSource?.type === "winner_of" && kf.homeTeamId === 0) {
          const res = resolveCompetitionParticipant({
            source: fmt.homeSource,
            drawId: draw.id,
            groups: drawGroups,
            fixtures: drawFixtureRefs,
            qualifiersBySlotKey: {},
            winnersByFixtureId,
          });
          if (res.resolved && res.teamId > 0) {
            nextHomeId = res.teamId;
            changed = true;
          }
        }

        if (fmt.awaySource?.type === "winner_of" && kf.awayTeamId === 0) {
          const res = resolveCompetitionParticipant({
            source: fmt.awaySource,
            drawId: draw.id,
            groups: drawGroups,
            fixtures: drawFixtureRefs,
            qualifiersBySlotKey: {},
            winnersByFixtureId,
          });
          if (res.resolved && res.teamId > 0) {
            nextAwayId = res.teamId;
            changed = true;
          }
        }

        if (changed) {
          winnersAdvanced++;
          advancedCount++;

          await tx
            .update(scoringFixturesTable)
            .set({
              homeTeamId: nextHomeId,
              awayTeamId: nextAwayId,
              updatedAt: new Date(),
            })
            .where(eq(scoringFixturesTable.id, kf.id));

          const [attachedMatch] = await tx
            .select()
            .from(scoringMatchesTable)
            .where(eq(scoringMatchesTable.fixtureId, kf.id))
            .limit(1);

          if (attachedMatch) {
            await tx
              .update(scoringMatchesTable)
              .set({
                homeTeamId: nextHomeId,
                awayTeamId: nextAwayId,
                homeSideJson: { teamId: nextHomeId },
                awaySideJson: { teamId: nextAwayId },
              })
              .where(eq(scoringMatchesTable.id, attachedMatch.id));

            if (attachedMatch.status === "scheduled") {
              const newState = createInitialCricketState({
                matchId: attachedMatch.id,
                tournamentId,
                homeTeamId: nextHomeId,
                awayTeamId: nextAwayId,
                oversLimit: (attachedMatch.rulesJson as { overs?: number })?.overs ?? 20,
                maxWickets: (attachedMatch.rulesJson as { maxWickets?: number })?.maxWickets ?? 10,
              });

              await tx
                .update(scoringSessionsTable)
                .set({ stateJson: newState, updatedAt: new Date() })
                .where(eq(scoringSessionsTable.matchId, attachedMatch.id));
            }
          }
        }
      }
    }

    return {
      advancedCount,
      qualificationsResolved,
      winnersAdvanced,
    };
  });
}
