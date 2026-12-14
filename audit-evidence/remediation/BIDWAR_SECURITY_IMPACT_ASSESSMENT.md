# BIDWAR — SECURITY IMPACT ASSESSMENT

**Status:** Security impact assessment (read-only audit output)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Directory:** `audit-evidence/remediation/`  
**Restrictions:** READ-ONLY. No penetration testing performed. No malicious requests sent. No secrets exposed in this report.

---

## 1. Security Findings Summary

| Finding ID | Severity | Status | Confidence | Evidence |
|------------|----------|--------|------------|----------|
| S-001 | P0 — Critical | CONFIRMED | HIGH | `routes/upload.ts:125`, `routes/index.ts:90` |
| S-002 | P1 — High | CONFIRMED (partial) | HIGH | `routes/analytics.ts:23-205` |
| S-003 | P1 — High | CONFIRMED | HIGH | `routes/upload.ts` (no rate limiter) |
| S-004 | P1 — High | CONFIRMED | HIGH | `schema/organizers.ts`, `schema/members.ts`, `schema/scorer_accounts.ts` |
| S-005 | P2 — Medium | CONFIRMED | HIGH | `routes/contact.ts:47` (protected, by design) |
| S-006 | P2 — Medium | CONFIRMED | MEDIUM | `middleware/jwt-auth.ts` (non-blocking) |
| S-007 | P3 — Low | CONFIRMED | HIGH | `.gitignore:56` (`.env` not tracked) |

---

## 2. Detailed Findings

### S-001: `/api/upload*` — No authentication or authorization (P0 — Critical)

