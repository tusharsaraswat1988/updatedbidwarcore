/**
 * Sponsor priority — single source of truth for sponsor hierarchy across
 * Auction, Scoring, Streaming, Website, Reports, Mobile, OBS, LED, etc.
 *
 * Tournament sponsors are stored as JSON arrays on `tournaments.sponsor_logos`.
 * Master sponsors (`master_sponsors`) use the same priority fields at row level.
 *
 * Future organiser-controlled visibility (showOnAuctionScreen, etc.) should
 * filter *after* priority ordering via `applySponsorVisibility()` (stub below).
 */

/** Ordered sponsor tiers — extend here when new categories ship. */
export enum SponsorPriorityType {
  TITLE = "TITLE",
  CO_SPONSOR = "CO_SPONSOR",
  LIVE_STREAMING_PARTNER = "LIVE_STREAMING_PARTNER",
  PLATINUM = "PLATINUM",
  GOLD = "GOLD",
  SILVER = "SILVER",
  BRONZE = "BRONZE",
  NORMAL = "NORMAL",
}

/** Fixed designation shown in the sponsor list and on the OBS bug. */
export const LIVE_STREAMING_PARTNER_LABEL = "LIVE STREAMING PARTNER";

/** Lower number = higher display priority within the global sort order. */
export const SPONSOR_TIER_SORT_ORDER: Record<SponsorPriorityType, number> = {
  [SponsorPriorityType.TITLE]: 0,
  [SponsorPriorityType.CO_SPONSOR]: 1,
  [SponsorPriorityType.LIVE_STREAMING_PARTNER]: 2,
  [SponsorPriorityType.PLATINUM]: 3,
  [SponsorPriorityType.GOLD]: 4,
  [SponsorPriorityType.SILVER]: 5,
  [SponsorPriorityType.BRONZE]: 6,
  [SponsorPriorityType.NORMAL]: 7,
};

/** Numeric weight used when comparing sponsors (higher = more prominent). */
export const SPONSOR_TIER_WEIGHT: Record<SponsorPriorityType, number> = {
  [SponsorPriorityType.TITLE]: 700,
  [SponsorPriorityType.CO_SPONSOR]: 600,
  [SponsorPriorityType.LIVE_STREAMING_PARTNER]: 550,
  [SponsorPriorityType.PLATINUM]: 500,
  [SponsorPriorityType.GOLD]: 400,
  [SponsorPriorityType.SILVER]: 300,
  [SponsorPriorityType.BRONZE]: 200,
  [SponsorPriorityType.NORMAL]: 0,
};

export const SPONSOR_VALIDATION_ERRORS = {
  titleLimit: "Only one Title Sponsor is allowed.",
  coSponsorLimit: "Maximum 3 Co Sponsors are allowed.",
  liveStreamingPartnerLimit: "Maximum 2 Live Streaming Partners are allowed.",
  mutualExclusivity: "A sponsor cannot be both Title Sponsor and Co Sponsor.",
  liveStreamingMutualExclusivity:
    "A Live Streaming Partner cannot also be Title Sponsor or Co Sponsor.",
} as const;

/** Tournament / display sponsor entry (JSON in sponsor_logos). */
export interface SponsorLogo {
  url: string;
  name?: string;
  /** Legacy free-text label (e.g. "Title Sponsor") — used for display fallback. */
  type?: string;
  isTitleSponsor?: boolean;
  isCoSponsor?: boolean;
  /** Dedicated OBS slot — designation is fixed to LIVE STREAMING PARTNER. */
  isLiveStreamingPartner?: boolean;
  /** Tie-breaker within the same tier (higher first). */
  sponsorPriority?: number;
  /** Future tier — when set, takes precedence over legacy `type` string. */
  priorityType?: SponsorPriorityType | string;
  /** Cloudinary public_id — stored on upload for safe cleanup on replace/remove. */
  publicId?: string;
  /** Optional stable identifier for selecting/targeting this sponsor across displays. */
  id?: string;
  /** Optional default spotlight heading shown during global sponsor takeover. */
  heading?: string;
  /** Optional default spotlight details/tagline shown during global sponsor takeover. */
  details?: string;
  /** Optional external URL (website, Facebook/Instagram page, etc.) for Fan Page links. */
  websiteUrl?: string;
}

