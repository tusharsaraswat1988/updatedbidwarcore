import type { SponsorPriorityType } from "@/lib/sponsor-logo";
import type { GlobalBrandingPayload } from "@/lib/presentation-context";

/**
 * Primary Stage Ribbon LED display states.
 */
export type RibbonDisplayState =
  | "TOURNAMENT_BRANDING"
  | "TEAM_SPONSOR_SHOWCASE"
  | "PLAYER_INTRO"
  | "PLAYER_SOLD"
  | "PLAYER_UNSOLD"
  | "PLAYER_DEFERRED"
  | "BIDWAR_BRANDING"
  | "GLOBAL_BRANDING";

export type RibbonShowcaseKind = "team" | "sponsor" | "sponsor-marquee";

export type RibbonEventType =
  | "PLAYER_INTRO"
  | "PLAYER_SOLD"
  | "PLAYER_UNSOLD"
  | "PLAYER_DEFERRED";

export type RibbonThemeId = "ipl-style";

export type RibbonMappingMode = "contain" | "top-left" | "stretch";

/**
 * Hardware / physical canvas configuration.
 * Never hardcode an assumed LED vendor pixel resolution.
 */
export interface RibbonHardwareConfig {
  /** Optional physical pixel width supplied by LED vendor (null = responsive). */
  pixelWidth: number | null;
  /** Optional physical pixel height supplied by LED vendor (null = responsive). */
  pixelHeight: number | null;
  /** Nominal physical aspect ratio (default 10:1 for 20ft x 2ft fascia). */
  aspectRatio: number;
  /** True when aspect ratio or dimensions were explicitly pinned via URL params. */
  hasExplicitRatio?: boolean;
  /**
   * How the ribbon canvas maps onto the browser/HDMI viewport:
   * - "contain": centered letterboxed 10:1 preview (or 100% fill if viewport is already >= 6:1).
   * - "top-left": anchored at (0, 0) at exact pixel/ratio size for 1:1 LED processor crop mapping.
   * - "stretch": fills 100vw x 100vh with vertical pre-compensation for LED processors that stretch 16:9 HDMI to 10:1 physical LED.
   */
  mappingMode: RibbonMappingMode;
  /** Optional X/Y pixel offset when mappingMode is "top-left". */
  offsetX: number;
  offsetY: number;
  /** Optional vertical fine-tune multiplier (default 1.0) for venue processor calibration. */
  stretchY?: number;
  /** Horizontal safe margin as a percentage of ribbon width. */
  safePaddingXPercent: number;
  /** Vertical safe margin as a percentage of ribbon height. */
  safePaddingYPercent: number;
}

export const DEFAULT_RIBBON_HARDWARE_CONFIG: RibbonHardwareConfig = {
  pixelWidth: null,
  pixelHeight: null,
  aspectRatio: 10,
  hasExplicitRatio: false,
  mappingMode: "contain",
  offsetX: 0,
  offsetY: 0,
  safePaddingXPercent: 1.8,
  safePaddingYPercent: 4,
};

/**
 * Configurable durations (milliseconds) for idle rotation and event takeovers.
 */
export interface RibbonTimingConfig {
  brandingDurationMs: number;
  teamSponsorDurationMs: number;
  /** Stage 1 NEW PLAYER announcement duration (ms). Default 2000ms. */
  playerIntroAnnouncementMs: number;
  /** Stage 2 Player Reveal minimum duration (ms). Default 10000ms. */
  playerIntroDurationMs: number;
  soldDurationMs: number;
  unsoldDurationMs: number;
  deferredDurationMs: number;
}

export const DEFAULT_RIBBON_TIMING_CONFIG: RibbonTimingConfig = {
  brandingDurationMs: 7000,
  teamSponsorDurationMs: 6000,
  playerIntroAnnouncementMs: 2000,
  playerIntroDurationMs: 10000,
  soldDurationMs: 6500,
  unsoldDurationMs: 6000,
  deferredDurationMs: 6000,
};

export interface RibbonTeamItem {
  id: string;
  name: string;
  short: string;
  color: string;
  logoUrl: string | null;
  /** Registered team owner name(s) from the teams table, if present. */
  ownerName?: string | null;
  /** Optional team-level sponsor label if present on team metadata. */
  sponsorName?: string | null;
  sponsorLogoUrl?: string | null;
}

export interface RibbonSponsorItem {
  id: string;
  name: string;
  logoUrl: string | null;
  tier: SponsorPriorityType;
  /** Exact category/tag label from existing BIDWAR sponsor record. */
  categoryLabel: string;
  /** Numeric weight from @workspace/branding/sponsor-priority (higher = more prominent). */
  weight: number;
}

export interface RibbonPlayerPayload {
  id: string;
  name: string;
  role: string;
  city: string;
  photoUrl: string | null;
  serialNo: number | null;
  categoryName: string | null;
  basePriceLabel: string | null;
}

export interface RibbonOutcomePayload {
  playerId: string;
  playerName: string;
  photoUrl: string | null;
  role?: string | null;
  serialNo?: number | null;
  amountLabel?: string | null;
  amountValue?: number | null;
  teamName?: string | null;
  teamShort?: string | null;
  teamLogoUrl?: string | null;
  teamColor?: string | null;
}

export interface RibbonEvent {
  /** Unique deduplication key for this event occurrence. */
  eventId: string;
  type: RibbonEventType;
  /** Monotonic event version or timestamp from SSE/state when available. */
  sequence: number;
  timestampMs: number;
  player?: RibbonPlayerPayload;
  outcome?: RibbonOutcomePayload;
}

export type RibbonIntroStage = "announcement" | "reveal";

export interface RibbonControllerSnapshot {
  activeState: RibbonDisplayState;
  /** Which single entity is featured during TEAM_SPONSOR_SHOWCASE (never both at once). */
  showcaseKind: RibbonShowcaseKind;
  /** Active stage during PLAYER_INTRO ("announcement" 2s -> "reveal" 10s+). */
  introStage: RibbonIntroStage;
  /** Monotonic render key so repeated identical states re-trigger animations cleanly. */
  transitionKey: string;
  /** Currently active team index (guaranteed fair round-robin across all teams). */
  teamIndex: number;
  /** Currently active sponsor index (tier-ordered). */
  sponsorIndex: number;
  /** Current transient event payload when in an event state. */
  activeEvent: RibbonEvent | null;
  /** Whether an event is currently overriding idle rotation. */
  isEventActive: boolean;
  /** Active persistent 4-screen global branding payload when active. */
  globalBranding?: GlobalBrandingPayload | null;
}

/**
 * Theme contract — separates visual design tokens from the event engine.
 * Future themes only need to implement this interface and register in themes/index.ts.
 */
export interface RibbonThemeDefinition {
  id: RibbonThemeId;
  name: string;
  description: string;
  cssClassName: string;
  vars: Record<string, string>;
}
