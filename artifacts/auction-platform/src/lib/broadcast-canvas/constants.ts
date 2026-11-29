/** Fixed vertical design canvas — 1080x1920 (9:16), scaled for 1:2 side LED screens. */
export const BROADCAST_CANVAS_WIDTH = 1080;
export const BROADCAST_CANVAS_HEIGHT = 1920;
export const BROADCAST_CANVAS_ASPECT = 9 / 16;
/** Human-readable production aspect for organiser Links UI */
export const BROADCAST_CANVAS_ASPECT_LABEL = "1:2" as const;

/** LED safe margins — important content must stay inside. */
export const BROADCAST_SAFE_TOP = 80;
export const BROADCAST_SAFE_BOTTOM = 100;
export const BROADCAST_SAFE_LEFT = 60;
export const BROADCAST_SAFE_RIGHT = 60;

export const BROADCAST_SAFE_CONTENT = {
  left: BROADCAST_SAFE_LEFT,
  top: BROADCAST_SAFE_TOP,
  width: BROADCAST_CANVAS_WIDTH - BROADCAST_SAFE_LEFT - BROADCAST_SAFE_RIGHT,
  height: BROADCAST_CANVAS_HEIGHT - BROADCAST_SAFE_TOP - BROADCAST_SAFE_BOTTOM,
} as const;

/** Shared side-LED layout coordinates (px, canvas-relative). */
export const SIDE_LED_LAYOUT = {
  headerLogoTop: 12,
  headerLogoMaxHeight: 100,
  headerLogoMaxWidth: 440,
  tournamentNameTop: 136,
  tournamentNameSize: 84,
  tournamentNameMaxWidth: 960,
  dividerTop: 285,
  dividerHeight: 2,
  /** Sponsor spotlight — vertically centered for portrait LED totems / P1/P2/P3 screens */
  sponsorKickerTop: 440,
  sponsorKickerOffset: 0,
  sponsorKickerSize: 48,
  sponsorLogoTop: 520,
  sponsorLogoWidth: 880,
  sponsorLogoMaxHeight: 680,
  sponsorNameTop: 1260,
  sponsorNameGap: 60,
  sponsorNameSize: 112,
  sponsorCategoryTop: 1435,
  sponsorCategorySize: 46,
  sponsorFooterTop: 1840,
  sponsorFooterSize: 34,
  /** Player profile — compact header so portrait can own ~55–60% of the stack */
  profileHeaderHeight: 200,
  profileLogoTop: 6,
  profileLogoMaxHeight: 56,
  profileLogoMaxWidth: 320,
  profileTitleTopWithLogo: 96,
  profileTitleTopNoLogo: 16,
  profileTitleSize: 52,
  profileTitleMaxWidth: 960,
  profileLiveDotTop: 28,
  profileLiveDotRight: 48,
  playerPhotoTop: 252,
  playerPhotoHeight: 728,
  playerSerialTop: 272,
  playerSerialRight: 48,
  playerSpecsTop: 980,
  playerSpecsPaddingY: 28,
  playerBidTop: 1180,
  playerBidAmountSize: 112,
  playerTimerRight: 48,
  statusBadgeTop: 1780,
  emptyStateTop: 820,
} as const;

/** Broadcast sponsor carousel timing (ms). */
export const SPONSOR_CAROUSEL_HOLD_MS = 7000;
export const SPONSOR_CAROUSEL_FADE_MS = 850;
