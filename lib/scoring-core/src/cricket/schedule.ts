import type { ParticipantSource } from "./progression";

export type ScheduledFixture = {
  homeTeamId: number;
  awayTeamId: number;
  roundName: string;
  roundIndex: number;
  bracketRound?: number;
  bracketSlot?: number;
  groupName?: string;
  homeSource?: ParticipantSource;
  awaySource?: ParticipantSource;
  winnerAdvancesToSlot?: "home" | "away";
  targetBracketRound?: number;
  targetBracketSlot?: number;
  targetRoundName?: string;
};

/** Single round-robin (circle method). Each team plays every other once. */
export function generateRoundRobinSchedule(teamIds: number[]): ScheduledFixture[] {
  if (teamIds.length < 2) return [];

  const teams = [...teamIds];
  const hasBye = teams.length % 2 === 1;
  if (hasBye) teams.push(-1);

  const n = teams.length;
  const rounds = n - 1;
  const out: ScheduledFixture[] = [];
  let rotation = [...teams];

  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < n / 2; i++) {
      const home = rotation[i]!;
      const away = rotation[n - 1 - i]!;
      if (home === -1 || away === -1) continue;
      const homeTeamId = round % 2 === 0 ? home : away;
      const awayTeamId = round % 2 === 0 ? away : home;
      out.push({
        homeTeamId,
        awayTeamId,
        roundName: `Round ${round + 1}`,
        roundIndex: round,
      });
    }
    rotation = [rotation[0]!, rotation[n - 1]!, ...rotation.slice(1, n - 1)];
  }

  return out;
}

type KnockoutSlotSource =
  | { type: "direct"; teamId: number }
  | { type: "winner_of"; roundName: string; bracketRound: number; bracketSlot: number }
  | null;

/**
 * Standard seeded bracket seed order of size N = 2^k (e.g. 4 -> [1, 4, 3, 2], 8 -> [1, 8, 5, 4, 3, 6, 7, 2]).
 * Places Seed 1 and Seed 2 in opposite halves and pairs top seeds with highest-number (or bye) slots.
 */
function buildKnockoutSeedOrder(bracketSize: number): number[] {
  if (bracketSize <= 1) return [1];
  let order = [1, 2];
  while (order.length < bracketSize) {
    const nextSize = order.length * 2;
    const nextOrder: number[] = [];
    for (let i = 0; i < order.length; i++) {
      const seed = order[i]!;
      if (i % 2 === 0) {
        nextOrder.push(seed, nextSize + 1 - seed);
      } else {
        nextOrder.push(nextSize + 1 - seed, seed);
      }
    }
    order = nextOrder;
  }
  return order;
}

/**
 * Complete single-elimination knockout bracket with automatic bye advancement and
 * wired downstream TBD slots (`N - 1` actual fixtures for `N >= 2` unique teams).
 */
export function generateKnockoutSchedule(teamIds: number[]): ScheduledFixture[] {
  const uniqueTeamIds: number[] = [];
  const seen = new Set<number>();
  for (const id of teamIds) {
    if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      uniqueTeamIds.push(id);
    }
  }
  if (uniqueTeamIds.length < 2) return [];

  const bracketSize = 2 ** Math.ceil(Math.log2(uniqueTeamIds.length));
  const seedOrder = buildKnockoutSeedOrder(bracketSize);
  let slots: KnockoutSlotSource[] = seedOrder.map((seed) =>
    seed <= uniqueTeamIds.length ? { type: "direct", teamId: uniqueTeamIds[seed - 1]! } : null,
  );

  const out: ScheduledFixture[] = [];
  const byCoord = new Map<string, ScheduledFixture>();
  let roundIndex = 0;
  let size = bracketSize;

  while (size >= 2) {
    const baseRoundName =
      size === 2
        ? "Final"
        : size === 4
          ? "Semi Final"
          : size === 8
            ? "Quarter Final"
            : `Round of ${size}`;

    const nextSlots: KnockoutSlotSource[] = new Array(size / 2).fill(null);
    let roundMatchSeq = 0;

    for (let i = 0; i < size; i += 2) {
      const slot = i / 2;
      const homeSrc = slots[i] ?? null;
      const awaySrc = slots[i + 1] ?? null;

      if (homeSrc == null && awaySrc == null) {
        nextSlots[slot] = null;
        continue;
      }

      // Automatic bye advancement: single entrant advances directly to next round slot.
      if (homeSrc != null && awaySrc == null) {
        nextSlots[slot] = homeSrc;
        continue;
      }
      if (homeSrc == null && awaySrc != null) {
        nextSlots[slot] = awaySrc;
        continue;
      }

      roundMatchSeq++;
      const roundName =
        size === 2
          ? "Final"
          : size <= 8
            ? `${baseRoundName} ${roundMatchSeq}`
            : `${baseRoundName} - ${roundMatchSeq}`;

      const hasNextRound = size > 2;
      const targetBracketRound = hasNextRound ? roundIndex + 1 : undefined;
      const targetBracketSlot = hasNextRound ? Math.floor(slot / 2) : undefined;
      const winnerAdvancesToSlot = hasNextRound ? (slot % 2 === 0 ? "home" : "away") : undefined;

      const fixture: ScheduledFixture = {
        homeTeamId: homeSrc!.type === "direct" ? homeSrc!.teamId : 0,
        awayTeamId: awaySrc!.type === "direct" ? awaySrc!.teamId : 0,
        roundName,
        roundIndex,
        bracketRound: roundIndex,
        bracketSlot: slot,
        homeSource: homeSrc!,
        awaySource: awaySrc!,
        ...(hasNextRound
          ? {
              winnerAdvancesToSlot,
              targetBracketRound,
              targetBracketSlot,
            }
          : {}),
      };

      out.push(fixture);
      byCoord.set(`${roundIndex}:${slot}`, fixture);

      nextSlots[slot] = {
        type: "winner_of",
        roundName,
        bracketRound: roundIndex,
        bracketSlot: slot,
      };
    }

    slots = nextSlots;
    size /= 2;
    roundIndex++;
  }

  for (const fixture of out) {
    if (fixture.targetBracketRound != null && fixture.targetBracketSlot != null) {
      const target = byCoord.get(`${fixture.targetBracketRound}:${fixture.targetBracketSlot}`);
      if (target) {
        fixture.targetRoundName = target.roundName;
      }
    }
  }

  return out;
}

export function generateGroupStageSchedules(
  groups: Array<{ name: string; teamIds: number[] }>,
): ScheduledFixture[] {
  const out: ScheduledFixture[] = [];
  for (const group of groups) {
    const fixtures = generateRoundRobinSchedule(group.teamIds);
    for (const f of fixtures) {
      out.push({
        ...f,
        roundName: `${group.name} — ${f.roundName}`,
        groupName: group.name,
      });
    }
  }
  return out;
}

export function distributeMatchDates(
  fixtures: ScheduledFixture[],
  startDateIso: string,
  matchesPerDay: number,
): Array<ScheduledFixture & { scheduledAt: string }> {
  const start = new Date(startDateIso);
  return fixtures.map((f, index) => {
    const dayOffset = Math.floor(index / Math.max(1, matchesPerDay));
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + dayOffset);
    d.setUTCHours(14, 0, 0, 0);
    return { ...f, scheduledAt: d.toISOString() };
  });
}
