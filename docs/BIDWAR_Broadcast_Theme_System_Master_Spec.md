# BIDWAR Broadcast Theme System — Master Specification

**Purpose:** The single, permanent, code-grounded reference document for planning, designing, implementing, and testing every BIDWAR broadcast theme across Main Live LED, Side LED, OBS / streaming outputs, and related public displays.

**Repository audited:** `tusharsaraswat1988/updatedbidwarcore`  
**Branch inspected:** `main`  
**Audit date:** 10 December 2026  
**Current baseline:** Production LED V1 (`components/display/v1/`), Side LED (`components/display/side/`), and OBS V2 (`components/broadcast/obs-v2/`). **Current active scope: Standardization of the existing theme system only (no new themes or IPL design in this phase).**

---

## 1. How to Use This Document & Classification Legend

Review this specification before designing, planning, implementing, or modifying any broadcast theme. A theme is not a colour palette or a redesigned main auction card—it is a complete broadcast art direction covering every screen state, overlay, sponsor slot, transition, asset fallback, and output target.

Every statement in this document is classified using one of these tags:

- **`[CODE CONFIRMED]`** — Directly observed in the repository source files listed in Section 13.
- **`[EXISTING BEHAVIOUR]`** — How the current production system behaves at runtime based on the audited code.
- **`[CONFIRMED GAP]`** — A verified discrepancy, missing persistence/sync, or hardcoded style found during the audit.
- **`[PLANNED STANDARDIZATION]`** — Target standardization architecture, persistence, selector, or tokenisation work in the current scope.
- **`[VERIFIED IMPLEMENTATION]`** — Standardization or theme work that has been implemented and visually verified via `/browser`.
- **`[VERIFY]`** — An area requiring further runtime tracing, product confirmation, or visual screenshots before implementation.

---

## 2. Product Goal & Dual-Selection Architecture `[PLANNED STANDARDIZATION]`

There must be **TWO independent organiser-level theme selections** at tournament scope:

### A. LED Theme (Single Unified Selection for All 3 LED Screens)
One selected **LED Theme** applies simultaneously to all three LED screens:
1. **Main Live LED** (`/tournament/:id/display`)
2. **Side LED Player screen** (`/tournament/:id/side-display` or `/side_display`, `?panel=player`)
3. **Side LED Sponsor screen** (`/tournament/:id/side-display` or `/side_display`, `?panel=sponsors`)

- These three LED screens must **never** independently select or drift into different themes.
- Changing the LED theme must update all three LED screens together.
- All three LED screens must consume the same LED theme tokens and visual rules.
- Never expose three separate LED theme selectors in organiser UI.

### B. OBS Theme (Independent Selection for Broadcast / Streaming)
**OBS** (`/tournament/:id/obs/v2`, `/obs/lab`, `/cricket/obs/v2`) has its own **independent** theme selection:
- The organiser can select an OBS theme different from the LED theme.
- Changing the OBS theme must **not** change the LED theme.
- Changing the LED theme must **not** change the OBS theme.
- LED and OBS do **not** need to look identical or use the same theme.

### Non-Negotiable Principles

1. **Unified LED identity, independent OBS identity, output-specific layouts.** LED screens share one LED theme with layout adapters for 16:9 Main LED and 9:16/1:2 Side LED; OBS uses its own OBS theme on its 1920×1080 transparent camera-safe canvas. Never resize LED layouts to fit OBS or Side LED.
2. **Data and auction logic remain authoritative.** Themes change presentation only. Never modify bidding, purse calculations, max-bid math, sold/unsold/deferred logic, countdowns, state machines, or persistence semantics.
3. **Every state has a designed state.** No screen may fall back to browser defaults, unthemed white cards, broken image icons, or an accidental blank stage.
4. **Sponsor visibility is designed, not improvised.** Every tier and slot has defined hierarchy, logo bounds, rotation, fallback, and suppression rules. Sponsors must never obscure active bidding or critical player/team data.
5. **Broadcast-first readability.** Text and numbers must remain legible at venue viewing distance and stream compression bitrates. Use tabular numerals for currency, timers, and counters.
6. **Controlled, broadcast-grade motion.** State transitions and ephemeral event animations must be distinct. Reconnects must never replay stale outcomes.
7. **Performance mode is first-class.** OBS Browser Source (`data-perf="on"`) must strip expensive blurs, glows, and redundant ambient animations without breaking layout or hiding critical data.
8. **Additive extensibility.** Adding a new theme must not require rewriting screen components or duplicating auction logic.
9. **Brand integrity.** IPL/BCCI references are inspiration for broadcast conventions and production quality only. Never copy official IPL/BCCI logos, trademarks, team marks, or proprietary broadcast packages.

---

## 3. Existing Architecture Audit & Phase 2 Gap Resolution

### 3.1 Main Live LED Architecture `[CODE CONFIRMED]`

- **Route:** `/tournament/:id/display` → `DisplayView` (`pages/display.tsx:15–24`) → `TournamentCodeGate` → `<DisplayShell tournamentId={tournamentId} />`.
- **Shell (`components/display/display-shell.tsx:31–153`):**
  - Subscribes to SSE via `useAuctionSocket(tournamentId)` and derives `view = useLedView(tournamentId, connectionStatus)`.
  - Computes `feed = useAuctionConnectionState(...)` and checks `resolveReconnectStandby(view, feed.state)` → renders `<BootSplash />` during initial load, fatal error, or cold reconnect without active player/overlay.
  - Wraps `<LedStageContent>` in `<DisplayStageViewport>` (16:9 `cqw`/`cqh` container via `DISPLAY_STAGE_SIZE_STYLE`) and `<StageThemeProvider initialTheme={resolvedTheme}>`.
  - Manages audio via `useDisplayAudioLeader(tournamentId, "main")` and `useBroadcastAudio(...)`.
- **V1 Stage (`components/display/v1/DisplayShell.tsx:23–165`):**
  - Renders `<StageFrame>` (`themes.ts` CSS vars) and switches between:
    1. **Full-stage overlays** (`overlayActive`): `<EffectsLayer view={view} />` for `teamWise`, `playerWise`, `topSold`, `banner`, `teamPurse`, `fortuneWheel`, `break`, `preAuction`, `paused`.
    2. **Idle / Standby** (`!view.currentPlayer && derivedState !== "awaitingNext"`): 3-row grid (`TopStrip` + `SponsorSpotlight` + `ChyronStrip`) + `EffectsLayer`.
    3. **Live / Awaiting Next**: 4-row grid (`TopStrip` + 3-col body [`PlayerPortrait` 23% | `BidCenter` 1fr | `TimerPanel` 24%] + `BidLadder` + `ChyronStrip`) + `EffectsLayer` + `RandomPlayerReveal`.

### 3.2 Side LED Architecture `[CODE CONFIRMED]`

- **Routes & Aliases (`platform-app.tsx:223–224`, `pages/side-display.tsx:6–39`):**
  - `/tournament/:id/side-display` and `/tournament/:id/side_display`.
  - Query params: `?panel=sponsors` or `?panel=sponsor` → `"sponsors"`; omitted/other → `"player"`. `?dev=1` enables dev guides (`safe,center,grid`), `scale=fit|6x3|...`, and `DevThemePicker`.
- **State Derivation (`lib/led-view/derive-side-led-state.ts:4–47`):**
  - `useSideLedView` strips operator full-screen overlays (`teamWise`, `playerWise`, `topSold`, `banner`, `teamPurse`) and falls back to live auction state (`fortuneWheel` → `preAuction` → `break` → `paused` → `sold` → `unsold` → `awaitingNext` → `bidding` → `idle`).
