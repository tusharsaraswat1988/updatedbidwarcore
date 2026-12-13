import { Router, type Request, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  globalPlayersTable,
  membersTable,
  playerSportProfilesTable,
} from "@workspace/db";
import { createMemberSession, revokeMemberSession } from "@workspace/db/member-auth";
import { parseIndianMobile } from "@workspace/api-base/mobile";
import { parseOptionalEmail } from "@workspace/api-base/email";
import {
  otpSendLimiter,
  otpVerifyLimiter,
  otpMobileSendLimiter,
  otpMobileVerifyLimiter,
  pinVerifyIpLimiter,
  pinVerifyMobileLimiter,
} from "../lib/rate-limiters";
import {
  sendOtp as bulkSmsOtpSend,
  verifyOtp as bulkSmsOtpVerify,
} from "../lib/bulksms-otp";
import {
  setMemberSessionCookie,
  clearMemberSessionCookie,
  signPlayerOtpChallengeJwt,
  verifyPlayerOtpChallengeJwt,
  type PlayerOtpChallengePurpose,
} from "../lib/jwt";
import { resolveAuthenticatedMember } from "../lib/member-session";
import { findTournamentIdByRegistrationCode } from "../lib/registration-code";
import {
  isValidFourDigitPin,
  verifyMemberPinWithLockout,
  resetMemberPinAndRevokeSessions,
} from "../lib/player-pin-service";
import {
  lookupPlayerIdentityStatus,
  getClaimCandidateAfterOtp,
  claimLegacyPlayerIdentity,
  loadAuthenticatedMemberPlayerProfile,
} from "../lib/player-identity-service";
import { auditLog } from "../lib/audit-service";
import { playerGenderSchema } from "../lib/player-gender-schema";

const router = Router();

const otpPurposeSchema = z.enum(["player_claim", "player_signup", "player_pin_reset"]);

function clientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0]?.trim() ?? null;
  if (Array.isArray(forwarded)) return forwarded[0] ?? null;
  return req.socket?.remoteAddress ?? null;
}

/**
 * Public-safe identity state lookup by mobile number.
 * Never returns PII (name, email, photo, etc.) prior to authentication.
 */
router.get("/player-identity/status", async (req: Request, res: Response) => {
  const mobileParsed = parseIndianMobile(String(req.query.mobile ?? ""));
  if (!mobileParsed.ok) {
    res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
    return;
  }

  let tournamentId: number | undefined;
  const code = String(req.query.code ?? "").trim();
  if (code) {
    const resolved = await findTournamentIdByRegistrationCode(code);
    if (resolved) tournamentId = resolved;
  }

  const result = await lookupPlayerIdentityStatus(mobileParsed.normalized, tournamentId);
  res.json(result);
});

/**
 * Send purpose-bound OTP for player claim, new player signup, or PIN reset.
 * Rate-limited by both IP and mobile number.
 */
