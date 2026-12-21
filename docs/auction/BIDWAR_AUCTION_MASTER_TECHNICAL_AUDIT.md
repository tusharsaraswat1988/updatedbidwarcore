# BIDWAR AUCTION SYSTEM — CONSOLIDATED MASTER TECHNICAL AUDIT & IMPLEMENTATION ROADMAP

**Document Status:** Master Technical Reference (Audit-Only Snapshot — No Fixes Implemented Yet)  
**Audit Date:** 2026-12-18  
**Scope:** BidWar Auction Module (`artifacts/api-server`, `artifacts/auction-platform`, `artifacts/owner-app`, `lib/auction`, `lib/db`, `lib/api-base`)  
**Sources Consolidated:**
1. Original BidWar Auction Master Architecture Audit (Issues 01–11)
2. Secondary Technical Validation & Implementation Readiness Review (Source-Code Verification & Edge-Case Analysis)
3. Post-Audit Technical Synthesis & Phased Implementation Recommendations

> **IMPORTANT FOR ALL DEVELOPERS & AI AGENTS:**  
> This document records the **current verified state** of the codebase prior to implementing fixes for Issues 01–11. Nothing in Sections C–H should be assumed to be already implemented without first checking `git log`, `git status`, and the referenced source files. **Do not modify protected surfaces** (public marketing `/`, sports scoring pads, OBS broadcast camera-safe layout during live bidding, or core Auction Engine invariants) outside explicit phase approvals.

---

## A. Executive Summary

### 1. Why This Audit Was Conducted
During a live **VNCL tournament** operated with the BidWar manual auction workflow, operators and team owners encountered multiple functional, UI/UX, synchronization, display, and performance failures:
- Re-auctioned unsold players reverted to old base values during manual selling.
- Manual bidding button sequences lagged far behind live floor bidding.
- Operators had no fast one-tap correction path to step back an accidental bid.
- Team Owner App navigation tabs locked unnecessarily during manual floor bidding and displayed inconsistent purse/points values.
- Live LED/Side screens, OBS overlays, and the Ribbon LED display exhibited sizing, missing-trigger, disappearing-event, and branding/banner gaps.
- Two divergent Operator Panels (V1 and V2) created operational inconsistency.

### 2. Overall Health of the Auction System
The **core transactional Auction Engine** in PostgreSQL + `@workspace/auction` is **architecturally sound**: it uses PostgreSQL advisory transaction locks (`pg_advisory_xact_lock`), row-level `FOR UPDATE` locking, optimistic `expectedRevision` concurrency checks, durable `clientRequestId` / `bidIdempotencyKeys` idempotency, atomic `purseUsed` updates, append-only `auction_manual_bid_entries` history, and monotonic Redis/local SSE event versioning.

However, **four systemic weaknesses** surround that core:
1. **Manual Floor Bidding Synchronous Rebuild Bottleneck:** Unlike the Quick Bid Pad (`POST /auction/bid`), which already uses lightweight delta broadcasting (`broadcastBidDelta`), `POST /auction/manual-bid` synchronously rebuilds and broadcasts full tournament state (`broadcastState`) and triggers duplicate `GET /auction/manual-bids` refetches on every single click.
2. **Split Source of Truth for Effective Opening Base Price:** `next-player` and `re-auction-player` compute session-scoped opening bids (`resolveOpeningBid` / `resolveSinglePlayerReAuctionBid`), but `manual-bidding/start`, `manual-bid`, `ManualBiddingDialog`, and `use-led-view` fall back to raw `players.basePrice`.
3. **Fragmented Multi-Screen Display Channels:** Main LED, Side LED, OBS V2, and Ribbon LED consume four uncoordinated state channels (`displayOverlay`, `obsContextJson` / `presentationContext`, `ribbonBrandSeq`, and transient `sponsor_media` SSE), causing missing triggers, precedence shadowing, and reconnect drift.
4. **UI-Layer Coupling & Drift:** Owner App locks all secondary tabs based on `currentPlayer` presence even when manual floor mode disables online bidding, `Squad.tsx`/`Scout.tsx` omit `auctionUnit` formatting, and Operator V1/V2 diverge across studio/prompter features.

### 3. Issue Register Summary & Severity

| ID | Issue | Severity | Primary Domain | Readiness Status |
| :--- | :--- | :--- | :--- | :--- |
| **01** | Unsold Players: Updated Base Value Not Applied | **P0 — Critical** | Auction Engine / Manual Bidding | **READY FOR IMPLEMENTATION** |
| **11** | Manual Bidding Is Too Slow Despite Good Internet | **P0 — Critical** | Backend SSE + Frontend Queue | **READY FOR IMPLEMENTATION** |
| **06** | Manual Bidding: Cannot Decrease Incorrect Bid | **P0 — Critical** | Manual Bidding UX + Delta Sync | **READY FOR IMPLEMENTATION** |
| **04** | Team Owner Panel Locks During Manual Bidding | **P1 — High** | Owner App Navigation Lock | **READY FOR IMPLEMENTATION** |
| **09** | Incorrect Team Owner Purse and Points Calculation | **P1 — High** | Owner App Formatting & Sync | **READY FOR IMPLEMENTATION** |
| **05** | Ribbon Screen Events Disappear or Fail | **P1 — High** | Ribbon Controller & Event Engine | **READY AFTER ADDITIONAL TESTS** |
| **07** | Banner Button: Custom vs Default BidWar Banner | **P1 — High** | Display Overlays / Operator UI | **READY FOR IMPLEMENTATION** |
| **08** | Global Sponsor & BidWar Branding Triggers | **P1 — High** | 4-Screen Broadcast Sync | **READY AFTER ADDITIONAL TESTS** |
| **03** | OBS Screen Missing or Partially Showing Triggers | **P1 — High** | OBS V2 Director & Scenes | **NOT READY — MORE INVESTIGATION REQUIRED** |
| **02** | Main LED and Side Screen UI Too Small | **P1 — High** | LED Viewport Scaling & CSS | **NOT READY — MORE INVESTIGATION REQUIRED** |
| **10** | Operator Panel V1 and V2 Consolidation | **P2 — Medium** | Operator UI & Test Migration | **READY AFTER ADDITIONAL TESTS** |

### 4. Overall Implementation Readiness
- **6 issues are `READY FOR IMPLEMENTATION` immediately** from verified source code: **01, 11, 06, 04, 09, 07**.
- **3 issues are `READY AFTER ADDITIONAL TESTS`**: **05, 08, 10** (code paths verified; require targeted runtime/parity checks before final rollout or deletion).
- **2 issues are `NOT READY — MORE INVESTIGATION REQUIRED`**: **02, 03** (require live `/browser` viewport inspection and OBS trigger-by-trigger runtime capture because no BidWar server was running during this audit).

---

## B. System Architecture

### 1. Component & Module Map

