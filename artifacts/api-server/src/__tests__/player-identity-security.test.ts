import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getTableColumns, getTableName } from "drizzle-orm";
import {
  membersTable,
  globalPlayersTable,
  memberAuthIdentitiesTable,
  playerIdentityReportsTable,
} from "@workspace/db";
import { hashMemberPassword, verifyMemberPassword, resolveMemberCapabilities, checkCapability } from "@workspace/db/member-auth";
import { isTournamentOrganizer } from "../middleware/require-organizer";
import {
  signMemberSessionJwt,
  verifyMemberSessionJwt,
  signPlayerOtpChallengeJwt,
  verifyPlayerOtpChallengeJwt,
} from "../lib/jwt";
import { isValidFourDigitPin, MAX_PIN_ATTEMPTS, PIN_LOCKOUT_MINUTES } from "../lib/player-pin-service";
import { assertRuntimeEnv } from "../lib/runtime-env";

beforeAll(() => {
  process.env.NODE_ENV = "production";
  process.env.BIDWAR_ENV = "production";
  process.env.PORT = "3000";
  process.env.DATABASE_URL = "postgresql://u:p@localhost:5432/testdb";
  process.env.SESSION_SECRET = "x".repeat(32);
  process.env.ADMIN_PASSWORD = "test-admin-password";
  process.env.APP_DOMAIN = "bidwar.in,www.bidwar.in";
  process.env.APP_PUBLIC_SCHEME = "https";
  process.env.APP_URL = "https://bidwar.in";
  process.env.SERVE_STATIC = "true";
  assertRuntimeEnv();
});