- **Canvas & Aspect Compensation (`lib/broadcast-canvas/constants.ts:1–77`, `DisplayViewport.tsx`, `use-aspect-compensation.ts`):**
  - Fixed `1080 × 1920` (`9:16` design canvas, labeled `1:2` in `BROADCAST_CANVAS_ASPECT_LABEL`).
  - Safe margins: `top: 80px`, `bottom: 100px`, `left: 60px`, `right: 60px` (safe content `960 × 1740`).
  - `DisplayViewport` scales via `scale(scaleX, scaleY)`. `useAspectCompensation()` applies inverse `scaleX(compensateX)` (clamped `0.75–1.45`) on portraits, logos, and badges so subjects do not squish on ultra-tall physical LED walls (e.g., 1:2 or 1:4).
- **Panels (`components/display/side/`):**
  - **Player Panel (`SidePlayerProfilePanel.tsx`):** Header, chamfered portrait with `SidePlayerTagGlamour`, `LOT #serialNo`, `SidePlayerStatsGrid`, optional achievements, and bid intelligence footer (`Base`, `Next`, multiplier, `Teams Bidding`, `Current Bid` / `Bid Starts At`, `leadingTeam` + `Max` bid, `Hammer Time`). Sold is rendered inline in the footer; Unsold is rendered by `SideEffectsLayer.tsx` (`"Lot Passed · UNSOLD"`).
  - **Sponsor Panel (`SideSponsorPanel.tsx`):** `useCachedSponsors` (persisted in `localStorage`) + `preloadImageUrls`. Rotates `title` → `co_sponsor` → `normal` (`7000ms` base + `1500ms` title + `500ms` co-sponsor, `550ms` crossfade). `computePlaqueBounds` sizes white `#FFFFFF` plaques for light-card logos; transparent logos float on obsidian glass. `PartnerShowcaseDock` shows `Partner 01 / NN`, `Next: ...`, and progress bars (hidden when `SideBreakBadge` is active during `paused`, `break`, or `preAuction`).

### 3.3 OBS Broadcast Architecture `[CODE CONFIRMED]`

- **Routes (`platform-app.tsx:238–265`):**
  - Auction OBS: `/tournament/:id/obs/v2`, `/tournament/:id/obs/v2/preview`, `/tournament/:id/obs/lab`, `/tournament/:id/obs/lab/preview`, plus legacy `/tournament/:id/obs` & `/obs/preview` (redirecting to `/obs/v2` with query string preserved).
  - Cricket OBS: `/tournament/:id/cricket/obs/v2`, `/cricket/obs/v2` (+ `/preview` routes), `/tournament/:id/cricket/obs/:matchId` (redirects to `/cricket/obs/v2`).
  - Royal Wedding Edition (entitlement-gated by `features.weddingBroadcast`): `/tournament/:id/cricket/obs/wedding` (+ `/preview` routes).
  - **Transparent Boot (`platform-app.tsx:91–105`):** `RouteSuspenseFallback` renders a transparent `100vw × 100vh` div on `/obs` routes so OBS Browser Source never flashes a white or dark loader.
- **OBS V2 Canvas & Zones (`obs-v2-tokens.ts:23–49`, `broadcast.css:37–56`):**
  - Fixed `1920 × 1080` (`16:9`), `background: transparent`, `overflow: hidden`.
  - Action-safe insets: `96px` horizontal (`1728px` safe width), `54px` vertical (`972px` safe height).
  - 4 vertical zones: **Header** (`0–96px`), **Camera-Safe Region** (`96–880px`, transparent), **Lower Third / Scorebug** (`880–1040px`), **Footer Bar** (`1040–1080px`).

### 3.4 Theme Persistence, `presentation_execution_policy`, & Gap Audit `[CODE CONFIRMED]`

The current repository has **four disconnected theme mechanisms** and **no tournament-level persistence**:

| Layer | Current Implementation | Persistence | Status / Gap |
|---|---|---|---|
| **Legacy Display Theme** (`lib/display-theme.ts`) | `DisplayThemeName`: `"stadium-gold" | "royal-sapphire" | "emerald-cup" | "crimson-final"` (+ deprecated `"broadcast-gold"`, `"ice-blue"`, `"festival-night"`, `"default"`). | None (in-memory lookup) | `[EXISTING BEHAVIOUR]` Defaults to `"stadium-gold"`. |
| **LED Stage Theme** (`v1/themes.ts`, `StageThemeProvider.tsx`, `DevThemePicker.tsx`) | `ThemeId`: `"gold" | "sapphire" | "emerald" | "crimson" | "custom"`. Sets 7 CSS vars (`--accent`, `--accent-strong`, `--accent-glow`, `--accent-on`, `--stage-bg`, `--stage-surface`, `--stage-text`). | Ephemeral React `useState` only | `[EXISTING BEHAVIOUR]` Lost on refresh; `DevThemePicker` is hidden (`opacity-0 hover:opacity-100`) in `TopStrip.tsx:209` and floating in `SideLedStageContent.tsx:24`. |
| **OBS Broadcast Settings** (`broadcast/types.ts`, `broadcast-settings.ts`, `broadcast-control-panel.tsx`) | `BroadcastTheme`: `"premium-dark" | "gold" | "crimson"`. | `localStorage` (`bidwar:broadcast-settings:{tournamentId}`) + `?theme=` URL query param | `[EXISTING BEHAVIOUR]` `OBS_V2` (`obs-v2-tokens.ts` & `broadcast.css`) **hardcodes** Obsidian + `#FFD700` Gold; changing `?theme=` or `localStorage` has **no visual effect** on `/obs/v2`. `adaptAuctionToBroadcastFrame` ignores `directorFrame.palette`. |
| **`presentation_execution_policy`** (`compatibility-adapter.ts:80–110`) | `projectPresentationExecutionPolicyToPaintJson(policy)` hardcodes `displayThemeId: "stadium-gold"`, `stagePreset: "gold"`, `broadcastTheme: "gold"`, `#FFD700`. | Stored on `scoring_matches.brandingJson` for Cricket/Scoring | `[CODE CONFIRMED]` `DisplayShell.tsx:61` and `SideDisplayShell.tsx:89` pass `undefined` to `getDisplayThemeFromPresentationPaint(undefined)`. `applyPresentationPaintToBroadcastSettings` (`broadcast-settings.ts:73–91`) is **never called** in `obs-v2-overlay.tsx` or `BroadcastLabLayout`. |
| **Organiser UI & DB** (`tournaments.ts`, `tournament-settings.tsx`, `broadcast-studio-drawer.tsx`) | `tournaments` table has **no** theme column. `tournament-settings.tsx` and `BroadcastStudioDrawer` have **no** theme picker. | None | `[CONFIRMED GAP]` Must add independent tournament-level LED and OBS theme persistence, separate organiser selectors, and scoped SSE sync. |

---

## 4. Target Theme System — Organiser & Output Behaviour `[PLANNED STANDARDIZATION]`

### 4.1 Organiser Flow

1. Organiser opens **Tournament Settings → Screen & Sound** or **Broadcast & Media Studio** (`BroadcastStudioDrawer`).
2. Organiser sees **two separate controls**:
   - **LED Theme Selector** (controls Main LED + Side LED Player + Side LED Sponsor together — never three separate LED selectors).
   - **OBS Theme Selector** (controls OBS outputs independently).
3. Organiser sees the currently selected LED theme and OBS theme, with previews where feasible.
4. Organiser saves/applies either or both selections.
5. Both selections persist independently at tournament scope (`ledThemeId` + `obsThemeId` / settings).
6. **Scoped Live Sync:**
   - Updating the **LED Theme** synchronizes across all three connected LED screens (`/display`, `/side-display?panel=player`, `/side-display?panel=sponsors`) without affecting OBS.
   - Updating the **OBS Theme** synchronizes across connected OBS outputs (`/obs/v2`, `/obs/lab`, `/cricket/obs/v2`) without affecting LED screens.
