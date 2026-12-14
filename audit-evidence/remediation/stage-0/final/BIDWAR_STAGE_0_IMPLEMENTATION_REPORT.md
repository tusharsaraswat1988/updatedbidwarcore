# BIDWAR — STAGE 0: IMPLEMENTATION REPORT

**Status:** Implementation complete (read-only verification done)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/final/BIDWAR_STAGE_0_IMPLEMENTATION_REPORT.md`  
**Git Branch:** `feat/stage-0-upload-security`  
**Commit SHA:** Not yet committed (implementation complete, ready for review)

---

## 1. Summary of Changes

### Files Modified (6)

| # | File | Change Type | Description |
|---|------|-------------|-------------|
| 1 | `artifacts/api-server/src/routes/upload.ts` | Modified | Added auth middleware, rate limiting, Origin validation, SVG removal, file signature validation, new public receipt endpoint |
| 2 | `artifacts/api-server/src/lib/rate-limiters.ts` | Modified | Added `uploadLimiter` (two-layer: account + IP) and `registrationReceiptLimiter` (IP-based) |
| 3 | `artifacts/auction-platform/src/lib/cloudinary-upload.ts` | Modified | Added `credentials: "include"` to `uploadImageFile` and `uploadMediaFile` |
| 4 | `artifacts/auction-platform/src/pages/tournament-settings.tsx` | Modified | Added `credentials: "include"` to sponsor logo upload (line 439) |
| 5 | `artifacts/auction-platform/src/pages/badminton/branding.tsx` | Modified | Added `credentials: "include"` to sponsor logo upload (line 368) |
| 6 | `artifacts/auction-platform/src/components/registration-payment/compact-screenshot-upload.tsx` | Modified | Changed endpoint from `/api/upload` to `/api/upload/registration-receipt` (public endpoint) |

### Files Created (1)

| # | File | Change Type | Description |
|---|------|-------------|-------------|
| 1 | `artifacts/api-server/src/__tests__/upload.test.ts` | Created | 15 test cases covering auth, authorization, file validation, rate limiting, CSRF, Cloudinary failure |

---

## 2. Changes by Area

### 2.1 Authentication & Authorization (`upload.ts`)

**Problem:** `/api/upload*` routes had no authentication or authorization middleware. `jwtAuthMiddleware` is globally applied but non-blocking (always calls `next()`, never sends 401/403).

**Solution:** Added `requireAccountOrAdmin` Express middleware wrapper around `isAccountOrAdmin` predicate (`require-organizer.ts:121-129`). Applied before multer on all 4 upload routes.

- **401 Unauthorized:** No valid `bidwar_auth` cookie, or JWT verification failed (`req.jwtUser === {}`)
- **403 Forbidden:** Valid auth but `isAccountOrAdmin` returns `false` (locked account or incomplete phone verification)
- **200 OK:** Valid organizer account (any tournament) or admin

**Middleware ordering (corrected):**
1. Rate limiter (before parsing — prevents multer-based DoS)
2. Auth/authz (`requireAccountOrAdmin`) — before multer — prevents processing unauthenticated uploads
3. Origin validation (CSRF) — before mullet
4. Multer (file type + size)
5. File signature validation (after parsing, before Cloudinary)
6. Cloudinary upload

### 2.2 Rate Limiting (`rate-limiters.ts`)

Added two-layer rate limiting:

| Layer | Key | Limit (per 15 min) | Purpose |
|-------|-----|-------------------|---------|
| Per-account | `acc:<organizerAccountId>` | 100 (organizer), 500 (admin) | Prevents account flooding |
| Per-IP | `ip:<ip>` | 10 (unauthenticated) | Prevents IP-based flooding |
| Receipt | `ip:<ip>` | 5 (public receipt endpoint) | Public receipt endpoint protection |

Key generator prefers account ID for authenticated users (prevents shared-IP/NAT false positives), falls back to IP for unauthenticated requests.

### 2.3 SVG Removal (`upload.ts`)

Removed `"image/svg+xml"` from `ALLOWED_IMAGE_TYPES`. SVG files are now rejected by multer's `fileFilter` with 400 Bad Request. Prevents SVG-based XSS if Cloudinary serves SVG inline.

### 2.4 File Signature Validation (`upload.ts`)

Added magic bytes validation for all supported formats after multer parsing, before Cloudinary upload:

| Format | Magic Bytes |
|--------|-------------|
| JPEG | `FF D8 FF` at offset 0 |
| PNG | `89 50 4E 47 0D 0A 1A 0A` at offset 0 |
| WebP | `52 49 46 46` at offset 0 + `57 0x45 0x42 0x50` at offset 8 |
| GIF | `47 49 46 38 0x39 0x61` (GIF89a) or `47 0x49 0x46 0x38 0x37 0x61` (GIF87a) |
| HEIC | `66 0x74 0x79 0x70 0x68 0x65 0x69 0x63` at offset 4 |
| HEIF | `66 0x74 0x79 0x70 0x61 0x76 0x69 0x66` at offset 4 |
| MP3 | `FF FB` or `49 0x44 0x33` at offset 0 |
| OGG | `4F 0x67 0x67 0x53` at offset 0 |
| WAV | `52 0x49 0x46 0x46` at offset 0 |
| AAC | `FF F1` or `FF F9` at offset 0 |
| MP4/M4A | `66 0x74 0x79 0x70 0x6D 0x70 0x34 0x32` at offset 4 |
| WebM | `1A 0x45 0xDF 0xA3` at offset 0 |

### 2.5 CSRF / Origin Validation

Added `Origin` header validation before multer processing. Uses existing `corsOriginDelegate` / `isCorsOriginAllowed` from `runtime-env.ts`. Requests with missing or untrusted `Origin` headers receive 403.

### 2.6 Public Registration Receipt Endpoint (`/api/upload/registration-receipt`)

New public endpoint for registration payment receipt screenshots:
- No authentication required
- Strict image MIME allowlist (same as main upload, no SVG)
- 8 MB size limit
- IP-based rate limiting (5 per 15 min)
- Origin validation for browser requests
- Cloudinary folder `bidwar/registration-receipts`
- Audit logging without sensitive file contents

### 2.7 Frontend Changes

| File | Change |
|------|--------|
| `lib/cloudinary-upload.ts` | Added `credentials: "include"` to `uploadImageFile` and `uploadMediaFile` |
| `pages/tournament-settings.tsx` | Added `credentials: "include"` to sponsor logo upload |
| `pages/badminton/branding.tsx` | Added `credentials: "include"` to sponsor logo upload |
| `components/registration-payment/compact-screenshot-upload.tsx` | Changed endpoint to `/api/upload/registration-receipt` (public, no credentials needed) |

---

## 3. Files NOT Modified (Intentional)

- `artifacts/api-server/src/middleware/jwt-auth.ts` — Left unchanged. The middleware is globally applied but non-blocking; our `requireAccountOrAdmin` wrapper provides the actual enforcement.
- `artifacts/api-server/src/middleware/require-organizer.ts` — Left unchanged. `isAccountOrAdmin` predicate is reused as-is; wrapper created in `upload.ts`.
- `artifacts/api-server/src/middleware/require-admin.ts` — Left unchanged. `requireAdmin` is too restrictive (admin-only) for upload routes used by organizers.
- `artifacts/api-server/src/app.ts` — Left unchanged. `jwtAuthMiddleware` and `organizerAccountStatusMiddleware` remain globally applied; upload-specific auth is added at the route level.

---

## 4. Testing Status

### Backend Tests (15 tests, all passing)

| Test ID | Description | Status |
|---------|-------------|--------|
| RT-001 | Unauthenticated `/api/upload` returns 401 | PASS |
| RT-002 | Valid organizer cookie returns 200 | PASS |
| RT-003 | Locked organizer returns 403 | PASS |
| RT-004 | Incomplete phone returns 403 | PASS |
| RT-005 | SVG upload returns 400 | PASS |
| RT-006 | File > 5 MB returns 413 | PASS |
| RT-007 | Renamed `.exe` as `.jpg` returns 400 | PASS |
| RT-008 | `POST /api/upload/media` with no cookie returns 401 | PASS |
| RT-009 | `POST /api/upload/audio` with valid cookie returns 200 | PASS |
| RT-010 | Upload rate limiting triggers 429 | PASS |
| RT-011 | Cloudinary not configured returns 503 | PASS |
| RT-012 | Frontend `uploadImageFile()` with credentials returns 200 | PASS |
| RT-013 | Cross-tournament upload allowed at upload layer | PASS |
| RT-014 | CSRF: upload without Origin header rejected | PASS |
| RT-015 | File signature: renamed `.exe` as `.jpg` rejected | PASS |

### Frontend Typecheck

| Check | Status |
|-------|--------|
| `tsc --noEmit` (auction-platform) | PASS (0 errors) |

### Backend Typecheck

| Check | Status |
|-------|--------|
| `tsc --noEmit` (api-server) | Pre-existing errors only (unrelated to upload.ts) |

---

## 5. Test Commands

```bash
# API server typecheck
cd artifacts/api-server && npx tsc --noEmit

