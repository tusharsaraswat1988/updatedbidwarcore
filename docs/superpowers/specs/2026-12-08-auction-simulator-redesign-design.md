# Live Auction Simulator Redesign — Design Specification

**Date:** 2026-12-08  
**Target Component:** `artifacts/auction-platform/src/components/home/auction-experience-simulator.tsx` (and modular child components under `artifacts/auction-platform/src/components/home/simulator/`)  
**Reference Production Surfaces:**
- Live LED Screen: `artifacts/auction-platform/src/components/display/v1/DisplayShell.tsx` (+ `TopStrip`, `PlayerPortrait`, `BidCenter`, `TimerPanel`, `BidLadder`, `ChyronStrip`)
- OBS Live Streaming: `artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx` (+ `header/Header.tsx`, `lower/Scenes.tsx`, `footer/Footer.tsx`)
- Team Bid Screen: `artifacts/owner-app/src/screens/LiveBid.tsx`
- Operator Desk: `artifacts/auction-platform/src/pages/auction-operator-v2.tsx`

---

## 1. Problem & Objective

The current homepage `#simulator` section (`auction-experience-simulator.tsx`) has three core UX/product issues:
1. **Viewport overflow & clipping:** At `1440×900`, `#simulator` is `1155.5px` tall, pushing `TEAMS & PURSE` and the bottom CTA bar below the fold while the fixed "Talk to us" widget overlaps the **"Create a Free Tournament"** button.
2. **Visual & functional mismatch with real BidWar screens:** The simulator uses outdated hardcoded mockups (e.g., `ActualObsStreamView` has a broken 2-line wrapped sponsor ticker and truncated text; `ActualTeamBidderView` uses `₹` rupees and a `₹1.50L` purse instead of `PT.` points and `10,00,000 PT.`, and leaves `BID` active while already leading; `ActualLedStageView` wraps `AGE: 26`, mismatches `PLAYERS REMAINING 3/4` vs. `LEFT 4`, and lists the active player in `Top 5 Sold`; `OperatorDeskPanel` duplicates team codes like `PW PW`).
3. **Unneeded surface:** `Live Viewer Screen` is not needed in the simulator and should be removed.

**Objective:** Deliver a single-screen, zero-scroll **Interactive Showcase Popup** launched from a compact homepage teaser card, showcasing the **actual production designs** of **Live LED Screen**, **OBS Live Streaming**, **Team Bid Screen**, and **Operator Desk** over unified dummy data (`PT.`), enhanced with **step-by-step short explanatory audio briefs** (with an instant Mute toggle).

---

## 2. User Experience & Layout Architecture

### 2.1 Homepage Teaser Card (Inline Entry)
- Replaces the tall inline simulator on `lovable-home.tsx` with a compact, single-glance showcase card (`<= 560px` height) that fits comfortably above the fold alongside its section heading.
- Displays:
  - A crisp preview strip of the 3 connected screens (**Live LED Screen**, **OBS Live Streaming**, **Team Bid Screen**) + **Operator Desk** badge.
  - Current sample lot snapshot (`Ankit Srivastava · 15,000 PT.`).
  - Primary CTA: **"Launch Live Auction Simulator"** (opens the popup on `led`), plus direct-launch clicks on each of the 3 screen preview cards to open the popup directly on that tab.

### 2.2 Full-Screen Simulator Popup (Single-Screen Workspace)
- Full-viewport modal overlay (`fixed inset-0 z-50`, `max-w-[1440px]`, `h-[92vh]` / `100dvh` on mobile) with backdrop blur, completely isolated from the site navbar and floating "Talk to us" widget.
- **Top Control Bar:**
  - **Screen Switcher (3 tabs):** `Live LED Screen` | `OBS Live Streaming` | `Team Bid Screen` (no `Live Viewer Screen`).
  - **Utility Controls:**
    - `Voice Guide` toggle (`On` / `Muted`)
    - `SFX` toggle (`On` / `Muted`)
    - `Reset` button (restores initial 4-player pool, `10,00,000 PT.` team purses, and clears session step history)
    - `Close (X)` button (cancels any active speech/timers and closes modal)
