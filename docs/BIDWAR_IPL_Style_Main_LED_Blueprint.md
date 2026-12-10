# BIDWAR — IPL Style: Main Live LED Design Blueprint & Visual Proposal

> **Status:** Approved Design Direction — Phase 2A Implementation Active (`components/display/ipl/`)
> **Scope:** Main Live LED (`/tournament/:id/display`) — Same BIDWAR auction data and behaviour, completely new broadcast visual presentation.

### Approved Composition & Pre-Implementation Notes
- **Three-Zone Live Composition:**
  1. **Player Monolith (`36%` left):** Full-height chamfered hero portrait (clean photography without baked-in duplicate text), overlapping angled nameplate, specs, and previous auction history.
  2. **Upper Command Deck (`64%` right, top):** **Bid Command** (`65%` — `CURRENT BID`, inline `whitespace-nowrap` tabular amount, leading franchise banner) paired with **Hammer Chronometer** (`35%` — radial countdown arc + `NEXT MIN` / `INCREMENT` tiles).
  3. **Right-Side Purse & Ladder Area (`64%` right, lower):** **Dark Indigo Franchise Purse Matrix** (`2×4`, leader-pinned when `> 8` teams) + **Bid Ladder** (`1–3` recent bids) spanning the right-side area.
- **Audit Polish Items Applied in Phase 2A:**
  1. Inline `whitespace-nowrap` on mega bid & `SOLD` price so `₹` never wraps onto a separate line.
  2. High-contrast status pills (`LIVE BIDDING` / `PAUSED` / `BREAK`) and larger 50ft-legible `MAX` / squad typography in the Purse Matrix.
  3. Balanced Idle left column with compact Competing Franchises strip between KPIs and QR card.
  4. Clean player photography (`object-[center_15%]`, no mockup/browser floating `X` icon).

---

## 1. Audit of Current Standard LED Composition

The existing Standard LED (`components/display/v1/`) uses a **4-row × 3-column symmetric utility layout** across all 5 Standard colour variations (`Stadium Gold`, `Royal Sapphire`, `Emerald Cup`, `Crimson Final`, `Custom Accent`):

- **Grid:** `TopStrip (6.6cqh)` → `3-col body [PlayerPortrait 23% | BidCenter 1fr | TimerPanel 24%]` → `BidLadder (6.7–12%)` → `ChyronStrip (4.5–8%)`.
- **Visual Language:** Flat rectangular borders (`border-l-4`, `bg-white/95` leading team card, light-mode white `TeamsPurseBoard` card inside `TimerPanel`, centered unadorned `Bebas Neue` mega bid).
- **Idle State (`SponsorSpotlight`):** 2-column dark gradient split with tournament lockup + 3-team franchise strip + QR card on the left, and rotating sponsor card on the right.
- **Why changing colours/textures on `v1/` is a reskin:** Swapping `#FFD700` → `#A3E635` and `#050507` → `#0B0A2B` + Broadcast Texture C preserves the exact Standard 23%/1fr/24% column proportions, white `TeamsPurseBoard` box, flat rectangular team bar, and Standard overlay compositions. Even with identical data, it still reads as Standard LED in a different palette.

---

## 2. Complete Auction State & Data Dependency Map

All data originates from `useAuctionSocket(tournamentId)` + `useLedView(tournamentId, connectionStatus)` (`LedView` in `lib/led-view/types.ts`), which **IPL Style will reuse 100% unchanged**:

