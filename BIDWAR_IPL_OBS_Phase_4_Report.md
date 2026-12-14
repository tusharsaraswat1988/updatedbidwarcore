# BIDWAR — IPL Style OBS V2 Redesign
## Phase 4 Execution Report: Live Broadcast Motion, Event Graphics & Sponsor Activation

> **Status:** Code, Unit Tests, TypeScript (`auction-platform`) & Production Client + SSR Build Complete  
> **Scope:** IPL Style OBS V2 only (`.bw-stage[data-obs-theme="ipl-style"]`). No browser verification performed in this phase (per stop condition).  
> **Approved Foundation:** Phases 0–3 (`BIDWAR_IPL_OBS_Phase_1_Report.md`, `BIDWAR_IPL_OBS_Phase_2_Report.md`, `BIDWAR_IPL_OBS_Phase_3_Report.md`).

---

## 1. Initial Read-Only Architecture & Data-Flow Audit

| Surface / Contract | File(s) Inspected | Findings |
|---|---|---|
| OBS V2 Entry & Layout | `src/pages/obs-v2-overlay.tsx`, `src/components/broadcast/broadcast-lab-layout.tsx` | `ObsV2Overlay` fetches tournament/auction state/purses/players over SSE + query polling and passes them into `BroadcastLabLayout` → `useBroadcastDirector` → `adaptAuctionToBroadcastFrame` → `BroadcastStage`. |
| Stage & Zones | `src/components/broadcast/obs-v2/BroadcastStage.tsx` | Root `.bw-stage[data-perf][data-broadcast-scene][data-obs-theme]`. Three zones: Header (`0–96px`), transparent camera-safe area (`96–880px`), Lower Third (`880–1040px`) + Footer (`1040–1080px`). |
| Scenes, Header, Footer & Chrome | `obs-v2/lower/Scenes.tsx`, `obs-v2/header/Header.tsx`, `obs-v2/footer/Footer.tsx`, `obs-v2/overlay/auction-chrome.tsx` | Auction header uses 3-column grid (`bw-header-zones`) with `TournamentBrand`, centered `BidWarLiveBrand`, and `HeaderSponsorSlot`. Footer renders `AuctionOutcomePatti` in auction mode. |
| Real Auction Events (`SOLD`, `UNSOLD`, `DEFER`) | `artifacts/api-server/src/routes/auction.ts`, `src/lib/auction-display-status.ts` | Backend persists real `auction_sessions.lastOutcome` for **`sold`**, **`unsold`**, and **`deferred`** (`POST /tournaments/:tid/auction/defer-player` at `auction.ts:4906`). Prior to Phase 4, `auction-display-status.ts` dropped `"deferred"`. |
| Sponsor Data & Transport | `src/lib/presentation-context.ts`, `src/hooks/use-presentation-context.ts`, `artifacts/api-server/src/lib/led-overlay-patch.ts`, `artifacts/api-server/src/lib/presentation-context-write.ts` | Existing authoritative operator → OBS V2 transport is `POST /api/tournaments/:tid/auction/presentation-context` with optimistic concurrency (`expectedRevision`), persisted in `obsContextJson` and broadcast via SSE `emitAuctionStateEvent`. No new API endpoints or SSE channels were required. |
| Operator Panel | `src/pages/auction-operator-v2.tsx`, `src/components/auction/broadcast-studio-drawer.tsx`, `src/components/auction/auction-obs-broadcast-tools.tsx` | `BroadcastStudioDrawer` (OBS tab) hosts live OBS controls (`AuctionObsBroadcastTools`). Top bar hosts LED / OBS status badges. |
| Performance Mode | `broadcast-lab-layout.tsx`, `obs-v2/broadcast.css` | `performanceMode: isObsMode \|\| settings.obsPerformanceMode` sets `data-perf="on"`. Existing `@media (prefers-reduced-motion: reduce)` block present. |

---

## 2. Files Changed