**Finding ID:** S-001  
**Severity:** P0 — Critical  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/upload.ts:125` — `router.post(["/upload", "/upload/image"], imageUpload.single("file"), async (req, res) => {...})` — handler directly after multer, no auth middleware.
- `artifacts/api-server/src/routes/upload.ts:168` — `router.post("/upload/media", mediaUpload.single("file"), ...)` — same pattern.
- `artifacts/api-server/src/routes/upload.ts:224` — `router.post("/upload/audio", audioUpload.single("file"), ...)` — same pattern.
- `artifacts/api-server/src/routes/index.ts:90` — `router.use(uploadRouter)` — route mounted under `/api`.
- `artifacts/api-server/src/app.ts:241-242` — `jwtAuthMiddleware` and `organizerAccountStatusMiddleware` are global but `jwtAuthMiddleware` is non-blocking (sets `req.jwtUser = {}` on missing/invalid token, then `next()`).
- `artifacts/api-server/src/lib/rate-limiters.ts:20-30` — `isAuctionEndpoint` returns false for `/api/upload*` paths (no "/auction" substring), so they are NOT skipped by global limiter. `globalLimiter` (2500 req/15min per IP) applies.

**Actual vulnerability:** Any network attacker can POST image/media/audio files to Cloudinary without credentials.

**Attack prerequisites:** Network reachability to `POST /api/upload`. No authentication cookie, no CSRF token, no CAPTCHA required beyond global rate limit.

**Potential impact:**
- Storage abuse: attackers can upload 5MB images, 20MB media, 8MB audio repeatedly.
- Bandwidth cost abuse via Cloudinary.
- SVG files are explicitly allowed (`upload.ts:21`, `image/svg+xml` in `ALLOWED_IMAGE_TYPES`). If Cloudinary serves SVG with `Content-Type: image/svg+xml` and the browser renders it inline, XSS is possible via embedded `<script>` in SVG.
- No file content validation beyond mime-type and extension check.

**Affected users and business operations:**
- Platform operators: unexpected Cloudinary storage and bandwidth costs.
- Organizers: branding/upload functionality could be degraded by abuse.
- End users: potential XSS if malicious SVG is served and viewed.

**Exploitability assessment:** HIGH. No auth barrier. Publicly reachable POST endpoint. File-type validation is client-spoofable (mime-type from multipart header).

**Recommended remediation:**
1. Add `jwtAuthMiddleware` + `requireAdmin` (or `requireTournamentOrganizer` for scoped uploads) before multer middleware on all four upload routes.
2. Add `uploadLimiter` (stricter than global, e.g., 30 req/15min per IP; higher for master admins).
3. Reject SVG unless content is sanitized or served with `Content-Disposition: attachment`.
4. Add server-side file content validation (magic bytes) in addition to mime-type check.

**Regression risks:** Existing frontend upload flows that do not send auth tokens will break. Verify all upload call sites include the `bidwar_auth` cookie.

**Required regression tests:**
- Unauthenticated POST to `/api/upload` returns 401.
- Authenticated organizer can upload image.
- Authenticated master admin can upload media/audio.
- SVG upload rejected or sanitized.
- Rate limit triggers after N uploads from same IP.

---

### S-002: `/api/analytics/*` — Tournament module authorization but no user authentication (P1 — High)

**Finding ID:** S-002  
**Severity:** P1 — High  
**Status:** CONFIRMED (partially corrected — routes ARE protected by module gate, but no user identity check)  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/analytics.ts:23-31` — summary route fetches tournament, then `if (!requireAuctionModule(res, tournament)) return;`
- `artifacts/api-server/src/routes/analytics.ts:93-98` — team-purses route, same pattern.
- `artifacts/api-server/src/routes/analytics.ts:102-108` — top-bids route, same pattern.
- `artifacts/api-server/src/routes/analytics.ts:153-159` — category-breakdown route, same pattern.
- `artifacts/api-server/src/routes/analytics.ts:192-205` — insights route, same pattern + `insightsLimiter`.
- `artifacts/api-server/src/middleware/require-module.ts:171-194` — `requireAuctionModule` checks `tournament.auctionEnabled` only; no organizer ownership check.

**Actual vulnerability:** Analytics endpoints expose tournament-level data (player counts, bid amounts, purse totals, top bids, category breakdown) to any requester who knows a `tournamentId`, without verifying the requester's identity or relationship to the tournament.

**Attack prerequisites:** Knowledge or enumeration of a `tournamentId`. No auth cookie required.

**Potential impact:**
- Data exposure: player registration counts, bid amounts, purse balances, team spending, top bid amounts.
- Competitive intelligence: rival organizers can see auction dynamics.
- Privacy: player names and bid values exposed.

**Affected users and business operations:**
- Tournament organizers: operational data exposed.
- Teams: purse and bid data exposed.
- Players: registration and bid data exposed.

**Exploitability assessment:** MEDIUM. Requires tournament ID enumeration. IDs are sequential integers (serial PK), making enumeration feasible.

**Recommended remediation:**
1. Add `jwtAuthMiddleware` to analytics routes.
2. Add `requireTournamentOrganizer` check verifying `req.jwtUser.organizerAccountId === tournament.organizerId` OR `req.jwtUser.isAdmin`.
3. Keep `requireAuctionModule` as secondary module-state check.
4. Consider rate-limiting analytics-read more strictly (already has `insightsLimiter` on insights route only).

**Regression risks:** Public dashboard embeds relying on unauthenticated analytics would break. Confirm none exist before implementing.

**Required regression tests:**
- Unauthenticated request returns 401.
- Non-owner organizer returns 403.
- Owner organizer receives data.
- Admin receives data.

---

### S-003: `/api/upload*` — No upload-specific rate limiter (P1 — High)

**Finding ID:** S-003  
**Severity:** P1 — High  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/upload.ts` — no rate-limit import or invocation anywhere in the file.
- `artifacts/api-server/src/lib/rate-limiters.ts` — defines `contactFormLimiter`, `webChatLimiter`, `insightsLimiter`, `exportLimiter`, `heavyLimiter`, `cheerLimiter`, `pushSubscribeLimiter`, `ownerLookupLimiter`, `otp*`, `pinVerify*`, `identityReportLimiter`. NO `uploadLimiter`.

**Actual vulnerability:** Upload endpoints rely solely on `globalLimiter` (2500 req/15min per IP). An attacker can upload near-limit files continuously within the window.

**Attack prerequisites:** Network reachability. No auth.

**Potential impact:**
- Denial of service via storage exhaustion.
- Cloudinary cost abuse.
- Concurrency contention for legitimate uploads.

**Affected users:** Platform operators (cost), legitimate users (contention).

**Exploitability assessment:** HIGH.

**Recommended remediation:** Add `uploadLimiter` to `rate-limiters.ts` and apply to all upload routes in `upload.ts`.

**Regression risks:** Bulk branding upload workflows may need higher authenticated limits.

**Required regression tests:** Rate limit triggers; authenticated admin has elevated limit.

---

### S-004: Dual identity system — organizers, members, scorer_accounts (P1 — High)

**Finding ID:** S-004  
**Severity:** P1 — High  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `lib/db/src/schema/organizers.ts:5-33` — `organizersTable` (legacy organizer identity: email/password, Google OAuth, `licenseStatus`, `organizerId` on tournaments).
- `lib/db/src/schema/members.ts:22-71` — `membersTable` (new canonical member: `mem_<32hex>` id, `primaryMobile`, `primaryEmail`, `accountStatus`).
- `lib/db/src/schema/scorer_accounts.ts` — scorer identity (mobile + PIN, separate from members).
- `lib/db/src/schema/member-roles.ts` — extensible roles with scope.
- `lib/db/src/schema/tournament-participations.ts` — member↔tournament mapping.
- `lib/db/src/schema/member-auth-identities.ts` — multi-provider auth per member.
- `lib/db/src/schema/member-sessions.ts` — member sessions.
- `artifacts/api-server/src/middleware/jwt-auth.ts:31-119` — reads `bidwar_auth` cookie → organizer claims; non-blocking.

**Actual architectural concern:** Three parallel identity systems. `tournaments.organizerId` references `organizers.id`. The `members` system schema is complete but `auth.ts` predominantly uses `organizers`. `scorer_accounts` is entirely separate (PIN-based sessions).

**Attack prerequisites:** None (architectural debt, not an active exploit).

**Potential impact:**
- A person acting as organizer AND scorer has two disconnected identities.
- Authorization inconsistencies: organizer routes check `organizers`, scorer routes check `scorer_accounts`, member routes (future) check `members`.
- No single source of truth for member identity.
- Long-term maintenance burden: every new feature must decide which identity system to use.

**Affected users:** Organizers who also score; platform maintainers; future feature development.

**Exploitability assessment:** N/A (architectural debt, not an active exploit).

**Recommended remediation:**
1. Document migration strategy: link `organizers.id` → `members.id` via `member-identity-links` table (exists in schema).
2. Gradually route auth through members system; deprecate direct `organizers` auth.
3. Unify scorer sessions into member-sessions or link via `member-roles`.
4. Do NOT execute migration in this remediation phase.

**Regression risks:** Migration could break existing organizer sessions if executed improperly. Not executed here.

**Required regression tests:** N/A (planning only).

---

### S-005: `/api/contact` — Public endpoint, protected by design (P2 — Medium)

**Finding ID:** S-005  
**Severity:** P2 — Medium  
**Status:** CONFIRMED  
**Confidence:** HIGH  

**Evidence:**
- `artifacts/api-server/src/routes/contact.ts:47` — `router.post("/contact", contactFormLimiter, async (req, res) => {...})`
- `artifacts/api-server/src/lib/rate-limiters.ts:226-237` — `contactFormLimiter` (8 submits/15min per IP).
- `artifacts/api-server/src/routes/contact.ts:13-26` — Zod schema validation on all fields.

**Actual vulnerability:** None by design. This is a public contact form intended to be unauthenticated. Protections are adequate (rate limiting + Zod validation + DB insert).

**Attack prerequisites:** None needed (endpoint is intentionally public).

**Potential impact:** Spam submissions mitigated by rate limiter (8/15min). No data exposure beyond what the user submits.

**Recommended remediation:** None required. Monitor `contactFormLimiter` trigger rate; consider CAPTCHA if spam volume increases.

**Regression risks:** None.

---

### S-006: `jwtAuthMiddleware` is non-blocking (P2 — Medium)

**Finding ID:** S-006  
**Severity:** P2 — Medium  
**Status:** CONFIRMED  
**Confidence:** MEDIUM  

**Evidence:**
- `artifacts/api-server/src/middleware/jwt-auth.ts:39-44` — if no `authToken`, sets `req.jwtUser = {}` and calls `next()` (does not reject).
- `artifacts/api-server/src/middleware/jwt-auth.ts:46-51` — if `verifyAuthJwt` returns null, sets `req.jwtUser = {}` and calls `next()`.
- `artifacts/api-server/src/middleware/jwt-auth.ts:82-95` — database failure during session validation: logs error, sets `req.jwtUser = {}`, calls `next()` (fail-open for DB errors, though comment says "failing closed" the code sets empty claims and continues).

**Actual vulnerability:** Middleware never rejects a request; it always calls `next()`. Authorization is entirely deferred to individual route handlers. Routes that forget to check `req.jwtUser` or `req.organizerSession` would process unauthenticated requests.

**Attack prerequisites:** Route handler that fails to check auth state.

**Potential impact:** Authorization bypass if any route handler omits auth check. Defense-in-depth is weak.

**Affected users:** All users (indirectly via potential auth bypass).

**Exploitability assessment:** MEDIUM. Requires finding a route handler that trusts `req.jwtUser` without verification.

**Recommended remediation:**
1. Review all route handlers for auth-state assumptions.
2. Consider making `jwtAuthMiddleware` reject (401) when auth is required, or add an explicit `requireAuth` middleware for protected routes.
3. Fix DB-failure path to return 503 instead of continuing with empty claims.

**Regression risks:** Making middleware blocking could break public routes that rely on optional auth. Route-by-route audit needed.

**Required regression tests:** Public routes still work with no cookie; protected routes reject missing/invalid token.

---

### S-007: `.env` present locally with secrets (P3 — Low)

**Finding ID:** S-007  
**Severity:** P3 — Low  
**Status:** CONFIRMED (corrected — not Git-tracked)  
**Confidence:** HIGH  

**Evidence:**
- `.gitignore:56` — `.env` is gitignored.
- `.gitignore:85` — `.env.production` is gitignored.
- `git ls-files --error-unmatch ".env"` → not tracked by Git.
- `.env` file exists locally (used to start dev server) containing `DATABASE_URL`, `REDIS_URL`, `CLOUDINARY_API_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_PAT`.

**Actual vulnerability:** None in Git. Local file contains secrets; risk if `.env` is accidentally copied, backed up to unsecured location, or included in shell history.

**Recommended remediation:** Continue gitignoring. Inject secrets via platform env vars (Render/Railway) at deploy. Rotate any secrets potentially exposed in shell history.

---

## 3. Risk Ratings Matrix

| Finding | Severity | Exploitability | Impact | Overall Risk |
|---------|----------|---------------|--------|--------------|
| S-001 Upload auth | P0 — Critical | HIGH | HIGH | CRITICAL |
| S-002 Analytics user auth | P1 — High | MEDIUM | MEDIUM | HIGH |
| S-003 Upload rate limit | P1 — High | HIGH | MEDIUM | HIGH |
| S-004 Dual identity | P1 — High | N/A | MEDIUM | HIGH (debt) |
| S-005 Contact form | P2 — Medium | N/A | LOW | LOW |
| S-006 Non-blocking JWT | P2 — Medium | MEDIUM | MEDIUM | MEDIUM |
| S-007 .env local secrets | P3 — Low | LOW | LOW | LOW |

---

## 4. Attack Scenarios (Theoretical, Not Executed)

**Scenario A — Unauthorized upload abuse (S-001 + S-003):**
Attacker discovers `POST /api/upload`. Sends repeated 5MB image uploads. No auth required. Cloudinary storage and bandwidth consumed. Cost to platform operator increases. If SVG uploaded and served inline, XSS possible on pages displaying the SVG.

**Scenario B — Tournament analytics enumeration (S-002):**
Attacker enumerates `tournamentId` integers (1, 2, 3...). Calls `GET /api/tournaments/:id/analytics/summary` for each. No auth required. Receives player counts, bid amounts, purse totals. Competitive intelligence gathered on multiple tournaments.

**Scenario C — Auth bypass via route handler oversight (S-006):**
A new route handler is added that reads `req.jwtUser.organizerAccountId` without checking if `req.jwtUser` is empty. Since `jwtAuthMiddleware` never rejects, an unauthenticated request with no cookie would have `req.jwtUser = {}`, and `organizerAccountId` would be `undefined`. If the handler does not guard against this, unauthorized access may result.

---

## 5. Recommended Controls (Priority Order)

1. **P0:** Add `jwtAuthMiddleware` + `requireAdmin`/`requireTournamentOrganizer` to `/api/upload*` routes.
2. **P1:** Add `uploadLimiter` to upload routes.
3. **P1:** Add `jwtAuthMiddleware` + organizer-ownership check to `/api/analytics/*` routes.
4. **P1:** Document identity migration strategy (organizers → members → scorer unification).
5. **P2:** Review all route handlers for auth-state assumptions; consider blocking `jwtAuthMiddleware`.
6. **P2:** Fix `jwtAuthMiddleware` DB-failure path to return 503.
7. **P3:** Rotate secrets potentially in shell history; ensure `.env` never committed.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/BIDWAR_SECURITY_IMPACT_ASSESSMENT.md`
- **Total Security Findings:** 7 (1 P0, 3 P1, 2 P2, 1 P3)
- **Read-Only:** Confirmed — no project files modified, no penetration testing performed
- **Next Report:** `BIDWAR_ARCHITECTURE_IMPROVEMENT_ROADMAP.md`
