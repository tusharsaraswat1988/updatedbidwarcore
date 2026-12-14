import type { SponsorLogo } from "../contracts";

export type SponsorTierRank = "title" | "co" | "other";

/** Preserve authoritative sponsor priority order: title -> co -> associate/live_streaming. */
const TIER_ORDER: Record<SponsorLogo["tier"], number> = {
  title: 0,
  co: 1,
  associate: 2,
  live_streaming: 3,
};

/**
 * Remove duplicate sponsor entries so Showcase/Parade never show the same
 * sponsor twice on the same page unless they represent genuinely distinct records.
 */
export function deduplicateSponsors(sponsors: SponsorLogo[]): SponsorLogo[] {
  const seen = new Set<string>();
  const result: SponsorLogo[] = [];
  for (const s of sponsors) {
    if (!s?.name?.trim() && !s?.logoUrl?.trim()) continue;
    const key = [
      s.id?.trim().toLowerCase() || "",
      s.tier,
      (s.name || "").trim().toLowerCase(),
      (s.logoUrl || "").trim().toLowerCase(),
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(s);
  }
  return result;
}

export function orderSponsorsForPresentation(sponsors: SponsorLogo[]): SponsorLogo[] {
  if (!sponsors || sponsors.length === 0) return [];
  return deduplicateSponsors(sponsors)
    .map((sponsor, originalIndex) => ({ sponsor, originalIndex }))
    .sort((a, b) => {
      const rankDiff = (TIER_ORDER[a.sponsor.tier] ?? 9) - (TIER_ORDER[b.sponsor.tier] ?? 9);
      return rankDiff !== 0 ? rankDiff : a.originalIndex - b.originalIndex;
    })
    .map(({ sponsor }) => sponsor);
}

export function resolveSponsorTierRank(sponsor: SponsorLogo): SponsorTierRank {
  if (sponsor.tier === "title") return "title";
  if (sponsor.tier === "co") return "co";
  return "other";
}

export function resolveSponsorCategoryLabel(sponsor: SponsorLogo): string {
  const custom = sponsor.label?.trim();
  if (custom) return custom.toUpperCase();
  if (sponsor.tier === "title") return "TITLE SPONSOR";
  if (sponsor.tier === "co") return "CO-SPONSOR";
  if (sponsor.tier === "live_streaming") return "LIVE STREAMING PARTNER";
  return "OFFICIAL PARTNER";
}

/**
 * Group ordered sponsors into balanced showcase pages of 4 to 6 cards.
 * Avoids leaving a lone orphan card when possible.
 */
export function groupSponsorsForShowcase(
  sponsors: SponsorLogo[],
  preferredPageSize = 5,
): SponsorLogo[][] {
  const ordered = orderSponsorsForPresentation(sponsors);
  if (ordered.length === 0) return [];

  const pageSize = Math.min(6, Math.max(4, Math.round(preferredPageSize)));
  if (ordered.length <= 6) {
    return [ordered];
  }

  const groups: SponsorLogo[][] = [];
  for (let i = 0; i < ordered.length; i += pageSize) {
    groups.push(ordered.slice(i, i + pageSize));
  }

  // Avoid a tiny trailing group of 1-2 items by rebalancing with previous group when <= 6.
  if (groups.length >= 2) {
    const last = groups[groups.length - 1];
    const prev = groups[groups.length - 2];
    if (last && prev && last.length <= 2 && prev.length + last.length <= 6) {
      groups.splice(groups.length - 2, 2, [...prev, ...last]);
    } else if (last && prev && last.length === 1 && prev.length >= 5) {
      const moved = prev.pop();
      if (moved) last.unshift(moved);
    }
  }

  return groups;
}