| File | Changes |
|---|---|
| `artifacts/api-server/src/lib/led-overlay-patch.ts` | Added `SponsorPresentationMode` (`"ticker" \| "showcase" \| "parade"`), `readSponsorPresentationMode`, and optional `sponsorMode` field on `PresentationContextState` (omitted when idle/`"ticker"`). |
| `artifacts/api-server/src/lib/presentation-context-write.ts` | Passed optional `sponsorMode` through `commitPresentationContext` (optimistic concurrency preserved). |
| `artifacts/api-server/src/routes/auction.ts` | Extended Zod schema on `POST /tournaments/:tournamentId/auction/presentation-context` to accept optional `sponsorMode: z.enum(["ticker", "showcase", "parade"]).nullable().optional()`. |
| `artifacts/auction-platform/src/lib/presentation-context.ts` | Added `SponsorPresentationMode`, `readSponsorPresentationMode`, and parsed optional `sponsorMode` in `parsePresentationContext`. |
| `artifacts/auction-platform/src/hooks/use-presentation-context.ts` | Added optional `sponsorMode` to `SetPresentationContextBody`. |
| `artifacts/auction-platform/src/lib/auction-display-status.ts` | Extended `AuctionDisplayOutcome` / `resolveAuctionDisplayOutcome` / `outcomeEventKey` for real `"deferred"` outcomes (plus legacy `"Brought later:"` fallback) and added `deferredRecordFromOutcome`. |
| `artifacts/auction-platform/src/components/broadcast/use-broadcast-director.ts` | Narrowed `outcomeType` to `"sold" \| "unsold" \| null` so shared director contract remains untouched for LED and other themes. |
| `artifacts/auction-platform/src/pages/liveviewer.tsx` | Narrowed legacy `lastResult` fallback to `"sold" \| "unsold"` so Live Viewer behavior remains unchanged. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/ipl-event-queue.ts` *(new)* | Pure priority/dedupe event queue (`SOLD` 30 > `UNSOLD` 20 > `DEFERRED` 10), stale-event rejection, hold clamping (`3500–12000ms`), and missing-field fallbacks. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/IplEventGraphic.tsx` *(new)* | Animated IPL-style `SOLD`, `UNSOLD`, and `DEFERRED` event reveal graphic anchored inside the lower-third zone (`880–1040px`). |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/sponsor-presentation.ts` *(new)* | Pure sponsor ordering (`title` → `co` → `associate` → `live_streaming`), tier rank, category labels, and balanced 4–6 card showcase pagination. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/IplSponsorPresentation.tsx` *(new)* | `IplSponsorShowcase` (4–6 cards with smooth page transitions) and `IplSponsorParade` (sequential enter-from-left spotlight). |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/header/Header.tsx` | Added `computeTournamentNameTier` (`md`, `lg`, `xl`, `xxl`) and slow marquee fallback (`data-marquee="true"`) only for very long tournament names (`> 44` chars). |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx` | Wired IPL-only `sponsorMode` (hides bottom ticker during `showcase`/`parade`, restores in `ticker`) and `iplEvent` rendering. All other themes untouched. |
| `artifacts/auction-platform/src/components/broadcast/broadcast-lab-layout.tsx` | Connected `parsedPresentation.sponsorMode` and real-outcome `iplEventState` queue (hydration-safe so stale persisted outcomes never fire on mount). |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/broadcast.css` | Added Phase 4 motion keyframes, Texture C drift, header diagonal stripe light sweep, lower-third metallic edge sweep, LIVE pulse, numeric pop, event graphic styles, sponsor showcase/parade styles, tournament name marquee, and `[data-perf="on"]` / `prefers-reduced-motion` overrides — strictly under `.bw-stage[data-obs-theme="ipl-style"]`. |
| `artifacts/auction-platform/src/components/auction/auction-obs-broadcast-tools.tsx` | Added dedicated **Sponsor Presentation (OBS V2)** controls (`Showcase`, `Parade`, `Stop`) in panel mode with active-state feedback. |
| `artifacts/auction-platform/src/components/auction/broadcast-studio-drawer.tsx` | Passed `sponsorMode` from `presentationContext` to `AuctionObsBroadcastTools`. |
| `artifacts/auction-platform/src/pages/auction-operator-v2.tsx` | Added dedicated compact **SPONSORS** trigger button in the operator top bar (separate from auction bidding controls) with live `Showcase` / `Parade` state feedback. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/__tests__/ipl-obs-phase4.test.ts` *(new)* | Added 14 unit tests covering all Phase 4 requirements. |

