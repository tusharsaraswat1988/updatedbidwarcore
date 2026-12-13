import { and, eq, sql } from "drizzle-orm";
import { db, memberAuthIdentitiesTable, membersTable } from "@workspace/db";
import type { Member, MemberAuthIdentity } from "@workspace/db";
import {
  hashMemberPassword,
  verifyMemberPassword,
  revokeAllMemberSessions,
} from "@workspace/db/member-auth";

export const PIN_REGEX = /^\d{4}$/;
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MINUTES = 15;

export function isValidFourDigitPin(pin: string): boolean {
  return PIN_REGEX.test(pin);
}

/**
 * Create or replace the 4-digit Security PIN for a canonical Member.
 * Stored in `member_auth_identities` (provider = "pin", providerSubject = memberId)
 * using salted scrypt hashing. Never stored or logged in plaintext.
 */
export async function setMemberPin(
  memberId: string,
  normalizedMobile: string,
  rawPin: string,
  executor: Pick<typeof db, "select" | "insert" | "update"> = db,
): Promise<MemberAuthIdentity> {
  if (!isValidFourDigitPin(rawPin)) {
    throw new Error("Security PIN must be exactly 4 digits");
  }

  const passwordHash = await hashMemberPassword(rawPin);
  const now = new Date();

  const [existing] = await executor
    .select()
    .from(memberAuthIdentitiesTable)
    .where(
      and(
        eq(memberAuthIdentitiesTable.provider, "pin"),
        eq(memberAuthIdentitiesTable.providerSubject, memberId),
      ),
    )
    .limit(1);

  if (existing) {
    const [updated] = await executor
      .update(memberAuthIdentitiesTable)
      .set({
        normalizedIdentifier: normalizedMobile,
        passwordHash,
        isVerified: true,
        isEnabled: true,
        failedAttempts: 0,
        lockedUntil: null,
        metadataJson: {
          ...(existing.metadataJson ?? {}),
          pinUpdatedAt: now.toISOString(),
        },
        updatedAt: now,
      })
      .where(eq(memberAuthIdentitiesTable.id, existing.id))
      .returning();
    return updated!;
  }

  const [created] = await executor
    .insert(memberAuthIdentitiesTable)
    .values({
      memberId,
      provider: "pin",
      providerSubject: memberId,
      normalizedIdentifier: normalizedMobile,
      passwordHash,
      isVerified: true,
      isEnabled: true,
      failedAttempts: 0,
      lockedUntil: null,
      metadataJson: { pinCreatedAt: now.toISOString() },
    })
    .returning();

  return created!;
}

export async function hasMemberPin(memberId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: memberAuthIdentitiesTable.id })
    .from(memberAuthIdentitiesTable)
    .where(
      and(
        eq(memberAuthIdentitiesTable.provider, "pin"),
        eq(memberAuthIdentitiesTable.providerSubject, memberId),
        eq(memberAuthIdentitiesTable.isEnabled, true),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export type PinVerifyResult =
  | {
      ok: true;
      member: Member;
      authIdentity: MemberAuthIdentity;
    }
  | {
      ok: false;
      status: number;
      code: "INVALID_CREDENTIALS" | "PIN_LOCKED" | "ACCOUNT_LOCKED";
      error: string;
      retryAfterSeconds?: number;
      memberId?: string;
    };

/**
 * Verify a 4-digit PIN for a normalized mobile number with atomic brute-force lockout.
 * Uses generic error messages for missing/invalid credentials so mobile existence is never leaked.
 */
export async function verifyMemberPinWithLockout(
  normalizedMobile: string,
  rawPin: string,
): Promise<PinVerifyResult> {
  if (!isValidFourDigitPin(rawPin)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      error: "Invalid mobile number or Security PIN.",
    };
  }

  const [authIdentity] = await db
    .select()
    .from(memberAuthIdentitiesTable)
    .where(
      and(
        eq(memberAuthIdentitiesTable.provider, "pin"),
        eq(memberAuthIdentitiesTable.normalizedIdentifier, normalizedMobile),
        eq(memberAuthIdentitiesTable.isEnabled, true),
      ),
    )
    .limit(1);

  if (!authIdentity || !authIdentity.passwordHash) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      error: "Invalid mobile number or Security PIN.",
    };
  }

  const [member] = await db
    .select()
    .from(membersTable)
    .where(eq(membersTable.id, authIdentity.memberId))
    .limit(1);

  if (!member || !member.isMobileVerified || member.accountStatus !== "active") {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      error: "Invalid mobile number or Security PIN.",
    };
  }

  const now = new Date();
  if (authIdentity.lockedUntil && authIdentity.lockedUntil > now) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((authIdentity.lockedUntil.getTime() - now.getTime()) / 1000),
    );
    return {
      ok: false,
      status: 429,
      code: "PIN_LOCKED",
      error: "Too many incorrect PIN attempts. Please try again later or use Forgot PIN.",
      retryAfterSeconds,
      memberId: member.id,
    };
  }

  const valid = await verifyMemberPassword(rawPin, authIdentity.passwordHash);
  if (!valid) {
    const nextAttempts = (authIdentity.failedAttempts ?? 0) + 1;
    const shouldLock = nextAttempts >= MAX_PIN_ATTEMPTS;
    const lockedUntil = shouldLock
      ? new Date(now.getTime() + PIN_LOCKOUT_MINUTES * 60 * 1000)
      : null;

    await db
      .update(memberAuthIdentitiesTable)
      .set({
        failedAttempts: sql`${memberAuthIdentitiesTable.failedAttempts} + 1`,
        lockedUntil,
        updatedAt: now,
      })
      .where(eq(memberAuthIdentitiesTable.id, authIdentity.id));

    if (shouldLock) {
      return {
        ok: false,
        status: 429,
        code: "PIN_LOCKED",
        error: "Too many incorrect PIN attempts. Account temporarily locked for 15 minutes. Use Forgot PIN to reset.",
        retryAfterSeconds: PIN_LOCKOUT_MINUTES * 60,
        memberId: member.id,
      };
    }

    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      error: "Invalid mobile number or Security PIN.",
      memberId: member.id,
    };
  }

  if ((authIdentity.failedAttempts ?? 0) > 0 || authIdentity.lockedUntil) {
    await db
      .update(memberAuthIdentitiesTable)
      .set({
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(memberAuthIdentitiesTable.id, authIdentity.id));
  }

  return { ok: true, member, authIdentity };
}

/**
 * Reset a verified member's 4-digit PIN and immediately revoke all existing member sessions.
 */
export async function resetMemberPinAndRevokeSessions(
  memberId: string,
  normalizedMobile: string,
  newPin: string,
): Promise<MemberAuthIdentity> {
  const updated = await setMemberPin(memberId, normalizedMobile, newPin);
  await revokeAllMemberSessions(db, memberId);
  return updated;
}
