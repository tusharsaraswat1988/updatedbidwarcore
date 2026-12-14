import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import {
  getCloudinary,
  uploadBufferToCloudinary,
  uploadPathToCloudinary,
} from "../lib/cloudinary-media-service";
import { createDiskMulter, readUploadedFile, removeUploadedFile } from "../lib/multer-disk-storage";
import { sharpToBuffer, sharpMetadata } from "../lib/sharp-pipeline";
import { isAccountOrAdmin } from "../middleware/require-organizer";
import { uploadLimiterIP, uploadLimiterAccount, registrationReceiptLimiter } from "../lib/rate-limiters";
import { isCorsOriginAllowed } from "../lib/runtime-env";
import { logger } from "../lib/logger";

const router = Router();

const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_UPLOAD_DIMENSION_PX = 1600;
const MAX_REGISTRATION_RECEIPT_BYTES = 8 * 1024 * 1024;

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
const VALID_MEDIA_MIME_TYPES = new Set([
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
const VALID_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/mp4",
  "audio/webm",
]);

const imageUpload = createDiskMulter({
  limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES },
  fileFilter(_req, file, cb) {
    if (!VALID_IMAGE_MIME_TYPES.has(file.mimetype)) {
      cb(
        new Error(
          "Unsupported file type. Upload a JPEG, PNG, WebP, GIF, HEIC, or HEIF image.",
        ),
      );
      return;
    }
    cb(null, true);
  },
});

const mediaUpload = createDiskMulter({
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (!VALID_MEDIA_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("Only image or video files are allowed"));
      return;
    }
    cb(null, true);
  },
});

const audioUpload = createDiskMulter({
  limits: { fileSize: MAX_REGISTRATION_RECEIPT_BYTES },
  fileFilter(_req, file, cb) {
    if (!VALID_AUDIO_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("Unsupported audio type. Upload MP3, OGG, WAV, AAC, MP4, or WebM."));
      return;
    }
    cb(null, true);
  },
});

const registrationReceiptUpload = createDiskMulter({
  limits: { fileSize: MAX_REGISTRATION_RECEIPT_BYTES },
  fileFilter(_req, file, cb) {
    if (!VALID_IMAGE_MIME_TYPES.has(file.mimetype)) {
      cb(
        new Error(
          "Unsupported file type. Upload a JPEG, PNG, WebP, GIF, HEIC, or HEIF image.",
        ),
      );
      return;
    }
    cb(null, true);
  },
});

/** Signature magic bytes for format validation. Each entry is [offset, bytes]. */
const MAGIC_BYTES: Record<string, { offset: number; bytes: Buffer }[]> = {
  "image/jpeg": [{ offset: 0, bytes: Buffer.from([0xff, 0xd8, 0xff]) }],
  "image/png": [{ offset: 0, bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
  "image/webp": [
    { offset: 0, bytes: Buffer.from([0x52, 0x49, 0x46, 0x46]) }, // RIFF
    { offset: 8, bytes: Buffer.from([0x57, 0x45, 0x42, 0x50]) }, // WEBP
  ],
  "image/gif": [
    { offset: 0, bytes: Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]) }, // GIF89a
    { offset: 0, bytes: Buffer.from([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) }, // GIF87a
  ],
  "image/heic": [{ offset: 4, bytes: Buffer.from([0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]) }],
  "image/heif": [{ offset: 4, bytes: Buffer.from([0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]) }],
  "audio/mpeg": [{ offset: 0, bytes: Buffer.from([0xff, 0xfb]) }, { offset: 0, bytes: Buffer.from([0x49, 0x44, 0x33]) }],
  "audio/ogg": [{ offset: 0, bytes: Buffer.from([0x4f, 0x67, 0x67, 0x53]) }],
  "audio/wav": [
    { offset: 0, bytes: Buffer.from([0x52, 0x49, 0x46, 0x46]) }, // RIFF
    { offset: 8, bytes: Buffer.from([0x57, 0x41, 0x56, 0x45]) }, // WAVE
  ],
  "audio/x-wav": [
    { offset: 0, bytes: Buffer.from([0x52, 0x49, 0x46, 0x46]) }, // RIFF
    { offset: 8, bytes: Buffer.from([0x57, 0x41, 0x56, 0x45]) }, // WAVE
  ],
  "audio/aac": [{ offset: 0, bytes: Buffer.from([0xff, 0xf1]) }, { offset: 0, bytes: Buffer.from([0xff, 0xf9]) }],
  "audio/mp4": [{ offset: 4, bytes: Buffer.from([0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]) }],
  "audio/webm": [{ offset: 0, bytes: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]) }],
};

/**
 * Validate that the file's magic bytes match its declared MIME type.
 * Returns an error message string if invalid, or null if valid.
 */