---

## 3. Motion Effects Implemented (Scoped to `ipl-style`)

- **Texture C lighting variation:** Subtle opacity drift (`bw-ipl-tex-drift`, 10–12s) on header (`::before`) and lower-third (`::after`). No full-screen animation.
- **Header diagonal stripe light sweep:** Stationary orange (`.bw-slash-a`) and electric-blue (`.bw-slash-b`) diagonal strips with moving `::after` glint highlights (`bw-ipl-stripe-glint`, staggered delays).
- **Lower-third highlight sweep:** Subtle metallic/lime-cyan sweep traveling across the top 3px edge (`bw-ipl-edge-sweep`).
- **LIVE indicator pulse:** Gentle scale/opacity pulse (`bw-ipl-live-pulse`).
- **Numeric emphasis:** Subtle pop (`bw-ipl-num-pop`) on `.bw-bid` updates.
- **Scene transitions:** Controlled fade + directional translate via Framer Motion (`AnimatePresence`).
- **No `backdrop-filter`:** Verified by unit test across `broadcast.css`.
- **Camera-safe zone (`96–880px`):** Remains transparent and free of persistent animated backgrounds.

---

## 4. Real Auction Event Source & Trigger Mapping

| Event | Backend Source | Payload Fields | Visual Treatment |
|---|---|---|---|
| `SOLD` | `POST /tournaments/:tid/auction/sell` → `state.outcome.type === "sold"` | `playerId`, `playerName`, `photoUrl`, `teamName`, `teamLogoUrl`, `amount` | Large italic `SOLD` badge, neon-lime primary (`#A3E635`), electric-blue/silver frame, sold amount & winning team. |
| `UNSOLD` | `POST /tournaments/:tid/auction/unsold` → `state.outcome.type === "unsold"` | `playerId`, `playerName`, `photoUrl`, `amount` (optional base) | Slate/silver `UNSOLD` badge with controlled red accent border (`rgba(239, 68, 68, 0.78)`), distinct from `SOLD`. |
| `DEFERRED` | `POST /tournaments/:tid/auction/defer-player` → `state.outcome.type === "deferred"` | `playerId`, `playerName`, `photoUrl`, `amount` (base price) | Orange `DEFERRED` badge (`#F97316`), `RETURNED TO QUEUE` subtitle, distinct from `SOLD` and `UNSOLD`. |

**Lifecycle safeguards:** Hydration-safe (initial persisted outcome marked seen without triggering), deterministic deduplication by `outcomeEventKey`, priority ordering (`SOLD > UNSOLD > DEFERRED`), stale-timestamp rejection, configurable clamped hold (`settings.soldAnimationDurationMs`, `3500–12000ms`), and graceful missing-field fallbacks.

---

## 5. Sponsor Action Source, Transport & Presentation Modes

- **Transport:** Reused `POST /api/tournaments/:tid/auction/presentation-context` with optional `sponsorMode` (`"ticker" | "showcase" | "parade" | null`). No new API route or SSE contract created.
- **States:** `ticker` (default; omitted from persisted JSON), `showcase`, `parade`.
- **Ticker hide/restore:** When `sponsorMode` is `"showcase"` or `"parade"` on `ipl-style`, the bottom `AuctionOutcomePatti` ticker is hidden while the live auction scene remains mounted underneath. Selecting **Stop** restores `ticker`.
- **Showcase mode:** Displays 4–6 real sponsors per page (`groupSponsorsForShowcase`), balanced to avoid tiny trailing groups, rotating smoothly every `6.5s`.
  - **Title Sponsor:** Neon-lime frame + subtle glow + strongest prominence.
  - **Co-Sponsor:** Electric-blue frame + silver/cyan accents.
  - **Other Sponsors:** Consistent navy/silver cards.
