# BIDWAR — STAGE 0: SECURITY GAP REGISTER

**Status:** Read-only planning (revision 2)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-2/BIDWAR_STAGE_0_SECURITY_GAP_REGISTER.md`  
**Restrictions:** No project files modified. No implementation performed. No penetration testing performed.

---

## 1. Register Overview

| Gap ID | Severity | Status | Confidence | Evidence |
|--------|----------|--------|------------|----------|
| SG-001 | P0 — Critical | CONFIRMED | HIGH | `routes/upload.ts:125-255` |
| SG-002 | P1 — High | CONFIRMED | HIGH | `routes/upload.ts` (no rate limiter) |
| SG-003 | P1 — High | CONFIRMED | HIGH | `middleware/jwt-auth.ts:31-119` |
| SG-004 | P1 — High | CONFIRMED | MEDIUM | `routes/upload.ts:16-24` (SVG allowed) |
| SG-005 | P1 — High | CONFIRMED | HIGH | `routes/upload.ts` (no signature validation) |
| SG-006 | P2 — Medium | CONFIRMED | HIGH | `lib/auth-cookie-options.ts:95-106` |
| SG-007 | P2 — Medium | CONFIRMED | MEDIUM | `routes/auth.ts:2447-2488` (OAuth only) |
| SG-008 | P2 — Medium | PARTIAL | MEDIUM | `middleware/require-organizer.ts:121-129` |
| SG-009 | P3 — Low | CONFIRMED | HIGH | `lib/rate-limiters.ts` (no uploadLimiter) |

---

## 2. Detailed Gap Entries

### SG-001: `/api/upload*` lacks authentication and authorization (P0 — Critical)

**Gap ID:** SG-001  
**Severity:** P0 — Critical  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/upload.ts:125` — `router.post(["/upload", "/upload/image"], imageUpload.single("file"), async (req, res) => {...})` — handler directly after multer, no auth middleware before it.
- `artifacts/api-server/src/routes/upload.ts:168` — `router.post("/upload/media", mediaUpload.single("file"), ...)` — same pattern.
- `artifacts/api-server/src/routes/upload.ts:224` — `router.post("/upload/audio", audioUpload.single("file"), ...)` — same pattern.
- `artifacts/api-server/src/routes/index.ts:90` — `router.use(uploadRouter)` — upload router mounted under `/api`.
- `artifacts/api-server/src/app.ts:241-242` — `jwtAuthMiddleware` and `organizerAccountStatusMiddleware` are globally applied but `jwtAuthMiddleware` is non-blocking.

**Actual vulnerability:** Any network attacker can POST images (5MB), media (20MB), or audio (8MB) to Cloudinary without any credentials.

**Attack prerequisites:** Network reachability to `POST /api/upload`. No auth cookie, no CSRF token, no CAPTCHA.

**Potential impact:**
- Storage/bandwidth cost abuse via Cloudinary.
- SVG upload with embedded JavaScript → potential XSS if served inline.
- Inappropriate content hosted on bidwar.in domain via Cloudinary.

**Affected users:** Platform operators (cost), all users (potential XSS via Cloudinary URLs).

**Exploitability assessment:** HIGH — publicly reachable POST endpoint, zero authentication barrier.

**Recommended remediation:** Add `jwtAuthMiddleware` (already global) + `requireAccountOrAdmin` wrapper (new) before multer on all upload routes. Add `uploadLimiter`.

**Regression risks:** Frontend call sites without `credentials: "include"` will break (8 sites identified).

**Required regression tests:** Unauthenticated POST returns 401; authenticated organizer succeeds; rate limit triggers; SVG rejected.

---

### SG-002: `/api/upload*` has no upload-specific rate limiter (P1 — High)

