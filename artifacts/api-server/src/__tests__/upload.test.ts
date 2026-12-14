import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import supertest from "supertest";
import sharp from "sharp";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";

// ── Ensure test JWT secret is set before importing JWT helpers ───────────────
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-stage0-upload-secret-key-min-32-chars!";
process.env.RATE_LIMIT_DISABLED = "false";

// ── Mock ONLY external I/O boundaries (Cloudinary, DB session, CORS list) ────
vi.mock("../lib/cloudinary-media-service", () => ({
  getCloudinary: vi.fn(),
  uploadBufferToCloudinary: vi.fn(),
  uploadPathToCloudinary: vi.fn(),
}));

vi.mock("../lib/organizer-session", () => ({
  validateOrganizerSession: vi.fn(async (sessionId: string) => ({
    valid: true,
    session: { id: sessionId },
  })),
  touchOrganizerSessionThrottled: vi.fn(),
  isOrganizerSessionRevocationEnforced: vi.fn(() => false),
  upgradeLegacyTokenToSession: vi.fn(async () => true),
}));

vi.mock("../lib/runtime-env", async () => {
  const actual = await vi.importActual<typeof import("../lib/runtime-env")>("../lib/runtime-env");
  return {
    ...actual,
    isCorsOriginAllowed: vi.fn(() => true),
    getSessionSecret: vi.fn(() => "test-stage0-upload-secret-key-min-32-chars!"),
  };
});

import uploadRouter, {
  validateFileSignature,
  isUploadAuthorized,
} from "../routes/upload";
import { jwtAuthMiddleware } from "../middleware/jwt-auth";
import { isAccountOrAdmin } from "../middleware/require-organizer";
import { signAuthJwt, COOKIE_NAME } from "../lib/jwt";
import {
  getCloudinary,
  uploadBufferToCloudinary,
  uploadPathToCloudinary,
} from "../lib/cloudinary-media-service";
import { isCorsOriginAllowed } from "../lib/runtime-env";
import {
  uploadLimiterIP,
  uploadLimiterAccount,
  registrationPhotoLimiter,
  registrationReceiptLimiter,
} from "../lib/rate-limiters";

const mockGetCloudinary = vi.mocked(getCloudinary);
const mockUploadBuffer = vi.mocked(uploadBufferToCloudinary);
const mockUploadPath = vi.mocked(uploadPathToCloudinary);
const mockIsCorsOriginAllowed = vi.mocked(isCorsOriginAllowed);

const UPLOAD_TMP_DIR = join(tmpdir(), "bidwar-uploads");

function listTmpFiles(): string[] {
  if (!existsSync(UPLOAD_TMP_DIR)) return [];
  return readdirSync(UPLOAD_TMP_DIR);
}

function makeApp(options?: {
  ip?: string;
  licenseStatus?: string | null;
  phoneIncomplete?: boolean;
}) {
  const app = express();
  app.use((req, _res, next) => {
    if (options?.ip) {
      Object.defineProperty(req, "ip", { value: options.ip, configurable: true });
    }
    next();
  });
  app.use(cookieParser());
  app.use(jwtAuthMiddleware);
  app.use((req, _res, next) => {
    req.organizerAccountLicenseStatus = options?.licenseStatus ?? null;
    req.organizerPhoneIncomplete = options?.phoneIncomplete ?? false;
    next();
  });
  app.use("/api", uploadRouter);
  return app;
}

function authCookie(claims: Parameters<typeof signAuthJwt>[0]): string {
  const token = signAuthJwt(claims);
  return `${COOKIE_NAME}=${token}`;
}

function isoBmff(brand: string): Buffer {
  const buf = Buffer.alloc(16);
  buf.writeUInt32BE(16, 0);
  buf.write("ftyp", 4, "ascii");
  buf.write(brand, 8, "ascii");
  return buf;
}

async function realPngBuffer(width = 32, height = 32): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 20, g: 120, b: 220 },
    },
  })
    .png()
    .toBuffer();
}