router.post(
  "/player-identity/otp/send",
  otpSendLimiter,
  otpMobileSendLimiter,
  async (req: Request, res: Response) => {
    const schema = z.object({
      mobileNumber: z.string().min(1),
      purpose: otpPurposeSchema,
      code: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid request" });
      return;
    }

    const mobileParsed = parseIndianMobile(parsed.data.mobileNumber);
    if (!mobileParsed.ok) {
      res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
      return;
    }

    const result = await bulkSmsOtpSend(mobileParsed.normalized, parsed.data.purpose);
    if (!result.success) {
      res.status(503).json({
        error: result.error ?? "Unable to send OTP right now. Please try again in a moment.",
      });
      return;
    }

    res.json({ ok: true });
  },
);

/**
 * Verify purpose-bound OTP.
 * Returns a short-lived, purpose-bound challenge token (and safe claim candidate if purpose === "player_claim").
 */
router.post(
  "/player-identity/otp/verify",
  otpVerifyLimiter,
  otpMobileVerifyLimiter,
  async (req: Request, res: Response) => {
    const schema = z.object({
      mobileNumber: z.string().min(1),
      otp: z.string().length(6).regex(/^\d{6}$/, "OTP must be 6 digits"),
      purpose: otpPurposeSchema,
      code: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "OTP must be 6 digits" });
      return;
    }

    const mobileParsed = parseIndianMobile(parsed.data.mobileNumber);
    if (!mobileParsed.ok) {
      res.status(400).json({ error: mobileParsed.error, field: "mobileNumber" });
      return;
    }

    const otpResult = await bulkSmsOtpVerify(
      mobileParsed.normalized,
      parsed.data.otp,
      parsed.data.purpose,
    );
    if (!otpResult.success) {
      res.status(400).json({ error: otpResult.error ?? "Invalid or expired OTP" });
      return;
    }

    let tournamentId: number | undefined;
    if (parsed.data.code) {
      const resolved = await findTournamentIdByRegistrationCode(parsed.data.code);
      if (resolved) tournamentId = resolved;
    }

    const otpChallengeToken = signPlayerOtpChallengeJwt({
      purpose: parsed.data.purpose as PlayerOtpChallengePurpose,
      mobileNumber: mobileParsed.normalized,
      tournamentId,
    });

    auditLog(req, {
      category: "auth",
      action: "player_identity.otp_verified",
      summary: `Player OTP verified (${parsed.data.purpose})`,
      tournamentId: tournamentId ?? null,
      metadata: { purpose: parsed.data.purpose },
      actor: {
        type: "player_member",
        label: "Player OTP Verification",
        ip: clientIp(req),
        userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
      },
    });

    if (parsed.data.purpose === "player_claim") {
      const claimCandidate = await getClaimCandidateAfterOtp(mobileParsed.normalized);
      res.json({
        ok: true,
        otpChallengeToken,
        claimCandidate,
      });
      return;
    }

    res.json({
      ok: true,
      otpChallengeToken,
    });
  },
);

/**
 * Explicitly claim an unambiguous legacy Global Player profile after OTP verification
 * and set a 4-digit Security PIN.
 */
