import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import {
  getCloudinary,
  uploadBufferToCloudinary,
  uploadPathToCloudinary,
} from "../lib/cloudinary-media-service";
import {
  createDiskMulter,
  readUploadedFile,
  readUploadedHeader,
  removeUploadedFile,
} from "../lib/multer-disk-storage";
import { sharpToBuffer, sharpMetadata } from "../lib/sharp-pipeline";
import { isAccountOrAdmin, isTournamentOrganizer } from "../middleware/require-organizer";
import {
  uploadLimiterIP,
  uploadLimiterAccount,
  registrationPhotoLimiter,
  registrationReceiptLimiter,
} from "../lib/rate-limiters";
import { isCorsOriginAllowed } from "../lib/runtime-env";

const router = Router();

const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_MEDIA_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_AUDIO_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_REGISTRATION_RECEIPT_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_UPLOAD_DIMENSION_PX = 1600;
const MAX_IMAGE_DECODE_DIMENSION_PX = 8192;
const MAX_IMAGE_DECODE_PIXELS = MAX_IMAGE_DECODE_DIMENSION_PX * MAX_IMAGE_DECODE_DIMENSION_PX;

export class UploadValidationError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "UploadValidationError";
  }
}

// --- Image MIME types (explicit, no SVG) ---
export const VALID_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

// --- Media MIME types (explicit, not broad image/* or video/*) ---
export const VALID_MEDIA_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/webm",
]);

// --- Audio MIME types (explicit) ---
export const VALID_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/mp4",
  "audio/webm",
]);

function makeImageFilter() {
  return (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    if (!VALID_IMAGE_MIME_TYPES.has(file.mimetype)) {
      cb(
        new UploadValidationError(
          "Unsupported file type. Upload a JPEG, PNG, WebP, GIF, HEIC, or HEIF image.",
        ),
      );
      return;
    }
    cb(null, true);
  };
}

const imageUpload = createDiskMulter({
  limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES },
  fileFilter: makeImageFilter(),
});

const registrationPhotoUpload = createDiskMulter({
  limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES },
  fileFilter: makeImageFilter(),
});

const mediaUpload = createDiskMulter({
  limits: { fileSize: MAX_MEDIA_UPLOAD_BYTES },
  fileFilter(_req, file, cb) {
    if (!VALID_MEDIA_MIME_TYPES.has(file.mimetype)) {
      cb(new UploadValidationError("Only supported image or video files are allowed."));
      return;
    }
    cb(null, true);
  },
});

const audioUpload = createDiskMulter({
  limits: { fileSize: MAX_AUDIO_UPLOAD_BYTES },
  fileFilter(_req, file, cb) {
    if (!VALID_AUDIO_MIME_TYPES.has(file.mimetype)) {
      cb(
        new UploadValidationError(
          "Unsupported audio type. Upload MP3, OGG, WAV, AAC, MP4, or WebM.",
        ),
      );
      return;
    }
    cb(null, true);
  },
});

const registrationReceiptUpload = createDiskMulter({
  limits: { fileSize: MAX_REGISTRATION_RECEIPT_BYTES },
  fileFilter: makeImageFilter(),
});

interface SignatureCheck {
  offset: number;
  bytes: Buffer;
}

const FTYP_BYTES = Buffer.from("ftyp", "ascii");
function isoBrand(brand: string): SignatureCheck[] {
  return [
    { offset: 4, bytes: FTYP_BYTES },
    { offset: 8, bytes: Buffer.from(brand, "ascii") },
  ];
}

/**
 * Magic-byte signatures for format validation.
 * Outer array = logical OR (any matching variant passes).
 * Inner array = logical AND (every chunk in that variant must match).
 */