| State (`DerivedState` / Trigger) | Authoritative Data Dependencies | Reuse vs New Presentation |
|---|---|---|
| **Live Bidding (`bidding`)** | `currentPlayer` (`LedPlayer`), `state.currentBid`, `currentBidLabel`, `leadingTeam` (`LedTeam`), `hasTeamBid`, `uniqueBidders`, `state.countdown`, `timerCeiling`, `nextMinLabel`, `incrementLabel`, `ladder`, `state.teams`, `remaining`, `totalPlayers`, `sponsors` | **Reuse** `LedView` + audio hooks; **New** `IplLiveStage` |
| **Idle w/ Player (`idle` + `currentPlayer`)** | Same as `bidding`, with `hasTeamBid = false` (`"Bid Starts At"` + `basePrice`), `state.isBidding = false` | **Reuse** `LedView`; **New** `IplLiveStage` standby mode |
| **Idle / Waiting (`idle` + `!currentPlayer`)** | `tournament`, `sponsors` (`title`/`co_sponsor`/`normal`), `buildAuctionSpotlightSnapshot(view, tournamentId)` (KPIs, teams, fan QR `D712509`) | **Reuse** `buildAuctionSpotlightSnapshot`; **New** `IplIdleStage` |
| **Pre-Auction (`preAuction`)** | `state.displayCountdown` (`endsAt`, `message`) | **New** `IplPreAuctionOverlay` |
| **Random Player Reveal** | `view.randomPlayerReveal`, `state.players`, `roleLabel`, `tournament.auctionUnit` | **Reuse** `listenToRandomReveal` & timing; **New** `IplRevealOverlay` (or IPL-styled variant) |
| **New Player Announcement** | `prev === "awaitingNext" && derivedState === "bidding"`, `currentPlayer.name` | **New** `IplNowBiddingBanner` |
| **Sold (`sold`)** | `currentPlayer`, `leadingTeam` / `lastOutcome`, `currentBidLabel` / `amount` | **New** `IplSoldOverlay` (hero stadium celebration) |
| **Unsold (`unsold`)** | `currentPlayer`, `basePrice` | **New** `IplUnsoldOverlay` (distinct slate/crimson pass graphic) |
| **Deferred (`awaitingNext`)** | `currentPlayer` / `lastOutcome` | **New** `IplDeferredOverlay` |
| **Paused (`paused`)** | `state.pausedAt` / `tournament.name` | **New** `IplPausedOverlay` (zero ambient motion) |
| **Break (`break`)** | `state.displayCountdown` (`endsAt`, `message`), `sponsors` (`title`) | **New** `IplBreakOverlay` |
| **Team Purse (`teamPurse`)** | `state.teams` (`purse`, `totalPurse`, `maxBidAllowed`, `playersBought`, `squadCap`) | **New** `IplTeamPurseOverlay` |
| **Team-Wise (`teamWise`)** | `view.teamSquads` (`LedTeamSquad[]`), `computeTeamWiseGrid` | **Reuse** `computeTeamWiseGrid` math; **New** `IplTeamWiseOverlay` |
| **Player-Wise (`playerWise`)** | `state.players`, `playerFilterLabel`, `displayPlayerFilter` | **New** `IplPlayerWiseOverlay` |
| **Top 5 Sold (`topSold`)** | `view.topSold` (`LedTopSold[]`) | **New** `IplTopSoldOverlay` |
| **Fortune Wheel (`fortuneWheel`)** | `view.fortuneWheel` | **Reuse** spin state; **New** IPL frame around wheel |
| **Purse Booster** | `view.purseBoosterOverlay` | **New** `IplPurseBoosterOverlay` |
| **Banner (`banner`)** | `view.banner` (`url`, `fit`) | **Reuse** safe-area framing + `IplIdleStage` fallback if `!url` |
| **Boot / Reconnect / Stale** | `resolveReconnectStandby(view, feed.state)`, `feed.secondsSinceLastActivity` | **Reuse** `resolveReconnectStandby`, `BootSplash`, `DisplayConnectionBanner` |

---

## 3. New IPL Style Visual Direction & Screen Blueprint

