/** Explicit on-air presentation — decoupled from operator UI navigation. */
export type PresentationContextKind = "auction" | "top5" | "team";

/** Resolved lower-third module (includes auction-driven scenes). */
export type BroadcastCurrentContext =
  | "AUCTION"
  | "TOP5"
  | "TEAM"
  | "BREAK"
  | "WAITING"
  | "SUMMARY";

/** Explicit OBS V2 / Ribbon presentation mode. Normal/default state is "ticker". */
export type SponsorPresentationMode = "ticker" | "showcase" | "parade" | "team" | "tournament";

/** Selectable Main LED / OBS banner source without deleting saved custom banner URL. */
export type BannerVariant = "default" | "custom";

/** Persistent 4-screen global takeover payload stored in `obsContextJson`. */
export type GlobalBrandingPayload =
  | {
      kind: "sponsor";
      sponsorId?: string | null;
      sponsorIndex?: number | null;
      name: string;
      logoUrl: string;
      tier?: string | null;
      heading?: string | null;
      details?: string | null;
      seq: number;
    }
  | {
      kind: "bidwar";
      heading?: string | null;
      info?: string | null;
      seq: number;
    };

/** Two-line prize plate. Present only while it is on the auction lower third. */
export type PrizePlate = {
  line1: string;
  line2: string;
};

export type PresentationContext = {
  context: PresentationContextKind;
  selectedTeamId: number | null;
  /** Revision the operator must send back. Missing snapshots are revision 0. */
  revision?: number;
  prize?: PrizePlate | null;
  /** Active sponsor presentation mode when activated by operator ("showcase" | "parade"). */
  sponsorMode?: SponsorPresentationMode | null;
  /** Isolated monotonic sequence for transient 8s Ribbon BIDWAR Branding stinger. */
  ribbonBrandSeq?: number;
  /** Selectable banner variant ("default" BidWar branding vs "custom" uploaded banner). */
  bannerVariant?: BannerVariant | null;
  /** Active persistent 4-screen global sponsor / BidWar branding takeover. */
  globalBranding?: GlobalBrandingPayload | null;
  /** Monotonic sequence across all globalBranding triggers and explicit clears. */
  globalBrandingSeq?: number;
};

export function readSponsorPresentationMode(value: unknown): SponsorPresentationMode | null {
  if (
    value === "showcase" ||
    value === "parade" ||
    value === "team" ||
    value === "tournament"
  ) {
    return value;
  }
  return null;
}

function readPrizePlate(value: unknown): PrizePlate | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const line1 = typeof raw.line1 === "string" ? raw.line1.trim() : "";
  const line2 = typeof raw.line2 === "string" ? raw.line2.trim() : "";
  if (!line1 || line1.length > 100 || !line2 || line2.length > 180) return null;
  return { line1, line2 };
}

export function readBannerVariant(value: unknown): BannerVariant | null {
  if (value === "default" || value === "custom") return value;
  return null;
}

function readOptionalTrimmed(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function readGlobalBranding(value: unknown): GlobalBrandingPayload | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const seq =
    typeof raw.seq === "number" && Number.isInteger(raw.seq) && raw.seq > 0
      ? raw.seq
      : 1;
  if (raw.kind === "sponsor") {
    const name = readOptionalTrimmed(raw.name, 120) ?? "";
    const logoUrl = readOptionalTrimmed(raw.logoUrl, 2000) ?? "";
    if (!name && !logoUrl) return null;
    const sponsorId = readOptionalTrimmed(raw.sponsorId, 120);
    const sponsorIndex =
      typeof raw.sponsorIndex === "number" && Number.isInteger(raw.sponsorIndex) && raw.sponsorIndex >= 0
        ? raw.sponsorIndex
        : null;
    const tier = readOptionalTrimmed(raw.tier, 80);
    const heading = readOptionalTrimmed(raw.heading, 140);
    const details = readOptionalTrimmed(raw.details, 280);
    return {
      kind: "sponsor",
      ...(sponsorId ? { sponsorId } : {}),
      ...(sponsorIndex !== null ? { sponsorIndex } : {}),
      name,
      logoUrl,
      ...(tier ? { tier } : {}),
      ...(heading ? { heading } : {}),
      ...(details ? { details } : {}),
      seq,
    };
  }
  if (raw.kind === "bidwar") {
    const heading = readOptionalTrimmed(raw.heading, 140);
    const info = readOptionalTrimmed(raw.info, 280);
    return {
      kind: "bidwar",
      ...(heading ? { heading } : {}),
      ...(info ? { info } : {}),
      seq,
    };
  }
  return null;
}