**Gap ID:** SG-002  
**Severity:** P1 — High  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/upload.ts` — no rate-limit import or usage anywhere in the file.
- `artifacts/api-server/src/lib/rate-limiters.ts` — defines 13 limiters (`authLimiter`, `otpSendLimiter`, `otpVerifyLimiter`, `exportLimiter`, `heavyLimiter`, `cheerLimiter`, `pushSubscribeLimiter`, `ownerLookupLimiter`, `insightsLimiter`, `contactFormLimiter`, `webChatLimiter`, `otpMobileSendLimiter`, `otpMobileVerifyLimiter`, `pinVerifyIpLimiter`, `pinVerifyMobileLimiter`, `identityReportLimiter`). **No `uploadLimiter`.**
- `artifacts/api-server/src/app.ts:249` — `globalLimiter` (2500 req/15min per IP) applies to upload routes (upload paths don't match `isAuctionEndpoint`).

**Actual vulnerability:** Upload endpoints rely solely on the global 2500 req/15min limiter. An attacker can upload near-limit files continuously.

**Attack prerequisites:** Network reachability. No auth.

**Potential impact:** Upload flooding, DoS, Cloudinary storage and bandwidth cost abuse.

**Exploitability assessment:** HIGH — no per-endpoint throttling.

**Recommended remediation:** Add `uploadLimiter` to `rate-limiters.ts` with account-tiered limits (admin: 500, organizer: 100, unauthenticated: 10 per 15min).

**Regression risks:** Bulk branding upload workflows may need higher authenticated limits.

---

### SG-003: `jwtAuthMiddleware` is non-blocking (P1 — High)

**Gap ID:** SG-003  
**Severity:** P1 — High  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/middleware/jwt-auth.ts:39-44` — no auth token → `req.jwtUser = {}`, `next()` (no rejection).
- `artifacts/api-server/src/middleware/jwt-auth.ts:46-51` — invalid JWT → `req.jwtUser = {}`, `next()` (no rejection).
- `artifacts/api-server/src/middleware/jwt-auth.ts:82-95` — DB failure during session validation → `req.jwtUser = {}`, `next()` (comment says "failing closed" but code continues).
- `artifacts/api-server/src/middleware/jwt-auth.ts:111-118` — legacy token rejection → `req.jwtUser = {}`, `next()` (no rejection).

**Actual vulnerability:** Middleware never rejects; authorization is entirely deferred to route handlers. Routes that don't check `req.jwtUser` process unauthenticated requests.

**Attack prerequisites:** A route handler that trusts `req.jwtUser` without verification.

**Potential impact:** Authorization bypass if any route handler omits auth checks.

**Exploitability assessment:** MEDIUM — requires finding an unguarded route handler.

**Recommended remediation:** For upload routes specifically, wrap `isAccountOrAdmin` predicate in an Express middleware that sends 401/403. Consider making `jwtAuthMiddleware` blocking for protected routes in a future phase.

**Regression risks:** Making middleware globally blocking could break public routes. Route-by-route audit needed.

---

### SG-004: SVG uploads allowed (P1 — High)

**Gap ID:** SG-004  
**Severity:** P1 — High  
**Status:** CONFIRMED  
**Confidence:** MEDIUM  

**Evidence:**
- `artifacts/api-server/src/routes/upload.ts:21` — `"image/svg+xml"` in `ALLOWED_IMAGE_TYPES`.
- `artifacts/api-server/src/routes/upload.ts:77-82` — `isSvg()` detects SVG by MIME and extension.
- `artifacts/api-server/src/routes/upload.ts:84-90` — `shouldOptimizeRasterImage()` excludes SVG (passed through unoptimized).
- `artifacts/api-server/src/routes/upload.ts:152` — SVG uploaded to Cloudinary as-is (no `format: webp` conversion).

**Actual vulnerability:** SVG files can be uploaded and may contain embedded JavaScript.

**Attack prerequisites:** Network reachability, ability to upload SVG (currently unauthenticated — see SG-001).

**Potential impact:** XSS if Cloudinary serves SVG with `image/svg+xml` content type and browser renders it inline (via `<object>`, `<embed>`, `<iframe>`, or direct URL click).

**Affected users:** Users who view or click uploaded SVG URLs.

**Exploitability assessment:** MEDIUM — requires SVG upload (currently unauthenticated) and user interaction with the SVG URL.

**Recommended remediation:** Remove `"image/svg+xml"` from `ALLOWED_IMAGE_TYPES` (`upload.ts:21`). Multer's `fileFilter` will reject SVG with 400.

**Regression risks:** Any workflow requiring SVG upload breaks. None found in codebase.

---

### SG-005: No server-side file signature validation (P1 — High)