7. Refreshing, reconnecting, or reopening any output URL preserves both saved selections.
8. Existing tournaments, default themes (`stadium-gold` for LED, `premium-dark` for OBS), and shared OBS URLs (`?theme=`) remain backward-compatible.

### 4.2 Precedence Rules

- **LED Outputs (Main LED, Side LED Player, Side LED Sponsor):**
  1. Tournament-persisted `ledThemeId` (single source of truth for all 3 LED screens).
  2. Migrated legacy `presentation_execution_policy` / `DisplayThemeName` fallback.
  3. Default LED theme (`stadium-gold` / `gold`).
  *(Note: `DevThemePicker` must not cause persistent drift across LED screens; when production organiser LED theme is active, all 3 LED screens resolve the same tournament LED theme.)*
- **OBS Outputs:**
  1. Explicit preview/test URL query override (`?theme=`) when intentionally supplied on a legacy/shared OBS URL.
  2. Tournament-persisted `obsThemeId`.
  3. Legacy `localStorage` (`bidwar:broadcast-settings:{tournamentId}`) / `presentation_execution_policy` fallback.
  4. Default OBS theme (`premium-dark` / `gold` V2 baseline).

---

## 5. Complete Screen & State Inventory — Main Live LED (`components/display/`)

### 5.1 Main Live LED Anatomy `[CODE CONFIRMED]`

- **Top Strip (`TopStrip.tsx`):** `6.6cqh` 3-column grid. Left: tournament logo + name + optional Title Sponsor `"Presented by"` lockup (`view.currentPlayer && derivedState !== "banner"`). Center: `<LedTopBrandMark />`. Right: `<TrialLicenseBadge>`, live/paused/on-deck status pill, `Players Remaining` (`remaining / totalPlayers`), `<DevThemePicker placement="inline" />`.
- **Left Panel (`PlayerPortrait.tsx`, `23%` width):** Top 62% photo (`object-[center_15%]` + blurred ambient layer + `GenderPortraitIcon` fallback), `PortraitPlayerTagGlow`, `PortraitPlayerTagBadge`, `#serialNo` badge. Bottom 38%: auto-fit `PortraitPlayerName`, `roleLabel • city`, `PLAYER SPECIFICATIONS` (`buildPortraitInfoRows`), `<LedPlayerHistoryBanner>` (when enabled).
- **Center Panel (`BidCenter.tsx`, `1fr` width):** Re-keyed on `currentBid` (`auction-bid-flash`). `"Current Bid"` / `"Bid Starts At"`, mega `currentBidLabel`, leading team card (`borderLeftColor: leadingTeam.color`) + `"Highest Bidder"` pill, up to 5 `uniqueBidders` dots.
- **Right Panel (`TimerPanel.tsx`, `24%` width):** `"Hammer Time"` countdown (urgency `#ef4444` + `auction-urgency-pulse` when `isBidding && countdown <= 5 && countdown > 0`) + progress bar; intermittent `EyesMascot` + `"Awaiting"` when idle; `<TeamsPurseBoard />` (light-mode card, 6-row page size, 12s rotation when `> 8` teams, pins `activeTeamId`); `Next Minimum` & `Increment`.
- **Bid Ladder (`BidLadder.tsx`, `minmax(6.7cqh, 12%)`):** Up to 3 recent bids with decreasing opacity (`1 - i * 0.18`) and `"—"` empty slots.
- **Bottom Chyron (`ChyronStrip.tsx`, `minmax(4.5cqh, 8%)`):** `"Our Sponsors"` angled badge, seamless rAF `ChyronTickerScroller` (falls back to `tournament.name`), BidWar mark.
- **Overlays (`EffectsLayer.tsx` & `RandomPlayerReveal.tsx`):** Full-stage and transient overlays.

### 5.2 Every Supported LED State `[CODE CONFIRMED]`

| State / Overlay | Trigger / Code Path | Current Behaviour |
|---|---|---|
| **Main Live Auction (`bidding`)** | `derivedState === "bidding"` (`DisplayShell.tsx`) | 4-row grid with `PlayerPortrait`, `BidCenter`, `TimerPanel`, `BidLadder`, `ChyronStrip`. |
| **Idle / Waiting (`idle` + `!currentPlayer`)** | `!view.currentPlayer && derivedState !== "awaitingNext"` (`DisplayShell.tsx`) | 3-row grid: `TopStrip` + `SponsorSpotlight` (with `TournamentHeroLockup`, `BroadcastTelemetryPlate` KPIs, `FranchiseParadeStrip`, `LiveFanPassCard` QR, rotating sponsor slides & 6-up wall) + `ChyronStrip`. |
| **Idle with Player (`idle` + `currentPlayer`)** | `derivedState === "idle"` with player loaded | 4-row grid showing `"Bid Starts At"` + base price, `EyesMascot` `"Awaiting"` in timer. |
| **Pre-Auction Countdown (`preAuction`)** | `derivedState === "preAuction"` (`EffectsLayer.tsx:384`) | Full-stage countdown overlay (never blocked by banner). |
| **Random Player Reveal** | `view.randomPlayerReveal` / `BroadcastChannel` (`RandomPlayerReveal.tsx`) | 3-phase slot-machine reveal (Movement 3.0–4.5s → Focus Lock 1.0s → Final Reveal 4.0s). Dismissed on `overlayActive`, `isBidding`, `sold`, `unsold`, `paused`. |
| **New-Player Announcement** | `prev === "awaitingNext" && derivedState === "bidding"` (`EffectsLayer.tsx:117, 794`) | Transient `"Now Bidding"` card over stage for `newPlayerName`. |
| **Sold (`sold`)** | `derivedState === "sold"` (`EffectsLayer.tsx:127`) | Full-stage celebration (`auction-sold-slam`), player photo/name, sold price, buying team logo/name/colour. |
| **Unsold (`unsold`)** | `derivedState === "unsold"` (`EffectsLayer.tsx:228`) | Full-stage `"UNSOLD"` wash (`auction-red-wash`), player identity/photo, base price context. |
| **Deferred / Awaiting Next (`awaitingNext`)** | `derivedState === "awaitingNext"` (`EffectsLayer.tsx:266`) | `"Player Deferred"` / awaiting next player notice over stage, distinct from unsold. |
| **Paused (`paused`)** | `derivedState === "paused"` (`EffectsLayer.tsx:298`) | Full-stage `"PAUSED"` hold with pause timing/context. |
| **Break (`break`)** | `derivedState === "break"` (`EffectsLayer.tsx:324`) | Full-stage `"BREAK"` headline, countdown, break message, sponsor attribution. |
| **Team Purse (`teamPurse`)** | `derivedState === "teamPurse"` (`EffectsLayer.tsx:454`) | Full-stage team purse overview grid. |
| **Team-Wise (`teamWise`)** | `derivedState === "teamWise"` (`EffectsLayer.tsx:624`) | Full-stage team cards (`team-wise-layout.ts`), bought/squad progress, purse, animated values. |
| **Player-Wise (`playerWise`)** | `derivedState === "playerWise"` (`EffectsLayer.tsx:705`) | Full-stage `<PlayerDirectoryOverlay>` with prominent `playerFilterLabel` (status/team/category). |
| **Top 5 Sold (`topSold`)** | `derivedState === "topSold"` (`EffectsLayer.tsx:724`) | Full-stage Rank 1–5 sold players, photos, buying team logos, acquisition prices. |
| **Banner (`banner`)** | `derivedState === "banner"` (`EffectsLayer.tsx:562`) | Full-bleed configured banner (`contain`/`cover`); falls back to `TopStrip + SponsorSpotlight + ChyronStrip` if `!banner.url`. |
| **Fortune Wheel (`fortuneWheel`)** | `derivedState === "fortuneWheel"` (`EffectsLayer.tsx:437`) | Full-stage `<FortuneWheelOverlay>` spin & winner reveal. |
| **Purse Booster** | `view.purseBoosterOverlay` (`EffectsLayer.tsx` `BoosterOverlaySlot`) | Transient team/multi-team purse update overlay (`PurseBoosterLedOverlay`). |
| **Loading / Reconnect / Error** | `resolveReconnectStandby(view, feed.state)` (`display-shell.tsx:130`) | `<BootSplash />` with sanitized copy (`"Connecting to live auction"`, `"Connection lost — restoring live feed"`, `"Unable to load auction — retrying shortly"`). |
| **Stale Feed Banner** | `DisplayConnectionBanner` (`display-connection-banner.tsx`) | Connection banner when `feedState` is `reconnecting` / `disconnected` while active player/overlay is shown (suppresses `awaiting_operator_response` by default). |

