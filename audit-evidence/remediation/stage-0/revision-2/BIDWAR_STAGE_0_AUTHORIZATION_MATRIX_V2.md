# BIDWAR — STAGE 0: UPLOAD AUTHORIZATION MATRIX V2

**Status:** Read-only planning (revision 2)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-2/BIDWAR_STAGE_0_AUTHORIZATION_MATRIX_V2.md`  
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

## 2. Middleware Ordering (Corrected)

The original plan incorrectly placed authentication before rate limiting and file parsing. **Corrected ordering** (per requirement #1):

| Order | Middleware | File | Purpose |
|-------|-----------|------|---------|
| 1 | Rate limiter (`uploadLimiter`) | `lib/rate-limiters.ts` (new) | IP + account-level throttling BEFORE any parsing |
| 2 | Authentication + authorization (`isAccountOrAdmin` or tier-specific) | `middleware/require-organizer.ts:121-129` (predicate, adapted) | Reject unauthenticated/unauthorized BEFORE multer |
| 3 | Multer file parsing | `routes/upload.ts` (existing) | Parse multipart/form-data, enforce file type + size |
| 4 | File signature validation | New validation (per-endpoint) | Magic bytes check on parsed file buffer |
| 5 | Cloudinary upload | `lib/cloudinary-media-service.ts` | Stream file to Cloudinary |

**Critical finding:** `jwtAuthMiddleware` (`middleware/jwt-auth.ts:31-119`) is globally applied at `app.ts:241` but is **non-blocking** — it always calls `next()` and never sends 401/403. It populates `req.jwtUser` (empty `{}` if unauthenticated). Therefore, adding `jwtAuthMiddleware` to upload routes would NOT block unauthenticated requests. An explicit authorization predicate that **sends 401/403** must be added AFTER `jwtAuthMiddleware` and BEFORE multer.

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

**Implication for upload routes:** `isAccountOrAdmin` cannot be used directly as Express route middleware. It must be wrapped:

```typescript
function requireAccountOrAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isAccountOrAdmin(req)) {
    res.status(401).json({ error: "Authentication required", code: "UPLOAD_AUTH_REQUIRED" });
    return;
  }
  next();
}
```

**401 vs 403 distinction:**
- **401 Unauthorized**: No valid `bidwar_auth` cookie, or JWT verification failed (`req.jwtUser === {}`).
- **403 Forbidden**: Valid auth but account locked or phone verification incomplete (`isAccountOrAdmin` returns `false` despite `req.jwtUser` being populated).

---

## 4. Authorization Matrix — Per-Endpoint (Revised)

### 4.1 `POST /api/upload` and `POST /api/upload/image` — General Image Upload

| Property | Value | Source / Evidence |
|----------|-------|-------------------|
| Current authentication | **NONE** | `upload.ts:125` — handler directly after multer, no auth middleware |
| Current authorization | **NONE** | Same line |
| Required authentication | `bidwar_auth` JWT cookie (via `jwtAuthMiddleware`, global `app.ts:241`) | Cookie must be present and verifiable |
| Required authorization | `isAccountOrAdmin` wrapper → 401 if false | `require-organizer.ts:121-129` |
| Permitted roles | Organizer (any tournament), Admin | `isAccountOrAdmin` allows any `organizerAccountId` or `isAdmin` |
| Ownership requirement | **None** — general-purpose upload, no tournament context | Upload route has no `:tournamentId` parameter |
| File types | jpeg, png, webp, gif, svg, heic, heif | `upload.ts:16-24` (`ALLOWED_IMAGE_TYPES`) |
| Max size | 5 MB | `upload.ts:13` (`MAX_IMAGE_UPLOAD_BYTES`) |
| Rate limit | Upload-specific (new, IP + account tiered) | `lib/rate-limiters.ts` (new) |
| Frontend dependencies | `cloudinary-upload.ts:27` (NO creds), `tournament-settings.tsx:439` (NO creds), `badminton/branding.tsx:368` (NO creds), `cricket/settings.tsx:472` (HAS creds), `admin.tsx:3187` (HAS creds), `admin-branding.tsx:181` (HAS creds), `admin-branding-assets.tsx:323` (HAS creds), `admin-bpl-editions.tsx:235` (via `uploadImageFile`, NO creds), `clients-panel.tsx:138` (via `uploadImageFile`, NO creds), `image-editor-dialog.tsx:265` (via `uploadImageFile`, NO creds), `compact-screenshot-upload.tsx:35` (via `uploadImageFile`, NO creds) |

### 4.2 `POST /api/upload/media` — Media (Image + Video)

| Property | Value | Source / Evidence |
|----------|-------|-------------------|
| Current authentication | **NONE** | `upload.ts:168` — handler directly after multer |
| Current authorization | **NONE** | Same line |
| Required authentication | `bidwar_auth` JWT cookie | |
| Required authorization | `isAccountOrAdmin` wrapper → 401 if false | |
| Permitted roles | Organizer, Admin | |
| Ownership requirement | **None** | |
| File types | image/*, video/* | `upload.ts:44-45` |
| Max size | 20 MB | `upload.ts:42` |
| Rate limit | Upload-specific (new) | |
| Frontend dependencies | `cloudinary-upload.ts:37` (NO creds), `admin-branding.tsx:181-182` (HAS creds) |

### 4.3 `POST /api/upload/audio` — Audio Upload

| Property | Value | Source / Evidence |
|----------|-------|-------------------|
| Current authentication | **NONE** | `upload.ts:224` — handler directly after multer |
| Current authorization | **NONE** | Same line |
| Required authentication | `bidwar_auth` JWT cookie | |
| Required authorization | `isAccountOrAdmin` wrapper → 401 if false | |
| Permitted roles | Organizer, Admin | |
| Ownership requirement | **None** | |
| File types | mp3, ogg, wav, aac, m4a, webm | `upload.ts:57-65` |
| Max size | 8 MB | `upload.ts:55` |
| Rate limit | Upload-specific (new) | |
| Frontend dependencies | `tournament-settings.tsx:490` (HAS creds), `default-audio-panel.tsx:50` (HAS creds), `venue-music-settings-panel.tsx:180-184` (HAS creds) |

---

## 5. Authorization Tiering Decision

**REVISED DECISION (vs original plan):** The original plan used `isAccountOrAdmin` for all endpoints. Revision 2 maintains this but with proper Express wrapper and explicit 401/403 handling.

**Tier breakdown:**

| Tier | Endpoints | Authorization | Rationale |
|------|-----------|--------------|-----------|
| Platform branding | `/api/upload/media` (when used by `admin-branding.tsx`) | `isAccountOrAdmin` | Organizers upload tournament branding; admins upload platform branding. No separate tier needed — both have `organizerAccountId` or `isAdmin`. |
| Tournament sponsor/team assets | `/api/upload` (sponsor logos via `tournament-settings.tsx`, `badminton/branding.tsx`) | `isAccountOrAdmin` | Organizer of any tournament can upload. No per-tournament enforcement at upload layer (tournament association happens at DB save time, not upload time). |
| Tournament audio | `/api/upload/audio` | `isAccountOrAdmin` | Organizers upload tournament audio cues. |
| System-level assets | None via `/api/upload*` | N/A | No system-level asset upload endpoint exists in scope. |

**Why not `requireTournamentOrganizer`:** Upload routes have no `:tournamentId` path parameter, so tournament-scoped authorization cannot be enforced at the upload layer. Tournament association is established later when the uploaded URL is saved to a tournament record (e.g., `tournament-settings.tsx` saves the URL to a specific tournament). Cross-tournament access at upload time is acceptable because the uploaded URL is just a Cloudinary reference — it doesn't grant access to any tournament data.

**Why not `requireAdmin`:** Would block legitimate organizer uploads (sponsor logos, team photos, audio cues), breaking core tournament workflows.

---

## 6. Frontend Call Site Trace — Complete (Revised)

### 6.1 Direct `fetch` calls to `/api/upload*`

| # | File | Line | Endpoint | Credentials | Auth Context | Post-Auth Status |
|---|------|------|----------|-------------|----------------|------------------|
| 1 | `pages/cricket/settings.tsx` | 472 | `/api/upload` | YES | Organizer page | Will work |
| 2 | `pages/admin.tsx` | 3187 | `/api/upload` | YES | Admin page | Will work |
| 3 | `pages/admin-branding.tsx` | 181-182 | `/api/upload` or `/api/upload/media` | YES | Admin page | Will work |
| 4 | `components/admin/admin-branding-assets.tsx` | 323 | `/api/upload` | YES | Admin page | Will work |
| 5 | `pages/tournament-settings.tsx` | 490 | `/api/upload/audio` | YES | Organizer page | Will work |
| 6 | `components/admin/default-audio-panel.tsx` | 50 | `/api/upload/audio` | YES | Admin page | Will work |
| 7 | `components/badminton/venue-music-settings-panel.tsx` | 180-184 | `/api/upload/audio` | YES | Organizer page | Will work |
| 8 | `pages/tournament-settings.tsx` | 439 | `/api/upload` | **NO** | Organizer page | **WILL BREAK** — add `credentials: "include"` |
| 9 | `pages/badminton/branding.tsx` | 368 | `/api/upload` | **NO** | Organizer page | **WILL BREAK** — add `credentials: "include"` |

### 6.2 `uploadImageFile()` / `uploadMediaFile()` callers (via `cloudinary-upload.ts` — NO credentials)

These functions do NOT send `credentials: "include"`. All callers will break after auth is added unless the functions are updated.

| # | File | Line | Function Called | Page Context | Post-Auth Status |
|---|------|------|----------------|--------------|------------------|
| 10 | `lib/cloudinary-upload.ts` | 27 | `uploadImageFile()` | N/A (library) | **WILL BREAK** — add `credentials: "include"` |
| 11 | `lib/cloudinary-upload.ts` | 37 | `uploadMediaFile()` | N/A (library) | **WILL BREAK** — add `credentials: "include"` |
| 12 | `pages/admin-bpl-editions.tsx` | 235 | `uploadImageFile()` | Admin page | Will work AFTER lib fix |
| 13 | `components/admin/clients-panel.tsx` | 138 | `uploadImageFile()` | Admin page | Will work AFTER lib fix |
| 14 | `components/image-editor-dialog.tsx` | 265 | `uploadImageFile()` | Generic dialog | Will work AFTER lib fix |
| 15 | `components/registration-payment/compact-screenshot-upload.tsx` | 35 | `uploadImageFile()` | Registration page | Will work AFTER lib fix |

**Total call sites: 15** (7 with credentials, 8 without)

### 6.3 Unresolved: Authentication Context of `uploadImageFile()` Callers

The following callers of `uploadImageFile()` operate on pages that may or may not require organizer auth:

| File | Line | Page Type | Needs Organizer Auth? |
|------|------|-----------|----------------------|
| `pages/admin-bpl-editions.tsx` | 235 | Admin | YES |
| `components/admin/clients-panel.tsx` | 138 | Admin | YES |
| `components/image-editor-dialog.tsx` | 265 | Generic (used on multiple pages) | **UNCERTAIN** — depends on parent page |
| `components/registration-payment/compact-screenshot-upload.tsx` | 35 | Registration/Payment | **UNCERTAIN** — may be public |

**Outstanding decision:** Verify that `image-editor-dialog.tsx` and `compact-screenshot-upload.tsx` are only rendered within authenticated organizer/admin contexts. If either is reachable without auth, the upload function must still require auth (401 would be appropriate — the caller should handle it).

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-2/BIDWAR_STAGE_0_AUTHORIZATION_MATRIX_V2.md`
- **Endpoints Inspected:** 4 (3 unique handlers)
- **Frontend Call Sites Traced:** 15
- **`isAccountOrAdmin` Status:** Predicate (sync), NOT Express middleware — requires wrapper
- **Read-Only:** Confirmed — no project files modified
- **Companion Report:** `BIDWAR_STAGE_0_IMPLEMENTATION_PLAN_V2.md`
