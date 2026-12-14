# BIDWAR — ARCHITECTURE IMPROVEMENT ROADMAP

**Status:** Architecture improvement planning (read-only audit output)  
**Date:** Mon Dec 14 2026  
**Project Root:** `C:\Users\win 10\updatedbidwarcore`  
**Output Directory:** `audit-evidence/remediation/`  
**Source Architecture Documents:** `BIDWAR_CURRENT_ARCHITECTURE.md`, `ARCHITECTURE_MAP.md`, `.agents/skills/bidwar_architecture_skill/SKILL.md`  
**Restrictions:** READ-ONLY. No project files modified. No implementation performed.

---

## 1. Identity Architecture

### Current State (Source-Verified)

Three parallel identity systems coexist:

| System | Schema File | Auth Method | Session Storage | Used By |
|--------|------------|-------------|-----------------|---------|
| Organizers (legacy) | `lib/db/src/schema/organizers.ts` | Email/password, Google OAuth | `bidwar_auth` JWT cookie (stateless) | Tournament ownership, organizer routes |
| Members (new canonical) | `lib/db/src/schema/members.ts` | Multi-provider (password, google, phone_otp, apple) | `member_sessions` table | Not yet primary auth |
| Scorer accounts (legacy) | `lib/db/src/schema/scorer_accounts.ts` | Mobile + 4-digit PIN | `scorer_sessions` table | Scoring routes |

**Key schema evidence:**
- `lib/db/src/schema/organizers.ts:5-33` — `organizersTable` with `id` (serial), `name`, `email`, `mobile`, `passwordHash`, `googleId`, `licenseStatus`.
- `lib/db/src/schema/members.ts:22-71` — `membersTable` with `id` (text, `mem_<32hex>`), `displayName`, `primaryMobile`, `primaryEmail`, `accountStatus`.
- `lib/db/src/schema/member-roles.ts` — extensible roles with scope (`global|tournament|team|match`).
- `lib/db/src/schema/member-auth-identities.ts` — multi-provider auth identities per member.
- `lib/db/src/schema/tournament-participations.ts` — member↔tournament↔role mapping.
- `lib/db/src/schema/member-identity-links.ts` — exists for linking identities.
- `lib/db/src/schema/scorer_accounts.ts` — scorer identity (separate from members).
- `artifacts/api-server/src/middleware/jwt-auth.ts:31-119` — reads `bidwar_auth` cookie → organizer claims; non-blocking.

### Identity Problems (Confirmed)

1. **Duplicate identity risk:** A single person acting as organizer AND scorer has two disconnected records (one in `organizers`, one in `scorer_accounts`). The `members` system exists but is not yet the primary auth path.

2. **Authorization inconsistency:** Organizer routes check `organizers.organizerAccountId` claim in JWT. Scorer routes check `scorer_sessions` table. Member-based routes (future) would check `members`. No unified authorization primitive.

3. **Tournament ownership boundary:** `tournaments.organizerId` references `organizers.id`. If a member is migrated to the new system, tournament ownership references would need updating.

4. **No single source of truth:** `BIDWAR_CURRENT_ARCHITECTURE.md` §4 (Identity and Member Architecture) documents this as "Dual Identity System — Both co-existing... Both active in production."

### Recommended Migration Strategy (Planning Only — Do Not Execute)

**Phase A — Link identities:**
1. Populate `member-identity-links` table linking `organizers.id` → `members.id` where email/mobile match.
2. Add `memberId` column to `organizers` table (nullable, for gradual migration).
3. Verify no duplicate `members` records for the same organizer.

**Phase B — Route new auth through members:**
1. New organizer registration creates both `organizers` (for backward compat) and `members` record.
2. `jwtAuthMiddleware` extended to optionally validate `member_sessions` in addition to organizer JWT.
3. New features use `member-roles` for authorization instead of `organizers` claims.

**Phase C — Deprecate legacy auth (long-term):**
1. Scorer sessions linked to `members` via `member-roles` (role=scorer).
2. Organizer JWT claims derived from `members` record.
3. Remove direct `organizers` password auth in favor of `member-auth-identities`.

**Dependencies:** Requires coordinated frontend/backend changes. Must not break existing organizer sessions. **Not executed in this plan.**

---

## 2. Database Architecture Governance

### Current Schema Management (Source-Verified)

Four paths were claimed; validation confirmed three active, one retired:

