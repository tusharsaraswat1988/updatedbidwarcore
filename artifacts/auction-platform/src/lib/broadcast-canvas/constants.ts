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
  headerLogoTop: 48,
  headerLogoMaxHeight: 74,
  headerLogoMaxWidth: 340,
  tournamentNameTop: 140,
  tournamentNameNoLogoTop: 84,
  tournamentNameSize: 64,
  tournamentNameMaxWidth: 940,
  dividerTop: 312,
  dividerHeight: 2,
  /** Sponsor spotlight — calibrated inside 80px/100px LED safe zones */
  sponsorKickerTop: 350,
  sponsorKickerOffset: 0,
  sponsorKickerSize: 42,
  sponsorStageTop: 422,
  sponsorStageWidth: 912,
  sponsorStageHeight: 600,
  sponsorLogoTop: 422,
  sponsorLogoWidth: 912,
  sponsorLogoMaxHeight: 600,
  sponsorIdentityTop: 1054,
  sponsorNameTop: 1054,
  sponsorNameGap: 26,
  sponsorNameSize: 98,
  sponsorCategoryTop: 1290,
  sponsorCategorySize: 42,
  sponsorDockTop: 1484,
  sponsorFooterTop: 1776,
  sponsorFooterSize: 32,
  /** Player profile — calibrated inside 80px/100px LED safe margins */
  profileHeaderHeight: 204,
  profileLogoTop: 44,
  profileLogoMaxHeight: 56,
  profileLogoMaxWidth: 320,
  profileTitleTopWithLogo: 114,
  profileTitleTopNoLogo: 84,
  profileTitleSize: 52,
  profileTitleMaxWidth: 940,
  profileLiveDotTop: 52,
  profileLiveDotRight: 60,
  playerPhotoTop: 252,
  playerPhotoHeight: 728,
  playerSerialTop: 272,
  playerSerialRight: 48,
  playerSpecsTop: 980,
  playerSpecsPaddingY: 28,
  playerBidTop: 1180,
  playerBidAmountSize: 112,
  playerTimerRight: 48,
  statusBadgeTop: 1506,
  emptyStateTop: 820,
} as const;

/** Broadcast sponsor carousel timing (ms). */
export const SPONSOR_CAROUSEL_HOLD_MS = 7000;
export const SPONSOR_CAROUSEL_FADE_MS = 550;