---

## 6. Complete Screen & State Inventory — Side LED (`components/display/side/`) `[CODE CONFIRMED]`

- **Routes:** `/tournament/:id/side-display` & `/tournament/:id/side_display` (`?panel=player|sponsors|sponsor`, `?dev=1`).
- **Canvas:** `1080 × 1920` (`9:16` / `1:2` aspect label), safe margins `80px` top, `100px` bottom, `60px` left/right, `useAspectCompensation()` (`0.75–1.45` inverse `scaleX` on media/logos).
- **Supported States:**
  - **Player Panel (`?panel=player`):** Live bidding, Idle (`ON DECK` / `PLAYER STAGE`), Sold (inline in bid footer), Unsold (`SideEffectsLayer` full-panel slam), Break / Paused / Pre-Auction (`SideBreakBadge` bottom bar). Operator overlays (`teamWise`, `playerWise`, `topSold`, `banner`, `teamPurse`) are stripped by `withSideLedState`.
  - **Sponsor Panel (`?panel=sponsors`):** Tier-sorted rotating sponsor slates + `PartnerShowcaseDock`. During `paused` / `break` / `preAuction`, `SideBreakBadge` renders at `statusBadgeTop: 1506` and suppresses `PartnerShowcaseDock`. `SideEffectsLayer` returns `null`.
  - **Loading / Reconnect / Error:** Same `<BootSplash />` via `resolveReconnectStandby` as Main LED.

---

## 7. Complete Screen & State Inventory — OBS Broadcast (`components/broadcast/obs-v2/`) `[CODE CONFIRMED]`

- **Canvas:** `1920 × 1080` transparent canvas; 4 zones: Header (`0–96px`), Camera-Safe (`96–880px`, transparent), Lower Third (`880–1040px`), Footer (`1040–1080px`).
- **Scene Union (`BroadcastSceneId` in `obs-v2/contracts.ts:14–23`):**

| Scene / Graphic | Code Path | Content & Theme Requirements |
|---|---|---|
| `WAITING` | `lower/Scenes.tsx` | Tournament identity, standby headline/subline, optional countdown, status chip. |
| `AUCTION` | `lower/Scenes.tsx` | Player photo/name/category/city/base price, current bid, highest bidder, bid timeline, timer, remaining pool. |
| `SOLD` | `lower/Scenes.tsx` | Player identity, sold price, buying team logo/name/colour; high-impact outcome. |
| `UNSOLD` | `lower/Scenes.tsx` | Player identity and reason; clearly distinct from `SOLD` without relying on colour alone. |
| `BREAK` | `lower/Scenes.tsx:389–408` | Break countdown/message, title sponsor (`BROUGHT TO YOU BY`), website/social/QR. |
| `SUMMARY` | `lower/Scenes.tsx` | Summary stats (sold, unsold, remaining, highest bid, top buyer/spend, highest team spend). |
| `TOP5` | `lower/Scenes.tsx` | 5 ranked players, photos, team logos/colours, acquisition prices. |
| `TEAM` | `lower/Scenes.tsx` | Team identity, logo, remaining purse, squad progress, captain/coach; cycles through teams. |
| `CRICKET` | `lower/Cricket.tsx` (`CricketScorebar`) | Batting/bowling teams, score, wickets, overs, run rate, batter/bowler, current-over balls, match status. |
| `PrizePlate` | `lower/Scenes.tsx:50–67` | Two-line operator message replacing lower third while preserving underlying scene. |
| `ObsV2EventGraphic` | `obs-v2-event-graphic.tsx:108–181` | Camera-safe transient callout: `MATCH_WON`, `INNINGS_COMPLETE`, `WICKET`, `MILESTONE`, `SIX`, `NEW_BATTER`/`NEW_BATSMAN`, `NEW_BOWLER`, `FOUR`, `SUPERBALL`, `SUPER_OVER`, `FREE_HIT`, `NO_BALL`, `WIDE`, `TOSS_WIN`. |
| `MidScreenSlatesV2` / `NeutralFooterV2` | `slates/MidScreenSlatesV2.tsx`, `overlay/NeutralFooterV2.tsx` | Cricket mid-overlays: `neutral`, `banner`, `sponsors`, `standings`, `fixtures`, `scorecard`, `batting`, `summary`, `intro`. |
| `SponsorMediaLayer` | `scoring/sponsor-media-layer.tsx` | Full-canvas `1920×1080` API-driven sponsor media playback (`surface="obs"`). |
| `BroadcastMessageV2` | `BroadcastStage` / `CricketBroadcastStage` | Operator message bug (`bottom: 206px, right: 72px, z-[35]`); suppresses `AssociateSponsorScorebug`. |
| **Feed States** | `Header.tsx`, `auction-chrome.tsx`, `Footer.tsx` | `live` (`LIVE` red) → `stale` (`DELAYED` amber + `FEED DELAYED · Xs`) → `disconnected` (`OFFLINE` slate + `FEED DISCONNECTED`). |
| **Boot / Module Off** | `platform-app.tsx:91–105`, `obs-v2-overlay.tsx:143–152` | Transparent `100vw × 100vh` div in OBS mode so camera feed is never obscured. |

---

## 8. Complete Sponsor Placement Matrix (17 Placements Audited) `[CODE CONFIRMED]`

