# BIDWAR — IPL Style OBS V2 Redesign
## Phase 4.2 Report: Sponsor Zone Orchestration, Visibility Rules & Live Sponsor Rotation

> **Status:** Code, Unit Tests (`171/171`), TypeScript (`0` errors) & Production Client + SSR Build Complete  
> **Scope:** Existing production OBS V2, `ipl-style` theme only (`.bw-stage[data-obs-theme="ipl-style"]`).  
> **No other themes, LED displays, Cricket OBS, Royal Wedding OBS, or auction business logic were modified.**

---

## 1. Sponsor Zone Inventory (Read-Only Audit)

| Zone | Component | File Path | Data Source & Category Filter | Rotation / Timer |
|---|---|---|---|---|
| **Zone A — Header Sponsor** | `HeaderSponsorSlot` | `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/auction-chrome.tsx` | `headerRightSponsors(frame.sponsors)` (`live_streaming` if present, else `explicitTitle` + `co`) | `7000ms` fade if >2 featured or >1 live |
| **Zone B — Footer Ticker** | `AuctionOutcomePatti` | `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/auction-chrome.tsx` | `frame.sponsors` (all named sponsors) + sold/unsold outcome lines | CSS linear marquee (`bw-patti-train`, `60s`) |
| **Zone C — Floating Right Sponsor Card** | `AuctionSponsorFade` | `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/auction-chrome.tsx` | `fadeSponsors(frame.sponsors)` (`tier !== "live_streaming"`) | `5200ms` fade interval |
| **Zone D — Left Live Streaming Sponsor Card** | `IplLiveStreamingSponsorCard` *(new for IPL auction)*; `LiveStreamingPartnerBug` *(Cricket only)* | `obs-v2/overlay/IplLiveStreamingSponsorCard.tsx`; `components/broadcast/obs/live-streaming-partner-bug.tsx` | `splitBroadcastSponsors(frame.sponsors).liveStreamingPartners` (`tier === "live_streaming"` only) | `600ms` initial settle, `5500ms` hold, `28000ms` interval |
| **Expanded Showcase** | `IplSponsorShowcase` | `obs-v2/overlay/IplSponsorPresentation.tsx` | `groupSponsorsForShowcase(frame.sponsors, 5)` (`title` → `co` → `associate` → `live_streaming`, deduplicated) | `6500ms` page rotation |
| **Expanded Parade** | `IplSponsorParade` | `obs-v2/overlay/IplSponsorPresentation.tsx` | `orderSponsorsForPresentation(frame.sponsors)` (deduplicated) | `4800ms` sequential rotation |

---

## 2. Root Causes of Duplicate & Competing Sponsor Rendering

1. **No centralized visibility matrix:** `BroadcastStage` rendered `AuctionSponsorFade` (Zone C) and the expanded `IplSponsorPresentationOverlay` using separate ad-hoc booleans. A floating card or its timer could remain visible above the expanded Showcase/Parade.
2. **Missing Zone D in auction `ipl-style`:** `LiveStreamingPartnerBug` was mounted only in the `!auction` (Cricket) branch of `BroadcastStage.tsx`.
3. **No deduplication in Showcase:** `orderSponsorsForPresentation` did not remove duplicate sponsor records sharing the same `id` / `tier` / `name` / `logoUrl`.

---

## 3. Centralized State Architecture & Visibility Matrix

**Authoritative controller:** `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/sponsor-zone-controller.ts`  
Maps existing `presentationContext.sponsorMode` (`"ticker"` | `"showcase"` | `"parade"`) into one canonical orchestration state (`"normal"` | `"showcase"` | `"parade"`). Zero new backend endpoints or SSE channels required.

| Sponsor Zone | `normal` (`ticker`) | `showcase` | `parade` |
|---|---|---|---|
| **Zone A — Header sponsor** | Configured (`true`) | Configured (`true`) | Configured (`true`) |
| **Zone B — Footer ticker** | Visible if enabled | Hidden | Hidden |
| **Zone C — Floating right card** | Normal rules | Hidden | Hidden |
| **Zone D — Left live sponsor card** | Periodic if eligible `live_streaming` sponsor exists | Hidden | Hidden |
| **Expanded showcase** | Hidden | Visible | Hidden |
| **Expanded parade** | Hidden | Hidden | Visible |

- All zone mounts in `BroadcastStage` derive directly from `resolveSponsorZoneVisibility(...)`.
- When Showcase or Parade activates, Zone C and Zone D unmount completely, cancelling all `setTimeout`/`setInterval` timers immediately so no stale timer can reactivate a hidden card.
- When returning to `normal`, zones restore cleanly with zero competing presentation overlays.

---

## 4. Files Changed

| File | Changes |
|---|---|
| `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/sponsor-zone-controller.ts` *(new)* | Pure `toSponsorOrchestrationState` & `resolveSponsorZoneVisibility` visibility matrix. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/IplLiveStreamingSponsorCard.tsx` *(new)* | Zone D left-side periodic Live Streaming Sponsor card (`tier === "live_streaming"` only, enter/exit from left, timer cleanup on suppress/unmount, logo aspect-ratio preserved, `performanceMode` safe). |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/overlay/sponsor-presentation.ts` | Added `deduplicateSponsors` inside `orderSponsorsForPresentation` so Showcase/Parade never show duplicate sponsor entries on the same page. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx` | Wired all 4 zones + Showcase + Parade to the single `resolveSponsorZoneVisibility(...)` matrix for `ipl-style`. Non-IPL themes remain unchanged. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/broadcast.css` | Added IPL-scoped Zone D styling (`.bw-ipl-live-sponsor-zone`, `.bw-ipl-live-sponsor-card`) with orange/electric-blue/navy visual distinction, `object-fit: contain`, zero `backdrop-filter`, and `[data-perf="on"]` shadow disable. |
| `artifacts/auction-platform/src/components/broadcast/obs-v2/__tests__/ipl-obs-phase4-2.test.ts` *(new)* | Added 15 unit tests verifying the visibility matrix, SSR rendering of all zones, deduplication, category isolation, rapid switching, SSE parsing, empty lists, theme isolation, and CSS perf rules. |

---

## 5. Verification Results

| Check | Result | Details |
|---|---|---|
| `pnpm --filter @workspace/auction-platform run test -- src/components/broadcast/obs-v2/__tests__/` | **PASS** | `15` test files passed, **`171` tests passed** (`0` failed, including 15 new Phase 4.2 tests) |
| `pnpm --filter @workspace/auction-platform run typecheck` | **PASS** | `tsc -p tsconfig.json --noEmit` — Exit code `0` (`0` errors) |
| `pnpm --filter @workspace/auction-platform run build` | **PASS** | Client (`5447` modules) + SSR (`entry-server.js` built in `26.94s`) — Exit code `0` |

---

## 6. Remaining Limitations

- **Live Browser Screenshots:** Not captured in this run. Recommend running `/browser` against a live or preview `/tournament/:id/obs/v2?theme=ipl-style` session to visually capture:
  - Normal mode (Zones A, B, C, and periodic Zone D),
  - Showcase mode (Zone A + expanded Showcase only),
  - Parade mode (Zone A + single Parade card only),
  - Showcase exit restoration,
  - Long sponsor names/logos and underlying auction scene integrity.
- **No Phase 4.3 work started.** Ready for review and approval.