function mockCloudinarySuccess() {
  mockGetCloudinary.mockResolvedValue({} as any);
  mockUploadBuffer.mockResolvedValue({
    url: "https://res.cloudinary.com/demo/image/upload/test.webp",
    publicId: "bidwar/test-id",
  } as any);
  mockUploadPath.mockResolvedValue({
    url: "https://res.cloudinary.com/demo/video/upload/test.mp4",
    publicId: "bidwar/test-media-id",
  } as any);
}

// ── 1. Shared isAccountOrAdmin regression tests ──────────────────────────────

describe("isAccountOrAdmin (shared contract restored)", () => {
  it("returns false for missing or empty jwtUser", () => {
    expect(isAccountOrAdmin({ jwtUser: undefined } as any)).toBe(false);
    expect(isAccountOrAdmin({ jwtUser: {} } as any)).toBe(false);
  });

  it("returns true for admin", () => {
    expect(isAccountOrAdmin({ jwtUser: { isAdmin: true } } as any)).toBe(true);
  });

  it("returns true for active, phone-verified organizer account", () => {
    expect(isAccountOrAdmin({ jwtUser: { organizerAccountId: 7 } } as any)).toBe(true);
  });

  it("returns false for locked or phone-incomplete organizer account", () => {
    expect(
      isAccountOrAdmin({
        jwtUser: { organizerAccountId: 7 },
        organizerAccountLicenseStatus: "suspended",
      } as any),
    ).toBe(false);
    expect(
      isAccountOrAdmin({
        jwtUser: { organizerAccountId: 7 },
        organizerPhoneIncomplete: true,
      } as any),
    ).toBe(false);
  });

  it("returns false for tournament-password organizer JWT (prevents privilege escalation)", () => {
    expect(isAccountOrAdmin({ jwtUser: { organizer: { "12": true } } } as any)).toBe(false);
  });
});

// ── 2. Upload-local authorization helper ─────────────────────────────────────

describe("isUploadAuthorized (upload-specific boundary)", () => {
  it("allows admin and active organizer account", () => {
    expect(isUploadAuthorized({ jwtUser: { isAdmin: true } } as any)).toBe(true);
    expect(isUploadAuthorized({ jwtUser: { organizerAccountId: 10 } } as any)).toBe(true);
  });

  it("allows valid standalone tournament-password organizer", () => {
    expect(isUploadAuthorized({ jwtUser: { organizer: { "42": true } } } as any)).toBe(true);
  });

  it("rejects locked or phone-incomplete organizer account even with organizer map", () => {
    expect(
      isUploadAuthorized({
        jwtUser: { organizerAccountId: 10, organizer: { "42": true } },
        organizerAccountLicenseStatus: "suspended",
      } as any),
    ).toBe(false);
    expect(
      isUploadAuthorized({
        jwtUser: { organizerAccountId: 10, organizer: { "42": true } },
        organizerPhoneIncomplete: true,
      } as any),
    ).toBe(false);
  });

  it("rejects malformed organizer objects, non-numeric keys, and false flags", () => {
    expect(isUploadAuthorized({ jwtUser: { organizer: {} } } as any)).toBe(false);
    expect(isUploadAuthorized({ jwtUser: { organizer: { abc: true } } } as any)).toBe(false);
    expect(isUploadAuthorized({ jwtUser: { organizer: { "1": false } } } as any)).toBe(false);
    expect(isUploadAuthorized({ jwtUser: { organizer: { "0": true } } } as any)).toBe(false);
    expect(isUploadAuthorized({ jwtUser: { organizer: ["1"] } } as any)).toBe(false);
    expect(isUploadAuthorized({ jwtUser: { organizer: null } } as any)).toBe(false);
  });
});

// ── 3. Real validateFileSignature() against temp disk files ──────────────────

