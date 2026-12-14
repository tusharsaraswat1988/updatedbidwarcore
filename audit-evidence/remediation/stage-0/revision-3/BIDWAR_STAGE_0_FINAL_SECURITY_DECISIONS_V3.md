# BIDWAR — STAGE 0: FINAL SECURITY DECISIONS V3

**Status:** Read-only planning (revision 3 — final security design review)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_FINAL_SECURITY_DECISIONS_V3.md`  
**Restrictions:** No project files modified. No implementation performed. No penetration testing performed.

---

## 1. CSRF Technical Correction (SG-006/SG-007 Revised)

### 1.1 SameSite Cookie Behavior — Correction

**V2 claim (INCORRECT):** "SameSite=Lax sends cookies on cross-site top-level POST requests."

**V3 correction (CONFIRMED from SameSite specification and source code):**

SameSite=Lax does **NOT** send cookies on cross-site top-level POST requests. Per the SameSite cookie specification (RFC 6265bis):
- **SameSite=Lax:** Cookies are sent on same-site requests and cross-site **top-level navigations via GET** (e.g., clicking a link). They are **NOT** sent on:
  - Cross-site subresource requests (images, iframes, AJAX/fetch with `credentials: omit`)
  - **Cross-site top-level POST requests** (form submissions from a different site)

**Source evidence:**
- `artifacts/api-server/src/lib/auth-cookie-options.ts:95-106` — `authCookieBaseOptions` sets `sameSite: "lax"`, `httpOnly: true`, `secure: isProduction`, `path: "/"`
- `artifacts/api-server/src/lib/jwt.ts:255-259` — `setAuthCookie` calls `res.cookie(COOKIE_NAME, token, baseCookieOpts(res, JWT_EXPIRY))`

**Current cookie configuration (confirmed from source):**
| Attribute | Value | Source |
|-----------|-------|--------|
| Cookie name | `bidwar_auth` | `jwt.ts:10` |
| `httpOnly` | `true` | `auth-cookie-options.ts:99` |
| `sameSite` | `"lax"` | `auth-cookie-options.ts:100` |
| `secure` | `isProduction` (true in production) | `auth-cookie-options.ts:97` |
| `path` | `"/"` | `auth-cookie-options.ts:102` |
| `maxAge` | 7 days (604800 seconds) | `jwt.ts:14` |
| `domain` | Host-only or shared apex | `auth-cookie-options.ts:69-93` |

### 1.2 CORS Configuration (CONFIRMED)

**Source:** `artifacts/api-server/src/app.ts:211-216` and `artifacts/api-server/src/lib/runtime-env.ts:565-584`

```typescript
app.use(
  cors({
    origin: corsOriginDelegate,
    credentials: true,
  }),
);
```

- `corsOriginDelegate` (`runtime-env.ts:575-584`) calls `isCorsOriginAllowed(origin, corsOrigins, { isProduction })`
- `corsOrigins` is built from `CORS_ORIGINS` env var, app hosts, platform public origins (Railway/Render), and site origins (production: `bidwar.in`, `www.bidwar.in`, `fan.bidwar.in`, `bidwarlive.up.railway.app`)
- `credentials: true` means the browser will send cookies on cross-origin requests **if** the origin is in the allowlist **and** the request includes `credentials: "include"`

**CORS does not provide CSRF protection.** It controls which origins can make requests, but a malicious site on an allowed origin (or a same-site attack) can still trigger state-changing requests.

### 1.3 CSRF Protection Status (CONFIRMED)

| Protection | Status | Source |
|------------|--------|--------|
| General API CSRF token | **NONE** | `app.ts` — no CSRF middleware registered |
| `X-CSRF-Token` header validation | **NONE** | No route checks for this header |
| `X-Requested-With` validation | **NONE** | No route checks for this header |
| `SameSite=Strict` | **NONE** — `SameSite=Lax` is used | `auth-cookie-options.ts:100` |
| OAuth login CSRF state token | **YES** (OAuth only) | `auth.ts:2447-2488` — `randomBytes(32).toString("hex")` state, validated at callback |
| Origin/Referer validation | **NONE** | No route checks Origin/Referer headers |

**SameSite=Lax provides partial protection:** Cross-site top-level form POST requests will **not** include the `bidwar_auth` cookie. However:
1. If a user first navigates to `bidwar.in` (same-site), the cookie is set. A subsequent cross-site form POST from a different site will **not** include the cookie (Lax blocks cross-site POST).
2. **Residual risk:** If the application ever uses `SameSite=None` (not currently), or if there's an XSS vulnerability on `bidwar.in` itself, CSRF is possible.
3. **Residual risk:** SameSite=Lax does not protect against same-site attacks (e.g., a compromised subdomain or XSS on bidwar.in).

### 1.4 Revised Severity: SG-006 and SG-007

**SG-006 (Cookie lacks CSRF protection) — Downgraded to P2 — Medium (from P2)**

**Rationale:** SameSite=Lax provides meaningful protection against cross-site form POST for upload endpoints. The attack requires:
1. Victim authenticated on `bidwar.in`
2. Attacker controls a different site
3. Attacker tricks victim into submitting a cross-site form to `https://bidwar.in/api/upload`
4. Browser **does not** send `bidwar_auth` cookie (SameSite=Lax blocks cross-site POST)

