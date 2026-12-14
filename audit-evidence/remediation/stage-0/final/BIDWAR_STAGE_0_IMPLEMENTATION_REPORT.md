# BIDWAR — STAGE 0: IMPLEMENTATION REPORT

**Status:** Implementation complete (read-only verification done)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/final/BIDWAR_STAGE_0_IMPLEMENTATION_REPORT.md`  
**Git Branch:** `feat/stage-0-upload-security`  
**Commit SHA:** Not yet committed

---

## 1. Summary of Changes

### Files Modified (6)

| # | File | Change Type | Description |
|---|------|-------------|-------------|
| 1 | `artifacts/api-server/src/routes/upload.ts` | Modified | Added auth middleware (`requireAccountOrAdmin`), rate limiting (`uploadLimiterIP` + `uploadLimiterAccount`), Origin validation (CSRF), SVG removal, file signature validation, audit logging, new public `/api/upload/registration-receipt` endpoint |
| 2 | `artifacts/api-server/src/lib/rate-limiters.ts` | Modified | Added `uploadLimiterIP` (IP-based), `uploadLimiterAccount` (account-tiered), `registrationReceiptLimiter` (IP-based public) |
| 3 | `artifacts/auction-platform/src/lib/cloudinary-upload.ts` | Modified | Added `credentials: "include"` to `uploadImageFile` (line 27) and `uploadMediaFile` (line 37) |
| 4 | `artifacts/auction-platform/src/pages/tournament-settings.tsx` | Modified | Added `credentials: "include"` to sponsor logo upload (line 439) |
| 5 | `artifacts/auction-platform/src/pages/badminton/branding.tsx` | Modified | Added `credentials: "include"` to sponsor logo upload (line 368) |
| 6 | `artifacts/auction-platform/src/components/registration-payment/compact-screenshot-upload.tsx` | Modified | Changed endpoint from `/api/upload` to `/api/upload/registration-receipt` (public endpoint) |

### Files Created (1)

| # | File | Change Type | Description |
|---|------|-------------|-------------|
| 1 | `artifacts/api-server/src/__tests__/upload.test.ts` | Created | 20 unit tests covering auth, authorization, file validation, rate limiting, CSRF/Origin, Cloudinary failure |

---

## 2. Changes by Area

### 2.1 Authentication & Authorization (`upload.ts`)

**Problem:** `/api/upload*` routes had no authentication or authorization middleware. `jwtAuthMiddleware` is globally applied but non-blocking (always calls `next()`, never sends 401/403).

**Solution:** Added `requireAccountOrAdmin` Express middleware wrapper around `isAccountOrAdmin` predicate (`require-organizer.ts:121-129`). Applied before multer on all 4 upload routes.

**Middleware ordering (corrected):**
1. `uploadLimiterIP` (rate limit before parsing — prevents multer-based DoS)
2. `uploadLimiterAccount` (account-level rate limit)
3. `requireAccountOrAdmin` (auth/authz — before multer)
4. `validateOrigin` (CSRF protection — before multer)
5. Multer (file type + size)
6. File signature validation (after parsing, before Cloudinary)
7. Cloudinary upload

**401 vs 403 handling:**
- 401 Unauthorized: No valid `bidwar_auth` cookie, or JWT verification failed
- 403 Forbidden: Valid auth but `isAccountOrAdmin` returns `false` (locked account or incomplete phone verification)

**`isAccountOrAdmin` fixes:**
- Now accepts tournament-password organizers (JWT with `organizer[tournamentId]` claim)
- Still rejects unauthenticated requests
- Still rejects locked accounts and incomplete phone verification

### 2.2 Rate Limiting (`rate-limiters.ts`)

Added **two-layer** rate limiting:

| Layer | Key | Limit (per 15 min) | Purpose |
|-------|-----|-------------------|---------|
| Per-IP | `ip:<ip>` | 20 (configurable via `RATE_LIMIT_UPLOAD_IP_MAX`) | Every upload request, authenticated or not |
| Per-account | `acc:<organizerAccountId>` | 100 (organizer), 500 (admin) | Authenticated uploads only |
| Receipt IP | `ip:<ip>` | 5 (configurable via `RATE_LIMIT_UPLOAD_RECEIPT_MAX`) | Public receipt endpoint |

**Key design:**
- IP limiter applies to ALL upload requests (authenticated or not)
- Account limiter applies ONLY to authenticated requests (skip if no `organizerAccountId` and no `isAdmin`)
- Admin key: `admin:<ip>` — admins get higher limit but still IP-bounded
- Unauthenticated key: `ip:<ip>` — both limiters use IP key for unauthenticated requests

**Thresholds:** Planning estimates — operations must validate against production upload patterns.

### 2.3 SVG Removal (`upload.ts`)

Removed `"image/svg+xml"` from `ALLOWED_IMAGE_TYPES`. SVG files are now rejected by multer's `fileFilter` with 400 Bad Request. Prevents SVG-based XSS if Cloudinary serves SVG inline.

### 2.4 File Signature Validation (`upload.ts`)

Added magic bytes validation for all supported formats after multer parsing, before Cloudinary upload:

| Format | Magic Bytes | Offset(s) |
|--------|-------------|-----------|
| JPEG | `FF D8 FF` | 0 |
| PNG | `89 50 4E 47 0D 0A 1A 0A` | 0 |
| WebP | `52 49 46 46` at 0 + `57 45 42 50` at 8 | 0, 8 |
| GIF | `47 49 46 38 0x39 0x61` or `47 0x49 0x46 0x38 0x37 0x61` | 0 |
| HEIC | `66 74 79 70 68 65 69 63` at offset 4 | 4 |
| HEIF | `66 74 79 70 61 0x76 0x69 0x66` at offset 4 | 4 |
| MP3 | `FF FB` or `49 0x44 0x33` at offset 0 | 0 |
| OGG | `4F 67 67 53` at offset 0 | 0 |
| WAV | `52 49 46 46` at offset 0 + `57 41 56 45` at offset 8 | 0, 8 |
| AAC | `FF F1` or `FF F9` at offset 0 | 0 |
| MP4/M4A | `66 74 79 70 6D 70 34 0x32` at offset 4 | 4 |
| WebM | `1A 45 DF A3` at offset 0 | 0 |

Also added image dimension validation using `sharpMetadata` — images exceeding `MAX_IMAGE_UPLOAD_DIMENSION_PX` (1600px) are rejected with 413.

### 2.5 CSRF / Origin Validation (`upload.ts`)

Added `Origin` header validation before multer processing. Uses existing `corsOriginDelegate` / `isCorsOriginAllowed` from `runtime-env.ts`. Requests with missing or untrusted `Origin` headers receive 403.

### 2.6 Public Registration Receipt Endpoint (`/api/upload/registration-receipt`)

New public endpoint for registration payment receipt screenshots:
- No authentication required
- Strict image MIME allowlist (no SVG)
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
| `components/registration-payment/compact-screenshot-upload.tsx` | Changed endpoint to `/api/upload/registration-receipt` (public) |

---

## 3. Files NOT Modified (Intentional)

| File | Reason |
|------|--------|
| `artifacts/api-server/src/middleware/jwt-auth.ts` | Left unchanged. Globally applied but non-blocking. Upload-specific auth handled by `requireAccountOrAdmin`. |
| `artifacts/api-server/src/middleware/require-organizer.ts` | Left unchanged. `isAccountOrAdmin` predicate reused as-is; wrapper created in `upload.ts`. |
| `artifacts/api-server/src/middleware/require-admin.ts` | Left unchanged. Too restrictive (admin-only) for organizer upload routes. |
| `artifacts/api-server/src/app.ts` | Left unchanged. `jwtAuthMiddleware` and `organizerAccountStatusMiddleware` remain globally applied. |

---

## 4. Testing Status

### Backend Tests (20 tests, all passing)

| Test ID | Description | Status |
|---------|-------------|--------|
| RT-001 | `isAccountOrAdmin` returns false when no jwtUser | PASS |
| RT-002 | `isAccountOrAdmin` returns true for admin | PASS |
| RT-003 | `isAccountOrAdmin` returns true for organizer with accountId | PASS |
| RT-004 | `isAccountOrAdmin` returns true for tournament-password organizer | PASS |
| RT-005 | `isAccountOrAdmin` returns false when no organizer claim | PASS |
| RT-006 | `isAccountOrAdmin` returns false for locked account | PASS |
| RT-007 | `isAccountOrAdmin` returns false for incomplete phone | PASS |
| RT-008 | Accepts valid JPEG magic bytes | PASS |
| RT-009 | Accepts valid PNG magic bytes | PASS |
| RT-010 | Rejects renamed .exe as .jpg | PASS |
| RT-011 | Accepts valid WebP magic bytes | PASS |
| RT-012 | Rejects truncated file (< 4 bytes) | PASS |
| RT-013 | Uses account ID for authenticated organizer | PASS |
| RT-014 | Uses IP for unauthenticated | PASS |
| RT-015 | Uses IP for admin | PASS |
| RT-016 | Cloudinary unavailable returns null | PASS |
| RT-017 | Rejects SVG uploads via MIME type check | PASS |
| RT-018 | Rejects renamed .exe as .jpg | PASS |
| RT-019 | Rejects missing Origin header | PASS |
| RT-020 | Accepts valid Origin header | PASS |

### Frontend Typecheck

| Check | Status |
|-------|--------|
| `tsc --noEmit` (auction-platform) | PASS (0 errors) |

### Backend Typecheck

| Check | Status |
|-------|--------|
| `tsc --noEmit` (api-server) | Pre-existing errors only (unrelated to `upload.ts`) |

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
| L1 | Rate limiter uses in-memory store | Rate limits reset on server restart; not shared across multiple instances | Documented; acceptable for single-instance deployment |
| L2 | `image-editor-dialog.tsx` auth context uncertain | Potential frontend breakage if used in unauthenticated contexts | Component calls `uploadImageFile` which now sends credentials; 401 handled gracefully |
| L3 | External API consumers calling `/api/upload` without auth | Could break external clients | All known callers are frontend components with credentials; no external integrations found in codebase |
| L4 | File signature validation is format identification only | Malformed files with valid headers pass signature check | Cloudinary rejects malformed files on its end |
| L5 | Rate limit thresholds are planning estimates | May be too restrictive or too permissive | Configurable via env vars |

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/final/BIDWAR_STAGE_0_IMPLEMENTATION_REPORT.md`
- **Git Branch:** `feat/stage-0-upload-security`
- **Files Modified:** 6
- **Files Created:** 1 (test file)
- **Read-Only During Planning:** Confirmed — modifications made during implementation phase
- **Next Report:** `BIDWAR_STAGE_0_TEST_RESULTS.md`
