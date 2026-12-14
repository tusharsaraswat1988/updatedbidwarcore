# BIDWAR — STAGE 0: IMPLEMENTATION APPROVAL V3

**Status:** Read-only planning (revision 3 — final security design review)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Path:** `audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_IMPLEMENTATION_APPROVAL_V3.md`  
**Restrictions:** No project files modified. No implementation performed. No deployment.

---

## 1. Pre-Implementation Approval Gates

All items must be verified before Stage 0 implementation begins.

### A. Source Code Verification (CONFIRMED)

| # | Check | Evidence | Status |
|---|-------|----------|--------|
| A1 | `/api/upload*` routes exist and lack auth | `routes/upload.ts:125,168,224` | CONFIRMED |
| A2 | `jwtAuthMiddleware` is globally applied but non-blocking | `middleware/jwt-auth.ts:31-119`, `app.ts:241` | CONFIRMED |
| A3 | `isAccountOrAdmin` is a predicate (sync, boolean), not Express middleware | `middleware/require-organizer.ts:121-129` | CONFIRMED |
| A4 | `require-organizer.ts` has `isLockedOrganizerAccount` and `isPhoneIncompleteOrganizer` helpers | `middleware/require-organizer.ts:7-14` | CONFIRMED |
| A5 | `globalLimiter` (2500/15min) applies to upload routes | `app.ts:249`, `rate-limiters.ts:20-30,48-59` | CONFIRMED |
| A6 | No `uploadLimiter` exists in rate-limiters.ts | `rate-limiters.ts` (13 limiters, none for upload) | CONFIRMED |
| A7 | `ALLOWED_IMAGE_TYPES` includes `image/svg+xml` | `upload.ts:16-24` | CONFIRMED |
| A8 | No file signature/magic bytes validation exists | `upload.ts`, `multer-disk-storage.ts` | CONFIRMED |
| A9 | `getCloudinary()` returns null if unconfigured (fail-safe) | `cloudinary-media-service.ts:19-25` | CONFIRMED |
| A10 | Cookie settings: httpOnly=true, sameSite=lax, secure=isProduction | `auth-cookie-options.ts:95-106` | CONFIRMED |
| A11 | No general API CSRF protection (OAuth only) | `app.ts`, `auth.ts:2447-2488` | CONFIRMED |
| A12 | CORS configured with `credentials: true` and `corsOriginDelegate` | `app.ts:211-216`, `runtime-env.ts:575-584` | CONFIRMED |

### B. Frontend Call Site Trace (CONFIRMED)

| # | Call Site | File | Line | Credentials | Post-Auth Status |
|---|-----------|------|------|-------------|------------------|
| B1 | `uploadImageFile()` definition | `lib/cloudinary-upload.ts` | 27 | NO | Will break — add `credentials: "include"` |
| B2 | `uploadMediaFile()` definition | `lib/cloudinary-upload.ts` | 37 | NO | Will break — add `credentials: "include"` |
| B3 | Sponsor logo upload (cricket settings) | `pages/cricket/settings.tsx` | 472 | YES | Will work |
| B4 | Sponsor logo upload (tournament settings) | `pages/tournament-settings.tsx` | 439 | NO | Will break — add `credentials: "include"` |
| B5 | Audio upload (tournament settings) | `pages/tournament-settings.tsx` | 490 | YES | Will work |
| B6 | Badminton branding upload | `pages/badminton/branding.tsx` | 368 | NO | Will break — add `credentials: "include"` |
| B7 | Admin branding upload | `pages/admin-branding.tsx` | 181-182 | YES | Will work |
| B8 | Admin branding assets upload | `components/admin/admin-branding-assets.tsx` | 323 | YES | Will work |
| B9 | Admin page upload | `pages/admin.tsx` | 3187 | YES | Will work |
| B10 | Default audio panel upload | `components/admin/default-audio-panel.tsx` | 50 | YES | Will work |
| B11 | Venue music upload | `components/badminton/venue-music-settings-panel.tsx` | 180-184 | YES | Will work |
| B12 | `uploadImageFile()` caller (BPL editions) | `pages/admin-bpl-editions.tsx` | 235 | Via lib (NO) | Will work after lib fix |
| B13 | `uploadImageFile()` caller (clients panel) | `components/admin/clients-panel.tsx` | 138 | Via lib (NO) | Will work after lib fix |
| B14 | `uploadImageFile()` caller (image editor) | `components/image-editor-dialog.tsx` | 265 | Via lib (NO) | Will work after lib fix |
| B15 | `uploadImageFile()` caller (screenshot upload) | `components/registration-payment/compact-screenshot-upload.tsx` | 35 | Via lib (NO) | Will work after lib fix |

