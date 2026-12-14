# BIDWAR — IPL Style OBS V2 Redesign
## Phase 0: Production Architecture & Visual Audit

> **Status:** Phase 0 Audit & Redesign Plan (Read-Only — No production files modified)  
> **Scope:** Auction OBS V2 (`pages/obs-v2-overlay.tsx`, `components/broadcast/obs-v2/`)  
> **Out of Scope / Protected:** Main LED, Side LED, Cricket OBS V2, Royal Wedding OBS, Public Homepage, Owner App, Scorer Pads, Auction State/Bidding/SSE/API Contracts, and the frozen Broadcast Theme System Master Spec.

---

## 1. Current Architecture & Data-Flow Diagram

### 1.1 Production Route & Data Pipeline

OBS Browser Sources connect to `/tournament/:id/obs/v2` (with `/tournament/:id/obs/lab` and legacy `/tournament/:id/obs` redirecting/aliasing to the same `ObsV2Overlay` component). Preview routes `/tournament/:id/obs/v2/preview` and `/tournament/:id/obs/lab/preview` wrap the exact same `/obs/v2` URL inside a 1920×1080 `<iframe>` layered over a `<video>` camera feed (`ObsV2OverlayPreview`).

```mermaid
flowchart TD
    URL["OBS Browser Source<br/>/tournament/:id/obs/v2?theme=...&obsPerf=...&obs=1"]
    PREVIEW["Preview Wrapper<br/>/tournament/:id/obs/v2/preview<br/>1920×1080 scaled wrapper + camera &lt;video&gt; + &lt;iframe&gt;"]

    PAGE["ObsV2Overlay<br/>(pages/obs-v2-overlay.tsx)"]
    SSE["useAuctionSocket(tournamentId)<br/>SSE /api/tournaments/:id/auction/events<br/>+ sseAwareRefetchInterval fallback"]
    API["React Query Hooks<br/>useGetTournament · useGetAuctionState<br/>useGetTeamPurses · useListPlayers"]
    THEME["Theme Resolution<br/>1. URL ?theme=<br/>2. tournament.features.obsTheme<br/>3. localStorage / DEFAULT (premium-dark)"]

    LAYOUT["BroadcastLabLayout<br/>(components/broadcast/broadcast-lab-layout.tsx)"]
    DIRECTOR["useBroadcastDirector<br/>(scene-resolver.ts: SOLD/UNSOLD hold → BREAK → SUMMARY → WAITING → AUCTION;<br/>currentContext: TOP5 / TEAM)"]
    ADAPTER["adaptAuctionToBroadcastFrame<br/>(obs-v2/auction-v2-adapter.ts)<br/>→ BroadcastFrame (contracts.ts)"]
    STAGE["BroadcastStage<br/>(obs-v2/BroadcastStage.tsx)<br/>.bw-stage[data-obs-theme][data-perf][data-broadcast-scene]"]
    SPONSOR_MEDIA["SponsorMediaLayer<br/>(surface='obs', cover='absolute')"]

    PREVIEW --> URL
    URL --> PAGE
    SSE -->|invalidates/updates cache| API
    SSE -->|settings_changed| THEME
    API --> PAGE
    THEME --> PAGE
    PAGE --> LAYOUT
    LAYOUT --> DIRECTOR
    DIRECTOR --> ADAPTER
    ADAPTER --> STAGE
    LAYOUT --> SPONSOR_MEDIA
```

### 1.2 Theme & Settings Synchronization Flow

```mermaid
flowchart LR
    TS["Tournament Settings UI<br/>(pages/tournament-settings.tsx)<br/>editForm.obsTheme → PATCH tournament"]
    BCP["Broadcast Control Panel<br/>(broadcast-control-panel.tsx)<br/>localStorage + URL query builder"]
    OV["ObsV2Overlay<br/>(obs-v2-overlay.tsx)"]
    BS["BroadcastStage<br/>(data-obs-theme=...)"]

    TS -->|"featuresJson.obsTheme + SSE settings_changed"| OV
    BCP -->|"localStorage (bidwar:broadcast-settings:id)<br/>+ ?theme= query param"| OV
    OV -->|"effectiveSettings.theme"| BS
```

---

## 2. Production Scene Inventory & Field Mapping

All auction OBS V2 scenes render inside `BroadcastStage` (`artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx`), which places:
- **Header (`0–96px`):** `HeaderFrame` → `HeaderEnergy`, `HeaderAccents`, `TournamentBrand`, `BidWarLiveBrand` (`showLive={false}` for auction), `HeaderSponsorSlot`
- **Camera Safe Zone (`96–880px`):** Transparent; only two floating auction chrome elements render at the outer edges: `AuctionLiveBug` (top-center under logo) and `AuctionSponsorFade` (bottom-right above lower third)
- **Lower Third (`880–1040px`):** `SceneSwitch` (or `PrizePlate` when `presentationContext.prize` is active)
- **Footer (`1040–1080px`):** `FooterBar` → `AuctionOutcomePatti` (center) + `FooterRight` (`ConnectionStatus` when stale/disconnected)