| Layer | Key Files & Symbols | Responsibility |
| :--- | :--- | :--- |
| **Operator Panels** | `artifacts/auction-platform/src/components/auction/auction-operator-router.tsx`<br>`artifacts/auction-platform/src/pages/auction-operator.tsx` (V1)<br>`artifacts/auction-platform/src/pages/auction-operator-v2.tsx` (V2)<br>`artifacts/auction-platform/src/pages/tournament-settings.tsx` | Lazily routes V1 vs V2 based on `features.auctionOperatorVersion`. Both share `ManualBiddingDialog`, `ReAuctionDialogs`, `OperatorRibbonPopover`, and `links.tsx`. |
| **Manual Bidding UI** | `artifacts/auction-platform/src/components/auction/manual-bidding-dialog.tsx` (`ManualBiddingDialog`)<br>`lib/auction/src/auction-bid.ts` (`computeLiveManualBidLadder`, `validateManualFloorBid`) | Stage 1 live floor bidding (`start`, `bid`, `correction`, `stage` close/reopen) and Stage 2 team assignment (`manual-sell`, `mark-unsold`, `defer`). |
| **Main & Side LED** | `artifacts/auction-platform/src/lib/led-view/use-led-view.ts`<br>`.../display/broadcast-canvas/DisplayViewport.tsx`, `use-canvas-scale.ts`, `preview-mode.ts`<br>`.../display/display-stage-viewport.tsx`, `led-hardware-config.ts`<br>`.../display/v1/EffectsLayer.tsx`, `.../display/ipl/IplEffectsLayer.tsx`<br>`.../display/side/SideLedStageContent.tsx`, `SideEffectsLayer.tsx`, `SidePlayerProfilePanel.tsx`, `SideSponsorPanel.tsx`, `IplSidePlayerStage.tsx`, `IplSideSponsorStage.tsx` | Renders tournament auction state on Main LED (Classic V1 & IPL themes) and Side LED cabinets using `derivedState`, `displayOverlay`, `displayCountdown`, `fortuneWheelActive`, and `ledPurseBoosterOverlay`. |
| **OBS Broadcast V2** | `artifacts/auction-platform/src/pages/obs-v2-overlay.tsx`<br>`.../broadcast/obs-v2/BroadcastStage.tsx`, `ScaledStage.tsx`, `auction-v2-adapter.ts`, `use-obs-v2-events.ts`, `broadcast.css`<br>`.../broadcast/obs-v2/lower/Scenes.tsx`, `overlay/BroadcastMessageV2.tsx`, `overlay/IplSponsorPresentation.tsx`, `overlay/sponsor-zone-controller.ts`<br>`.../broadcast/use-broadcast-director.ts`, `director/broadcast-director.ts`, `scene-resolver.ts`, `context-resolver.ts`, `frame-builder.ts`<br>`.../scoring/sponsor-media-layer.tsx` | 1920×1080 transparent OBS browser source + `/obs/lab`. Uses camera-safe cutout (`y: 96–880`) during `AUCTION` context; driven by `presentationContext` (`obs_context_json`) and transient `sponsor_media` SSE events. |
| **Ribbon LED** | `.../display/ribbon/RibbonDisplayShell.tsx`, `RibbonCanvasViewport.tsx`, `use-ribbon-controller.ts`, `ribbon-event-engine.ts`, `ribbon-data-adapter.ts`, `states/TeamSponsorShowcaseState.tsx`, `ribbon.css` | Wide-aspect perimeter ribbon ticker/celebration display. Consumes SSE state, outcome transitions, `ribbonBrandSeq`, and custom configured ribbon events. |
| **Team Owner App** | `artifacts/owner-app/src/screens/OwnerRoute.tsx`, `LiveBid.tsx`, `Squad.tsx`, `Scout.tsx`, `PreAuctionWarRoom.tsx`<br>`artifacts/owner-app/src/components/InterLotCommandCenter.tsx`<br>`artifacts/owner-app/src/lib/auction-stage.ts`, `format.ts`, `sync-auction-sse.ts` | Mobile/tablet franchise owner bidding & war-room PWA (`/owner-app/`). Enforces verified owner session, live quick-bid controls, squad roster, and rival scouting. |
| **Backend Auction API** | `artifacts/api-server/src/routes/auction.ts`<br>`artifacts/api-server/src/routes/players.ts`, `teams.ts`, `sponsor-media.ts`, `seed-demo.ts`<br>`artifacts/api-server/src/lib/auction-mutation-lock.ts`, `team-purse-snapshot.ts`, `purse-protection.ts`, `player-purse.ts`, `led-overlay-patch.ts`, `auction-sse-payload.ts` | Express 5 API routes, state builder (`buildAuctionStateInner`), cache management (`invalidateStateCache`, `getCachedOrBuildState`), and business validations. |
| **Shared Auction Domain** | `lib/auction/src/re-auction-strategy.ts`, `purse-protection.ts`, `sync-team-purse.ts`, `auction-unit.ts`, `auction-bid.ts`, `auction-bid-sync.ts` | Pure shared logic across server, `auction-platform`, and `owner-app` (`@workspace/auction` / `@workspace/api-base`). |
| **Database (PostgreSQL)** | `lib/db/src/schema/auction_sessions.ts`, `players.ts`, `teams.ts`, `bids.ts`, `categories.ts`, `purse_boosters.ts`, `auction_events.ts`, `auction_manual_bid_entries.ts` | Persistent single source of truth via Drizzle ORM. |
| **Real-Time Transport** | `artifacts/api-server/src/lib/auction-events.ts`, `broadcast.ts`<br>`artifacts/auction-platform/src/lib/sync-auction-sse.ts`<br>`artifacts/owner-app/src/lib/sync-auction-sse.ts` | Server-Sent Events (`/tournaments/:id/auction/events`) backed by Redis Lua atomic version counter + Pub/Sub (or local in-memory fallback in single-node dev), 500-event replay buffer, and client monotonic `eventVersion` gating. |

### 2. Real-Time Execution & State Flow Diagram

```
Operator / Owner Action
  │
  ▼
HTTP POST (/auction/bid | /auction/manual-bid | /auction/sell | /auction/next-player | ...)
  │
  ├──► PostgreSQL Transaction:
  │      1. lockAuctionMutation(tx, tid)        [pg_advisory_xact_lock]
  │      2. SELECT ... FOR UPDATE (session)
  │      3. Verify expectedRevision / idempotency key / purse & squad rules
  │      4. Mutate session / players / teams / bids / auction_manual_bid_entries
  │      5. Increment auction_sessions.revision (resultingRevision)
  │
  ├──► Event Publication (outside DB tx):
  │      ├── Fast Path (POST /auction/bid):
  │      │     broadcastBidDelta() -> emitBidEvent() -> async getCachedOrBuildState()
  │      └── Full Path (POST /auction/manual-bid [CURRENT BOTTLENECK], /sell, /next-player, overlays):
  │            broadcastState() -> invalidateStateCache() -> buildAuctionStateInner() -> emitAuctionStateEvent()
  │
  ├──► Versioned SSE Fanout (auction-events.ts):
  │      nextEventVersion(tid, knownRevision) [Redis Lua >= DB revision]
  │        -> bufferEvent (LPUSH/LTRIM max 500)
  │        -> Redis PUB/SUB ("auction:event:{tid}") -> writeSseToLocalClients()
  │
  └──► Connected Clients:
         ├── Operator V1/V2 ──► applyMutationAuctionState() / applyAuctionSseMessage() (monotonic version gate)
         ├── Owner App      ──► sync-auction-sse.ts -> React Query caches (auctionState, teamPurses, bids)
         ├── Main & Side LED──► use-led-view.ts -> DerivedState + EffectsLayer / SideEffectsLayer
         ├── OBS V2         ──► use-obs-v2-events.ts -> BroadcastDirector -> BroadcastStage
         └── Ribbon LED     ──► use-ribbon-controller.ts -> ribbon-event-engine.ts -> RibbonDisplayShell
```

### 3. Bid Synchronization & Revision Management
- **Database Revision (`auction_sessions.revision`):** Authoritative integer incremented inside PostgreSQL transactions under `pg_advisory_xact_lock`.
- **SSE Event Version (`eventVersion` / SSE `id:`):** Managed by `LUA_NEXT_EVENT_VERSION` in `auction-events.ts`, guaranteeing `eventVersion >= auction_sessions.revision` across restarts and multi-instance deployments.
- **Client Monotonic Gate (`sync-auction-sse.ts` + `auction-bid-sync.ts`):**
  - `versionByTournament` tracks the highest accepted `eventVersion` per tournament.
  - `decideBidMutationApply` rejects stale HTTP responses (`http_event_version_behind_sse`) so a delayed HTTP ACK cannot overwrite a newer SSE state.
  - `isSequenceGap` (`incomingVersion > cachedVersion + 1`) triggers a fresh `GET /auction/state` snapshot pull on missed events.

---

## C. Complete Issue Register — Issues 01–11

### ISSUE 01 — Unsold Players: Updated Base Value Not Applied
- **Original Problem Reported:** Previously Sold/Unsold players had their base values reset to ₹10,000, yet subsequent Manual Selling used their original defined base price (e.g., ₹75,000).
- **Verified Root Cause (`CONFIRMED`):**
  1. `next-player` (`auction.ts` L1810–1830) and `re-auction-player` (`auction.ts` L4257–4313) compute session-scoped `openingBid` via `resolveOpeningBidForPlayer` / `resolveSinglePlayerReAuctionBid` (`lib/auction/src/re-auction-strategy.ts`) and write it to `auction_sessions.currentBid`, **without mutating `players.basePrice`**.
  2. When Manual Bidding starts, `POST /manual-bidding/start` (`auction.ts` L2751–2756) sets `basePrice = Math.max(0, player.basePrice ?? 0)` and evaluates `session.currentBid >= basePrice ? session.currentBid : basePrice`. Because ₹10,000 < ₹75,000, it **overwrites `session.currentBid` back to ₹75,000**.
  3. `POST /manual-bid` (`auction.ts` L3117) passes `basePrice: txPlayer.basePrice` into `validateManualFloorBid`, rejecting ₹10,000 bids.
  4. `ManualBiddingDialog.tsx` (L231–234) and `use-led-view.ts` (L661) read raw `currentPlayer?.basePrice`, ignoring `category.minBid` and active re-auction strategy.
- **Additional Nuance Verified:** Under `re-auction-strategy.ts` (L64–66), `reset_defaults` returns `categoryBase ?? tournamentMinBid`, whereas `fixed` returns `fixedAmount` (ignoring `categoryBase`).
- **Relevant Files & Functions:** `lib/auction/src/re-auction-strategy.ts` (`resolveOpeningBid`, `resolveSinglePlayerReAuctionBid`); `artifacts/api-server/src/routes/auction.ts` (`resolveOpeningBidForPlayer`, `next-player`, `re-auction-player`, `manual-bidding/start`, `manual-bid`, `buildAuctionStateInner`); `artifacts/auction-platform/src/components/auction/manual-bidding-dialog.tsx`; `artifacts/auction-platform/src/lib/led-view/use-led-view.ts`.
- **Dependencies:** None (P0 foundational fix).
- **Proposed Resolution:** Introduce one authoritative `effectiveBasePrice` resolution path (persisted/derived on session/round without mutating historical `players.basePrice`) used consistently by `next-player`, `re-auction-player`, `manual-bidding/start`, `manual-bid`, `ManualBiddingDialog`, and LED display.
- **Readiness:** **`READY FOR IMPLEMENTATION`**
- **Remaining Runtime Verification:** Confirm whether VNCL tournament operators used bulk `"Bring Unsold Back"` (`fixed` / `reset_defaults`) or single-player re-auction, and verify ₹10,000 flow end-to-end.

---

### ISSUE 02 — Main LED and Side Screen UI Too Small
- **Original Problem Reported:** Live Main LED and Side screens rendered extremely small text and UI elements.
- **Verified Root Cause (`PROBABLE / REQUIRES RUNTIME VERIFICATION`):**
  - Both screens scale fixed/aspect-locked canvases via `DisplayViewport.tsx`, `use-canvas-scale.ts`, `display-stage-viewport.tsx`, `preview-mode.ts`, `led-hardware-config.ts`, `display-tv-mode.css`, `broadcast-canvas.css`, and `cqw`/`cqh`/`clamp(...)` typography in `EffectsLayer.tsx` / `IplEffectsLayer.tsx` / `SideEffectsLayer.tsx`.
  - Uniform `Math.min` scaling inside non-16:9 LED cabinet aspect ratios or preview-chrome wrappers can shrink the logical stage box and `cqw`/`cqh` container units substantially.
