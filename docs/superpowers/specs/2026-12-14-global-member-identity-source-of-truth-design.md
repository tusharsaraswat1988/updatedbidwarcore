# Global Member Identity Unification — Design Spec

**Date:** 2026-12-14  
**Status:** Proposed (Awaiting User Approval)  
**Architecture Contract:** `.agents/skills/bidwar_architecture_skill/SKILL.md` (§3, §4, §26–30, §36–38)

---

## 1. Problem Statement & Root Cause

A single physical person identified by one verified mobile number (for example, `8707488250`) currently displays **different photos and profile attributes** across `/organizer/profile` (Account Settings) and `/tournament/:id/players` (Tournament Players list).

### Root Cause Verified in Codebase
Although `members` (`mem_*`) and `member_identity_links` exist in the schema and are reconciled for the Super Admin directory, live runtime screens still read and write **four isolated tables** without a single source of truth:

1. **`organizers` table** (`lib/db/src/schema/organizers.ts`):
   - `GET /api/auth/organizer-account/me` (`artifacts/api-server/src/routes/auth.ts`) reads only `organizers`.
   - `PATCH /api/auth/organizer-account/profile` updates only `organizers` (`name`, `email`, `photoUrl`, `photoPublicId`). It neither ensures a `members` link nor propagates changes.
2. **`players` table** (`lib/db/src/schema/players.ts`):
   - `GET /api/tournaments/:tournamentId/players` (`artifacts/api-server/src/routes/players.ts`) reads only `players` (`privatePlayerSerializer` / `publicPlayerSerializer` in `artifacts/api-server/src/lib/serializers/player.ts`).
   - `POST` / `PATCH /tournaments/:tournamentId/players` and `POST /register/:code` write `players` and call `syncAuctionPlayerToMasterAsync` (`artifacts/api-server/src/lib/master-sports/sync.ts`), which only pushes `players` → `global_players` (skipping owned/verified `global_players`) and never updates `members` or `organizers`.
3. **`global_players` table** (`lib/db/src/schema/global_players.ts`) & **`badminton_players` table** (`lib/db/src/schema/badminton.ts`):
   - `PATCH /api/player-identity/profile` (`artifacts/api-server/src/routes/player-identity.ts`) updates `members` and `global_players`, but does **not** propagate to `organizers` or existing tournament `players` / `badminton_players` rows.
4. **Admin Directory Cascade Gap** (`artifacts/api-server/src/lib/members/member-directory-service.ts`):
   - `updateMemberContact` cascades `primaryMobile`, but does not cascade `displayName`, `primaryEmail`, or `avatarUrl` / `avatarPublicId`.

### Secondary Hazard Discovered: Premature Cloudinary Asset Deletion
`commitCloudinaryImageWrite` and `commitBatchCloudinaryImageWrites` (`artifacts/api-server/src/lib/cloudinary-media-service.ts`) call `destroyCloudinaryAssetSafe(previous.publicId)` immediately when one row replaces or removes a photo. If multiple tables or historical completed tournaments still reference that `publicId`, deleting it destroys live images on other screens.

---

## 2. Goals & Non-Negotiable Constraints

### Goals
1. **Single Source of Truth (`members`, `mem_*`)** for human identity attributes: `displayName`, `primaryMobile`, `primaryEmail`, `avatarUrl`, `avatarPublicId`, `city`, `gender`, `dob`.
2. **Bidirectional Verified Sync:** When the verified human updates their profile on **any** self-service surface (`/organizer/profile`, `/player-identity/profile`, or verified `/register/:code` self-update), the canonical `members` row and all active linked role/participation records (`organizers`, `global_players`, and non-completed `players` / `badminton_players`) stay in sync.
3. **Zero Regressions on Protected Surfaces:** Public homepage (`/`), OBS overlays, LED screens, Fan pages, Owner App (`artifacts/owner-app`), Scorer pads, and `artifacts/bidwar-local` continue working without visual or API contract regressions.
4. **Zero Data Loss & Zero Historical Corruption:**
   - Never delete or overwrite completed (`tournaments.status = 'completed'`) tournament snapshots.
   - Never delete a Cloudinary asset while any table row still references its `publicId`.
   - Never auto-merge unverified or ambiguous mobile collisions (`ambiguous_conflict` / `under_admin_review` / distinct human names sharing an unverified mobile).
   - Never allow an organizer editing *someone else's* verified player record in a tournament to overwrite that person's global `members` / `organizers` identity.