| # | Placement | Output & Component | Position & Size | Priority | Logo Bounds & Bg | Rotation & Animation | Visibility / Fallback / Suppression |
|---|---|---|---|---|---|---|---|
| 1 | **Main / Title Sponsor (LED Header)** | LED `TopStrip.tsx:84–111` | Top-left after tournament name; `h-[3.6cqh] max-w-[6.5cqw]` | First `title` → `co_sponsor` → `[0]` | White pill (`bg-white`), `object-contain` | Static | Shown when `currentPlayer && derivedState !== "banner" && @lg/stage`. Text fallback if no logo. |
| 2 | **Title Sponsor (OBS Cricket Header)** | OBS `TitleSponsor` (`Header.tsx:173–197`) | Header right (`0–96px`, `z-10`) | `title` (explicit or first non-live) | `60×60px`, `2px` gold border, `bw-navy-900` bg | Static | Hidden if `!sponsor`; 2-char text fallback on `onError`. |
| 3 | **Co-Sponsor / Featured (OBS Auction Header)** | OBS `HeaderSponsorSlot` (`auction-chrome.tsx:54–94`) | Header right (`min-h: 64px`, `z-2`) | `live_streaming` owns slot if present; else `title` + `co_sponsor` | `58×58px` (`66×66px` prominent), `bw-navy-900` bg, gold/silver border | Rotates `7000ms` if `>1` live or `>2` featured; Framer fade `0.55s` | Hidden if no sponsors; 2-char text fallback on `onError`. |
| 4 | **Associate Sponsor Rail (OBS Cricket)** | OBS `AssociateSponsorRail` (`Header.tsx:202–250`) | Header right, left of TitleSponsor (`h: 40px, min-w: 140px`) | `associates` (non-live except `title`) | `h: 24px, max-w: 60px`, transparent bg | Rotates `5000ms` (`>=2`), Framer fade/y-slide `0.25s` | Hidden if `!sponsors.length`. |
| 5 | **Associate Sponsor Scorebug (OBS Cricket)** | OBS `AssociateSponsorScorebug` (`Header.tsx:256–361`) | `bottom: 206px, right: 72px, z-25` | `associates` | `h: 40px, max-w: 110px`, frameless, drop-shadow | Rotates `5000ms`, Framer fade/y-slide `0.22s` | Suppressed when `hideLower`, `hideAssociateSponsor` (e.g. `BroadcastMessageV2` active), or empty. |
| 6 | **Normal Sponsors / Auction Fade (OBS)** | OBS `AuctionSponsorFade` (`auction-chrome.tsx:108–159`) | `bottom: 208px, right: 64px, z-24` | All where `tier !== "live_streaming"` | `h: 42px, max-w: 120px`, frameless, drop-shadow | Rotates `5200ms`, Framer opacity `0.8s` | Hidden if none; `live_streaming` suppressed (owned by header). |
| 7 | **Team / Franchise Sponsors** | LED `SponsorSpotlight.tsx` (`FranchiseParadeStrip`), OBS `TEAM` | LED idle left column / OBS lower third | Team identity data (`LedTeam`) | Team logo + colour accent | LED cycles 3 teams per `4000ms` | `[VERIFY]` Dedicated team-level sponsor sub-model not present; currently displays franchise identity. |
| 8 | **Main Screen Sponsor Strip (LED)** | LED `ChyronStrip.tsx:70–138` | Bottom row `minmax(4.5cqh, 8%)` | Tier-styled pills (`title` / `co_sponsor` / `normal`) | `h-[82%]`, `max-h: 42px` (title) / `38px`, `bg-white` | Continuous rAF `ChyronTickerScroller` | Active in bidding, idle, `teamWise`, `topSold`, `banner` fallback. Suppressed in `banner.url`, `sold`, `unsold`, `paused`, `break`, `preAuction`, `fortuneWheel`, `teamPurse`, `playerWise`. Falls back to `tournament.name`. |
| 9 | **Sponsor Spotlight (LED Idle)** | LED `SponsorSpotlight.tsx:1033–1400` | Center `1fr` row | Sorted `title` → `co_sponsor` → `normal` | `SponsorLogoTray` (`bg-white`), `h-[clamp(6.8rem,20.5cqh,12.8rem)]` | `5600ms` (title) / `4800ms` (others); Framer slide/fade + sheen | Shown when `!currentPlayer && derivedState !== "awaitingNext"` or `!banner.url`. Initial-letter fallback; Stage Ready + QR if 0 sponsors. |
| 10 | **Sponsor Wall (LED Idle)** | LED `SponsorSpotlight.tsx` | Center `1fr` row (6-up grid) | Sorted `title` → `co_sponsor` → `normal` | `h-[clamp(3.6rem,9.2cqh,5.8rem)]`, `bg-white` | `6500ms` hold after single-sponsor spotlight cycle | Same as Spotlight. |
| 11 | **Break Sponsor** | LED `EffectsLayer.tsx:324`, OBS `BreakScene` (`lower/Scenes.tsx:389–408`) | LED full-stage / OBS lower-third right (`w: 340px`) | First `title` sponsor (OBS) / configured break sponsors | LED logo/text / OBS text-only (`BROUGHT TO YOU BY`) | Static hold during break | Shown only when `BREAK` active and sponsor exists. |
| 12 | **Banner Sponsor (Full-Bleed)** | LED `EffectsLayer.tsx:562`, OBS `SponsorMediaLayer` | Full `16:9` LED / `1920×1080` OBS | Operator-configured `banner` / API `surface="obs"` | `contain` / `cover` | Static image or API media cue | Never blocks `preAuction` or `break` countdowns (`useLedView`). Falls back to `SponsorSpotlight` if `!banner.url`. |
| 13 | **Sold / Unsold Sponsor Treatment** | OBS `AuctionOutcomePatti` (`auction-chrome.tsx:165–272`), LED `EffectsLayer` | OBS footer (`1040–1080px`) | Appends all `frame.sponsors` after `SOLD`/`UNSOLD` history (4× if `<4`) | `h: 20px, max-w: 60px` | `bw-patti-train` `60s linear infinite` (kept on in `data-perf="on"`) | Falls back to `pattiFallback` (tournament name). LED `sold`/`unsold` suppresses chyron. |
| 14 | **Side LED Sponsor Panel** | Side LED `SideSponsorPanel.tsx:246–809` | `912 × 600` stage (`?panel=sponsors`) | Sorted `title` → `co_sponsor` → `normal` | White `#FFFFFF` plaque (`min 380×250`) for light-card; `802×500` glass for transparent | `7000ms` (`+1500ms` title, `+500ms` co), `550ms` crossfade | `localStorage` cache fallback; `"OFFICIAL PARTNERS"` empty state; `PartnerShowcaseDock` hidden when `SideBreakBadge` active. |
| 15 | **OBS Footer Sponsor Ticker** | OBS `SponsorTicker` (`Footer.tsx:41–71`) | Footer center (`1040–1080px`, `z-20`) | All `frame.sponsors` (4× if `<4`) | `h: 20px, max-w: 60px`, `bw-navy-950` bg | CSS `bw-marquee` `40s linear infinite` | Suppressed when `data-perf="on"` (`display: none`) or `showTicker === false`. Replaced by `TeamTicker` in non-patti auction scenes. |
| 16 | **Streaming Partner Branding** | OBS `LiveStreamingPartnerBug` (`live-streaming-partner-bug.tsx:63–164`) | `left: 72px, bottom: 216px, z-70` | `live_streaming` tier | `h: 64px, max-w: 148px`, dark gradient + `3px` gold border | Pulses `5000ms` every `60000ms` (`600ms` fade) | Shown in `CRICKET`; **suppressed in auction scenes** (moves to `HeaderSponsorSlot`). |
| 17 | **BidWar Branding** | LED `TopStrip`, `ChyronStrip`; OBS `BidWarLiveBrand` (`Header.tsx:72–112`) | LED top-center + chyron right; OBS header center (`top: 22px`) | Platform identity (subordinate to tournament & paid sponsors) | `/assets/branding/bidwar-reverse-logo-official.png` | Static (live dot blinks unless `data-perf="on"`) | Always present unless explicitly hidden by full-bleed banner/media. |

---

## 9. Theme Token & Animation Specification `[DESIGN STANDARD + CODE AUDIT]`

### 9.1 Required Token Surface

