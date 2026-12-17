import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import type { Response } from "express";
import { getSessionSecret } from "./runtime-env";
import {
  authCookieBaseOptions,
  clearAuthCookieVariants,
} from "./auth-cookie-options";

const COOKIE_NAME = "bidwar_auth";
const OAUTH_COOKIE_NAME = "bidwar_oauth";
const OWNER_COOKIE_NAME = "bidwar_owner";
const MEMBER_COOKIE_NAME = "bidwar_member";
const DISPLAY_COOKIE_NAME = "bidwar_display";
const JWT_EXPIRY = 7 * 24 * 60 * 60; // 7 days in seconds
const OAUTH_EXPIRY = 30 * 60; // 30 minutes — complete-profile can take a few steps
const OWNER_SESSION_EXPIRY = JWT_EXPIRY;
const DISPLAY_SESSION_EXPIRY = JWT_EXPIRY;
const MEMBER_SESSION_EXPIRY = 30 * 24 * 60 * 60; // 30 days in seconds

export interface AuthClaims {
  isAdmin?: boolean;
  adminLevel?: "master" | "data_entry";
  organizer?: Record<string, true>;
  /** Tournament Director role — per-tournament match administration. */
  tournamentDirector?: Record<string, true>;
  organizerAccountId?: number;
  email?: string;
  sessionId?: string;
}

export interface OAuthState {
  state?: string;
  next?: string;
  /** Capacitor / native shell — OAuth must finish via custom-scheme handoff. */
  nativeApp?: "android" | "ios";
  pendingGoogleProfile?: {
    name: string;
    email: string;
    googleId: string;
    googleEmail: string;
  };
  pendingGoogleMobile?: string;
  /** Email/mobile signup: OTP verified before password may be set. */
  pendingEmailSignup?: {
    name: string;
    email: string;
    mobile: string;
    otpVerified: boolean;
  };
}

/** Short-lived token bridging Chrome Custom Tabs → WebView session cookie. */
export interface NativeGoogleHandoffClaims {
  purpose: "google_native_handoff";
  organizerAccountId: number;
}

const NATIVE_HANDOFF_EXPIRY = 2 * 60; // 2 minutes

/** Short-lived token proving mobile ownership for public player self-updates. */
export interface PlayerSelfUpdateClaims {
  purpose: "player_self_update";
  tournamentId: number;
  playerId: number;
  mobileNumber: string;
}

const PLAYER_SELF_UPDATE_EXPIRY = 30 * 60; // 30 minutes

export interface OwnerSessionClaims {
  sessionId: string;
  tournamentId: number;
  teamId: number;
  /** Multi-team authorization map: key `${tournamentId}:${teamId}` -> sessionId */
  teams?: Record<string, string>;
}

/** Code-verified display session for venue LED / side screens without organizer login. */
export interface DisplaySessionClaims {
  purpose: "display_session";
  /** Authorized tournament IDs keyed by String(tournamentId) -> true */
  tournaments: Record<string, true>;
}

/** Scorer module JWT — Bearer auth for live scoring. */
export interface ScorerAuthClaims {
  purpose: "scorer";
  scorerId: number;
  sessionId: string;
}

const SCORER_JWT_EXPIRY = 12 * 60 * 60; // 12 hours

function getSecret(): string {
  return getSessionSecret();
}

export function signAuthJwt(claims: AuthClaims): string {
  // Strip JWT-reserved fields (exp, iat, nbf) that may be present when
  // re-signing a previously decoded payload — jsonwebtoken rejects duplicate exp.
  const { exp: _exp, iat: _iat, nbf: _nbf, ...cleanClaims } = claims as AuthClaims & { exp?: unknown; iat?: unknown; nbf?: unknown };
  return jwt.sign(cleanClaims, getSecret(), { expiresIn: JWT_EXPIRY });
}

export function computeTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function verifyAuthJwt(token: string): AuthClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as AuthClaims;
    return payload;
  } catch {
    return null;
  }
}

function stripJwtReservedFields<T extends object>(payload: T): Omit<T, "exp" | "iat" | "nbf"> {
  const { exp: _exp, iat: _iat, nbf: _nbf, ...clean } = payload as T & { exp?: unknown; iat?: unknown; nbf?: unknown };
  return clean as Omit<T, "exp" | "iat" | "nbf">;
}

export function signOAuthJwt(state: OAuthState): string {
  // Re-signing a decoded cookie must not pass through exp/iat — jsonwebtoken rejects duplicate exp.
  const cleanState = stripJwtReservedFields(state as OAuthState & { exp?: unknown; iat?: unknown; nbf?: unknown });
  return jwt.sign(cleanState, getSecret(), { expiresIn: OAUTH_EXPIRY });
}