export const MAGIC_BYTES: Record<string, SignatureCheck[][]> = {
  "image/jpeg": [[{ offset: 0, bytes: Buffer.from([0xff, 0xd8, 0xff]) }]],
  "image/png": [
    [{ offset: 0, bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
  ],
  "image/webp": [
    [
      { offset: 0, bytes: Buffer.from("RIFF", "ascii") },
      { offset: 8, bytes: Buffer.from("WEBP", "ascii") },
    ],
  ],
  "image/gif": [
    [{ offset: 0, bytes: Buffer.from("GIF89a", "ascii") }],
    [{ offset: 0, bytes: Buffer.from("GIF87a", "ascii") }],
  ],
  "image/heic": [
    isoBrand("heic"),
    isoBrand("heix"),
    isoBrand("mif1"),
    isoBrand("msf1"),
  ],
  "image/heif": [
    isoBrand("mif1"),
    isoBrand("msf1"),
    isoBrand("heic"),
    isoBrand("heix"),
    isoBrand("hevc"),
    isoBrand("hevx"),
  ],
  "audio/mpeg": [
    [{ offset: 0, bytes: Buffer.from("ID3", "ascii") }],
    [{ offset: 0, bytes: Buffer.from([0xff, 0xfb]) }],
    [{ offset: 0, bytes: Buffer.from([0xff, 0xf3]) }],
    [{ offset: 0, bytes: Buffer.from([0xff, 0xf2]) }],
  ],
  "audio/ogg": [[{ offset: 0, bytes: Buffer.from("OggS", "ascii") }]],
  "audio/wav": [
    [
      { offset: 0, bytes: Buffer.from("RIFF", "ascii") },
      { offset: 8, bytes: Buffer.from("WAVE", "ascii") },
    ],
  ],
  "audio/x-wav": [
    [
      { offset: 0, bytes: Buffer.from("RIFF", "ascii") },
      { offset: 8, bytes: Buffer.from("WAVE", "ascii") },
    ],
  ],
  "audio/aac": [
    [{ offset: 0, bytes: Buffer.from([0xff, 0xf1]) }],
    [{ offset: 0, bytes: Buffer.from([0xff, 0xf9]) }],
  ],
  "audio/mp4": [
    isoBrand("M4A "),
    isoBrand("M4B "),
    isoBrand("M4P "),
  ],
  "audio/webm": [[{ offset: 0, bytes: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]) }]],
  "video/mp4": [
    isoBrand("isom"),
    isoBrand("mp41"),
    isoBrand("mp42"),
    isoBrand("M4V "),
    isoBrand("qt  "),
    isoBrand("avc1"),
    isoBrand("dash"),
  ],
  "video/webm": [[{ offset: 0, bytes: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]) }]],
};