Every canonical theme must define tokens for:
- **Colours:** `brand.primary`, `brand.secondary`, `brand.highlight`, `surface.canvas`, `surface.base`, `surface.elevated`, `surface.inset`, `surface.hero`, `text.primary`, `text.secondary`, `text.muted`, `text.disabled`, `border.subtle`, `border.default`, `border.strong`, `semantic.live`, `semantic.success`, `semantic.danger`, `semantic.warning`, `semantic.info`, `semantic.neutral`, `glow.*`, `gradient.*`.
- **Typography:** `display` (outcomes, player names), `score` (bids, purses, countdowns — tabular-nums mandatory), `heading`, `body`, `mono`, `micro`.
- **Geometry & Surfaces:** Corner radii, chamfers (`clip-path`), border widths, backdrop blurs (with `data-perf="on"` fallbacks), optional textures (grain, stadium lights, diagonal rails).
- **Hardcoded Styles Requiring Tokenisation `[CODE CONFIRMED]`:**
  - **Main LED `v1/`:** `TopStrip.tsx` (`#040917`, `#F7DF8A`), `ChyronStrip.tsx` (`#050C1F`, `#D4AF37`, `#FFF0B3`), `TeamsPurseBoard.tsx` (light `#ffffff` / `slate-900` / `emerald-700` card), `PlayerPortrait.tsx` (`#d4af37`), `EffectsLayer.tsx` (`#070b1a`, `#0e1430`), `SponsorSpotlight.tsx` (`#0D1E47`, `#060C1D`, `#140920`), and inline `font-['Barlow_Condensed']` / `font-['Bebas_Neue']` / `font-['Space_Grotesk']`.
  - **Side LED `side/`:** `SidePlayerProfilePanel.tsx` (`#060B18`, `#111933`, `#F5D77F`, `#D4AF37`), `SideSponsorPanel.tsx` / `sponsor-broadcast-priority-styles.ts` (gold/silver tier palettes), `SidePlayerTagGlamour.tsx` (7 hardcoded tag palettes), `SideBreakBadge.tsx`, `SideEffectsLayer.tsx`.
  - **OBS `obs-v2/`:** `broadcast.css` & `obs-v2-tokens.ts` hardcode Obsidian `#050507` + Gold `#FFD700` + Cyan `#12CFFF` (`--bw-font-heading` is also referenced in `broadcast.css:366, 991, 1032` without being defined on `.bw-stage` — `[VERIFY]`).

### 9.2 Animation & Transition Catalogue `[DESIGN STANDARD + CODE CONFIRMED]`

Every theme must define entrance, hold, exit, duration, easing, interruption, and reduced-motion (`prefers-reduced-motion: reduce` — currently missing in `obs-v2/broadcast.css`) for:
1. **Player Reveal / Random Reveal:** 3-phase slot-machine (`RandomPlayerReveal.tsx`, max `9.5–10.5s`) or controlled photo/name reveal; no replay on reconnect.
2. **Bid Update:** `auction-bid-flash` (`1.2s ease-out` LED) / `side-player-bid-pop` (`0.65s` Side LED) — subtle pulse on amount/card, never full-screen flash.
3. **Timer Urgency:** Escalate at `<= 5s` (`auction-urgency-pulse 0.8s`); remain legible.
4. **Sold:** `auction-sold-slam` (`0.7s` spring) + readable hold (`SOLD_SCENE_MIN_HOLD_MS` in OBS) + clean exit.
5. **Unsold:** `auction-red-wash` (`0.6s` LED) / `Lot Passed · UNSOLD` (Side LED) / distinct OBS slate.
6. **Deferred:** Brief clear notice, never conflated with unsold.
7. **Start / Pause / Resume:** Authoritative state-driven transitions; zero ambient motion while paused.
8. **Break / Break End:** Stable large countdown numerals and clean return to live.
9. **Top 5 Reveal:** Ordered staggered reveal; rank positions must not shift mid-animation.
10. **Team Carousel / Paging:** `TeamsPurseBoard` (`12s` page rotation) & OBS `TEAM` cycling with sufficient read time.
11. **Sponsor Rotation & Spotlight:** `5.6s` / `4.8s` / `6.5s` wall (Main LED), `7s+` crossfade `550ms` (Side LED), `5s` / `5.2s` / `7s` (OBS).
12. **Banner Entry / Exit & Full-Screen Transitions:** Clean crossfade/wipe; `preAuction` / `break` always preempts banner.
13. **Loading & Reconnection:** Calm `<BootSplash />` (LED/Side LED) or transparent canvas (OBS); never replay completed outcome animations on recovery.
14. **Fortune Wheel & Purse Booster:** Deterministic spin/deceleration (`FortuneWheelOverlay`) and transient booster highlight (`PurseBoosterLedOverlay`).

---

## 10. Theme Coverage Matrix (Phase 4)

Statuses: `NOT STARTED` → `DESIGNED` → `IMPLEMENTED` → `TESTED` → `APPROVED` (requires rendered `/browser` verification).

| Area | Screen / State / Slot | Existing Code Path | Current Behaviour | Required Theme Treatment | Design | Impl | Test | Evidence / Notes |
|---|---|---|---|---|---|---|---|---|
| **LED** | Main Live Auction (`bidding`) | `v1/DisplayShell.tsx`, `TopStrip`, `PlayerPortrait`, `BidCenter`, `TimerPanel`, `BidLadder`, `ChyronStrip` | Standard Gold/Dark 4-row grid + light-mode `TeamsPurseBoard` | Tokenize all colours, fonts, borders, and `TeamsPurseBoard` | NOT STARTED | NOT STARTED | NOT STARTED | Baseline standard |
| **LED** | Idle / Sponsor Spotlight (`idle` + `!currentPlayer`) | `v1/SponsorSpotlight.tsx` | Full-stage telemetry, franchise parade, QR, rotating sponsor spotlight & 6-up wall | Tokenize podium gradients, reticles, cards | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Pre-Auction Countdown (`preAuction`) | `v1/EffectsLayer.tsx:384` | Full-stage countdown | Theme-styled countdown slate | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Random Player Reveal | `display/random-player-reveal.tsx` | 3-phase slot-machine reveal | Tokenize frame, glow, highlight | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | New-Player Announcement | `v1/EffectsLayer.tsx:117, 794` | Transient `"Now Bidding"` card | Theme-styled transient card | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Sold (`sold`) | `v1/EffectsLayer.tsx:127` | Full-stage `auction-sold-slam` | Theme hero outcome + team identity | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Unsold (`unsold`) | `v1/EffectsLayer.tsx:228` | Full-stage `auction-red-wash` | Distinct from Sold (icon/shape + text) | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Deferred (`awaitingNext`) | `v1/EffectsLayer.tsx:266` | `"Player Deferred"` notice | Distinct standby/deferred styling | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Paused (`paused`) | `v1/EffectsLayer.tsx:298` | `"PAUSED"` hold | Stable hold, zero false live cue | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Break (`break`) | `v1/EffectsLayer.tsx:324` | `"BREAK"` + countdown + sponsor | Theme break slate + sponsor lockup | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Team Purse (`teamPurse`) | `v1/EffectsLayer.tsx:454` | Full-stage purse overview | Tokenized data grid | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Team-Wise (`teamWise`) | `v1/EffectsLayer.tsx:624`, `team-wise-layout.ts` | Team squad & purse cards | Tokenized cards + team colour accents | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Player-Wise (`playerWise`) | `v1/EffectsLayer.tsx:705`, `player-directory-overlay.tsx` | Filtered player directory | Prominent filter badge + tokenized cards | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Top 5 Sold (`topSold`) | `v1/EffectsLayer.tsx:724` | Ranked 1–5 sold list | Theme-styled ranking podium/rows | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Banner (`banner`) | `v1/EffectsLayer.tsx:562` | Full-bleed `contain`/`cover` or Spotlight fallback | Safe-area framing + fallback | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Fortune Wheel (`fortuneWheel`) | `v1/EffectsLayer.tsx:437`, `fortune-wheel-overlay.tsx` | Spin + winner reveal | Tokenized wheel & reduced-motion | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Purse Booster | `v1/EffectsLayer.tsx`, `purse-booster-led-overlay.tsx` | Transient team purse boost | Tokenized transient overlay | NOT STARTED | NOT STARTED | NOT STARTED | |
| **LED** | Loading / Reconnect / Stale | `display-shell.tsx`, `display-reconnect-standby.ts`, `display-connection-banner.tsx` | `<BootSplash />` + connection banner | Theme-branded boot & stale states | NOT STARTED | NOT STARTED | NOT STARTED | |
| **Side LED** | Player Panel (`?panel=player`) | `side/SidePlayerProfilePanel.tsx`, `SideEffectsLayer.tsx`, `SideBreakBadge.tsx` | `1080×1920` portrait + inline Sold + Unsold slam + bottom Break badge | Tokenize `#060B18`/`#F5D77F` & tag glamour | NOT STARTED | NOT STARTED | NOT STARTED | Preserve `useAspectCompensation` |
| **Side LED** | Sponsor Panel (`?panel=sponsors`) | `side/SideSponsorPanel.tsx`, `SideBreakBadge.tsx` | Tier-sorted rotation + `PartnerShowcaseDock` + `localStorage` cache | Tokenize glass/plaque framing | NOT STARTED | NOT STARTED | NOT STARTED | |
| **OBS** | `WAITING` / `AUCTION` / `SOLD` / `UNSOLD` / `BREAK` / `SUMMARY` / `TOP5` / `TEAM` | `obs-v2/BroadcastStage.tsx`, `lower/Scenes.tsx`, `auction-chrome.tsx` | Hardcoded Obsidian + Gold `.bw-stage` | Drive `.bw-stage` CSS vars from canonical theme | NOT STARTED | NOT STARTED | NOT STARTED | Preserve `1920×1080` 4-zone & transparent camera |
| **OBS** | `CRICKET` + `ObsV2EventGraphic` + `MidScreenSlatesV2` + `NeutralFooterV2` | `obs-v2/lower/Cricket.tsx`, `obs-v2-event-graphic.tsx`, `slates/MidScreenSlatesV2.tsx` | Hardcoded Obsidian + Gold + Cyan | Tokenize via canonical theme adapter | NOT STARTED | NOT STARTED | NOT STARTED | |
| **OBS** | `PrizePlate` + `BroadcastMessageV2` + `SponsorMediaLayer` | `lower/Scenes.tsx:50`, `BroadcastStage.tsx`, `sponsor-media-layer.tsx` | Hardcoded OBS V2 tokens | Tokenize plate & message bug | NOT STARTED | NOT STARTED | NOT STARTED | |
| **OBS** | Performance Mode & Feed Status (`live` / `stale` / `disconnected`) | `broadcast.css:1071–1092`, `Header.tsx`, `Footer.tsx` | `data-perf="on"` strips glow/marquee; `DELAYED`/`OFFLINE` badges | Add `prefers-reduced-motion`, preserve perf mode | NOT STARTED | NOT STARTED | NOT STARTED | |
| **Sponsors** | All 17 Sponsor & Brand Slots (Section 8) | LED `TopStrip`, `ChyronStrip`, `SponsorSpotlight`; Side `SideSponsorPanel`; OBS `Header`, `Footer`, `auction-chrome`, `live-streaming-partner-bug` | Independent per-output styling | Consistent theme-token framing + logo contrast rules | NOT STARTED | NOT STARTED | NOT STARTED | |