| Scene ID | Scene Trigger / Precedence | Rendering Component | Visible Fields & Data Mapping (`contracts.ts` / `auction-v2-adapter.ts`) |
|---|---|---|---|
| `WAITING` | `auctionStatus` is `"idle"` or `"paused"` with no `currentPlayerId` | `WaitingScene` (`lower/Scenes.tsx`) | `•` pulse dot, static kicker `STANDBY`, `model.headline` (`"<Tournament> Auction"`), `model.subline` (`"Starts in <time>"` or `"Standby for Next Player"`) |
| `AUCTION` (Awaiting Bid) | `auctionStatus === "active"` with `currentPlayer` and no `currentBidTeamId` | `AuctionScene` (`lower/Scenes.tsx`) | Left: `Avatar` (photo or initials), `player.name` (dynamic font-size 21–44px), `player.role`, `BASE PRICE: <formatAmount(player.basePrice)>`, optional `ObsPlayerHistoryChip` (if `obsHistory` enabled). Center: `CURRENT BID`, `formatAmount(currentBid)`, `<bidCount> bids`. Right: `LEADING`, `Awaiting opening bid`, optional `<timerSeconds>s`. |
| `AUCTION` (Active Bid / Leading Team) | `auctionStatus === "active"` with `currentBidTeamId` (and not manual mode) | `AuctionScene` (`lower/Scenes.tsx`) | Same Left & Center as above. Right: `Crest` (`leadingTeam.short`, `leadingTeam.logoUrl`), `LEADING`, `leadingTeam.name`, `Purse <formatAmount(leadingTeam.purseRemaining)> · <timerSeconds>s`. |
| `AUCTION` (Manual Floor Bidding) | `manualBiddingStage` is `"bidding"` or `"closed"` | `AuctionScene` (`lower/Scenes.tsx`) | Same Left. Center subline: `"Live floor"` or `"Bidding locked"`. Right: `MANUAL BIDDING` / `FLOOR BIDDING` (or `BIDDING CLOSED`). |
| `SOLD` | Ephemeral hold (`outcomeType === "sold"`, `enableSoldAnimation`, min hold `SOLD_SCENE_MIN_HOLD_MS`) | `SoldScene` (`lower/Scenes.tsx`) | Left: `Avatar`, `player.role`, `player.name`, optional `player.detail`. Center: `SOLD AT`, `formatAmount(soldPrice)`, `model.team.name`. Right: `TeamPurseLoop` rotating all teams every `3400ms` (`Crest`, `team.name`, `Squad <bought>/<slots>`, `<purseRemaining> available`). |
| `UNSOLD` | Ephemeral hold (`outcomeType === "unsold"`, `unsoldPlayerName`) | `UnsoldScene` (`lower/Scenes.tsx`) | `data-muted` row. Left: `Avatar`, `player.role`, `player.name`. Center: tilted `UNSOLD` stamp (`data-tone="muted"`). Right: `BASE` + `formatAmount(player.basePrice)`. |
| `BREAK` | `enableBreakMode && displayIsBreak && breakEndsAt` | `BreakScene` (`lower/Scenes.tsx`) | Center: `model.subline ?? "BREAK"` kicker, `model.headline` (`breakMessage || "Strategic Break"`). Right (if title sponsor exists): `BROUGHT TO YOU BY` + `sponsor.name`. |
| `SUMMARY` | `auctionStatus === "completed" && autoSummary` | `SummaryScene` (`lower/Scenes.tsx`) | Title block: `AUCTION` / `SUMMARY`. Stat blocks: `PLAYERS SOLD` (`totalSold`), `UNSOLD` (`totalUnsold`), `TOTAL SPENT` (`formatAmount(totalSpent)`). Optional `HIGHEST BID` block if `model.highest` is populated. |
| `TOP5` | Operator `currentContext === "TOP5"` (when not in `SOLD`/`UNSOLD`/`BREAK`) | `Top5Scene` (`lower/Scenes.tsx`) | Left brand: `TOP 5` / `HIGHEST SOLD`. Rail of up to 5 `bw-top5-card` items (`rank` medal 1–5, `playerName`, subtitle `role · team` or `team`, `formatAmount(price)`). Empty state: `NO SALES YET`. |
| `TEAM` | Operator `currentContext === "TEAM"` | `TeamScene` (`lower/Scenes.tsx`) | Left: `Crest(78px)`, `SQUAD`, `team.name`, `<playersBought> bought · <slotsRemaining> slots left`. Center: up to 6 `bw-squad-chip` items (`p.name`, `p.role · formatAmount(p.price)`). Right: `PURSE LEFT`, `formatAmount(team.purseRemaining)`. |
| `PRIZE` (Overlay Plate) | `presentationContext.prize` (`line1` & `line2` present) | `PrizePlate` (`lower/Scenes.tsx`) | Replaces lower third while preserving scene underneath: centered `line1` (dynamic `prizeLineSize` up to 104px) flanked by gold rules, and `line2` (up to 34px). |