function matchesChecks(header: Buffer, checks: SignatureCheck[]): boolean {
  for (const { offset, bytes } of checks) {
    if (header.length < offset + bytes.length) {
      return false;
    }
    for (let i = 0; i < bytes.length; i++) {
      if (header[offset + i] !== bytes[i]) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Validate that the uploaded file's magic bytes match its declared MIME type.
 * Reads only the required header bytes from disk (with buffer fallback).
 * Returns an error message string if invalid, or null if valid.
 */
export async function validateFileSignature(
  file: Express.Multer.File,
): Promise<string | null> {
  const variants = MAGIC_BYTES[file.mimetype];
  if (!variants) {
    return `Unsupported file type: ${file.mimetype}`;
  }

  let header: Buffer;
  try {
    header = await readUploadedHeader(file, 64);
  } catch {
    return "Failed to read uploaded file for signature validation.";
  }

  if (header.length < 2) {
    return "File is too small to contain a valid file signature.";
  }

  const maxRequired = Math.min(
    ...variants.map((checks) =>
      Math.max(...checks.map((c) => c.offset + c.bytes.length)),
    ),
  );
  if (header.length < maxRequired) {
    return `File is too small to contain a valid ${file.mimetype} signature.`;
  }

  if (variants.some((checks) => matchesChecks(header, checks))) {
    return null;
  }

  return `File contents do not match declared type ${file.mimetype}.`;
}

/**
 * Validate that the request Origin matches an allowed CORS origin.
 * Returns an error message string if invalid, or null if valid.
 */
function validateOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (!origin) {
    return "Missing Origin header.";
  }
  if (!isCorsOriginAllowed(origin)) {
    return `Origin not allowed: ${origin}`;
  }
  return null;
}

function originCheckMiddleware(req: Request, res: Response, next: NextFunction): void {
  const originErr = validateOrigin(req);
  if (originErr) {
    res.status(403).json({ error: originErr, code: "UPLOAD_ORIGIN_REJECTED" });
    return;
  }
  next();
}

/**
 * Upload-local authorization check.
 * Does NOT alter the shared isAccountOrAdmin() contract used elsewhere.
 *
 * Allows:
 * 1. Admin JWT (`isAdmin`).
 * 2. Unlocked, phone-verified organizer account (`organizerAccountId`).
 * 3. Standalone tournament-password organizer JWT (`organizer[numericId] === true`),
 *    verified via the existing `isTournamentOrganizer()` helper.
 */
export function isUploadAuthorized(req: Request): boolean {
  if (isAccountOrAdmin(req)) return true;

  const u = req.jwtUser;
  if (!u || u.organizerAccountId) return false;
  const org = u.organizer;
  if (!org || typeof org !== "object" || Array.isArray(org)) return false;

  for (const [key, val] of Object.entries(org)) {
    if (!/^\d+$/.test(key) || val !== true) continue;
    const tid = Number(key);
    if (Number.isSafeInteger(tid) && tid > 0 && isTournamentOrganizer(req, tid, undefined)) {
      return true;
    }
  }
  return false;
}

/**
 * Express middleware enforcing upload authentication and authorization.
 * Returns 401 for missing/invalid auth, 403 for restricted/unauthorized callers.
 */
function requireUploadAuth(req: Request, res: Response, next: NextFunction): void {
  const u = req.jwtUser;
  if (!u || Object.keys(u).length === 0) {
    res.status(401).json({ error: "Authentication required", code: "UPLOAD_AUTH_REQUIRED" });
    return;
  }
  if (!isUploadAuthorized(req)) {
    res.status(403).json({
      error: "Account locked or phone verification incomplete",
      code: "UPLOAD_ACCOUNT_RESTRICTED",
    });
    return;
  }
  next();
}

function createCloudinaryGuard(message: string) {
  return async (_req: Request, res: Response, next: NextFunction) => {
    const cloudinary = await getCloudinary();
    if (!cloudinary) {
      res.status(503).json({ error: message });
      return;
    }
    next();
  };
}

const requireCloudinaryImage = createCloudinaryGuard(
  "Image upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
);
const requireCloudinaryMedia = createCloudinaryGuard(
  "Media upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
);
const requireCloudinaryAudio = createCloudinaryGuard(
  "Audio upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
);

function uploadInput(file: Express.Multer.File): string {
  if (!file.path) {
    throw new Error("Uploaded file path missing");
  }
  return file.path;
}

function auditMeta(req: Request, endpoint: string, file: Express.Multer.File) {
  const u = req.jwtUser;
  const userType = u?.isAdmin
    ? "admin"
    : u?.organizerAccountId
      ? "organizer_account"
      : u?.organizer
        ? "tournament_password"
        : "public";
  return {
    endpoint,
    userType,
    isAdmin: Boolean(u?.isAdmin),
    organizerAccountId: u?.organizerAccountId ?? null,
    ip: req.ip,
    file: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
  };
}

async function validateAndOptimizeImageFile(
  file: Express.Multer.File,
): Promise<{ buffer: Buffer; mimetype: string }> {
  const input = uploadInput(file);
  const metadata = await sharpMetadata(input, { limitInputPixels: MAX_IMAGE_DECODE_PIXELS });
  if (!metadata.format || !metadata.width || !metadata.height) {
    throw new UploadValidationError("Invalid image file");
  }
  if (
    metadata.width > MAX_IMAGE_DECODE_DIMENSION_PX ||
    metadata.height > MAX_IMAGE_DECODE_DIMENSION_PX
  ) {
    throw new UploadValidationError(
      `Image dimensions exceed maximum supported size (${MAX_IMAGE_DECODE_DIMENSION_PX}px).`,
    );
  }

  if (
    metadata.width > MAX_IMAGE_UPLOAD_DIMENSION_PX ||
    metadata.height > MAX_IMAGE_UPLOAD_DIMENSION_PX
  ) {
    const optimized = await sharpToBuffer(
      input,
      (pipeline) =>
        pipeline
          .rotate()
          .resize({
            width: MAX_IMAGE_UPLOAD_DIMENSION_PX,
            height: MAX_IMAGE_UPLOAD_DIMENSION_PX,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 88, effort: 4 }),
      { limitInputPixels: MAX_IMAGE_DECODE_PIXELS },
    );
    return { buffer: optimized, mimetype: "image/webp" };
  }

  const buffer = await readUploadedFile(file);
  return { buffer, mimetype: file.mimetype };
}

async function validateImageDecodable(file: Express.Multer.File): Promise<void> {
  const metadata = await sharpMetadata(uploadInput(file), {
    limitInputPixels: MAX_IMAGE_DECODE_PIXELS,
  });
  if (!metadata.format || !metadata.width || !metadata.height) {
    throw new UploadValidationError("Invalid image file");
  }
  if (
    metadata.width > MAX_IMAGE_DECODE_DIMENSION_PX ||
    metadata.height > MAX_IMAGE_DECODE_DIMENSION_PX
  ) {
    throw new UploadValidationError(
      `Image dimensions exceed maximum supported size (${MAX_IMAGE_DECODE_DIMENSION_PX}px).`,
    );
  }
}

/**
 * POST /api/upload
 * Accepts a single image file (multipart/form-data, field name "file").
 * Requires admin, organizer account, or standalone tournament-password organizer auth.
 */
router.post(
  "/upload",
  uploadLimiterIP,
  uploadLimiterAccount,
  requireUploadAuth,
  originCheckMiddleware,
  requireCloudinaryImage,
  imageUpload.single("file"),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({
        error:
          "No file provided. Send a multipart/form-data request with a field named 'file'.",
      });
      return;
    }

    let uploadBuffer: Buffer | null = null;
    try {
      const sigErr = await validateFileSignature(req.file);
      if (sigErr) {
        res.status(400).json({ error: sigErr });
        return;
      }

      const optimized = await validateAndOptimizeImageFile(req.file);
      uploadBuffer = optimized.buffer;
      const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
        folder: "bidwar",
        resource_type: "image",
        quality: "auto",
        fetch_format: "auto",
        format: optimized.mimetype === "image/webp" ? "webp" : undefined,
      });
      req.log?.info(auditMeta(req, "/api/upload", req.file), "Image uploaded");
      res.json({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      if (err instanceof UploadValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error && /unsupported image format|corrupt|input buffer/i.test(err.message)) {
        res.status(400).json({ error: "Invalid image file" });
        return;
      }
      req.log?.error({ err, ...auditMeta(req, "/api/upload", req.file) }, "Cloudinary upload error");
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      uploadBuffer = null;
      await removeUploadedFile(req.file);
    }
  },
);