### Visual Language
- **Surface Foundation:** Deep Indigo (`#0B0A2B`) → Royal Blue (`#131247` / `#1E1B6E`) layered over **BIDWAR Broadcast Texture C** (`bidwar-broadcast-texture-c.svg`, matte embossed, static).
- **Frame Geometry:** Chamfered 45° corner cuts (`clip-path: polygon(...)`) with **Metallic Silver + Electric-Blue hybrid borders** (`--led-frame-gradient`), replacing Standard's flat rectangles.
- **Accent & Hierarchy:** Neon Lime (`#A3E635`) exclusively for high-priority broadcast calls-to-action (`CURRENT BID`, `HIGHEST BIDDER`, active lot beacon, `OUR SPONSORS` tab); Warm Orange (`#F97316`) strictly for subtle decorative corner ticks, sequence badges, and stadium dividers.
- **Typography:** Bold condensed broadcast display (`Barlow Condensed` 700/800 uppercase) for player names, bid amounts, and franchise titles; `JetBrains Mono` / tabular-nums for countdowns and currency; `Space Grotesk` for crisp micro-labels.
- **Motion:** Crisp horizontal broadcast wipes, angled shear-in reveals (`cubic-bezier(0.22, 1, 0.36, 1)`), subtle lime-border pulse on bid update (never full-screen flash), and zero ambient motion when paused or `prefers-reduced-motion: reduce`.

### Blueprint A — Live Bidding State (`1920×1080` & `1280×800`, 16:9 `@container/stage`)

```text
+---------------------------------------------------------------------------------------------------+
| [CREST] TOURNAMENT NAME | PRESENTED BY [SPONSOR]       [bidWAR]      [● LIVE]  POOL: 101 / 120    |  6.2cqh
+-----------------------------------+---------------------------------------------------------------+
|  PLAYER SHOWCASE MONOLITH (36%)   |  COMMAND STAGE (64%)                                          |
|  +-----------------------------+  |  +-----------------------------------+---------------------+  |
|  | [LOT #042]      [STAR/CAP]  |  |  |  CURRENT BID                      |  HAMMER TIME        |  |
|  |                             |  |  |                                   |    ( ( 00:12 ) )    |  |
|  |       [PLAYER PORTRAIT]     |  |  |     ₹ 1,25,00,000                 |   [ARC PROGRESS]    |  |
|  |       (Hero Cutout/Crop)    |  |  |                                   +---------------------+  |
|  |                             |  |  |  [TEAM COLOR SLASH]               | NEXT MIN: ₹1.30 CR  |  |
|  +-----------------------------+  |  |  [CREST] FRANCHISE NAME           | INCR:     ₹5 LAKH   |  |
|  | // PLAYER FULL NAME         |  |  |  [HIGHEST BIDDER]  • • • • •     +---------------------+  |
|  |    ALL-ROUNDER • MUMBAI     |  +---------------------------------------------------------------+
|  +-----------------------------+  |  FRANCHISE PURSE MATRIX (Dark Indigo Mode — 2x4 / Paged)      |
|  | [BAT: RHB] [BOWL: RAM]      |  |  [T1 Purse/Max] [T2 Purse/Max] [T3 Purse/Max] [T4 Purse/Max] |
|  | [HISTORY: PREV SOLD ₹85L]   |  |  [T5 Purse/Max] [T6 Purse/Max] [T7 Purse/Max] [T8 Purse/Max] |
|  +-----------------------------+  +---------------------------------------------------------------+
|                                   |  BID LADDER  [1. T1 ₹1.25CR]  [2. T4 ₹1.20CR]  [3. T1 ₹1.15CR] |
+-----------------------------------+---------------------------------------------------------------+
| [OUR SPONSORS //]   [SPONSOR 1]  ◆  [SPONSOR 2]  ◆  [SPONSOR 3] ...                      [bidWAR] |  5.2cqh
+---------------------------------------------------------------------------------------------------+
```

### Key Structural Differences vs. Standard LED

