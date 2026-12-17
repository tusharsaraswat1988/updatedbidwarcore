/**
 * Single source of truth for frontend → API URL shape.
 *
 * Production / same-origin: relative `/api/...` (static + API on one host).
 * Local Vite dev: same relative paths; vite.config proxies `/api` to the API server.
 */

export {
  computeNextBidAmount,
  validateBidAmount,
  computeLiveManualBidLadder,
  validateManualFloorBid,
  type BidAmountInput,
  type LiveManualBidLadderInput,
  type LiveManualBidLadderResult,
  type ManualBidIncrementChoice,
  type ManualBiddingStage,
  type ValidateManualFloorBidInput,
} from "./auction-bid";

export {
  TRIAL_AUCTION_ELIGIBLE_TEAM_LIMIT,
  TRIAL_AUCTION_PARTICIPATION_ERROR,
  isAuctionLicenseActive,
  isTeamEligibleForTrialAuction,
} from "./auction-trial";

export {
  BID_ACK_TIMEOUT_MS,
  BID_WATCHDOG_MS,
  decideBidMutationApply,
  isBidAckPayload,
  isBidUiBusy,
  logBidLifecycle,
  mergeBidFields,
  nextMonotonicVersion,
  reduceBidUiPhase,
  shouldAcceptMonotonicVersion,
  shouldApplyBidDelta,
  simulateRapidBidVersionRace,
  type BidLifecycleEvent,
  type BidLifecycleLog,
  type BidMutationDecision,
  type BidMutationPayload,
  type BidUiPhase,
} from "./auction-bid-sync";

export {
  computeEffectiveCapacity,
  computePurseRemaining,
  assertCapacityNotBelowUsed,
} from "./purse-capacity";

export {
  computePurseProtection,
  formatPurseProtectionBidError,
  type PurseProtectionInput,
  type PurseProtectionResult,
} from "./purse-protection";

export {
  uiBiddingLimit,
  uiReserveDisplay,
  hasAuthoritativePurseFields,
  shouldPreferEmbeddedTeamPurses,
  selectAuthoritativeTeamPurse,
  resolveOwnerLiveBidFooterPurse,
  resolveOwnerPlayingSquadTotal,
  resolveOwnerSquadRequirement,
  resolveOwnerSquadProgressSummary,
  ownerSquadMinSubline,
  ownerSquadMaxSubline,
  type PurseSnapshotLike,
  type OwnerLiveBidFooterPurse,
  type OwnerSquadRequirement,
  type OwnerSquadProgressSummary,
} from "./purse-protection-expect";

export {
  PURSE_BOOSTER_LED_DURATION_MS,
  createLedPurseBoosterOverlay,
  replayLedPurseBoosterOverlay,
  parseLedPurseBoosterOverlay,
  type LedPurseBoosterOverlay,
  type LedPurseBoosterTeamLine,
} from "./purse-booster-led";

export { parseOptionalEmail } from "./email";

export {
  type BidValueMode,
  type BidValueSource,
  parseBidValueOptions,
  serializeBidValueOptions,
  isPlayerBidValueMode,
  getOrganizerBidOptions,
  shouldShowPlayerBidValueSelector,
  bidValueSourceLabel,
  resolvePlayerBidFields,
  canEditPlayerBidValue,
} from "./bid-value";

export {
  resolveRetainedSpend,
  resolveRetainedPriceForSave,
  type RetainedSpendPlayer,
} from "./retained-price";

export {
  buildTeamReportAuctionRules,
  computeTeamReportPlanningRows,
  describeBidIncrementRules,
  type TeamReportAuctionRules,
} from "./team-report-rules";

export {
  evaluateAuctionRulesPdfReady,
  buildAuctionRulesPdfDocumentModel,
  buildAuctionRulesPdfCategoryOverrides,
  playerSelectionModeLabel,
  type AuctionRulesPdfGateInput,
  type AuctionRulesPdfGateResult,
  type AuctionRulesPdfDocumentModel,
  type AuctionRulesPdfCategoryInput,
  type AuctionRulesPdfCategoryOverride,
} from "./auction-rules-pdf";

export {
  type ReAuctionStrategy,
  type ReAuctionStrategyMode,
  type OpeningBidInput,
  parseReAuctionStrategy,
  serializeReAuctionStrategy,
  resolveOpeningBid,
  validateFixedReAuctionAmount,
  parseReAuctionStrategyFromRequest,
} from "./re-auction-strategy";

export {
  buildPlayerExportRows,
  buildPlayerExportSheetValues,
  playerExportRowsToSheetValues,
  type ExportCategoryMap,
  type ExportTeamMap,
} from "./export-players-rows";

export { formatPlayerGender, formatPlayerGenderForWorkbook, parseWorkbookGenderLabel, WORKBOOK_GENDER_LABELS } from "./player-gender";
export { playerTagLabel } from "./player-tag-label";
export {
  collectSpecColumnLabels,
  resolvePlayerSpecifications,
  type PlayerSpecSource,
} from "./player-spec-export";