/**
 * POST /api/upload/media
 * Accepts images (<= 5 MB) OR video files (MP4, WebM, <= 20 MB).
 * Requires admin, organizer account, or standalone tournament-password organizer auth.
 */
router.post(
  "/upload/media",
  uploadLimiterIP,
  uploadLimiterAccount,
  requireUploadAuth,
  originCheckMiddleware,
  requireCloudinaryMedia,
  mediaUpload.single("file"),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "No file provided." });
      return;
    }

    let uploadBuffer: Buffer | null = null;
    try {
      const sigErr = await validateFileSignature(req.file);
      if (sigErr) {
        res.status(400).json({ error: sigErr });
        return;
      }

      if (
        req.file.mimetype.startsWith("image/") &&
        req.file.size > MAX_IMAGE_UPLOAD_BYTES
      ) {
        res.status(413).json({ error: "Image uploads are limited to 5 MB." });
        return;
      }

      if (req.file.mimetype.startsWith("image/")) {
        const optimized = await validateAndOptimizeImageFile(req.file);
        uploadBuffer = optimized.buffer;
        const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
          folder: "bidwar/branding",
          resource_type: "auto",
        });
        req.log?.info(auditMeta(req, "/api/upload/media", req.file), "Media image uploaded");
        res.json({ url: uploaded.url, publicId: uploaded.publicId });
      } else {
        const uploaded = await uploadPathToCloudinary(uploadInput(req.file), {
          folder: "bidwar/branding",
          resource_type: "auto",
        });
        req.log?.info(auditMeta(req, "/api/upload/media", req.file), "Media video uploaded");
        res.json({ url: uploaded.url, publicId: uploaded.publicId });
      }
    } catch (err) {
      if (err instanceof UploadValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error && /unsupported image format|corrupt|input buffer/i.test(err.message)) {
        res.status(400).json({ error: "Invalid image file" });
        return;
      }
      req.log?.error({ err, ...auditMeta(req, "/api/upload/media", req.file) }, "Cloudinary media upload error");
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      uploadBuffer = null;
      await removeUploadedFile(req.file);
    }
  },
);

/**
 * POST /api/upload/audio
 * Accepts audio files up to 8 MB for platform/tournament broadcast sounds.
 * Uses Cloudinary `video` resource type so browsers get playable audio URLs.
 * Requires admin, organizer account, or standalone tournament-password organizer auth.
 */
router.post(
  "/upload/audio",
  uploadLimiterIP,
  uploadLimiterAccount,
  requireUploadAuth,
  originCheckMiddleware,
  requireCloudinaryAudio,
  audioUpload.single("file"),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "No file provided." });
      return;
    }

    try {
      const sigErr = await validateFileSignature(req.file);
      if (sigErr) {
        res.status(400).json({ error: sigErr });
        return;
      }

      const uploaded = await uploadPathToCloudinary(uploadInput(req.file), {
        folder: "bidwar/audio",
        resource_type: "video",
      });
      req.log?.info(auditMeta(req, "/api/upload/audio", req.file), "Audio uploaded");
      res.json({
        url: uploaded.url,
        publicId: uploaded.publicId,
        originalName: req.file.originalname,
      });
    } catch (err) {
      req.log?.error({ err, ...auditMeta(req, "/api/upload/audio", req.file) }, "Cloudinary audio upload error");
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      await removeUploadedFile(req.file);
    }
  },
);