describe("validateFileSignature (real disk files, all supported formats)", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "bidwar-sig-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function check(mimetype: string, bytes: Buffer) {
    const filePath = join(dir, "sample.bin");
    await writeFile(filePath, bytes);
    return validateFileSignature({ path: filePath, mimetype } as Express.Multer.File);
  }

  const validCases: Array<[string, string, Buffer]> = [
    ["JPEG", "image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])],
    ["PNG", "image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])],
    ["WebP", "image/webp", Buffer.from("RIFF\x00\x00\x00\x00WEBP", "latin1")],
    ["GIF89a", "image/gif", Buffer.from("GIF89a\x01\x00", "ascii")],
    ["GIF87a", "image/gif", Buffer.from("GIF87a\x01\x00", "ascii")],
    ["HEIC (heic)", "image/heic", isoBmff("heic")],
    ["HEIC (mif1)", "image/heic", isoBmff("mif1")],
    ["HEIF (mif1)", "image/heif", isoBmff("mif1")],
    ["HEIF (msf1)", "image/heif", isoBmff("msf1")],
    ["MP3 (ID3)", "audio/mpeg", Buffer.from("ID3\x03\x00\x00\x00\x00", "latin1")],
    ["MP3 (FF FB)", "audio/mpeg", Buffer.from([0xff, 0xfb, 0x90, 0x00])],
    ["MP3 (FF F3)", "audio/mpeg", Buffer.from([0xff, 0xf3, 0x90, 0x00])],
    ["MP3 (FF F2)", "audio/mpeg", Buffer.from([0xff, 0xf2, 0x90, 0x00])],
    ["OGG", "audio/ogg", Buffer.from("OggS\x00\x02\x00\x00", "latin1")],
    ["WAV", "audio/wav", Buffer.from("RIFF\x00\x00\x00\x00WAVE", "latin1")],
    ["x-wav", "audio/x-wav", Buffer.from("RIFF\x00\x00\x00\x00WAVE", "latin1")],
    ["AAC (FF F1)", "audio/aac", Buffer.from([0xff, 0xf1, 0x50, 0x80])],
    ["AAC (FF F9)", "audio/aac", Buffer.from([0xff, 0xf9, 0x50, 0x80])],
    ["M4A (M4A )", "audio/mp4", isoBmff("M4A ")],
    ["M4B (M4B )", "audio/mp4", isoBmff("M4B ")],
    ["M4P (M4P )", "audio/mp4", isoBmff("M4P ")],
    ["audio/webm", "audio/webm", Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])],
    ["video/mp4 (isom)", "video/mp4", isoBmff("isom")],
    ["video/mp4 (mp42)", "video/mp4", isoBmff("mp42")],
    ["video/mp4 (qt  )", "video/mp4", isoBmff("qt  ")],
    ["video/webm", "video/webm", Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])],
  ];

  for (const [label, mime, buf] of validCases) {
    it(`accepts valid ${label} (${mime})`, async () => {
      expect(await check(mime, buf)).toBeNull();
    });
  }

  it("rejects AVIF brand masquerading as image/heif", async () => {
    const err = await check("image/heif", isoBmff("avif"));
    expect(err).toContain("do not match");
  });

  it("rejects generic video MP4 brands masquerading as audio/mp4", async () => {
    for (const brand of ["isom", "mp41", "mp42", "M4V ", "qt  "]) {
      const err = await check("audio/mp4", isoBmff(brand));
      expect(err, `brand "${brand}" should be rejected for audio/mp4`).toContain("do not match");
    }
  });

  it("rejects renamed EXE, HTML, and SVG payloads", async () => {
    expect(await check("image/jpeg", Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]))).toContain(
      "do not match",
    );
    expect(await check("image/png", Buffer.from("<html><script>alert(1)</script></html>"))).toContain(
      "do not match",
    );
    expect(await check("image/svg+xml", Buffer.from("<svg><script>alert(1)</script></svg>"))).toContain(
      "Unsupported file type",
    );
  });

  it("rejects truncated files", async () => {
    expect(await check("image/png", Buffer.from([0x89, 0x50]))).toContain("too small");
  });
});

// ── 4. Real-JWT HTTP Integration across all 5 endpoints ──────────────────────

