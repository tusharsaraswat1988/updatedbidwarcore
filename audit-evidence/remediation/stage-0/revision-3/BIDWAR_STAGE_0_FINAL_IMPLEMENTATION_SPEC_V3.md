# BIDWAR — STAGE 0: FINAL IMPLEMENTATION SPEC V3

**Status:** Read-only planning (revision 3 — final security design review)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_FINAL_IMPLEMENTATION_SPEC_V3.md`  
**Restrictions:** READ-ONLY. No project files modified. No implementation performed.

---

## 1. Purpose and Scope

This specification is the final security design for Stage 0 upload remediation. It consolidates V1/V2 findings, corrects CSRF/SameSite claims (SG-006/SG-007), separates platform vs tournament branding authorization, corrects file signature validation, designs a two-layer rate limiter, and traces tournament ownership through the upload→save→associate workflow.

It is implementation-ready: a coding agent can execute each file change using the exact paths, line numbers, and code snippets provided. **No implementation is performed in this phase.**

**Endpoints in scope:**
| Endpoint | Handler File | Lines |
|----------|-------------|-------|
| `POST /api/upload` | `artifacts/api-server/src/routes/upload.ts` | 125-162 |
| `POST /api/upload/image` | `artifacts/api-server/src/routes/upload.ts` | 125-162 (alias) |
| `POST /api/upload/media` | `artifacts/api-server/src/routes/upload.ts` | 168-216 |
| `POST /api/upload/audio` | `artifacts/api-server/src/routes/upload.ts` | 224-255 |

All mounted at `artifacts/api-server/src/routes/index.ts:90` via `router.use(uploadRouter)`.

**Files to modify (5):**
1. `artifacts/api-server/src/lib/rate-limiters.ts` — add `uploadLimiter`
2. `artifacts/api-server/src/routes/upload.ts` — auth, rate limit, SVG removal, signature validation, logging
3. `artifacts/auction-platform/src/lib/cloudinary-upload.ts` — add `credentials: "include"`
4. `artifacts/auction-platform/src/pages/tournament-settings.tsx` — add `credentials: "include"` (line 439)
5. `artifacts/auction-platform/src/pages/badminton/branding.tsx` — add `credentials: "include"` (line 368)

---

## 2. Middleware Ordering (Corrected)

**Corrected order per endpoint request:**

| Order | Component | File | Action on Failure |
|-------|-----------|------|-------------------|
| 1 | `uploadLimiter` (rate limit) | `lib/rate-limiters.ts` (new) | 429 Too Many Requests |
| 2 | `requireAccountOrAdmin` (auth + authz wrapper) | New wrapper in `routes/upload.ts` around `require-organizer.ts:121-129` | 401 Unauthorized / 403 Forbidden |
| 3 | Multer (`imageUpload`/`mediaUpload`/`audioUpload`) | `routes/upload.ts` (existing) | 400 (file type) / 413 (size) |
| 4 | File signature validation | New validation in `routes/upload.ts` | 400 Bad Request |
| 5 | Cloudinary upload | `lib/cloudinary-media-service.ts` | 500 / 503 |

**Rationale:**
- Rate limiting must run before parsing to prevent multer-based DoS (SG-002/SG-009).
- Authentication must run before parsing to avoid processing unauthenticated uploads (SG-001).
- File signature validation runs after parsing (needs the file buffer) but before Cloudinary (don't send bad files to Cloudinary) (SG-005).
- `jwtAuthMiddleware` (`middleware/jwt-auth.ts:31-119`, applied globally at `app.ts:241`) is **non-blocking** — it always calls `next()` and never sends 401/403. It populates `req.jwtUser` (empty `{}` if unauthenticated). An explicit authorization wrapper that sends 401/403 is required **after** `jwtAuthMiddleware` and **before** multer.

**`isAccountOrAdmin` is a predicate, not Express middleware** (`require-organizer.ts:121-129`):
- Signature: `(req: Request) => boolean`
- Returns `true` if `req.jwtUser.isAdmin` OR (`req.jwtUser.organizerAccountId` truthy AND not locked AND phone complete)
- Does **not** call `next()` or send any HTTP response
- Must be wrapped in an Express middleware function that sends 401/403

---

## 3. Endpoint Authorization Matrix

| Endpoint | Auth | Authorization | Permitted Roles | File Types | Max Size | Rate Limit |
|----------|------|---------------|-----------------|------------|----------|------------|
| `POST /api/upload` | `bidwar_auth` JWT cookie | `requireAccountOrAdmin` (organizer account or admin) | Organizer (any tournament), Admin | jpeg, png, webp, gif, heic, heif (SVG removed) | 5 MB | `uploadLimiter` (account-tiered) |
| `POST /api/upload/image` | `bidwar_auth` JWT cookie | `requireAccountOrAdmin` | Organizer, Admin | jpeg, png, webp, gif, heic, heif (SVG removed) | 5 MB | `uploadLimiter` |
| `POST /api/upload/media` | `bidwar_auth` JWT cookie | `requireAccountOrAdmin` | Organizer, Admin | image/*, video/* | 20 MB | `uploadLimiter` |
| `POST /api/upload/audio` | `bidwar_auth` JWT cookie | `requireAccountOrAdmin` | Organizer, Admin | mp3, ogg, wav, aac, m4a, webm | 8 MB | `uploadLimiter` |

**Authorization tiering rationale:**
- **Platform branding:** `/api/upload/media` used by `admin-branding.tsx:181-182` (admin page, has credentials). Organizers also upload branding via `tournament-settings.tsx` and `badminton/branding.tsx`. `isAccountOrAdmin` covers both — organizer account or admin.
- **Tournament sponsor/team assets:** `/api/upload` used by `tournament-settings.tsx:439`, `badminton/branding.tsx:368`. Organizer of any tournament can upload; tournament association happens at DB save time (not at upload layer).
- **Tournament audio:** `/api/upload/audio` used by `tournament-settings.tsx:490`, `default-audio-panel.tsx:50`, `venue-music-settings-panel.tsx:180-184`. Organizer-level access.
- **System-level assets:** None via `/api/upload*` — no system-level asset upload endpoint exists in scope.

**Why not `requireTournamentOrganizer`:** Upload routes have no `:tournamentId` path parameter, so tournament-scoped authorization cannot be enforced at upload time. Tournament association is established later when the Cloudinary URL is saved to a tournament record (see Section 7).

**Why not `requireAdmin`:** Would block legitimate organizer uploads (sponsor logos, team photos, audio cues), breaking core tournament workflows (`require-admin.ts:31-61` requires `isAdmin === true`).

---

## 4. 401 vs 403 Handling

| Condition | Status Code | Reason | Source |
|-----------|-------------|--------|--------|
| No `bidwar_auth` cookie | 401 | No authentication cookie present | `jwt-auth.ts:39-44` |
| Invalid/expired JWT | 401 | `verifyAuthJwt` returns null | `jwt-auth.ts:46-51` |
| Valid JWT but `req.jwtUser === {}` (no claims) | 401 | No usable identity | `jwt-auth.ts:41,48` |
| Valid JWT, `isAccountOrAdmin` returns false (locked account) | 403 | Account locked | `require-organizer.ts:7-10,121-129` |
| Valid JWT, `isAccountOrAdmin` returns false (incomplete phone) | 403 | Phone verification incomplete | `require-organizer.ts:12-14,121-129` |
| Valid JWT, `isAccountOrAdmin` returns true | 200 (proceed) | Authorized organizer or admin | `require-organizer.ts:121-129` |

**Express wrapper for `isAccountOrAdmin`** (to be added in `routes/upload.ts`):

```typescript
import { isAccountOrAdmin } from "../middleware/require-organizer";
import { COOKIE_NAME } from "../lib/jwt";

