# BIDWAR — REMEDIATION MASTER PLAN

**Status:** Remediation planning (read-only audit output)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Directory:** `audit-evidence/remediation/`  
**Source Reports:**
- `BIDWAR_COMPLETE_TECHNICAL_AND_VISUAL_AUDIT.md`
- `BIDWAR_AUDIT_VALIDATION_REPORT.md`
**Restrictions:** READ-ONLY. No project files modified. No implementation performed.

---

## 1. Executive Summary

This Remediation Master Plan converts the validated audit findings into a prioritized, implementation-ready roadmap. The plan is based on independent source-code validation, not on unverified claims.

### Overall Engineering Health

BIDWAR is a mature production platform with a coherent architecture, clean homepage load (zero console errors, all app network requests 200/204), and a documented architecture contract (`BIDWAR_CURRENT_ARCHITECTURE.md`, `ARCHITECTURE_MAP.md`). The codebase has clear module boundaries, a Drizzle ORM schema with 52 versioned migrations, SSE realtime, and a custom JWT cookie auth system.

### Primary Risk: Unauthenticated File Upload

The single most important remediation is **`/api/upload*`** (confirming `upload.ts:125`): no authentication or authorization middleware. Any requester can POST images/media/audio to Cloudinary. This is a P0 finding. The route has file-type validation and size limits but no rate limiter specific to uploads and no user identity check.

### Secondary Architectural Concern: Dual Identity System

The legacy `organizers` identity and the new `members` identity coexist without a migration path linking them. A single person acting as organizer AND scorer has two disconnected identity records (`organizers.ts` vs `members.ts`, plus `scorer_accounts.ts` separate from both). This is a P1 architectural debt item, not an active exploit.

### Tertiary: Schema Management Governance

System C runtime DDL (`lib/db/src/index.ts`) is frozen and gated behind `ENABLE_SYSTEM_C_DDL=true` (default OFF). System D `ensure-schema.ts` runs versioned migrations at boot. The "four paths" claim is overstated — effectively 3 active paths. This is P2 technical debt.

### Finding Volume

| Priority | Count | Example Findings |
|----------|-------|------------------|
| P0 — Critical | 1 | `/api/upload*` no auth |
| P1 — High | 4 | Dual identity, analytics auth gap, homepage "Verified" text, no upload-specific rate limit |
| P2 — Medium | 6 | Schema governance, font loading, responsive testing gap, missing homepage tests, class naming inconsistency, SEO meta |
| P3 — Low | 4 | `.env` local presence (not git-tracked), social placeholder icons, design token documentation, test coverage gaps |

---

## 2. Prioritized Findings

Each finding below has a unique ID, priority, confidence, evidence reference, and remediation guidance. Confirmed = verified against source. Inferred = reasoned from architecture, not directly tested.

### P0 — Critical

#### P0-001: `/api/upload*` lacks authentication and authorization

**Confidence:** HIGH (Confirmed)  
**Evidence:** `artifacts/api-server/src/routes/upload.ts:125-255` — `router.post(["/upload","/upload/image"], imageUpload.single("file"), ...)` with no auth middleware. Route registered at `artifacts/api-server/src/routes/index.ts:90` via `router.use(uploadRouter)`.  
**Current implementation:** Multer disk storage + file-type allowlist + size limits + Cloudinary config check. No `jwtAuthMiddleware`, no `requireAdmin`, no organizer check, no upload-specific rate limiter. `globalLimiter` (2500 req/15min per IP) applies at `app.ts:249` because upload paths do not contain "/auction".  
**Attack prerequisites:** Network access to the API endpoint. No credentials required.  
**Potential impact:** Unauthorized file upload to Cloudinary (storage abuse, bandwidth costs, potential for malicious file hosting if file-type validation is bypassed via mime-type spoofing). SVG uploads are allowed (line 21) — SVG can contain XSS payloads if served inline.  
**Affected users:** All platform users (indirectly via storage abuse / cost). Organizers who rely on upload for branding assets.  
**Exploitability:** HIGH — no auth barrier, publicly reachable POST endpoint.  
**Recommended remediation:** Add `jwtAuthMiddleware` + `requireAdmin` (or `requireTournamentOrganizer` for scoped uploads) before multer middleware. Add an upload-specific rate limiter (stricter than global). Reject SVG unless sanitized.  
**Regression risks:** Existing organizer upload flows that rely on unauthenticated access (if any) would break. Verify no frontend calls upload without auth token.  
**Complexity:** S  
**Regression tests:** Authenticated organizer can upload; unauthenticated request returns 401/403; SVG upload rejected or sanitized; rate limit triggers after N requests.