- **Relevant Files:** `DisplayViewport.tsx`, `use-canvas-scale.ts`, `display-stage-viewport.tsx`, `preview-mode.ts`, `display-tv-mode.css`, `broadcast-canvas.css`, `EffectsLayer.tsx`, `IplEffectsLayer.tsx`, `SideLedStageContent.tsx`, `SideEffectsLayer.tsx`.
- **Dependencies:** Independent of engine; best verified alongside Issue 03/08 display testing.
- **Proposed Resolution:** Measure actual rendered pixel dimensions and CSS `transform: scale(...)` across target resolutions (`1920×1080`, `1280×720`, `1024×768`, `1536×384`) using `/browser`, then adjust container-query floor minimums, canvas fit modes, or typography clamps without altering auction logic.
- **Readiness:** **`NOT READY — MORE INVESTIGATION REQUIRED`** (Blocked on live server + `/browser` visual inspection).

---

### ISSUE 03 — OBS Screen Missing or Partially Showing Triggers
- **Original Problem Reported:** Some Operator triggers do not appear in OBS; others appear only in a limited area.
- **Verified Root Cause (`CONFIRMED Architecture` + `REQUIRES RUNTIME VERIFICATION`):**
  1. **Two Disconnected Trigger Channels:** LED overlays mutate `auction_sessions.displayOverlay` (`POST /auction/display-overlay`), while OBS scenes read `auction_sessions.obsContextJson` (`presentationContext` via `useBroadcastDirector`, `BroadcastDirector`, `scene-resolver.ts`, `context-resolver.ts`). Triggering LED-only controls does not automatically drive OBS.
  2. **Intentional Camera-Safe Cutout:** `BroadcastStage.tsx` reserves `y: 96–880` transparent for live video camera feeds during `AUCTION` context; non-takeover overlays intentionally render only in lower-third/perimeter zones (`Scenes.tsx`, `BroadcastMessageV2.tsx`).
  3. **Reset Side Effect:** `liveAuctionSessionWrite` in `led-overlay-patch.ts` resets `displayOverlay` and `presentationContext.context = "auction"` on player stage transitions.
  4. **Transient Media Cue:** `POST /scoring/sponsor-media/cue` (`sponsor-media.ts` L314–388) emits transient `sponsor_media` SSE without DB persistence, so reconnecting OBS misses active cues.
- **Relevant Files:** `obs-v2-overlay.tsx`, `BroadcastStage.tsx`, `use-broadcast-director.ts`, `broadcast-director.ts`, `scene-resolver.ts`, `context-resolver.ts`, `auction-v2-adapter.ts`, `IplSponsorPresentation.tsx`, `led-overlay-patch.ts`, `sponsor-media.ts`.
- **Dependencies:** Directly coupled with **Issues 07 & 08** (unified presentation triggers) and **Issue 10** (Operator V1 Broadcast Studio controls).
- **Proposed Resolution:** Audit each trigger end-to-end at runtime on `/obs/v2` and `/obs/lab`; keep `AUCTION` camera-safe zone intact while routing intentional full-takeover modes (Banner, Global Sponsor, Global BidWar, Team Roster, Top 5) through a unified `presentationContext` takeover layer.
- **Readiness:** **`NOT READY — MORE INVESTIGATION REQUIRED`** (Requires live OBS browser-source verification).

---

### ISSUE 04 — Team Owner Panel Locks During Manual Bidding
- **Original Problem Reported:** Team Owner Panel data locks when a player enters the pool for Manual Bidding, even though owners are not bidding themselves.
- **Verified Root Cause (`CONFIRMED`):**
  - `isPlayerOnAuctionStage(state)` in `artifacts/owner-app/src/lib/auction-stage.ts` (L1–9) returns `state?.status === "active" && !!state?.currentPlayer` without checking `manualBiddingStage`.
  - `OwnerRoute.tsx` (L188–233) auto-redirects from `scout`/`squad`/`warroom` to `live` and blocks `handleViewWarRoom`, `handleViewScout`, and `handleViewSquad`.
  - `LiveBid.tsx` (L2665) passes `navBlocked = isPlayerOnAuctionStage(state)` to disable bottom tabs (`L2422–2423`, `L3141`, `L3442`), even though `LiveBid.tsx` already disables all bid controls when `isManualFloorMode` is true (`L2660`, `L2731`) and the backend already rejects online bids with `409 manual_bidding_active` (`auction.ts` L2021–2027).
- **Dependencies:** Independent; pairs cleanly with **Issue 09** in Phase 2.
- **Proposed Resolution:** Restrict navigation tab locking (`isPlayerOnAuctionStage` / `isNavigationLocked`) to active **online owner-eligible bidding** (`!state?.manualBiddingStage && state?.ownerBiddingEnabled !== false`), keeping all read-only `Squad`, `Scout`, and `War Room` views accessible during manual floor bidding while preserving all server and UI bid blocks.
- **Readiness:** **`READY FOR IMPLEMENTATION`**

---

### ISSUE 05 — Ribbon Screen Events Disappear or Fail
- **Original Problem Reported:** Configured events fail to reach or stay on the Ribbon Screen; Team-configured events briefly appear and vanish when triggered for another team.
- **Verified Root Cause (`CONFIRMED`):**
  - `use-ribbon-controller.ts` (L123–129) can swallow buffered/queued events during SSE reconnect/status transitions.
  - `use-ribbon-controller.ts` (L224–250) couples outcome transitions with `manualTriggerKey` and invokes `clearRibbonActiveEvent` when `manualTriggerKey` changes or competing triggers fire, prematurely cancelling active team/outcome displays.
- **Relevant Files:** `use-ribbon-controller.ts`, `ribbon-event-engine.ts`, `ribbon-data-adapter.ts`, `RibbonDisplayShell.tsx`, `operator-ribbon-popover.tsx`.
- **Dependencies:** Shares `presentationContext` / trigger lifecycle with **Issues 03 & 08**.
- **Proposed Resolution:** Decouple `manualTriggerKey` reset from transient outcome/team event queues, preserve queued events across SSE reconnects, and verify Team-vs-Auto matching rules in `ribbon-event-engine.ts` at runtime.
- **Readiness:** **`READY AFTER ADDITIONAL TESTS`** (Requires runtime replay of Team vs Auto configured events).

---

### ISSUE 06 — Manual Bidding: No Way to Decrease an Incorrect Bid Amount
- **Original Problem Reported:** Operator can increment bids quickly via buttons (e.g., ₹70,000 → ₹90,000 accidentally) but lacks a proper quick correction option to step back to ₹70,000.
- **Verified Root Cause (`PARTIALLY CONFIRMED`):**
  1. Backend **already supports** audited downward corrections via `POST /auction/manual-bid` with `action: "correction"` (`auction.ts` L2950–3168) and `validateManualFloorBid` (`auction-bid.ts` L461–479), appending an immutable `correction` row to `auction_manual_bid_entries`.
  2. However, `ManualBiddingDialog.tsx` hides correction behind a secondary `correctionOpen` sub-popover requiring manual numeric typing (`L490–548`), with **no one-tap "Undo Last Step / Step Back (`previousAmount`)"** control.
  3. **Critical 2nd-Pass Discovery:** If `POST /manual-bid` switches to lightweight delta broadcasting (Issue 11) and naively reuses `shouldApplyBidDelta` (`auction-bid-sync.ts` L76–98), downward `correction`s (`90000 -> 70000`) will be **silently dropped** because `shouldApplyBidDelta` rejects `incomingBid < existingBid`!
- **Dependencies:** Tightly coupled with **Issue 11** (`manual_bid` SSE delta design & FIFO queue).
- **Proposed Resolution:** Add a one-tap **"Step Back (`₹previous`)"** button in Zone 1 of `ManualBiddingDialog` (enabled only when `!inFlight && queue.length === 0 && hasRecordedBid && previousAmount >= effectiveBasePrice`) calling `action: "correction"`, and ensure lightweight `manual_bid` SSE/ACK sync gates on monotonic `revision` / `eventVersion` rather than `incomingBid > existingBid`.
- **Readiness:** **`READY FOR IMPLEMENTATION`**

---

### ISSUE 07 — Banner Button: Custom Banner and Default BidWar Banner
- **Original Problem Reported:** Uploading a custom banner replaces the Default BidWar branding screen completely; operator needs a choice between **Show Uploaded Custom Banner** and **Show Default BidWar Branding Screen**.
- **Verified Root Cause (`CONFIRMED`):**
  - `use-led-view.ts` (L794–798) passes `{ enabled: mainBannerEnabled, url: mainBannerUrl, fit }` to `EffectsLayer` / `IplEffectsLayer`, and `POST /auction/display-overlay` only supports `"off" | "team" | "player" | "top5" | "banner"`. When `banner.enabled && banner.url` is set, `"banner"` always renders the custom URL with no selectable variant.
- **Dependencies:** Aligns directly with **Issue 08** (Global BidWar Branding) and **Issue 10** (Operator V1 controls).
- **Proposed Resolution:** Add an explicit `"default_brand"` (or `"brand"`) overlay mode/sub-variant alongside `"custom_banner"` so both options appear in the Operator panel whenever a custom banner is uploaded.
- **Readiness:** **`READY FOR IMPLEMENTATION`**

