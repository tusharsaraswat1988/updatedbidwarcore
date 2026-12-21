/** LED overlay fields written by operator Team / Player / Top5 / Banner / MAIN. */
export type LedOverlayMode = "off" | "team" | "player" | "top5" | "banner";

export type LedOverlaySessionPatch = {
  displayOverlay: "team" | "player" | "top5" | "banner" | null;
  teamPurseViewActive: boolean;
  fortuneWheelActive: false;
  wheelSpinning: false;
};

type LedOverlayRememberedPatch = Pick<LedOverlaySessionPatch, "displayOverlay" | "teamPurseViewActive">;

/** Keep the latest overlay on in-flight rebuilds so a stale DB read cannot revert Top 5. */
export const LED_OVERLAY_PATCH_TTL_MS = 3_000;

type OverlayPatchEntry = {
  patch: LedOverlayRememberedPatch;
  expiresAt: number;
};

const overlayPatches = new Map<number, OverlayPatchEntry>();

export function ledOverlaySessionPatch(mode: LedOverlayMode): LedOverlaySessionPatch {
  const overlay = mode === "off" ? null : mode;
  return {
    displayOverlay: overlay,
    teamPurseViewActive: overlay !== null,
    fortuneWheelActive: false,
    wheelSpinning: false,
  };
}

export function overlayModeFromPresentationContext(
  context: "auction" | "top5" | "team",
): LedOverlayMode {
  if (context === "top5") return "top5";
  if (context === "team") return "team";
  return "off";
}

/** Two-line prize plate held on the auction lower third until the operator closes it. */
export type PrizePlate = {
  line1: string;
  line2: string;
};

/** Explicit OBS V2 / Ribbon presentation mode. Default/idle is "ticker". */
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

export type PresentationContextState = {
  context: "auction" | "top5" | "team";
  selectedTeamId: number | null;
  /** Monotonic presentation revision. Missing persisted values are revision 0. */
  revision: number;
  /** Present only while a prize plate is on air. Omitted when idle so older snapshots stay unchanged. */
  prize?: PrizePlate | null;
  /** Present only when operator activates showcase/parade. Omitted when "ticker" so older snapshots stay unchanged. */
  sponsorMode?: SponsorPresentationMode | null;
  /** Isolated monotonic sequence for transient 8s Ribbon BIDWAR Branding stinger (never affects OBS/Main/Side LED). */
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

export function readPrizePlate(value: unknown): PrizePlate | null {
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

/** Drop an idle prize or ticker sponsorMode so persisted JSON keeps the original fields. */
export function presentationRecord(state: PresentationContextState): PresentationContextState {
  const base: PresentationContextState = {
    context: state.context,
    selectedTeamId: state.selectedTeamId,
    revision: state.revision,
  };
  const withPrize = state.prize ? { ...base, prize: state.prize } : base;
  const activeSponsorMode = readSponsorPresentationMode(state.sponsorMode);
  const withSponsorMode = activeSponsorMode ? { ...withPrize, sponsorMode: activeSponsorMode } : withPrize;
  const withRibbonBrand =
    typeof state.ribbonBrandSeq === "number" && Number.isInteger(state.ribbonBrandSeq) && state.ribbonBrandSeq > 0
      ? { ...withSponsorMode, ribbonBrandSeq: state.ribbonBrandSeq }
      : withSponsorMode;
  const bannerVariant = readBannerVariant(state.bannerVariant);
  const withBanner = bannerVariant ? { ...withRibbonBrand, bannerVariant } : withRibbonBrand;
  const globalBranding = readGlobalBranding(state.globalBranding);
  const withGlobalBranding = globalBranding ? { ...withBanner, globalBranding } : withBanner;
  return typeof state.globalBrandingSeq === "number" &&
    Number.isInteger(state.globalBrandingSeq) &&
    state.globalBrandingSeq > 0
    ? { ...withGlobalBranding, globalBrandingSeq: state.globalBrandingSeq }
    : withGlobalBranding;
}

export const DEFAULT_PRESENTATION_CONTEXT_STATE: PresentationContextState = {
  context: "auction",
  selectedTeamId: null,
  revision: 0,
};

function readPresentationRevision(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

/** Parse persisted `obsContextJson` (current or legacy `{ screen }` payloads). */
export function parsePersistedPresentationContext(raw: unknown): PresentationContextState {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      return { ...DEFAULT_PRESENTATION_CONTEXT_STATE };
    }
  }
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_PRESENTATION_CONTEXT_STATE };
  }
  const parsed = value as Record<string, unknown>;
  const selectedTeamId = typeof parsed.selectedTeamId === "number" ? parsed.selectedTeamId : null;
  const revision = readPresentationRevision(parsed.revision);
  const prize = readPrizePlate(parsed.prize);
  const sponsorMode = readSponsorPresentationMode(parsed.sponsorMode);
  const ribbonBrandSeq =
    typeof parsed.ribbonBrandSeq === "number" && Number.isInteger(parsed.ribbonBrandSeq) && parsed.ribbonBrandSeq > 0
      ? parsed.ribbonBrandSeq
      : undefined;
  const bannerVariant = readBannerVariant(parsed.bannerVariant);
  const globalBranding = readGlobalBranding(parsed.globalBranding);
  const globalBrandingSeq =
    typeof parsed.globalBrandingSeq === "number" &&
    Number.isInteger(parsed.globalBrandingSeq) &&
    parsed.globalBrandingSeq > 0
      ? parsed.globalBrandingSeq
      : undefined;
  if (typeof parsed.context === "string") {
    return presentationRecord({
      context: parsed.context === "top5" || parsed.context === "team" ? parsed.context : "auction",
      selectedTeamId,
      revision,
      prize,
      sponsorMode,
      ribbonBrandSeq,
      bannerVariant,
      globalBranding,
      globalBrandingSeq,
    });
  }
  const screen = typeof parsed.screen === "string" ? parsed.screen : undefined;
  return presentationRecord({
    context: screen === "top5" || screen === "team" ? screen : "auction",
    selectedTeamId,
    revision,
    prize,
    sponsorMode,
    ribbonBrandSeq,
    bannerVariant,
    globalBranding,
    globalBrandingSeq,
  });
}

