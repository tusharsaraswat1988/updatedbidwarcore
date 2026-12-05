import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

beforeAll(async () => {
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret-for-player-self-update-32chars";
  await import("../lib/bootstrap.js");
});

describe("Player Self-Update JWT (Option A)", () => {
  it("signs and verifies a valid player self-update token", async () => {
    const { signPlayerSelfUpdateJwt, verifyPlayerSelfUpdateJwt } = await import("../lib/jwt");
    const token = signPlayerSelfUpdateJwt({
      tournamentId: 42,
      playerId: 101,
      mobileNumber: "8887377990",
    });

    const claims = verifyPlayerSelfUpdateJwt(token);
    expect(claims).toEqual({
      purpose: "player_self_update",
      tournamentId: 42,
      playerId: 101,
      mobileNumber: "8887377990",
    });
  });

  it("rejects tampered or invalid tokens", async () => {
    const { signPlayerSelfUpdateJwt, verifyPlayerSelfUpdateJwt } = await import("../lib/jwt");
    const token = signPlayerSelfUpdateJwt({
      tournamentId: 42,
      playerId: 101,
      mobileNumber: "8887377990",
    });

    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(verifyPlayerSelfUpdateJwt(tampered)).toBeNull();
    expect(verifyPlayerSelfUpdateJwt("not-a-jwt")).toBeNull();
  });

  it("rejects tokens signed for a different purpose (e.g. organizer auth)", async () => {
    const { signAuthJwt, verifyPlayerSelfUpdateJwt } = await import("../lib/jwt");
    const authToken = signAuthJwt({ isAdmin: true });
    expect(verifyPlayerSelfUpdateJwt(authToken)).toBeNull();
  });
});

describe("Public Registration Lookup & OTP Endpoints", () => {
  it("handleRegisterLookup gates PII behind organizer auth or verified player token", async () => {
    const src = await fs.readFile(path.resolve(__dirname, "../routes/players.ts"), "utf8");
    const start = src.indexOf("async function handleRegisterLookup");
    const end = src.indexOf("router.get(\"/register/:code/context\"", start);
    const fnCode = src.slice(start, end);

    expect(fnCode).toContain("const isOrganizer = await canAccessPrivateTournamentData(req, tid);");
    expect(fnCode).toContain("const isVerifiedOwner = extractVerifiedPlayerUpdateClaims(req, tid, dup.id, mobileParsed.normalized);");
    expect(fnCode).toContain("if (!isOrganizer && !isVerifiedOwner)");
    expect(fnCode).toContain("verificationRequired: true");
  });

  it("exposes rate-limited OTP send, resend, and verify endpoints scoped to registration code", async () => {
    const src = await fs.readFile(path.resolve(__dirname, "../routes/players.ts"), "utf8");
    expect(src).toContain('router.post("/register/:code/otp/send", otpSendLimiter');
    expect(src).toContain('router.post("/register/:code/otp/resend", otpSendLimiter');
    expect(src).toContain('router.post("/register/:code/otp/verify", otpVerifyLimiter');
  });
});
