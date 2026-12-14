# BIDWAR — REGRESSION TEST STRATEGY

**Status:** Test strategy planning (read-only audit output)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Directory:** `audit-evidence/remediation/`  
**Restrictions:** READ-ONLY. No tests created or run. No project files modified.

---

## 1. Existing Testing Infrastructure (Source-Verified)

### API Tests
- **Framework:** vitest
- **Config:** `artifacts/api-server/vitest.config.ts`
- **Location:** `artifacts/api-server/src/__tests__/`
- **Count:** ~60 vitest test files
- **Coverage areas:** tournament lifecycle, organizer authorization, auction operator, scoring, admin pages, workbook, venue architecture, concurrency locks
- **Sample files:** `tournament-management.test.ts`, `auction-operator.test.ts` (inferred from listing), `scoring-login-ux.test.ts` (frontend, see below)

### Frontend Tests (auction-platform)
- **Framework:** vitest
- **Config:** `artifacts/auction-platform/vitest.config.ts`
- **Location:** `artifacts/auction-platform/src/pages/__tests__/`
- **Count:** ~25 vitest test files
- **Coverage areas:** tournament-home, organizer-portal, auction-operator, scoring-login, admin pages, cricket teams, pre-auction, post-mortem, operator, re-auction, team-planning, tournament-settings, players-field, public-auction-display
- **Notable gap:** NO test for `lovable-home.tsx` (homepage) or any `arena-*` homepage components

### E2E Tests
- **Framework:** None found
- **Evidence:** No Playwright, Cypress, or WebdriverIO config in repository root or workspace packages
- **Gap:** No E2E test coverage for any user journey

### Coverage
- **Coverage thresholds:** None configured in vitest configs
- **Coverage directory:** `coverage/` is in `.gitignore` (line 34), but no coverage gate in CI
- **CI/CD:** `.github/` directory exists; no coverage gate confirmed

### Test Commands
- API: `vitest run` via `artifacts/api-server/vitest.config.ts`
- Frontend: `pnpm test` → `vitest run --config vitest.config.ts` (from `auction-platform/package.json:13`)
- Typecheck: `tsc --build --noEmit` (root `package.json:14`)

---

## 2. Missing Test Coverage (Gap Analysis)

| Area | Existing Coverage | Gap | Priority |
|------|------------------|-----|----------|
| API auth (JWT) | Partial — organizer routes tested | Missing: upload route auth test | P0 |
| API `/api/upload*` | None | Missing entirely | P0 |
| API `/api/analytics/*` | None | Missing user-auth test | P1 |
| API `/api/contact` | None | Missing rate-limit + validation test | P1 |
| Homepage (`lovable-home.tsx`) | None | Missing entirely | P2 |
| Arena components (`ArenaHeader`, etc.) | None | Missing entirely | P2 |
| SSR + hydration | None | Missing | P2 |
| E2E (homepage load, CTA) | None | Missing entirely | P2 |
| Coverage thresholds | None | Not configured | P2 |
| Database migrations | None | Missing migration test | P2 |
| Identity migration | None | Not applicable (planning) | P1 |

---

## 3. Proposed Test Cases

### 3.1 Authentication Tests (API)

| Test ID | Description | File | Expected Result |
|---------|-------------|------|-----------------|
| AUTH-001 | `POST /api/upload` with no cookie returns 401 | New test in `routes/__tests__/upload.test.ts` | 401 Unauthorized |
| AUTH-002 | `POST /api/upload` with valid organizer cookie succeeds | New test | 200 + upload URL |
| AUTH-003 | `POST /api/upload` with non-admin organizer cookie returns 403 | New test | 403 Forbidden |
| AUTH-004 | `GET /api/tournaments/:id/analytics/summary` with no cookie returns 401 | New test in `routes/__tests__/analytics.test.ts` | 401 Unauthorized |
| AUTH-005 | `GET /api/tournaments/:id/analytics/summary` with non-owner organizer returns 403 | New test | 403 Forbidden |
| AUTH-006 | `GET /api/tournaments/:id/analytics/summary` with owner organizer returns data | New test | 200 + analytics JSON |
| AUTH-007 | `POST /api/contact` without auth succeeds (public form) | Existing or new test | 201 + referenceId |
| AUTH-008 | `POST /api/contact` rate-limited after 8 submits/15min | New test | 429 Too Many Requests |

### 3.2 Authorization Tests (API)

| Test ID | Description | File | Expected Result |
|---------|-------------|------|-----------------|
| AUTHZ-001 | `jwtAuthMiddleware` sets `req.jwtUser = {}` on missing token (non-blocking) | `middleware/__tests__/jwt-auth.test.ts` | `req.jwtUser` empty object, `next()` called |
| AUTHZ-002 | `requireAuctionModule` returns 404 when tournament not found | `middleware/__tests__/require-module.test.ts` | 404 + TOURNAMENT_NOT_FOUND |
| AUTHZ-003 | `requireAuctionModule` returns 403 when auction disabled | `middleware/__tests__/require-module.test.ts` | 403 + AUCTION_DISABLED |
| AUTHZ-004 | `requireAuctionModule` returns true when auction enabled | `middleware/__tests__/require-module.test.ts` | true |