describe("Upload routes — real JWT + diskStorage + Sharp + Cloudinary mock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsCorsOriginAllowed.mockReturnValue(true);
    mockCloudinarySuccess();
  });

  it("rejects unauthenticated requests to /upload, /upload/media, /upload/audio with 401", async () => {
    const app = makeApp({ ip: "10.1.0.1" });
    const png = await realPngBuffer();

    for (const path of ["/api/upload", "/api/upload/media", "/api/upload/audio"]) {
      const res = await supertest(app)
        .post(path)
        .set("Origin", "https://bidwar.in")
        .attach("file", png, { filename: "test.png", contentType: "image/png" });
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("UPLOAD_AUTH_REQUIRED");
    }
  });

  it("rejects locked/phone-incomplete organizer account with 403", async () => {
    const lockedApp = makeApp({ ip: "10.1.0.2", licenseStatus: "suspended" });
    const png = await realPngBuffer();
    const res1 = await supertest(lockedApp)
      .post("/api/upload")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ organizerAccountId: 99, sessionId: "sess-1" }))
      .attach("file", png, { filename: "test.png", contentType: "image/png" });
    expect(res1.status).toBe(403);
    expect(res1.body.code).toBe("UPLOAD_ACCOUNT_RESTRICTED");

    const phoneApp = makeApp({ ip: "10.1.0.3", phoneIncomplete: true });
    const res2 = await supertest(phoneApp)
      .post("/api/upload")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ organizerAccountId: 99, sessionId: "sess-2" }))
      .attach("file", png, { filename: "test.png", contentType: "image/png" });
    expect(res2.status).toBe(403);
  });

  it("allows admin, organizer account, and standalone tournament-password JWT on /api/upload", async () => {
    const app = makeApp({ ip: "10.1.0.4" });
    const png = await realPngBuffer();
    const beforeFiles = listTmpFiles().length;

    const cookies = [
      authCookie({ isAdmin: true, adminLevel: "master" }),
      authCookie({ organizerAccountId: 5, sessionId: "sess-org" }),
      authCookie({ organizer: { "123": true }, sessionId: "sess-pw" }),
    ];

    for (const cookie of cookies) {
      const res = await supertest(app)
        .post("/api/upload")
        .set("Origin", "https://bidwar.in")
        .set("Cookie", cookie)
        .attach("file", png, { filename: "ok.png", contentType: "image/png" });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        url: "https://res.cloudinary.com/demo/image/upload/test.webp",
        publicId: "bidwar/test-id",
      });
    }

    expect(listTmpFiles().length).toBe(beforeFiles);
  });

  it("auto-resizes normal phone photos > 1600px on /api/upload instead of returning 413", async () => {
    const app = makeApp({ ip: "10.1.0.5" });
    const largePng = await realPngBuffer(1800, 1200);

    const res = await supertest(app)
      .post("/api/upload")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ isAdmin: true }))
      .attach("file", largePng, { filename: "large.png", contentType: "image/png" });

    expect(res.status).toBe(200);
    expect(mockUploadBuffer).toHaveBeenCalledTimes(1);
    const [uploadedBuf, opts] = mockUploadBuffer.mock.calls[0];
    const meta = await sharp(uploadedBuf).metadata();
    expect(meta.width).toBeLessThanOrEqual(1600);
    expect(meta.height).toBeLessThanOrEqual(1600);
    expect(opts.format).toBe("webp");
  });

  it("rejects corrupt file with valid JPEG header bytes with 400 and cleans temp file", async () => {
    const app = makeApp({ ip: "10.1.0.6" });
    const beforeFiles = listTmpFiles().length;
    const corruptJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0xaa)]);

    const res = await supertest(app)
      .post("/api/upload")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ isAdmin: true }))
      .attach("file", corruptJpeg, { filename: "corrupt.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(400);
    expect(mockUploadBuffer).not.toHaveBeenCalled();
    expect(listTmpFiles().length).toBe(beforeFiles);
  });

  it("rejects SVG upload with HTTP 400 (not 500)", async () => {
    const app = makeApp({ ip: "10.1.0.7" });
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");

    const res = await supertest(app)
      .post("/api/upload/registration-receipt")
      .set("Origin", "https://bidwar.in")
      .attach("file", svg, { filename: "xss.svg", contentType: "image/svg+xml" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Unsupported file type");
  });

  it("returns 503 when Cloudinary is not configured and leaves no temp file", async () => {
    mockGetCloudinary.mockResolvedValue(null);
    const app = makeApp({ ip: "10.1.0.8" });
    const png = await realPngBuffer();
    const beforeFiles = listTmpFiles().length;

    const res = await supertest(app)
      .post("/api/upload/registration-receipt")
      .set("Origin", "https://bidwar.in")
      .attach("file", png, { filename: "receipt.png", contentType: "image/png" });

    expect(res.status).toBe(503);
    expect(listTmpFiles().length).toBe(beforeFiles);
  });

  it("cleans up temp file when Cloudinary upload throws 500", async () => {
    mockUploadBuffer.mockRejectedValueOnce(new Error("Cloudinary boom"));
    const app = makeApp({ ip: "10.1.0.9" });
    const png = await realPngBuffer();
    const beforeFiles = listTmpFiles().length;

    const res = await supertest(app)
      .post("/api/upload")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ isAdmin: true }))
      .attach("file", png, { filename: "ok.png", contentType: "image/png" });

    expect(res.status).toBe(500);
    expect(listTmpFiles().length).toBe(beforeFiles);
  });

  it("uploads valid video/mp4 via /api/upload/media and audio/mpeg via /api/upload/audio", async () => {
    const app = makeApp({ ip: "10.1.0.10" });
    const mp4 = isoBmff("isom");
    const mp3 = Buffer.concat([Buffer.from("ID3\x03\x00\x00\x00\x00", "latin1"), Buffer.alloc(32)]);

    const mediaRes = await supertest(app)
      .post("/api/upload/media")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ isAdmin: true }))
      .attach("file", mp4, { filename: "clip.mp4", contentType: "video/mp4" });
    expect(mediaRes.status).toBe(200);
    expect(mockUploadPath).toHaveBeenCalledTimes(1);

    const audioRes = await supertest(app)
      .post("/api/upload/audio")
      .set("Origin", "https://bidwar.in")
      .set("Cookie", authCookie({ isAdmin: true }))
      .attach("file", mp3, { filename: "theme.mp3", contentType: "audio/mpeg" });
    expect(audioRes.status).toBe(200);
    expect(audioRes.body.originalName).toBe("theme.mp3");
  });

  it("supports public /api/upload/registration-photo in isolated folder without auth", async () => {
    const app = makeApp({ ip: "10.1.0.11" });
    const png = await realPngBuffer(400, 400);

    const res = await supertest(app)
      .post("/api/upload/registration-photo")
      .set("Origin", "https://bidwar.in")
      .attach("file", png, { filename: "player.png", contentType: "image/png" });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(mockUploadBuffer).toHaveBeenCalledTimes(1);
    expect(mockUploadBuffer.mock.calls[0][1].folder).toBe("bidwar/registration-photos");
  });

  it("supports public /api/upload/registration-receipt in isolated folder without auth", async () => {
    const app = makeApp({ ip: "10.1.0.12" });
    const png = await realPngBuffer(400, 400);

    const res = await supertest(app)
      .post("/api/upload/registration-receipt")
      .set("Origin", "https://bidwar.in")
      .attach("file", png, { filename: "receipt.png", contentType: "image/png" });

    expect(res.status).toBe(200);
    expect(mockUploadBuffer).toHaveBeenCalledTimes(1);
    expect(mockUploadBuffer.mock.calls[0][1].folder).toBe("bidwar/registration-receipts");
  });

  it("rejects public registration-photo without Origin or with untrusted Origin", async () => {
    const app = makeApp({ ip: "10.1.0.13" });
    const png = await realPngBuffer();

    const noOrigin = await supertest(app)
      .post("/api/upload/registration-photo")
      .attach("file", png, { filename: "p.png", contentType: "image/png" });
    expect(noOrigin.status).toBe(403);

    mockIsCorsOriginAllowed.mockReturnValue(false);
    const badOrigin = await supertest(app)
      .post("/api/upload/registration-photo")
      .set("Origin", "https://evil.example.com")
      .attach("file", png, { filename: "p.png", contentType: "image/png" });
    expect(badOrigin.status).toBe(403);
  });
});

