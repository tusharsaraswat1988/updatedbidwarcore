/**
 * BIDWAR IPL Style OBS V2 — Phase 4.2
 * Centralized Sponsor Zone Orchestration & Visibility Matrix.
 *
 * Single authoritative source of truth for all sponsor zones.
 * All zones derive visibility from this pure matrix so competing local
 * booleans or stale timers can never cause duplicate sponsor rendering.
 */

import type { SponsorPresentationMode } from "@/lib/presentation-context";

export type SponsorOrchestrationState = "normal" | "showcase" | "parade";

export interface SponsorZoneVisibilityOptions {
  /** Whether the bottom footer ticker is enabled by broadcast configuration. */
  showTicker?: boolean;
  /** Whether at least one eligible `live_streaming` sponsor exists. */
  hasLiveStreamingSponsors?: boolean;
  /** Whether the header sponsor slot is configured (default true). */
  headerConfigured?: boolean;
  /** Whether the floating right-side card is enabled (default true). */
  enableFloatingRight?: boolean;
}

export interface SponsorZoneVisibility {
  state: SponsorOrchestrationState;
  /** Zone A — Top-right header sponsor slot (title / co / live streaming per existing header rules). */
  headerSponsor: boolean;
  /** Zone B — Bottom full-width sponsor / outcome ticker. */
  footerTicker: boolean;
  /** Zone C — Floating right-side rotating sponsor highlight above the footer. */
  floatingRightCard: boolean;
  /** Zone D — Left-side periodic Live Streaming Sponsor card. */
  leftLiveSponsorCard: boolean;
  /** Expanded Showcase (4–6 cards/page). */
  expandedShowcase: boolean;
  /** Expanded Parade (single sequential sponsor from the left). */
  expandedParade: boolean;
}

export function toSponsorOrchestrationState(
  mode: SponsorPresentationMode | null | undefined,
): SponsorOrchestrationState {
  if (mode === "showcase") return "showcase";
  if (mode === "parade") return "parade";
  return "normal";
}

/**
 * Authoritative Visibility Matrix:
 *
 * | Sponsor Zone          | Normal                | Showcase | Parade  |
 * |-----------------------|-----------------------|----------|---------|
 * | Header sponsor        | Configured            | Configured | Configured |
 * | Footer ticker         | Visible if enabled    | Hidden   | Hidden  |
 * | Floating right card   | Normal rules          | Hidden   | Hidden  |
 * | Left live sponsor     | Periodic if eligible  | Hidden   | Hidden  |
 * | Expanded showcase     | Hidden                | Visible  | Hidden  |
 * | Expanded parade       | Hidden                | Hidden   | Visible |
 */
export function resolveSponsorZoneVisibility(
  mode: SponsorPresentationMode | null | undefined,
  options: SponsorZoneVisibilityOptions = {},
): SponsorZoneVisibility {
  const state = toSponsorOrchestrationState(mode);
  const {
    showTicker = true,
    hasLiveStreamingSponsors = false,
    headerConfigured = true,
    enableFloatingRight = true,
  } = options;

  if (state === "showcase") {
    return {
      state,
      headerSponsor: headerConfigured,
      footerTicker: false,
      floatingRightCard: false,
      leftLiveSponsorCard: false,
      expandedShowcase: true,
      expandedParade: false,
    };
  }

  if (state === "parade") {
    return {
      state,
      headerSponsor: headerConfigured,
      footerTicker: false,
      floatingRightCard: false,
      leftLiveSponsorCard: false,
      expandedShowcase: false,
      expandedParade: true,
    };
  }

  return {
    state: "normal",
    headerSponsor: headerConfigured,
    footerTicker: showTicker,
    floatingRightCard: enableFloatingRight,
    leftLiveSponsorCard: hasLiveStreamingSponsors,
    expandedShowcase: false,
    expandedParade: false,
  };
}