---

### P1 — High

#### P1-001: `/api/analytics/*` lacks user-level authentication (module-level authorization only)

**Confidence:** HIGH (Partially Corrected — routes ARE protected by `requireAuctionModule`, but no user identity check)  
**Evidence:** `artifacts/api-server/src/routes/analytics.ts:23-31,93-98,102-108,153-159,192-205` — every route calls `requireAuctionModule(res, tournament)` which checks `tournament.auctionEnabled` only. No `jwtAuthMiddleware` or organizer-ownership check.  
**Current implementation:** Tournament module gate (`requireAuctionModule`) returns 404/400/403 based on `auctionEnabled` flag. No check that the requesting user owns or is authorized for the tournament.  
**Attack prerequisites:** Knowledge of a `tournamentId`. No auth cookie required.  
**Potential impact:** Enumeration of tournament analytics (player counts, bid amounts, purse data) for any tournament ID. Sensitive operational data exposed to unauthenticated requesters.  
**Affected users:** Tournament organizers (data exposure), teams (bid/purse data), players (registration data).  
**Exploitability:** MEDIUM — requires guessing or enumerating tournament IDs; no auth to bypass.  
**Recommended remediation:** Add `jwtAuthMiddleware` and `requireTournamentOrganizer` (or scoped organizer check) to analytics routes. Verify the requester's `organizerAccountId` matches `tournament.organizerId` or they are an admin.  
**Regression risks:** Public dashboard embeds that rely on unauthenticated analytics access would break. Confirm no such public embeds exist.  
**Complexity:** S  
**Regression tests:** Unauthenticated request to analytics returns 401; non-owner organizer returns 403; owner organizer gets data; admin gets data.

#### P1-002: Dual identity system (organizers + members + scorer_accounts) without migration/linking

**Confidence:** HIGH (Confirmed)  
**Evidence:** `lib/db/src/schema/organizers.ts` (legacy organizer), `lib/db/src/schema/members.ts` (new canonical member), `lib/db/src/schema/scorer_accounts.ts` (scorer PIN auth), `lib/db/src/schema/member-roles.ts`, `lib/db/src/schema/tournament-participations.ts`. `jwtAuthMiddleware` (`middleware/jwt-auth.ts`) reads `bidwar_auth` cookie → organizer claims.  
**Current implementation:** Three parallel identity systems. `organizers` owns tournaments via `tournaments.organizerId`. `members` schema exists but primary auth routes (`auth.ts`) predominantly use `organizers`. `scorer_accounts` uses separate PIN-based sessions.  
**Attack prerequisites:** None (architectural, not an active exploit).  
**Potential impact:** A person acting as organizer AND scorer has two disconnected identities. Authorization inconsistencies between systems. No single source of truth for member identity. Long-term maintenance burden as new features must duplicate identity logic.  
**Affected users:** Organizers who also score; future platform growth requiring unified roles.  
**Exploitability:** N/A (architectural debt).  
**Recommended remediation:** Document the migration strategy (see `BIDWAR_ARCHITECTURE_IMPROVEMENT_ROADMAP.md`). Link `organizers` → `members` via `member-identity-links`. Gradually route auth through the members system. Do not execute migration in this plan.  
**Regression risks:** Migration could break existing organizer sessions if executed improperly. Not executed here.  
**Complexity:** XL  
**Regression tests:** N/A (planning only).

