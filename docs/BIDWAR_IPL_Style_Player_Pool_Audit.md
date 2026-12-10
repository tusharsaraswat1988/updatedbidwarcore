# BIDWAR — IPL Style: Player Pool / Player Listing Screen Audit (Phase 0)

> **Status:** Phase 0 Audit Only — No code changes made. Standard LED (`v1/`), Side LED, OBS, auction logic, and filter contracts preserved.

---

## 1. Component Map

| Layer | File / Symbol | Role |
|---|---|---|
| **Overlay Trigger / State** | [derive-led-overlay-state.ts](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/lib/led-view/derive-led-overlay-state.ts) (`derivedStateFromOverlayKey`) | Maps `displayOverlay` (`"player_wise"`, `"players"`, `"player_view"`, `"player_list"`, `"player"`) to `DerivedState = "playerWise"`. |
| **Data & Filtering** | [use-led-view.ts](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/lib/led-view/use-led-view.ts#L675-L695) (`useLedView`), [types.ts](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/lib/led-view/types.ts#L278-L330) (`mapApiPlayerFilter`, `formatLedPlayerFilterLabel`) | Derives `displayPlayerFilter`, `filteredPlayers`, and `playerFilterLabel` from SSE-backed `AuctionState`. |
| **Operator Controls** | [broadcast-studio-drawer.tsx](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/components/auction/broadcast-studio-drawer.tsx#L310-L415), [auction-operator.tsx](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/pages/auction-operator.tsx#L518-L522) | Sets `displayOverlay = "player_wise"` and `displayPlayerFilter` (`status`, `categoryId`, `teamId`). |
| **Standard LED Stage** | [v1/EffectsLayer.tsx](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/components/display/v1/EffectsLayer.tsx#L720-L736) → [player-directory-overlay.tsx](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/components/display/v1/player-directory-overlay.tsx) (`PlayerDirectoryOverlay`, `PlayerDirectoryCard`) | 3-column auto-paginated (`10s`) directory grid over `bg-black/95` with `LedTopBrandMark` and `EyesMascot` empty state. |
| **Current IPL Style Wrapper** | [IplEffectsLayer.tsx](file:///d:/bidwar/updatedbidwarcore/artifacts/auction-platform/src/components/display/ipl/IplEffectsLayer.tsx) (`derivedState === "playerWise"`) | Currently renders `IplTopRail` + raw `v1/PlayerDirectoryOverlay` + `IplSponsorChyron` (so it still shows Standard `v1/`'s `bg-black/95` box, `LedTopBrandMark`, and Standard card styling). |

---

## 2. Existing Filter Inventory & Exact Behaviour

Verified in `use-led-view.ts`, `types.ts`, `broadcast-studio-drawer.tsx`, and `player-directory-overlay.tsx`:

- **Status Filter (`displayPlayerFilter.status`):**
  - `"all"` → all players (`All Players`)
  - `"available"` → mapped by `mapApiPlayerFilter` to `"queue"`, matching `p.status === "queue" || p.status === "live"` (`Available`)
  - `"sold"` → `p.status === "sold"` (`Sold`)
  - `"unsold"` → `p.status === "unsold"` (`Unsold`)
  - `"retained"` → `p.status === "retained"` (`Retained`)
- **Team Filter (`displayPlayerFilter.teamId`):**
  - `null` (`All Teams`) or single `teamId`.
  - In `broadcast-studio-drawer.tsx:398`, selecting a team sets `status: "sold"`. In `use-led-view.ts:681`, `teamId` filters `String(p.soldToTeamId ?? "") === String(filter.teamId)` whenever `status !== "queue" && status !== "available"` (supporting `sold`, `retained`, or `all`).
- **Category Filter (`displayPlayerFilter.categoryId`):**
  - `null` (`All Categories`) or single `categoryId` (`p.categoryId === filter.categoryId`), hidden in operator UI when tournament has no categories.
- **Capabilities Verified:**
  - **Multiple simultaneous filters:** Yes — `status`, `categoryId`, and `teamId` combine with logical `AND` in `useLedView`.
  - **Multiple team selection:** **No** — single `teamId` only.
  - **Search / Sorting:** **No** search input and **no** custom sorting; `filteredPlayers` preserves `useLedView`'s player order.
  - **Pagination reset:** **Yes** — `useEffect` in `player-directory-overlay.tsx:304-307` resets `pageIndex` to `0` and clears `pinnedLivePlayerIdRef` whenever `playerFilterLabel`, `status`, `teamId`, or `categoryId` changes. Also pins `currentPlayerId`'s page when opened mid-auction (`lines 269-278`) and pauses rotation while `purseBoosterOverlay != null`.
  - **Empty results:** Renders `EyesMascot` + `"No players match this filter"` and `"0 / totalPlayers"`.
  - **Retained players & team assignment:** `retained` players carry `soldToTeamId` and `soldPrice`; `PlayerDirectoryCard` displays `"Retained at – <amount>"` + `team.name` in `#A855F7` purple.
  - **Live SSE updates:** Updates automatically via `useAuctionSocket` → `useLedView` → `filteredPlayers`.

---

## 3. Player Data-Field Mapping (`LedPlayer` & `LedTeam`)

| UI Field | Authoritative Source | Current `v1/` Usage |
|---|---|---|
| **Player Portrait & Fallback** | `player.portrait`, `player.gender` (`hasUsablePortrait`) | `cldUrl(player.portrait, "thumbnail")` or blank box (does not use `hasUsablePortrait` or gender icon fallback). |
| **Full Player Name** | `player.name` | `truncate` single line (`LED_PLAYER_NAME_CLASS`). |
| **Role / Category / City** | `player.roleRaw`, `player.categoryName`, `player.city` | **Not displayed** on `PlayerDirectoryCard`. |
| **Lot / Serial #** | `player.serialNo` | **Not displayed** on `PlayerDirectoryCard`. |
| **Base Price** | `player.basePrice` (`formatAuctionAmount`) | **Not displayed** on `PlayerDirectoryCard` (even for `queue`/`unsold`). |
| **Auction Status** | `player.status` (`queue`, `live`, `sold`, `unsold`, `retained`) | Status label + `4px` left border accent. |
| **Sold / Retained Amount & Team** | `player.soldPrice`, `teamById.get(player.soldToTeamId)` (`name`, `short`, `color`, `logoUrl`) | Shown for `sold` and `retained` (`Sold at` / `Retained at` + `team.name`; `team.logoUrl` not shown). |

---

## 4. Current Layout & Visual Issues

1. **Standard `v1/` Chrome Leak in IPL Style:** `IplEffectsLayer` renders `v1/PlayerDirectoryOverlay` directly, which injects an opaque `bg-black/95` full-screen box (hiding Broadcast Texture C), a duplicate `LedTopBrandMark` below `IplTopRail`, and Standard `Bebas Neue` card styles.
2. **Missing Key Player Context:** Cards omit `LOT #serialNo`, `roleRaw` / `categoryName`, and `basePrice` (so `Available` and `Unsold` players show only name + status).
3. **Photo Fallback Gap:** `player.portrait` is checked for truthiness without `hasUsablePortrait`, and missing photos render an empty grey square instead of a clean gender/initials fallback.
4. **Wide-Tracking Name Truncation:** `letterSpacing: "0.14em"` with single-line `truncate` clips medium/long player names prematurely, and `vw`-based font sizes ignore `@container/stage` (`cqw`/`cqh`) scaling on `1280×800` letterboxed stages.

---

## 5. Proposed IPL Style Layout & Filter Integration

Create a dedicated **`IplPlayerPoolScreen.tsx`** in `components/display/ipl/` (wired in `IplEffectsLayer.tsx` for `derivedState === "playerWise"`, leaving `v1/player-directory-overlay.tsx` untouched):

- **Frame & Background:** Uses `IplTopRail` + `IplHybridFrame` over `IplStageFrame` (so deep navy/royal-blue floodlights, Broadcast Texture C, and `IplOrangeWave` remain visible) + `IplSponsorChyron`.
- **Header Bar inside `IplHybridFrame`:**
  - Left: `header-ribbon` orange wave + crisp `#F8FAFC` filter headline (`All Players`, `Available`, `Sold`, `Unsold`, `Retained`, or Team Roster name + filter summary) + total matched count (`N Players`).
  - Right: Range & pagination pill (`1–9 of 101 • Page 1 / 12`), respecting `currentPlayerId` page-pinning and `10s` auto-rotation (paused on `purseBoosterOverlay`).
- **3-Column Broadcast Player Cards (`IplPlayerPoolCard`):**
  - Chamfered dark-navy card (`rgba(6, 11, 36, 0.72)`) with `4px` status/team accent bar:
    - Left: Clean `object-cover object-[center_15%]` portrait (`hasUsablePortrait` check + gender/initials fallback) with compact `LOT #` corner tag.
    - Right: Full player name (`Barlow Condensed`, `line-clamp-1` / tight tracking `0.03em`), `roleRaw` • `categoryName`, and bottom status/financial row:
      - `sold` / `retained`: Status pill (`SOLD` lime / `RETAINED` violet) + `soldPrice` + `team.short` / crest.
      - `queue` / `live` / `unsold`: Status pill (`AVAILABLE` sky / `LIVE` red / `UNSOLD` coral) + `Base <basePrice>`.
- **Empty State:** Clean centered IPL Style card with `EyesMascot` + `"No players match this filter"` + active filter label.

---

## 6. Responsive Recommendations (`1920×1080` & `1280×800`)

- Use `cqw`/`cqh` container units (from `DisplayStageViewport`'s `@container/stage`) instead of `vw` so `1280×800` (letterboxed `1280×720`) scales identically to `1920×1080`.
- Compute `rows` dynamically via `ResizeObserver` (`3` columns × `3–4` rows = `9–12` cards/page) with fixed row height (`grid-rows-${rows}`) so short last pages never stretch cards vertically.

---

## 7. Files Likely to Be Modified (Phase 1+ Implementation)

1. `artifacts/auction-platform/src/components/display/ipl/IplPlayerPoolScreen.tsx` *(new)*
2. `artifacts/auction-platform/src/components/display/ipl/IplEffectsLayer.tsx` *(swap `PlayerDirectoryOverlay` for `IplPlayerPoolScreen`)*
3. `artifacts/auction-platform/src/pages/ipl-led-preview.tsx` *(DEV-only preview states for `playerWise` all/filtered/empty)*

*(Zero changes to `components/display/v1/`, `components/display/side/`, `obs-v2/`, `use-led-view.ts`, or `broadcast-studio-drawer.tsx`.)*

---

## 8. Risks & Regression Tests

- **Risks:** Preserving `pinnedLivePlayerIdRef` + filter-change page-reset parity with `v1/`; preventing `cqw` font overflow on long player/team names; keeping `Broadcast Texture C` visible without reducing card text contrast.
- **Regression Tests:**
  - Unit test covering `resolveDirectoryHeader` / filter label combinations (`all`, `available`, `sold`, `unsold`, `retained`, `teamId`, `categoryId`) and pagination reset.
  - `/browser` verification at `1920×1080` and `1280×800` across All Players, Status filters, Team filter, Empty filter, and Page 2, plus confirming `Standard LED v1/` `PlayerDirectoryOverlay` is untouched.