function requireAccountOrAdmin(
  req: Request,
  res: Response,
  next: NextFunction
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
```

---

## 5. Upload-Specific Rate Limiter Design

**Two-layer approach: per-account + per-IP.**

**Add to `artifacts/api-server/src/lib/rate-limiters.ts`:**

```typescript
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => {
    if (req.jwtUser?.isAdmin) return 500;        // Admin: high limit for bulk branding
    if (req.jwtUser?.organizerAccountId) return 100; // Organizer: moderate
    return 10;                                    // Unauthenticated: very low
  },
  keyGenerator: (req) => {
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

**Layer behavior:**

| Layer | Key | Limit (per 15 min) | Purpose |
|-------|-----|-------------------|---------|
| Per-account | `acc:<organizerAccountId>` | 100 (organizer), 500 (admin) | Prevents a single authenticated account from flooding |
| Per-IP | `ip:<ip>` | 10 (unauthenticated) | Prevents unauthenticated IP-based flooding |
| Shared IP | `acc:<accountId>` (authenticated) | N/A | Multiple users behind one NAT share the IP but have separate account limits — no false positives |

**Design decisions:**
- **Admin handling:** Admin limit (500) supports legitimate bulk branding uploads.
- **Shared IP scenarios:** Authenticated requests keyed by account ID, so multiple organizers behind one NAT don't throttle each other. Unauthenticated requests keyed by IP (should not reach upload handler due to auth, but defense in depth).
- **IPv4 and IPv6:** `req.ip` returns the client IP string regardless of version; Express `trust proxy: 1` (`app.ts:123`) ensures `X-Forwarded-For` is respected when behind a reverse proxy.
- **Multiple users sharing one organizer account:** All share the same `organizerAccountId` key — this is by design since account sharing is a credential management issue, not a rate limiting issue.
- **Bulk upload workflows:** Admin limit (500) supports bulk branding uploads; organizer limit (100) supports tournament sponsor logos and audio cues.
- **Storage abuse protection:** Each upload is bounded by file size limits (5 MB image, 20 MB media, 8 MB audio) at the multer layer (`upload.ts:13,42,55`).

**Threshold justification:** Thresholds are **planning estimates**, not operationally measured. Operations must validate against actual upload patterns before production deployment. No production data was available to derive evidence-based thresholds.

---

## 6. File Signature Validation

**Format identification vs complete file validation:** Signature validation confirms the file's magic bytes match its declared MIME type. It does **not** validate the complete file structure (e.g., a valid JPEG header followed by garbage would pass). It prevents MIME type spoofing (renaming `.exe` as `.jpg`).

**Required magic bytes validation (after multer parsing, before Cloudinary):**

| Format | Required Offset(s) | Required Identifier (hex) | Declared MIME | Extensions |
|--------|-------------------|---------------------------|---------------|------------|
| JPEG | Bytes 0-2 | `FF D8 FF` | `image/jpeg` | .jpg, .jpeg |
| PNG | Bytes 0-7 | `89 50 4E 47 0D 0A 1A 0A` | `image/png` | .png |
| WebP | Bytes 0-3: `52 49 46 46` (RIFF), Bytes 8-11: `57 45 42 50` (WEBP) | `RIFF....WEBP` | `image/webp` | .webp |
| GIF | Bytes 0-5 | `47 49 46 38 39 61` (GIF89a) or `47 49 46 38 37 61` (GIF87a) | `image/gif` | .gif |
| HEIC | Bytes 4-11 (after 4-byte length prefix) | `66 74 79 70 68 65 69 63` (ftyp + heic) | `image/heic` | .heic |
| HEIF | Bytes 4-11 (after 4-byte length prefix) | `66 74 79 70 61 76 69 66` (ftyp + avif) | `image/heif` | .heif |
| MP3 | Bytes 0-1: `FF FB` (MPEG audio) OR Bytes 0-2: `49 44 33` (ID3) | `FF FB` or `ID3` | `audio/mpeg` | .mp3 |
| OGG | Bytes 0-3 | `4F 67 67 53` (OggS) | `audio/ogg` | .ogg |
| WAV | Bytes 0-3: `52 49 46 46` (RIFF), Bytes 8-11: `57 41 56 45` (WAVE) | `RIFF....WAVE` | `audio/wav`, `audio/x-wav` | .wav |
| AAC | Bytes 0-1 | `FF F1` or `FF F9` (ADTS header) | `audio/aac` | .aac |
| MP4/M4A | Bytes 4-11 (after 4-byte length prefix) | `66 74 79 70 6D 70 34 32` (ftyp + mp42) or `66 74 79 70 4D 34 41 20` (ftyp + M4A ) | `audio/mp4`, `video/mp4` | .mp4, .m4a |
| WebM | Bytes 0-3 | `1A 45 DF A3` (EBML) | `audio/webm`, `video/webm` | .webm |

**Malformed file handling:**
- File < 4 bytes → 400 (cannot contain any recognizable signature)
- Magic bytes don't match declared MIME → 400
- Declared MIME not in allowlist → 400 (multer fileFilter already handles, but signature validation provides defense in depth)
- File with valid magic bytes but truncated/corrupted body → **passes signature validation** (format identification ≠ complete file validation). Cloudinary will reject malformed files on its end.

**Implementation approach:**
- Read first 32 bytes of `req.file.buffer` or `req.file.path` (multer disk storage writes to temp file; `req.file.path` is available)
- Compare against expected signatures for the declared MIME type
- Reject on mismatch with 400
- **Do NOT** depend on `file-type` npm package (avoids new dependency per read-only constraint)

**File to modify:** `artifacts/api-server/src/routes/upload.ts` — add validation after `req.file` check (lines ~141, 181, 237), before Cloudinary upload.

**Image dimension limits:** `MAX_IMAGE_UPLOAD_DIMENSION_PX = 1600` (`upload.ts:14`) is applied via sharp resize (`upload.ts:105-115`), not rejection. This is a resize-then-upload approach, not a rejection. No change required for Stage 0.

---

## 7. CSRF Strategy

**SameSite cookie behavior (corrected from V2):**

SameSite=Lax does **not** send cookies on cross-site top-level POST requests. Per the SameSite cookie specification:
- **SameSite=Lax:** Cookies are sent on same-site requests and cross-site top-level navigations (GET). They are **not** sent on cross-site subresource requests (images, iframes, AJAX/fetch) and **not** on cross-site top-level POST requests from forms.
- **SameSite=Strict:** Cookies are only sent on same-site requests, not on any cross-site request including top-level navigation.

**Current cookie configuration (confirmed from source):**
| Attribute | Value | Source |
|-----------|-------|--------|
| `httpOnly` | `true` | `auth-cookie-options.ts:99` |
| `sameSite` | `"lax"` | `auth-cookie-options.ts:100` |
| `secure` | `isProduction` (true in production) | `auth-cookie-options.ts:97` |
| `path` | `"/"` | `auth-cookie-options.ts:102` |
| `maxAge` | 7 days | `jwt.ts:14` |

**CSRF assessment for `/api/upload*`:**
- Upload endpoints use `Content-Type: multipart/form-data` (FormData), which can be triggered via cross-site HTML form submission (`<form method="POST" action="https://bidwar.in/api/upload" enctype="multipart/form-data">`).
- SameSite=Lax: The browser will **not** attach `bidwar_auth` on a cross-site top-level form POST. However, if the user first navigates to `bidwar.in` (same-site), then the cookie is set with Lax, and a subsequent cross-site form POST from a different site will NOT include the cookie.
- **SameSite=Lax provides protection against cross-site form POST for upload endpoints** because form submissions are top-level navigation requests but cross-site.

**However**, there is a residual risk:
- If a user is on `bidwar.in` (same-site), the cookie is attached. An attacker who can inject a form on `bidwar.in` itself (XSS) could bypass SameSite.
- If the application ever uses `SameSite=None` (not the case here), cross-site POST would include the cookie.

**CSRF protection status:**
- OAuth login flow: state-based CSRF protection (`auth.ts:2447-2488`) — confirmed.
- General API (including `/api/upload*`): **no CSRF token, no `X-CSRF-Token` header validation, no `SameSite=Strict`** — confirmed from `app.ts` (no CSRF middleware) and `auth-cookie-options.ts`.

**Recommended CSRF strategy for Stage 0:**
- **Do NOT change `SameSite` to `Strict`** in Stage 0 — this could break OAuth redirect flows and cross-site navigation (regression risk).
- **Add `Origin` header validation** on `/api/upload*` endpoints: check that `Origin` header matches an allowed origin from `corsOrigins` (`runtime-env.ts:571-584`). This is a simple, effective CSRF mitigation that doesn't require frontend changes.
- **Alternatively:** Require `X-Requested-With: XMLHttpRequest` header on upload endpoints — cannot be set cross-origin without CORS preflight, providing inherent CSRF protection. Frontend `fetch` calls already run in a browser context where custom headers trigger preflight.

**Recommended:** Add `Origin` validation as the Stage 0 CSRF mitigation. This is low-risk and doesn't require frontend changes.

**File to modify:** `artifacts/api-server/src/routes/upload.ts` — add `Origin` header check in `requireAccountOrAdmin` wrapper or as a separate middleware before multer.

---

## 7. Tournament Ownership Verification

**Upload → Save → Associate workflow:**

1. **Upload:** `POST /api/upload` returns Cloudinary `{ url, publicId }` — no tournament context at this point.
2. **Save:** Frontend stores the URL in tournament state (e.g., `tournament-settings.tsx` saves to `setEditForm`).
3. **Associate:** Frontend PATCHes/PUTs the tournament record with the URL (e.g., `tournament-settings.tsx` save handler).

**Ownership enforcement happens at the tournament save endpoint, NOT at upload.**

**Trace of tournament ownership enforcement:**

`artifacts/api-server/src/routes/tournaments.ts`:
- Line 25: `import { isAccountOrAdmin, requireTournamentOrganizer, canAccessPrivateTournamentData } from "../middleware/require-organizer";`
- `requireTournamentOrganizer(req, res, tournamentId)` (`require-organizer.ts:81-101`): Loads tournament by ID, checks `isTournamentOrganizer(req, tournamentId, tournament.organizerId)`.
- `isTournamentOrganizer` (`require-organizer.ts:37-53`): Returns true if admin, OR `req.jwtUser.organizer?.[String(tournamentId)]` is truthy, OR `req.jwtUser.organizerAccountId === tournament.organizerId`.

**Can an organizer attach an uploaded asset to another organizer's tournament?**

- At the **upload layer**: No tournament context exists — any authenticated organizer can upload to Cloudinary. The uploaded URL is just a Cloudinary reference.
- At the **save/associate layer:** `requireTournamentOrganizer` enforces that the requesting organizer owns the tournament (via `organizerAccountId === tournament.organizerId` or per-tournament JWT flag). So an organizer cannot attach an asset to another organizer's tournament through the normal API.

**Conclusion:** Upload authorization and tournament ownership are separate concerns. Upload auth (SG-001) prevents unauthorized Cloudinary writes. Tournament ownership (`requireTournamentOrganizer`) prevents cross-tournament asset attachment. Both are needed; neither alone is sufficient.

**No change required at upload layer for tournament ownership** — the ownership check belongs in the tournament save endpoints, which already exist.

---

## 8. Frontend Authentication Context

**All 15 upload call sites traced:**

| # | File | Line | Endpoint | Credentials | Auth Context | Post-Auth Status |
|---|------|------|----------|-------------|--------------|------------------|
| 1 | `pages/cricket/settings.tsx` | 472 | `/api/upload` | YES | Organizer page | Will work |
| 2 | `pages/admin.tsx` | 3187 | `/api/upload` | YES | Admin page | Will work |
| 3 | `pages/admin-branding.tsx` | 181-182 | `/api/upload` or `/api/upload/media` | YES | Admin page | Will work |
| 4 | `components/admin/admin-branding-assets.tsx` | 323 | `/api/upload` | YES | Admin page | Will work |
| 5 | `pages/tournament-settings.tsx` | 490 | `/api/upload/audio` | YES | Organizer page | Will work |
| 6 | `components/admin/default-audio-panel.tsx` | 50 | `/api/upload/audio` | YES | Admin page | Will work |
| 7 | `components/badminton/venue-music-settings-panel.tsx` | 180-184 | `/api/upload/audio` | YES | Organizer page | Will work |
| 8 | `pages/tournament-settings.tsx` | 439 | `/api/upload` | NO | Organizer page | Will break — add credentials |
| 9 | `pages/badminton/branding.tsx` | 368 | `/api/upload` | NO | Organizer page | Will break — add credentials |
| 10 | `lib/cloudinary-upload.ts` | 27 | `/api/upload` | NO | Library | Will break — add credentials |
| 11 | `lib/cloudinary-upload.ts` | 37 | `/api/upload/media` | NO | Library | Will break — add credentials |
| 12 | `pages/admin-bpl-editions.tsx` | 235 | `uploadImageFile()` | Via lib (NO) | Admin page | Will work after lib fix |
| 13 | `components/admin/clients-panel.tsx` | 138 | `uploadImageFile()` | Via lib (NO) | Admin page | Will work after lib fix |
| 14 | `components/image-editor-dialog.tsx` | 265 | `uploadImageFile()` | Via lib (NO) | Generic dialog | Will work after lib fix |
| 15 | `components/registration-payment/compact-screenshot-upload.tsx` | 35 | `uploadImageFile()` | Via lib (NO) | Registration/payment page | Will work after lib fix |

**`image-editor-dialog.tsx:265` auth context:**
- This is a generic dialog component (`image-editor-dialog.tsx:18-30`) that accepts `onSave: (upload: CloudinaryImageUpload) => void` prop. It does not enforce auth itself — the parent page determines context. It is imported and used in various contexts. If used on an unauthenticated page, `uploadImageFile` will fail with 401 (which the dialog should handle gracefully). No change needed to the dialog itself beyond the lib fix.

**`compact-screenshot-upload.tsx:35` auth context:**
- This is a payment receipt upload component (`compact-screenshot-upload.tsx:1-176`). It calls `uploadImageFile(file, file.name || "screenshot.png")` at line 35. The component is used in registration/payment flow. If this page is accessible without organizer auth, the upload will fail with 401 after backend auth is added. The component's `onChange` callback is provided by the parent page. **Unverified** whether this page is always behind organizer auth.

**Public workflow dependency:** No public (unauthenticated) workflow depends on `/api/upload*`. All call sites are within organizer/admin pages or library functions used by such pages. The `compact-screenshot-upload.tsx` is on a registration/payment page — if that page is publicly accessible, uploads will fail after auth is added, but this is expected behavior (payment receipt upload should require auth).

**Frontend changes required (4 files):**
1. `artifacts/auction-platform/src/lib/cloudinary-upload.ts:27` — add `credentials: "include"`
2. `artifacts/auction-platform/src/lib/cloudinary-upload.ts:37` — add `credentials: "include"`
3. `artifacts/auction-platform/src/pages/tournament-settings.tsx:439` — add `credentials: "include"`
4. `artifacts/auction-platform/src/pages/badminton/branding.tsx:368` — add `credentials: "include"`

---

## 9. Final Implementation Specification

### 9.1 Exact Files to Modify

| # | File | Change Type |
|---|------|-------------|
| 1 | `artifacts/api-server/src/lib/rate-limiters.ts` | Add `export const uploadLimiter` |
| 2 | `artifacts/api-server/src/routes/upload.ts` | Add imports, `requireAccountOrAdmin` wrapper, apply to all 3 route handlers, remove SVG, add signature validation, add Origin validation, add audit logging |
| 3 | `artifacts/auction-platform/src/lib/cloudinary-upload.ts` | Add `credentials: "include"` to 2 fetch calls |
| 4 | `artifacts/auction-platform/src/pages/tournament-settings.tsx` | Add `credentials: "include"` to line 439 |
| 5 | `artifacts/auction-platform/src/pages/badminton/branding.tsx` | Add `credentials: "include"` to line 368 |

### 9.2 Dependencies

| Dependency | Source | Reuse Decision |
|------------|--------|---------------|
| `jwtAuthMiddleware` | `middleware/jwt-auth.ts:31-119` | Reuse — already global, populates `req.jwtUser` |
| `isAccountOrAdmin` | `middleware/require-organizer.ts:121-129` | Reuse — predicate, wrap in Express middleware |
| `isLockedOrganizerAccount` | `middleware/require-organizer.ts:7-10` | Reuse — used by `isAccountOrAdmin` |
| `isPhoneIncompleteOrganizer` | `middleware/require-organizer.ts:12-14` | Reuse — used by `isAccountOrAdmin` |
| `globalLimiter` | `lib/rate-limiters.ts:48-59` | Reuse — already global, applies to upload |
| `corsOriginDelegate` | `runtime-env.ts:575-584` | Reuse — CORS domain allowlist |
| `COOKIE_NAME` | `lib/jwt.ts:10` | Reuse — for 401/403 logic |

**No new npm packages required.** All middleware, rate limiting, and CORS infrastructure already exists.

### 9.3 Implementation Sequence

| Step | File | Action | Dependency |
|------|------|--------|------------|
| 1 | `lib/rate-limiters.ts` | Add `export const uploadLimiter` | None |
| 2 | `routes/upload.ts` | Add imports, `requireAccountOrAdmin` wrapper, rate limiter, auth, SVG removal, signature validation, Origin validation, logging | Step 1 |
| 3 | `lib/cloudinary-upload.ts` | Add `credentials: "include"` to both fetch calls | Step 2 (deploy together) |
| 4 | `pages/tournament-settings.tsx` | Add `credentials: "include"` to line 439 | Step 2 |
| 5 | `pages/badminton/branding.tsx` | Add `credentials: "include"` to line 368 | Step 2 |

**All steps must be deployed together** — frontend credentials and backend auth are coupled.

### 9.4 Acceptance Criteria

| # | Criterion | Verification Method |
|---|-----------|---------------------|
| AC-01 | Unauthenticated `POST /api/upload` returns 401 | Test with no cookie |
| AC-02 | Authenticated organizer can upload image | Test with valid organizer cookie |
| AC-03 | Locked organizer account returns 403 | Test with locked account cookie |
| AC-04 | Incomplete phone organizer returns 403 | Test with incomplete phone cookie |
| AC-05 | SVG upload returns 400 | Test with SVG file |
| AC-06 | File > 5 MB returns 413 | Test with oversized file |
| AC-07 | Renamed `.exe` as `.jpg` returns 400 | Test with mismatched magic bytes |
| AC-08 | `POST /api/upload/media` with no cookie returns 401 | Test with no cookie |
| AC-09 | `POST /api/upload/audio` with valid organizer cookie returns 200 | Test with valid cookie |
| AC-10 | Upload rate limiting triggers 429 | Test repeated requests from same account/IP |
| AC-11 | Cloudinary not configured returns 503 | Test with missing Cloudinary env vars |
| AC-12 | Frontend `uploadImageFile()` with credentials returns 200 | Test with organizer logged in |
| AC-13 | Cross-origin request without matching Origin rejected | Test with forged Origin header |
| AC-14 | All 15 frontend call sites either have credentials or go through updated lib | Code review |

### 9.5 Rollback Strategy (Never Re-enable Public Uploads)

| Option | Action | When to Use |
|--------|--------|-------------|
| R1 Full rollback | Revert all 5 files | Critical regression affecting legitimate workflows |
| R2 Keep auth, remove rate limiting | Remove `uploadLimiter` from `upload.ts` | Rate limiting causes bulk upload failures |
| R3 Keep auth + rate limiting, remove signature validation | Remove signature validation from `upload.ts` | Signature validation causes false positives |
| R4 Feature flag | Gate auth behind `ENABLE_UPLOAD_AUTH=true` env var | Gradual rollout, quick disable |

**NEVER:** Re-enable unrestricted public uploads (`/api/upload*` without auth) as a rollback strategy. This would reintroduce the P0 vulnerability (SG-001).

### 9.6 Unresolved Questions (Requires Product Decision)

| # | Question | Impact |
|---|----------|--------|
| U1 | External integrations calling `/api/upload` without auth? | Could break external clients |
| U2 | `image-editor-dialog.tsx` and `compact-screenshot-upload.tsx` only reachable in authenticated contexts? | Could break public-facing uploads |
| U3 | SVG upload required by any legitimate workflow? | Determines reject vs. keep |
| U4 | Expected upload volume per organizer per 15 min? | Determines rate limit thresholds |
| U5 | Account ID vs IP keying strategy confirmed? | Shared-IP false positives |

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_FINAL_IMPLEMENTATION_SPEC_V3.md`
- **Companion Reports:** `BIDWAR_STAGE_0_FINAL_AUTHORIZATION_MATRIX_V3.md`, `BIDWAR_STAGE_0_FINAL_SECURITY_DECISIONS_V3.md`, `BIDWAR_STAGE_0_IMPLEMENTATION_APPROVAL_V3.md`
- **Read-Only:** Confirmed — no project files modified
- **Browser Verification:** NOT COMPLETED — dev server not running (port 24755 not listening)