- **Parade mode:** Sequential presentation entering from the left into a center-left band (`top: 760px; left: 48px`), showing logo (or initials fallback, never stretched via `object-fit: contain`), name, category, and step counter (`1 / N`).
- **Operator controls:** Dedicated **SPONSORS** trigger in `auction-operator-v2.tsx` top bar opens the OBS tab of `BroadcastStudioDrawer`, where `Showcase`, `Parade`, and `Stop` buttons live — completely separate from OBS output and auction bidding buttons.

---

## 6. Header Tournament Name Fix

- Implemented `computeTournamentNameTier(fullName)`:
  - `md` (`≤ 20` chars): full default scale, no marquee.
  - `lg` (`21–32` chars): `32px`, no marquee.
  - `xl` (`33–44` chars): `25px`, no marquee.
  - `xxl` (`> 44` chars): `22px`, slow linear marquee (`bw-ipl-header-marquee`, 18s) with masked edges.
- Preserves tournament crest, center BIDWAR logo, and title/co-sponsor placement. Marquee stops cleanly under `[data-perf="on"]` and `prefers-reduced-motion`.

---

## 7. Performance Mode & Reduced Motion

Under `.bw-stage[data-obs-theme="ipl-style"][data-perf="on"]` and `@media (prefers-reduced-motion: reduce)`:
- Texture drift, stripe glint sweeps, lower-third top-edge sweep, numeric pop, header marquee, and LIVE pulse animations are disabled (`animation: none`).
- `::after` sweep pseudo-elements are hidden under `[data-perf="on"]`.
- Optional `box-shadow` glows and `text-shadow` are disabled while preserving layout, readability, event visibility, and sponsor presentation.

---

## 8. Tests & Build Results

| Command | Result | Details |
|---|---|---|
| `pnpm --filter @workspace/auction-platform run test -- src/components/broadcast/obs-v2/__tests__/` | **PASS** | `14` test files passed, **`155` tests passed** (`0` failed, including 14 new Phase 4 tests) |
| `pnpm --filter @workspace/auction-platform run typecheck` | **PASS** | `tsc -p tsconfig.json --noEmit` — Exit code `0` (`0` errors) |
| `pnpm --filter @workspace/auction-platform run build` | **PASS** | Client (`5445` modules) + SSR (`entry-server.js` built in `24.03s`) — Exit code `0` |
| `pnpm --filter @workspace/api-server run typecheck` | **Pre-existing errors only** | Zero errors in `led-overlay-patch.ts`, `presentation-context-write.ts`, or `sponsorMode`; unrelated pre-existing `@workspace/db` schema-drift errors exist in other api-server files. |

---

## 9. Remaining Limitations & Next Steps

1. **No Browser Visual Verification in Phase 4:** Per the Phase 4 stop condition, live browser screenshots and visual walkthroughs were not performed. Recommend spot-checking `SOLD`/`UNSOLD`/`DEFERRED` reveals, `Showcase`/`Parade` timing, and long tournament names in OBS / Chrome at `1920×1080` before live broadcast use.
2. **Pre-existing `api-server` Typecheck Drift:** Outside Phase 4 scope; unrelated `@workspace/db` exports (`sportCapabilitiesTable`, `roleCapabilityDefaultsTable`, etc.) report errors in `api-server` `typecheck`.
3. **Other Themes Untouched:** `premium-dark`, `gold`, `crimson`, Main LED, Side LED, Cricket OBS V2, and Royal Wedding OBS were not modified.