---

### ISSUE 08 — Global Sponsor and BidWar Branding Triggers
- **Original Problem Reported:** Need dedicated Operator controls to push across **all four screens** (Main LED, Side LED, OBS, Ribbon):
  - **A. Individual Sponsor Trigger:** Sponsor logo, sponsor name, sponsor details, sponsor heading.
  - **B. BidWar Branding Trigger:** BidWar logo, brand heading, brand information.
- **Verified Root Cause (`CONFIRMED Architectural Gap`):**
  - Sponsor controls are fragmented: `sponsorMode` (`parade`/`showcase`/`spotlight`/`ribbon`) lives on `obsContextJson` (OBS/Ribbon only), `sponsor_media` SSE cues are OBS-only (`sponsor-media.ts` L335), Ribbon BidWar branding uses `presentationContext.ribbonBrandSeq` (8s Ribbon-only stinger tested in `ribbon-bidwar-trigger.test.ts`), and `tournament.sponsorLogos` lacks dedicated `heading` / `details` fields beyond `name`/`type`/`url`.
- **Dependencies:** Directly shares infrastructure with **Issues 03, 05, 07, 10**.
- **Proposed Resolution:** Extend `obsContextJson` (`presentationContext` CAS) with an optional structured `globalBranding` payload (`{ kind: "sponsor", ... } | { kind: "bidwar", ... } | null`), preserving `ribbonBrandSeq` backward compatibility while rendering across Main LED, Side LED, OBS full-takeover layer, and Ribbon.
- **Readiness:** **`READY AFTER ADDITIONAL TESTS`** (Verify Side LED/OBS layout sizing and optional `sponsorLogos` metadata fields at runtime).

---

### ISSUE 09 — Incorrect Team Owner Purse and Points Calculation
- **Original Problem Reported:** Team Owner Panel displays wrong remaining purse and points while other views show accurate figures.
- **Verified Root Cause (`CONFIRMED`):**
  1. Authoritative backend math (`team-purse-snapshot.ts` & `lib/auction/src/purse-protection.ts`) is **correct**.
  2. `Squad.tsx` (L81, L151–180, L241) and `Scout.tsx` (L115–176, L420) call `formatShortIndianRupee` / `formatIndianRupee` **without passing `unit`** (`resolveAuctionUnit(tournament?.auctionUnit)`), rendering points tournaments with `₹` / `L` / `Cr`, and use `futureReservePurse ?? reservePurse` inconsistently. (By contrast, `PreAuctionWarRoom.tsx` and `InterLotCommandCenter.tsx` pass `unit` properly.)
  3. `OwnerRoute.tsx` (L83–88) fetches `useGetTeam` once without SSE invalidation on `sold`/`re-auction`/`purse_booster` when fallback paths trigger.
- **Dependencies:** Independent of engine; grouped with **Issue 04** in Phase 2.
- **Proposed Resolution:** Pass `unit` consistently in `Squad.tsx` and `Scout.tsx`, align `reservePurse` vs `futureReservePurse` labeling/usage, and invalidate/sync `useGetTeam` cleanly from SSE deltas without introducing any second purse calculation engine.
- **Readiness:** **`READY FOR IMPLEMENTATION`**

---

### ISSUE 10 — Operator Panel V1 and V2 Consolidation
- **Original Problem Reported:** Two divergent Operator Panels (`V1` and `V2`) cause operational inconsistency. Goal: bring V1 to full parity and eventually remove V2.
- **Verified Root Cause (`CONFIRMED`):**
  - `auction-operator-router.tsx` switches lazily between `auction-operator.tsx` (V1) and `auction-operator-v2.tsx` (V2).
  - V2-only features (`StageAuctioneerPrompterRadar`, unified `BroadcastStudioDrawer` with interactive LED stage pool filters `ALL/AVAIL/SOLD/UNSOLD/RET` + category/team filters) are absent or split in V1.
  - **6 existing test suites** directly read or assert against `auction-operator-v2.tsx` on disk.
- **Dependencies:** Must run **last (Phase 5)** after Phases 1–3 stabilize V1 features.
- **Proposed Resolution:** Migrate V2-only features into V1 first, route all tournaments to V1 after live parity sign-off, migrate the 6 test suites, and only then remove `auction-operator-v2.tsx` under explicit final approval. **Do NOT delete V2 prematurely.**
- **Readiness:** **`READY AFTER ADDITIONAL TESTS`**

---

### ISSUE 11 — Manual Bidding Is Too Slow Despite Good Internet
- **Original Problem Reported:** Sequential rapid clicks in Manual Bidding (₹10,000 → ₹20,000 → ₹30,000 → ₹40,000) respond so slowly that live floor bidding reaches ₹80,000–₹90,000 first.
- **Verified Root Cause (`CONFIRMED`):**
  1. **Backend Synchronous Rebuild:** `POST /auction/manual-bid` (`auction.ts` L3235) calls `await broadcastState(tid)`, synchronously invalidating cache, rebuilding the full tournament snapshot (`buildAuctionStateInner`), and emitting full `auction_state` SSE — unlike `POST /auction/bid`, which returns immediately via `broadcastBidDelta` (`L1190–1215`) and warms cache asynchronously.
  2. **Frontend Click Blocking:** `ManualBiddingDialog.tsx` (`L423–467`) drops clicks while `inFlightRef.current || isMutating`, forcing the operator to wait for full round-trips between taps.
  3. **Duplicate History Refetches:** `syncAfterMutation` (`L316–318`) AND `useEffect` on `currentRevision` (`L178–184`) trigger **two** `GET /auction/manual-bids` requests on every single bid click.
  4. **Idempotency Replay Edge Case (2nd-Pass Finding):** `auction.ts` L2982–2986 / L3068–3072 checks `existingEntry.playerId === session.currentPlayerId && existingEntry.roundId === session.manualBidRoundId`, returning a false `409 idempotency_conflict` if a lost-ACK retry arrives after the player/round advances.
- **Dependencies:** Coupled with **Issues 01 & 06** in Phase 1.
- **Proposed Resolution:** Implement lightweight `manual_bid` delta broadcast + async cache warm, direct `committedEntry` history cache upsert, single-flight FIFO client queue with `SOLD/UNSOLD` lock while non-empty, `manual_bid` revision-gated SSE handler supporting downward corrections, and safe idempotency replay check.
- **Readiness:** **`READY FOR IMPLEMENTATION`** (Requires live runtime before/after latency benchmarking).

---

## D. Critical Manual Bidding Architecture

This section defines the complete technical contract for Phase 1 (**Issues 01, 11, 06**).

### 1. Effective Base Price Resolution (Issue 01)
- **Why `players.basePrice` Must Never Be Mutated:** `players.basePrice` is the catalog/registration base value used for reporting, audit trails, and auction resets. Mutating it on re-auction destroys historical accuracy.
- **Precedence Across All 6 Auction Paths:**

| Auction Path | Backend Opening Resolver | Expected Effective Floor (`effectiveBasePrice`) |
| :--- | :--- | :--- |
| **1. Normal Auction (`next-player`)** | `resolveOpeningBid({ strategy: null })` | `category.minBid > 0 ? category.minBid : player.basePrice` |
| **2. Bulk Unsold (`reset_defaults`)** | `resolveOpeningBid({ strategy: "reset_defaults" })` | `category.minBid > 0 ? category.minBid : tournament.minBid` |
| **3. Bulk Unsold (`keep_existing`)** | `resolveOpeningBid({ strategy: "keep_existing" })` | `category.minBid > 0 ? category.minBid : player.basePrice` |
| **4. Bulk Unsold (`fixed`, e.g. ₹10,000)** | `resolveOpeningBid({ strategy: "fixed", fixedAmount })` | `fixedAmount` (overrides both `category.minBid` and `player.basePrice`) |
| **5. Single-Player Re-Auction (`re-auction-player`)** | `resolveSinglePlayerReAuctionBid(...)` | Custom `startingBid` (if provided) → else `player.basePrice` (`startFromBase=true`) → else `player.soldPrice ?? player.basePrice` |
| **6. Reset / Reset-Trial (`reset` / `reset-trial`)** | Clears `reAuctionStrategyJson = null`, `manualBiddingStage = null` | Reverts cleanly to Normal Auction precedence; `players.basePrice` intact |

- **Required Alignment in `manual-bidding/start`, `manual-bid`, & UI:**
  1. When `next-player` or `re-auction-player` loads a player, `session.currentBid` holds the authoritative opening price (`openingBid`) and `auction_player_events.basePrice` logs it.
  2. `POST /manual-bidding/start` (`auction.ts` L2751–2756) **MUST NOT clamp `session.currentBid` upward to `player.basePrice`**. When `!hadPreviousLeader && session.currentBid != null && session.currentBid > 0`, `openingAmount = session.currentBid`.
  3. The `"start"` entry inserted into `auction_manual_bid_entries` (`auction.ts` L2850) already persists `amount: openingAmount` for the active `roundId`. `POST /manual-bid` (`L3117`) and `buildAuctionStateInner` should resolve `effectiveBasePrice` from the active `"start"` entry (or `session.currentBid` prior to manual start / `resolveOpeningBidForPlayer`) instead of raw `txPlayer.basePrice`.
  4. `ManualBiddingDialog.tsx` (`L231–234`) and `use-led-view.ts` (`L661`) must read `state.effectiveBasePrice ?? currentPlayer?.basePrice ?? tournament?.minBid ?? 0`.

