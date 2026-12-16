import { bidValueSourceLabel } from "./bid-value";
import { jerseySizeLabel } from "./jersey-size";
import { formatPlayerGender } from "./player-gender";
import { playerTagLabel } from "./player-tag-label";
import {
  collectSpecColumnLabels,
  resolvePlayerSpecifications,
  type PlayerSpecSource,
} from "./player-spec-export";
import { getSportCapabilities } from "@workspace/platform-core";
import { type RegistrationCustomQuestion } from "./registration-fields";

export type ExportCategoryMap = Record<number, { name: string; colorCode?: string | null }>;
export type ExportTeamMap = Record<number, { name: string; color?: string | null }>;

const STATUS_LABELS: Record<string, string> = {
  available: "Available",
  sold: "Sold",
  retained: "Retained",
  unsold: "Unsold",
  withdrawn: "Withdrawn",
};

function yesNo(value: boolean | null | undefined): string {
  return value ? "Yes" : "No";
}

function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function hasAnyPaymentData(players: Record<string, unknown>[]): boolean {
  return players.some(
    (p) =>
      Boolean(p.registrationPaymentStatus) ||
      Boolean(p.utrNumber) ||
      Boolean(p.paymentScreenshotUrl),
  );
}

function buildRow(
  player: Record<string, unknown>,
  catMap: ExportCategoryMap,
  teamMap: ExportTeamMap,
  specColumns: string[],
  includeCrichero: boolean,
  customQuestions?: RegistrationCustomQuestion[] | null,
  options?: { includePaymentColumns?: boolean; includeAuditColumns?: boolean },
) {
  const categoryId = player.categoryId as number | null | undefined;
  const teamId = player.teamId as number | null | undefined;
  const tagTeamId = player.playerTagTeamId as number | null | undefined;
  const status = String(player.status ?? "");
  const specs = resolvePlayerSpecifications(player as PlayerSpecSource);
  const specByLabel = new Map(specs.map((s) => [s.label, s.value]));

  const row: Record<string, string | number> = {
    "Serial #": (player.serialNo ?? "") as string | number,
    Name: (player.name ?? "") as string,
    Team: teamId ? (teamMap[teamId]?.name ?? "") : "",
    Role: (player.role ?? "") as string,
  };

  // Sub-role / sport-specific specifications immediately follow Role
  for (const label of specColumns) {
    row[label] = specByLabel.get(label) ?? "";
  }

  Object.assign(row, {
    Mobile: (player.mobileNumber ?? "") as string,
    Email: (player.email ?? "") as string,
    "Base Price": (player.basePrice ?? "") as string | number,
    Status: STATUS_LABELS[status] ?? status,
    Category: categoryId ? (catMap[categoryId]?.name ?? "") : "",
    "Sold Price": (player.soldPrice ?? "") as string | number,
    "Retained Price": (player.retainedPrice ?? "") as string | number,
    "Photo URL": (player.photoUrl ?? "") as string,
    City: (player.city ?? "") as string,
    Age: (player.age ?? "") as string | number,
    Gender: formatPlayerGender(player.gender as string | null | undefined) ?? "",
    "Jersey Number": (player.jerseyNumber ?? "") as string,
    "Jersey Size": player.jerseySize ? jerseySizeLabel(String(player.jerseySize)) : "",
    "Lower Size": (player.lowerSize ?? "") as string,
    Achievements: (player.achievements ?? "") as string,
    "Availability Dates": (player.availabilityDates ?? "") as string,
  });

  if (includeCrichero) {
    row["CricHero URL"] = (player.cricheroUrl ?? "") as string;
  }

  Object.assign(row, {
    "Player Tag": playerTagLabel(player.playerTag as string | null | undefined) ?? "",
    "Tag Team": tagTeamId ? (teamMap[tagTeamId]?.name ?? "") : "",
    "Non-Playing Member": yesNo(player.isNonPlayingMember as boolean | undefined),
    "Selected Bid Value": (player.selectedBidValue ?? "") as string | number,
  });

  if (customQuestions && customQuestions.length > 0) {
    const rawCustomAnswers =
      (player.customAnswers as Record<string, unknown> | undefined) ??
      (player.customAnswersJson as Record<string, unknown> | undefined) ??
      {};
    for (const q of customQuestions) {
      const ans = rawCustomAnswers[q.id];
      if (ans === undefined || ans === null) {
        row[q.label] = "";
      } else if (Array.isArray(ans)) {
        row[q.label] = ans.join(", ");
      } else {
        row[q.label] = typeof ans === "number" ? ans : String(ans);
      }
    }
  }

  if (options?.includePaymentColumns) {
    Object.assign(row, {
      "Registration Payment Status": (player.registrationPaymentStatus ?? "") as string,
      "UTR Number": (player.utrNumber ?? "") as string,
      "Payment Screenshot URL": (player.paymentScreenshotUrl ?? "") as string,
      "Payment Submitted At": formatDate(player.paymentSubmittedAt as string | null | undefined),
    });
  }

  if (options?.includeAuditColumns) {
    Object.assign(row, {
      "Bid Value Source": bidValueSourceLabel(player.bidValueSource as "system" | "player" | null | undefined),
      "WhatsApp Consent": yesNo(player.whatsappConsent as boolean | undefined),
      "WhatsApp Consent At": formatDate(player.whatsappConsentAt as string | null | undefined),
      "WhatsApp Consent Method": (player.whatsappConsentMethod ?? "") as string,
      "Created At": formatDate(player.createdAt as string | null | undefined),
      "Updated At": formatDate(player.updatedAt as string | null | undefined),
    });
  }

  return row;
}

export function buildPlayerExportRows(
  players: Record<string, unknown>[],
  catMap: ExportCategoryMap,
  teamMap: ExportTeamMap,
  sportId?: string | null,
  customQuestions?: RegistrationCustomQuestion[] | null,
  options?: { includeAuditColumns?: boolean },
): Record<string, string | number>[] {
  const includeCrichero = getSportCapabilities(sportId).hasLegacyCricketSpecs;
  const specColumns = collectSpecColumnLabels(players as PlayerSpecSource[]);
  const includePaymentColumns = hasAnyPaymentData(players);
  return players.map((player) =>
    buildRow(player, catMap, teamMap, specColumns, includeCrichero, customQuestions, {
      includePaymentColumns,
      includeAuditColumns: options?.includeAuditColumns ?? false,
    }),
  );
}

export function playerExportRowsToSheetValues(rows: Record<string, string | number>[]): string[][] {
  if (rows.length === 0) {
    return [Object.keys(buildRow({}, {}, {}, [], false))];
  }

  const headers = Object.keys(rows[0]!);
  const data = rows.map((row) =>
    headers.map((header) => {
      const value = row[header];
      if (value === "" || value == null) return "";
      return String(value);
    }),
  );

  return [headers, ...data];
}

export function buildPlayerExportSheetValues(
  players: Record<string, unknown>[],
  catMap: ExportCategoryMap,
  teamMap: ExportTeamMap,
  sportId?: string | null,
  customQuestions?: RegistrationCustomQuestion[] | null,
): string[][] {
  return playerExportRowsToSheetValues(
    buildPlayerExportRows(players, catMap, teamMap, sportId, customQuestions),
  );
}