---

## 3. Current Typography, Geometry & Color Audit (Audit E)

### 3.1 Hardcoded Colors, Gradients & Shadows Blocking Independent Theming

In `artifacts/auction-platform/src/components/broadcast/obs-v2/broadcast.css`:
1. **Lower-third container background is hardcoded (`#141724`):**
   - Line 959: `.bw-lt-solid { gap: 0; background: #141724; }` — overrides theme surface tokens across **all 9 auction scenes**, so `gold` and `crimson` themes never tint the lower-third surface.
2. **Hardcoded gold/amber hex & rgba values:**
   - Lines 525, 560, 562, 565, 569, 581, 585 (`#ffd700`, `#fff6cc`, `#f0c014`, `rgba(255, 215, 0, ...)`) in `PrizePlate` radial glow, rules, and metallic text gradient.
   - Lines 773, 782: `.bw-sold-kicker` and `.bw-sold-amount` use hardcoded `text-shadow: 0 0 16px rgba(255, 215, 0, 0.5)` / `0 0 12px rgba(255, 215, 0, 0.35)`.
   - Lines 804, 846, 859: `.bw-top5-brand`, `.bw-top5-card[data-rank="1"]`, `.bw-top5-medal` use hardcoded `rgba(255, 215, 0, 0.18)` / `0.16` / `0.45` and `#1a1400`.
   - Lines 908, 1044: `.bw-top5-price` and `.bw-patti-item[data-tone="sold"]` use hardcoded `rgba(255, 215, 0, 0.35)` text-shadow.
3. **Hardcoded `oklch(...)` header sweep:**
   - Line 158: `.bw-header-energy span` uses `oklch(0.8 0.14 222 / 0.18)` instead of a theme token.
4. **Hardcoded black text-stroke on floating sponsor:**
   - Lines 426–430: `.bw-fade-name` / `.bw-fade-type` rely on a 4-way `#000000` 1px text-shadow outline over the transparent camera layer, which looks jagged on bright camera feeds.
5. **Inline hardcoded colors in TSX:**
   - `lower/Scenes.tsx`: Line 127 (`rgba(212, 175, 55, 0.25)` borderTop), Line 158/194 (`rgba(255, 255, 255, 0.85)`), Line 249 (`rgba(255, 255, 255, 0.75)`), Line 279 (`#ffffff`).
   - `header/Header.tsx`: Line 52 (`rgba(248, 250, 252, 0.65)`), Line 92 (`drop-shadow(0 0 12px rgba(255, 215, 0, 0.35))`).

### 3.2 Fixed Font Sizes & Missing Font Token

1. **Undefined CSS variable `--bw-font-heading`:**
   - `broadcast.css` lines 1022 & 1063 reference `font-family: var(--bw-font-heading)` on `.bw-patti-item` and `.bw-patti-sponsor-name`, but `.bw-stage` only defines `--bw-font-display` and `--bw-font-mono` (lines 44–45). Browsers fall back to inherited `--bw-font-display`, but the token mismatch is a latent bug.
2. **Fixed `px` font sizes in `broadcast.css` and inline styles:**
   - Header: `42px` / `34px` / `28px` (`.bw-tournament-name`), `28px` / `24px` (`.bw-slot-copy strong`), `13px` (`.bw-slot-copy span`, `Header.tsx` venue).
   - Lower third: `44px` (`.bw-headline`), `56px` (`.bw-xl`), `64px !important` / `52px !important` (`.bw-bid`), `64px` (`.bw-sold-amount`), `58px` (`.bw-stamp`), `42px` (`.bw-stat strong`), `34px`–`22px` (`.bw-top5-*`), `22px`/`15px` (`.bw-squad-chip`).
   - Inline pixel sizes in `lower/Scenes.tsx`: `getHeadlinePlayerFontSize` (`44px` down to `21px`), `14px` role, `13px` base price, `11px`/`10px` in `ObsPlayerHistoryChip`.
   - Footer: `21px` / `20px` / `14px` (`.bw-patti-*`), `20px` (`.bw-fchip`, `.bw-ftext`, `.bw-fstat`), `18px` (`.bw-tick-item`).

