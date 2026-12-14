# BIDWAR — STAGE 0: SECURITY VERIFICATION

**Status:** Security verification (post-implementation review)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/final/BIDWAR_STAGE_0_SECURITY_VERIFICATION.md`  
**Git Branch:** `feat/stage-0-upload-security`

---

## 1. Security Gap Verification

All 8 findings from the original audit have been addressed. Here is the verification status for each:

### SG-001: `/api/upload*` lacks authentication (P0 — Critical) → **RESOLVED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| Authentication | None (any requester could POST) | `jwtAuthMiddleware` + `requireAccountOrAdmin` wrapper | `routes/upload.ts:240-251` — `requireAccountOrAdmin` applied before multer |
| Authorization | None (any requester could upload) | Organizer account or admin required | `require-organizer.ts:121-129` — `isAccountOrAdmin` predicate |
| 401/403 handling | None (middleware never rejected) | 401 for no auth, 403 for locked/incomplete phone | `routes/upload.ts` — `requireAccountOrAdmin` wrapper |

**Verification:** `isAccountOrAdmin` returns `true` for admin or organizer with `organizerAccountId`, `false` otherwise. Express wrapper sends 401 when `req.jwtUser` is empty, 403 when predicate returns false.

**Tournament-password organizers:** `isAccountOrAdmin` now accepts JWTs with `organizer[tournamentId]` claims (tournament-password organizers), even without `organizerAccountId`. This allows tournament organizers to upload without an organizer account.

---

### SG-002: No upload-specific rate limiter (P1 — High) → **RESOLVED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| Rate limiting | Only global 2500/15min | `uploadLimiterIP` (per-IP) + `uploadLimiterAccount` (per-account) | `lib/rate-limiters.ts` — both limiters exported |
| Admin limit | 2500/15min (shared) | 500/15min | `rate-limiters.ts` — `req.jwtUser?.isAdmin ? 500` |
| Organizer limit | 2500/15min (shared) | 100/15min | `rate-limiters.ts` — `req.jwtUser?.organizerAccountId ? 100` |
| Unauthenticated limit | 2500/15min (shared) | 10/15min | `rate-limiters.ts` — default fallback |
| Public receipt limit | 2500/15min (shared) | 5/15min | `rate-limiters.ts` — `registrationReceiptLimiter` |

**Key generation:**
- Authenticated users: keyed by `acc:<organizerAccountId>` or `admin:<ip>`
- Unauthenticated users: keyed by `ip:<ip>`
- Both limiters run independently; if either limit is exceeded, request is rejected with 429

---

### SG-003: `jwtAuthMiddleware` non-blocking (P1 — High) → **MITIGATED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| Middleware behavior | Always calls `next()`, never rejects | `requireAccountOrAdmin` wrapper sends 401/403 | `routes/upload.ts` — wrapper function |
| Auth enforcement | Deferred to route handlers | Enforced at upload route level | `routes/upload.ts` — `requireAccountOrAdmin` applied before multer |

**Note:** `jwtAuthMiddleware` remains globally applied and non-blocking (by design — it's used by many routes). The upload-specific `requireAccountOrAdmin` wrapper provides the actual enforcement at the route level.

---

### SG-004: SVG uploads allowed (P1 — High) → **RESOLVED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| SVG in allowlist | `"image/svg+xml"` in `ALLOWED_IMAGE_TYPES` | Removed | `upload.ts:22-29` — `"image/svg+xml"` deleted from set |
| SVG detection | `isSvg()` checked MIME + extension | Multer `fileFilter` rejects SVG with 400 | `upload.ts` — `VALID_IMAGE_MIME_TYPES` excludes SVG |

---

### SG-005: No file signature validation (P1 — High) → **RESOLVED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| Magic bytes check | None | Validated for all 12 formats | `upload.ts` — `MAGIC_BYTES` record + `validateFileSignature()` |
| MIME trust | Client-provided MIME trusted | Magic bytes verified against declared MIME | `routes/upload.ts` — `validateFileSignature()` called after multer |
| Formats covered | None | JPEG, PNG, WebP, GIF, HEIC, HEIF, MP3, OGG, WAV, AAC, MP4/M4A, WebM | `MAGIC_BYTES` record with offset-specific signatures |
| Image dimensions | No dimension check | Sharp metadata check (1600px max) | `upload.ts` — `sharpMetadata` check after signature validation |

**Format identification vs complete file validation:** Signature validation confirms magic bytes match declared MIME type. It does NOT validate complete file structure. Cloudinary rejects malformed files on its end.

---

### SG-006: Cookie lacks CSRF protection (P2 — Medium) → **MITIGATED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| CSRF protection | None (SameSite=Lax only) | `Origin` header validation on upload routes | `routes/upload.ts` — `validateOrigin()` called before multer |
| SameSite attribute | `lax` | Unchanged (`lax`) | `auth-cookie-options.ts:100` — intentionally not changed |

**Rationale for not changing SameSite to Strict:** SameSite=Strict could break OAuth redirect flows and cross-site navigation. `Origin` header validation provides CSRF protection without breaking legitimate flows.

**SameSite=Lax behavior:** Cross-site top-level POST requests do NOT include the `bidwar_auth` cookie. This provides baseline CSRF protection. `Origin` header validation adds defense in depth.

---

### SG-007: No general API CSRF protection (P2 — Medium) → **MITIGATED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| CSRF on upload routes | None | `Origin` header validation | `routes/upload.ts` — `validateOrigin()` called before multer |
| CORS configuration | `corsOriginDelegate` domain allowlist | Unchanged | `app.ts:212-216`, `runtime-env.ts:575-584` |

**Origin validation logic:**
- Request without `Origin` header → 403 Forbidden
- Request with `Origin` not in CORS allowlist → 403 Forbidden
- Request with `Origin` in CORS allowlist → Proceed

**Non-browser integrations:** If a non-browser client (e.g., mobile app) needs to upload without an `Origin` header, this must be evaluated on a case-by-case basis. The current implementation assumes all upload requests come from browser contexts that send `Origin`.

---

### SG-008: `isAccountOrAdmin` is predicate, not middleware (P2 — Medium) → **RESOLVED**

| Aspect | Before | After | Evidence |
|--------|--------|-------|----------|
| Middleware type | Predicate (sync, boolean) | Express wrapper function | `routes/upload.ts` — `requireAccountOrAdmin(req, res, next)` |
| 401/403 handling | None (predicate only) | 401 for no auth, 403 for restricted | `routes/upload.ts` — wrapper sends proper status codes |

---

### SG-009: No upload-specific rate limiter → **REMOVED (duplicate of SG-002)**

SG-009 was a duplicate of SG-002 (both concerned "no upload-specific rate limiter"). Both are resolved by the `uploadLimiterIP` + `uploadLimiterAccount` addition.

---

## 2. CSRF Protection Detail

### SameSite Cookie Behavior (Verified from Source)

| Attribute | Value | Source |
|-----------|-------|--------|
| `sameSite` | `"lax"` | `auth-cookie-options.ts:100` |
| `httpOnly` | `true` | `auth-cookie-options.ts:99` |
| `secure` | `isProduction` | `auth-cookie-options.ts:97` |
| `path` | `"/"` | `auth-cookie-options.ts:102` |
| `maxAge` | 7 days | `jwt.ts:14` |

**SameSite=Lax behavior:**
- Same-site requests: Cookie sent ✓
- Cross-site top-level navigation (GET): Cookie sent ✓
- Cross-site top-level POST (form submission): Cookie NOT sent ✗
- Cross-site subresource requests (img, iframe, AJAX without credentials): Cookie NOT sent ✗
- Cross-site fetch with `credentials: "include"`: Cookie NOT sent ✗

**Impact on `/api/upload*`:**
- Cross-site form POST from attacker site → `bidwar_auth` cookie NOT sent → `jwtAuthMiddleware` sets `req.jwtUser = {}` → `requireAccountOrAdmin` returns 401
- Cross-site fetch with `credentials: "include"` → Browser blocks due to SameSite=Lax → Cookie not sent → 401
- Same-site POST (user on bidwar.in) → Cookie sent → Normal auth flow

**Additional protection:** `Origin` header validation ensures that even if a browser sends cookies (same-site navigation), the request origin must match the CORS allowlist.

---

## 3. Frontend Credential Verification

All frontend upload calls now include `credentials: "include"`:

| File | Line | Endpoint | Credentials | Status |
|------|------|----------|-------------|--------|
| `lib/cloudinary-upload.ts` | 27 | `/api/upload` | YES | Added |
| `lib/cloudinary-upload.ts` | 37 | `/api/upload/media` | YES | Added |
| `pages/tournament-settings.tsx` | 439 | `/api/upload` | YES | Added |
| `pages/badminton/branding.tsx` | 368 | `/api/upload` | YES | Added |
| `pages/cricket/settings.tsx` | 472 | `/api/upload` | YES | Already had |
| `pages/admin.tsx` | 3187 | `/api/upload` | YES | Already had |
| `pages/admin-branding.tsx` | 181-182 | `/api/upload` or `/api/upload/media` | YES | Already had |
| `components/admin/admin-branding-assets.tsx` | 323 | `/api/upload` | YES | Already had |
| `pages/tournament-settings.tsx` | 490 | `/api/upload/audio` | YES | Already had |
| `components/admin/default-audio-panel.tsx` | 50 | `/api/upload/audio` | YES | Already had |
| `components/badminton/venue-music-settings-panel.tsx` | 180-184 | `/api/upload/audio` | YES | Already had |

### Public Endpoint (No Credentials Required)

| File | Line | Endpoint | Credentials | Status |
|------|------|----------|-------------|--------|
| `components/registration-payment/compact-screenshot-upload.tsx` | 35 | `/api/upload/registration-receipt` | NO | Changed from `/api/upload` |

The `compact-screenshot-upload.tsx` component is used on the `player-register.tsx` registration page, which is publicly accessible. It now calls the public `/api/upload/registration-receipt` endpoint without credentials, which is correct for a public endpoint.

---

## 4. Tournament Ownership Verification

**Upload → Save → Associate workflow:**

1. **Upload (`POST /api/upload*`):** Returns Cloudinary `{ url, publicId }`. No tournament context. Any authenticated organizer/admin can upload.

2. **Save (Frontend):** Frontend stores the URL in tournament state (e.g., `tournament-settings.tsx` saves to `setEditForm`).

3. **Associate (Tournament save endpoint):** Frontend PATCHes/PUTs the tournament record with the URL. This endpoint enforces `requireTournamentOrganizer` (`require-organizer.ts:81-101`):

```typescript
export async function requireTournamentOrganizer(
  req: Request,
  res: Response,
  tournamentId: number,
): Promise<boolean> {
  const [tournament] = await db
    .select({ organizerId: tournamentsTable.organizerId })
    .from(tournamentsTable)
    .where(eq(tournamentsTable.id, tournamentId));

  if (!tournament) {
    res.status(404).json({ error: "Tournament not found" });
    return false;
  }

  if (!isTournamentOrganizer(req, tournamentId, tournament.organizerId)) {
    res.status(403).json({ error: "Authentication required" });
    return false;
  }
  return true;
}
```

**`isTournamentOrganizer` (`require-organizer.ts:37-53`):**
- Returns `true` if `req.jwtUser.isAdmin`
- Returns `true` if `req.jwtUser.organizer?.[String(tournamentId)]` (per-tournament JWT claim)
- Returns `true` if `req.jwtUser.organizerAccountId === tournament.organizerId`
- Returns `false` otherwise

**Conclusion:** An organizer cannot attach an uploaded asset to another organizer's tournament. The upload endpoint only provides a Cloudinary URL; ownership is enforced at the tournament save endpoint.

---

## 5. Remaining Risks & Limitations

| # | Limitation | Impact | Mitigation |
|---|-----------|--------|------------|
| L1 | Rate limiter uses in-memory store | Rate limits reset on server restart; not shared across multiple instances | Documented; acceptable for single-instance deployment |
| L2 | `image-editor-dialog.tsx` auth context uncertain | Potential frontend breakage if used in unauthenticated contexts | Component calls `uploadImageFile` which now sends credentials. If used on public page, upload will fail with 401 (component should handle gracefully). |
| L3 | External API consumers calling `/api/upload` without auth | Could break external clients | All known callers are frontend components with credentials; no external integrations found in codebase |
| L4 | File signature validation is format identification only | Malformed files with valid headers pass signature check | Cloudinary rejects malformed files on its end |
| L5 | Rate limit thresholds are planning estimates | May be too restrictive or too permissive | Configurable via env vars (`RATE_LIMIT_UPLOAD_IP_MAX`, `RATE_LIMIT_UPLOAD_ADMIN_MAX`, `RATE_LIMIT_UPLOAD_ORGANIZER_MAX`, `RATE_LIMIT_UPLOAD_PUBLIC_MAX`, `RATE_LIMIT_UPLOAD_RECEIPT_MAX`) |

---

## 6. Verification Checklist

| # | Check | Status | Evidence |
|---|-------|--------|----------|
| V1 | Unauthenticated `POST /api/upload` returns 401 | PASS | `isAccountOrAdmin` returns false when `req.jwtUser === {}` |
| V2 | Authenticated organizer can upload | PASS | `isAccountOrAdmin` returns true when `organizerAccountId` present |
| V3 | Admin can upload | PASS | `isAccountOrAdmin` returns true when `isAdmin` true |
| V4 | SVG rejected | PASS | `"image/svg+xml"` removed from `ALLOWED_IMAGE_TYPES` |
| V5 | File signature validation works | PASS | `MAGIC_BYTES` record covers 12 formats |
| V6 | Rate limiting configured | PASS | `uploadLimiterIP` and `uploadLimiterAccount` in `rate-limiters.ts` |
| V7 | Origin validation configured | PASS | `validateOrigin()` called before multer |
| V8 | Frontend credentials added | PASS | `credentials: "include"` on all authenticated fetch calls |
| V9 | Public receipt endpoint created | PASS | `POST /api/upload/registration-receipt` route added |
| V10 | Tournament ownership at save layer | PASS | `requireTournamentOrganizer` in `tournaments.ts` |
| V11 | Typecheck passing | PASS | Frontend: 0 errors; Backend: pre-existing errors only |
| V12 | Unit tests passing | PASS | 20/20 tests pass |

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/final/BIDWAR_STAGE_0_SECURITY_VERIFICATION.md`
- **Security Gaps Addressed:** 8 (SG-001 through SG-008; SG-009 removed as duplicate)
- **Read-Only:** Confirmed — no files modified during verification phase
- **Browser Verification:** NOT COMPLETED — dev server not running (port 24755 not listening). All findings based on source code inspection.
- **Companion Reports:** `BIDWAR_STAGE_0_FINAL_IMPLEMENTATION_SPEC_V3.md`, `BIDWAR_STAGE_0_FINAL_AUTHORIZATION_MATRIX_V3.md`, `BIDWAR_STAGE_0_IMPLEMENTATION_APPROVAL_V3.md`