router.post("/player-identity/claim", async (req: Request, res: Response) => {
  const schema = z.object({
    otpChallengeToken: z.string().min(1),
    pin: z.string().regex(/^\d{4}$/, "Security PIN must be exactly 4 digits"),
    confirmClaim: z.literal(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid OTP verification, confirmation, and 4-digit PIN are required." });
    return;
  }

  const challenge = verifyPlayerOtpChallengeJwt(parsed.data.otpChallengeToken, "player_claim");
  if (!challenge) {
    res.status(401).json({ error: "OTP verification expired or invalid. Please verify OTP again." });
    return;
  }

  const outcome = await claimLegacyPlayerIdentity({
    normalizedMobile: challenge.mobileNumber,
    pin: parsed.data.pin,
    ipAddress: clientIp(req),
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
  });

  if (!outcome.ok) {
    res.status(outcome.status).json({ error: outcome.error, code: outcome.code });
    return;
  }

  setMemberSessionCookie(res, {
    memberId: outcome.member.id,
    sessionId: outcome.session.id,
  });

  auditLog(req, {
    category: "auth",
    action: "player_identity.claimed",
    summary: `Legacy Global Player ${outcome.globalPlayer.id} claimed and PIN created`,
    resource: { type: "global_player", id: outcome.globalPlayer.id },
    metadata: {
      memberId: outcome.member.id,
      globalPlayerId: outcome.globalPlayer.id,
      ownershipStatus: outcome.globalPlayer.ownershipStatus,
    },
    actor: {
      type: "player_member",
      id: outcome.member.id,
      label: outcome.member.displayName,
      sessionId: outcome.session.id,
      ip: clientIp(req),
      userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
    },
  });

  const profile = await loadAuthenticatedMemberPlayerProfile(
    outcome.member.id,
    challenge.tournamentId,
  );
  res.json({ ok: true, ...profile });
});

/**
 * Authenticate an existing verified player using mobile number + 4-digit Security PIN.
 */
router.post(
  "/player-identity/pin/login",
  pinVerifyIpLimiter,
  pinVerifyMobileLimiter,
  async (req: Request, res: Response) => {
    const schema = z.object({
      mobileNumber: z.string().min(1),
      pin: z.string().min(1),
      code: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Mobile number and 4-digit PIN are required." });
      return;
    }

    const mobileParsed = parseIndianMobile(parsed.data.mobileNumber);
    if (!mobileParsed.ok) {
      res.status(401).json({ error: "Invalid mobile number or Security PIN." });
      return;
    }

    const result = await verifyMemberPinWithLockout(mobileParsed.normalized, parsed.data.pin);
    if (!result.ok) {
      auditLog(req, {
        category: "auth",
        action: result.code === "PIN_LOCKED" ? "player_pin.locked" : "player_pin.failed",
        outcome: "denied",
        severity: result.code === "PIN_LOCKED" ? "warning" : "info",
        summary: `Player PIN authentication ${result.code === "PIN_LOCKED" ? "locked" : "failed"}`,
        metadata: { code: result.code, memberId: result.memberId ?? null },
        actor: {
          type: "player_member",
          id: result.memberId ?? null,
          label: "Player PIN Login",
          ip: clientIp(req),
          userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
        },
      });
      res.status(result.status).json({
        error: result.error,
        code: result.code,
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
      });
      return;
    }

    const session = await createMemberSession(db, {
      memberId: result.member.id,
      authIdentityId: result.authIdentity.id,
      ipAddress: clientIp(req) ?? undefined,
      userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : undefined,
    });

    setMemberSessionCookie(res, {
      memberId: result.member.id,
      sessionId: session.id,
    });

    let tournamentId: number | undefined;
    if (parsed.data.code) {
      const resolved = await findTournamentIdByRegistrationCode(parsed.data.code);
      if (resolved) tournamentId = resolved;
    }

    const profile = await loadAuthenticatedMemberPlayerProfile(result.member.id, tournamentId);
    res.json({ ok: true, ...profile });
  },
);

/**
 * Reset 4-digit PIN after Forgot PIN OTP verification.
 * Immediately invalidates old PIN and revokes all existing member sessions.
 */
router.post("/player-identity/pin/reset", async (req: Request, res: Response) => {
  const schema = z.object({
    otpChallengeToken: z.string().min(1),
    newPin: z.string().regex(/^\d{4}$/, "Security PIN must be exactly 4 digits"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid OTP verification and 4-digit PIN are required." });
    return;
  }

  const challenge = verifyPlayerOtpChallengeJwt(parsed.data.otpChallengeToken, "player_pin_reset");
  if (!challenge) {
    res.status(401).json({ error: "OTP verification expired or invalid. Please verify OTP again." });
    return;
  }

  if (!isValidFourDigitPin(parsed.data.newPin)) {
    res.status(400).json({ error: "Security PIN must be exactly 4 digits." });
    return;
  }

  const [member] = await db
    .select()
    .from(membersTable)
    .where(
      and(
        eq(membersTable.primaryMobile, challenge.mobileNumber),
        eq(membersTable.isMobileVerified, true),
      ),
    )
    .limit(1);

  if (!member) {
    res.status(404).json({ error: "No verified player account found for this mobile number." });
    return;
  }

  const pinIdentity = await resetMemberPinAndRevokeSessions(
    member.id,
    challenge.mobileNumber,
    parsed.data.newPin,
  );

  const session = await createMemberSession(db, {
    memberId: member.id,
    authIdentityId: pinIdentity.id,
    ipAddress: clientIp(req) ?? undefined,
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : undefined,
  });

  setMemberSessionCookie(res, {
    memberId: member.id,
    sessionId: session.id,
  });

  auditLog(req, {
    category: "auth",
    action: "player_pin.reset",
    summary: "Player 4-digit PIN reset via OTP; all prior sessions revoked",
    resource: { type: "member", id: member.id },
    actor: {
      type: "player_member",
      id: member.id,
      label: member.displayName,
      sessionId: session.id,
      ip: clientIp(req),
      userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
    },
  });

  const profile = await loadAuthenticatedMemberPlayerProfile(member.id, challenge.tournamentId);
  res.json({ ok: true, ...profile });
});

/**
 * Get authenticated player's canonical profile (from HttpOnly member session).
 */
router.get("/player-identity/me", async (req: Request, res: Response) => {
  const auth = await resolveAuthenticatedMember(req, res);
  if (!auth) {
    res.status(401).json({ error: "Player authentication required" });
    return;
  }

  let tournamentId: number | undefined;
  const code = String(req.query.code ?? "").trim();
  if (code) {
    const resolved = await findTournamentIdByRegistrationCode(code);
    if (resolved) tournamentId = resolved;
  }

  const profile = await loadAuthenticatedMemberPlayerProfile(auth.member.id, tournamentId);
  if (!profile) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }
  res.json(profile);
});

/**
 * Update authenticated player's own canonical profile & cricket capabilities.
 * Never permits modifying mobileNumber, globalPlayerId, ownershipStatus, teamId, or auction fields.
 */
router.patch("/player-identity/me", async (req: Request, res: Response) => {
  const auth = await resolveAuthenticatedMember(req, res);
  if (!auth) {
    res.status(401).json({ error: "Player authentication required" });
    return;
  }

  const schema = z.object({
    canonicalName: z.string().min(1).max(120).optional(),
    city: z.string().max(100).nullable().optional(),
    age: z.number().int().min(5).max(100).nullable().optional(),
    gender: playerGenderSchema.nullable().optional(),
    email: z.string().nullable().optional(),
    photoUrl: z
      .string()
      .refine((v) => !v || v.startsWith("https://"), "Photo URL must be HTTPS")
      .nullable()
      .optional(),
    photoPublicId: z.string().nullable().optional(),
    defaultRole: z.string().max(80).nullable().optional(),
    canBat: z.boolean().nullable().optional(),
    canBowl: z.boolean().nullable().optional(),
    canKeep: z.boolean().nullable().optional(),
    battingHand: z.string().max(60).nullable().optional(),
    battingSpecialization: z.string().max(80).nullable().optional(),
    bowlingArm: z.string().max(60).nullable().optional(),
    bowlingSpecialization: z.string().max(80).nullable().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid profile update", details: parsed.error.issues });
    return;
  }
  const d = parsed.data;

  let normalizedEmail: string | null | undefined;
  if (d.email !== undefined) {
    if (d.email === null || d.email === "") {
      normalizedEmail = null;
    } else {
      const emailParsed = parseOptionalEmail(d.email);
      if (!emailParsed.ok) {
        res.status(400).json({ error: emailParsed.error, field: "email" });
        return;
      }
      normalizedEmail = emailParsed.email;
    }
  }

  const [gp] = await db
    .select()
    .from(globalPlayersTable)
    .where(eq(globalPlayersTable.ownerMemberId, auth.member.id))
    .limit(1);

  if (!gp) {
    res.status(404).json({ error: "Global player profile not found for this member" });
    return;
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    const memberUpdates: Partial<typeof membersTable.$inferInsert> = { updatedAt: now };
    if (d.canonicalName !== undefined) memberUpdates.displayName = d.canonicalName.trim();
    if (d.city !== undefined) memberUpdates.city = d.city;
    if (d.gender !== undefined) memberUpdates.gender = d.gender;
    if (normalizedEmail !== undefined) memberUpdates.primaryEmail = normalizedEmail;
    if (d.photoUrl !== undefined) memberUpdates.avatarUrl = d.photoUrl;
    if (d.photoPublicId !== undefined) memberUpdates.avatarPublicId = d.photoPublicId;
    await tx.update(membersTable).set(memberUpdates).where(eq(membersTable.id, auth.member.id));

    const gpUpdates: Partial<typeof globalPlayersTable.$inferInsert> = { updatedAt: now };
    if (d.canonicalName !== undefined) {
      gpUpdates.canonicalName = d.canonicalName.trim();
      gpUpdates.displayName = d.canonicalName.trim();
    }
    if (d.city !== undefined) gpUpdates.city = d.city;
    if (d.age !== undefined) gpUpdates.age = d.age;
    if (d.gender !== undefined) gpUpdates.gender = d.gender;
    if (normalizedEmail !== undefined) gpUpdates.email = normalizedEmail;
    if (d.photoUrl !== undefined) gpUpdates.photoUrl = d.photoUrl;
    if (d.photoPublicId !== undefined) gpUpdates.photoPublicId = d.photoPublicId;
    if (d.defaultRole !== undefined) gpUpdates.defaultRole = d.defaultRole;
    await tx.update(globalPlayersTable).set(gpUpdates).where(eq(globalPlayersTable.id, gp.id));

    const hasCricketCapabilityUpdate =
      d.defaultRole !== undefined ||
      d.canBat !== undefined ||
      d.canBowl !== undefined ||
      d.canKeep !== undefined ||
      d.battingHand !== undefined ||
      d.battingSpecialization !== undefined ||
      d.bowlingArm !== undefined ||
      d.bowlingSpecialization !== undefined;

    if (hasCricketCapabilityUpdate) {
      const [existingSp] = await tx
        .select()
        .from(playerSportProfilesTable)
        .where(
          and(
            eq(playerSportProfilesTable.globalPlayerId, gp.id),
            eq(playerSportProfilesTable.sportSlug, "cricket"),
          ),
        )
        .limit(1);

      const nextJson = {
        ...(existingSp?.profileJson ?? {}),
        ...(d.canBat !== undefined ? { canBat: d.canBat } : {}),
        ...(d.canBowl !== undefined ? { canBowl: d.canBowl } : {}),
        ...(d.canKeep !== undefined ? { canKeep: d.canKeep } : {}),
        ...(d.battingHand !== undefined ? { battingHand: d.battingHand } : {}),
        ...(d.battingSpecialization !== undefined ? { battingSpecialization: d.battingSpecialization } : {}),
        ...(d.bowlingArm !== undefined ? { bowlingArm: d.bowlingArm } : {}),
        ...(d.bowlingSpecialization !== undefined ? { bowlingSpecialization: d.bowlingSpecialization } : {}),
      };

      await tx
        .insert(playerSportProfilesTable)
        .values({
          globalPlayerId: gp.id,
          sportSlug: "cricket",
          defaultRole: d.defaultRole ?? existingSp?.defaultRole ?? gp.defaultRole ?? null,
          profileJson: nextJson,
        })
        .onConflictDoUpdate({
          target: [playerSportProfilesTable.globalPlayerId, playerSportProfilesTable.sportSlug],
          set: {
            defaultRole: d.defaultRole !== undefined ? d.defaultRole : existingSp?.defaultRole ?? null,
            profileJson: nextJson,
            updatedAt: now,
          },
        });
    }
  });

  auditLog(req, {
    category: "player",
    action: "player_identity.profile_updated",
    summary: `Player ${gp.id} updated own canonical profile`,
    resource: { type: "global_player", id: gp.id },
    actor: {
      type: "player_member",
      id: auth.member.id,
      label: auth.member.displayName,
      sessionId: auth.session.id,
      ip: clientIp(req),
      userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
    },
  });

  const updated = await loadAuthenticatedMemberPlayerProfile(auth.member.id);
  res.json({ ok: true, ...updated });
});

/**
 * Logout and revoke the active member session.
 */
router.post("/player-identity/logout", async (req: Request, res: Response) => {
  const auth = await resolveAuthenticatedMember(req, res);
  if (auth) {
    await revokeMemberSession(db, auth.session.id);
  }
  clearMemberSessionCookie(res);
  res.json({ ok: true });
});

export default router;