- **Guided Subtitle & Step Strip:**
  - A slim 1-line bar directly under the top bar showing the active step's 1-line explanation (always visible, even when `Voice Guide` is muted).
- **Two-Column Body (`grid-cols-1 lg:grid-cols-12`, fits within remaining viewport height with zero outer scroll):**
  - **Left (`lg:col-span-8`):** The active real screen (`LED`, `OBS`, or `Team Bid`).
  - **Right (`lg:col-span-4`):** The `Operator Desk`.

---

## 3. Unified Dummy Data & Simulation State

All 4 views read from a single React state hook (`useAuctionSimulatorEngine`) using **Points (`PT.`)** consistently everywhere:
- **Teams (3):**
  - `Pitch Warriors` (`PW`, `#10b981`, starting purse `10,00,000 PT.`, `maxBid` calculated dynamically with reserve)
  - `Delhi Devils` (`DEL`, `#ef4444`, starting purse `10,00,000 PT.`)
  - `Lucknow Challengers` (`LUC`, `#2563eb`, starting purse `10,00,000 PT.`)
- **Players (4):** Realistic cricket profiles with non-wrapping metadata (`Age`, `Bat`, `Bowl`, `Matches`, `Runs`/`Wickets`, `Base Price` in `PT.`).
- **Consistency Rules:**
  - `PLAYERS REMAINING` on LED and `LEFT` on Operator Desk use the exact same remaining-lot count.
  - `Top 5 Sold` only displays players whose status is `sold` in the simulator's `soldRecords` (never the currently active player on the block).
  - **Optional Rival Pushback:** When the user places a bid (via `Team Bid Screen` or `Operator Desk`), if enabled and the rival team hasn't counter-bid on this lot yet, `Lucknow Challengers` or `Delhi Devils` may place 1 automatic counter-bid after a `1.4s` delay to make the auction feel alive without hijacking control.

---

## 4. Actual Screen Designs (Modular Components)

1. **Live LED Screen (`SimulatorLedView.tsx`)**
   - Mirrors `DisplayShell.tsx` (`StageFrame` + `Barlow Condensed` / `Bebas Neue` / `Space Grotesk`):
     - `TopStrip`: Tournament name, BidWar mark, `LIVE · BIDDING OPEN`, `PLAYERS REMAINING`.
     - 3-column stage (`23% | 1fr | 24%`):
       - `PlayerPortrait` (clean photo, serial `#1`, role, non-wrapping `AGE: 26`, `BAT`, `BOWL`, stats).
       - `BidCenter` (giant `Bebas Neue` bid in `PT.`, leading team card with logo + `HIGHEST BIDDER` badge, active bidder dots).
       - `TimerPanel` (`HAMMER TIME` countdown, progress bar, 3-team `TeamsPurseBoard` in `PT.`, `NEXT MINIMUM`).
     - `BidLadder` + `ChyronStrip` (single-line sponsor strip).
     - `Top 5 Sold` sub-view toggled from Operator Desk.

2. **OBS Live Streaming (`SimulatorObsView.tsx`)**
   - Mirrors `BroadcastStage.tsx` (`obs-v2`):
     - Top `HeaderFrame`: Centered `BidWar` + `BIDWAR PREMIER LEAGUE` badge, right `JERSEY SPONSOR` slot.
     - Middle (`96–880` equivalent): Simulated `1080p60` camera feed backdrop with clear safe area.
     - Lower-third (`AuctionScene` / `SoldScene` / `UnsoldScene`): Sharp angled player portrait, `LIVE AUCTION` / `SOLD` status, full non-truncated player name, role, stats, base value in `PT.`, clear team status pills, and right-aligned `CURRENT BID` / `FINAL SOLD PRICE` in `PT.`.
     - Footer (`FooterBar`): Single-line smooth `SponsorTicker` (no two-line wrapping or clipped sponsor names).