**Total: 15 call sites** (7 with credentials, 8 without)

### C. Unresolved Questions (Must Be Answered Before Implementation)

| # | Question | Impact | Resolution Needed |
|---|----------|--------|-------------------|
| C1 | Are there external integrations (mobile app, third-party) calling `/api/upload` without auth? | Could break external clients | Survey all API consumers |
| C2 | Is `image-editor-dialog.tsx` only reachable within authenticated organizer/admin contexts? | Could break public-facing uploads | Verify page routing/auth guards |
| C3 | Is `compact-screenshot-upload.tsx` only reachable within authenticated contexts? | Could break public-facing uploads | Verify page routing/auth guards |
| C4 | Is SVG upload required by any legitimate workflow? | Determines reject vs. keep | Confirm with product team |
| C5 | Expected upload volume per organizer per 15 min? | Determines rate limit thresholds | Consult with operations |
| C6 | Should `uploadLimiter` key by account ID or IP for authenticated users? | Shared-IP false positives | Decide key strategy (account ID recommended) |

---

## 2. Implementation Readiness Checklist

### Code Changes Required (5 files)

| # | File | Change | Status |
|---|------|--------|--------|
| C1 | `artifacts/api-server/src/lib/rate-limiters.ts` | Add `uploadLimiter` with account-tiered limits | NOT DONE (planning only) |
| C2 | `artifacts/api-server/src/routes/upload.ts` | Add imports, `requireAccountOrAdmin` wrapper, rate limiter, auth, SVG removal, signature validation, Origin validation, logging | NOT DONE (planning only) |
| C3 | `artifacts/auction-platform/src/lib/cloudinary-upload.ts` | Add `credentials: "include"` to `uploadImageFile` (line 27) and `uploadMediaFile` (line 37) | NOT DONE (planning only) |
| C4 | `artifacts/auction-platform/src/pages/tournament-settings.tsx` | Add `credentials: "include"` to line 439 | NOT DONE (planning only) |
| C5 | `artifacts/auction-platform/src/pages/badminton/branding.tsx` | Add `credentials: "include"` to line 368 | NOT DONE (planning only) |

**All 5 files must be changed together** — frontend credentials and backend auth are coupled.

### Middleware Ordering (Verified Correct)

| Order | Component | File | Purpose |
|-------|-----------|------|---------|
| 1 | `uploadLimiter` | Rate limit before parsing (DoS prevention) |
| 2 | `requireAccountOrAdmin` | Auth + authz (401/403) before multer |
| 3 | Origin validation (CSRF) | Origin header check before multer |
| 4 | Multer (`imageUpload`/`mediaUpload`/`audioUpload`) | File type + size validation |
| 5 | File signature validation | Magic bytes check (after parsing, before Cloudinary) |
| 6 | Cloudinary upload | Stream to Cloudinary |

### 401 vs 403 Handling (Verified)

| Condition | Status Code | Reason |
|-----------|-------------|--------|
| No `bidwar_auth` cookie | 401 | No authentication |
| Invalid/expired JWT | 401 | Authentication failed |
| Valid JWT but `req.jwtUser === {}` (no claims) | 401 | No usable identity |
| Valid JWT but `isAccountOrAdmin` returns false (locked account) | 403 | Account restricted |
| Valid JWT but `isAccountOrAdmin` returns false (incomplete phone) | 403 | Account restricted |
| Valid JWT but Origin header mismatch | 403 | CSRF protection |
| Valid JWT, `isAccountOrAdmin` returns true, Origin matches | 200 (proceed) | Authorized |

---

## 3. Regression Test Checklist (Planned, Not Executed)

