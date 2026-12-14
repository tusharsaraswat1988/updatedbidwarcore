# BIDWAR — STAGE 0: CRITICAL UPLOAD SECURITY REMEDIATION — IMPLEMENTATION PLAN V2

**Status:** Read-only planning (revision 2, no implementation)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-2/BIDWAR_STAGE_0_IMPLEMENTATION_PLAN_V2.md`  
**Companion Reports:** `BIDWAR_STAGE_0_AUTHORIZATION_MATRIX_V2.md`, `BIDWAR_STAGE_0_SECURITY_GAP_REGISTER.md`, `BIDWAR_STAGE_0_FINAL_APPROVAL_CHECKLIST.md`  
**Restrictions:** READ-ONLY. No project files modified. No implementation performed. No database operations. No deployment.

---

## 1. Executive Summary

Stage 0 addresses the P0 finding: **`/api/upload*` routes have no authentication or authorization.** Any network attacker can POST images, media, or audio to Cloudinary without credentials. `jwtAuthMiddleware` is globally applied but non-blocking (always calls `next()`, never sends 401/403).

**Key correction in V2:** Middleware ordering is fixed to: Rate Limiter → Auth/Authz → Multer → File Signature → Cloudinary. `isAccountOrAdmin` is confirmed to be a **predicate** (sync, returns boolean), not Express middleware — it requires an Express wrapper that sends 401/403.

---

## 2. Endpoints in Scope

| Endpoint | Handler File | Lines | Current Auth | Authz Tier |
|----------|-------------|-------|-------------|------------|
| `POST /api/upload` | `routes/upload.ts` | 125-162 | NONE | Organizer/Admin (`isAccountOrAdmin`) |
| `POST /api/upload/image` | `routes/upload.ts` | 125-162 (alias) | NONE | Organizer/Admin (`isAccountOrAdmin`) |
| `POST /api/upload/media` | `routes/upload.ts` | 168-216 | NONE | Organizer/Admin (`isAccountOrAdmin`) |
| `POST /api/upload/audio` | `routes/upload.ts` | 224-255 | NONE | Organizer/Admin (`isAccountOrAdmin`) |

---

## 3. Implementation Design

### A. Middleware Ordering (Corrected in V2)

**Correct order per endpoint:**

| Order | Component | File | Action on Failure |
|-------|-----------|------|-------------------|
| 1 | `uploadLimiter` (rate limit) | `lib/rate-limiters.ts` (new) | 429 Too Many Requests |
| 2 | `requireAccountOrAdmin` (auth + authz wrapper) | New wrapper around `require-organizer.ts:121-129` | 401 Unauthorized / 403 Forbidden |
| 3 | Multer (`imageUpload`/`mediaUpload`/`audioUpload`) | `routes/upload.ts` (existing) | 400 Bad Request (file type) / 413 (size) |
| 4 | File signature validation | New validation (per-endpoint) | 400 Bad Request (MIME/signature mismatch) |
| 5 | Cloudinary upload | `lib/cloudinary-media-service.ts` | 500 / 503 |

**Rationale:** Rate limiting must run before parsing to prevent multer-based DoS. Authentication must run before parsing to avoid processing unauthenticated uploads. File signature validation runs after parsing (needs the file buffer) but before Cloudinary (don't send bad files to Cloudinary).

### B. Authentication and Authorization

**Express wrapper for `isAccountOrAdmin`:**

```typescript
// New function, e.g., in require-organizer.ts or upload.ts
export function requireAccountOrAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!isAccountOrAdmin(req)) {
    const hasCookie = Boolean(req.cookies?.[COOKIE_NAME]);
    const hasClaims = Object.keys(req.jwtUser ?? {}).length > 0;
    if (!hasCookie || !hasClaims) {
      res.status(401).json({ error: "Authentication required", code: "UPLOAD_AUTH_REQUIRED" });
      return;
    }
    res.status(403).json({ error: "Account locked or phone verification incomplete", code: "UPLOAD_ACCOUNT_RESTRICTED" });
    return;
  }
  next();
}
```

**401 vs 403 handling:**
- **401:** No valid `bidwar_auth` cookie, or JWT verification failed (`req.jwtUser === {}`, no claims).
- **403:** Valid auth (cookie present, JWT verified, `req.jwtUser` populated) but `isAccountOrAdmin` returns `false` due to locked account (`isLockedOrganizerAccount`) or incomplete phone verification (`isPhoneIncompleteOrganizer`).

**File modifications:**
- `artifacts/api-server/src/routes/upload.ts` — import `isAccountOrAdmin`, create `requireAccountOrAdmin` wrapper, apply to all 4 routes
- `artifacts/api-server/src/middleware/require-organizer.ts` — no change needed (use existing `isAccountOrAdmin` predicate)

### C. Upload-Specific Rate Limiter

**Add to `artifacts/api-server/src/lib/rate-limiters.ts`:**

```typescript
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) return 500;        // Admin: high limit for bulk branding
    if (req.jwtUser?.organizerAccountId) return 100; // Organizer: moderate
    return 10;                                    // Unauthenticated: very low (defense in depth)
  },
  keyGenerator: (req) => {
    // Prefer account ID for authenticated users, fall back to IP
    if (req.jwtUser?.organizerAccountId) return `acc:${req.jwtUser.organizerAccountId}`;
    if (req.jwtUser?.isAdmin) return `admin:${req.ip}`;
    return `ip:${req.ip ?? "unknown"}`;
  },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many upload requests, please try again later." },
});
```

**Shared-IP consideration:** Keying by account ID for authenticated users prevents false positives from NAT/shared IPs. Unauthenticated requests fall back to IP.

**Legitimate bulk-upload workflows:** Admin limit (500/15min) supports bulk branding uploads. Organizer limit (100/15min) supports tournament sponsor logos and audio cues.

**File to modify:** `artifacts/api-server/src/lib/rate-limiters.ts` (add after line 237, before `webChatLimiter`)

### D. SVG Rejection

**Remove `"image/svg+xml"` from `ALLOWED_IMAGE_TYPES`** in `upload.ts:21`.

**Rationale:** SVG can contain embedded JavaScript → XSS risk if Cloudinary serves it inline. No legitimate workflow found requiring SVG upload via `/api/upload`.

**Alternative considered (NOT recommended for Stage 0):** SVG sanitization — requires SVG parsing library, risk of incomplete sanitization, higher complexity.

**File to modify:** `artifacts/api-server/src/routes/upload.ts` (line 21)

### E. Server-Side File Signature Validation

**Proposed:** Validate file magic bytes against declared MIME type after multer parsing, before Cloudinary upload.

| Format | Magic Bytes (hex) | Declared MIME | File Extension |
|--------|------------------|---------------|----------------|
| JPEG | `FF D8 FF` | `image/jpeg` | .jpg, .jpeg |
| PNG | `89 50 4E 47` | `image/png` | .png |
| WebP | `52 49 46 46` (RIFF header) | `image/webp` | .webp |
| GIF | `47 49 46 38` | `image/gif` | .gif |
| HEIC/HEIF | `00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 ftyp` | `image/heic`, `image/heif` | .heic, .heif |
| MP3 | `FF FB` or `49 44 33` | `audio/mpeg` | .mp3 |
| OGG | `4F 67 67 53` | `audio/ogg` | .ogg |
| WAV | `52 49 46 46` | `audio/wav`, `audio/x-wav` | .wav |
| AAC | `FF F1` or `FF F9` | `audio/aac` | .aac |
| MP4/M4A | `00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 ftyp` | `audio/mp4`, `video/mp4` | .mp4, .m4a |
| WebM | `1A 45 DF A3` | `audio/webm`, `video/webm` | .webm |

**Unsupported formats / rejection criteria:**
- Any file whose magic bytes don't match declared MIME → 400
- Any file with no recognizable magic bytes → 400
- MIME type not in allowlist → 400 (multer fileFilter already handles)
- File too small to contain magic bytes (< 4 bytes) → 400

**Implementation approach:** Read first 32 bytes of `req.file.buffer` or `req.file.path`, compare against expected signatures. Do NOT depend on `file-type` npm package (avoids new dependency) — implement minimal inline check.

**File to modify:** `artifacts/api-server/src/routes/upload.ts` (add validation after `req.file` check, before Cloudinary upload)

### E. Cloudinary Upload Security

**No code changes needed for Cloudinary itself** if SVG is rejected and auth is added:
- `getCloudinary()` returns null if unconfigured → 503 (fail-safe) (`cloudinary-media-service.ts:19-25`)
- Folder isolation: `bidwar/`, `bidwar/branding`, `bidwar/audio` (`upload.ts:148, 198, 241`)
- Resource types: `image`, `auto`, `video` (`upload.ts:149, 199, 242`)

**Optional hardening (not required for Stage 0):** Add `Content-Disposition: attachment` via Cloudinary upload options to prevent inline rendering of any file type.

### F. Frontend Compatibility

**Call sites requiring `credentials: "include"` (WILL BREAK without fix):**

| # | File | Line | Endpoint | Current Credentials | Fix Required |
|---|------|------|----------|-------------------|--------------|
| 1 | `lib/cloudinary-upload.ts` | 27 | `/api/upload` | NO | Add `credentials: "include"` |
| 2 | `lib/cloudinary-upload.ts` | 37 | `/api/upload/media` | NO | Add `credentials: "include"` |
| 3 | `pages/tournament-settings.tsx` | 439 | `/api/upload` | NO | Add `credentials: "include"` |
| 4 | `pages/badminton/branding.tsx` | 368 | `/api/upload` | NO | Add `credentials: "include"` |

**Call sites already with credentials (will work):**
- `pages/cricket/settings.tsx:472` — YES
- `pages/admin.tsx:3187` — YES
- `pages/admin-branding.tsx:181-182` — YES
- `components/admin/admin-branding-assets.tsx:323` — YES
- `pages/tournament-settings.tsx:490` — YES (audio)
- `components/admin/default-audio-panel.tsx:50` — YES (audio)
- `components/badminton/venue-music-settings-panel.tsx:180-184` — YES (audio)

**`uploadImageFile()` / `uploadMediaFile()` additional callers (via library functions above):**
- `pages/admin-bpl-editions.tsx:235` — will work after lib fix
- `components/admin/clients-panel.tsx:138` — will work after lib fix
- `components/image-editor-dialog.tsx:265` — will work after lib fix (context uncertain)
- `components/registration-payment/compact-screenshot-upload.tsx:35` — will work after lib fix (context uncertain)

**Total: 15 call sites** (7 with credentials, 8 without)

### G. Error Handling and Logging

**Add to each upload handler:**
- Auth failure → 401 (from `requireAccountOrAdmin`)
- Account restricted → 403 (from `requireAccountOrAdmin`)
- Rate limit exceeded → 429 (from `uploadLimiter`)
- SVG rejected → 400 (from multer fileFilter after removing `image/svg+xml`)
- Invalid file signature → 400 (new validation)
- Cloudinary error → 500 with log (existing)

**Add audit logging:** Log `req.jwtUser.organizerAccountId` (or `req.ip` if unauthenticated), file name, size, MIME type for every upload attempt.

**File to modify:** `artifacts/api-server/src/routes/upload.ts`

### H. Rollback Strategy (Corrected)

**NEVER re-enable unrestricted public uploads as rollback.** Rollback options:

| Option | Action | When to Use |
|--------|--------|-------------|
| Full rollback | Revert all 4 files (upload.ts, rate-limiters.ts, cloudinary-upload.ts, 2 frontend pages) | Critical regression affecting legitimate workflows |
| Selective rollback | Keep auth, remove rate limiting | Rate limiting causes bulk upload failures |
| Selective rollback | Keep auth + rate limiting, remove file signature validation | Signature validation causes false positives on valid files |
| Feature flag | Gate auth behind `ENABLE_UPLOAD_AUTH=true` (env var) | Gradual rollout, quick disable if needed |

**Rollback files:**
- `artifacts/api-server/src/routes/upload.ts`
- `artifacts/api-server/src/lib/rate-limiters.ts`
- `artifacts/auction-platform/src/lib/cloudinary-upload.ts`
- `artifacts/auction-platform/src/pages/tournament-settings.tsx`
- `artifacts/auction-platform/src/pages/badminton/branding.tsx`

---

## 4. Detailed File Modifications

### 4.1 `artifacts/api-server/src/lib/rate-limiters.ts`

| Change | Location | Reason |
|--------|----------|--------|
| Add `export const uploadLimiter` | After line 237 (before `webChatLimiter`) | Upload-specific rate limiting with account-tiered limits |
| Export `uploadLimiter` | Module exports | For import in `upload.ts` |

### 4.2 `artifacts/api-server/src/routes/upload.ts`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Import `isAccountOrAdmin` | Import block | — | `import { isAccountOrAdmin } from "../middleware/require-organizer";` |
| Import `uploadLimiter` | Import block | — | `import { uploadLimiter } from "../lib/rate-limiters";` |
| Add `requireAccountOrAdmin` wrapper | New function (after imports) | — | Express middleware wrapping `isAccountOrAdmin` predicate |
| Add rate limiter + auth to all 3 route handlers | Lines 125, 168, 224 | Handler directly after multer | `uploadLimiter`, `requireAccountOrAdmin` before multer |
| Remove `"image/svg+xml"` | Line 21 | In `ALLOWED_IMAGE_TYPES` set | Removed |
| Add file signature validation | After `req.file` check (lines ~141, 181, 237) | — | Validate magic bytes match declared MIME |
| Add audit logging | In each handler | — | Log organizerAccountId, file name, size, MIME |

### 4.3 `artifacts/auction-platform/src/lib/cloudinary-upload.ts`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add credentials to `uploadImageFile` | Line 27 | `fetch("/api/upload", { method: "POST", body: formData })` | `fetch("/api/upload", { method: "POST", credentials: "include", body: formData })` |
| Add credentials to `uploadMediaFile` | Line 37 | `fetch("/api/upload/media", { method: "POST", body: formData })` | `fetch("/api/upload/media", { method: "POST", credentials: "include", body: formData })` |

### 4.4 `artifacts/auction-platform/src/pages/tournament-settings.tsx`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add credentials to sponsor logo upload | Line 439 | `fetch("/api/upload", { method: "POST", body: fd })` | `fetch("/api/upload", { method: "POST", credentials: "include", body: fd })` |

### 4.5 `artifacts/auction-platform/src/pages/badminton/branding.tsx`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add credentials to sponsor logo upload | Line 368 | `fetch("/api/upload", { method: "POST", body: fd })` | `fetch("/api/upload", { method: "POST", credentials: "include", body: fd })` |

---

## 4. Implementation Sequence

| Step | File | Action | Dependency |
|------|------|--------|------------|
| 1 | `lib/rate-limiters.ts` | Add `uploadLimiter` | None |
| 2 | `routes/upload.ts` | Add imports, `requireAccountOrAdmin` wrapper, rate limiter, auth, SVG removal, signature validation, logging | Step 1 |
| 3 | `lib/cloudinary-upload.ts` | Add `credentials: "include"` to both fetch calls | Step 2 (deploy together) |
| 4 | `pages/tournament-settings.tsx` | Add `credentials: "include"` to line 439 | Step 2 |
| 5 | `pages/badminton/branding.tsx` | Add `credentials: "include"` to line 368 | Step 2 |

**All steps must be deployed together** — frontend credentials and backend auth are coupled.

---

## 5. Regression Testing Strategy

### 5.1 Test Cases

| Test ID | Description | Expected Result | Status |
|---------|-------------|-----------------|--------|
| UP-001 | `POST /api/upload` with no cookie | 401 Unauthorized | Not executed |
| UP-002 | `POST /api/upload` with valid organizer cookie | 200 + upload URL | Not executed |
| UP-003 | `POST /api/upload` with non-organizer/locked cookie | 401 or 403 | Not executed |
| UP-004 | `POST /api/upload` with SVG file | 400 Bad Request | Not executed |
| UP-005 | `POST /api/upload` with file > 5MB | 413 Payload Too Large | Not executed |
| UP-006 | `POST /api/upload` with mismatched MIME/signature | 400 Bad Request | Not executed |
| UP-007 | `POST /api/upload/media` with no cookie | 401 Unauthorized | Not executed |
| UP-008 | `POST /api/upload/audio` with valid organizer cookie | 200 + upload URL | Not executed |
| UP-009 | Upload rate limiting (N requests from same IP/account) | 429 after limit | Not executed |
| UP-010 | Cloudinary not configured | 503 Service Unavailable | Not executed |
| UP-011 | Frontend `uploadImageFile()` with credentials | 200 (organizer logged in) | Not executed |
| UP-012 | Frontend `uploadImageFile()` without auth | 401 (frontend handles error) | Not executed |
| UP-013 | Cross-tournament: organizer of Tournament A uploads, URL saved to Tournament B | Should succeed at upload layer (association happens later) | Not executed |
| UP-014 | CSRF: upload request without SameSite cookie | Cookie not sent (browser blocks) | Not executed |
| UP-015 | File signature: renamed `.exe` as `.jpg` with `image/jpeg` MIME | 400 Bad Request | Not executed |

**Status:** All tests are **planned, not executed** (read-only restriction).

### 5.2 Existing Tests to Reuse/Expand

- `artifacts/api-server/src/__tests__/` — ~60 vitest files. Add `upload.test.ts`.
- `artifacts/auction-platform/src/pages/__tests__/` — ~25 vitest files. Add upload component tests.
- No existing upload-specific tests found.

---

## 6. Unresolved Questions

| Question | Impact | Needed Before Implementation |
|----------|--------|------------------------------|
| Are there external integrations (mobile app, third-party) calling `/api/upload` without auth? | Could break external clients | Survey all API consumers |
| Is `image-editor-dialog.tsx:265` and `compact-screenshot-upload.tsx:35` only reachable within authenticated contexts? | Could break public-facing uploads | Verify page routing/auth guards |
| Is SVG upload required by any legitimate workflow? | Determines reject vs. keep | Confirm with product team |
| Expected upload volume per organizer per 15 min? | Determines rate limit thresholds | Consult with operations |
| Should `uploadLimiter` key by account ID or IP for authenticated users? | Shared-IP false positives | Decide key strategy |

---

## 7. Read-Only Confirmation

**Confirmed:** No existing application files, databases, configurations, or secrets were modified. Only new Markdown reports were created in `audit-evidence/remediation/stage-0/revision-2/`.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-2/BIDWAR_STAGE_0_IMPLEMENTATION_PLAN_V2.md`
- **Endpoints in Scope:** 4 (3 unique handlers)
- **Frontend Call Sites Traced:** 15
- **P0 Finding Addressed:** `/api/upload*` no authentication
- **Read-Only:** Confirmed — no project files modified
- **Browser Verification:** NOT COMPLETED — dev server not running (port 24755 not listening)