| Path | File | Active at Boot? | Status |
|------|------|-----------------|--------|
| Drizzle Kit push | `lib/db/drizzle.config.ts` | No (CLI dev tool) | Active for `pnpm db:push:prod` |
| SQL migrations | `lib/db/migrations/*.sql` (52 files) | Yes | Canonical, versioned |
| Runtime DDL (System C) | `lib/db/src/index.ts:93-1151` | No (gated, frozen) | Retired; `ENABLE_SYSTEM_C_DDL=true` required |
| ensure-schema (System D) | `lib/db/src/ensure-schema.ts:37-50` | Yes | Active boot orchestration |

**Boot sequence (confirmed):**
1. `lib/db/src/index.ts:45-54` — creates `pg.Pool` and `drizzle` instance on module import.
2. `lib/db/src/index.ts:66-70` — Neon keep-alive ping every 4 minutes.
3. `lib/db/src/index.ts:83-1151` — System C runtime DDL, gated behind `ENABLE_SYSTEM_C_DDL === "true"` (default OFF).
4. `lib/db/src/ensure-schema.ts:37-50` — `ensureCoreSchema(pool)` runs before HTTP server listen:
   - Resolves environment + database URL
   - Runs versioned migrations via `runVersionedMigrations(client)` (line 86)
   - Optional legacy bootstrap DDL if `autoHeal && (forceLegacyBootstrap || alreadyAppliedCount === 0)` (line 108)
   - Schema governance introspection via `runSchemaGovernance` (line 125)

**Database identity / guardrails:**
- `lib/db/src/schema-governance/database-identity.ts` — `assertEnvironmentDatabaseIsolation()`, `classifyDatabaseRole()`, `gateAutoHealForDatabase()` — prevents production auto-heal.
- `lib/db/src/schema-governance/timeouts.ts` — `resolveSchemaBootTimeoutMs()`, `withTimeout()` — boot timeout guardrails.

### Database Problems (Confirmed)

1. **Schema path confusion:** Documentation and code suggest four paths; effectively three are active. Developers may be unsure which is canonical.

2. **System C code present but frozen:** ~40 `void systemCQuery(...)` calls in `lib/db/src/index.ts:103-1148` remain in the codebase. While gated off by default, the code is still executed on import (the `void` calls run but return immediately if gated). Minor startup overhead.

3. **Boot-time dependency on Neon:** `ensureCoreSchema` must complete before HTTP server listens. Neon cold start (5-60s) can delay boot. `resolveSchemaBootTimeoutMs()` defaults to 120s.

4. **Schema ownership ambiguity:** No single file documents "this is the source of truth." Drizzle schema (`lib/db/src/schema/index.ts`) and versioned migrations (`lib/db/migrations/*.sql`) could drift.

### Recommended Database Governance (Planning Only)

1. **Document canonical path:** Versioned migrations (`lib/db/migrations/*.sql`) + `ensure-schema` governance boot orchestration is the single source of truth.

2. **Deprecate System C:** Add clear deprecation comments. Add boot-time warning if `ENABLE_SYSTEM_C_DDL=true` in production. Do not remove code (may break existing deployments).

3. **Add drift detection CI:** Compare Drizzle schema snapshot against migration state in CI.

4. **Boot-time monitoring:** Log `ensureCoreSchema` duration; alert if exceeding threshold (Neon cold start).

5. **Migration testing:** Test migration chain on a copy of production data in staging before production deploy.

---

## 3. Frontend Architecture

### Current State (Source-Verified)

**Monorepo frontend structure:**
- `artifacts/auction-platform/` — Main SPA (React 19 + Vite 7 + wouter + TanStack Query + Tailwind v4)
- `artifacts/owner-app/` — Team owner PWA (React 19 + wouter + TanStack Query)
- `artifacts/scoring-app/` — Scoring shell (aliases `@/` to `auction-platform/src`)
- `artifacts/bidwar-local/` — Electron offline app (Electron + Express + SQLite)

**Homepage architecture (confirmed via browser):**
- Route: `<Route path="/" component={HomeRoute} />` in `App.tsx:209`
- `HomeRoute` (`App.tsx:181`) renders `<ErrorBoundary><Landing /></ErrorBoundary>`
- `Landing` = `src/pages/lovable-home.tsx` — composes 10 arena sections
- SSR: `src/server-render/pages/home.tsx` `renderHomePage()` → `renderToString(<App pageData={...} dehydratedState={...} ssrPath="/" />)`
- Client hydration: `src/main.tsx:63-97` — `hydrateRoot` if SSR payload present, else `createRoot`
- Entry: `src/server-render/entry-server.tsx` re-exports `renderHomePage`