// ── 5. Unmocked Real Rate-Limiter Enforcement ────────────────────────────────

describe("Upload rate limiters — real unmocked 429 enforcement", () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it("enforces 429 on registrationReceiptLimiter after 5 requests per IP", async () => {
    const app = express();
    app.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: "198.51.100.1", configurable: true });
      next();
    });
    app.post("/test-receipt", registrationReceiptLimiter, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 5; i++) {
      const r = await supertest(app).post("/test-receipt");
      expect(r.status).toBe(200);
    }
    const blocked = await supertest(app).post("/test-receipt");
    expect(blocked.status).toBe(429);
  });

  it("enforces 429 on registrationPhotoLimiter after 10 requests per IP", async () => {
    const app = express();
    app.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: "198.51.100.2", configurable: true });
      next();
    });
    app.post("/test-photo", registrationPhotoLimiter, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 10; i++) {
      const r = await supertest(app).post("/test-photo");
      expect(r.status).toBe(200);
    }
    const blocked = await supertest(app).post("/test-photo");
    expect(blocked.status).toBe(429);
  });

  it("allows organizer account past 20 requests without hitting anonymous IP cap", async () => {
    process.env.RATE_LIMIT_UPLOAD_ORGANIZER_MAX = "25";
    process.env.RATE_LIMIT_UPLOAD_ORGANIZER_IP_MAX = "30";

    const app = express();
    app.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: "198.51.100.3", configurable: true });
      req.jwtUser = { organizerAccountId: 777 };
      next();
    });
    app.post("/test-org", uploadLimiterIP, uploadLimiterAccount, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 25; i++) {
      const r = await supertest(app).post("/test-org");
      expect(r.status).toBe(200);
    }
    const blocked = await supertest(app).post("/test-org");
    expect(blocked.status).toBe(429);
  });

  it("allows standalone tournament-password organizer up to 50 requests and blocks 51st", async () => {
    const app = express();
    app.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: "198.51.100.4", configurable: true });
      req.jwtUser = { organizer: { "42": true } };
      next();
    });
    app.post("/test-pw", uploadLimiterIP, uploadLimiterAccount, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 50; i++) {
      const r = await supertest(app).post("/test-pw");
      expect(r.status).toBe(200);
    }
    const blocked = await supertest(app).post("/test-pw");
    expect(blocked.status).toBe(429);
  });

  it("preserves anonymous IP limit of 20 on uploadLimiterIP", async () => {
    const app = express();
    app.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: "198.51.100.5", configurable: true });
      next();
    });
    app.post("/test-anon", uploadLimiterIP, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 20; i++) {
      const r = await supertest(app).post("/test-anon");
      expect(r.status).toBe(200);
    }
    const blocked = await supertest(app).post("/test-anon");
    expect(blocked.status).toBe(429);
  });

  it("normalizes IPv6 addresses in the same subnet via ipKeyGenerator", async () => {
    let toggle = false;
    const app = express();
    app.use((req, _res, next) => {
      toggle = !toggle;
      Object.defineProperty(req, "ip", {
        value: toggle ? "2001:db8:abcd:0012::1" : "2001:db8:abcd:0012::99",
        configurable: true,
      });
      next();
    });
    app.post("/test-ipv6", registrationReceiptLimiter, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 5; i++) {
      const r = await supertest(app).post("/test-ipv6");
      expect(r.status).toBe(200);
    }
    const blocked = await supertest(app).post("/test-ipv6");
    expect(blocked.status).toBe(429);
  });

  it("keeps distinct IPv4 addresses in separate rate-limit buckets", async () => {
    const app = express();
    app.use((req, _res, next) => {
      const ip = String(req.headers["x-test-ip"]);
      Object.defineProperty(req, "ip", { value: ip, configurable: true });
      next();
    });
    app.post("/test-ipv4", registrationReceiptLimiter, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 5; i++) {
      const r = await supertest(app).post("/test-ipv4").set("x-test-ip", "203.0.113.10");
      expect(r.status).toBe(200);
    }
    const blockedFirst = await supertest(app).post("/test-ipv4").set("x-test-ip", "203.0.113.10");
    expect(blockedFirst.status).toBe(429);

    const allowedSecond = await supertest(app).post("/test-ipv4").set("x-test-ip", "203.0.113.11");
    expect(allowedSecond.status).toBe(200);
  });
});