function validateFileSignature(file: Express.Multer.File): string | null {
  const expected = MAGIC_BYTES[file.mimetype];
  if (!expected) {
    return `Unsupported file type: ${file.mimetype}`;
  }

  const buffer = file.buffer;
  if (!buffer || buffer.length < 4) {
    return "File is too small to contain a valid file signature.";
  }

  for (const { offset, bytes } of expected) {
    if (buffer.length < offset + bytes.length) {
      return `File is too small to contain a valid ${file.mimetype} signature.`;
    }
    for (let i = 0; i < bytes.length; i++) {
      if (buffer[offset + i] !== bytes[i]) {
        return `File contents do not match declared type ${file.mimetype}.`;
      }
    }
  }

  return null;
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

/**
 * Express middleware wrapper around isAccountOrAdmin predicate.
 * Sends 401 for missing/invalid auth, 403 for authenticated but restricted.
 */
function requireAccountOrAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const u = req.jwtUser;
  if (!u || Object.keys(u).length === 0) {
    res.status(401).json({ error: "Authentication required", code: "UPLOAD_AUTH_REQUIRED" });
    return;
  }
  if (!isAccountOrAdmin(req)) {
    res.status(403).json({ error: "Account locked or phone verification incomplete", code: "UPLOAD_ACCOUNT_RESTRICTED" });
    return;
  }
  next();
}

function uploadInput(file: Express.Multer.File): string {
  if (!file.path) {
    throw new Error("Uploaded file path missing");
  }
  return file.path;
}

async function optimizeImageFile(file: Express.Multer.File) {
  const metadata = await sharpMetadata(uploadInput(file));
  if (
    metadata.width &&
    metadata.height &&
    (metadata.width > MAX_IMAGE_UPLOAD_DIMENSION_PX ||
      metadata.height > MAX_IMAGE_UPLOAD_DIMENSION_PX)
  ) {
    const optimized = await sharpToBuffer(uploadInput(file), (pipeline) =>
      pipeline
        .rotate()
        .resize({
          width: MAX_IMAGE_UPLOAD_DIMENSION_PX,
          height: MAX_IMAGE_UPLOAD_DIMENSION_PX,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 88, effort: 4 }),
    );
    return { buffer: optimized, mimetype: "image/webp" };
  }
  const buffer = await readUploadedFile(file);
  return { buffer, mimetype: file.mimetype };
}

/**
 * POST /api/upload (also aliases /api/upload/image)
 * Accepts a single image file (multipart/form-data, field name "file").
 * Uploads it to Cloudinary and returns the secure HTTPS URL and public_id.
 * Requires organizer or admin authentication.
 */
router.post(
  "/upload",
  uploadLimiterIP,
  uploadLimiterAccount,
  requireAccountOrAdmin,
  (req, res, next) => {
    const originErr = validateOrigin(req);
    if (originErr) {
      res.status(403).json({ error: originErr, code: "UPLOAD_ORIGIN_REJECTED" });
      return;
    }
    next();
  },
  imageUpload.single("file"),
  async (req, res) => {
    const cloudinary = await getCloudinary();
    if (!cloudinary) {
      res.status(503).json({
        error:
          "Image upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({
        error:
          "No file provided. Send a multipart/form-data request with a field named 'file'.",
      });
      return;
    }

    const sigErr = validateFileSignature(req.file);
    if (sigErr) {
      await removeUploadedFile(req.file);
      res.status(400).json({ error: sigErr });
      return;
    }

    // Validate image dimensions for image types
    if (req.file.mimetype.startsWith("image/")) {
      try {
        const meta = await sharpMetadata(uploadInput(req.file));
        if (meta.width && meta.width > MAX_IMAGE_UPLOAD_DIMENSION_PX) {
          await removeUploadedFile(req.file);
          res.status(413).json({ error: `Image width exceeds ${MAX_IMAGE_UPLOAD_DIMENSION_PX}px` });
          return;
        }
        if (meta.height && meta.height > MAX_IMAGE_UPLOAD_DIMENSION_PX) {
          await removeUploadedFile(req.file);
          res.status(413).json({ error: `Image height exceeds ${MAX_IMAGE_UPLOAD_DIMENSION_PX}px` });
          return;
        }
      } catch (err) {
        await removeUploadedFile(req.file);
        res.status(400).json({ error: "Invalid image file" });
        return;
      }
    }

    let uploadBuffer: Buffer | null = null;
    try {
      const optimized = await optimizeImageFile(req.file);
      uploadBuffer = optimized.buffer;
      const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
        folder: "bidwar",
        resource_type: "image",
        quality: "auto",
        fetch_format: "auto",
        format: optimized.mimetype === "image/webp" ? "webp" : undefined,
      });
      req.log?.info(
        { organizerAccountId: req.jwtUser?.organizerAccountId, file: req.file.originalname, size: req.file.size },
        "Image uploaded",
      );
      res.json({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      req.log?.error({ err }, "Cloudinary upload error");
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      uploadBuffer = null;
      await removeUploadedFile(req.file);
    }
  },
);

/**
 * POST /api/upload/media
 * Accepts images OR video files (MP4, WEBM, GIF) up to 20 MB.
 * Requires organizer or admin authentication.
 */