---

## 11. Standardization Plan & Deferred Future Themes (Phase 5)

> **Current Scope Gate:** **Do NOT create any new theme or start IPL theme design/implementation in this phase.** The immediate objective is 100% standardization of the existing LED (`gold`, `sapphire`, `emerald`, `crimson`, `custom`) and OBS (`premium-dark`, `gold`, `crimson`) theme systems.

### 11.1 Standardization Workstreams `[PLANNED STANDARDIZATION]`

1. **Persistence & API:** Store two independent tournament-level theme selections (`ledTheme` and `obsTheme`) on `tournaments` (and expose via tournament settings API + `AuctionState`/SSE broadcast).
2. **Organiser UI:** Add two separate selectors (**LED Theme** and **OBS Theme**) in Tournament Settings / Broadcast Studio with current selection display and preview links. Do not expose three separate LED selectors.
3. **Scoped Synchronization:**
   - LED Theme updates propagate to Main LED + Side LED Player + Side LED Sponsor together.
   - OBS Theme updates propagate only to OBS outputs (`obs-v2-overlay`, `BroadcastLabLayout`).
4. **Tokenisation & Consistency:**
   - Standardize LED (`v1/` + `side/`) to consume shared LED theme CSS tokens (`--accent`, `--stage-bg`, `--stage-surface`, `--stage-text`, typography, borders, semantic status colours) without hardcoded overrides.
   - Wire `obs-v2` (`.bw-stage` CSS variables) to respond to the selected `BroadcastTheme` (`premium-dark`, `gold`, `crimson`) while preserving the 1920×1080 4-zone transparent camera layout and `data-perf="on"` mode.
   - Add `@media (prefers-reduced-motion: reduce)` support across `obs-v2/broadcast.css` and LED stylesheets.
5. **Future Themes (Deferred):** IPL-inspired and any future broadcast themes will only begin after this standardization is implemented, tested, and `/browser`-verified.

### 11.2 Formal Approval, Verified Status & Known Observations `[VERIFIED IMPLEMENTATION]`

- **Approval Status:** **APPROVED & COMPLETE** (Frozen Baseline as of 10 December 2026)
- **Approval Scope:** Existing Broadcast Theme Standardization (`stadium-gold`, `royal-sapphire`, `emerald-cup`, `crimson-final`, `custom` for LED; `premium-dark`, `gold`, `crimson` for OBS). No new themes or IPL styling introduced.
- **LED Architecture:** One unified tournament-level LED theme controlling Main Live LED, Side LED Player, and Side LED Sponsor together.
- **OBS Architecture:** Independent tournament-level OBS theme (`obsTheme`).
- **Independent Persistence:** **Verified** (`ledTheme`, `ledCustomAccent`, `obsTheme` in `TournamentFeatures` via `PATCH /api/tournaments/:tournamentId`).
- **Live SSE Synchronization:** **Verified** (`settings_changed` SSE propagation across simultaneous open tabs `/display`, `/side-display?panel=player`, `/side-display?panel=sponsors`, `/obs/v2` without manual refresh).
- **Custom LED Accent Consistency & Persistence:** **Verified** (`#00e5ff` live update, reload persistence across all 3 LED outputs, OBS independence, 6-digit hex validation `/^#[0-9a-fA-F]{6}$/` with `stadium-gold` fallback).
- **OBS Preview URL Forwarding:** **Verified** (`pages/obs-v2-overlay-preview.tsx` forwards `window.location.search` such as `?theme=gold` / `?theme=crimson` to the preview `<iframe>`, falling back to saved tournament `obsTheme` when omitted).
- **Legacy OBS URL Compatibility:** **Verified** (`/obs/v2?theme=gold` renders `data-obs-theme="gold"`).
- **Side LED Player Header Overlap:** **Fixed & Verified** (`components/display/broadcast-canvas/SideBroadcastHeader.tsx` `WebkitLineClamp: 1` for `variant="profile"`, matching `variant="sponsor"`, eliminating overlap with the top diamond divider).
- **Main LED `1280×800` Clipping:** **Documented** as a separate known responsive observation (`v1/SponsorSpotlight.tsx` `TournamentHeroLockup` `clamp(2.15rem, 3.85cqw, 4.2rem)` wraps long tournament names to 3 lines at `1280×800` and slightly clips the bottom edge of `ChyronStrip`). Native `1920×1080` renders cleanly with zero clipping or overlap; left untouched to preserve the production `1920×1080` layout and not a blocker for this approval.