export { isPlayerSpecsV2Enabled } from "./player-specs-v2";
export { isPlayerSportProfilesEnabled } from "./player-sport-profiles";

export {
  getIstTodayDateString,
  validateAuctionDate,
  parseAuctionDateString,
  AUCTION_DATE_PAST_ERROR,
  type AuctionDateValidationResult,
} from "./auction-date";

export {
  SCORING_APP_BASE,
  SPORTS_PRODUCT_HOST_BASE,
  scoringAppPath,
  scoringAppHomePath,
  sportsMissionControlPath,
  sportsMissionControlAppPath,
  scoringAppPublicUrl,
  openScoringApp,
} from "./scoring-urls";

export {
  OWNER_APP_BASE,
  ownerJoinPath,
  ownerJoinAppPath,
  ownerDashboardAppPath,
  ownerJoinPublicUrl,
} from "./owner-urls";

export {
  VENUE_MIRROR_TTL_MS,
  evaluateVenueAuctionGuard,
  type VenueAuctionGuardInput,
  type VenueAuctionGuardResult,
} from "./venue-auction-guard";

/** Default API listen port when API_DEV_PROXY_TARGET / PORT are unset in tooling. */
export { DEFAULT_API_DEV_PORT } from "@workspace/platform-core";

/** Default Vite dev port for auction-platform. */
export { DEFAULT_AUCTION_DEV_PORT } from "@workspace/platform-core";

/** Default Vite dev port for owner-app. */
export { DEFAULT_OWNER_DEV_PORT } from "@workspace/platform-core";

/** Default Vite dev port for scoring-app. */
export { DEFAULT_SCORING_DEV_PORT } from "@workspace/platform-core";

/** Default Vite dev port for shared mobile-app (dual-auth shell). */
export { DEFAULT_MOBILE_DEV_PORT } from "@workspace/platform-core";

export {
  API_PREFIX,
  apiUrl,
  apiFetch,
  type ApiFetchOptions,
} from "./api-fetch";

export {
  PLAYER_REGISTRATION_MODES,
  DEFAULT_PLAYER_REGISTRATION_MODE,
  REGISTRATION_CATEGORY_MODES,
  DEFAULT_REGISTRATION_CATEGORY_MODE,
  parsePlayerRegistrationMode,
  resolveEffectivePlayerRegistrationMode,
  isScoringPlayerRegistration,
  isAuctionPlayerRegistration,
  parseRegistrationCategoryMode,
  shouldShowPublicCategorySelect,
  shouldAcceptPublicCategoryId,
  shouldAcceptPublicRegistrationCategoryId,
  shouldShowOrganizerCategoryControls,
  coerceScoringModePlayerStatus,
  resolvePlayerRosterAssignmentType,
  publicRegistrationCategoryIdPayload,
  resolvePublicRegistrationBidFields,
  type PlayerRegistrationMode,
  type RegistrationCategoryMode,
  type PlayerRosterAssignmentType,
} from "./player-registration-mode";

export * from "./jersey-size";
export * from "./lower-size";

export {
  REGISTRATION_MANDATORY_FIELD_KEYS,
  REGISTRATION_PERMANENT_MANDATORY_FIELD_KEYS,
  type RegistrationMandatoryFieldKey,
  REGISTRATION_OPTIONAL_FIELD_KEYS,
  REGISTRATION_CONFIGURABLE_FIELD_KEYS,
  type RegistrationOptionalFieldKey,
  type RegistrationConfigurableFieldKey,
  REGISTRATION_QUESTION_TYPES,
  type RegistrationQuestionType,
  type RegistrationCustomQuestion,
  type RegistrationFieldsConfig,
  REGISTRATION_OPTIONAL_FIELD_LABELS,
  REGISTRATION_CONFIGURABLE_FIELD_LABELS,
  registrationOptionalFieldKeysForSport,
  registrationConfigurableFieldKeysForSport,
  parseRegistrationFieldsConfig,
  buildRegistrationFieldVisibility,
  isRegistrationFieldVisible,
  buildRegistrationFieldRequirements,
  isRegistrationFieldRequired,
  resolveRegistrationFieldRequirementsFromTournament,
  resolveRegistrationFieldVisibilityFromTournament,
  serializeRegistrationFieldsConfig,
  validateRegistrationFieldsUpdate,
  validateMandatoryRegistrationFields,
  sanitizeCustomQuestionOptions,
  parseRegistrationCustomQuestions,
  validateCustomQuestionsDefinition,
  validateCustomAnswers,
} from "./registration-fields";


export {
  CURRENT_CONSENT_NOTICE_VERSION,
  CONSENT_NOTICE_V1,
  type ConsentScope,
  type NoticeLanguageContent,
  type ConsentNoticeSpecification,
  getActiveConsentNotice,
  formatConsentNoticeSummary,
} from "./consent-notice";

export {
  CANONICAL_PRICING_TIERS,
  buildSchemaOrgOffers,
  type CanonicalPricingTier,
} from "./pricing-tiers";

export {
  syncServerClock,
  getServerNowMs,
} from "./server-clock";