#### P1-003: Homepage video modal contains "Verified" stamp text (design-system violation)

**Confidence:** HIGH (Confirmed)  
**Evidence:** `artifacts/auction-platform/src/components/home/video-modal.tsx:181-185` — `<ShieldCheck .../><span>Verified BidWar Broadcast Production</span>`.  
**Rule violated:** `BIDWAR_CURRENT_ARCHITECTURE.md` §49: "Zero `Verified` stamp words on the public homepage."  
**Current implementation:** Video modal bottom strip displays "Verified BidWar Broadcast Production" with ShieldCheck icon.  
**Attack prerequisites:** None.  
**Potential impact:** Non-compliance with documented public-homepage design rules. Misleading trust signal ("Verified" implies third-party verification that does not exist).  
**Affected users:** Homepage visitors (perception of trustworthiness).  
**Exploitability:** N/A.  
**Recommended remediation:** Replace "Verified BidWar Broadcast Production" with neutral branding text (e.g., "BidWar Broadcast Production"). Remove ShieldCheck if purely decorative without verification backing.  
**Regression risks:** Minimal — text/icon change only.  
**Complexity:** XS  
**Regression tests:** Snapshot test confirms no "Verified" text on homepage.

#### P1-004: `/api/upload*` has no upload-specific rate limiter

**Confidence:** HIGH (Confirmed)  
**Evidence:** `artifacts/api-server/src/routes/upload.ts` — no rate-limit import or usage. `artifacts/api-server/src/lib/rate-limiters.ts` defines `contactFormLimiter`, `webChatLimiter`, `insightsLimiter`, etc. but no `uploadLimiter`.  
**Current implementation:** Only `globalLimiter` (2500 req/15min per IP) applies.  
**Attack prerequisites:** Network access.  
**Potential impact:** Upload flooding / DoS via repeated large file posts (5MB images, 20MB media, 8MB audio). Cloudinary bandwidth and storage cost abuse.  
**Affected users:** Platform operators (cost), legitimate uploaders (contention).  
**Exploitability:** HIGH — no per-endpoint throttling.  
**Recommended remediation:** Add `uploadLimiter` (e.g., 30 req/15min per IP, stricter for authenticated users) to upload routes.  
**Regression risks:** Bulk branding upload workflows may need higher limits for authenticated admins.  
**Complexity:** S  
**Regression tests:** Rate limit triggers after N uploads; authenticated admin has higher limit.

---

### P2 — Medium

#### P2-001: Schema management — four paths claimed, three active; System C frozen but code present

**Confidence:** HIGH (Corrected in validation)  
**Evidence:** `lib/db/src/index.ts:93-1151` (System C, frozen/gated), `lib/db/src/ensure-schema.ts:37-50` (System D, active), `lib/db/drizzle.config.ts` (Drizzle Kit, dev CLI), `lib/db/migrations/*.sql` (52 files, versioned).  
**Current implementation:** `ensureCoreSchema()` runs versioned migrations + optional legacy bootstrap + governance introspection at boot. System C DDL is frozen and gated behind `ENABLE_SYSTEM_C_DDL=true`.  
**Potential impact:** Confusion for developers about which path is canonical. Risk of someone enabling `ENABLE_SYSTEM_C_DDL` and causing drift.  
**Affected users:** Platform engineers (maintainability).  
**Recommended remediation:** Document the single canonical path (versioned migrations + `ensure-schema` governance). Remove or clearly deprecate System C code. Add a boot-time warning if `ENABLE_SYSTEM_C_DDL=true` in production.  
**Complexity:** M  
**Regression tests:** Boot succeeds with default env; boot fails safely if migrations pending in production.

#### P2-002: Font loading — Google Fonts external dependency on homepage