/**
 * Sanitize and normalize a sponsor's optional external URL.
 * Allows only `http:` and `https:` URLs (blocking `javascript:`, `data:`, etc.).
 * Automatically prepends `https://` when a bare domain like `example.com` is entered.
 * Returns `undefined` when blank or invalid.
 */
export function sanitizeSponsorWebsiteUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Reject dangerous or non-http(s) explicit schemes (e.g. javascript:, data:, vbscript:, mailto:, ftp:)
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch && schemeMatch[1].toLowerCase() !== "http" && schemeMatch[1].toLowerCase() !== "https") {
    return undefined;
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    // Require a valid hostname with at least one dot (or localhost) to avoid nonsense strings
    const host = parsed.hostname.toLowerCase();
    if (!host || (!host.includes(".") && host !== "localhost")) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/** Extract a human-readable hostname (without leading `www.`) for redirect confirmations. */
export function getSponsorWebsiteHostname(raw: unknown): string | null {
  const safe = sanitizeSponsorWebsiteUrl(raw);
  if (!safe) return null;
  try {
    return new URL(safe).hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

/** Master sponsor row shape (subset used by validation). */
export interface MasterSponsorPriorityFields {
  isTitleSponsor?: boolean;
  isCoSponsor?: boolean;
  isLiveStreamingPartner?: boolean;
  sponsorPriority?: number;
  priorityType?: SponsorPriorityType | string | null;
}

/**
 * Future visibility engine — not implemented; architecture hook only.
 * Filter sponsors per surface after priority ordering.
 */
export interface SponsorVisibilitySettings {
  showOnAuctionScreen?: boolean;
  showOnScoreboard?: boolean;
  showOnWebsite?: boolean;
  showOnOverlay?: boolean;
  showOnLED?: boolean;
  showOnReports?: boolean;
}

const LEGACY_TYPE_PATTERNS: Array<{ pattern: RegExp; tier: SponsorPriorityType }> = [
  { pattern: /title\s*sponsor/i, tier: SponsorPriorityType.TITLE },
  { pattern: /live\s*stream(?:ing)?\s*(?:partner|sponsor)/i, tier: SponsorPriorityType.LIVE_STREAMING_PARTNER },
  { pattern: /co[\s-]*sponsor/i, tier: SponsorPriorityType.CO_SPONSOR },
  { pattern: /platinum/i, tier: SponsorPriorityType.PLATINUM },
  { pattern: /\bgold\b/i, tier: SponsorPriorityType.GOLD },
  { pattern: /silver/i, tier: SponsorPriorityType.SILVER },
  { pattern: /bronze/i, tier: SponsorPriorityType.BRONZE },
];

function isKnownPriorityType(value: string): value is SponsorPriorityType {
  return Object.values(SponsorPriorityType).includes(value as SponsorPriorityType);
}

function legacyTierFromType(type: string | undefined): SponsorPriorityType | null {
  if (!type?.trim()) return null;
  for (const { pattern, tier } of LEGACY_TYPE_PATTERNS) {
    if (pattern.test(type)) return tier;
  }
  return null;
}

/** Resolve the canonical tier for a sponsor entry. */
export function resolveSponsorPriorityType(
  sponsor: SponsorLogo | MasterSponsorPriorityFields,
): SponsorPriorityType {
  if (sponsor.isTitleSponsor === true) return SponsorPriorityType.TITLE;
  if (sponsor.isCoSponsor === true) return SponsorPriorityType.CO_SPONSOR;
  if (sponsor.isLiveStreamingPartner === true) return SponsorPriorityType.LIVE_STREAMING_PARTNER;

  const explicit = sponsor.priorityType;
  if (typeof explicit === "string" && isKnownPriorityType(explicit)) {
    return explicit;
  }

  const legacyType =
    "type" in sponsor ? legacyTierFromType(sponsor.type) : null;
  if (legacyType) return legacyType;

  return SponsorPriorityType.NORMAL;
}

/** Computed numeric priority for sorting (tier weight + user tie-breaker). */
export function computeSponsorPriorityScore(
  sponsor: SponsorLogo | MasterSponsorPriorityFields,
): number {
  const tier = resolveSponsorPriorityType(sponsor);
  const tierWeight = SPONSOR_TIER_WEIGHT[tier];
  const tieBreaker =
    typeof sponsor.sponsorPriority === "number" && Number.isFinite(sponsor.sponsorPriority)
      ? sponsor.sponsorPriority
      : 0;
  return tierWeight + tieBreaker;
}

/** Normalize raw JSON entry with defaults. */
export function normalizeSponsorEntry(entry: unknown): SponsorLogo | null {
  if (!entry || typeof entry !== "object") return null;
  const e = entry as Record<string, unknown>;
  const url = typeof e.url === "string" ? e.url.trim() : "";
  if (!url) return null;

  const isTitleSponsor = e.isTitleSponsor === true;
  const isCoSponsor = e.isCoSponsor === true;
  const isLiveStreamingPartner = e.isLiveStreamingPartner === true;
  const sponsorPriority =
    typeof e.sponsorPriority === "number" && Number.isFinite(e.sponsorPriority)
      ? e.sponsorPriority
      : 0;

  const priorityType =
    typeof e.priorityType === "string" && isKnownPriorityType(e.priorityType)
      ? e.priorityType
      : undefined;

  const websiteUrl = sanitizeSponsorWebsiteUrl(e.websiteUrl);
  const publicId = typeof e.publicId === "string" ? e.publicId.trim() : "";
  const id = typeof e.id === "string" ? e.id.trim() : "";
  const heading = typeof e.heading === "string" ? e.heading.trim() : "";
  const details = typeof e.details === "string" ? e.details.trim() : "";

  return {
    url,
    name: typeof e.name === "string" ? e.name : "",
    type: typeof e.type === "string" ? e.type : "",
    isTitleSponsor,
    isCoSponsor,
    isLiveStreamingPartner,
    sponsorPriority,
    priorityType,
    ...(publicId ? { publicId } : {}),
    ...(id ? { id } : {}),
    ...(heading ? { heading } : {}),
    ...(details ? { details } : {}),
    ...(websiteUrl ? { websiteUrl } : {}),
  };
}

export function normalizeSponsorLogos(raw: unknown): SponsorLogo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeSponsorEntry)
    .filter((s): s is SponsorLogo => s !== null);
}

export function parseSponsorLogos(json: string | null | undefined): SponsorLogo[] {
  if (!json) return [];
  try {
    return normalizeSponsorLogos(JSON.parse(json));
  } catch {
    return [];
  }
}

export type PrioritizedSponsor = SponsorLogo & {
  priorityType: SponsorPriorityType;
  priorityScore: number;
};

function comparePrioritizedSponsors(a: PrioritizedSponsor, b: PrioritizedSponsor): number {
  const tierDiff =
    SPONSOR_TIER_SORT_ORDER[a.priorityType] - SPONSOR_TIER_SORT_ORDER[b.priorityType];
  if (tierDiff !== 0) return tierDiff;

  const scoreDiff = b.priorityScore - a.priorityScore;
  if (scoreDiff !== 0) return scoreDiff;

  const nameA = a.name?.trim() ?? "";
  const nameB = b.name?.trim() ?? "";
  return nameA.localeCompare(nameB);
}

/**
 * Return sponsors sorted by priority hierarchy:
 * Title → Co Sponsors → Live Streaming Partner → Platinum → Gold → Silver → Bronze → Normal
 */
export function getSponsorsByPriority(
  sponsors: readonly SponsorLogo[],
): PrioritizedSponsor[] {
  return sponsors
    .map((sponsor) => {
      const priorityType = resolveSponsorPriorityType(sponsor);
      return {
        ...sponsor,
        priorityType,
        priorityScore: computeSponsorPriorityScore(sponsor),
      };
    })
    .toSorted(comparePrioritizedSponsors);
}

/** Primary (highest-priority) sponsor for single-logo slots. */
export function getPrimarySponsor(
  sponsors: readonly SponsorLogo[],
): PrioritizedSponsor | null {
  const ordered = getSponsorsByPriority(sponsors);
  return ordered[0] ?? null;
}

export type SponsorValidationResult =
  | { ok: true }
  | { ok: false; error: string };

/** Validate sponsor list for create / update / bulk update. */
export function validateSponsorList(
  sponsors: readonly SponsorLogo[],
): SponsorValidationResult {
  let titleCount = 0;
  let coCount = 0;
  let liveStreamingCount = 0;

  for (const sponsor of sponsors) {
    const isTitle = sponsor.isTitleSponsor === true;
    const isCo = sponsor.isCoSponsor === true;
    const isLive = sponsor.isLiveStreamingPartner === true;
    const tier = resolveSponsorPriorityType(sponsor);

    if (isTitle && isCo) {
      return { ok: false, error: SPONSOR_VALIDATION_ERRORS.mutualExclusivity };
    }
    if ((isTitle || isCo) && isLive) {
      return { ok: false, error: SPONSOR_VALIDATION_ERRORS.liveStreamingMutualExclusivity };
    }
    if (isTitle) titleCount += 1;
    else if (isCo) coCount += 1;
    else if (isLive || tier === SponsorPriorityType.LIVE_STREAMING_PARTNER) {
      liveStreamingCount += 1;
    }
  }

  if (titleCount > 1) {
    return { ok: false, error: SPONSOR_VALIDATION_ERRORS.titleLimit };
  }
  if (coCount > 3) {
    return { ok: false, error: SPONSOR_VALIDATION_ERRORS.coSponsorLimit };
  }
  if (liveStreamingCount > 2) {
    return { ok: false, error: SPONSOR_VALIDATION_ERRORS.liveStreamingPartnerLimit };
  }

  return { ok: true };
}

/** Validate and normalize sponsor JSON string for API persistence. */
export function validateAndSerializeSponsorLogos(
  json: string | null | undefined,
): SponsorValidationResult & { serialized?: string | null } {
  if (json == null || json === "") {
    return { ok: true, serialized: null };
  }

  const sponsors = parseSponsorLogos(json);
  const validation = validateSponsorList(sponsors);
  if (!validation.ok) return validation;

  return { ok: true, serialized: JSON.stringify(sponsors) };
}

/** Validate master sponsor row fields (global master_sponsors table). */
export function validateMasterSponsorPriority(
  input: MasterSponsorPriorityFields,
  existingSponsors: readonly MasterSponsorPriorityFields[],
  excludeId?: string,
): SponsorValidationResult {
  const merged = [
    ...existingSponsors.filter((s) => {
      if (!excludeId) return true;
      return (s as { id?: string }).id !== excludeId;
    }),
    input,
  ];

  const asLogos: SponsorLogo[] = merged.map((s) => ({
    url: "placeholder",
    isTitleSponsor: s.isTitleSponsor === true,
    isCoSponsor: s.isCoSponsor === true,
    isLiveStreamingPartner: s.isLiveStreamingPartner === true,
    sponsorPriority: s.sponsorPriority ?? 0,
    priorityType: s.priorityType ?? undefined,
  }));

  return validateSponsorList(asLogos);
}

/** Ticker label — names only; sponsors without a name are omitted. */
export function formatSponsorTickerSegment(logo: SponsorLogo): string | null {
  const name = logo.name?.trim();
  return name || null;
}

/** True when this sponsor owns the permanent OBS Live Streaming Partner slot. */
export function isLiveStreamingPartnerLogo(
  sponsor: SponsorLogo | MasterSponsorPriorityFields,
): boolean {
  return resolveSponsorPriorityType(sponsor) === SponsorPriorityType.LIVE_STREAMING_PARTNER;
}

/** All Live Streaming Partners in priority order. */
export function findLiveStreamingPartners(
  sponsors: readonly SponsorLogo[],
): PrioritizedSponsor[] {
  return getSponsorsByPriority(sponsors).filter((sponsor) =>
    isLiveStreamingPartnerLogo(sponsor),
  );
}

/** First Live Streaming Partner in priority order, if the list has one. */
export function findLiveStreamingPartner(
  sponsors: readonly SponsorLogo[],
): PrioritizedSponsor | null {
  return findLiveStreamingPartners(sponsors)[0] ?? null;
}

export function buildSponsorTickerText(logos: readonly SponsorLogo[]): string {
  const ordered = getSponsorsByPriority(logos);
  const names = ordered.map(formatSponsorTickerSegment).filter((n): n is string => !!n);
  if (!names.length) return "";
  return names.join(" • ") + " • ";
}

/**
 * Central branding service — extend with visibility filtering when the
 * organiser-controlled visibility engine ships.
 */
export const brandingService = {
  getSponsorsByPriority,
  getPrimarySponsor,
  validateSponsorList,
  parseSponsorLogos,
  normalizeSponsorLogos,
  resolveSponsorPriorityType,
  computeSponsorPriorityScore,
} as const;