| Zone | Standard LED (`v1/`) | New IPL Style (`ipl/`) |
|---|---|---|
| **Overall Split** | 3 equal-ish columns (`23% \| 1fr \| 24%`) + full-width bottom `BidLadder` row | **Asymmetric 2-Stage Split (`36%` Player Monolith \| `64%` Command Stage)** with `BidLadder` integrated into the Command Stage |
| **Player Presentation** | Narrow `23%` left card; 62% photo / 38% specs | Hero `36%` chamfered broadcast monolith with angled overlapping nameplate, neon-lime/orange corner ticks, and spec telemetry pills |
| **Bid & Leading Team** | Centered floating `Bebas Neue` number + white rectangular `border-l-4` bar | Chamfered **Live Bid Plate** (`Barlow Condensed` tabular numerals) + full-width **Franchise Banner** with angled team-colour slash & neon-lime `HIGHEST BIDDER` pill |
| **Timer & Urgency** | Vertical right column (`24%`) with flat bar + `EyesMascot` | Dedicated **Hammer Chronometer** quadrant with segmented arc/ring countdown + stacked `NEXT MIN` / `INCREMENT` telemetry tiles |
| **Team Purse Board** | Light-mode white card (`#ffffff` / `slate-900`) embedded inside `TimerPanel` | **Dark Indigo Stadium Matrix** (chamfered dark-glass franchise tiles with team colour bar, remaining purse, `MAX` bid, and squad fill bar) |
| **Idle (`SponsorSpotlight`)** | 2-column dark split with rounded cards | Broadcast Studio **Arena Showcase**: Left hero tournament monolith + telemetry strip + franchise parade; Right chamfered **Partner Spotlight** podium with metallic silver + electric-blue frame |
| **Sold / Unsold** | Centered `auction-sold-slam` badge over stage | Full-stage **Broadcast Outcome Slate**: diagonal team-colour stadium sweep, hero player + team crest lockup, and `SOLD FOR` / `LOT PASSED · UNSOLD` metallic nameplate |

---

## 4. Architecture: Reuse vs. New Visual Components

Standard LED (`components/display/v1/`) remains **100% untouched**.

### Reused Unchanged (Data, State, Audio, Routing, Persistence)
- `pages/display.tsx` & `TournamentCodeGate`
- `components/display/display-shell.tsx` (`useAuctionSocket`, `useLedView`, `useAuctionConnectionState`, `resolveReconnectStandby`, `useDisplayAudioLeader`, `useBroadcastAudio`, `DisplayStageViewport`, `StageThemeProvider`)
- `lib/led-view/*` (`use-led-view.ts`, `derive-led-overlay-state.ts`, `types.ts`, `portrait-footer-stats.ts`, `squad-metrics.ts`)
- `lib/led-stage-theme.ts`, `lib/display-theme.ts`, `tournament-features.ts`, `tournaments.ts`

### New Independent Presentation Layer (`components/display/ipl/`)
In `DisplayShell.tsx` (or `LedStageContent`), branch cleanly on `theme.designSystem === "ipl-style"`:
- `IplStageContent.tsx` — Root stage router for IPL Style (owns `RandomPlayerReveal` timing + `IplLiveStage` / `IplIdleStage` / `IplEffectsLayer`)
- `IplTopRail.tsx` — Bevelled broadcast top header
- `IplPlayerMonolith.tsx` — `36%` hero player showcase + angled nameplate + specs + history
- `IplBidCommandPlate.tsx` — Live bid hierarchy + franchise banner + bidder dots
- `IplHammerChronometer.tsx` — Arc/ring countdown + `NEXT MIN` / `INCREMENT` tiles
- `IplFranchisePurseMatrix.tsx` — Dark indigo multi-team purse & max-bid grid
- `IplBidTicker.tsx` — Angled 3-slot bid ladder
- `IplSponsorChyron.tsx` — Angled neon-lime partner badge + marquee
- `IplIdleStage.tsx` — Dedicated IPL Style idle / pre-auction / spotlight composition
- `IplEffectsLayer.tsx` — Dedicated IPL Style `sold`, `unsold`, `deferred`, `paused`, `break`, `preAuction`, `teamWise`, `playerWise`, `topSold`, `teamPurse`, `fortuneWheel`, `purseBooster`, `banner` overlays

---

## 5. Verification Plan (Post-Implementation)
Once approved and implemented, we will verify side-by-side in `/browser` at `1920×1080` and `1280×800`:
- Standard LED (`Stadium Gold`) vs. IPL Style rendering **identical auction data**.
- All states: `idle`, `bidding`, `sold`, `unsold`, `awaitingNext`, `paused`, `break`, `preAuction`, `teamWise`, `playerWise`, `topSold`, `teamPurse`.
- Zero regression to Standard LED, Side LED, or OBS.