router.post(
  "/upload/media",
  uploadLimiterIP,
  uploadLimiterAccount,
  requireAccountOrAdmin,
  (req, res, next) => {
    const originErr = validateOrigin(req);
    if (originErr) {
      res.status(403).json({ error: originErr, code: "UPLOAD_ORIGIN_REJECTED" });
      return;
    }
    next();
  },
  mediaUpload.single("file"),
  async (req, res) => {
    const cloudinary = await getCloudinary();
    if (!cloudinary) {
      res.status(503).json({
        error:
          "Media upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: "No file provided." });
      return;
    }

    const sigErr = validateFileSignature(req.file);
    if (sigErr) {
      await removeUploadedFile(req.file);
      res.status(400).json({ error: sigErr });
      return;
    }

    if (
      req.file.mimetype.startsWith("image/") &&
      req.file.size > MAX_IMAGE_UPLOAD_BYTES
    ) {
      await removeUploadedFile(req.file);
      res.status(413).json({ error: "Image uploads are limited to 5 MB." });
      return;
    }

    let uploadBuffer: Buffer | null = null;
    try {
      if (req.file.mimetype.startsWith("image/")) {
        const optimized = await optimizeImageFile(req.file);
        uploadBuffer = optimized.buffer;
        const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
          folder: "bidwar/branding",
          resource_type: "auto",
        });
        res.json({ url: uploaded.url, publicId: uploaded.publicId });
      } else {
        const uploaded = await uploadPathToCloudinary(uploadInput(req.file), {
          folder: "bidwar/branding",
          resource_type: "auto",
        });
        res.json({ url: uploaded.url, publicId: uploaded.publicId });
      }
    } catch (err) {
      req.log?.error({ err }, "Cloudinary media upload error");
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
 * Uses Cloudinary `video` resource type so browsers get playable audio URLs
 * (raw uploads often lack a usable Content-Type / CORS for HTMLAudioElement).
 * Requires organizer or admin authentication.
 */
router.post(
  "/upload/audio",
  uploadLimiterIP,
  uploadLimiterAccount,
  requireAccountOrAdmin,
  (req, res, next) => {
    const originErr = validateOrigin(req);
    if (originErr) {
      res.status(403).json({ error: originErr, code: "UPLOAD_ORIGIN_REJECTED" });
      return;
    }
    next();
  },
  audioUpload.single("file"),
  async (req, res) => {
    const cloudinary = await getCloudinary();
    if (!cloudinary) {
      res.status(503).json({
        error:
          "Audio upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: "No file provided." });
      return;
    }

    const sigErr = validateFileSignature(req.file);
    if (sigErr) {
      await removeUploadedFile(req.file);
      res.status(400).json({ error: sigErr });
      return;
    }

    try {
      const uploaded = await uploadPathToCloudinary(uploadInput(req.file), {
        folder: "bidwar/audio",
        resource_type: "video",
      });
      res.json({
        url: uploaded.url,
        publicId: uploaded.publicId,
        originalName: req.file.originalname,
      });
    } catch (err) {
      req.log?.error({ err }, "Cloudinary audio upload error");
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      await removeUploadedFile(req.file);
    }
  },
);

/**
 * POST /api/upload/registration-receipt
 * Public endpoint for registration payment receipt screenshots.
 * No authentication required. Strict image-only validation.
 * IP-based rate limiting. Origin validation for browser requests.
 */
router.post(
  "/upload/registration-receipt",
  registrationReceiptLimiter,
  (req, res, next) => {
    const originErr = validateOrigin(req);
    if (originErr) {
      res.status(403).json({ error: originErr, code: "UPLOAD_ORIGIN_REJECTED" });
      return;
    }
    next();
  },
  registrationReceiptUpload.single("file"),
  async (req, res) => {
    const cloudinary = await getCloudinary();
    if (!cloudinary) {
      res.status(503).json({
        error:
          "Image upload is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: "No file provided. Send a multipart/form-data request with a field named 'file'." });
      return;
    }

    const sigErr = validateFileSignature(req.file);
    if (sigErr) {
      await removeUploadedFile(req.file);
      res.status(400).json({ error: sigErr });
      return;
    }

    if (req.file.size > MAX_REGISTRATION_RECEIPT_BYTES) {
      await removeUploadedFile(req.file);
      res.status(413).json({ error: "Image uploads are limited to 8 MB." });
      return;
    }

    let uploadBuffer: Buffer | null = null;
    try {
      const buffer = await readUploadedFile(req.file);
      uploadBuffer = buffer;
      const uploaded = await uploadBufferToCloudinary(uploadBuffer, {
        folder: "bidwar/registration-receipts",
        resource_type: "image",
      });
      req.log?.info(
        { ip: req.ip, file: req.file.originalname, size: req.file.size },
        "Registration receipt uploaded",
      );
      res.json({ url: uploaded.url, publicId: uploaded.publicId });
    } catch (err) {
      req.log?.error({ err }, "Cloudinary registration receipt upload error");
      res.status(500).json({ error: "Upload failed. Please try again." });
    } finally {
      uploadBuffer = null;
      await removeUploadedFile(req.file);
    }
  },
);

router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({ error: "Image uploads are limited to 5 MB." });
    return;
  }
  next(err);
});

export default router;