### 2. Eliminating the `broadcastState` Bottleneck & Duplicate History Fetches (Issue 11)
- **Current Flow (Slow):**
  `Click` → `inFlightRef` lock → `POST /manual-bid` → Postgres tx (`rev: R → R+1`) → **`await broadcastState(tid)`** (full DB queries + serialization) → HTTP full state → `syncAfterMutation` (`invalidateQueries(manual-bids)`) + `useEffect(rev)` (`invalidateQueries(manual-bids)` = **2 redundant `GET /manual-bids` calls**).
- **Target Flow (Fast & Authoritative):**
  1. Inside `POST /manual-bid` transaction, `.insert(auctionManualBidEntriesTable).values(...).returning()` returns `committedEntry`.
  2. Outside transaction: call `broadcastManualBidDelta(tid, { ... })`:
     - `invalidateStateCache(tid)`
     - `eventVersion = await emitManualBidEvent(tid, { playerId, roundId, currentBid: amount, currentBidTeamId: null, manualBiddingStage: "bidding", revision: committedMeta.resultingRevision, action, lastAction, committedEntry })` using `nextEventVersion(tid, committedMeta.resultingRevision)`
     - `void getCachedOrBuildState(tid).catch(...)` (**async** background cache warm — never awaited by HTTP ACK!)
     - Return `{ bidAck: true, eventVersion, revision: committedMeta.resultingRevision, currentBid: amount, currentBidTeamId: null, manualBiddingStage: "bidding", committedEntry, lastAction }`
  3. **Zero Per-Bid `GET /manual-bids` Refetch:** `ManualBiddingDialog` upserts `committedEntry` (by `id` / `sequenceNo`) directly into React Query cache (`getGetManualBidHistoryQueryKey(tournamentId)`). Full `GET /manual-bids` runs **only** on dialog mount, `manualBidRoundId` change, or SSE sequence gap recovery.

### 3. Downward Correction Compatibility & Monotonic Revision Rules (Issue 06 + 11)
- **Critical Guard:** `shouldApplyBidDelta` (`lib/auction/src/auction-bid-sync.ts` L76–98) rejects `incomingBid <= existingBid`. That is intentional for online team quick-bids, **but MUST NOT be applied to `type: "manual_bid"` / `action: "correction"`**.
- **Rule:**
  - `type: "manual_bid"` (both HTTP ACK and SSE envelope) is gated **strictly by monotonic `eventVersion` / `revision`** (`incomingVersion >= cachedVersion`, rejecting only stale `incomingVersion < cachedVersion`).
  - If `action === "correction"` and `eventVersion > cachedVersion`, client accepts the lower `currentBid` immediately.
- **One-Tap Correction UX:** Add a **"Step Back (`₹prev`)"** button in Zone 1 of `ManualBiddingDialog` showing the last valid `previousAmount` from `manualHistory`, enabled only when `!inFlight && pendingQueue.length === 0 && hasRecordedBid && previousAmount >= effectiveBasePrice`. Keeps the full audit correction popover intact for arbitrary valid corrections.

### 4. Single-Flight FIFO Queue Design & 8 Edge-Case Scenarios
- **Never Use Parallel HTTP Bid Requests:** Concurrent `POST /manual-bid` calls with identical `expectedRevision` would collide in PostgreSQL and fail with `409 stale_revision`.
- **Single-Flight FIFO Queue Contract:**
  - Maintain `pendingQueueRef` holding exact-target intents (`{ amount, source: "chip" | "step" }`) and `inFlightRef` (at most **1** HTTP request in flight).
  - **Exact-Target Chips vs Relative Steps:** Numbered ladder chips (`[20k]`, `[30k]`, `[40k]`) enqueue exact targets; a `+Step` action computes its target from `lastQueuedAmount ?? serverCurrentBid` at click time.
  - **Optimistic Pending Display vs Authoritative State:** UI may display a *"Pending / Confirming..."* indicator at `queueTailAmount`, while **`serverCurrentBid`** remains clearly authoritative.
  - **SOLD / UNSOLD Safety Lock:** `canSell` and `canMarkUnsold` MUST require `pendingQueue.length === 0 && !inFlight && !isMutating` so a player can **never** be sold at an unconfirmed queued bid.
  - **Idempotency Replay Fix (`auction.ts` L2981–2996 & L3068–3073):** Scope `idempotency_conflict` strictly to differing request parameters (`action` or `amount` mismatch, or caller retrying in a *new* round with an old key). If `existingEntry` already committed with identical `(action, amount)` in its original `(playerId, roundId)` and the round has since moved on, return benign `idempotentReplay: true` (or `stale_round_already_committed`) rather than a false `idempotency_conflict`.

**Verified State Transitions Across All 8 Concurrency & Failure Scenarios:**

| # | Scenario | Client & Server Behavior | Invariant Preserved |
| :--- | :--- | :--- | :--- |
| **1** | **5 rapid clicks** (`10k→20k→30k→40k→50k`) | Enqueued `[10k..50k]`; dispatched strictly 1-by-1 (`rev 10→11→12→13→14→15`); `SOLD/UNSOLD` disabled until queue empties. | Strict serial `expectedRevision` chain; zero out-of-order bids. |
| **2** | **1st response delayed** while clicking `20k`, `30k` | `20k`, `30k` stay queued behind `inFlight` Req #1; Req #2 only dispatches after Req #1 settles and provides `rev=11`. | Zero premature `409 stale_revision` storms. |
| **3** | **Accidental double-click** on same chip | Client queue tail-dedup ignores duplicate identical target; server `validateManualFloorBid` (`amount <= currentBid`) & `clientRequestId` provide backup guard. | Zero double jumps from click bounce. |
| **4** | **Network disconnects mid-bid** | Fetch rejects; `pendingReqRef` keeps `clientRequestId` for retry; **unsubmitted items in `pendingQueue` are cleared/paused** with connection banner. | Prevents stale stacked clicks firing blindly upon reconnect. |
| **5** | **Server commits (`10→11`), HTTP ACK lost** | Either SSE `manual_bid(rev=11)` advances client, OR client retry with same `clientRequestId` hits `existingEntry` and receives `{ idempotentReplay: true }`. (Fixed replay guard avoids false `409` if state moved to `rev=12`.) | Zero duplicate entries; zero lost commits. |
| **6** | **Second authorized operator bids concurrently** | Operator B wins `lockAuctionMutation`; Operator A receives `409 stale_revision`, **flushes `pendingQueue` immediately**, and syncs `auction_state` + `manual-bids`. | Single Postgres winner; Operator A never stacks stale clicks onto B's bid. |
| **7** | **Stale HTTP response (`rev=11`) arrives after SSE (`rev=12`)** | `decideBidMutationApply(12, result)` sees `11 < 12` → `reject_stale`. Client stays at `rev=12`. | No UI/state regression. |
| **8** | **Operator corrects incorrect bid (`90k→70k`)** | Unsubmitted queued bids drop locally; if `90k` is committed, `Step Back` waits for `inFlight === false`, sends `action: "correction", expectedRevision: R`, inserts append-only audit row, emits `manual_bid(rev=R+1)`. | Append-only audit log intact; `manual-sell` locks at `70k`. |

### 5. Non-Negotiable Manual Bidding Invariants
- Never remove `lockAuctionMutation(tx, tid)` or `.for("update")`.
- Never bypass `expectedRevision` or `clientRequestId` uniqueness.
- Never delete or mutate rows in `auction_manual_bid_entries`.
- Never enable `SOLD` / `UNSOLD` while `pendingQueue.length > 0` or `inFlight === true`.

---

## E. Display & Broadcast Architecture

### 1. Existing State Channels
1. `auction_sessions.displayOverlay`: `"team" | "player" | "top5" | "banner" | null` (+ `displayPlayerFilter`, `teamPurseViewActive`, `fortuneWheelActive`, `displayCountdown`, `lastLedToastJson`).
2. `auction_sessions.obsContextJson` (`presentationContext` with CAS `revision`): `{ context, sponsorMode, prize, ribbonBrandSeq, revision }`.
3. Transient SSE (`POST /scoring/sponsor-media/cue`): `{ type: "sponsor_media", sponsorMedia, sponsorDisplayTokens }` (currently OBS-only, not persisted in DB).

### 2. Current 4-Screen Trigger Compatibility Matrix

