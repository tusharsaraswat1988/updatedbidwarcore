# BIDWAR — STAGE 0: CRITICAL UPLOAD SECURITY REMEDIATION — IMPLEMENTATION PLAN

**Status:** Read-only planning (no implementation)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/BIDWAR_STAGE_0_IMPLEMENTATION_PLAN.md`  
**Companion Report:** `BIDWAR_STAGE_0_AUTHORIZATION_MATRIX.md`  
**Restrictions:** READ-ONLY. No project files modified. No implementation performed. No database operations. No deployment.

---

## 1. Executive Summary

Stage 0 addresses the single most critical security finding: **`/api/upload*` routes have no authentication or authorization middleware.** Any network attacker can POST images, media, or audio to Cloudinary without credentials. The `jwtAuthMiddleware` is globally applied but is NON-BLOCKING — it always calls `next()` and never rejects a request.

This plan details how to add authentication, authorization, rate limiting, SVG security, and file signature validation to all four upload endpoints while preserving existing frontend and backend workflows.

---

## 2. Endpoints in Scope

| Endpoint | Handler File | Lines | Current Auth | Frontend Call Sites |
|----------|-------------|-------|-------------|---------------------|
| `POST /api/upload` | `routes/upload.ts` | 125-162 | NONE | 6 sites (2 without credentials) |
| `POST /api/upload/image` | `routes/upload.ts` | 125-162 (alias) | NONE | Alias of `/api/upload` |
| `POST /api/upload/media` | `routes/upload.ts` | 168-216 | NONE | 2 sites (1 without credentials) |
| `POST /api/upload/audio` | `routes/upload.ts` | 224-255 | NONE | 3 sites (all with credentials) |

---

## 3. Implementation Design

### A. Authentication and Authorization

**Proposed middleware stack (applied to all 4 endpoints):**

```
jwtAuthMiddleware (global, already applied at app.ts:241)
  → isAccountOrAdmin (new check, added per-route)
