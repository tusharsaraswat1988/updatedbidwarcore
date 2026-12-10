import { isTerminalCricketMatchStatus, type ScoringMatchRow } from "@/lib/scoring-api";
import {
  matchMatchesLegacyGroupLabel,
  resolvedMatchGroupId,
} from "@workspace/scoring-core/cricket";

export type CricketFixtureFilterKey =
  | "all"
  | "today"
  | "upcoming"
  | "live"
  | "completed";

export type CricketFixtureLookupRow = {
  id: number;
  groupId: number | null;
};

export function isSameLocalDayIso(
  iso: string | null | undefined,
  referenceDate = new Date(),
): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === referenceDate.getFullYear() &&
    d.getMonth() === referenceDate.getMonth() &&
    d.getDate() === referenceDate.getDate()
  );
}

/**
 * Filter cricket matches by status tab, group token, and optional search query,
 * then sort deterministically (live first, terminal latest-first, scheduled earliest-first).
 */
export function filterAndSortCricketFixtures<
  T extends Pick<
    ScoringMatchRow,
    | "id"
    | "status"
    | "scheduledAt"
    | "startedAt"
    | "completedAt"
    | "tournamentMatchNumber"
    | "roundName"
    | "fixtureId"
    | "homeTeamId"
    | "awayTeamId"
    | "venue"
  > & { groupId?: number | null },
>(input: {
  matches: T[];
  filter: CricketFixtureFilterKey;
  selectedGroup: string;
  fixtureById: Map<number, CricketFixtureLookupRow>;
  referenceDate?: Date;
}): T[] {
  let list = [...input.matches];
  const ref = input.referenceDate ?? new Date();

  switch (input.filter) {
    case "today":
      list = list.filter(
        (m) =>
          m.status === "live" ||
          isSameLocalDayIso(m.scheduledAt, ref) ||
          isSameLocalDayIso(m.startedAt, ref) ||
          isSameLocalDayIso(m.completedAt, ref),
      );
      break;
    case "upcoming":
      list = list.filter((m) => m.status === "scheduled");
      break;
    case "live":
      list = list.filter((m) => m.status === "live");
      break;
    case "completed":
      list = list.filter((m) => isTerminalCricketMatchStatus(m.status));
      break;
    case "all":
    default:
      break;
  }

  if (input.selectedGroup.startsWith("group:")) {
    const groupId = Number(input.selectedGroup.slice("group:".length));
    list = list.filter((m) => resolvedMatchGroupId(m, input.fixtureById) === groupId);
  } else if (input.selectedGroup.startsWith("legacy:")) {
    const label = input.selectedGroup.slice("legacy:".length);
    list = list.filter((m) => matchMatchesLegacyGroupLabel(m.roundName, label));
  }

  return list.sort((a, b) => {
    if (a.status === "live" && b.status !== "live") return -1;
    if (b.status === "live" && a.status !== "live") return 1;

    if (isTerminalCricketMatchStatus(a.status) && isTerminalCricketMatchStatus(b.status)) {
      const timeA = new Date(a.completedAt || a.scheduledAt || 0).getTime();
      const timeB = new Date(b.completedAt || b.scheduledAt || 0).getTime();
      if (timeB !== timeA) return timeB - timeA;
    }

    const timeA = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
    const timeB = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
    if (timeA && timeB && timeA !== timeB) {
      return timeA - timeB;
    }

    const numA = a.tournamentMatchNumber ?? a.id;
    const numB = b.tournamentMatchNumber ?? b.id;
    return numA - numB;
  });
}