#### Approved Architecture Rules (Baseline Freeze)
1. One LED theme selection controls all three LED outputs (Main LED, Side LED Player, Side LED Sponsors).
2. OBS has an independent theme selection.
3. LED and OBS selections persist independently.
4. LED and OBS theme changes synchronize independently.
5. Existing theme designs and production layouts must be preserved during future standardization work. Any future changes to this approved baseline require a clearly defined scope and separate approval.

#### Final Verification Evidence
- **Typechecks:** `pnpm --filter @workspace/auction-platform typecheck` (exit 0), `pnpm --filter @workspace/api-server typecheck` (exit 0), `pnpm run typecheck:libs` (exit 0), `pnpm run check:boundaries` (`Domain boundaries OK`).
- **Unit Tests:** `vitest run src/lib/led-view/ src/lib/__tests__/chyron-ticker.test.ts src/lib/__tests__/sponsor-branding-settings.test.ts` — 7 test files, 34 tests passed.
- **Browser Verification (`/browser`, `http://localhost:3000`, Tournament ID `4`):**
  - Host-verified evidence: `browser_evidence/42ca5036-6e5a-40d4-8aee-60571522a4e7/final_step_85.png` (targeted standardization & 1920×1080 Main LED) and `browser_evidence/8d622fc4-26d5-4a17-a2d0-5272f1f93a91/final_step_36.png` (live SSE sync, custom accent `#00e5ff`, OBS preview `?theme=` forwarding, Side LED Player header fix).

---

## 12. Browser-Based UI/UX Audit Protocol (Phase 6)

Before any theme is marked `APPROVED`, run `/browser` against the live rendered routes and record screenshot evidence for every item in Section 10:

1. **Main LED (`/tournament/:id/display`):** `1920×1080` (and target venue aspect ratio) across `bidding`, `idle`, `preAuction`, `sold`, `unsold`, `awaitingNext`, `paused`, `break`, `teamPurse`, `teamWise`, `playerWise`, `topSold`, `banner`, `fortuneWheel`, `purseBooster`, and `BootSplash` / `stale`.
2. **Side LED (`/tournament/:id/side-display?panel=player` & `?panel=sponsors`):** `1080×1920` (and `1:2` stretch preview) across live, idle, sold, unsold, break, paused, and empty-sponsor fallback.
3. **OBS (`/tournament/:id/obs/v2` & `/obs/v2/preview` & `/cricket/obs/v2`):** `1920×1080` with `data-perf="on"` and `data-perf="off"`, verifying transparent camera zone, all scenes, `PrizePlate`, `ObsV2EventGraphic`, `AuctionOutcomePatti`, `LiveStreamingPartnerBug`, and `stale`/`disconnected` badges.
4. **Stress Cases:** Long player/team/tournament names, missing photos/logos, 0 / 1 / 2 / many sponsors, `> 8` teams (LED paging), rupee & points units, and `prefers-reduced-motion`.

---

## 13. Verified Code Reference Index

### Main LED & Shared Display
- `artifacts/auction-platform/src/pages/display.tsx` — Main LED route (`DisplayView`).
- `artifacts/auction-platform/src/components/display/display-shell.tsx` — SSE connection, `useLedView`, `BootSplash`, audio leader, `StageThemeProvider`.
- `artifacts/auction-platform/src/components/display/display-stage-viewport.tsx` — 16:9 `cqw`/`cqh` viewport container.
- `artifacts/auction-platform/src/components/display/display-reconnect-standby.ts` — `resolveReconnectStandby` & `sanitizeStandbyMessage`.
- `artifacts/auction-platform/src/components/display/display-connection-banner.tsx` — Stale/disconnected banner.
- `artifacts/auction-platform/src/components/display/random-player-reveal.tsx` — 3-phase slot-machine reveal.
- `artifacts/auction-platform/src/components/display/v1/DisplayShell.tsx` — Main V1 stage grid & overlay router.
- `artifacts/auction-platform/src/components/display/v1/StageFrame.tsx`, `StageThemeProvider.tsx`, `themes.ts`, `DevThemePicker.tsx` — LED theme state & CSS variables.
- `artifacts/auction-platform/src/components/display/v1/TopStrip.tsx`, `PlayerPortrait.tsx`, `BidCenter.tsx`, `TimerPanel.tsx`, `TeamsPurseBoard.tsx`, `BidLadder.tsx`, `ChyronStrip.tsx`, `ChyronTickerScroller.tsx`, `SponsorSpotlight.tsx`, `EffectsLayer.tsx`.
- `artifacts/auction-platform/src/lib/led-view/types.ts`, `use-led-view.ts`, `derive-led-overlay-state.ts` — `LedView`, `DerivedState`, precedence rules.

### Side LED
- `artifacts/auction-platform/src/pages/side-display.tsx` — Side LED routes (`/side-display`, `/side_display`) & `?panel=` parsing.
- `artifacts/auction-platform/src/components/display/side-display-shell.tsx` — Side LED shell, dev guides, `BootSplash`.
- `artifacts/auction-platform/src/lib/led-view/derive-side-led-state.ts`, `use-side-led-view.ts` — Strips operator overlays for side displays.
- `artifacts/auction-platform/src/lib/broadcast-canvas/constants.ts`, `use-aspect-compensation.ts` — `1080×1920` canvas, safe margins, inverse `scaleX` compensation.
- `artifacts/auction-platform/src/components/display/side/SideLedStageContent.tsx`, `SideStageFrame.tsx`, `SidePlayerProfilePanel.tsx`, `SidePlayerTagGlamour.tsx`, `SideSponsorPanel.tsx`, `SideEffectsLayer.tsx`, `SideBreakBadge.tsx`.

### OBS / Broadcast
- `artifacts/auction-platform/src/platform-app.tsx` — All LED, Side LED, and OBS routes + `RouteSuspenseFallback`.
- `artifacts/auction-platform/src/pages/obs-v2-overlay.tsx`, `obs-v2-overlay-preview.tsx`, `cricket-obs-v2-preview.tsx`, `cricket-obs-wedding.tsx`.
- `artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx`, `ObsV2Stage.tsx` (`obs-v2-stage.tsx`), `CricketBroadcastStage.tsx`, `obs-v2-tokens.ts`, `broadcast.css`, `contracts.ts`, `branding.ts`, `auction-chrome.tsx`, `obs-v2-event-graphic.tsx`.
- `artifacts/auction-platform/src/components/broadcast/obs-v2/header/Header.tsx`, `footer/Footer.tsx`, `lower/Scenes.tsx`, `lower/Cricket.tsx`, `slates/MidScreenSlatesV2.tsx`, `overlay/NeutralFooterV2.tsx`, `live-streaming-partner-bug.tsx`.
- `artifacts/auction-platform/src/components/broadcast/broadcast-lab-layout.tsx`, `types.ts`, `broadcast-settings.ts`, `broadcast-control-panel.tsx`, `director/scene-resolver.ts`, `director/frame-builder.ts`.

### Theme Resolution, Persistence & Policy
- `artifacts/auction-platform/src/lib/display-theme.ts` — `DisplayThemeName` & `getDisplayThemeFromPresentationPaint`.
- `artifacts/auction-platform/src/lib/led-stage-theme.ts` — `displayThemeToPickerState` & `resolveStageTheme`.
- `lib/platform-core/src/presentation-engine/compatibility-adapter.ts` — `projectPresentationExecutionPolicyToPaintJson`.
- `artifacts/auction-platform/src/pages/tournament-settings.tsx`, `components/auction/broadcast-studio-drawer.tsx` — Organiser settings & Broadcast Studio UI.
- `lib/db/src/schema/tournaments.ts`, `branding.ts`, `teams.ts`, `scoring_matches.ts` — Current DB schema.