**Exploitability:** LOW-MEDIUM — SameSite=Lax blocks the primary attack vector. Residual risk only if SameSite is changed to None or XSS exists on bidwar.in.

**SG-007 (No general API CSRF protection) — Downgraded to P2 — Medium (from P2)**

**Rationale:** SameSite=Lax provides baseline protection. However, adding `Origin` header validation on upload endpoints provides defense in depth without requiring frontend changes.

**Recommended CSRF strategy for Stage 0:**
- **Do NOT change `SameSite` to `Strict`** — could break OAuth redirect flows and cross-site navigation
- **Add `Origin` header validation** on `/api/upload*` endpoints: check that `Origin` header matches an allowed origin from `corsOrigins` (`runtime-env.ts:571-584`)
- **Alternatively:** Require `X-Requested-With: XMLHttpRequest` header — cannot be set cross-origin without CORS preflight

**Recommended:** Add `Origin` validation as the Stage 0 CSRF mitigation. Low-risk, no frontend changes required.

---

## 2. Platform Branding Authorization — Asset Classification

### 2.1 Asset Classification Matrix

| Asset Type | Endpoint(s) | Authorization | Rationale | Frontend Callers |
|------------|-------------|---------------|-----------|------------------|
| Platform branding (admin uploads) | `/api/upload/media` via `admin-branding.tsx:181-182` | `requireAccountOrAdmin` | Admin branding page requires admin auth; organizers also upload branding via other pages. `isAccountOrAdmin` covers both. | `admin-branding.tsx:181-182` |
| Tournament sponsor logos | `/api/upload` via `tournament-settings.tsx:439`, `badminton/branding.tsx:368` | `requireAccountOrAdmin` | Organizer of any tournament can upload sponsor logos. Tournament association happens at DB save time (tournament save endpoint enforces `requireTournamentOrganizer`). | `tournament-settings.tsx:439`, `badminton/branding.tsx:368` |
| Team images (owner photo, team logo) | `/api/upload` via `team-form.tsx`, `admin-branding-assets.tsx` | `requireAccountOrAdmin` | Organizer or admin uploads team assets. | `team-form.tsx`, `admin-branding-assets.tsx:323` |
| Tournament audio (countdown, sold, break music) | `/api/upload/audio` via `tournament-settings.tsx:490`, `default-audio-panel.tsx:50`, `venue-music-settings-panel.tsx:180-184` | `requireAccountOrAdmin` | Organizer uploads tournament audio cues. | `tournament-settings.tsx:490`, `default-audio-panel.tsx:50`, `venue-music-settings-panel.tsx:180-184` |
| Payment receipt screenshots | `/api/upload` via `compact-screenshot-upload.tsx:35` | `requireAccountOrAdmin` | Registration/payment page — if publicly accessible, upload will fail with 401 (expected: payment receipt upload should require auth). | `compact-screenshot-upload.tsx:35` |
| System-level assets | None via `/api/upload*` | N/A | No system-level asset upload endpoint exists in scope. | N/A |

### 2.2 Platform Branding — Admin-Only Decision

**Decision:** Platform branding uploads (`/api/upload/media` via `admin-branding.tsx`) use `requireAccountOrAdmin`, NOT `requireAdmin`.

**Rationale:**
- `admin-branding.tsx` is an admin page (has credentials), but organizers also upload branding via `tournament-settings.tsx` and `badminton/branding.tsx`
- `isAccountOrAdmin` covers both admin and organizer accounts
- `requireAdmin` (`require-admin.ts:31-61`) requires `isAdmin === true`, which would block legitimate organizer branding uploads
- No separate platform-only upload endpoint exists in scope

**Frontend callers for platform branding:**
- `pages/admin-branding.tsx:181-182` — has credentials, will work
- `components/admin/admin-branding-assets.tsx:323` — has credentials, will work