**Confidence:** HIGH (Confirmed)  
**Evidence:** `artifacts/auction-platform/index.html:44-46` — `<link href="https://fonts.googleapis.com/css2?family=...&display=swap" rel="stylesheet"/>` with `preconnect` to `fonts.googleapis.com` and `fonts.gstatic.com`.  
**Current implementation:** Critical self-hosted fonts (Inter, Space Grotesk, Anton) preloaded; display/heading fonts loaded from Google Fonts.  
**Potential impact:** External dependency for page render; privacy (Google receives requests); potential render-blocking if Google Fonts slow.  
**Affected users:** Homepage visitors (performance, privacy).  
**Recommended remediation:** Self-host Google Fonts or use `font-display: swap` (already present) and consider local hosting for consistency with critical fonts.  
**Complexity:** M  
**Regression tests:** Fonts load; no layout shift exceeding threshold.

#### P2-003: No homepage-specific vitest tests; no E2E test coverage

**Confidence:** HIGH (Confirmed)  
**Evidence:** `artifacts/auction-platform/src/pages/__tests__/` — vitest files for tournament-home, organizer-portal, auction-operator, scoring-login, admin pages, but NO test for `lovable-home.tsx` or arena components. No Playwright/Cypress config found.  
**Current implementation:** API tests (~60 vitest files in `artifacts/api-server/src/__tests__/`). Some frontend page tests. No homepage tests. No E2E.  
**Potential impact:** Regressions in homepage rendering, navigation, or CTA behavior go undetected.  
**Affected users:** All visitors (reliability).  
**Recommended remediation:** Add vitest component tests for `lovable-home.tsx`, `ArenaHeader`, `ArenaHero`, `ArenaFooter`. Add E2E smoke test for homepage load and CTA navigation.  
**Complexity:** M  
**Regression tests:** New tests are the regression coverage.

#### P2-004: Inconsistent homepage class naming (`lovable-home` vs `bw-home-light` vs `bw-arena-home`)

**Confidence:** MEDIUM (Source-observed)  
**Evidence:** `artifacts/auction-platform/src/pages/lovable-home.tsx:121` — `<div className="lovable-home bw-home-light bw-arena-home ...">`.  
**Current implementation:** Multiple class naming conventions used on the root homepage element. Design-system tokens reference `.lovable-home` but component uses `bw-home-light`/`bw-arena-home`.  
**Potential impact:** Token scoping ambiguity; styling bugs when design-system CSS targets `.lovable-home` but element has different classes.  
**Affected users:** Visitors (visual consistency); engineers (maintainability).  
**Recommended remediation:** Unify on one convention (`lovable-home` per architecture skill directive). Update scoped CSS selectors accordingly.  
**Complexity:** S  
**Regression tests:** Snapshot confirms root element class; visual regression on key sections.

#### P2-005: SEO meta injected server-side but SSR can fail-open to SPA shell

**Confidence:** MEDIUM (Source-observed)  
**Evidence:** `artifacts/api-server/src/lib/homepage-ssr.ts:167-232` — `trySendHomepageSsr()` catches SSR errors and falls back to `sendSpaHomepageFallback()` which may serve shell without injected meta.  
**Current implementation:** SSR renders homepage with meta tags; on failure, serves SPA index shell (client-rendered, meta may be incomplete for crawlers).  
**Potential impact:** Search engines/social crawlers may receive incomplete meta on SSR failure.  
**Affected users:** SEO (search visibility, social sharing).  
**Recommended remediation:** Monitor `X-BidWar-SSR: fallback` responses; alert on SSR failure rate; ensure fallback shell includes baseline meta.  
**Complexity:** M  
**Regression tests:** SSR success returns `X-BidWar-SSR: rendered`; failure returns fallback with baseline meta.

#### P2-006: `globalLimiter` skips auction/auth endpoints but upload/analytics not specially throttled

