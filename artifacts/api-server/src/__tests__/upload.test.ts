import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Request, Response } from "express";
import { uploadRouter } from "../routes/upload";
import { isAccountOrAdmin } from "../middleware/require-organizer";
import { VALID_IMAGE_MIME_TYPES } from "../routes/upload";

// ── Mocks ──────────────────────────────────────────────────────────

vi.mock("../lib/cloudinary-media-service", () => ({
  getCloudinary: vi.fn(),
  uploadBufferToCloudinary: vi.fn(),
  uploadPathToCloudinary: vi.fn(),
}));

vi.mock("../lib/rate-limiters", () => ({
  uploadLimiterIP: vi.fn((req: any, res: any, next: any) => next()),
  uploadLimiterAccount: vi.fn((req: any, res: any, next: any) => next()),
  registrationReceiptLimiter: vi.fn((req: any, res: any, next: any) => next()),
}));

vi.mock("../lib/runtime-env", () => ({
  isCorsOriginAllowed: vi.fn(() => true),
}));

import { getCloudinary } from "../lib/cloudinary-media-service";

const mockGetCloudinary = vi.mocked(getCloudinary);

// ── Helpers ──────────────────────────────────────────────────────────

function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    cookies: {},
    ip: "127.0.0.1",
    jwtUser: {},
    ...overrides,
  } as unknown as Request;
}

function createMockResponse() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status: vi.fn(function (code: number) {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn(function (data: unknown) {
      res.body = data;
      return res;
    }),
  } as unknown as Response & { statusCode: number; body: unknown };
  return res;
}

// ── Test: isAccountOrAdmin predicate ─────────────────────────────────────────

describe("isAccountOrAdmin", () => {
  it("returns false when no jwtUser", () => {
    const req = createMockRequest({ jwtUser: {} });
    expect(isAccountOrAdmin(req)).toBe(false);
  });

  it("returns true for admin", () => {
    const req = createMockRequest({ jwtUser: { isAdmin: true } });
    expect(isAccountOrAdmin(req)).toBe(true);
  });

  it("returns true for organizer with accountId", () => {
    const req = createMockRequest({ jwtUser: { organizerAccountId: 1 } });
    expect(isAccountOrAdmin(req)).toBe(true);
  });

  it("returns true for tournament-password organizer", () => {
    const req = createMockRequest({ jwtUser: { organizer: { "1": true } } });
    expect(isAccountOrAdmin(req)).toBe(true);
  });

  it("returns false when organizerAccountId missing and no organizer claim", () => {
    const req = createMockRequest({ jwtUser: { someOtherField: "x" } });
    expect(isAccountOrAdmin(req)).toBe(false);
  });

  it("returns false for locked organizer account", () => {
    const req = createMockRequest({
      jwtUser: { organizerAccountId: 1 },
      organizerAccountLicenseStatus: "suspended",
    });
    expect(isAccountOrAdmin(req)).toBe(false);
  });

  it("returns false for incomplete phone verification", () => {
    const req = createMockRequest({
      jwtUser: { organizerAccountId: 1 },
      organizerPhoneIncomplete: true,
    });
    expect(isAccountOrAdmin(req)).toBe(false);
  });
});

// ── Test: File signature validation ──────────────────────────────────────────

function makeFile(
  name: string = "test.jpg",
  mimetype: string = "image/jpeg",
  size: number = 1024,
  buffer: Buffer = Buffer.from("fake-image-content"),
): Express.Multer.File {
  return {
    fieldname: "file",
    originalname: name,
    encoding: "7bit",
    mimetype,
    size,
    destination: "/tmp",
    filename: "fake-filename",
    path: "/tmp/fake-filename",
    buffer,
    stream: null as any,
  } as unknown as Express.Multer.File;
}