**Gap ID:** SG-005  
**Severity:** P1 — High  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/upload.ts:28-38` — multer `fileFilter` trusts client-provided `file.mimetype`.
- `artifacts/api-server/src/routes/upload.ts:44-45` — media upload trusts `file.mimetype.startsWith("image/")` or `"video/"`.
- `artifacts/api-server/src/routes/upload.ts:57-68` — audio upload trusts `file.mimetype` and `file.originalname` regex.
- `artifacts/api-server/src/lib/multer-disk-storage.ts:17-31` — `createDiskMulter` has no signature validation.
- No magic bytes validation anywhere in the upload path.

**Actual vulnerability:** Client-provided MIME type is trusted. Attacker can rename malicious file to `.jpg` with `image/jpeg` MIME.

**Attack prerequisites:** Network reachability, ability to upload (currently unauthenticated — see SG-001).

**Potential impact:** Malformed/malicious file processed by Cloudinary or served to users. Cloudinary may re-process, but a malformed image could exploit processing libraries.

**Exploitability assessment:** MEDIUM — requires upload capability and knowledge of Cloudinary processing vulnerabilities.

**Recommended remediation:** Add magic bytes validation after multer parsing, before Cloudinary upload. Check first 32 bytes of file buffer against expected signatures for each supported format.

**Supported formats and signatures:**
| Format | Magic Bytes (hex) | Declared MIME |
|--------|------------------|---------------|
| JPEG | `FF D8 FF` | `image/jpeg` |
| PNG | `89 50 4E 47` | `image/png` |
| WebP | `52 49 46 46` | `image/webp` |
| GIF | `47 49 46 38` | `image/gif` |
| HEIC/HEIF | `00 00 00 00 66 74 79 70` | `image/heic`, `image/heif` |
| MP3 | `FF FB` or `49 44 33` | `audio/mpeg` |
| OGG | `4F 67 67 53` | `audio/ogg` |
| WAV | `52 49 46 46` | `audio/wav`, `audio/x-wav` |
| AAC | `FF F1` or `FF F9` | `audio/aac` |
| MP4/M4A | `00 00 00 00 66 74 79 70` | `audio/mp4`, `video/mp4` |
| WebM | `1A 45 DF A3` | `audio/webm`, `video/webm` |

**Unsupported/rejected:** Any file whose magic bytes don't match declared MIME; any file < 4 bytes; MIME not in allowlist.

---

### SG-006: Cookie lacks CSRF protection (P2 — Medium)

**Gap ID:** SG-006  
**Severity:** P2 — Medium  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/lib/auth-cookie-options.ts:95-106` — `authCookieBaseOptions` sets `httpOnly: true`, `sameSite: "lax"`, `secure: isProduction`, `path: "/"`. No `SameSite=Strict`, no CSRF token.
- `artifacts/api-server/src/app.ts:211-216` — CORS configured with `credentials: true` and `corsOriginDelegate`.
- `artifacts/api-server/src/routes/auth.ts:2447-2488` — OAuth login has state-based CSRF protection (`randomBytes(32).toString("hex")` state token, validated at callback). This is **OAuth-only**, not general API CSRF.
- No CSRF token middleware, no `X-CSRF-Token` header validation, no `SameSite=Strict` on auth cookies.

**Actual vulnerability:** Cookie-based auth (`bidwar_auth` with `SameSite=Lax`) is vulnerable to CSRF on cross-site POST requests from Lax-compatible contexts (top-level navigation). Upload endpoints (`POST /api/upload*` with `Content-Type: multipart/form-data`) could be triggered via cross-site form submission.

**Attack prerequisites:** Victim visits attacker-controlled site, attacker triggers form POST to `http://localhost:24755/api/upload` (or production host). Browser sends `bidwar_auth` cookie (SameSite=Lax sends on top-level navigation).

**Potential impact:** Unauthorized file upload on behalf of authenticated user. With auth added (SG-001), this becomes an authenticated upload initiated by CSRF.

**Affected users:** Authenticated users who visit malicious sites while logged in.

**Exploitability assessment:** MEDIUM — requires user to visit attacker site and trigger form submission. SameSite=Lax provides partial protection (not sent on cross-site subresource requests, but sent on top-level navigation).

**Recommended remediation:**
1. Add `SameSite=Strict` to `bidwar_auth` cookie (breaks some cross-site flows but stronger CSRF protection). **OR** add CSRF token validation (double-submit cookie or custom header) for state-changing endpoints including `/api/upload*`.
2. Add `Origin` or `Referer` validation on `/api/upload*` endpoints.
3. Consider requiring `X-Requested-With` or custom header for upload endpoints (cannot be set cross-origin without CORS preflight).

**Regression risks:** `SameSite=Strict` may break OAuth redirect flows and cross-site navigation. CSRF token requires frontend changes to read/write tokens.

**Current cookie settings (confirmed from source):**
| Attribute | Value | Source |
|-----------|-------|--------|
| `httpOnly` | `true` | `auth-cookie-options.ts:99,117` |
| `sameSite` | `"lax"` | `auth-cookie-options.ts:100,118` |
| `secure` | `isProduction` (true in prod) | `auth-cookie-options.ts:97,115` |
| `path` | `"/"` | `auth-cookie-options.ts:102,120` |
| `maxAge` | 7 days (auth), 30 min (OAuth), etc. | `jwt.ts:14-17` |
| `domain` | Host-only or shared apex (configurable) | `auth-cookie-options.ts:69-93` |

---

### SG-007: No general API CSRF protection (P2 — Medium)

**Gap ID:** SG-007  
**Severity:** P2 — Medium  
**Status:** CONFIRMED  
**Confidence:** MEDIUM  

**Evidence:**
- `artifacts/api-server/src/app.ts` — no CSRF middleware (`csurf`, `csrf`, etc.) registered.
- `artifacts/api-server/src/routes/auth.ts:2447-2488` — CSRF state token exists **only** for OAuth login flow, not for general API mutations.
- No `X-CSRF-Token` header validation, no `X-Requested-With` validation on any route.
- `artifacts/api-server/src/app.ts:212-216` — CORS allows credentials with `corsOriginDelegate` (domain allowlist), but no CSRF token requirement.