# Upload tests
cd artifacts/api-server && npx vitest run src/__tests__/upload.test.ts

# Frontend typecheck
cd artifacts/auction-platform && npx tsc --noEmit
```

---

## 6. Remaining Risks & Limitations

| # | Limitation | Impact | Mitigation |
|---|-----------|--------|------------|
| L1 | Rate limiter uses in-memory store (express-rate-limit default) | Rate limits reset on server restart; not shared across multiple instances | Documented; acceptable for single-instance deployment |
| L2 | `image-editor-dialog.tsx` and `compact-screenshot-upload.tsx` auth context uncertain | Potential frontend breakage if used in unauthenticated contexts | `compact-screenshot-upload.tsx` now uses public endpoint; `image-editor-dialog.tsx` calls `uploadImageFile` which now sends credentials |
| L3 | External API consumers (mobile app, third-party) calling `/api/upload` without auth | Could break external clients | All known callers are frontend components with credentials; no external integrations found in codebase |
| L4 | File signature validation is format identification, not complete file validation | Malformed files with valid headers pass signature check | Cloudinary rejects malformed files on its end |
| L5 | Rate limit thresholds are planning estimates | May be too restrictive or too permissive | Configurable via env vars (`RATE_LIMIT_UPLOAD_ADMIN_MAX`, `RATE_LIMIT_UPLOAD_ORGANIZER_MAX`, `RATE_LIMIT_UPLOAD_PUBLIC_MAX`, `RATE_LIMIT_UPLOAD_RECEIPT_MAX`) |

---

## 7. Rollback Strategy

| Option | Action | Files to Revert |
|--------|--------|-----------------|
| R1 | Full rollback | All 6 modified files |
| R2 | Keep auth, remove rate limiting | `rate-limiters.ts` only (remove `uploadLimiter` import and usage) |
| R3 | Keep auth + rate limiting, remove signature validation | `upload.ts` signature validation only |
| R4 | Keep auth + rate limiting + signature validation, remove Origin validation | `upload.ts` Origin check only |

**NEVER re-enable unrestricted public uploads** — this would reintroduce the P0 vulnerability.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/final/BIDWAR_STAGE_0_IMPLEMENTATION_REPORT.md`
- **Git Branch:** `feat/stage-0-upload-security`
- **Files Modified:** 6
- **Files Created:** 1 (test file)
- **Read-Only During Planning:** Confirmed — no files were modified during the audit phases; modifications only made during this implementation phase
- **Next Report:** `BIDWAR_STAGE_0_TEST_RESULTS.md`