```

**Rationale:**
- `jwtAuthMiddleware` is already globally applied but non-blocking. It populates `req.jwtUser`.
- `isAccountOrAdmin` (`require-organizer.ts:121-129`) returns true for any caller with `organizerAccountId` in JWT (not locked, phone complete) OR `isAdmin`. This is the correct level for organizer uploads (sponsor logos, team photos, audio cues).
- `requireAdmin` would be too restrictive — it blocks legitimate organizer uploads.
- `requireTournamentOrganizer` requires a `tournamentId` which upload routes don't have.
- Public/no auth is rejected — uploads write to third-party Cloudinary storage.

**Alternative considered — per-endpoint differentiation:**
- `/api/upload/media` used by `admin-branding.tsx` for platform branding → could argue for `requireAdmin`.
- However, organizers also upload branding via `tournament-settings.tsx` and `badminton/branding.tsx`. `isAccountOrAdmin` covers both cases uniformly.
- **Decision:** Use `isAccountOrAdmin` for all 4 endpoints for simplicity and consistency.

### B. Reuse of Existing Middleware

| Middleware | File | Lines | Reuse Decision |
|------------|------|-------|---------------|
| `jwtAuthMiddleware` | `middleware/jwt-auth.ts` | 31-119 | **Reuse** — already globally applied, populates `req.jwtUser` |
| `isAccountOrAdmin` | `middleware/require-organizer.ts` | 121-129 | **Reuse** — sync function, checks `req.jwtUser.organizerAccountId` or `isAdmin` |
| `requireAdmin` | `middleware/require-admin.ts` | 31-61 | **Do not use** — too restrictive (admin-only) |
| `organizerAccountStatusMiddleware` | `middleware/organizer-account-status.ts` | 37-93 | **Already global** — loads license status, non-blocking |
| `globalLimiter` | `lib/rate-limiters.ts` | 48-59 | **Already global** — 2500/15min per IP, applies to upload |

**New code needed:**
- Import `isAccountOrAdmin` into `upload.ts`.
- Add it as middleware before the multer handler on each route.
- Add `uploadLimiter` to `rate-limiters.ts` and import into `upload.ts`.

### C. Upload-Specific Rate Limiter

**Proposed:** Add `uploadLimiter` to `artifacts/api-server/src/lib/rate-limiters.ts`.

```typescript
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) return 500; // admins: higher limit
    if (req.jwtUser?.organizerAccountId) return 100; // organizers: moderate
    return 10; // unauthenticated: very low (should not reach here with auth)
  },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => disabled,
  message: { error: "Too many upload requests, please try again later." },
});
```

**Rationale:**
- Uploads write to Cloudinary (cost + storage). Need per-endpoint throttling.
- Admin limit higher for legitimate bulk branding uploads.
- Organizer limit moderate for tournament-related uploads.
- Unauthenticated limit very low (defense in depth — should not be reached once auth is enforced).

**File to modify:** `artifacts/api-server/src/lib/rate-limiters.ts` (add after line 237, before `webChatLimiter`)

### D. SVG Rejection or Secure Sanitization

**Proposed:** Reject SVG uploads on `/api/upload` and `/api/upload/image` unless a specific use case requires them.

**Rationale:**
- SVG is allowed in `ALLOWED_IMAGE_TYPES` (`upload.ts:21`).
- `isSvg()` detects SVG by MIME and extension (`upload.ts:77-82`).
- SVG can contain embedded JavaScript → XSS risk if served inline by Cloudinary.
- No legitimate use case found in the codebase requiring SVG upload via `/api/upload`.

**Implementation options:**

**Option 1 (Recommended): Reject SVG entirely**
- Remove `"image/svg+xml"` from `ALLOWED_IMAGE_TYPES` (`upload.ts:21`).
- This causes multer's `fileFilter` to reject SVG with 400 error.
- Simplest, safest option.

**Option 2: Sanitize SVG**
- Strip `<script>` tags and event handlers from SVG content before Cloudinary upload.
- More complex, requires SVG parsing library.
- Not recommended for Stage 0 due to complexity and risk of incomplete sanitization.

**Decision:** Option 1 — Remove SVG from allowed types.

**File to modify:** `artifacts/api-server/src/routes/upload.ts` (line 21)

### E. Server-Side File Signature Validation

**Proposed:** Add file signature (magic bytes) validation to verify actual file content matches declared MIME type.

**Rationale:**
- Multer's `fileFilter` trusts client-provided MIME type (`req.file.mimetype`).
- An attacker can rename a malicious file to `.jpg` with `image/jpeg` MIME.
- No server-side signature validation currently exists.
- Cloudinary may re-process images, but a malformed file could exploit processing or be served to users.

**Implementation:**
- Use `file-type` npm package or implement minimal magic bytes check for common types (JPEG: `FF D8 FF`, PNG: `89 50 4E 47`, WebP: `52 49 46 46`, etc.).
- Check the first few bytes of the uploaded file buffer against expected signatures.
- Reject files where signature doesn't match declared MIME type.

**File to modify:** `artifacts/api-server/src/routes/upload.ts` (add validation in each route handler after `req.file` check, or in multer's `fileFilter`)

**Alternative:** Add to `multer-disk-storage.ts` `createDiskMulter` as a shared validation layer.

**Recommended:** Add to `createDiskMulter` in `multer-disk-storage.ts` so all upload routes benefit. But this changes shared infrastructure — for Stage 0, add directly to `upload.ts` to minimize blast radius.

### F. Cloudinary Upload Security

**Current state (confirmed from source):**
- `getCloudinary()` returns null if `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` not set (`cloudinary-media-service.ts:19-25`). Upload returns 503. Fail-safe.
- Folders: `bidwar/`, `bidwar/branding`, `bidwar/audio` (`upload.ts:148, 198, 241`).
- Resource types: `image`, `auto`, `video` (`upload.ts:149, 199, 242`).
- No `Content-Disposition: attachment` on upload — Cloudinary may serve images inline.

**Proposed hardening:**
1. **Resource type restriction:** For `/api/upload` (images), force `resource_type: "image"` (already done). For `/api/upload/media`, `resource_type: "auto"` allows video — acceptable for media use case.
2. **Content type control:** Consider adding `content_type` or `content_encoding` options to prevent inline SVG rendering (mitigated by SVG rejection).
3. **Folder isolation:** Already separated (`bidwar/`, `bidwar/branding`, `bidwar/audio`). Good practice — maintain.

**No code changes needed for Cloudinary itself** if SVG is rejected and auth is added. The existing Cloudinary integration is secure once upload is authenticated.

### G. Frontend Compatibility

**Call sites WITH credentials (will work after auth added):**
| File | Line | Endpoint |
|------|------|----------|
| `pages/cricket/settings.tsx` | 472 | `/api/upload` |
| `pages/admin.tsx` | 3187 | `/api/upload` |
| `pages/admin-branding.tsx` | 181-182 | `/api/upload` or `/api/upload/media` |
| `components/admin/admin-branding-assets.tsx` | 323 | `/api/upload` |
| `pages/tournament-settings.tsx` | 490 | `/api/upload/audio` |
| `components/admin/default-audio-panel.tsx` | 50 | `/api/upload/audio` |
| `components/badminton/venue-music-settings-panel.tsx` | 180-184 | `/api/upload/audio` |

**Call sites WITHOUT credentials (WILL BREAK after auth added):**
| File | Line | Endpoint | Required Fix |
|------|------|----------|--------------|
| `lib/cloudinary-upload.ts` | 27 | `/api/upload` | Add `credentials: "include"` |
| `lib/cloudinary-upload.ts` | 37 | `/api/upload/media` | Add `credentials: "include"` |
| `pages/tournament-settings.tsx` | 439 | `/api/upload` | Add `credentials: "include"` |
| `pages/badminton/branding.tsx` | 368 | `/api/upload` | Add `credentials: "include"` |

**Unresolved:** Need to verify all callers of `cloudinary-upload.ts` `uploadImageFile()` and `uploadMediaFile()` to ensure they operate in authenticated contexts (organizer logged in).

**File modifications needed (frontend):**
- `artifacts/auction-platform/src/lib/cloudinary-upload.ts:27` — add `credentials: "include"`
- `artifacts/auction-platform/src/lib/cloudinary-upload.ts:37` — add `credentials: "include"`
- `artifacts/auction-platform/src/pages/tournament-settings.tsx:439` — add `credentials: "include"`
- `artifacts/auction-platform/src/pages/badminton/branding.tsx:368` — add `credentials: "include"`

### H. Error Handling and Logging

**Current error handling (upload.ts):**
- Cloudinary not configured → 503 (`upload.ts:127-133`, `170-176`, `227-233`)
- No file provided → 400 (`upload.ts:135-141`, `178-181`, `234-237`)
- Cloudinary upload error → 500 with log (`upload.ts:155-158`, `209-212`, `249-252`)
- Multer file size error → 413 (`upload.ts:257-263`)

**Proposed additions:**
- Auth failure → 401 (from `isAccountOrAdmin` check)
- SVG rejected → 400 (from multer fileFilter)
- Invalid file signature → 400 (new validation)
- Rate limit exceeded → 429 (from `uploadLimiter`)
- Log all upload attempts with user identity (`req.jwtUser.organizerAccountId`) and file metadata for audit

**File to modify:** `artifacts/api-server/src/routes/upload.ts` (add auth check, logging)

### I. Backward Compatibility

**Breaking changes:**
1. Unauthenticated uploads will return 401 — any frontend or external caller without auth breaks.
2. SVG uploads will return 400 — any caller uploading SVG breaks.
3. Four frontend call sites without credentials will break until fixed.

**Mitigation:**
- Fix all 4 frontend call sites to send `credentials: "include"`.
- Verify no external integrations depend on unauthenticated upload (none found in codebase).
- Document the change for any third-party integrations.

**Non-breaking changes:**
- Rate limiting (only affects abusive uploaders)
- File signature validation (only affects mismatched files)
- Additional logging (no behavior change)

### J. Rollback Strategy

**If issues arise after deployment:**

1. **Immediate rollback:** Revert `upload.ts` to remove auth middleware and `isAccountOrAdmin` import. Revert `cloudinary-upload.ts` and the 2 frontend pages to remove `credentials: "include"`. Revert `rate-limiters.ts` to remove `uploadLimiter`.

2. **Selective rollback:** Keep auth but remove rate limiting if it causes issues with legitimate bulk uploads.

3. **Feature flag:** Consider wrapping auth check behind an environment variable (e.g., `ENABLE_UPLOAD_AUTH=true`) for gradual rollout.

**Rollback files:**
- `artifacts/api-server/src/routes/upload.ts`
- `artifacts/api-server/src/lib/rate-limiters.ts`
- `artifacts/auction-platform/src/lib/cloudinary-upload.ts`
- `artifacts/auction-platform/src/pages/tournament-settings.tsx`
- `artifacts/auction-platform/src/pages/badminton/branding.tsx`

---

## 4. Detailed File Modifications

### 4.1 `artifacts/api-server/src/lib/rate-limiters.ts`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add `uploadLimiter` | After line 237 (before `webChatLimiter`) | — | New `export const uploadLimiter` with tiered limits |

**Reason:** Upload-specific rate limiting to prevent Cloudinary abuse.

**Security benefit:** Prevents upload flooding and storage/bandwidth cost abuse.

**Regression risk:** Low — only affects upload-heavy abuse patterns. Authenticated admins get higher limit.

### 4.2 `artifacts/api-server/src/routes/upload.ts`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Import `isAccountOrAdmin` | Line 2 area | — | `import { isAccountOrAdmin } from "../middleware/require-organizer";` |
| Import `uploadLimiter` | Line 2 area | — | `import { uploadLimiter } from "../lib/rate-limiters";` |
| Add auth + rate limit to `/api/upload` | Line 125 | `router.post(["/upload", "/upload/image"], imageUpload.single("file"), async (req, res) => {` | `router.post(["/upload", "/upload/image"], uploadLimiter, imageUpload.single("file"), isAccountOrAdminMiddleware, async (req, res) => {` |
| Add auth + rate limit to `/api/upload/media` | Line 168 | `router.post("/upload/media", mediaUpload.single("file"), async (req, res) => {` | `router.post("/upload/media", uploadLimiter, mediaUpload.single("file"), isAccountOrAdminMiddleware, async (req, res) => {` |
| Add auth + rate limit to `/api/upload/audio` | Line 224 | `router.post("/upload/audio", audioUpload.single("file"), async (req, res) => {` | `router.post("/upload/audio", uploadLimiter, audioUpload.single("file"), isAccountOrAdminMiddleware, async (req, res) => {` |
| Remove SVG from allowed types | Line 21 | `"image/svg+xml",` | (removed) |
| Add file signature validation | After `req.file` check (line 141, 181, 237) | — | Validate file buffer magic bytes match declared MIME |
| Add upload audit logging | In each handler | — | Log `req.jwtUser.organizerAccountId`, file name, size, MIME |

**Note:** `isAccountOrAdmin` is a sync function (`require-organizer.ts:121`). It can be used directly as Express middleware: `(req, res, next) => { if (!isAccountOrAdmin(req)) { res.status(401).json(...); return; } next(); }`.

**Reason:** Add authentication, authorization, rate limiting, SVG rejection, file signature validation, and audit logging.

**Security benefit:** Closes the P0 vulnerability — no more unauthenticated uploads.

**Regression risk:** Medium — frontend call sites without credentials will break (4 must be fixed).

### 4.3 `artifacts/auction-platform/src/lib/cloudinary-upload.ts`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add credentials to `uploadImageFile` | Line 27 | `fetch("/api/upload", { method: "POST", body: formData })` | `fetch("/api/upload", { method: "POST", credentials: "include", body: formData })` |
| Add credentials to `uploadMediaFile` | Line 37 | `fetch("/api/upload/media", { method: "POST", body: formData })` | `fetch("/api/upload/media", { method: "POST", credentials: "include", body: formData })` |

**Reason:** Frontend must send `bidwar_auth` cookie for auth to work.

**Security benefit:** Enables cookie-based authentication for upload requests.

**Regression risk:** Low — `credentials: "include"` is standard for cookie-authenticated APIs.

### 4.4 `artifacts/auction-platform/src/pages/tournament-settings.tsx`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add credentials to sponsor logo upload | Line 439 | `fetch("/api/upload", { method: "POST", body: fd })` | `fetch("/api/upload", { method: "POST", credentials: "include", body: fd })` |

### 4.5 `artifacts/auction-platform/src/pages/badminton/branding.tsx`

| Change | Location | Before | After |
|--------|----------|--------|-------|
| Add credentials to sponsor logo upload | Line 368 | `fetch("/api/upload", { method: "POST", body: fd })` | `fetch("/api/upload", { method: "POST", credentials: "include", body: fd })` |

---

## 5. Implementation Sequence

| Step | File | Action | Dependency |
|------|------|--------|------------|
| 1 | `lib/rate-limiters.ts` | Add `uploadLimiter` | None |
| 2 | `routes/upload.ts` | Add imports, auth middleware, rate limiter, SVG removal, file signature validation, logging | Step 1 |
| 3 | `lib/cloudinary-upload.ts` | Add `credentials: "include"` to both fetch calls | Step 2 (must deploy together) |
| 4 | `pages/tournament-settings.tsx` | Add `credentials: "include"` to line 439 | Step 2 |
| 5 | `pages/badminton/branding.tsx` | Add `credentials: "include"` to line 368 | Step 2 |

**All steps must be deployed together** — frontend and backend changes are coupled (auth requires credentials on both sides).

---

## 6. Regression Testing Strategy

### 6.1 Test Cases

| Test ID | Description | Expected Result |
|---------|-------------|-----------------|
| UP-001 | `POST /api/upload` with no cookie | 401 Unauthorized |
| UP-002 | `POST /api/upload` with valid organizer cookie | 200 + upload URL |
| UP-003 | `POST /api/upload` with non-organizer cookie | 401 Unauthorized |
| UP-004 | `POST /api/upload` with invalid SVG | 400 Bad Request |
| UP-005 | `POST /api/upload` with file > 5MB | 413 Payload Too Large |
| UP-006 | `POST /api/upload` with mismatched MIME/signature | 400 Bad Request |
| UP-007 | `POST /api/upload/media` with no cookie | 401 Unauthorized |
| UP-008 | `POST /api/upload/audio` with valid organizer cookie | 200 + upload URL |
| UP-009 | Upload rate limiting (N requests from same IP) | 429 after limit |
| UP-010 | Cloudinary not configured | 503 Service Unavailable |
| UP-011 | Frontend `uploadImageFile()` with credentials | 200 (organizer logged in) |
| UP-012 | Frontend `uploadImageFile()` without auth | 401 (then frontend handles error) |

### 6.2 Existing Tests to Reuse/Expand

- `artifacts/api-server/src/__tests__/` — ~60 vitest files. Add `upload.test.ts`.
- `artifacts/auction-platform/src/pages/__tests__/` — ~25 vitest files. Add upload component tests.
- No existing upload-specific tests found.

### 6.3 Tests NOT to Create (this phase)

Per instructions, do not create or execute tests in this planning phase.

---

## 7. Unresolved Questions

| Question | Impact | Needed Before Implementation |
|----------|--------|------------------------------|
| Are there external integrations (mobile app, third-party) calling `/api/upload` without auth? | Could break external clients | Survey all API consumers |
| Are all callers of `cloudinary-upload.ts` `uploadImageFile()`/`uploadMediaFile()` in authenticated organizer contexts? | Could break frontend uploads | Trace all callers of these functions |
| Is SVG upload required by any legitimate workflow? | Determines whether to reject or sanitize | Confirm with product team |
| What is the expected upload volume per organizer per 15 min? | Determines rate limit thresholds | Consult with operations |
| Should `uploadLimiter` key by IP or by user ID? | IP is simpler but shared IPs (NAT) could cause false positives | Decide on key strategy |

---

## 8. Read-Only Confirmation

**Confirmed:** No existing application files, databases, configurations, or secrets were modified during this planning phase. The only files created are the two new Markdown reports in `audit-evidence/remediation/stage-0/`:

1. `BIDWAR_STAGE_0_IMPLEMENTATION_PLAN.md` (this report)
2. `BIDWAR_STAGE_0_AUTHORIZATION_MATRIX.md`

No implementation, deployment, database operations, or package installation was performed.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/BIDWAR_STAGE_0_IMPLEMENTATION_PLAN.md`
- **Endpoints in Scope:** 4 (3 unique handlers)
- **Upload Call Sites Discovered:** 11 (7 with credentials, 4 without)
- **P0 Finding Addressed:** `/api/upload*` no authentication
- **Read-Only:** Confirmed — no project files modified
- **Companion Report:** `BIDWAR_STAGE_0_AUTHORIZATION_MATRIX.md`