**Confidence:** MEDIUM (Source-observed)  
**Evidence:** `artifacts/api-server/src/lib/rate-limiters.ts:20-30` (`isAuctionEndpoint`, `isAuthEndpoint` skip lists), line 48-59 (`globalLimiter`). Upload paths not in skip list but also no dedicated limiter. Analytics paths not in skip list but `insightsLimiter` only on insights route.  
**Current implementation:** Global 2500/15min per IP for non-auction/non-auth routes.  
**Potential impact:** Upload and analytics endpoints rely solely on global limiter; burst abuse possible within window.  
**Affected users:** Platform operators (cost/DoS).  
**Recommended remediation:** Add dedicated limiters for upload and analytics-read endpoints.  
**Complexity:** S  
**Regression tests:** Rate limits trigger appropriately per endpoint.

---

### P3 — Low

#### P3-001: `.env` present locally containing secrets (not Git-tracked)

**Confidence:** HIGH (Corrected — not Git-tracked)  
**Evidence:** `.gitignore:56` (`.env`), line 85 (`.env.production`). `git ls-files` confirms `.env` not tracked.  
**Current implementation:** `.env` exists locally with `DATABASE_URL`, `REDIS_URL`, `CLOUDINARY_API_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_PAT`. Not committed to Git.  
**Potential impact:** Local exposure if `.env` is accidentally copied/shared; secrets in shell history.  
**Affected users:** Platform operators (credential leakage risk).  
**Recommended remediation:** Continue gitignoring. Inject secrets via platform env vars at deploy (Render/Railway). Rotate any secrets that may have been in shell history.  
**Complexity:** XS  
**Regression tests:** N/A (ops).

#### P3-002: Social placeholder icons (TW, LI) render as disabled on homepage footer

**Confidence:** HIGH (Confirmed)  
**Evidence:** `artifacts/auction-platform/src/lib/public-site-links.ts:106` (`SITE_SOCIAL_PLACEHOLDERS = ["TW", "LI"]`), `arena-events-cta-footer.tsx:344-354` (renders disabled placeholder spans).  
**Current implementation:** Footer social row shows Instagram, Facebook, YouTube (live) and X, LinkedIn (placeholders, opacity-50, aria-disabled).  
**Potential impact:** Minimal — cosmetic only.  
**Affected users:** Visitors (minor UX).  
**Recommended remediation:** Remove placeholders or replace with live links when accounts exist.  
**Complexity:** XS  
**Regression tests:** N/A.

#### P3-003: Design token documentation incomplete for homepage surfaces

**Confidence:** MEDIUM (Source-observed)  
**Evidence:** `artifacts/auction-platform/src/index.css:142-149` (broadcast tokens `--stage`, `--panel`, etc.), `arena-hero.tsx` uses hardcoded `bg-[#0B1224]` and `text-[#F5B82E]` rather than CSS variables in some places.  
**Current implementation:** Mixed use of CSS variables and hardcoded HEX classes in homepage components.  
**Potential impact:** Inconsistent theming if brand colors change; harder to dark/light mode.  
**Affected users:** Engineers (maintainability), visitors (visual consistency long-term).  
**Recommended remediation:** Migrate hardcoded HEX classes in homepage to CSS variable tokens. Document token usage.  
**Complexity:** M  
**Regression tests:** Visual regression on homepage sections.

#### P3-004: No visible test coverage metrics; coverage not measurable

**Confidence:** HIGH (Confirmed)  
**Evidence:** No `coverage/` directory in gitignore-relevant config; no `vitest.config.ts` coverage thresholds; no CI coverage gate found in `.github/`.  
**Current implementation:** Tests exist but coverage not enforced.  
**Potential impact:** Unknown untested code paths; regressions possible.  
**Affected users:** Platform reliability.  
**Recommended remediation:** Add coverage thresholds to vitest configs; add coverage gate in CI.  
**Complexity:** M  
**Regression tests:** Coverage gate passes.

---

## 3. Remediation Roadmap

### Stage 0 — Immediate Security Stabilization