---

## 3. Alternatives Considered

### Option A: Read-Time Join Everywhere Only (No Write Propagation)
- **Idea:** Keep writing to separate tables, and rewrite every `GET` endpoint (auction state, OBS, LED, reports, fan cards, teams, players, organizer profile) to join `members`.
- **Trade-off:** High touch surface across 15+ route files including protected OBS/LED/Fan/Owner endpoints; high regression risk; doesn't fix `players.photoUrl` staleness in exports/PDFs/caches.

### Option B: Hybrid Canonical Sync + Read-Time Resolution on Profile/Player Surfaces (Recommended)
- **Idea:**
  1. Introduce one shared server-side **Canonical Member Profile Sync Service** (`artifacts/api-server/src/lib/members/canonical-identity-sync.ts`).
  2. Every verified self-service write (`PATCH /auth/organizer-account/profile`, `PATCH /player-identity/profile`, verified `POST /register/:code`, Admin `PATCH /auth/admin/members/:id`) updates `members` inside a DB transaction and propagates identity fields (`displayName`, `email`, `photoUrl`, `photoPublicId`) to linked `organizers`, `global_players`, and non-completed `players` / `badminton_players` rows (plus invalidates active auction caches).
  3. Profile/player read endpoints (`GET /auth/organizer-account/me`, `GET /tournaments/:id/players`, `GET /register/:code/lookup`) batch-resolve canonical `members` values as fallback/source for non-completed tournaments with **one** batched query (zero N+1).
  4. Replace direct `destroyCloudinaryAssetSafe` in shared image helpers with **reference-counted Cloudinary cleanup** so an asset is destroyed only when 0 DB rows reference its `publicId`.
- **Why Recommended:**
  - Protected surfaces (OBS, LED, Auction room, Fan collector cards, Team PDFs) already read `players.photoUrl` and `global_players.photoUrl` — keeping those columns synchronized for active tournaments fixes **every** downstream surface with zero changes to protected UI/overlay code.
  - Completed tournaments stay frozen as historical records.
  - Small, testable, reversible surface area.

---

## 4. Target Architecture & Data Flow

### 4.1 Ownership & Write Authority Matrix

| Write Surface | Actor | Updates `members`? | Updates `organizers`? | Updates `global_players`? | Updates `players` / `badminton_players`? |
|---|---|---|---|---|---|
| `PATCH /auth/organizer-account/profile` | Authenticated Organizer | **Yes** (ensures link if `phoneVerified`) | **Yes** | **Yes** (if owned by/linked to same `memberId`) | **Yes** (non-completed tournaments linked to same `memberId` / `gpId`) |
| `PATCH /player-identity/profile` | Authenticated `member` (`bidwar_member`) | **Yes** | **Yes** (if linked `organizers` has verified matching mobile) | **Yes** | **Yes** (non-completed tournaments linked to same `memberId` / `gpId`) |
| `POST /register/:code` (verified self-update / new verified signup) | Verified `member` or OTP/PIN owner | **Yes** | **Yes** (if linked verified organizer) | **Yes** | **Yes** (current + other non-completed tournaments linked to same `memberId` / `gpId`) |
| `POST/PATCH /tournaments/:tid/players` or Bulk Import | Tournament Organizer | **Only if unclaimed & unverified** (creates/updates unverified link without marking verified) | **Never** (unless organizer is editing own verified row) | **Only if `ownershipStatus = 'unclaimed'`** (preserves existing security guard) | **Yes** (target tournament row only when player is already verified/claimed by another person) |
| `PATCH /auth/admin/members/:id` | Master/Super Admin | **Yes** | **Yes** (linked rows) | **Yes** (linked rows) | **Yes** (non-completed linked rows; plus `teams.ownerName` / `scorer_accounts.name` if desired) |

### 4.2 Ensuring Organizer ↔ Member Link Integrity
On:
- Organizer signup completion (`/auth/organizer-account/signup/complete` & `/auth/google/complete`)
- Organizer phone OTP verification (`/auth/organizer-account/phone/verify`)
- Organizer profile read/update (`GET /auth/organizer-account/me`, `PATCH /auth/organizer-account/profile`) — idempotent lazy link when missing