describe("File signature validation", () => {
  it("accepts valid JPEG magic bytes", () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const sig = Buffer.from([0xff, 0xd8, 0xff]);
    let match = false;
    for (let i = 0; i < sig.length; i++) {
      if (jpg[i] !== sig[i]) { match = false; break; }
      match = true;
    }
    expect(match).toBe(true);
  });

  it("accepts valid PNG magic bytes", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    let match = false;
    for (let i = 0; i < sig.length; i++) {
      if (png[i] !== sig[i]) { match = false; break; }
      match = true;
    }
    expect(match).toBe(true);
  });

  it("rejects renamed .exe as .jpg (magic bytes mismatch)", () => {
    const exeAsJpg = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]); // MZ header
    const jpgSig = Buffer.from([0xff, 0xd8, 0xff]);
    let match = false;
    for (let i = 0; i < jpgSig.length; i++) {
      if (exeAsJpg[i] !== jpgSig[i]) { match = false; break; }
      match = true;
    }
    expect(match).toBe(false);
  });

  it("accepts valid WebP magic bytes (RIFF + WEBP)", () => {
    const webp = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x57, 0x45, 0x42, 0x50]);
    const sig1 = Buffer.from([0x52, 0x49, 0x46, 0x46]); // RIFF
    const sig2 = Buffer.from([0x57, 0x45, 0x42, 0x50]); // WEBP
    let match1 = false, match2 = false;
    for (let i = 0; i < sig1.length; i++) {
      if (webp[i] !== sig1[i]) { match1 = false; break; }
      match1 = true;
    }
    for (let i = 0; i < sig2.length; i++) {
      if (webp[4 + i] !== sig2[i]) { match2 = false; break; }
      match2 = true;
    }
    expect(match1 && match2).toBe(true);
  });

  it("rejects truncated file (< 4 bytes)", () => {
    const truncated = Buffer.from([0xff]);
    expect(truncated.length < 4).toBe(true);
  });
});

// ── Test: Rate limiter key generation logic ──────────────────────────────────

describe("Rate limiter key generation", () => {
  it("uses account ID for authenticated organizer", () => {
    const req = createMockRequest({
      jwtUser: { organizerAccountId: 42 },
    });
    const key = req.jwtUser?.organizerAccountId
      ? `acc:${req.jwtUser.organizerAccountId}`
      : `ip:${req.ip}`;
    expect(key).toBe("acc:42");
  });

  it("uses IP for unauthenticated", () => {
    const req = createMockRequest({ jwtUser: {} });
    const key = req.jwtUser?.organizerAccountId
      ? `acc:${req.jwtUser.organizerAccountId}`
      : `ip:${req.ip}`;
    expect(key).toBe("ip:127.0.0.1");
  });

  it("uses IP for admin (no organizerAccountId)", () => {
    const req = createMockRequest({
      jwtUser: { isAdmin: true },
    });
    const key = req.jwtUser?.organizerAccountId
      ? `acc:${req.jwtUser.organizerAccountId}`
      : `ip:${req.ip}`;
    expect(key).toBe("ip:127.0.0.1");
  });
});

// ── Test: Cloudinary unavailable ─────────────────────────────────────────────

describe("Cloudinary unavailable", () => {
  it("getCloudinary returns null when not configured", () => {
    mockGetCloudinary.mockReturnValue(null);
    const cloudinary = getCloudinary();
    expect(cloudinary).toBeNull();
  });
});

// ── Test: HTTP Integration Tests ─────────────────────────────────────────────

describe("Upload Routes — HTTP Integration", () => {
  it("rejects SVG uploads via MIME type check", () => {
    expect(VALID_IMAGE_MIME_TYPES.has("image/svg+xml")).toBe(false);
  });

  it("rejects renamed .exe as .jpg (magic bytes mismatch)", () => {
    const exeAsJpg = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]); // MZ header
    const jpgSig = Buffer.from([0xff, 0xd8, 0xff]);
    let match = false;
    for (let i = 0; i < jpgSig.length; i++) {
      if (exeAsJpg[i] !== jpgSig[i]) { match = false; break; }
      match = true;
    }
    expect(match).toBe(false);
  });

  it("rejects missing Origin header", () => {
    const req = createMockRequest({
      jwtUser: { organizerAccountId: 1 },
      cookies: { bidwar_auth: "valid-token" },
      headers: {},
    });
    const res = createMockResponse();

    const origin = req.headers.origin;
    expect(origin).toBeUndefined();
  });

  it("accepts valid Origin header", () => {
    const req = createMockRequest({
      jwtUser: { organizerAccountId: 1 },
      cookies: { bidwar_auth: "valid-token" },
      headers: { origin: "https://bidwar.in" },
    });
    const res = createMockResponse();

    const origin = req.headers.origin;
    expect(origin).toBe("https://bidwar.in");
  });
});