export const DEFAULT_PRESENTATION_CONTEXT: PresentationContext = {
  context: "auction",
  selectedTeamId: null,
  revision: 0,
};

function readRevision(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

const PRESENTATION_KINDS = new Set<PresentationContextKind>(["auction", "top5", "team"]);

function normalizeKind(raw: string | undefined): PresentationContextKind {
  if (raw === "top5" || raw === "team") return raw;
  return "auction";
}

/** Parse server snapshot — accepts legacy obsContext payloads. */
export function parsePresentationContext(raw: unknown): PresentationContext {
  if (!raw || typeof raw !== "object") return DEFAULT_PRESENTATION_CONTEXT;
  const value = raw as Record<string, unknown>;

  const revision = readRevision(value.revision);
  const prize = readPrizePlate(value.prize);
  const sponsorMode = readSponsorPresentationMode(value.sponsorMode);
  const ribbonBrandSeq =
    typeof value.ribbonBrandSeq === "number" && Number.isInteger(value.ribbonBrandSeq) && value.ribbonBrandSeq > 0
      ? value.ribbonBrandSeq
      : undefined;
  const bannerVariant = readBannerVariant(value.bannerVariant);
  const globalBranding = readGlobalBranding(value.globalBranding);
  const globalBrandingSeq =
    typeof value.globalBrandingSeq === "number" &&
    Number.isInteger(value.globalBrandingSeq) &&
    value.globalBrandingSeq > 0
      ? value.globalBrandingSeq
      : undefined;
  if (typeof value.context === "string" && PRESENTATION_KINDS.has(value.context as PresentationContextKind)) {
    return {
      context: value.context as PresentationContextKind,
      selectedTeamId: typeof value.selectedTeamId === "number" ? value.selectedTeamId : null,
      revision,
      ...(prize ? { prize } : {}),
      ...(sponsorMode ? { sponsorMode } : {}),
      ...(ribbonBrandSeq ? { ribbonBrandSeq } : {}),
      ...(bannerVariant ? { bannerVariant } : {}),
      ...(globalBranding ? { globalBranding } : {}),
      ...(globalBrandingSeq ? { globalBrandingSeq } : {}),
    };
  }

  // Legacy: { syncWithScreen, screen, selectedTeamId }
  const legacyScreen = typeof value.screen === "string" ? value.screen : undefined;
  const legacyKind =
    legacyScreen === "top5" || legacyScreen === "team" ? legacyScreen : "auction";

  return {
    context: legacyKind,
    selectedTeamId: typeof value.selectedTeamId === "number" ? value.selectedTeamId : null,
    revision,
    ...(sponsorMode ? { sponsorMode } : {}),
    ...(ribbonBrandSeq ? { ribbonBrandSeq } : {}),
    ...(bannerVariant ? { bannerVariant } : {}),
    ...(globalBranding ? { globalBranding } : {}),
    ...(globalBrandingSeq ? { globalBrandingSeq } : {}),
  };
}

export function presentationContextToBroadcast(
  kind: PresentationContextKind,
): Exclude<BroadcastCurrentContext, "BREAK" | "WAITING" | "SUMMARY"> {
  switch (kind) {
    case "top5":
      return "TOP5";
    case "team":
      return "TEAM";
    case "auction":
    default:
      return "AUCTION";
  }
}

export function presentationContextLabel(context: PresentationContextKind): string {
  switch (context) {
    case "top5":
      return "Top 5";
    case "team":
      return "Team Details";
    case "auction":
    default:
      return "Live Auction";
  }
}