Run `ensureCanonicalMemberForOrganizer(tx, organizer)`:
1. Check `member_identity_links` for `sourceTable = 'organizers'`, `sourceRecordId = String(organizer.id)`, `status = 'active'`.
2. If linked, return that `member`.
3. If unlinked and `organizer.phoneVerified === true` and `parseIndianMobile(organizer.mobile)` succeeds (and not a placeholder `eml:...` mobile):
   - Look up `members` by `primaryMobile = normalizedMobile` where `isMobileVerified = true`.
   - If found, link this organizer to that existing `mem_*` via `member_identity_links` (`linkType = 'verified_phone'`, `confidenceScore = 100`) and ensure `member_roles` has `role = 'organizer'`.
   - Otherwise, check if an unverified `members` row exists for `normalizedMobile` with compatible name (or no `members` row exists):
     - If no conflicting verified/distinct-name member exists, create/upgrade the `members` row (`isMobileVerified = true`, `displayName = organizer.name`, `primaryEmail = organizer.email`, `avatarUrl = organizer.photoUrl`, `avatarPublicId = organizer.photoPublicId`) and insert `member_identity_links` + `member_roles`.
     - If a distinct-name collision exists, do **not** auto-merge; log a structured warning / skip linking so human review stays intact.

### 4.3 Reference-Safe Cloudinary Asset Cleanup
Add `isCloudinaryPublicIdReferenced(publicId, dbOrTx)` in `artifacts/api-server/src/lib/cloudinary-media-service.ts` (or a dedicated DB helper injected into `cloudinary-media-service`):
- Counts references across:
  - `organizers.photo_public_id`
  - `members.avatar_public_id`
  - `global_players.photo_public_id`
  - `players.photo_public_id`
  - `badminton_players.photo_public_id`
  - `tournament_player_profiles.photo_override_public_id`
- Before calling `destroyCloudinaryAssetSafe(previousId)`, verify reference count === 0 (and also check `photo_url` match when `publicId` is derived from URL).
- In `commitCloudinaryImageWrite` / `commitBatchCloudinaryImageWrites`, accept an optional `canDestroyAsset?: (publicId: string) => Promise<boolean>` guard (wired by default in profile/player routes) so replacing or removing a photo on one record never destroys an asset still referenced by a completed tournament or linked record.

### 4.4 Read-Path Unification (Batched, Zero N+1)
1. `GET /api/auth/organizer-account/me`:
   - Resolves linked canonical `member` (creating link lazily if `phoneVerified = true` and unlinked).
   - Overlays `name = member?.displayName ?? organizer.name`, `email = member?.primaryEmail ?? organizer.email`, `photoUrl = member?.avatarUrl ?? organizer.photoUrl`, `photoPublicId = member?.avatarPublicId ?? organizer.photoPublicId` in `organizerToJson`.
2. `GET /api/tournaments/:tournamentId/players` & `GET /api/tournaments/:tournamentId/players/:playerId`:
   - Check tournament status (`tournaments.status`). If `tournament.status !== 'completed'`:
     - Batch-resolve `memberId` via `global_players.owner_member_id` (from `players.globalPlayerId`) and `member_identity_links` (`sourceTable = 'players'`, `sourceRecordId IN (...)`) in a single query, then fetch `members` (`id`, `displayName`, `primaryEmail`, `avatarUrl`, `avatarPublicId`, `isMobileVerified`).
     - Overlay `photoUrl` / `name` / `email` only when the canonical `member` has `isMobileVerified = true` and no explicit tournament-level photo override exists (or when `players.photoUrl` is null/synced).
   - If `tournament.status === 'completed'`, return `players` rows as-is (immutable historical snapshot).
3. `GET /api/register/:code/lookup`:
   - Already checks `players` in tournament; when not registered in this tournament yet, the client uses `/api/player-identity/*` (`globalPlayer` + `member` profile) which reads `members` + `global_players`. Ensure `loadAuthenticatedMemberPlayerProfile` prefers `member.avatarUrl ?? gp.photoUrl`, `member.displayName ?? gp.canonicalName`, `member.primaryEmail ?? gp.email`.