export function verifyOAuthJwt(token: string): OAuthState | null {
  try {
    const payload = jwt.verify(token, getSecret()) as OAuthState & { exp?: unknown; iat?: unknown; nbf?: unknown };
    return stripJwtReservedFields(payload) as OAuthState;
  } catch {
    return null;
  }
}

export function signOwnerSessionJwt(claims: OwnerSessionClaims): string {
  const clean = stripJwtReservedFields(claims as OwnerSessionClaims & { exp?: unknown; iat?: unknown; nbf?: unknown });
  return jwt.sign(clean, getSecret(), { expiresIn: OWNER_SESSION_EXPIRY });
}

export function signScorerJwt(claims: ScorerAuthClaims): string {
  const clean = stripJwtReservedFields(
    claims as ScorerAuthClaims & { exp?: unknown; iat?: unknown; nbf?: unknown },
  );
  return jwt.sign(clean, getSecret(), { expiresIn: SCORER_JWT_EXPIRY });
}

export function verifyScorerJwt(token: string): ScorerAuthClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as ScorerAuthClaims & {
      exp?: unknown;
      iat?: unknown;
      nbf?: unknown;
    };
    const clean = stripJwtReservedFields(payload) as ScorerAuthClaims;
    if (
      clean.purpose !== "scorer" ||
      typeof clean.scorerId !== "number" ||
      !Number.isFinite(clean.scorerId) ||
      typeof clean.sessionId !== "string" ||
      !clean.sessionId
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function verifyOwnerSessionJwt(token: string): OwnerSessionClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as OwnerSessionClaims & { exp?: unknown; iat?: unknown; nbf?: unknown };
    const clean = stripJwtReservedFields(payload) as OwnerSessionClaims;
    if (
      typeof clean.sessionId !== "string" ||
      typeof clean.tournamentId !== "number" ||
      typeof clean.teamId !== "number"
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function signNativeGoogleHandoffJwt(organizerAccountId: number): string {
  const claims: NativeGoogleHandoffClaims = {
    purpose: "google_native_handoff",
    organizerAccountId,
  };
  return jwt.sign(claims, getSecret(), { expiresIn: NATIVE_HANDOFF_EXPIRY });
}

export function verifyNativeGoogleHandoffJwt(token: string): NativeGoogleHandoffClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as NativeGoogleHandoffClaims & {
      exp?: unknown;
      iat?: unknown;
      nbf?: unknown;
    };
    const clean = stripJwtReservedFields(payload) as NativeGoogleHandoffClaims;
    if (
      clean.purpose !== "google_native_handoff" ||
      typeof clean.organizerAccountId !== "number" ||
      !Number.isFinite(clean.organizerAccountId)
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function signPlayerSelfUpdateJwt(claims: Omit<PlayerSelfUpdateClaims, "purpose">): string {
  const payload: PlayerSelfUpdateClaims = {
    purpose: "player_self_update",
    tournamentId: claims.tournamentId,
    playerId: claims.playerId,
    mobileNumber: claims.mobileNumber,
  };
  return jwt.sign(payload, getSecret(), { expiresIn: PLAYER_SELF_UPDATE_EXPIRY });
}

export function verifyPlayerSelfUpdateJwt(token: string): PlayerSelfUpdateClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as PlayerSelfUpdateClaims & {
      exp?: unknown;
      iat?: unknown;
      nbf?: unknown;
    };
    const clean = stripJwtReservedFields(payload) as PlayerSelfUpdateClaims;
    if (
      clean.purpose !== "player_self_update" ||
      typeof clean.tournamentId !== "number" ||
      !Number.isFinite(clean.tournamentId) ||
      typeof clean.playerId !== "number" ||
      !Number.isFinite(clean.playerId) ||
      typeof clean.mobileNumber !== "string" ||
      !clean.mobileNumber
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

function baseCookieOpts(res: Response, maxAgeSec: number) {
  return authCookieBaseOptions(res, maxAgeSec);
}

/** Remove auth/oauth cookies (host-only and shared-domain variants). */
function clearCookieAllVariants(res: Response, name: string): void {
  clearAuthCookieVariants(res, name);
}

export function setAuthCookie(res: Response, claims: AuthClaims): { token: string; tokenHash: string } {
  clearCookieAllVariants(res, COOKIE_NAME);
  const token = signAuthJwt(claims);
  res.cookie(COOKIE_NAME, token, baseCookieOpts(res, JWT_EXPIRY));
  return { token, tokenHash: computeTokenHash(token) };
}

export function clearAuthCookie(res: Response): void {
  clearCookieAllVariants(res, COOKIE_NAME);
}

export function setOAuthCookie(res: Response, state: OAuthState): void {
  clearCookieAllVariants(res, OAUTH_COOKIE_NAME);
  const token = signOAuthJwt(state);
  res.cookie(OAUTH_COOKIE_NAME, token, baseCookieOpts(res, OAUTH_EXPIRY));
}

export function clearOAuthCookie(res: Response): void {
  clearCookieAllVariants(res, OAUTH_COOKIE_NAME);
}

export interface MemberSessionClaims {
  purpose: "member_session";
  memberId: string;
  sessionId: string;
}

export type PlayerOtpChallengePurpose = "player_claim" | "player_signup" | "player_pin_reset";

export interface PlayerOtpChallengeClaims {
  purpose: PlayerOtpChallengePurpose;
  mobileNumber: string;
  tournamentId?: number;
}

const PLAYER_OTP_CHALLENGE_EXPIRY = 15 * 60; // 15 minutes

export function signMemberSessionJwt(claims: Omit<MemberSessionClaims, "purpose">): string {
  const payload: MemberSessionClaims = {
    purpose: "member_session",
    memberId: claims.memberId,
    sessionId: claims.sessionId,
  };
  return jwt.sign(payload, getSecret(), { expiresIn: MEMBER_SESSION_EXPIRY });
}

export function verifyMemberSessionJwt(token: string): MemberSessionClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as MemberSessionClaims & {
      exp?: unknown;
      iat?: unknown;
      nbf?: unknown;
    };
    const clean = stripJwtReservedFields(payload) as MemberSessionClaims;
    if (
      clean.purpose !== "member_session" ||
      typeof clean.memberId !== "string" ||
      !clean.memberId ||
      typeof clean.sessionId !== "string" ||
      !clean.sessionId
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function signPlayerOtpChallengeJwt(claims: PlayerOtpChallengeClaims): string {
  return jwt.sign(
    {
      purpose: claims.purpose,
      mobileNumber: claims.mobileNumber,
      ...(claims.tournamentId !== undefined ? { tournamentId: claims.tournamentId } : {}),
    },
    getSecret(),
    { expiresIn: PLAYER_OTP_CHALLENGE_EXPIRY },
  );
}

export function verifyPlayerOtpChallengeJwt(
  token: string,
  expectedPurpose: PlayerOtpChallengePurpose,
): PlayerOtpChallengeClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as PlayerOtpChallengeClaims & {
      exp?: unknown;
      iat?: unknown;
      nbf?: unknown;
    };
    const clean = stripJwtReservedFields(payload) as PlayerOtpChallengeClaims;
    if (
      clean.purpose !== expectedPurpose ||
      typeof clean.mobileNumber !== "string" ||
      !clean.mobileNumber
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function setMemberSessionCookie(res: Response, claims: Omit<MemberSessionClaims, "purpose">): void {
  clearCookieAllVariants(res, MEMBER_COOKIE_NAME);
  const token = signMemberSessionJwt(claims);
  res.cookie(MEMBER_COOKIE_NAME, token, baseCookieOpts(res, MEMBER_SESSION_EXPIRY));
}

export function clearMemberSessionCookie(res: Response): void {
  clearCookieAllVariants(res, MEMBER_COOKIE_NAME);
}

export function setOwnerSessionCookie(res: Response, claims: OwnerSessionClaims): void {
  clearCookieAllVariants(res, OWNER_COOKIE_NAME);
  const token = signOwnerSessionJwt(claims);
  res.cookie(OWNER_COOKIE_NAME, token, baseCookieOpts(res, OWNER_SESSION_EXPIRY));
}

export function clearOwnerSessionCookie(res: Response): void {
  clearCookieAllVariants(res, OWNER_COOKIE_NAME);
}

export function signDisplaySessionJwt(claims: Omit<DisplaySessionClaims, "purpose">): string {
  const payload: DisplaySessionClaims = {
    purpose: "display_session",
    tournaments: { ...claims.tournaments },
  };
  return jwt.sign(payload, getSecret(), { expiresIn: DISPLAY_SESSION_EXPIRY });
}

export function verifyDisplaySessionJwt(token: string): DisplaySessionClaims | null {
  try {
    const payload = jwt.verify(token, getSecret()) as DisplaySessionClaims & {
      exp?: unknown;
      iat?: unknown;
      nbf?: unknown;
    };
    const clean = stripJwtReservedFields(payload) as DisplaySessionClaims;
    if (
      clean.purpose !== "display_session" ||
      !clean.tournaments ||
      typeof clean.tournaments !== "object"
    ) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function setDisplaySessionCookie(res: Response, claims: Omit<DisplaySessionClaims, "purpose">): void {
  clearCookieAllVariants(res, DISPLAY_COOKIE_NAME);
  const token = signDisplaySessionJwt(claims);
  res.cookie(DISPLAY_COOKIE_NAME, token, baseCookieOpts(res, DISPLAY_SESSION_EXPIRY));
}

export { COOKIE_NAME, OAUTH_COOKIE_NAME, OWNER_COOKIE_NAME, MEMBER_COOKIE_NAME, DISPLAY_COOKIE_NAME, JWT_EXPIRY };
