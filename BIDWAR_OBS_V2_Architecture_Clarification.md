# BIDWAR OBS V2 — Architecture Clarification Audit

> **Audit Type:** Read-Only Architectural Verification  
> **Answer:** **IPL Style is implemented purely as a fourth theme value inside the existing production OBS V2 system — NOT as a separate OBS implementation, route, or parallel version.**

---

## 1. Direct Answers to Verification Questions

| # | Question | Verified Answer | Code Evidence |
|---|---|---|---|
| 1 | Does `/tournament/:id/obs/v2` still use the original `ObsV2Overlay`? | **Yes.** | `artifacts/auction-platform/src/platform-app.tsx` line 265 mounts `ObsV2Overlay` (`@/pages/obs-v2-overlay`). `/tournament/:id/obs/lab` (line 267) and legacy `/tournament/:id/obs` (lines 278–279) also route/redirect to the same component. |
| 2 | Does it still use the existing `BroadcastStage` and existing scene components? | **Yes.** | `ObsV2Overlay` → `BroadcastLabLayout` (`components/broadcast/broadcast-lab-layout.tsx`) → `BroadcastStage` (`components/broadcast/obs-v2/BroadcastStage.tsx`) → `SceneSwitch` → `WaitingScene`, `AuctionScene`, `SoldScene`, `UnsoldScene`, `BreakScene`, `SummaryScene`, `Top5Scene`, `TeamScene`, `PrizePlate` (`obs-v2/lower/Scenes.tsx`). |
| 3 | Is `ipl-style` simply another value of the existing `BroadcastTheme`? | **Yes.** | `components/broadcast/types.ts` line 13: `export type BroadcastTheme = "premium-dark" \| "gold" \| "crimson" \| "ipl-style";` |
| 4 | Does changing between `premium-dark`, `gold`, `crimson`, and `ipl-style` change only the visual theme while retaining the same data pipeline, scene engine, and OBS route? | **Yes.** | Switching themes only updates the `data-obs-theme` attribute on `.bw-stage` in `BroadcastStage.tsx` (line 122), which activates one of the four CSS token/rule blocks in `obs-v2/broadcast.css` (76 `[data-obs-theme="ipl-style"]` selectors). React Query hooks, SSE `useAuctionSocket`, `useBroadcastDirector`, `adaptAuctionToBroadcastFrame`, and scene payloads are completely unchanged. |
| 5 | Was any new OBS route, page, stage, component tree, or parallel rendering engine created specifically for IPL Style? | **No.** | Zero new routes, zero new page files, zero new stage components, zero new adapters. Only 1 new test file (`obs-v2/__tests__/ipl-obs-theme.test.ts`) was added. |
| 6 | Does the existing OBS V2 Browser Source continue working with its original URL? | **Yes.** | `/tournament/:id/obs/v2` (with or without `?theme=ipl-style`) and `/tournament/:id/obs/v2/preview` continue working with zero URL or parameter breaking changes. |
| 7 | Are the four themes mutually selectable within the same OBS V2 system? | **Yes.** | Both **Tournament Settings → OBS Broadcast Theme (Independent)** (`pages/tournament-settings.tsx`) and **OBS Broadcast Control Panel** (`components/broadcast/broadcast-control-panel.tsx`) select from the exact same 4 values: `premium-dark`, `gold`, `crimson`, `ipl-style`. |
| 8 | Are there any duplicate components, duplicated scene logic, or separate data adapters introduced for IPL Style? | **No.** | All 4 themes share 100% of the same TSX components (`Header.tsx`, `Scenes.tsx`, `Footer.tsx`, `auction-chrome.tsx`), adapter (`auction-v2-adapter.ts`), and director (`use-broadcast-director.ts`). |

---

## 2. Existing & Actual Architecture (Unified Pipeline)

```text
/tournament/:id/obs/v2  (or /obs/lab alias, /obs redirect)
  └── ObsV2Overlay (pages/obs-v2-overlay.tsx)
        ├── Data: useAuctionSocket (SSE) + useGetTournament + useGetAuctionState + useGetTeamPurses + useListPlayers
        ├── Theme: URL ?theme= → tournament.features.obsTheme → localStorage → "premium-dark"
        └── BroadcastLabLayout (components/broadcast/broadcast-lab-layout.tsx)
              ├── Scene Engine: useBroadcastDirector (director/scene-resolver.ts)
              ├── Adapter: adaptAuctionToBroadcastFrame (obs-v2/auction-v2-adapter.ts)
              └── Renderer: BroadcastStage (obs-v2/BroadcastStage.tsx)
                    └── <div className="bw-stage" data-obs-theme={obsTheme} data-perf={...} data-broadcast-scene={...}>
                          ├── Header (obs-v2/header/Header.tsx)
                          ├── Auction Chrome (obs-v2/overlay/auction-chrome.tsx)
                          ├── Lower Third Scenes (obs-v2/lower/Scenes.tsx)
                          └── Footer & Patti (obs-v2/footer/Footer.tsx)
```

---

## 3. Files Responsible for OBS Theme Switching

| Responsibility | File |
|---|---|
| Type definition (`BroadcastTheme`) | `artifacts/auction-platform/src/components/broadcast/types.ts` |
| Validation & URL/localStorage helpers (`parseTheme`, `resolveBroadcastSettings`, `buildObsOverlayUrl`) | `artifacts/auction-platform/src/components/broadcast/broadcast-settings.ts` |
| Precedence resolution & SSE `settings_changed` live update | `artifacts/auction-platform/src/pages/obs-v2-overlay.tsx` |
| Passing `obsTheme` to stage | `artifacts/auction-platform/src/components/broadcast/broadcast-lab-layout.tsx` |
| Applying `data-obs-theme={obsTheme}` | `artifacts/auction-platform/src/components/broadcast/obs-v2/BroadcastStage.tsx` |
| Theme tokens & scoped CSS styling (all 4 themes) | `artifacts/auction-platform/src/components/broadcast/obs-v2/broadcast.css` |
| Tournament-level selector (**OBS Only** card) | `artifacts/auction-platform/src/pages/tournament-settings.tsx` |
| Local / URL builder selector | `artifacts/auction-platform/src/components/broadcast/broadcast-control-panel.tsx` |

*(Note: The other `ipl-style` matches in `components/display/**`, `lib/display-theme.ts`, and `lib/led-stage-theme.ts` belong to the separate Main/Side LED theme system, which was not modified and is not imported by OBS V2.)*

---

## 4. Architectural Duplication Discovered

**None for IPL Style.** There is zero duplicated rendering engine, zero duplicated route, and zero duplicated scene logic.

- Minor inline color fallbacks in `Header.tsx` and `Scenes.tsx` were converted to CSS variables (`var(--bw-ink-dim, ...)`, `var(--bw-line, ...)`, `var(--bw-logo-shadow, ...)`) so the single shared component tree renders cleanly under all 4 themes.
- The only pre-existing legacy duplication in the repo (unrelated to this project) is the deprecated `/obs/lab` route alias pointing to the exact same `ObsV2Overlay` component for backwards compatibility with old bookmarks.

---

## 5. Final Recommendation

**Architecture is clean and approved as-is.** No refactoring or separate OBS version is needed. `ipl-style` is strictly a theme extension of the single canonical Auction OBS V2 system (`ObsV2Overlay` → `BroadcastStage`), sharing 100% of its data pipeline, scene engine, routes, and browser-source URLs with `premium-dark`, `gold`, and `crimson`.