### 4.5 Edge-Case Safeguards (Unique Constraints, Badminton Name Shape & Caches)
1. **Organizer `email` Unique Constraint (`organizers.email`):**
   - `organizers.email` has a `UNIQUE` constraint. On `PATCH /auth/organizer-account/profile`, an existing organizer conflict returns `409` as today. When propagating an email change *from* `player-identity` or `admin/members` *to* a linked `organizers` row, check whether another `organizers.id` already holds that email; if so, log a warning and skip mutating `organizers.email` (or fail explicitly on admin conflict) rather than throwing an unhandled 500 unique violation.
2. **`badminton_players` Name Columns:**
   - `badminton_players` stores `firstName`, `lastName`, and `displayName` (not `name`). Propagation splits `displayName` cleanly into `{ firstName, lastName, displayName }` and preserves existing `shortName` scoreboard initials.
3. **Auction & Realtime Cache Invalidation:**
   - Whenever `canonical-identity-sync` updates rows in `playersTable` for any tournament `tid` where `auctionEnabled === true` and `status !== 'completed'`:
     - Call `invalidateAuctionBuildCache(tid, "all")`, `invalidateStateCache(tid)`, and `void broadcastState(tid, ["players"])` (safe try/catch, matching `afterPlayerDataChanged`).
     - Schedule Google Sheet sync (`scheduleGoogleSheetSync(tid)`) if enabled.

---

## 5. Safe One-Time Data Audit & Reconciliation Script

Create `scripts/src/sync-member-identity-profiles.ts`:
- **Default mode:** `--dry-run` (strictly read-only, masks mobiles/emails in logs).
- **Apply mode:** `--apply --reason="..." [--prefer=latest|organizer|member]`
- **Behavior:**
  1. Acquires advisory lock (same pattern as `remediate-duplicate-members.ts`).
  2. Ensures all `phoneVerified = true` organizers are linked to canonical `members` (without merging conflicting names).
  3. For each verified `members` row (`isMobileVerified = true`) with linked `organizers`, `global_players`, and non-completed `players` / `badminton_players`:
     - Detects any mismatch in `name`/`displayName`, `email`/`primaryEmail`, or `photoUrl`/`avatarUrl`.
     - Chooses canonical winner deterministically (`latest updatedAt` across non-empty records by default, with tie-break `members` → `organizers` → `global_players` → `players`; or `--prefer=organizer` / `--prefer=member` override).
     - Records full `before` and `after` snapshot in `platform_audit_events` (zero data loss, fully auditable).
     - Updates `members`, linked `organizers`, `global_players`, and non-completed `players` / `badminton_players` inside per-member transactions.
  4. Never touches `completed` tournaments, `under_admin_review` records, or `ambiguous_conflict` groups.

---

## 6. Verification Plan

1. **Automated Unit & Integration Tests (Vitest):**
   - New test suite `artifacts/api-server/src/__tests__/member-identity-unification.test.ts`:
     - Verified organizer phone link reuses existing `mem_*` for the same verified mobile.
     - `PATCH /auth/organizer-account/profile` updates `organizers`, `members`, `global_players`, and non-completed `players` / `badminton_players` — and preserves `completed` tournament snapshots.
     - `PATCH /player-identity/profile` and verified `POST /register/:code` propagate back to `members`, `global_players`, `organizers`, and non-completed `players`.
     - Organizer editing another verified member's tournament player row does **not** mutate that member's global `members` / `organizers` profile.
     - Reference-counted Cloudinary deletion does **not** destroy a `publicId` still referenced by a completed tournament or linked row, and **does** destroy unreferenced orphans.
     - Ambiguous/unverified mobile collision is never auto-merged.
   - Regression test runs:
     - `player-identity-security.test.ts`
     - `member-auth.test.ts`
     - `legacy-compatibility.test.ts`
     - `player-registration-deduplication.test.ts`
     - `admin-members-directory.test.ts`
     - `canonical-runtime-adoption.test.ts`
2. **Static Checks & Build:**
   - `pnpm run check:boundaries`
   - `pnpm run typecheck`
   - `pnpm run build`
3. **Browser Verification (local dev server):**
   - Verify `/organizer/profile` and `/tournament/:id/players` show identical photo, name, and email for the same verified mobile.
   - Update photo/name from `/organizer/profile` → verify `/tournament/:id/players` updates immediately on reload.
   - Update photo/name from verified player self-registration/profile → verify `/organizer/profile` updates immediately on reload.
   - Smoke-check public `/` and auction/scoring pages to confirm zero console/API/UI regressions on protected surfaces.