3. **Team Bid Screen (`SimulatorTeamBidView.tsx`)**
   - Mirrors `LiveBid.tsx` (`#1e1845` deep-indigo mobile/tablet console, logged in as `Pitch Warriors`):
     - `LiveBidHeader`: Brand mark, `Pitch Warriors · LIVE`, `SYNCED` indicator, and interactive `My Squad` / `Rivals` drawer toggles.
     - `TimerBar`: Color-coded countdown (`emerald` → `amber` → `red`).
     - `PlayerCard` & `BidAmount`: Uses **`PT.`** points matching Operator Desk (`10,00,000 PT.` purse, dynamic `Max Bid`).
     - **Primary Bid Button:** Shows `BID 20,000 PT.` when another team leads; switches to a clearly styled disabled/leading state (`YOU ARE LEADING`) when `Pitch Warriors` is already highest bidder.
     - **Outcome Overlays:** `LOT WON!` celebration when `Pitch Warriors` wins, `LOT SOLD TO <TEAM>` when outbid, `UNSOLD` when passed.

4. **Operator Desk (`SimulatorOperatorDesk.tsx`)**
   - Mirrors `auction-operator-v2.tsx` essentials:
     - Active player summary + `Hammer Time` countdown.
     - `LED SCREEN:` `MAIN View` / `Top 5 Sold` toggle (when `led` tab is active).
     - `SOLD` (sub-label updates dynamically: `BID FIRST` when no bids, `HAMMER TO <CODE>` when bidding is active), `UNSOLD`, `NEXT PLAYER`.
     - `QUICK BID`: 3 team buttons (`+5k PW`, `+5k DEL`, `+10k LUC`), visually disabled for the currently leading team.
     - `TEAMS & PURSE`: Full team names + codes (no `PW PW` duplication) and accurate `Purse` / `Max Bid` in `PT.`.

---

## 5. Step-by-Step Audio Briefs (`useSimulatorVoiceGuide.ts`)

- Plays a short 1–2 sentence spoken explanation once per milestone per session (unless muted):
  1. `welcome_led`: Introduces the venue LED Screen + Operator Desk sync.
  2. `first_bid`: Highlights the hammer timer reset and rival counter-bid.
  3. `tab_obs`: Explains the OBS YouTube/Facebook broadcast lower-thirds over the camera feed.
  4. `tab_team`: Explains the Team Owner mobile bidding console and purse protection.
  5. `lot_sold`: Celebrates the SOLD outcome updating all screens, purses, and squads simultaneously.
- **Audio Delivery:** Uses `window.speechSynthesis` (with an optional pre-recorded audio URL map if studio clips are added later), immediately cancelled on Mute, tab switch to a new brief, Reset, or Modal Close.
- **Accessibility:** Every brief is simultaneously displayed in the 1-line guided subtitle bar so muted users get the exact same guidance.

---

## 6. Verification Plan

- **Typecheck & Build:** Run `pnpm --filter @workspace/auction-platform run typecheck` (or workspace typecheck/build) to verify zero TypeScript or bundling errors.
- **Browser Visual & Functional Verification:**
  - Verify homepage teaser card fits cleanly above the fold at `1440×900` with zero "Talk to us" overlap.
  - Open popup and verify all 3 tabs (`Live LED Screen`, `OBS Live Streaming`, `Team Bid Screen`) + `Operator Desk` fit on a single `1440×900` screen with zero clipping or page scroll.
  - Verify `PT.` unit consistency across all views, non-wrapping LED `AGE`, single-line OBS `SponsorTicker`, `YOU ARE LEADING` disabled state on Team Bid, `Voice Guide` mute/unmute + subtitle sync, and `SOLD` / `RESET` state transitions.