### 3.3 Geometry & Animation Audit

- **Header (`0–96px`):** `clip-path: polygon(0 0, 100% 0, 100% 74%, calc(100% - 90px) 100%, 90px 100%, 0 74%)` with two skewed slashes (`.bw-slash-a`, `.bw-slash-b`) at `left: 1270px` and `1296px`.
- **Lower Third (`880–1040px`):** Flat rectangle `.bw-lt-solid` with 2px top border (`--bw-gold`) and `skewX(-16deg)` vertical dividers (`::before` on `.bw-seg + .bw-seg`).
- **Animations:** `bw-sweep` (7s linear infinite header sweep), `bw-blink` (live/pulse dot), `bw-fade-up`, `bw-stamp`, `bw-patti-train` (60s linear infinite), `bw-marquee` (40s linear infinite), plus Framer Motion `AnimatePresence` scene transitions (`0.22s`) and sponsor fade transitions (`0.55s` / `0.8s`).

---

## 4. OBS-Specific IPL Style Token Proposal (Audit D)

### 4.1 Consuming IPL Style Without Importing LED Layout Components

In `components/display/v1/themes.ts` (`IPL_STYLE_THEME`), the approved IPL Style palette and Texture C asset (`/assets/broadcast/bidwar-broadcast-texture-c.svg`, 240×240 SVG) are defined as CSS custom properties. `IplStageFrame.tsx` and `IplHybridFrame` are **LED layout components** (full-bleed opaque `#060B24` stadium backgrounds + `cqw` container-query clips) and **must NOT be imported** into OBS V2.

Instead, OBS V2 should define a dedicated `.bw-stage[data-obs-theme="ipl-style"]` token block in `obs-v2/broadcast.css` (and an optional shared constants module `obs-v2/ipl-obs-tokens.ts` if needed by TS) that maps the approved IPL Style palette onto `.bw-stage` CSS variables while keeping `.bw-stage` itself `background: transparent`.

### 4.2 Proposed `.bw-stage[data-obs-theme="ipl-style"]` Token Map