| Trigger / Mode | Main LED (`V1` & `Ipl`) | Side LED | OBS V2 (`BroadcastStage`) | Ribbon LED | Known Conflicts |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Player Intro / Live Lot** | Player card (`bidding`/`awaitingNext`) | `SidePlayerProfilePanel` / `IplSidePlayerStage` | `AUCTION` lower-third; center camera cutout (`y:96–880`) clear | Live lot ticker | `liveAuctionSessionWrite` clears `displayOverlay` & resets `context: "auction"`. |
| **Sold / Unsold** | 5s outcome slam (`LED_OUTCOME_DISPLAY_DURATION_MS`) | `SideEffectsLayer` outcome | `BroadcastDirector` outcome + `BroadcastMessageV2` | `SOLD` / `UNSOLD` event | Ribbon `manualTriggerKey` / reconnect can cancel outcome early (`use-ribbon-controller.ts` L123–129, L224–250). |
| **Team Details / Purse** | `displayOverlay="team"` / `teamPurseViewActive` | Fallback idle/cycle (`REQUIRES RUNTIME VERIFICATION`) | `context="team_roster"` (separate trigger!) | Separate Ribbon popover | LED "Teams" does not sync OBS or Ribbon. |
| **Custom Banner** | `displayOverlay="banner"` (hides BidWar default when custom URL exists) | Fallback/Banner (`REQUIRES RUNTIME VERIFICATION`) | `context="banner"` (separate trigger) | Conditional banner | Issue 07: No option to choose Default BidWar Banner when custom banner is uploaded. |
| **BidWar Branding** | Only fallback when no custom banner | Same fallback | Corner chrome only | 8s stinger via `ribbonBrandSeq` | `ribbonBrandSeq` ignored by Main LED, Side LED, OBS. |
| **Individual Sponsor** | Not targeted on live stage | Rotation only (`SideSponsorPanel`) | `sponsorMode` / `sponsor_media` | `TeamSponsorShowcaseState` | No unified `(logo, name, heading, details)` 4-screen takeover; `sponsorLogos` lacks `heading`/`details` schema fields. |
| **Sponsor Parade / Showcase** | Ignored | Rotation only | `IplSponsorPresentation` (`parade`/`showcase`) | Separate Ribbon showcase | `sponsorMode` ignored by LEDs; `sponsor_media` non-persistent across reconnects. |
| **Fortune Wheel** | `FortuneWheelOverlay` | `REQUIRES RUNTIME VERIFICATION` | Mapped in `BroadcastDirector` | Announcement | **Precedence Bug:** At `use-led-view.ts` L617–620, any active `displayOverlay` hides `fortuneWheelActive`. |
| **Purse Booster** | Non-blocking top `PurseBoosterLedOverlay` (~10s TTL) | `REQUIRES RUNTIME VERIFICATION` | Mapped in adapter | Queued Ribbon event | Coexists cleanly on Main LED. |

### 3. Unified Display Precedence, Activation, Clearing & Reconnect Model
1. **Precedence Order (Highest → Lowest):**
   1. `outcome` (`sold` / `unsold`, 5s auto-expire) — superseded immediately if operator pushes a new Global Banner/Sponsor/BidWar takeover or `next-player`.
   2. `fortuneWheel` (`fortuneWheelActive === true`) — **must take precedence over stale `displayOverlay`**.
   3. `break` / `preAuction` (`displayCountdown` active).
   4. `paused` (`session.status === "paused"`).
   5. **Global Takeover (`presentationContext.globalBranding` / `bannerVariant` / `displayOverlay`)**:
      - `custom_banner` vs `default_bidwar_banner` (Issue 07).
      - `global_sponsor` (`{ sponsorId/index, name, logoUrl, heading, details }`, Issue 08A).
      - `global_bidwar` (`{ heading, info, seq }`, updating `ribbonBrandSeq` in lockstep for Ribbon compatibility, Issue 08B).
      - Surface-specific views (`team`, `player`, `top5`, `team_roster`, `prize`).
   6. `bidding` / `awaitingNext` / `idle` (with non-blocking `PurseBoosterLedOverlay` on top).
2. **OBS Camera-Safe vs Full Takeover Rule:** Preserve `y: 96–880` transparent camera cutout during `AUCTION` bidding; render full-screen 1920×1080 takeovers **only** for explicit takeover states (`banner`, `global_sponsor`, `global_bidwar`, `team_roster`, `top5`/`player_pool`).
3. **SSE Reconnect Persistence:** Storing `globalBranding` and `bannerVariant` inside `auction_sessions.obsContextJson` ensures initial `GET /auction/state` and SSE reconnect snapshots restore the exact active takeover on all 4 screens without dropped transient events.

---

## F. Team Owner App

1. **Navigation Locking During Manual Floor Bidding (Issue 04):**
   - **Verified Safe Separation:** `LiveBid.tsx` already locks bidding controls via `!isManualFloorMode` (`L2660`, `L2731`), and `POST /auction/bid` rejects online bids on the server with `409 manual_bidding_active` (`auction.ts` L2021–2027).
   - **Fix:** Update `isPlayerOnAuctionStage` (or introduce `isNavigationLocked`) in `artifacts/owner-app/src/lib/auction-stage.ts` so `OwnerRoute.tsx` (`L188–233`) and `LiveBid.tsx` (`L2665`) only lock `Squad`, `Scout`, and `War Room` when **online owner bidding is active** (`status === "active" && !!currentPlayer && !manualBiddingStage && ownerBiddingEnabled !== false`).
2. **Backend Authorization Safeguards (Untouched):**
   - Verified owner session cookie/code, `ownerBiddingEnabled`, `team.isBiddingEnabled`, self-bidding prohibitions, trial team gates, squad/category slot caps, and `maxAllowedBid` in `auction.ts` (`L1960–2180`) remain 100% enforced.
3. **Points vs Rupees Formatting & Reserve Purse Alignment (Issue 09):**
   - Authoritative backend values (`team-purse-snapshot.ts`, `lib/auction/src/purse-protection.ts`): `effectiveCapacity = purse + bonusPurse`, `purseRemaining = max(0, effectiveCapacity - purseUsed)`, `reservePurse` (for post-current-lot remaining mandatory slots), `futureReservePurse` (for all unfilled slots), `maxAllowedBid = max(0, purseRemaining - reservePurse)`.
   - **Fixes Required:**
     - Pass `unit = resolveAuctionUnit(tournament?.auctionUnit)` to `formatShortIndianRupee` / `formatIndianRupee` in `Squad.tsx` (`L151–180`, `L241`) and `Scout.tsx` (`L115–176`, `L420`) — matching `PreAuctionWarRoom.tsx` and `InterLotCommandCenter.tsx`.
     - Align `Squad.tsx` (`L81`) and `Scout.tsx` (`L144`) reserve purse labels so `reservePurse` vs `futureReservePurse` are unambiguous and match Organizer/LiveBid figures.
     - In `OwnerRoute.tsx` (`L83–88`) & `owner-app/src/lib/sync-auction-sse.ts`, ensure `useGetTeam` / `teamPurses` invalidate cleanly on `sold`, `unsold`, `re-auction`, and `purse_booster` SSE events.

---

## G. V1 vs V2 Consolidation

> **CRITICAL GATE:** **Do NOT delete or deprecate `auction-operator-v2.tsx` yet.** Deletion may only occur in Phase 5 after V1 achieves verified live parity and all 6 V2-coupled test suites are migrated.

### 1. Feature Parity & V2-Only Inventory

| Feature | V1 (`auction-operator.tsx`) | V2 (`auction-operator-v2.tsx`) | Action Required |
| :--- | :--- | :--- | :--- |
| Core Auction Flow, Manual Bidding (`ManualBiddingDialog`), Re-Auction (`ReAuctionDialogs`), Draw Sequence (`Manual`/`Random`/`Order`), Ribbon Popover | Yes (Shared) | Yes (Shared) | None — already shared. |
| **`StageAuctioneerPrompterRadar`** (scarcity, inflation, liquidity, team distress alerts via `/api/intelligence/stage-prompter/:tid`) | **Missing** | **Yes** (`L192–260, L1786`) | **Migrate to V1.** |
| **`BroadcastStudioDrawer`** (3-tab LED/OBS/Intermission drawer + interactive LED stage player pool filter: `ALL/AVAIL/SOLD/UNSOLD/RET`, category, team) | **Partial** (split inline/popover controls, no unified stage filter) | **Yes** (`broadcast-studio-drawer.tsx`) | **Adopt/mount in V1** + add Global Sponsor/BidWar/Banner controls. |
| Layout density, shortcuts (`[N]`, `[Space]`, etc.) | Classic V1 layout | Compact V2 layout | Keep V1 ergonomics while adding missing drawers/panels cleanly. |

### 2. Complete Affected File & Test Dependency List for Future V2 Removal
- **Routing & Settings:**
  - `artifacts/auction-platform/src/components/auction/auction-operator-router.tsx` (lazy import + `auctionOperatorVersion === "v2"` branch)
  - `artifacts/auction-platform/src/pages/tournament-settings.tsx` (`L277, L773, L2288–2311` V1/V2 selector)
- **Test Suites Directly Reading or Asserting Against `auction-operator-v2.tsx`:**
  1. `artifacts/auction-platform/src/pages/__tests__/operator-mobile-parity.test.ts`
  2. `artifacts/auction-platform/src/lib/__tests__/manual-bidding-operator.test.ts`
  3. `artifacts/auction-platform/src/pages/__tests__/operator-draw-sequence-mode.test.ts`
  4. `artifacts/auction-platform/src/pages/__tests__/p2-operator-prompter-and-owner-tactical.test.ts`
  5. `artifacts/auction-platform/src/lib/__tests__/public-light-theme-boundaries.test.ts`
  6. `artifacts/auction-platform/src/pages/__tests__/re-auction-dialogs.test.ts`

### 3. Safe Migration Order
1. Port `StageAuctioneerPrompterRadar` and `BroadcastStudioDrawer` (with Phase 3 Banner/Sponsor/BidWar controls) into `auction-operator.tsx` (V1).
2. Execute live runtime parity verification on V1 (desktop + `390×844` mobile).
3. Default all new and legacy tournaments in `auction-operator-router.tsx` and `tournament-settings.tsx` to V1.
4. Update the 6 test suites to target V1, verify full Vitest + `typecheck` + `check:boundaries` pass, and remove `auction-operator-v2.tsx`.

---

## H. Consolidated Implementation Roadmap

