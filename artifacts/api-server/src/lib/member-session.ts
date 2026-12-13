import type { Request, Response } from "express";
import { db } from "@workspace/db";
import type { Member, MemberSession } from "@workspace/db";
import { validateMemberSession } from "@workspace/db/member-auth";
import {
  MEMBER_COOKIE_NAME,
  verifyMemberSessionJwt,
  clearMemberSessionCookie,
} from "./jwt";
import { logger } from "./logger";

export type AuthenticatedMemberContext = {
  member: Member;
  session: MemberSession;
};

/**
 * Resolve the authenticated canonical Member from the HttpOnly `bidwar_member` cookie.
 * Always validates against the server-side `member_sessions` table (revocation + expiry).
 * Never grants organizer, team-owner, or admin privileges.
 */
export async function resolveAuthenticatedMember(
  req: Request,
  res?: Response,
): Promise<AuthenticatedMemberContext | null> {
  const token = req.cookies?.[MEMBER_COOKIE_NAME];
  if (typeof token !== "string" || token.length === 0) {
    return null;
  }

  const claims = verifyMemberSessionJwt(token);
  if (!claims) {
    if (res) clearMemberSessionCookie(res);
    return null;
  }

  try {
    const validated = await validateMemberSession(db, claims.sessionId);
    if (validated.member.id !== claims.memberId) {
      if (res) clearMemberSessionCookie(res);
      return null;
    }
    return validated;
  } catch (err) {
    logger.debug({ err, sessionId: claims.sessionId }, "Member session validation failed");
    if (res) clearMemberSessionCookie(res);
    return null;
  }
}