**Frontend concerns (confirmed):**
1. **Class naming inconsistency:** `lovable-home.tsx:121` uses `className="lovable-home bw-home-light bw-arena-home"`. Design-system tokens reference `.lovable-home` but component uses mixed conventions.
2. **No homepage-specific tests:** `src/pages/__tests__/` has tests for tournament-home, organizer-portal, etc., but none for `lovable-home.tsx` or arena components.
3. **No E2E tests:** No Playwright/Cypress config found.
4. **SSR fail-open:** `homepage-ssr.ts:229-231` falls back to SPA shell on SSR failure; crawlers may get incomplete meta.
5. **Google Fonts dependency:** `index.html:44-46` loads display fonts from Google Fonts (external dependency).

### Recommended Frontend Improvements (Planning Only)

1. **Unify homepage class naming:** Adopt `lovable-home` consistently (per architecture skill §49 design system directive).
2. **Add homepage component tests:** vitest for `lovable-home.tsx`, `ArenaHeader`, `ArenaHero`, `ArenaFooter`.
3. **Add E2E smoke test:** Playwright for homepage load and CTA navigation.
4. **Monitor SSR fallback:** Alert on `X-BidWar-SSR: fallback` responses.
5. **Self-host or verify Google Fonts:** `font-display: swap` already set; consider local hosting for consistency.
6. **Migrate hardcoded HEX to CSS tokens:** Homepage components use `bg-[#0B1224]`, `text-[#F5B82E]` etc. instead of CSS variable tokens.

---

## 4. Technical Debt Inventory

| Debt ID | Area | File(s) | Severity | Description |
|---------|------|---------|----------|-------------|
| TD-001 | Identity | `schema/organizers.ts`, `schema/members.ts`, `schema/scorer_accounts.ts` | P1 | Three identity systems without linking |
| TD-002 | Schema | `lib/db/src/index.ts:103-1148` | P2 | System C runtime DDL frozen but present |
| TD-003 | Schema | `lib/db/src/ensure-schema.ts`, `lib/db/migrations/` | P2 | Schema path confusion (4 claimed, 3 active) |
| TD-004 | Frontend | `lovable-home.tsx:121` | P2 | Inconsistent class naming |
| TD-005 | Frontend | `src/pages/__tests__/` | P2 | No homepage tests |
| TD-006 | Frontend | No E2E config found | P2 | No E2E test coverage |
| TD-007 | Frontend | `index.html:44-46` | P3 | Google Fonts external dependency |
| TD-008 | Frontend | `arena-hero.tsx` hardcoded HEX | P3 | Hardcoded colors instead of CSS tokens |

---

## 5. Long-Term Recommendations

1. **Adopt the architecture contract:** `BIDWAR_CURRENT_ARCHITECTURE.md` §37-46 defines a required change workflow (Discover → Design → Implement → Verify → Review). All future changes should follow this.

2. **Module independence:** Per §13-14 of the architecture skill, Auction and Sports Scoring must remain independent. Ensure new features do not create hidden dependencies (e.g., scoring loading auction code).

3. **Lazy loading enforcement:** Per §17, load heavy functionality at point of use. Review dynamic imports in `App.tsx` to ensure scoring modules are not loaded on homepage.

4. **Performance isolation:** Per §16, opening Organizer Home must NOT load scoring bundle. Verify route-level code splitting in `App.tsx` lazy imports.

5. **Documentation discipline:** Per §45, document all schema and identity changes with source of truth, migration requirements, and compatibility considerations.

---

## Report Metadata

- **Report Path:** `C:\Users\win 10\updatedbidwarcore/audit-evidence/remediation/BIDWAR_ARCHITECTURE_IMPROVEMENT_ROADMAP.md`
- **Identity Systems Documented:** 3 (organizers, members, scorer_accounts)
- **Schema Paths Confirmed:** 3 active, 1 retired
- **Read-Only:** Confirmed — no project files modified
- **Next Report:** `BIDWAR_REGRESSION_TEST_STRATEGY.md`