describe("Player Identity Ownership, PIN Security & P0 Regression Suite", () => {
  it("defines canonical ownership & lockout columns in Drizzle schemas", () => {
    expect(getTableName(playerIdentityReportsTable)).toBe("player_identity_reports");
    const gpCols = getTableColumns(globalPlayersTable);
    expect(gpCols.ownershipStatus.name).toBe("ownership_status");
    expect(gpCols.ownerMemberId.name).toBe("owner_member_id");
    expect(gpCols.claimedAt.name).toBe("claimed_at");
    expect(gpCols.verifiedAt.name).toBe("verified_at");

    const maiCols = getTableColumns(memberAuthIdentitiesTable);
    expect(maiCols.failedAttempts.name).toBe("failed_attempts");
    expect(maiCols.lockedUntil.name).toBe("locked_until");

    const pirCols = getTableColumns(playerIdentityReportsTable);
    expect(pirCols.reportCode.notNull).toBe(true);
    expect(pirCols.issueCategory.notNull).toBe(true);
    expect(pirCols.status.notNull).toBe(true);

    const mCols = getTableColumns(membersTable);
    expect(mCols.isMobileVerified.name).toBe("is_mobile_verified");
  });

  it("validates 4-digit PIN format and hashes with salted scrypt (never plaintext)", async () => {
    expect(isValidFourDigitPin("4819")).toBe(true);
    expect(isValidFourDigitPin("0007")).toBe(true);
    expect(isValidFourDigitPin("123")).toBe(false);
    expect(isValidFourDigitPin("12345")).toBe(false);
    expect(isValidFourDigitPin("abcd")).toBe(false);

    const h1 = await hashMemberPassword("4819");
    const h2 = await hashMemberPassword("4819");
    expect(h1).not.toBe("4819");
    expect(h1).not.toBe(h2);
    expect(await verifyMemberPassword("4819", h1)).toBe(true);
    expect(await verifyMemberPassword("4818", h1)).toBe(false);
    expect(MAX_PIN_ATTEMPTS).toBe(5);
    expect(PIN_LOCKOUT_MINUTES).toBe(15);
  });

  it("enforces purpose-bound OTP challenge tokens across claim, signup, and PIN reset", () => {
    const claimToken = signPlayerOtpChallengeJwt({
      purpose: "player_claim",
      mobileNumber: "919876543210",
      tournamentId: 12,
    });

    expect(verifyPlayerOtpChallengeJwt(claimToken, "player_claim")?.mobileNumber).toBe("919876543210");
    // Cannot replay a claim challenge token for PIN reset or signup
    expect(verifyPlayerOtpChallengeJwt(claimToken, "player_pin_reset")).toBeNull();
    expect(verifyPlayerOtpChallengeJwt(claimToken, "player_signup")).toBeNull();
  });

  it("member session JWT binds memberId + sessionId and grants no admin/organizer claims", () => {
    const token = signMemberSessionJwt({
      memberId: "mem_abc123",
      sessionId: "memsess_xyz789",
    });
    const decoded = verifyMemberSessionJwt(token) as Record<string, unknown> | null;
    expect(decoded).not.toBeNull();
    expect(decoded?.purpose).toBe("member_session");
    expect(decoded?.memberId).toBe("mem_abc123");
    expect(decoded?.sessionId).toBe("memsess_xyz789");
    expect(decoded?.isAdmin).toBeUndefined();
    expect(decoded?.organizer).toBeUndefined();
  });

  it("closes P0-1: bulksms-otp recovery requires used=false and rejects missing local session", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../lib/bulksms-otp.ts"),
      "utf8",
    );
    expect(src).toContain("eq(otpSessionsTable.used, false)");
    expect(src).toContain("OTP session expired or already used");
  });

  it("closes P0-2 & P0-5: players.ts enforces organizer auth on import routes and blocks public teamId assignment", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../routes/players.ts"),
      "utf8",
    );
    expect(src).toContain("requireTournamentOrganizer(req, res, sourceTid)");
    expect(src).toContain("requireTournamentOrganizer(req, res, sourceTournamentId)");
    expect(src).toContain("const validatedTeamId: number | null = null");
    expect(src).toContain("MOBILE_VERIFICATION_REQUIRED");
  });

  it("closes P0-3 & P0-4: global-players.ts gates search & protects existing GP from non-admin overwrite", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../routes/global-players.ts"),
      "utf8",
    );
    expect(src).toContain("GLOBAL_PLAYER_OWNERSHIP_PROTECTED");
    expect(src).toContain("if (!isAccountOrAdmin(req) && !req.jwtUser?.isAdmin)");
  });

  it("closes P0-6: sync.ts removes name-only fallback and protects claimed/verified Global Players", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../lib/master-sports/sync.ts"),
      "utf8",
    );
    expect(src).toContain("Never match global_players by name-only fallback");
    expect(src).toContain('existing.ownershipStatus === "claimed"');
    expect(src).toContain('existing.ownershipStatus === "verified"');
  });

  it("enforces super-admin-only canonical mobile correction and organizer-scoped identity reports", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../routes/identity-reports.ts"),
      "utf8",
    );
    expect(src).toContain('"/auth/admin/identity/correct-mobile"');
    expect(src).toContain("requireMasterAdmin");
    expect(src).toContain('"/tournaments/:tournamentId/identity-reports"');
    expect(src).toContain("requireTournamentOrganizer(req, res, tid)");
  });

  it("verifies migration 0050 SQL is idempotent, non-destructive, and enforces canonical unique indexes", () => {
    const sqlPath = path.resolve(
      __dirname,
      "../../../../lib/db/migrations/0050_player_identity_ownership_pin_reports.sql",
    );
    const sql51Path = path.resolve(
      __dirname,
      "../../../../lib/db/migrations/0051_members_verified_mobile_unique_index.sql",
    );
    const sqlText = fs.readFileSync(sqlPath, "utf8");
    const sql51Text = fs.readFileSync(sql51Path, "utf8");
    expect(sql51Text).toContain("CREATE UNIQUE INDEX IF NOT EXISTS uq_members_verified_mobile");
    expect(sql51Text).toContain("WHERE is_mobile_verified = true AND primary_mobile IS NOT NULL");
    expect(sqlText).toContain("CREATE UNIQUE INDEX IF NOT EXISTS uq_gp_owner_member_id");
    expect(sqlText).toContain("CREATE TABLE IF NOT EXISTS player_identity_reports");
    expect(sqlText).toContain("ADD COLUMN IF NOT EXISTS failed_attempts");
    expect(sqlText).toContain("ADD COLUMN IF NOT EXISTS locked_until");
    expect(sqlText).toContain("ADD COLUMN IF NOT EXISTS ownership_status");
    expect(sqlText.toUpperCase()).not.toMatch(/\b(DROP|TRUNCATE|DELETE)\b/);
  });

  it("One Person - Multiple Roles: one canonical member holds player + umpire + team_owner without organizer/admin escalation", () => {
    const memberId = "mem_0000000000000000000000000001";
    const now = new Date();
    const roles = [
      { id: 1, memberId, role: "player", scope: "global", tournamentId: null, teamId: null, matchId: null, createdAt: now, updatedAt: now },
      { id: 2, memberId, role: "umpire", scope: "tournament", tournamentId: 101, teamId: null, matchId: null, createdAt: now, updatedAt: now },
      { id: 3, memberId, role: "team_owner", scope: "team", tournamentId: 101, teamId: 5, matchId: null, createdAt: now, updatedAt: now },
    ];
    const caps = resolveMemberCapabilities(roles as any, { tournamentId: 101, teamId: 5 });
    expect(checkCapability(caps, "profile:edit")).toBe(true);
    expect(checkCapability(caps, "match:officiate")).toBe(true);
    expect(checkCapability(caps, "auction:bid")).toBe(true);
    expect(checkCapability(caps, "tournament:manage")).toBe(false);

    // A player-authenticated request (no organizer JWT) must never pass organizer authorization
    const playerOnlyReq = { jwtUser: {} } as any;
    expect(isTournamentOrganizer(playerOnlyReq, 101, 55)).toBe(false);
  });

  it("Cross-Tournament Isolation: Organizer A cannot access Organizer B's tournament", () => {
    const orgAReq = {
      jwtUser: { organizerAccountId: 11, organizer: { "101": true } },
    } as any;
    expect(isTournamentOrganizer(orgAReq, 101, 11)).toBe(true);
    expect(isTournamentOrganizer(orgAReq, 202, 22)).toBe(false);
  });
});