### 2.3 Tournament Ownership — Upload vs Associate

**Upload → Save → Associate workflow:**

1. **Upload:** `POST /api/upload` returns Cloudinary `{ url, publicId }` — no tournament context at this point
2. **Save:** Frontend stores the URL in tournament state
3. **Associate:** Frontend PATCHes/PUTs the tournament record with the URL

**Ownership enforcement happens at the tournament save endpoint, NOT at upload.**

**`artifacts/api-server/src/routes/tournaments.ts`:**
- Line 25: `import { isAccountOrAdmin, requireTournamentOrganizer, canAccessPrivateTournamentData } from "../middleware/require-organizer";`
- `requireTournamentOrganizer(req, res, tournamentId)` (`require-organizer.ts:81-101`): Loads tournament by ID, checks `isTournamentOrganizer(req, tournamentId, tournament.organizerId)`
- `isTournamentOrganizer` (`require-organizer.ts:37-53`): Returns true if admin, OR `req.jwtUser.organizer?.[String(tournamentId)]` is truthy, OR `req.jwtUser.organizerAccountId === tournament.organizerId`

**Can an organizer attach an uploaded asset to another organizer's tournament?**

- **At upload layer:** No — no tournament context exists. Any authenticated organizer can upload to Cloudinary. The URL is just a Cloudinary reference.
- **At save/associate layer:** No — `requireTournamentOrganizer` enforces that the requesting organizer owns the tournament (via `organizerAccountId === tournament.organizerId` or per-tournament JWT flag).

**Conclusion:** Upload authorization and tournament ownership are separate concerns. Both are needed; neither alone is sufficient. **No change required at upload layer for tournament ownership** — the ownership check belongs in tournament save endpoints, which already exist.

---

## 3. File Signature Validation — Corrected Specification

### 3.1 Format Identification vs Complete File Validation

**Format identification** confirms the file's magic bytes match its declared MIME type. It does **not** validate complete file structure (a valid JPEG header followed by garbage would pass). It prevents MIME type spoofing (renaming `.exe` as `.jpg`).

### 3.2 Required Magic Bytes Validation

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

### 3.3 Malformed File Handling

| Condition | Status Code | Reason |
|-----------|-------------|--------|
| File < 4 bytes | 400 | Cannot contain any recognizable signature |
| Magic bytes don't match declared MIME | 400 | MIME type spoofing |
| Declared MIME not in allowlist | 400 | Multer fileFilter already handles, but signature validation provides defense in depth |
| File with valid magic bytes but truncated body | **Passes** | Format identification ≠ complete file validation. Cloudinary rejects malformed files on its end. |

**Implementation approach:**
- Read first 32 bytes of `req.file.buffer` or `req.file.path` (multer disk storage writes to temp file; `req.file.path` is available)
- Compare against expected signatures for the declared MIME type
- Reject on mismatch with 400
- **Do NOT** depend on `file-type` npm package (avoids new dependency per read-only constraint)

**Image dimension limits:** `MAX_IMAGE_UPLOAD_DIMENSION_PX = 1600` (`upload.ts:14`) is applied via sharp resize (`upload.ts:105-115`), not rejection. No change required for Stage 0.

**File to modify:** `artifacts/api-server/src/routes/upload.ts` — add validation after `req.file` check (lines ~141, 181, 237), before Cloudinary upload.

---

## 4. Rate Limiting — Two-Layer Design

### 4.1 Design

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

### 4.2 Layer Behavior

| Layer | Key | Limit (per 15 min) | Purpose |
|-------|-----|-------------------|---------|
| Per-account | `acc:<organizerAccountId>` | 100 (organizer), 500 (admin) | Prevents a single authenticated account from flooding |
| Per-IP | `ip:<ip>` | 10 (unauthenticated) | Prevents unauthenticated IP-based flooding |

### 4.3 Design Decisions

| Decision | Rationale |
|----------|-----------|
| Admin limit (500) | Supports legitimate bulk branding uploads |
| Organizer limit (100) | Supports tournament sponsor logos and audio cues |
| Unauthenticated limit (10) | Defense in depth — should not reach upload handler due to auth |
| Key by account ID for authenticated users | Prevents shared-IP (NAT) false positives; multiple organizers behind one NAT have separate account limits |
| Key by IP for unauthenticated users | No account available; IP is the only identifier |
| IPv4 and IPv6 | `req.ip` returns client IP string regardless of version; Express `trust proxy: 1` (`app.ts:123`) ensures `X-Forwarded-For` is respected behind reverse proxy |
| Multiple users sharing one organizer account | All share the same `organizerAccountId` key — by design since account sharing is a credential management issue |

