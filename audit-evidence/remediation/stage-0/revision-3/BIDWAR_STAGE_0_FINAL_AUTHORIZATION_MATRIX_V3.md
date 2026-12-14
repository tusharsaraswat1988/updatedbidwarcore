# BIDWAR — STAGE 0: FINAL AUTHORIZATION MATRIX V3

**Status:** Read-only planning (revision 3 — final security design review)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_FINAL_AUTHORIZATION_MATRIX_V3.md`  
**Restrictions:** No project files modified. No implementation performed.

---

## 1. Upload Endpoints Inspected

| # | Endpoint | Handler File | Lines | Route Mount |
|---|----------|-------------|-------|-------------|
| 1 | `POST /api/upload` | `artifacts/api-server/src/routes/upload.ts` | 125-162 | `routes/index.ts:90` |
| 2 | `POST /api/upload/image` | `artifacts/api-server/src/routes/upload.ts` | 125-162 (alias) | `routes/index.ts:90` |
| 3 | `POST /api/upload/media` | `artifacts/api-server/src/routes/upload.ts` | 168-216 | `routes/index.ts:90` |
| 4 | `POST /api/upload/audio` | `artifacts/api-server/src/routes/upload.ts` | 224-255 | `routes/index.ts:90` |

**Total endpoints inspected: 4** (3 unique handlers; `/upload` and `/upload/image` share one handler)

---

## 2. Middleware Ordering (Corrected in V3)

The original V1 plan incorrectly placed authentication before rate limiting and file parsing. V2 corrected this. V3 maintains the corrected order:

| Order | Component | File | Action on Failure |
|-------|-----------|------|-------------------|
| 1 | `uploadLimiter` (rate limit) | `lib/rate-limiters.ts` (new) | 429 Too Many Requests |
| 2 | `requireAccountOrAdmin` (auth + authz wrapper) | New wrapper in `routes/upload.ts` around `require-organizer.ts:121-129` | 401 Unauthorized / 403 Forbidden |
| 3 | Origin validation (CSRF) | New check in `routes/upload.ts` | 403 Forbidden (origin mismatch) |
| 4 | Multer (`imageUpload`/`mediaUpload`/`audioUpload`) | `routes/upload.ts` (existing) | 400 (file type) / 413 (size) |
| 5 | File signature validation | New validation in `routes/upload.ts` | 400 Bad Request |
| 6 | Cloudinary upload | `lib/cloudinary-media-service.ts` | 500 / 503 |

**Critical finding:** `jwtAuthMiddleware` (`middleware/jwt-auth.ts:31-119`, applied globally at `app.ts:241`) is **non-blocking** — it always calls `next()` and never sends 401/403. It populates `req.jwtUser` (empty `{}` if unauthenticated). Therefore, adding `jwtAuthMiddleware` to upload routes would NOT block unauthenticated requests. An explicit authorization wrapper that sends 401/403 is required **after** `jwtAuthMiddleware` and **before** multer.

**`isAccountOrAdmin` is a predicate, not Express middleware** (`require-organizer.ts:121-129`):
- Signature: `(req: Request) => boolean`
- Returns `true` if `req.jwtUser.isAdmin` OR (`req.jwtUser.organizerAccountId` truthy AND not locked AND phone complete)
- Does **not** call `next()` or send any HTTP response
- Must be wrapped in an Express middleware function that sends 401/403

---

## 3. `isAccountOrAdmin` — Signature and Behavior Analysis

**File:** `artifacts/api-server/src/middleware/require-organizer.ts:121-129`

```typescript
export function isAccountOrAdmin(req: Request): boolean {
  const u = req.jwtUser;
  if (!u) return false;
  if (u.isAdmin) return true;
  if (!u.organizerAccountId) return false;
  if (isLockedOrganizerAccount(req)) return false;
  if (isPhoneIncompleteOrganizer(req)) return false;
  return true;
}
```

| Property | Value | Source |
|----------|-------|--------|
| Signature | `(req: Request) => boolean` | `require-organizer.ts:121` |
| Type | **Predicate (sync)**, NOT Express middleware | Returns boolean, does not call `next()` or send responses |
| Requires `req.jwtUser` | Yes | Populated by `jwtAuthMiddleware` (global, `app.ts:241`) |
| Admin bypass | `u.isAdmin === true` → returns `true` | Line 124 |
| Organizer requirement | `u.organizerAccountId` must be truthy | Line 125 |
| Lock check | `isLockedOrganizerAccount(req)` → returns `false` if locked | Line 126, `require-organizer.ts:7-10` |
| Phone check | `isPhoneIncompleteOrganizer(req)` → returns `false` if incomplete | Line 127, `require-organizer.ts:12-14` |
| Sends HTTP response | **NO** — predicate only | No `res.status()` or `res.json()` calls |
| Calls `next()` | **NO** — not Express middleware | No `next()` parameter |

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

**401 vs 403 distinction:**

| Condition | Status Code | Reason | Source |
|-----------|-------------|--------|--------|
| No `bidwar_auth` cookie | 401 | No authentication cookie present | `jwt-auth.ts:39-44` |
| Invalid/expired JWT | 401 | `verifyAuthJwt` returns null | `jwt-auth.ts:46-51` |
| Valid JWT but `req.jwtUser === {}` (no claims) | 401 | No usable identity | `jwt-auth.ts:41,48` |
| Valid JWT but `isAccountOrAdmin` returns false (locked account) | 403 | Account locked | `require-organizer.ts:7-10,121-129` |
| Valid JWT but `isAccountOrAdmin` returns false (incomplete phone) | 403 | Phone verification incomplete | `require-organizer.ts:12-14,121-129` |
| Valid JWT, `isAccountOrAdmin` returns true | 200 (proceed) | Authorized organizer or admin | `require-organizer.ts:121-129` |

---

## 4. Authorization Matrix — Per-Endpoint (Final)

### 4.1 `POST /api/upload` and `POST /api/upload/image` — General Image Upload

| Property | Value | Source / Evidence |
|----------|-------|-------------------|
| Current authentication | **NONE** | `upload.ts:125` — handler directly after multer, no auth middleware |
| Current authorization | **NONE** | Same line |
| Required authentication | `bidwar_auth` JWT cookie (via `jwtAuthMiddleware`, global `app.ts:241`) | Cookie must be present and verifiable |
| Required authorization | `requireAccountOrAdmin` wrapper → 401 if false, 403 if account restricted | `require-organizer.ts:121-129` |
| Permitted roles | Organizer (any tournament), Admin | `isAccountOrAdmin` allows any `organizerAccountId` or `isAdmin` |
| Ownership requirement | **None** — general-purpose upload, no tournament context | Upload route has no `:tournamentId` parameter |
| File types | jpeg, png, webp, gif, heic, heif (SVG removed) | `upload.ts:16-24` (`ALLOWED_IMAGE_TYPES`) minus SVG |
| Max size | 5 MB | `upload.ts:13` (`MAX_IMAGE_UPLOAD_BYTES`) |
| Rate limit | `uploadLimiter` (account-tiered: admin 500, organizer 100, unauth 10 per 15min) | `lib/rate-limiters.ts` (new) |
| CSRF protection | `Origin` header validation (new) | New check in `upload.ts` |

**Frontend dependencies (15 call sites):**

| # | File | Line | Endpoint | Credentials | Post-Auth Status |
|---|------|------|----------|-------------|------------------|
| 1 | `pages/cricket/settings.tsx` | 472 | `/api/upload` | YES | Will work |
| 2 | `pages/admin.tsx` | 3187 | `/api/upload` | YES | Will work |
| 3 | `pages/admin-branding.tsx` | 181-182 | `/api/upload` or `/api/upload/media` | YES | Will work |
| 4 | `components/admin/admin-branding-assets.tsx` | 323 | `/api/upload` | YES | Will work |
| 5 | `pages/tournament-settings.tsx` | 490 | `/api/upload/audio` | YES | Will work |
| 6 | `components/admin/default-audio-panel.tsx` | 50 | `/api/upload/audio` | YES | Will work |
| 7 | `components/badminton/venue-music-settings-panel.tsx` | 180-184 | `/api/upload/audio` | YES | Will work |
| 8 | `pages/tournament-settings.tsx` | 439 | `/api/upload` | NO | **Will break** — add `credentials: "include"` |
| 9 | `pages/badminton/branding.tsx` | 368 | `/api/upload` | NO | **Will break** — add `credentials: "include"` |
| 10 | `lib/cloudinary-upload.ts` | 27 | `/api/upload` | NO | **Will break** — add `credentials: "include"` |
| 11 | `lib/cloudinary-upload.ts` | 37 | `/api/upload/media` | NO | **Will break** — add `credentials: "include"` |
| 12 | `pages/admin-bpl-editions.tsx` | 235 | `uploadImageFile()` | Via lib (NO) | Will work after lib fix |
| 13 | `components/admin/clients-panel.tsx` | 138 | `uploadImageFile()` | Via lib (NO) | Will work after lib fix |
| 14 | `components/image-editor-dialog.tsx` | 265 | `uploadImageFile()` | Via lib (NO) | Will work after lib fix |
| 15 | `components/registration-payment/compact-screenshot-upload.tsx` | 35 | `uploadImageFile()` | Via lib (NO) | Will work after lib fix |

**Total: 15 call sites** (7 with credentials, 8 without)

### 4.2 `POST /api/upload/media` — Media (Image + Video)

| Property | Value | Source / Evidence |
|----------|-------|-------------------|
| Current authentication | **NONE** | `upload.ts:168` — handler directly after multer |
| Current authorization | **NONE** | Same line |
| Required authentication | `bidwar_auth` JWT cookie | |
| Required authorization | `requireAccountOrAdmin` wrapper → 401 if false | |
| Permitted roles | Organizer, Admin | |
| Ownership requirement | **None** — general-purpose upload | |
| File types | image/*, video/* | `upload.ts:44-45` |
| Max size | 20 MB | `upload.ts:42` |
| Rate limit | `uploadLimiter` | |
| CSRF protection | `Origin` header validation | |
| Frontend dependencies | `cloudinary-upload.ts:37` (NO creds), `admin-branding.tsx:181-182` (HAS creds) |

### 4.3 `POST /api/upload/audio` — Audio Upload

| Property | Value | Source / Evidence |
|----------|-------|-------------------|
| Current authentication | **NONE** | `upload.ts:224` — handler directly after multer |
| Current authorization | **NONE** | Same line |
| Required authentication | `bidwar_auth` JWT cookie | |
| Required authorization | `requireAccountOrAdmin` wrapper → 401 if false | |
| Permitted roles | Organizer, Admin | |
| Ownership requirement | **None** | |
| File types | mp3, ogg, wav, aac, m4a, webm | `upload.ts:57-65` |
| Max size | 8 MB | `upload.ts:55` |
| Rate limit | `uploadLimiter` | |
| CSRF protection | `Origin` header validation | |
| Frontend dependencies | `tournament-settings.tsx:490` (HAS creds), `default-audio-panel.tsx:50` (HAS creds), `venue-music-settings-panel.tsx:180-184` (HAS creds) |

---

## 5. Authorization Tiering — Asset Classification

| Asset Type | Endpoint(s) | Authorization | Rationale |
|------------|-------------|---------------|-----------|
| Platform branding (admin uploads) | `/api/upload/media` via `admin-branding.tsx:181-182` | `requireAccountOrAdmin` (admin or organizer) | Admin branding page requires admin auth; organizers also upload branding. `isAccountOrAdmin` covers both. |
| Tournament sponsor logos | `/api/upload` via `tournament-settings.tsx:439`, `badminton/branding.tsx:368` | `requireAccountOrAdmin` | Organizer of any tournament can upload sponsor logos. Tournament association happens at DB save time (tournament save endpoint enforces `requireTournamentOrganizer`). |
| Team images (owner photo, team logo) | `/api/upload` via `team-form.tsx`, `admin-branding-assets.tsx` | `requireAccountOrAdmin` | Organizer or admin uploads team assets. |
| Tournament audio (countdown, sold, break music) | `/api/upload/audio` via `tournament-settings.tsx:490`, `default-audio-panel.tsx:50`, `venue-music-settings-panel.tsx:180-184` | `requireAccountOrAdmin` | Organizer uploads tournament audio cues. |
| Payment receipt screenshots | `/api/upload` via `compact-screenshot-upload.tsx:35` | `requireAccountOrAdmin` | Registration/payment page — if publicly accessible, upload will fail with 401 (expected: payment receipt upload should require auth). |
| System-level assets | None via `/api/upload*` | N/A | No system-level asset upload endpoint exists in scope. |

**Why not `requireTournamentOrganizer`:** Upload routes have no `:tournamentId` path parameter, so tournament-scoped authorization cannot be enforced at the upload layer. Tournament association is established later when the uploaded URL is saved to a tournament record (e.g., `tournament-settings.tsx` saves the URL to a specific tournament via `requireTournamentOrganizer` at the save endpoint).

**Why not `requireAdmin`:** Would block legitimate organizer uploads (sponsor logos, team photos, audio cues), breaking core tournament workflows (`require-admin.ts:31-61` requires `isAdmin === true`).

**Cross-tournament ownership at upload layer:** Acceptable — the uploaded URL is just a Cloudinary reference; it doesn't grant access to any tournament data. Ownership enforcement happens at the tournament save endpoint (`tournaments.ts` uses `requireTournamentOrganizer`).

---

## 6. Frontend Authentication Context — Uncertain Components

### `image-editor-dialog.tsx:265`
- Generic dialog component (`image-editor-dialog.tsx:18-30`) accepting `onSave: (upload: CloudinaryImageUpload) => void` prop
- Does not enforce auth itself — parent page determines context
- Used in various contexts; if used on an unauthenticated page, `uploadImageFile` will fail with 401 (dialog should handle gracefully)
- **No change needed to the dialog itself** beyond the lib fix (`cloudinary-upload.ts:27` adding `credentials: "include"`)

### `compact-screenshot-upload.tsx:35`
- Payment receipt upload component used in registration/payment flow
- Calls `uploadImageFile(file, file.name || "screenshot.png")` at line 35
- If the parent page is accessible without organizer auth, upload will fail with 401 after backend auth is added
- **Unverified** whether this page is always behind organizer auth — requires product decision (U2)

**Public workflow dependency:** No public (unauthenticated) workflow depends on `/api/upload*`. All call sites are within organizer/admin pages or library functions used by such pages. The `compact-screenshot-upload.tsx` is on a registration/payment page — if that page is publicly accessible, uploads will fail after auth is added, but this is expected behavior (payment receipt upload should require auth).

---

## 7. Read-Only Confirmation

**Confirmed:** No existing application files, databases, configurations, or secrets were modified. No penetration testing performed. Only new Markdown reports were created in `audit-evidence/remediation/stage-0/revision-3/`.

**Browser Verification:** NOT COMPLETED — dev server not running (port 24755 not listening). All findings based on source code inspection.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_FINAL_AUTHORIZATION_MATRIX_V3.md`
- **Endpoints Inspected:** 4 (3 unique handlers)
- **Frontend Call Sites Traced:** 15
- **`isAccountOrAdmin` Status:** Predicate (sync), NOT Express middleware — requires wrapper
- **Read-Only:** Confirmed — no project files modified
- **Companion Reports:** `BIDWAR_STAGE_0_FINAL_IMPLEMENTATION_SPEC_V3.md`, `BIDWAR_STAGE_0_FINAL_SECURITY_DECISIONS_V3.md`, `BIDWAR_STAGE_0_IMPLEMENTATION_APPROVAL_V3.md`