**Scope:** P0-001 (`/api/upload*` auth), P1-004 (upload rate limit).  
**Files affected:**
- `artifacts/api-server/src/routes/upload.ts`
- `artifacts/api-server/src/lib/rate-limiters.ts` (add `uploadLimiter`)
- `artifacts/api-server/src/middleware/jwt-auth.ts` (existing, reuse)
- `artifacts/api-server/src/middleware/require-admin.ts` (existing, reuse) or `require-organizer.ts`

**Prerequisites:** None.  
**Implementation sequence:**
1. Add `uploadLimiter` to `rate-limiters.ts` (e.g., 30 req/15min per IP; 200 for master admins).
2. Import `jwtAuthMiddleware` and `requireAdmin` into `upload.ts`.
3. Apply `jwtAuthMiddleware` → `requireAdmin` before multer on all upload routes (`/upload`, `/upload/image`, `/upload/media`, `/upload/audio`).
4. Reject SVG unless sanitized (or add content-disposition: attachment).
5. Verify `globalLimiter` still applies as secondary protection.

**Risks:** Existing frontend upload flows without auth tokens break.  
**Verification criteria:** Unauthenticated POST to `/api/upload` returns 401; authenticated admin succeeds; rate limit triggers; SVG rejected.  
**Acceptance criteria:** No unauthenticated upload possible; upload-specific rate limiter active.

---

### Stage 1 — Authentication and Authorization

**Scope:** P1-001 (analytics user auth), P1-002 (identity migration strategy), P1-003 (Verified text).  
**Files affected:**
- `artifacts/api-server/src/routes/analytics.ts`
- `artifacts/api-server/src/middleware/require-organizer.ts` (existing, reuse)
- `artifacts/auction-platform/src/components/home/video-modal.tsx`
- `lib/db/src/schema/member-identity-links.ts` (existing, for linking)

**Prerequisites:** Stage 0 complete.  
**Implementation sequence:**
1. Add `jwtAuthMiddleware` + organizer-ownership check to analytics routes (`requireTournamentOrganizer` pattern).
2. Replace "Verified BidWar Broadcast Production" text in `video-modal.tsx` with neutral branding.
3. Document identity migration strategy (do not execute): link `organizers.id` → `members.id` via `member-identity-links`; route new auth through members system.
4. Audit other public routes for missing user auth (spot-check `branding.ts`, `clients.ts`, `health.ts`).

**Risks:** Public analytics embeds break; organizer session migration complexity.  
**Verification criteria:** Unauthenticated analytics returns 401; organizer of tournament gets data; non-owner returns 403; no "Verified" text on homepage.  
**Acceptance criteria:** Analytics require authenticated organizer; homepage design-system compliant.

---

### Stage 2 — Database Architecture Governance

**Scope:** P2-001 (schema path consolidation).  
**Files affected:**
- `lib/db/src/index.ts` (System C deprecation)
- `lib/db/src/ensure-schema.ts` (System D confirmation)
- `lib/db/drizzle.config.ts` (Drizzle Kit, dev-only)
- `lib/db/migrations/*.sql` (52 files, canonical)

**Prerequisites:** Stage 1 complete.  
**Implementation sequence:**
1. Document canonical path: versioned migrations + `ensure-schema` governance.
2. Add boot-time warning if `ENABLE_SYSTEM_C_DDL=true` in production.
3. Deprecate System C code (mark clearly, do not remove to avoid breaking existing deployments that rely on it).
4. Ensure `ensureCoreSchema` runs before HTTP listen (already implemented at `index.ts`).

**Risks:** Deprecating System C could break deployments that depend on it.  
**Verification criteria:** Boot succeeds with default env; warning emitted if System C enabled.  
**Acceptance criteria:** Single documented schema path; System C gated off by default.

---

### Stage 3 — Frontend and Homepage Quality