**Threshold justification:** Thresholds are **planning estimates**, not operationally measured. Operations must validate against actual upload patterns before production deployment. No production data was available to derive evidence-based thresholds.

---

## 5. Revised Security Gap Register

| Gap ID | Severity | Status | Confidence | Evidence |
|--------|----------|--------|------------|----------|
| SG-001 | P0 — Critical | CONFIRMED | HIGH | `routes/upload.ts:125-255` |
| SG-002 | P1 — High | CONFIRMED | HIGH | `routes/upload.ts` (no rate limiter) |
| SG-003 | P1 — High | CONFIRMED | HIGH | `middleware/jwt-auth.ts:31-119` |
| SG-004 | P1 — High | CONFIRMED | MEDIUM | `routes/upload.ts:16-24` (SVG allowed) |
| SG-005 | P1 — High | CONFIRMED | HIGH | `routes/upload.ts` (no signature validation) |
| SG-006 | P2 — Medium | CONFIRMED | MEDIUM | `lib/auth-cookie-options.ts:95-106` (SameSite=Lax) |
| SG-007 | P2 — Medium | CONFIRMED | MEDIUM | `app.ts` (no general API CSRF) |
| SG-008 | P2 — Medium | CONFIRMED | HIGH | `middleware/require-organizer.ts:121-129` (predicate, not middleware) |

**SG-009 removed** — duplicate of SG-002 (both concern "no upload-specific rate limiter").

**SG-006 severity revised:** P2 — Medium (SameSite=Lax provides meaningful protection against cross-site form POST; residual risk only if SameSite changed to None or XSS exists on bidwar.in).

**SG-007 severity revised:** P2 — Medium (SameSite=Lax provides baseline protection; Origin header validation recommended as defense in depth).

---

## 4. Final Implementation Specification Summary

### 9.1 Exact Files to Modify (5 files)

| # | File | Change Type |
|---|------|-------------|
| 1 | `artifacts/api-server/src/lib/rate-limiters.ts` | Add `export const uploadLimiter` |
| 2 | `artifacts/api-server/src/routes/upload.ts` | Add imports, `requireAccountOrAdmin` wrapper, rate limiter, auth, SVG removal, signature validation, Origin validation, logging |
| 3 | `artifacts/auction-platform/src/lib/cloudinary-upload.ts` | Add `credentials: "include"` to 2 fetch calls |
| 4 | `artifacts/auction-platform/src/pages/tournament-settings.tsx` | Add `credentials: "include"` to line 439 |
| 5 | `artifacts/auction-platform/src/pages/badminton/branding.tsx` | Add `credentials: "include"` to line 368 |

### 9.2 Middleware Ordering (Final)

| Order | Component | File | Action on Failure |
|-------|-----------|------|-------------------|
| 1 | `uploadLimiter` | `lib/rate-limiters.ts` (new) | 429 Too Many Requests |
| 2 | `requireAccountOrAdmin` | New wrapper in `routes/upload.ts` | 401 Unauthorized / 403 Forbidden |
| 3 | Origin validation (CSRF) | New check in `routes/upload.ts` | 403 Forbidden |
| 4 | Multer | `routes/upload.ts` (existing) | 400 / 413 |
| 5 | File signature validation | New validation in `routes/upload.ts` | 400 Bad Request |
| 6 | Cloudinary upload | `lib/cloudinary-media-service.ts` | 500 / 503 |

### 9.3 Implementation Sequence

| Step | File | Action | Dependency |
|------|------|--------|------------|
| 1 | `lib/rate-limiters.ts` | Add `uploadLimiter` | None |
| 2 | `routes/upload.ts` | Add imports, wrapper, rate limiter, auth, SVG removal, signature validation, Origin validation, logging | Step 1 |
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

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_FINAL_SECURITY_DECISIONS_V3.md`
- **Security Gaps:** 8 (1 P0, 4 P1, 3 P2) — SG-009 removed as duplicate of SG-002
- **SG-006/SG-007 Revised:** P2 — Medium (SameSite=Lax provides baseline protection; Origin validation recommended)
- **Read-Only:** Confirmed — no project files modified
- **Companion Reports:** `BIDWAR_STAGE_0_FINAL_IMPLEMENTATION_SPEC_V3.md`, `BIDWAR_STAGE_0_FINAL_AUTHORIZATION_MATRIX_V3.md`, `BIDWAR_STAGE_0_IMPLEMENTATION_APPROVAL_V3.md`
