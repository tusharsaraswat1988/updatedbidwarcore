# BIDWAR — STAGE 0: UPLOAD AUTHORIZATION MATRIX

**Status:** Read-only planning (no implementation)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/BIDWAR_STAGE_0_AUTHORIZATION_MATRIX.md`  
**Restrictions:** No project files modified. No implementation performed.

---

## 1. Upload Endpoints Inspected

| # | Endpoint | File | Lines | Route Mount |
|---|----------|------|-------|-------------|
| 1 | `POST /api/upload` | `artifacts/api-server/src/routes/upload.ts` | 125-162 | `index.ts:90` (`router.use(uploadRouter)`) |
| 2 | `POST /api/upload/image` | `artifacts/api-server/src/routes/upload.ts` | 125-162 (alias) | `index.ts:90` |
| 3 | `POST /api/upload/media` | `artifacts/api-server/src/routes/upload.ts` | 168-216 | `index.ts:90` |
| 4 | `POST /api/upload/audio` | `artifacts/api-server/src/routes/upload.ts` | 224-255 | `index.ts:90` |

**Total endpoints inspected: 4** (3 unique handlers, `/upload` and `/upload/image` share one handler)

---

## 2. Current Authentication Status (Per Endpoint)

### 2.1 Middleware Chain (app.ts)

| Middleware | File | Line | Behavior for Upload Routes |
|------------|------|------|---------------------------|
| `jwtAuthMiddleware` | `app.ts:241` | Globally applied | **NON-BLOCKING** — sets `req.jwtUser = {}` on missing/invalid token, always calls `next()`. Never sends 401. |
| `organizerAccountStatusMiddleware` | `app.ts:242` | Globally applied | Loads organizer license status from DB if `organizerAccountId` present. Non-blocking for missing auth. |
| `globalLimiter` | `app.ts:249` | Globally applied | 2500 req/15min per IP. Skips auction/auth endpoints. Upload paths do NOT match `isAuctionEndpoint` (no "/auction" substring), so global limiter applies. |
| **Upload-specific auth middleware** | — | — | **NONE.** No `jwtAuthMiddleware` check with rejection, no `requireAdmin`, no organizer check. |
| **Upload-specific rate limiter** | — | — | **NONE.** No `uploadLimiter` exists in `rate-limiters.ts`. |

### 2.2 jwtAuthMiddleware Behavior (confirmed from source)

File: `artifacts/api-server/src/middleware/jwt-auth.ts:31-119`

| Scenario | `req.jwtUser` after middleware | Request blocked? |
|----------|-------------------------------|------------------|
| No `bidwar_auth` cookie | `{}` (empty object) | NO — `next()` called |
| Invalid/expired JWT | `{}` (empty object) | NO — `next()` called |
| Valid admin JWT (`isAdmin`) | Claims object | NO — `next()` called |
| Valid organizer JWT + sessionId + valid DB session | Claims + `organizerSession` | NO — `next()` called |
| Legacy JWT without sessionId (enforcement off) | Claims object | NO — `next()` called |
| Legacy JWT without sessionId (enforcement on) | `{}` (empty object) | NO — `next()` called, cookie cleared |
| DB failure during session validation | `{}` (empty object) | NO — `next()` called |

**Critical finding:** `jwtAuthMiddleware` is globally applied but **never rejects** a request. It always calls `next()`. Adding `jwtAuthMiddleware` to upload routes would NOT block unauthenticated requests — it would only populate `req.jwtUser` (empty if unauthenticated). An additional authorization middleware (e.g., `requireAdmin`, `isAccountOrAdmin`, `requireTournamentOrganizer`) is required AFTER `jwtAuthMiddleware` to actually enforce access control.

---

## 3. Authorization Matrix

| Endpoint | Current Auth | Required Auth | Required Authz | Permitted Roles | Ownership | File Types | Max Size | Rate Limit | Frontend Dependencies |
|----------|-------------|---------------|----------------|-----------------|-----------|------------|----------|------------|----------------------|
| `POST /api/upload` | NONE | `jwtAuthMiddleware` + `isAccountOrAdmin` | Organizer account or admin | Organizer, Admin | N/A (general upload) | jpeg, png, webp, gif, svg, heic, heif | 5 MB | Upload-specific (new) | cloudinary-upload.ts:27 (NO creds), tournament-settings.tsx:439 (NO creds), badminton/branding.tsx:368 (NO creds) |
| `POST /api/upload/image` | NONE | `jwtAuthMiddleware` + `isAccountOrAdmin` | Organizer account or admin | Organizer, Admin | N/A | jpeg, png, webp, gif, svg, heic, heif | 5 MB | Upload-specific (new) | Alias of `/api/upload` |
| `POST /api/upload/media` | NONE | `jwtAuthMiddleware` + `isAccountOrAdmin` | Organizer account or admin | Organizer, Admin | N/A | image/*, video/* | 20 MB | Upload-specific (new) | cloudinary-upload.ts:37 (NO creds), admin-branding.tsx:181 (HAS creds) |
| `POST /api/upload/audio` | NONE | `jwtAuthMiddleware` + `isAccountOrAdmin` | Organizer account or admin | Organizer, Admin | N/A | mp3, ogg, wav, aac, m4a, webm | 8 MB | Upload-specific (new) | tournament-settings.tsx:490 (HAS creds), default-audio-panel.tsx:50 (HAS creds), venue-music-settings-panel.tsx:180 (HAS creds) |

### Notes on Authorization Choice

**Why `isAccountOrAdmin` rather than `requireAdmin`:**
- Upload routes are used by tournament organizers for sponsor logos, team photos, audio cues — not just platform admins.
- `isAccountOrAdmin` (`require-organizer.ts:121-129`) returns true for any caller with `organizerAccountId` in JWT (not locked, phone complete) OR `isAdmin`.
- `requireAdmin` (`require-admin.ts:31-61`) requires `isAdmin === true`, which would block legitimate organizer uploads.
- `requireTournamentOrganizer` requires a `tournamentId`, but upload routes have no tournament context (general-purpose upload).

**Why not public (no auth):**
- Upload writes to Cloudinary (third-party storage) — cost and abuse risk.
- SVG files allowed → potential XSS if served inline.
- No legitimate public upload workflow exists; all call sites are organizer/admin pages.

---

## 4. Frontend Call Site Analysis

### 4.1 Call Sites WITH credentials (`credentials: "include"`)

| # | File | Line | Endpoint | Credentials | Will work after auth added? |
|---|------|------|----------|-------------|----------------------------|
| 1 | `pages/cricket/settings.tsx` | 472 | `/api/upload` | YES | Yes |
| 2 | `pages/admin.tsx` | 3187 | `/api/upload` | YES | Yes |
| 3 | `pages/admin-branding.tsx` | 181-182 | `/api/upload` or `/api/upload/media` | YES | Yes |
| 4 | `components/admin/admin-branding-assets.tsx` | 323 | `/api/upload` | YES | Yes |
| 5 | `pages/tournament-settings.tsx` | 490 | `/api/upload/audio` | YES | Yes |
| 6 | `components/admin/default-audio-panel.tsx` | 50 | `/api/upload/audio` | YES | Yes |
| 7 | `components/badminton/venue-music-settings-panel.tsx` | 180-184 | `/api/upload/audio` | YES | Yes |

### 4.2 Call Sites WITHOUT credentials (WILL BREAK after auth added)

| # | File | Line | Endpoint | Credentials | Impact if auth added |
|---|------|------|----------|-------------|----------------------|
| 1 | `lib/cloudinary-upload.ts` | 27 | `/api/upload` | NO | **BREAKS** — `uploadImageFile()` used by unknown callers |
| 2 | `lib/cloudinary-upload.ts` | 37 | `/api/upload/media` | NO | **BREAKS** — `uploadMediaFile()` used by unknown callers |
| 3 | `pages/tournament-settings.tsx` | 439 | `/api/upload` | NO | **BREAKS** — sponsor logo bulk upload |
| 4 | `pages/badminton/branding.tsx` | 368 | `/api/upload` | NO | **BREAKS** — sponsor logo upload |

**Total upload call sites discovered: 11** (7 with credentials, 4 without)

### 4.3 Unresolved: cloudinary-upload.ts callers

The functions `uploadImageFile()` (`cloudinary-upload.ts:21-29`) and `uploadMediaFile()` (`cloudinary-upload.ts:31-39`) do NOT send credentials. Need to verify all callers of these functions to determine if they can be updated to send credentials or if a different auth approach is needed for these specific call paths.

---

## 5. SVG Security Analysis

### Current SVG handling (upload.ts)

| Aspect | Implementation | Risk |
|--------|---------------|------|
| MIME-type allowlist | `image/svg+xml` in `ALLOWED_IMAGE_TYPES` (line 21) | SVG allowed |
| Extension check | `isSvg()` checks both MIME and `.svg` extension (lines 77-82) | Covers spoofed MIME |
| Optimization | `shouldOptimizeRasterImage()` excludes SVG (line 87) | SVG passed through unoptimized |
| Cloudinary delivery | `uploadBufferToCloudinary` with `format: webp` only for optimized rasters (line 152) | SVG uploaded as-is to Cloudinary |
| Content-Disposition | Not set | Cloudinary may serve SVG with `image/svg+xml` content type |

**XSS risk:** If Cloudinary serves an uploaded SVG with `Content-Type: image/svg+xml` and a browser renders it inline (e.g., via `<img src>`), the SVG's embedded `<script>` could execute in the context of bidwar.in. However, `<img>` tags typically don't execute SVG scripts in modern browsers. The risk is higher if the SVG is embedded via `<object>`, `<embed>`, or `<iframe>`, or if users click the direct Cloudinary URL.

**Recommended:** Reject SVG uploads on `/api/upload` unless a specific use case requires them. If SVG is required, serve with `Content-Disposition: attachment` or sanitize SVG content.

---

## 6. File Signature Validation Analysis

### Current validation (upload.ts)

| Validation | Present? | File | Lines |
|------------|----------|------|-------|
| MIME-type allowlist (multer fileFilter) | YES | `upload.ts` | 16-39 |
| Extension check (audio only) | YES | `upload.ts:68` | Audio extension regex |
| File size limit | YES | `upload.ts` | 13, 42, 55 (multer limits) |
| Server-side magic bytes / file signature | **NO** | — | — |
| Image dimension validation | Partial | `upload.ts:14` | `MAX_IMAGE_UPLOAD_DIMENSION_PX = 1600` (applied via sharp resize, not rejection) |

**Gap:** No server-side file signature (magic bytes) validation. An attacker could rename a malicious file to `.jpg` with `image/jpeg` MIME type. Multer trusts the client-provided MIME type. The file is then passed to Cloudinary which may re-process it, but a malformed image could potentially exploit Cloudinary's processing or be served to users.

**Recommended:** Add file signature validation using `file-type` or similar library to verify the actual file content matches the declared MIME type.

---

## 7. Cloudinary Configuration Risk

| Aspect | Evidence | Risk |
|--------|----------|------|
| Cloudinary credentials in `.env` | `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_CLOUD_NAME` | If leaked, attacker can directly access Cloudinary account |
| `getCloudinary()` returns null if unconfigured | `cloudinary-media-service.ts:19-45` | Upload returns 503 if not configured — fail-safe |
| Folder structure | `bidwar/`, `bidwar/branding`, `bidwar/audio` (upload.ts:148, 198, 241) | Organized but no access control at Cloudinary level |
| Resource type | `image`, `auto`, `video` (upload.ts:149, 199, 242) | Audio uploaded as `video` resource type — documented |

**Risk:** Unauthenticated upload to Cloudinary means attacker controls what gets stored in the `bidwar/*` folders. Could upload inappropriate content, consume storage/bandwidth, or potentially exploit Cloudinary processing.

---

## 8. Authorization Recommendation Summary

| Endpoint | Recommended Middleware Stack | Rationale |
|----------|------------------------------|-----------|
| `POST /api/upload` | `jwtAuthMiddleware` → `isAccountOrAdmin` | General upload used by organizers for sponsor logos, team photos. `isAccountOrAdmin` allows any logged-in organizer account or admin. |
| `POST /api/upload/image` | `jwtAuthMiddleware` → `isAccountOrAdmin` | Alias of `/api/upload` — same authorization. |
| `POST /api/upload/media` | `jwtAuthMiddleware` → `isAccountOrAdmin` | Used for branding images/videos (admin-branding.tsx) and sponsor media. Organizer-level access sufficient. |
| `POST /api/upload/audio` | `jwtAuthMiddleware` → `isAccountOrAdmin` | Used for tournament audio cues (countdown, sold, break music). Organizer-level access sufficient. |

**Not recommended:** `requireAdmin` (too restrictive — blocks organizers), `requireMasterAdmin` (way too restrictive), `requireTournamentOrganizer` (no tournament context on upload routes), public/no auth (security risk).

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/BIDWAR_STAGE_0_AUTHORIZATION_MATRIX.md`
- **Endpoints Inspected:** 4 (3 unique handlers)
- **Upload Call Sites Discovered:** 11 (7 with credentials, 4 without)
- **Read-Only:** Confirmed — no project files modified
- **Companion Report:** `BIDWAR_STAGE_0_IMPLEMENTATION_PLAN.md`