**Actual vulnerability:** All state-changing API endpoints (including `/api/upload*` after auth is added) are vulnerable to CSRF via cross-site form submission.

**Attack prerequisites:** Victim authenticated, visits attacker site, attacker triggers form POST.

**Potential impact:** Unauthorized state-changing operations on behalf of authenticated user.

**Exploitability assessment:** MEDIUM — SameSite=Lax provides partial protection.

**Recommended remediation:** Add CSRF token validation for state-changing endpoints. Options:
1. Double-submit cookie pattern (read `bidwar_auth` cookie, send as custom header, server validates match).
2. Custom header requirement (`X-Requested-With: XMLHttpRequest`) — cannot be set cross-origin without CORS preflight, providing inherent CSRF protection.
3. `SameSite=Strict` on auth cookie.

**Regression risks:** Custom header requirement may break non-browser API clients. Double-submit cookie requires frontend changes.

---

### SG-008: `isAccountOrAdmin` is a predicate, not Express middleware (P2 — Medium)

**Gap ID:** SG-008  
**Severity:** P2 — Medium  
**Status:** CONFIRMED (partial — architectural, not a vulnerability)  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/middleware/require-organizer.ts:121-129` — `isAccountOrAdmin(req: Request): boolean` — signature takes only `req`, returns boolean. No `res` or `next` parameters.
- No `res.status()`, `res.json()`, or `next()` calls within the function.

**Actual concern:** Cannot be used directly as Express route middleware. Must be wrapped in a function that sends 401/403 and calls `next()`. The original plan (V1) incorrectly assumed it could be used directly as middleware.

**Recommended remediation:** Create `requireAccountOrAdmin` Express wrapper that calls `isAccountOrAdmin`, sends 401/403 on failure, calls `next()` on success.

**Regression risks:** None (new wrapper function, no existing behavior changed).

---

### SG-009: No upload-specific rate limiter (P3 — Low)

**Gap ID:** SG-009  
**Severity:** P3 — Low  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/lib/rate-limiters.ts` — 13 limiters defined, none for uploads.
- `artifacts/api-server/src/routes/upload.ts` — no rate limiter imported or used.
- `artifacts/api-server/src/app.ts:249` — `globalLimiter` (2500/15min per IP) applies to upload routes.

**Actual vulnerability:** Upload endpoints share the global 2500 req/15min limit with all other non-auction/non-auth routes. No dedicated upload throttling.

**Potential impact:** Upload flooding within the global limit window.

**Exploitability assessment:** MEDIUM — global limit provides some protection, but no upload-specific throttling.

---

## 3. Cookie Authentication Summary (Confirmed from Source)

| Attribute | Setting | Source File | Lines |
|-----------|---------|-------------|-------|
| Cookie name | `bidwar_auth` | `jwt.ts:10` | |
| `httpOnly` | `true` | `auth-cookie-options.ts:99` | |
| `sameSite` | `"lax"` | `auth-cookie-options.ts:100` | |
| `secure` | `isProduction` (true in prod) | `auth-cookie-options.ts:97` | |
| `path` | `"/"` | `auth-cookie-options.ts:102` | |
| `maxAge` | 7 days (604800 seconds) | `jwt.ts:14` | |
| `domain` | Host-only or shared apex | `auth-cookie-options.ts:69-93` | |
| CSRF token | None (OAuth only) | — | — |
| Origin validation | CORS domain allowlist (`corsOriginDelegate`) | `app.ts:212-216` | |

**CSRF protection status:** OAuth login flow has state-based CSRF protection (`auth.ts:2447-2488`). No general API CSRF protection. `SameSite=Lax` provides partial protection for cookie-based auth.

---

## 4. Read-Only Confirmation

**Confirmed:** No existing application files, databases, configurations, or secrets were modified. No penetration testing performed. Only new Markdown reports were created in `audit-evidence/remediation/stage-0/revision-2/`.

**Browser Verification:** NOT COMPLETED — dev server not running (port 24755 not listening). All findings based on source code inspection.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-2/BIDWAR_STAGE_0_SECURITY_GAP_REGISTER.md`
- **Total Security Gaps:** 9 (1 P0, 4 P1, 3 P2, 1 P3)
- **Read-Only:** Confirmed — no project files modified
- **Companion Reports:** `BIDWAR_STAGE_0_IMPLEMENTATION_PLAN_V2.md`, `BIDWAR_STAGE_0_AUTHORIZATION_MATRIX_V2.md`, `BIDWAR_STAGE_0_FINAL_APPROVAL_CHECKLIST.md`