**Scope:** P2-002 (fonts), P2-004 (class naming), P2-005 (SSR fallback monitoring), P3-002 (social placeholders), P3-003 (design tokens).  
**Files affected:**
- `artifacts/auction-platform/index.html` (font preconnect)
- `artifacts/auction-platform/src/pages/lovable-home.tsx` (class unification)
- `artifacts/auction-platform/src/components/home/video-modal.tsx` (P1-003, already Stage 1)
- `artifacts/auction-platform/src/index.css` (token migration)
- `artifacts/auction-platform/src/components/home/arena-events-cta-footer.tsx` (social placeholders)

**Prerequisites:** Stage 2 complete.  
**Implementation sequence:**
1. Unify homepage root class to `lovable-home`; update scoped CSS.
2. Migrate hardcoded HEX classes in homepage to CSS variable tokens.
3. Replace social placeholders (TW, LI) or remove.
4. Self-host Google Fonts or confirm `font-display: swap` suffices.
5. Add monitoring for `X-BidWar-SSR: fallback` responses.

**Risks:** Visual regressions on homepage; token migration missed selectors.  
**Verification criteria:** Snapshot tests pass; visual regression baseline updated; no console errors.  
**Acceptance criteria:** Homepage renders consistently; class naming unified; SSR failure monitored.

---

### Stage 4 — Testing and Quality Engineering

**Scope:** P2-003 (homepage tests + E2E), P3-004 (coverage thresholds).  
**Files affected:**
- `artifacts/auction-platform/vitest.config.ts`
- `artifacts/auction-platform/src/pages/__tests__/` (new homepage tests)
- `artifacts/api-server/src/__tests__/` (existing, expand)
- CI configuration (`.github/`)

**Prerequisites:** Stage 3 complete.  
**Implementation sequence:**
1. Add vitest component tests for `lovable-home.tsx`, `ArenaHeader`, `ArenaHero`, `ArenaFooter`.
2. Add E2E smoke test (Playwright) for homepage load and CTA navigation.
3. Add coverage thresholds to vitest configs.
4. Add coverage gate in CI.

**Risks:** Test maintenance overhead; E2E flakiness.  
**Verification criteria:** New tests pass; coverage gate enforced; E2E smoke test green.  
**Acceptance criteria:** Homepage has component tests; E2E smoke test covers critical path; coverage threshold enforced.

---

## 4. Implementation Dependencies

| Dependency | Blocks | Notes |
|------------|--------|-------|
| Stage 0 (upload auth) | Stage 1 | Security foundation |
| Stage 1 (analytics auth) | Stage 2 | Auth patterns established |
| Stage 2 (schema governance) | Stage 3 | Stable backend |
| Stage 3 (frontend quality) | Stage 4 | Stable UI for tests |
| Existing `jwtAuthMiddleware` | Stage 0, 1 | Reuse, do not create new auth |
| Existing `require-organizer.ts` | Stage 1 | Reuse for organizer checks |
| Existing rate-limiters | Stage 0 | Reuse pattern for `uploadLimiter` |

---

## 5. Acceptance Criteria (Aggregate)

- [ ] No unauthenticated request can POST to `/api/upload*`
- [ ] Upload-specific rate limiter active and enforced
- [ ] Analytics routes return 401 to unauthenticated requests
- [ ] Analytics routes return 403 to non-organizer authenticated requests
- [ ] No "Verified" text on public homepage
- [ ] Homepage root class unified to `lovable-home`
- [ ] Homepage component tests exist and pass
- [ ] E2E smoke test for homepage load passes
- [ ] Coverage threshold enforced in CI
- [ ] System C DDL remains gated off by default
- [ ] No `.env` secrets committed to Git

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/BIDWAR_REMEDIATION_MASTER_PLAN.md`
- **Total Findings:** 19 (1 P0, 4 P1, 6 P2, 4 P3)
- **Read-Only:** Confirmed — no project files modified
- **Next Report:** `BIDWAR_SECURITY_IMPACT_ASSESSMENT.md`