### Phase 1 — P0 Auction Engine Safety (Issues 01, 11, 06)
- **Scope:** Authoritative `effectiveBasePrice` across all opening/manual paths (01); lightweight `manual_bid` delta broadcast + async cache warm + `manual_bid` monotonic revision SSE gate + FIFO client queue + direct history upsert + idempotency replay fix (11); one-tap `Step Back` downward correction UX (06).
- **Dependencies:** None (must land first; 06 depends on 11's `manual_bid` gate).
- **Files Likely to Change:** `artifacts/api-server/src/routes/auction.ts`, `artifacts/api-server/src/lib/auction-events.ts`, `lib/auction/src/auction-bid-sync.ts`, `artifacts/auction-platform/src/lib/sync-auction-sse.ts`, `artifacts/auction-platform/src/components/auction/manual-bidding-dialog.tsx`, `artifacts/auction-platform/src/lib/led-view/use-led-view.ts`.
- **Acceptance Criteria:** Re-auctioned ₹10,000 player opens & sells at ₹10,000 while `players.basePrice` remains ₹75,000; rapid 5-bid sequence emits serial `R+1..R+5` with `<= 1` `GET /manual-bids` call; downward `Step Back` updates all clients & locks `manual-sell` accurately.
- **Performance Targets *(Targets Only — Not Measured Results)*:** Manual bid HTTP ACK `< 120ms` p95 on local/good internet (removing full `buildAuctionStateInner` from critical path); zero redundant `GET /manual-bids` per click.
- **Regression Tests:** All tests in Section I (Manual Bidding + Effective Base Value).
- **Rollback Strategy:** Revert `POST /manual-bid` to `await broadcastState(tid)` and disable client FIFO queue/upsert; zero DB schema rollback required.
- **Release Gate:** Zero Vitest failures + live 10-tap rapid-bid + correction + unsold-reauction verification.

### Phase 2 — P1 Team Owner App (Issues 04, 09)
- **Scope:** Unlock Owner App navigation tabs during manual floor bidding (04); fix `auctionUnit` (`points` vs `rupees`), reserve purse alignment, and `OwnerRoute` SSE invalidation (09).
- **Dependencies:** Independent of Phase 1 (can run in parallel).
- **Files Likely to Change:** `artifacts/owner-app/src/lib/auction-stage.ts`, `artifacts/owner-app/src/screens/OwnerRoute.tsx`, `LiveBid.tsx`, `Squad.tsx`, `Scout.tsx`, `artifacts/owner-app/src/lib/sync-auction-sse.ts`.
- **Acceptance Criteria:** Owners switch freely between `Live`, `Squad`, `Scout`, `War Room` during `manualBiddingStage`; online bid button remains disabled and `POST /auction/bid` still returns `409`; `Squad`/`Scout` match `GET /auction/purses` and display `"Pts"` in points tournaments.
- **Rollback Strategy:** Client-only revert inside `artifacts/owner-app`.
- **Release Gate:** Owner App unit/integration tests + live dual-mode (`rupees` & `points`) walkthrough.

### Phase 3 — P1 Display & Broadcast Synchronization (Issues 07, 08, 05, 03)
- **Scope:** Custom vs Default BidWar Banner choice (07); unified `globalBranding` (Individual Sponsor + Global BidWar) in `obsContextJson` across all 4 screens (08); Ribbon reconnect & `manualTriggerKey` cleanup fix (05); OBS trigger-by-trigger sync audit & full-takeover layering preserving camera cutout (03).
- **Dependencies:** Issue 03/08 require live OBS `/obs/v2` & `/obs/lab` verification; Issue 05 requires Team-vs-Auto Ribbon runtime trace.
- **Files Likely to Change:** `artifacts/api-server/src/routes/auction.ts`, `artifacts/auction-platform/src/lib/presentation-context.ts`, `artifacts/auction-platform/src/lib/led-view/use-led-view.ts`, `EffectsLayer.tsx`, `IplEffectsLayer.tsx`, `SideEffectsLayer.tsx`, `BroadcastStage.tsx`, `use-ribbon-controller.ts`, `ribbon-event-engine.ts`, Operator Studio UI.
- **Acceptance Criteria:** All 4 screens display targeted Sponsor (`logo`, `name`, `heading`, `details`), BidWar Branding, and selectable Custom/Default Banner; Fortune Wheel preempts stale overlays; Ribbon events run full duration without vanishing; `ribbon-bidwar-trigger.test.ts` stays green.
- **Rollback Strategy:** `obsContextJson` additions are optional JSON keys; older clients ignore them safely.
- **Release Gate:** `/browser` 4-screen capture + SSE disconnect/reconnect test.

### Phase 4 — LED Visual & Viewport Verification (Issue 02)
- **Scope:** Live `/browser` measurements on Main LED and Side LED across target aspect ratios and preview modes; minimal CSS/clamp adjustments.
- **Dependencies:** Live server + Phase 3 display updates.
- **Files Likely to Change:** `display-tv-mode.css`, `broadcast-canvas.css`, `use-canvas-scale.ts`, `EffectsLayer.tsx`, `IplEffectsLayer.tsx`, `SideEffectsLayer.tsx`.
- **Acceptance Criteria:** Readable typography and unclipped cards at `1920×1080`, `1280×720`, `1024×768`, and wide/tall LED strip dimensions; protected public/scoring pages untouched.
- **Release Gate:** `/browser` screenshot verification across all target viewports.

### Phase 5 — P2 Operator Panel Consolidation (Issue 10)
- **Scope:** Migrate `StageAuctioneerPrompterRadar` and `BroadcastStudioDrawer` (with Phase 3 triggers) into V1; verify V1 live parity; migrate 6 V2-coupled test suites; deprecate/remove V2 only upon final sign-off.
- **Dependencies:** Phases 1–4 complete and verified.
- **Files Likely to Change:** `auction-operator.tsx` first; later `auction-operator-router.tsx`, `tournament-settings.tsx`, `auction-operator-v2.tsx`, and the 6 test files in Section G.2.
- **Acceptance Criteria:** Zero missing V2 features in V1; `pnpm run typecheck`, `pnpm run check:boundaries`, and full Vitest suite pass with V2 removed.
- **Release Gate:** Full end-to-end tournament dry run on V1 only.

---

## I. Mandatory Test Matrix

| Test Category | Mandatory Cases |
| :--- | :--- |
| **Manual Bidding Concurrency** | (1) 5 rapid clicks (`R+1..R+5`, 1 in-flight); (2) Delayed 1st HTTP response holds #2..#5 in queue; (3) Double-click same chip dedupes to 1 bid; (4) Network drop clears unsubmitted queue & preserves `clientRequestId`; (5) Lost HTTP ACK + retry replays cleanly even if round advanced; (6) Concurrent 2nd operator `409` flushes queue & syncs state; (7) Stale HTTP ACK (`rev=11`) rejected after SSE (`rev=12`); (8) Downward `correction` (`90k→70k`) accepted by `manual_bid` gate, appended to `auction_manual_bid_entries`, and locks `manual-sell` at `70k`. |
| **Effective Base Value** | Normal auction, Bulk Unsold (`keep_existing`, `reset_defaults`, `fixed: 10000`), Single-Player Re-Auction (`startingBid: 10000 < basePrice: 75000`), Category Min Bid, and Post-Reset: verify `next-player`, `manual-bidding/start`, `manual-bid`, `ManualBiddingDialog` chips, and LED match `effectiveBasePrice` while `players.basePrice` remains unchanged. |
| **Owner App Permissions & Math** | Navigation (`Squad`, `Scout`, `War Room`) unlocked during `manualBiddingStage`; `LiveBid` bid buttons disabled; `POST /auction/bid` returns `409 manual_bidding_active`; `points` vs `rupees` formatting & `reservePurse` match `GET /auction/purses` across all 4 tabs; `OwnerRoute` refreshes after `sold`/`re-auction`/`purse_booster`. |
| **Display & Broadcast** | Custom vs Default BidWar Banner toggle; Individual Sponsor (`logo`, `name`, `heading`, `details`) & BidWar Branding across Main LED, Side LED, OBS V2, and Ribbon; SSE reconnect restores active `globalBranding`; `fortuneWheelActive` preempts stale `displayOverlay`; OBS camera-safe cutout preserved in `AUCTION` mode; Ribbon Team-vs-Auto events complete full duration across reconnects (`ribbon-bidwar-trigger.test.ts` & `ribbon-event-engine.test.ts` pass); LED readable at `1920×1080`, `1280×720`, `1024×768`, `1536×384`. |
| **V1 Consolidation** | V1 Prompter Radar + `BroadcastStudioDrawer` + stage pool filters + mobile `390×844` parity + legacy `?v=2` tournaments routed safely + `pnpm run typecheck` + `pnpm run check:boundaries` + Vitest suite green. |

---

## J. Security, Data Integrity & Non-Negotiable Invariants

Every future implementation **MUST** keep the following mechanisms completely intact:
1. **`lockAuctionMutation(tx, tid)`:** PostgreSQL advisory transaction lock serializing all mutations per tournament.
2. **Row-Level `FOR UPDATE` Locking:** `.for("update")` on `auction_sessions` inside bid/sell/unsold/manual transactions.
3. **`expectedRevision` Optimistic Concurrency:** SQL `WHERE COALESCE(revision, 0) = expectedRevision` CAS checks.
4. **`clientRequestId` / `bidIdempotencyKeys` Durability:** Unique idempotency enforcement preventing duplicate financial/bid mutations on retries.
5. **`auction_manual_bid_entries` Append-Only Audit History:** Never update or delete historical manual bid/correction rows.
6. **`auditLog`:** Critical/warning audit entries on manual bids, corrections, sells, unsolds, re-auctions, and takeovers.
7. **Purse Protection (`lib/auction/src/purse-protection.ts`, `team-purse-snapshot.ts`):** Mandatory slot reserve & `maxAllowedBid` enforcement on both `bid` and `manual-sell`.
8. **Atomic Team Purse Updates:** SQL `COALESCE(purse_used, 0) + soldAmount` and clamped reversals (`GREATEST(0, ...)`).
9. **Owner Bidding Authorization (`auction.ts` L1960–2180):** Verified owner session/code, `ownerBiddingEnabled`, `team.isBiddingEnabled`, `manualBiddingStage != null` block (`409`), self-bidding guards, trial team limits, and squad/category caps.
10. **SSE Monotonic Event Versioning (`auction-events.ts`):** Redis Lua `eventVersion >= dbRev` and 500-event replay buffer.
11. **Stale Mutation Rejection (`auction-bid-sync.ts` / `sync-auction-sse.ts`):** Monotonic `eventVersion` gating preventing late HTTP ACKs from regressing live UI state.
12. **Protected Surfaces (`AGENTS.md` / `GEMINI.md`):** Auction & Sports Scoring sibling independence, global member identity `mem_*`, and no regressions to public `/`, live scoring pads, or OBS/Owner protected workflows.

---

## K. Runtime Verification & Browser Testing

### 1. Audit Limitation Recorded
During both audit passes, `/browser` verification against `http://localhost:3000` and `http://localhost:5173` confirmed **no running BidWar server was available** (`net::ERR_CONNECTION_REFUSED` on `:5173` and `:3000/api`; `:3000` served only an unrelated cached Service Worker shell). Consequently:
- **Live UI measurements (Main LED & Side LED)** are **PENDING**.
- **OBS trigger-by-trigger runtime verification** is **PENDING**.
- **Ribbon Team-vs-Auto event runtime verification** is **PENDING**.
- **Manual bidding before/after millisecond latency benchmarking** is **PENDING**.

### 2. Environment, Startup & Routes for Future `/browser` Verification
- **Environment Setup:** Copy `.env.example` → `.env` with `BIDWAR_ENV=local`, `NODE_ENV=development`, `DATABASE_URL`, `DIRECT_DATABASE_URL`, `SESSION_SECRET` (≥32 chars), `ADMIN_PASSWORD`, and optional `REDIS_URL`.
- **Start Services:** `pnpm dev` from repository root (`PORT=3000` API + `auction-platform` + `owner-app` on `OWNER_APP_PORT=5174` at `/owner-app/`).
- **Seed Data:** `POST /api/seed-demo` (`X-Seed-Key: <ADMIN_PASSWORD>`) or organizer `POST /tournaments/:id/auction/demo-session`, ensuring both **rupees** and **points** tournaments with sold/unsold players, custom banner, and ≥2 sponsors.
- **Exact Routes & Viewports to Inspect with `/browser`:**
  - Operator V1 & V2: `/tournament/:id/operator?v=1` and `?v=2` (`1440×900` & `390×844`)
  - Main LED: `/tournament/:id/display` (`1920×1080`, `1280×720`, `1024×768`)
  - Side LED: `/tournament/:id/display/side` (`1024×768`, `1536×384`, `1920×1080`)
  - OBS V2 & Lab: `/tournament/:id/obs/v2` and `/tournament/:id/obs/lab` (`1920×1080`)
  - Ribbon LED: Ribbon display route (`1920×360` / configured ribbon dimensions)
  - Owner App: `/owner-app/` (`390×844` mobile & tablet)

---

## L. Known Risks, Open Questions & Unverified Assumptions

1. **Issue 02 Visual Cause:** Whether LED text shrinkage stems primarily from `use-canvas-scale.ts` uniform `Math.min` letterboxing, `preview-mode.ts` scaling, or specific `clamp(...)` CSS breakpoints requires live `/browser` inspection.
2. **Issue 03 OBS Split:** Which specific VNCL triggers were missing vs intentionally clipped to the OBS lower-third camera-safe zone needs runtime verification on `/obs/v2`.
3. **Issue 05 Team Trigger Ownership:** Need runtime payload trace of a Team-configured Ribbon event to confirm whether `clearRibbonActiveEvent` alone or an additional ownership check in `ribbon-event-engine.ts` drops it.
4. **Issue 01 `reset_defaults` vs `category.minBid`:** Operators expecting `reset_defaults` to force tournament `minBid` (₹10,000) when `category.minBid` is ₹50,000 should be guided to use `fixed` (`₹10,000`), as `reset_defaults` prioritizes `category.minBid`.
5. **Sponsor Metadata Fields (Issue 08):** `tournament.sponsorLogos` currently stores `name`, `type`, `url`; adding optional `heading` and `details` properties must remain backward-compatible with existing JSON entries.
6. **Pre-Existing Uncommitted Developer Changes:** At audit time, `git status` showed pre-existing local modifications in `sponsor-media-readiness.ts`, `auction.ts`, `sponsor-media.ts`, `context-resolver.ts`, `auction-obs-presentation.test.ts`, `auction-v2-adapter.ts`, `RibbonDisplayShell.tsx`, `use-auction-socket.ts`, `obs-lab-overlay.tsx`, `obs-v2-overlay.tsx`, and untracked `use-auto-display-session.ts`. Always inspect those before starting Phase 3/OBS work.

---

## M. Handover Instructions for Future AI Agents

Any AI agent (Antigravity or other) opening this repository to continue work **MUST** follow these 12 rules in order:

1. **Read This Master Document First:** Read `docs/auction/BIDWAR_AUCTION_MASTER_TECHNICAL_AUDIT.md` plus `.agents/skills/bidwar_architecture_skill/SKILL.md` before modifying any Auction-related file.
2. **Inspect Git State Immediately:** Run `git status` and `git log -n 15 --oneline` before planning or editing.
3. **Verify Which Phases Are Already Implemented:** Do **not** rely solely on this document's initial `"Not Implemented"` baseline — check the live source files for each phase (`manual-bidding-dialog.tsx`, `auction.ts`, `auction-stage.ts`, `Squad.tsx`, `obs-v2-overlay.tsx`, `auction-operator.tsx`, etc.).
4. **Cross-Check Source Code Over Assumptions:** Treat any discrepancy between this doc and actual source code as an indicator that code evolved; inspect the actual code before acting.
5. **Classify Progress Accurately:** Identify which issues (01–11) are completed, partially completed, or still pending before writing code.
6. **Never Reimplement Completed Fixes:** If a phase or issue is already implemented in the repository, verify it with tests rather than rewriting it.
7. **Never Overwrite Pre-Existing / Other Agents' Work:** Preserve unrelated working-tree edits (including existing OBS/sponsor-media work in flight) unless explicitly instructed otherwise.
8. **Preserve All Section J Invariants:** Never bypass `lockAuctionMutation`, `FOR UPDATE`, `expectedRevision`, `clientRequestId`, append-only `auction_manual_bid_entries`, `purse-protection`, or server owner-bidding guards.
9. **Run Relevant Tests Before & After Every Change:** Run targeted Vitest suites, `pnpm run typecheck`, and `pnpm run check:boundaries` before and after each phase.
10. **Use `/browser` When App Services Are Running:** For Issues 02, 03, 05, 07, 08, 10, and 11 benchmarks, launch the dev stack and inspect actual rendered UI/network timings with `/browser` before claiming runtime verification.
11. **Update This Document After Every Completed Phase:** Append/update phase completion status, changed file paths, observed test results, known limitations, and commit hashes directly in this file (or a clearly linked Phase Changelog section below).
12. **Do Not Delete V2 Early:** Keep `auction-operator-v2.tsx` intact until Phase 5 parity checks and all 6 V2-coupled test suites have been migrated and verified green.

---

### Phase Progress Tracker *(Update After Each Implementation Phase)*

| Phase | Issues | Status | Commit / Notes |
| :--- | :--- | :--- | :--- |
| **Phase 1 — P0 Engine Safety** | 01, 11, 06 | `VERIFIED (READY FOR REVIEW)` | Authoritative `effectiveBasePrice`, `manual_bid` SSE delta + async cache warm, single-tx `POST /manual-bid`, idempotency replay fix, FIFO client queue, one-click `Step Back`, and desktop/mobile dialog layout fixes verified live in `/browser` on Tournament 5 (`1440×900` & `390×844`). |
| **Phase 2 — P1 Owner App** | 04, 09 | `VERIFIED (READY FOR REVIEW)` | Unlocked Owner App navigation (`Squad`, `Scout`, `Desk` in `LiveBidHeader` + `isPlayerOnAuctionStage`) during manual floor bidding (`bidding`/`closed`) and disabled owner bidding; added `manual_bid` SSE delta & `team`/`scout` query invalidation; propagated `auctionUnit` (`Pt.`/`₹`) to `Squad`, `Scout`, `Completed`; displayed distinct `"Current Reserve"` & `"Reserved After Next Purchase"` in `Squad`/`Scout` and `"Reserve After Next"` in Operator V1. Verified live in `/browser` across Tournament 5 (`rupee`) and Tournament 4 (`points`) at `1440×900` & `390×844`. |
| **Phase 3 — P1 Display & Broadcast** | 07, 08, 05, 03 | `PENDING APPROVAL` | Issue 03/08/05 require `/browser` runtime check. |
| **Phase 4 — LED Visual Verification** | 02 | `PENDING APPROVAL` | Requires `/browser` viewport measurements. |
| **Phase 5 — P2 Operator Consolidation** | 10 | `PENDING APPROVAL` | Blocked on V1 parity & 6 test migrations. |