### 3.3 Upload Security Tests (API)

| Test ID | Description | File | Expected Result |
|---------|-------------|------|-----------------|
| UPLOAD-001 | SVG upload rejected or sanitized | `routes/__tests__/upload.test.ts` | 400 or sanitized output |
| UPLOAD-001b | File exceeding 5MB image limit returns 413 | `routes/__tests__/upload.test.ts` | 413 |
| UPLOAD-002 | Upload rate limiter triggers after N requests | `routes/__tests__/upload.test.ts` | 429 |
| UPLOAD-003 | Authenticated master admin has higher upload limit | `routes/__tests__/upload.test.ts` | Higher limit than regular user |

### 3.4 Homepage Component Tests (Frontend)

| Test ID | Description | File | Expected Result |
|---------|-------------|------|-----------------|
| HOME-001 | `lovable-home` renders all 10 sections | `src/pages/__tests__/lovable-home.test.ts` | All section headings present |
| HOME-002 | Header contains brand mark, nav links, auth CTA | `src/pages/__tests__/arena-header.test.ts` | All nav elements present |
| HOME-003 | Hero headline contains "Every Sport. Every Bid. Every Moment." | `src/pages/__tests__/arena-hero.test.ts` | Text present |
| HOME-004 | Footer contains 4 columns + legal links | `src/pages/__tests__/arena-footer.test.ts` | All columns present |
| HOME-005 | No "Verified" text on homepage | `src/pages/__tests__/lovable-home.test.ts` | "Verified" not found |
| HOME-006 | Root element class includes `lovable-home` | `src/pages/__tests__/lovable-home.test.ts` | Class present |

### 3.5 SSR + Hydration Tests

| Test ID | Description | File | Expected Result |
|---------|-------------|------|-----------------|
| SSR-001 | SSR returns `X-BidWar-SSR: rendered` header | `lib/__tests__/homepage-ssr.test.ts` | Header present |
| SSR-002 | SSR failure returns `X-BidWar-SSR: fallback` | `lib/__tests__/homepage-ssr.test.ts` | Fallback header + SPA shell |
| SSR-003 | Hydration succeeds when SSR payload present | `src/main.tsx` integration test | `hydrateRoot` called |

### 3.6 E2E Smoke Tests (Proposed — Playwright)

| Test ID | Description | Expected Result |
|---------|-------------|-----------------|
| E2E-001 | Homepage loads at `http://localhost:24755/` | Page title correct, zero console errors |
| E2E-002 | "Create a Free Tournament" CTA navigates to `/organizer?tab=signup` | URL changes |
| E2E-003 | Header navigation links render without errors | All links respond |
| E2E-004 | Images load (hero, partners) | No 404s in network |

### 3.7 Database Migration Tests

| Test ID | Description | File | Expected Result |
|---------|-------------|------|-----------------|
| MIG-001 | Migration chain applies cleanly on copy of production schema | `scripts/__tests__/migration.test.ts` | All 52 migrations apply |
| MIG-002 | `ensureCoreSchema` completes before HTTP listen | `lib/__tests__/ensure-schema.test.ts` | Boot succeeds |
| MIG-003 | System C DDL is gated off by default | `lib/__tests__/system-c.test.ts` | `ENABLE_SYSTEM_C_DDL !== "true"` → no DDL executed |

### 3.8 Coverage Thresholds (Proposed)

| Threshold | Value | Config File |
|-----------|-------|-------------|
| API routes coverage | 80% | `artifacts/api-server/vitest.config.ts` |
| Frontend components coverage | 70% | `artifacts/auction-platform/vitest.config.ts` |
| Critical paths (auth, upload, analytics) | 100% | Both configs |

---

## 4. Release Verification Criteria

Before any production deploy, the following must pass:

| Category | Criterion | Status |
|----------|-----------|--------|
| Security | Unauthenticated `/api/upload` returns 401 | To be implemented |
| Security | Authenticated organizer can upload | To be implemented |
| Security | Analytics routes require organizer auth | To be implemented |
| Functionality | Homepage loads with zero console errors | Verified (audit) |
| Functionality | All 10 homepage sections render | Verified (audit) |
| Reliability | API vitest suite passes | Existing |
| Reliability | Frontend vitest suite passes | Existing |
| Type safety | `tsc --build --noEmit` passes | Existing |
| Coverage | Coverage thresholds met | To be configured |
| E2E | Homepage smoke test passes | To be implemented |

---

## 5. Test Execution Commands (Read-Only Reference)

These commands are documented for reference only. Do not run destructive tests or alter test data.

```bash
# API tests
cd artifacts/api-server && pnpm vitest run

# Frontend tests
cd artifacts/auction-platform && pnpm test

# Typecheck (root)
pnpm run typecheck

# Lint / boundary check
pnpm run lint
```

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/BIDWAR_REGRESSION_TEST_STRATEGY.md`
- **Existing Test Files:** ~60 API + ~25 frontend vitest files
- **E2E Framework:** None found
- **Coverage Thresholds:** None configured
- **Read-Only:** Confirmed — no tests created, no project files modified
- **Next Report:** `BIDWAR_REMEDIATION_EXECUTIVE_SUMMARY.md`