/**
 * POST /api/upload/registration-photo
 * Public endpoint strictly for player registration profile photos.
 * Image-only (no SVG), <= 5 MB, Sharp decode + resize > 1600px,
 * IP-rate-limited (10/15m), Origin-checked, isolated Cloudinary folder.
 *
 * Residual risk note: Origin validation is not authentication/CSRF protection.
 * Non-browser abuse is mitigated by strict IP rate limiting, 5 MB cap,
 * magic-byte + Sharp decode validation, and isolated storage folder.
 */
router.post(
  "/upload/registration-photo",
  registrationPhotoLimiter,
  originCheckMiddleware,
  requireCloudinaryImage,
  registrationPhotoUpload.single("file"),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({
        error:
          "No file provided. Send a multipart/form-data request with a field named 'file'.",
      });
      return;
    }

    let uploadBuffer: Buffer | null = null;
    try {
      const sigErr = await validateFileSignature(req.file);
      if (sigErr) {
        res.status(400).json({ error: sigErr });
        return;
      }

      const optimized = await validateAndOptimizeImageFile(req.file);
      uploadBuffer = optimized.buffer;
      const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
        folder: "bidwar/registration-photos",
        resource_type: "image",
        quality: "auto",
        fetch_format: "auto",
        format: optimized.mimetype === "image/webp" ? "webp" : undefined,
      });
      req.log?.info(
        auditMeta(req, "/api/upload/registration-photo", req.file),
        "Registration photo uploaded",
      );
      res.json({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      if (err instanceof UploadValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error && /unsupported image format|corrupt|input buffer/i.test(err.message)) {
        res.status(400).json({ error: "Invalid image file" });
        return;
      }
      req.log?.error(
        { err, ...auditMeta(req, "/api/upload/registration-photo", req.file) },
        "Cloudinary registration photo upload error",
      );
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      uploadBuffer = null;
      await removeUploadedFile(req.file);
    }
  },
);

/**
 * POST /api/upload/registration-receipt
 * Public endpoint for registration payment receipt screenshots.
 * Image-only (no SVG), <= 8 MB, Sharp decode check, IP-rate-limited (5/15m),
 * Origin-checked, isolated Cloudinary folder.
 */
router.post(
  "/upload/registration-receipt",
  registrationReceiptLimiter,
  originCheckMiddleware,
  requireCloudinaryImage,
  registrationReceiptUpload.single("file"),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({
        error:
          "No file provided. Send a multipart/form-data request with a field named 'file'.",
      });
      return;
    }

    let uploadBuffer: Buffer | null = null;
    try {
      const sigErr = await validateFileSignature(req.file);
      if (sigErr) {
        res.status(400).json({ error: sigErr });
        return;
      }

      if (req.file.size > MAX_REGISTRATION_RECEIPT_BYTES) {
        res.status(413).json({ error: "Image uploads are limited to 8 MB." });
        return;
      }

      await validateImageDecodable(req.file);
      uploadBuffer = await readUploadedFile(req.file);
      const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
        folder: "bidwar/registration-receipts",
        resource_type: "image",
      });
      req.log?.info(
        auditMeta(req, "/api/upload/registration-receipt", req.file),
        "Registration receipt uploaded",
      );
      res.json({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      if (err instanceof UploadValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error && /unsupported image format|corrupt|input buffer/i.test(err.message)) {
        res.status(400).json({ error: "Invalid image file" });
        return;
      }
      req.log?.error(
        { err, ...auditMeta(req, "/api/upload/registration-receipt", req.file) },
        "Cloudinary registration receipt upload error",
      );
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      uploadBuffer = null;
      await removeUploadedFile(req.file);
    }
  },
);

function limitMessageForPath(path: string): string {
  if (path.endsWith("/media")) return "Media uploads are limited to 20 MB.";
  if (path.endsWith("/audio")) return "Audio uploads are limited to 8 MB.";
  if (path.endsWith("/registration-receipt")) return "Image uploads are limited to 8 MB.";
  return "Image uploads are limited to 5 MB.";
}

router.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.file) {
    void removeUploadedFile(req.file);
  }
  if (err instanceof UploadValidationError) {
    res.status(400).json({ error: err.message });
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: limitMessageForPath(req.path) });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

export default router;
