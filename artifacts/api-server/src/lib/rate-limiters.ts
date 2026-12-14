import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { Request, Response } from "express";
import { logger } from "./logger";

const disabled = process.env.RATE_LIMIT_DISABLED === "true";
const isDev = process.env.NODE_ENV !== "production";

function authLimit(): number {
  const configured = Number(process.env.RATE_LIMIT_AUTH_MAX ?? 100);
  return isDev ? Math.max(configured, 500) : configured;
}

/**
 * Returns true for auction-related endpoints that must NEVER be rate-limited.
 *
 * Auction operations run at 2-3 requests/second per bidder, with polling on
 * 4+ screens every 1 second. Any rate limit here would freeze a live auction.
 * Admin PATCH edits on players/teams are also time-critical during bidding.
 */
export function isAuctionEndpoint(req: Request): boolean {
  const p = req.path;
  return (
    p.includes("/auction") ||
    p.includes("/owner/") ||
    p.includes("/display") ||
    p.includes("/cheer") ||
    (req.method === "PATCH" && p.includes("/players/")) ||
    (req.method === "PATCH" && p.includes("/teams/"))
  );
}

/** Auth routes use dedicated tier-2 limiters — skip the global catch-all. */
export function isAuthEndpoint(req: Request): boolean {
  return req.path.includes("/auth/");
}

function onLimitReached(req: Request, _res: Response, limitName: string) {
  logger.warn(
    { method: req.method, path: req.path, ip: req.ip },
    `rate-limit: ${limitName} exceeded`,
  );
}

/**
 * TIER 1 — Global catch-all (2500 req / 15 min per IP).
 * Skips auction and auth endpoints — those have dedicated limiters.
 */
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_GLOBAL_MAX ?? 2500),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) => disabled || isAuctionEndpoint(req) || isAuthEndpoint(req),
  message: { error: "Too many requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "global");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * TIER 2 — Auth / login endpoints (100 attempts / 15 min per IP; 500 in dev).
 * Applied directly to admin login, organizer login, and account login routes.
 * Prevents brute-force credential stuffing.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: authLimit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many login attempts, please try again in 15 minutes." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "auth");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * OTP send limiter (3 requests / 5 min per IP).
 * Tighter than auth because each send triggers a paid Twilio SMS.
 */
export const otpSendLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_OTP_SEND_MAX ?? 8),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many OTP requests, please wait 5 minutes." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "otp-send");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * OTP verify limiter (10 attempts / 15 min per IP).
 * Prevents brute-forcing 6-digit OTP codes.
 */
export const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_OTP_VERIFY_MAX ?? 10),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many verification attempts, please try again in 15 minutes." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "otp-verify");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * TIER 3 — Heavy DB operations: export (60 req / 15 min per IP; relaxed for admins).
 */
export const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) return isDev ? 500 : 200;
    const configured = Number(process.env.RATE_LIMIT_EXPORT_MAX ?? 60);
    return isDev ? Math.max(configured, 200) : configured;
  },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) => disabled || (!!req.jwtUser?.isAdmin && req.jwtUser?.adminLevel === "master"),
  message: { error: "Too many export requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "export");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * TIER 3 — Heavy DB operations: reports / search (300 req / 15 min per IP; bypassed for master admins).
 */
export const heavyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) return isDev ? 1000 : 500;
    const configured = Number(process.env.RATE_LIMIT_HEAVY_MAX ?? 300);
    return isDev ? Math.max(configured, 500) : configured;
  },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) => disabled || (!!req.jwtUser?.isAdmin && req.jwtUser?.adminLevel === "master"),
  message: { error: "Too many requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "heavy");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Cheer limiter (30 req / min per IP).
 * Audience cheers are fun but not critical — light cap to prevent spam.
 */
export const cheerLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_CHEER_MAX ?? 30),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Slow down on the cheering!" },
  handler(req, res, next, options) {
    onLimitReached(req, res, "cheer");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Push-subscribe limiter (5 subscriptions / 10 min per IP).
 * Each call writes a DB row; prevent device/endpoint spam from
 * unauthenticated callers.
 */
export const pushSubscribeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_PUSH_SUBSCRIBE_MAX ?? 5),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many subscription requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "push-subscribe");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Owner onboarding lookup (15 req / 15 min per IP).
 * Read-only but exposes which tournaments a mobile is registered in.
 */
export const ownerLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_OWNER_LOOKUP_MAX ?? 15),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many lookup attempts, please try again in 15 minutes." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "owner-lookup");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Tournament insights limiter (30 req / 15 min per IP).
 * Responses are cached server-side; this prevents LLM cost abuse.
 */
export const insightsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_INSIGHTS_MAX ?? 30),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many insight requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "insights");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Public Contact Us form limiter (8 submits / 15 min per IP).
 * Keeps inquiry inbox usable and blocks automated spam bursts.
 */
export const contactFormLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_CONTACT_MAX ?? 8),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many contact requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "contact-form");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Public "Talk to us !" live chat widget limiter (60 req / min per IP).
 * Generous for interactive multi-turn chatting while blocking automated floods.
 */
export const webChatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_WEB_CHAT_MAX ?? 60),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many chat messages, please slow down for a moment." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "web-chat");
    res.status(options.statusCode).json(options.message);
  },
});

function mobileKey(req: Request): string {
  const raw = String(req.body?.mobileNumber ?? req.body?.mobile ?? req.query?.mobile ?? "").replace(/\D/g, "");
  const norm = raw.length >= 10 ? raw.slice(-10) : "";
  return norm ? `mob:${norm}` : `ip:${req.ip ?? "unknown"}`;
}