| Token Category | CSS Variable | Proposed OBS Value | Source / Rationale |
|---|---|---|---|
| **Deep Navy / Indigo** | `--bw-navy-950` | `#06081F` | Deepest header/footer anchor |
| | `--bw-navy-900` | `#0B0A2B` | Matches `--led-surface-canvas` |
| | `--bw-navy-800` | `#100F3B` | Matches `--led-surface-base` |
| | `--bw-navy-700` | `#131247` | Matches `--stage-surface` / `--led-brand-primary` (`#1E1B6E`) |
| | `--bw-navy-600` | `#1E1B6E` | Royal indigo elevated surface |
| **Royal Blue** | `--bw-blue` | `#2563EB` | Matches `--led-brand-secondary` |
| | `--bw-blue-electric` | `#38BDF8` | Electric blue specular frame highlight |
| **Neon Lime Highlight** | `--bw-gold` (primary accent slot) | `#A3E635` | Matches `--accent` / `--led-brand-highlight` |
| | `--bw-gold-deep` | `#65A30D` | Deep lime for gradient stops |
| | `--bw-accent-strong` | `#BEF264` | High-emphasis bid / sold highlight |
| | `--bw-accent-on` | `#07061F` | Dark navy ink on lime badges |
| **Orange Decorative** | `--bw-orange` | `#F97316` | Matches `--led-brand-decorative` (slashes, live accents, rank #1 flare) |
| **Metallic Silver & Electric Blue Frame** | `--bw-frame-silver` | `linear-gradient(135deg, #F1F5F9 0%, #94A3B8 30%, #E2E8F0 55%, #475569 80%, #CBD5E1 100%)` | Adapted from `IplHybridFrame` outer bezel |
| | `--bw-frame-electric` | `linear-gradient(145deg, rgba(56, 189, 248, 0.85) 0%, rgba(37, 99, 235, 0.92) 50%, rgba(56, 189, 248, 0.7) 100%)` | Adapted from `IplHybridFrame` inner channel |
| **Panel Surfaces** | `--bw-panel` | `linear-gradient(165deg, rgba(19, 18, 71, 0.94) 0%, rgba(11, 10, 43, 0.96) 100%)` | Translucent-safe high-contrast royal indigo panel (not full-screen opaque) |
| | `--bw-panel-hi` | `linear-gradient(180deg, #1E1B6E 0%, #131247 100%)` | Elevated card / bid well |
| **Texture C Pattern** | `--bw-texture-c` | `url("/assets/broadcast/bidwar-broadcast-texture-c.svg")` | Applied **only** inside `.bw-header`, `.bw-lt-row`, `.bw-footer` (`background-size: 240px 240px; opacity: 0.45`) — **never** on `.bw-stage` |
| **Typography** | `--bw-font-display` | `"Barlow Condensed", "Arial Narrow", sans-serif` | Preserved for 1920×1080 broadcast legibility |
| | `--bw-font-heading` | `var(--bw-font-display)` | Fixes undefined `--bw-font-heading` in patti |
| | `--bw-font-mono` | `"JetBrains Mono", ui-monospace, monospace` | Tabular figures for bids/purses |
| **Glows** | `--bw-glow-gold` | `0 0 14px rgba(163, 230, 53, 0.35)` | Neon lime glow (disabled when `data-perf="on"`) |
| | `--bw-glow-cyan` | `0 0 12px rgba(56, 189, 248, 0.35)` | Electric blue glow (disabled when `data-perf="on"`) |

---

## 5. Scene-by-Scene Redesign Wireframe Descriptions

All 9 scenes keep their exact `880–1040px` lower-third bounding box and `1040–1080px` footer bar, upgraded from the flat `#141724` strip to a **stepped metallic-silver + electric-blue chamfered broadcast bar** with subtle Texture C embossed inside the panel only, neon lime (`#A3E635`) primary callouts, and orange (`#F97316`) decorative slashes.

1. **`WAITING` (`WaitingScene`):** Deep royal-indigo lower-third bar framed with 2px metallic silver top edge + electric-blue inner hairline; pulsing neon-lime dot (`16px`) beside `STANDBY` kicker (electric blue `#38BDF8`), bold white tournament headline, and muted slate subline (`#CBD5E1`).
2. **`AUCTION` (`AuctionScene` — Awaiting Bid / Leading Team / Manual Floor):**
   - *Left (`580px`):* Player circular avatar with metallic-silver + electric-blue double ring, crisp white uppercase name (dynamic sizing), `#38BDF8` role badge, `#CBD5E1` base price, and `ObsPlayerHistoryChip` styled with `--bw-gold` (`#A3E635` in IPL) top hairline.
   - *Center (`bw-seg-bid`):* Recessed royal-indigo well (`#07061F` inset) with `CURRENT BID` in electric blue/lime, `52–64px` tabular `JetBrains Mono` figure in `#A3E635` (or `#BEF264` on bid tick), and bid count / manual stage subline.
   - *Right (`bw-seg-lead`):* Leading team crest in metallic-silver frame, `LEADING` kicker (`#38BDF8`), team name, remaining purse + hammer countdown (`Xs`), or `AWAITING OPENING BID` / `MANUAL BIDDING`. Skewed `#F97316` / `#38BDF8` accent dividers separate segments.
3. **`SOLD` (`SoldScene`):** Left player identity block; Center hero celebration well with `SOLD AT` in `#A3E635` + orange celebratory accent bar, `64px` mono sold price, and buying team name in crisp white; Right `TeamPurseLoop` cycling team crests, squad count, and remaining purse in `#A3E635`.
4. **`UNSOLD` (`UnsoldScene`):** Desaturated deep-indigo panel (`data-muted`), player avatar & name on left, tilted `UNSOLD` stamp in center (`#94A3B8` border/text), and `BASE` price in right inset well.
5. **`BREAK` (`BreakScene`):** Centered `BREAK` kicker (`#F97316` / `#A3E635`), bold `56px` headline, and right-hand `BROUGHT TO YOU BY` title sponsor plate framed in electric blue.
6. **`SUMMARY` (`SummaryScene`):** Left `AUCTION / SUMMARY` title block with orange accent rule; 3–4 stat wells (`PLAYERS SOLD`, `UNSOLD`, `TOTAL SPENT`, optional `HIGHEST BID`) separated by skewed electric-blue dividers, with mono numbers in `#A3E635` / `#F8FAFC`.
7. **`TOP5` (`Top5Scene`):** Left `TOP 5 / HIGHEST SOLD` royal-indigo anchor with `#F97316` accent stripe; 5 equal-width cards with metallic-silver Rank #1 medal (`#A3E635` glow), silver Rank #2, bronze Rank #3, slate #4–#5, player name, role/team subline, and mono price in `#A3E635`.
8. **`TEAM` (`TeamScene`):** Left `78px` team crest + `SQUAD` kicker + team name + bought/slots-left; Center horizontal row of up to 6 `bw-squad-chip` cards with `#38BDF8` left border and `#0B0A2B` fill; Right `PURSE LEFT` well in `#A3E635`.
9. **`PRIZE` (`PrizePlate`):** Full-width royal-indigo + Texture C plate with neon-lime/metallic-silver rules flanking `line1` and `#CBD5E1` `line2`.

---

## 6. Transparent Canvas & Camera-Safe Rules (Audit F)

1. **Canvas Dimensions:** Fixed `1920×1080` (`BROADCAST_OVERLAY_WIDTH × BROADCAST_OVERLAY_HEIGHT`), `overflow: hidden`.
2. **Root Transparency:** `html`, `body`, `#root`, `.bw-obs-root`, and `.bw-stage` MUST remain `background: transparent !important` with `background-image: none !important`. Texture C and royal-indigo gradients are **strictly scoped** to `.bw-header`, `.bw-lt-row`, and `.bw-footer`.
3. **Camera-Safe Area (`y: 96px` to `880px`, `1920×784px`):**
   - No full-screen backdrop, no stadium floodlights, no `IplStageFrame` wrapper.
   - Only two lightweight corner/edge overlays may sit near the boundary:
     - `AuctionLiveBug` (top-center, `y ≈ 102px`): compact `LIVE` / `DELAYED` / `OFFLINE` pill.
     - `AuctionSponsorFade` (bottom-right above lower third, `y ≈ 820–870px`): currently uses raw white text with `#000` outline; redesign should give it a compact, high-contrast translucent royal-indigo pill (`rgba(11, 10, 43, 0.82)` + `1px solid rgba(56, 189, 248, 0.4)`) so it remains legible over any camera feed without needing harsh `#000` text-stroke.
4. **Action-Safe Margins:** Critical text and logos stay inside `96px` horizontal / `54px` vertical safe insets (header `padding: 0 72px 10px`, lower third `padding` aligned with `obs-v2-tokens.ts`).

---

## 7. Sponsor Placement & Information Priority

1. **Header Right (`HeaderSponsorSlot`):** Highest-priority live slot. Shows `live_streaming` partner(s) prominently if present; otherwise rotates `title` and `co` sponsors (up to 2 visible, rotating every `7000ms` when more).
2. **Camera-Edge Fade (`AuctionSponsorFade`):** Cycles all non-`live_streaming` sponsors (`fadeSponsors`) every `5200ms` above the right side of the lower third.
3. **Footer Ticker (`AuctionOutcomePatti`):** Interleaves recent `SOLD` / `UNSOLD` outcome announcements with all named sponsors (`SponsorName (Type)`), scrolling continuously at `60s` linear.
4. **Break Scene (`BreakScene`):** Dedicated `BROUGHT TO YOU BY` segment for the `title` sponsor.
5. **Full-Screen Sponsor Media (`SponsorMediaLayer`):** Unchanged (`surface="obs"`, `cover="absolute"`), triggered via SSE `sponsor_media` events.

---

## 8. Theme Persistence & Live Synchronization Analysis (Audit C)

### 8.1 Current Precedence Order in `obs-v2-overlay.tsx`

Observed in `artifacts/auction-platform/src/pages/obs-v2-overlay.tsx` (lines 86–100):
1. **URL Query Parameter (`?theme=...`):** Highest priority. Currently whitelists only `"premium-dark" | "gold" | "crimson"`.
2. **Tournament-Level Setting (`tournament.features.obsTheme` / `featuresJson.obsTheme`):** Second priority. Saved via Tournament Settings (`pages/tournament-settings.tsx` lines 2550–2607) and synced live to open OBS Browser Sources via SSE `settings_changed` → `qc.invalidateQueries(getGetTournamentQueryKey(tournamentId))`.
3. **Local Broadcast Settings (`resolveBroadcastSettings(tournamentId)`):** Third priority. Reads `localStorage` key `bidwar:broadcast-settings:${tournamentId}`, falling back to `DEFAULT_BROADCAST_SETTINGS.theme` (`"premium-dark"`).

### 8.2 Required Extensions for `"ipl-style"` (Phase 1+)

- `BroadcastTheme` in `components/broadcast/types.ts` must expand to `"premium-dark" | "gold" | "crimson" | "ipl-style"`.
- Both `parseTheme()` in `broadcast-settings.ts` and the two whitelists in `obs-v2-overlay.tsx` (lines 91 & 96) must accept `"ipl-style"`.
- `TournamentSettings` (`pages/tournament-settings.tsx`) and `BroadcastControlPanel` (`broadcast-control-panel.tsx`) must add `"ipl-style"` (`IPL Style`) as an **OBS-only** option without touching the LED theme selector or Main/Side LED persistence.

---

## 9. Performance & Accessibility Constraints (Audit G)

1. **OBS Performance Mode (`data-perf="on"`):**
   - Currently enabled by default (`DEFAULT_BROADCAST_SETTINGS.obsPerformanceMode = true`) and forced on whenever `isObsMode` is true (`broadcast-lab-layout.tsx` line 83: `props.isObsMode || props.settings.obsPerformanceMode`).
   - When `data-perf="on"`:
     - **Disabled:** `--bw-glow-*` box-shadows, `.bw-header-energy` sweep animation, `.bw-marquee`, `filter` / `box-shadow` / `text-shadow` on sponsor slots, infinite animations on `.bw-live i`, `.bw-pulse-dot`, `.bw-conn i`.
     - **Preserved:** `.bw-patti-track` (`animation-iteration-count: infinite !important`).
   - **IPL Style Performance Rule:** Texture C (`bidwar-broadcast-texture-c.svg`) is a static 240×240 SVG background tile (zero JS/animation cost). Any optional specular sheen or sweep animation added for IPL Style **must** be suppressed under `.bw-stage[data-perf="on"]`, and any `backdrop-filter: blur(...)` **must NOT** be used on OBS surfaces (avoid GPU compositor stalls in CEF/OBS Browser Source).
2. **Accessibility & Broadcast Contrast:**
   - Primary text `#F8FAFC` on `#0B0A2B` / `#131247` exceeds **14:1** contrast ratio (WCAG AAA).
   - Neon lime `#A3E635` on `#0B0A2B` exceeds **11:1** contrast ratio; dark navy `#07061F` text on `#A3E635` badges exceeds **12:1**.
   - Tabular numerals (`font-variant-numeric: tabular-nums` + `JetBrains Mono`) prevent horizontal jitter during rapid bidding.

---

## 10. Risks, Dependencies & Implementation Phases

| Phase | Scope | Key Risks & Mitigations |
|---|---|---|
| **Phase 1: Theme Plumbing & Token Foundation** | Extend `BroadcastTheme` to include `"ipl-style"`, update `obs-v2-overlay.tsx` / `broadcast-settings.ts` / `BroadcastStage.tsx`, add `.bw-stage[data-obs-theme="ipl-style"]` tokens, fix `--bw-font-heading` and `.bw-lt-solid` hardcoded `#141724`. | *Risk:* Regressing `premium-dark` / `gold` / `crimson` themes. *Mitigation:* Keep existing theme blocks intact; parameterize `.bw-lt-solid` via `var(--bw-panel)` with `#141724` fallback for non-IPL themes if needed. |
| **Phase 2: Header, Lower-Third & Footer IPL Styling** | Apply metallic-silver + electric-blue stepped borders, Texture C inside header/lower/footer surfaces only, orange decorative accents, and clean `AuctionSponsorFade` pill. | *Risk:* Painting the 96–880px camera-safe area. *Mitigation:* Automated/visual transparency check at 1920×1080 over camera layer. |
| **Phase 3: Settings UI, Preview & Regression Verification** | Add `IPL Style` option to `tournament-settings.tsx` (OBS Only card) and `broadcast-control-panel.tsx`; run unit tests (`obs-v2/__tests__`) and 1920×1080 browser verification across all scenes & `data-perf="on"`. | *Risk:* Accidental coupling with Main/Side LED or Cricket OBS. *Mitigation:* Verify `frame.scene === "CRICKET"` and LED routes remain untouched. |

---

## 11. Before Screenshots & Browser Verification Evidence

Inspected live on `http://localhost:3000` at native **1920×1080** viewport (read-only; no tournament state mutated).

### 11.1 Live Tournament Captures

| Scene | Tournament & ID | URL Verified | Observations & Evidence Path |
|---|---|---|---|
| `WAITING` | Testing (ID `12`) | `http://localhost:3000/tournament/12/obs/v2` | Renders `STANDBY — TESTING AUCTION — STANDBY FOR NEXT PLAYER`, transparent 96–880px center, demo sponsor fade + patti. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_38_shot_1_obs_v2_12_WAITING.png` |
| `AUCTION` (Awaiting Bid) | BidWar Premier League (Box Cricket) (ID `9`) | `http://localhost:3000/tournament/9/obs/v2` | Renders `Tushar Saraswat` (`Top-order Batter`, `BASE PRICE: ₹50,000`), `CURRENT BID ₹50,000` (`0 bids`), `AWAITING OPENING BID 10S`. Note: crest shows `BPL(`. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_36_shot_1_obs_v2_9_AUCTION.png` |
| `AUCTION` (Awaiting Bid) | BOX CRICKET TESTING (ID `6`) | `http://localhost:3000/tournament/6/obs/v2` | Renders `Mayank Yadav` (`Bowler`, `BASE PRICE: ₹1,000`), `CURRENT BID ₹1,000`. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_36_shot_2_obs_v2_6_AUCTION.png` |
| `AUCTION` (Floor Bidding) | SIM_BIDWAR_PREMIER_LEAGUE (ID `18`) | `http://localhost:3000/tournament/18/obs/v2` | Renders `Dhruv Jurel (Sim)` (`Wicketkeeper`), `CURRENT BID ₹20,000` (`Live floor`), `MANUAL BIDDING / FLOOR BIDDING`. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_36_shot_4_obs_v2_18_AUCTION.png` |
| `SOLD` | BidWar Champions Trophy (Outdoor Cricket) (ID `10`) | `http://localhost:3000/tournament/10/obs/v2` | Renders `Samar Jaiswal`, `SOLD AT ₹5 L · ARYAN INTERNATIONAL SCHOOL`, rotating `TeamPurseLoop` (`DPS VARANASI`, etc.), patti + sponsors. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_24_shot_1_obs_v2_direct_10_settled.png` |
| `SUMMARY` | Vyapari Network Badminton League 3.0 (Women) (ID `3`) | `http://localhost:3000/tournament/3/obs/v2` | Renders `AUCTION SUMMARY`, `PLAYERS SOLD 24`, `UNSOLD 0`, `TOTAL SPENT ₹23.5 L`, `Electrical Cable India` sponsor fade + ticker. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_36_shot_3_obs_v2_3_SUMMARY.png` |
| Preview Stack | BidWar Champions Trophy (ID `10`) | `http://localhost:3000/tournament/10/obs/v2/preview` | Verified 1920×1080 `scale(1)` wrapper, `<video>` at `z-index: 0` over `rgb(10, 10, 10)`, transparent `<iframe>` at `z-index: 1`. Screenshot: `C:\Users\win 10\.gemini\antigravity\brain\2a667031-0c6c-4714-918d-2c1dd4d96c8e\browser_sandbox\screenshots\step_12_shot_1_obs_v2_preview_10_loaded.png` |

### 11.2 Scenes Not Active During Read-Only Inspection

`AUCTION` (with an active leading team), `UNSOLD`, `BREAK`, `TOP5`, and `TEAM` were not active on any of the 8 live tournaments on `/organizer` during this read-only audit. Their layout, data bindings, and CSS rules were audited directly from `obs-v2/lower/Scenes.tsx`, `obs-v2/auction-v2-adapter.ts`, `obs-v2/broadcast.css`, and `obs-v2/preview/fixtures.ts`.

### 11.3 Transparency Verification

On `/tournament/10/obs/v2` at `1920×1080`, `html`, `body`, `#root`, `.bw-obs-root`, and `.bw-stage` all measured `1920×1080` at `(0, 0)` with `background: transparent` and the `broadcast.css` `html:has(.bw-obs-root)` / `body:has(.bw-stage)` transparency override active, leaving the `96–880px` camera-safe area 100% transparent.

---

## 12. Files Requiring Changes in Each Implementation Phase

### Phase 1 — Theme Plumbing & Tokens
- `artifacts/auction-platform/src/components/broadcast/types.ts` (add `"ipl-style"` to `BroadcastTheme`)
- `artifacts/auction-platform/src/components/broadcast/broadcast-settings.ts` (update `parseTheme`)
- `artifacts/auction-platform/src/pages/obs-v2-overlay.tsx` (allow `"ipl-style"` in URL & `features.obsTheme` checks)
- `artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx` (update `obsTheme` prop union)
- `artifacts/auction-platform/src/components/broadcast/obs-v2/broadcast.css` (add `[data-obs-theme="ipl-style"]` token block, fix `--bw-font-heading`, parameterize `.bw-lt-solid` and hardcoded gold/oklch values)

### Phase 2 — IPL Style Component & Surface Styling
- `artifacts/auction-platform/src/components/broadcast/obs-v2/broadcast.css` (stepped metallic-silver/electric-blue frames, Texture C scoped to header/lower/footer, orange accents, `AuctionSponsorFade` pill, `data-perf="on"` guards)
- `artifacts/auction-platform/src/components/broadcast/obs-v2/lower/Scenes.tsx` (replace inline hardcoded hex/rgba colors in `ObsPlayerHistoryChip` and `AuctionScene` with CSS variables)
- `artifacts/auction-platform/src/components/broadcast/obs-v2/header/Header.tsx` (replace inline hardcoded colors/shadows with CSS variables)

### Phase 3 — Settings UI & Verification
- `artifacts/auction-platform/src/pages/tournament-settings.tsx` (add `"ipl-style"` option to the **OBS Broadcast Theme (Independent)** selector)
- `artifacts/auction-platform/src/components/broadcast/broadcast-control-panel.tsx` (add `"ipl-style"` to the theme `<Select>`)
- `artifacts/auction-platform/src/components/broadcast/obs-v2/__tests__/` (add/update unit tests for `"ipl-style"` theme resolution and rendering)