| Test ID | Description | Expected Result | Status |
|---------|-------------|-----------------|--------|
| RT-001 | `POST /api/upload` with no cookie | 401 Unauthorized | Not executed |
| RT-002 | `POST /api/upload` with valid organizer cookie | 200 + upload URL | Not executed |
| RT-003 | `POST /api/upload` with locked organizer cookie | 403 Forbidden | Not executed |
| RT-004 | `POST /api/upload` with incomplete phone cookie | 403 Forbidden | Not executed |
| RT-005 | `POST /api/upload` with SVG file | 400 Bad Request | Not executed |
| RT-006 | `POST /api/upload` with file > 5MB | 413 Payload Too Large | Not executed |
| RT-007 | `POST /api/upload` with renamed `.exe` as `.jpg` | 400 Bad Request (signature mismatch) | Not executed |
| RT-008 | `POST /api/upload/media` with no cookie | 401 Unauthorized | Not executed |
| RT-009 | `POST /api/upload/audio` with valid organizer cookie | 200 + upload URL | Not executed |
| RT-010 | Upload rate limiting (account-based) | 429 after limit | Not executed |
| RT-011 | Upload rate limiting (IP-based, unauthenticated) | 429 after limit | Not executed |
| RT-012 | Cloudinary not configured | 503 Service Unavailable | Not executed |
| RT-013 | Frontend `uploadImageFile()` with credentials | 200 (organizer logged in) | Not executed |
| RT-014 | Cross-tournament upload (organizer A uploads, URL saved to Tournament B) | Should succeed at upload layer (ownership enforced at save layer) | Not executed |
| RT-015 | CSRF: upload request with forged Origin header | 403 Forbidden | Not executed |
| RT-016 | CSRF: upload request without Origin header | 403 Forbidden | Not executed |

**Status:** All tests are **planned, not executed** (read-only restriction).

---

## 4. Rollback Checklist (Never Re-enable Public Uploads)

| # | Rollback Option | When to Use | Files to Revert |
|---|-----------------|-------------|-----------------|
| R1 | Full rollback | Critical regression affecting legitimate workflows | All 5 files (C1-C5) |
| R2 | Keep auth, remove rate limiting | Rate limiting causes bulk upload failures | `rate-limiters.ts` only |
| R3 | Keep auth + rate limiting, remove signature validation | Signature validation causes false positives | `routes/upload.ts` signature validation only |
| R4 | Keep auth + rate limiting + signature validation, remove Origin validation | Origin validation causes false positives | `routes/upload.ts` Origin check only |
| R5 | Feature flag | Gate auth behind `ENABLE_UPLOAD_AUTH=true` env var | `routes/upload.ts` (add env check) |

**NEVER:** Re-enable unrestricted public uploads (`/api/upload*` without auth) as a rollback strategy. This would reintroduce the P0 vulnerability (SG-001).

---

## 5. Approval Sign-Off (Template)

| Role | Name | Signature | Date | Status |
|------|------|-----------|------|--------|
| Security Engineer | — | — | — | Pending |
| Platform Architect | — | — | — | Pending |
| Frontend Lead | — | — | — | Pending |
| DevOps Lead | — | — | — | Pending |
| Product Owner | — | — | — | Pending |

**All roles must sign off before implementation.**

---

## 6. Known Limitations and Unverified Items

| # | Limitation | Impact |
|---|-----------|--------|
| L1 | Browser verification not completed — dev server not running (port 24755 not listening) | Homepage visual baseline not captured |
| L2 | `image-editor-dialog.tsx` and `compact-screenshot-upload.tsx` auth context uncertain | Potential frontend breakage if used in unauthenticated contexts |
| L3 | External API consumers (mobile app, third-party) not surveyed | Potential external breakage |
| L4 | File signature validation not implemented/tested | May have false positives on valid files |
| L5 | Rate limit thresholds not validated against production upload patterns | May be too restrictive or too permissive |
| L6 | Origin validation not tested against actual frontend `Origin` headers | May block legitimate cross-origin requests |

---

## 7. Final Approval Decision

**APPROVED FOR IMPLEMENTATION PLANNING** (not for implementation yet)

The Stage 0 remediation plan is technically sound and source-verified. The following must be resolved before implementation:

1. All unresolved questions (C1-C6) answered
2. Frontend auth context verified for `image-editor-dialog.tsx` and `compact-screenshot-upload.tsx`
3. All 5 file changes reviewed and approved by Security Engineer and Platform Architect
4. Regression test cases (RT-001 through RT-016) approved by QA

**Do not implement until all approval gates are satisfied.**

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/stage-0/revision-3/BIDWAR_STAGE_0_IMPLEMENTATION_APPROVAL_V3.md`
- **Security Gaps Addressed:** 8 (1 P0, 4 P1, 3 P2) — SG-009 removed as duplicate of SG-002
- **Implementation Files:** 5
- **Regression Tests:** 16 planned
- **Read-Only:** Confirmed — no project files modified
- **Browser Verification:** NOT COMPLETED — dev server not running

---

## Git Status Confirmation

```
?? audit-evidence/remediation/stage-0/
```

Only the new `audit-evidence/remediation/stage-0/` directory is untracked. No existing project files were modified.

**Read-Only Compliance:** Confirmed — no project files modified, no database operations, no deployment, no package installation.
