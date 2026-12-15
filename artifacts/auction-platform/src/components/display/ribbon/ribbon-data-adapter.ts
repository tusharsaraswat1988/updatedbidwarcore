import {
  getSponsorsByPriority,
  parseSponsorLogos,
  resolveSponsorPriorityType,
  SponsorPriorityType,
  type SponsorLogo,
} from "@/lib/sponsor-logo";
import { SPONSOR_TIER_WEIGHT } from "@workspace/api-base/sponsor-priority";
import type { LedTeam } from "@/lib/led-view/types";
import type { RibbonSponsorItem, RibbonTeamItem } from "./types";

const DEFAULT_TIER_LABEL: Record<SponsorPriorityType, string> = {
  [SponsorPriorityType.TITLE]: "TITLE SPONSOR",
  [SponsorPriorityType.CO_SPONSOR]: "CO-SPONSOR",
  [SponsorPriorityType.LIVE_STREAMING_PARTNER]: "LIVE STREAMING PARTNER",
  [SponsorPriorityType.PLATINUM]: "PLATINUM PARTNER",
  [SponsorPriorityType.GOLD]: "GOLD PARTNER",
  [SponsorPriorityType.SILVER]: "SILVER PARTNER",
  [SponsorPriorityType.BRONZE]: "BRONZE PARTNER",
  [SponsorPriorityType.NORMAL]: "OFFICIAL PARTNER",
};

/**
 * Build deterministic, priority-ordered sponsor list directly from the existing
 * BIDWAR tournament `sponsorLogos` JSON using @workspace/branding/sponsor-priority.
 * Never hardcodes sponsor names or invents fake categories.
 */
export function buildRibbonSponsors(
  rawSponsorLogos: string | null | undefined,
): RibbonSponsorItem[] {
  const parsed: SponsorLogo[] = parseSponsorLogos(rawSponsorLogos);
  if (parsed.length === 0) return [];

  const prioritized = getSponsorsByPriority(parsed);
  return prioritized.map((sponsor, idx) => {
    const tier = resolveSponsorPriorityType(sponsor);
    const customLabel = sponsor.type?.trim();
    const categoryLabel = (customLabel && customLabel.length > 0
      ? customLabel
      : DEFAULT_TIER_LABEL[tier]
    ).toUpperCase();

    return {
      id: `${tier}:${sponsor.name ?? ""}:${sponsor.url ?? idx}:${idx}`,
      name: sponsor.name?.trim() || "Official Partner",
      logoUrl: sponsor.url?.trim() || null,
      tier,
      categoryLabel,
      weight: SPONSOR_TIER_WEIGHT[tier] ?? 0,
    };
  });
}

/**
 * Append any team-level sponsors (from team metadata) as dedicated single-sponsor
 * entries so they also rotate one-at-a-time on their own strip, never paired
 * side-by-side with another sponsor or team.
 */
export function buildAllRibbonSponsors(
  rawSponsorLogos: string | null | undefined,
  teams: RibbonTeamItem[],
): RibbonSponsorItem[] {
  const tournamentSponsors = buildRibbonSponsors(rawSponsorLogos);
  const teamSponsors: RibbonSponsorItem[] = [];
  for (const team of teams) {
    if (!team.sponsorName && !team.sponsorLogoUrl) continue;
    teamSponsors.push({
      id: `team-sponsor:${team.id}`,
      name: team.sponsorName?.trim() || `${team.name} Sponsor`,
      logoUrl: team.sponsorLogoUrl || null,
      tier: SponsorPriorityType.NORMAL,
      categoryLabel: `${team.short} TEAM SPONSOR`.toUpperCase(),
      weight: 0,
    });
  }
  return [...tournamentSponsors, ...teamSponsors];
}

/**
 * Build complete registered team list for the Ribbon showcase.
 * Every registered team is included — never skipped when logoUrl is missing.
 * Reads real `ownerName` from the authoritative teams API response.
 */
export function buildRibbonTeams(
  ledTeams: LedTeam[],
  rawTeams?: Array<{
    id?: number;
    ownerName?: string | null;
    themeJson?: Record<string, unknown> | null;
  }> | null,
): RibbonTeamItem[] {
  if (!ledTeams || ledTeams.length === 0) return [];

  const metaByTeamId = new Map<
    string,
    { ownerName: string | null; themeJson: Record<string, unknown> | null }
  >();
  if (rawTeams) {
    for (const t of rawTeams) {
      if (t.id == null) continue;
      const owner =
        typeof t.ownerName === "string" && t.ownerName.trim()
          ? t.ownerName.trim()
          : null;
      const theme =
        t.themeJson && typeof t.themeJson === "object" ? t.themeJson : null;
      metaByTeamId.set(String(t.id), { ownerName: owner, themeJson: theme });
    }
  }

  return ledTeams.map((team) => {
    const entry = metaByTeamId.get(team.id);
    const meta = entry?.themeJson ?? null;
    const sponsorName =
      typeof meta?.sponsorName === "string" && meta.sponsorName.trim()
        ? meta.sponsorName.trim()
        : null;
    const sponsorLogoUrl =
      typeof meta?.sponsorLogoUrl === "string" && meta.sponsorLogoUrl.trim()
        ? meta.sponsorLogoUrl.trim()
        : null;

    return {
      id: team.id,
      name: team.name,
      short: team.short || team.name.slice(0, 3).toUpperCase(),
      color: team.color || "#3B82F6",
      logoUrl: team.logoUrl || null,
      ownerName: entry?.ownerName ?? null,
      sponsorName,
      sponsorLogoUrl,
    };
  });
}

export type SponsorVisualTier =
  | "title"
  | "co"
  | "streaming"
  | "platinum"
  | "gold"
  | "silver"
  | "bronze"
  | "partner";

/**
 * Return visual prominence tier for sponsor layout treatment across ALL
 * existing BIDWAR sponsor categories.
 */
export function getSponsorVisualTier(tier: SponsorPriorityType): SponsorVisualTier {
  switch (tier) {
    case SponsorPriorityType.TITLE:
      return "title";
    case SponsorPriorityType.CO_SPONSOR:
      return "co";
    case SponsorPriorityType.LIVE_STREAMING_PARTNER:
      return "streaming";
    case SponsorPriorityType.PLATINUM:
      return "platinum";
    case SponsorPriorityType.GOLD:
      return "gold";
    case SponsorPriorityType.SILVER:
      return "silver";
    case SponsorPriorityType.BRONZE:
      return "bronze";
    case SponsorPriorityType.NORMAL:
    default:
      return "partner";
  }
}

/**
 * Preload image URLs silently so live ribbon transitions never flash blank frames.
 */
export function preloadRibbonImages(urls: Array<string | null | undefined>): void {
  if (typeof Image === "undefined") return;
  const seen = new Set<string>();
  for (const raw of urls) {
    const url = raw?.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }
}