export const otpMobileSendLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_OTP_MOBILE_SEND_MAX ?? 4),
  keyGenerator: mobileKey,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many OTP requests for this mobile number. Please wait 10 minutes." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "otp-mobile-send");
    res.status(options.statusCode).json(options.message);
  },
});

export const otpMobileVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_OTP_MOBILE_VERIFY_MAX ?? 8),
  keyGenerator: mobileKey,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many verification attempts for this mobile number. Please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "otp-mobile-verify");
    res.status(options.statusCode).json(options.message);
  },
});

export const pinVerifyIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_PIN_IP_MAX ?? 20),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many PIN verification attempts. Please try again in 15 minutes." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "pin-verify-ip");
    res.status(options.statusCode).json(options.message);
  },
});

export const pinVerifyMobileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_PIN_MOBILE_MAX ?? 8),
  keyGenerator: mobileKey,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many PIN attempts for this mobile number. Please wait or use Forgot PIN." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "pin-verify-mobile");
    res.status(options.statusCode).json(options.message);
  },
});

export const identityReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_IDENTITY_REPORT_MAX ?? 5),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many identity reports submitted. Please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "identity-report");
    res.status(options.statusCode).json(options.message);
  },
});

function normalizedIpKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? "unknown");
}

function uploadOrganizerIds(req: Request): string[] {
  const org = req.jwtUser?.organizer;
  if (!org || typeof org !== "object" || Array.isArray(org)) return [];
  return Object.entries(org)
    .filter(([k, v]) => /^\d+$/.test(k) && v === true)
    .map(([k]) => k)
    .sort();
}

function hasStandaloneTournamentOrganizer(req: Request): boolean {
  return !req.jwtUser?.organizerAccountId && uploadOrganizerIds(req).length > 0;
}

/**
 * Tier 3 — Upload endpoints: two-layer rate limiting.
 *
 * Layer 1: Per-IP safety cap applied to EVERY upload request.
 *   Dynamic ceiling so admins (500), organizer accounts (150), and standalone
 *   tournament-password organizers (50) are not inadvertently capped by the
 *   anonymous/unscoped IP threshold (20).
 * Layer 2: Per-account / per-principal limit applied to authenticated callers
 *   (admin, organizer account, and standalone tournament-password organizer).
 *
 * Both limiters run independently; if either limit is exceeded, the request
 * is rejected with 429.
 *
 * Note: Uses express-rate-limit's default in-memory store. In multi-instance
 * production deployments, limits are enforced per process rather than globally.
 */
export const uploadLimiterIP = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) {
      return Number(process.env.RATE_LIMIT_UPLOAD_ADMIN_MAX ?? 500);
    }
    if (req.jwtUser?.organizerAccountId) {
      return Number(process.env.RATE_LIMIT_UPLOAD_ORGANIZER_IP_MAX ?? 150);
    }
    if (hasStandaloneTournamentOrganizer(req)) {
      return Number(process.env.RATE_LIMIT_UPLOAD_TOURNEY_IP_MAX ?? 50);
    }
    return Number(process.env.RATE_LIMIT_UPLOAD_IP_MAX ?? 20);
  },
  keyGenerator: (req) => `ip:${normalizedIpKey(req)}`,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many upload requests from this IP, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "upload-ip");
    res.status(options.statusCode).json(options.message);
  },
});

export const uploadLimiterAccount = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) {
      return Number(process.env.RATE_LIMIT_UPLOAD_ADMIN_MAX ?? 500);
    }
    if (req.jwtUser?.organizerAccountId) {
      return Number(process.env.RATE_LIMIT_UPLOAD_ORGANIZER_MAX ?? 100);
    }
    if (hasStandaloneTournamentOrganizer(req)) {
      return Number(process.env.RATE_LIMIT_UPLOAD_TOURNEY_MAX ?? 50);
    }
    return Number(process.env.RATE_LIMIT_UPLOAD_IP_MAX ?? 20);
  },
  keyGenerator: (req) => {
    if (req.jwtUser?.organizerAccountId) return `acc:${req.jwtUser.organizerAccountId}`;
    if (req.jwtUser?.isAdmin) return `admin:${normalizedIpKey(req)}`;
    const tourneyIds = uploadOrganizerIds(req);
    if (tourneyIds.length > 0) return `tourney:${tourneyIds.join(",")}`;
    return `ip:${normalizedIpKey(req)}`;
  },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) =>
    disabled ||
    (!req.jwtUser?.organizerAccountId &&
      !req.jwtUser?.isAdmin &&
      !hasStandaloneTournamentOrganizer(req)),
  message: { error: "Too many upload requests from this account, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "upload-account");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Tier 3 — Public registration photo uploads: IP-based limiting only.
 * Public endpoint (no auth), so IP-based limiting is the primary rate control.
 */
export const registrationPhotoLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.RATE_LIMIT_UPLOAD_PLAYER_PHOTO_MAX ?? 10),
  keyGenerator: (req) => `ip:${normalizedIpKey(req)}`,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many photo upload requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "registration-photo");
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * Tier 3 — Public registration receipt uploads: IP-based limiting only.
 * Public endpoint (no auth), so IP-based limiting is the only available signal.
 */
export const registrationReceiptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.RATE_LIMIT_UPLOAD_RECEIPT_MAX ?? 5),
  keyGenerator: (req) => `ip:${normalizedIpKey(req)}`,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many receipt upload requests, please try again later." },
  handler(req, res, next, options) {
    onLimitReached(req, res, "registration-receipt");
    res.status(options.statusCode).json(options.message);
  },
});