/**
 * LED TEAM / PLAYER / TOP 5 / BANNER stay independent of OBS.
 * LED MAIN VIEW is the canonical live-auction screen — OBS must follow it back.
 */
export function presentationContextAfterLedOverlay(
  mode: LedOverlayMode,
  current: PresentationContextState,
): PresentationContextState {
  if (mode === "off") {
    return presentationRecord({
      context: "auction",
      selectedTeamId: current.selectedTeamId,
      revision: current.revision + 1,
      prize: current.prize ?? null,
      sponsorMode: current.sponsorMode ?? null,
      ribbonBrandSeq: current.ribbonBrandSeq,
      bannerVariant: current.bannerVariant ?? null,
      globalBranding: current.globalBranding ?? null,
      globalBrandingSeq: current.globalBrandingSeq,
    });
  }
  return current;
}

export type LiveAuctionSessionWrite = LedOverlaySessionPatch & {
  obsContextJson: string;
};

/**
 * Fields to persist when a player is put on the block.
 * LED Team / Player / Top 5 / Banner and OBS Top 5 / Team Details all return
 * to the live auction together. The selected team is kept for the next Team view.
 */
export function liveAuctionSessionWrite(currentObsJson: unknown): LiveAuctionSessionWrite {
  const presentationContext = presentationContextAfterLedOverlay(
    "off",
    parsePersistedPresentationContext(currentObsJson),
  );
  return {
    ...ledOverlaySessionPatch("off"),
    obsContextJson: JSON.stringify(presentationContext),
  };
}

export function rememberLedOverlayPatch(
  tournamentId: number,
  patch: LedOverlayRememberedPatch,
  ttlMs = LED_OVERLAY_PATCH_TTL_MS,
): void {
  overlayPatches.set(tournamentId, {
    patch: {
      displayOverlay: patch.displayOverlay,
      teamPurseViewActive: patch.teamPurseViewActive,
    },
    expiresAt: Date.now() + ttlMs,
  });
}

export function applyRememberedLedOverlayPatch<T extends Record<string, unknown>>(
  tournamentId: number,
  state: T,
): T {
  const entry = overlayPatches.get(tournamentId);
  if (!entry) return state;
  if (Date.now() >= entry.expiresAt) {
    overlayPatches.delete(tournamentId);
    return state;
  }
  Object.assign(state, entry.patch);
  return state;
}

export function resetLedOverlayPatchesForTests(): void {
  overlayPatches.clear();
}
