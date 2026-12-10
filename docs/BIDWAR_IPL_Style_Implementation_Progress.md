# BIDWAR — IPL Style Broadcast Theme Implementation Progress

> **Reference:** [BIDWAR_Broadcast_Theme_System_Master_Spec.md](./BIDWAR_Broadcast_Theme_System_Master_Spec.md) (Frozen Standardization Baseline — unmodified)

## Current Status

**PHASE 1 — IPL STYLE FOUNDATION: APPROVED & COMPLETE**

- **Phase 0 (Baseline & Code Mapping):** Complete
- **Phase 1 (IPL Style Foundation & Design-System Separation):** Approved & Complete
- **Phase 2A (Main Live LED — Independent `components/display/ipl/` Presentation Layer):** Implemented & Browser-Verified (awaiting review before Side LED / OBS)

---

## Architecture Summary

- **Design-System Separation:**
  - `ledDesignSystem`: `"standard" | "ipl-style"` (default `"standard"`) in `TournamentFeatures` (`lib/platform-core/src/tournament-features.ts`).
  - `ledTheme`: `"stadium-gold" | "royal-sapphire" | "emerald-cup" | "crimson-final" | "custom"` (Standard colour variations only).
  - `obsTheme`: Independent OBS theme (`"premium-dark" | "gold" | "crimson"`).
  - Backward compatibility: Existing tournaments without `ledDesignSystem` resolve to `"standard"` + their saved `ledTheme` / `ledCustomAccent`. Legacy `ledTheme: "ipl-style"` normalizes to `ledDesignSystem: "ipl-style"`.
- **Assets & Tokens:**
  - Original Broadcast Texture C SVG: `artifacts/auction-platform/public/assets/broadcast/bidwar-broadcast-texture-c.svg` (`240×240` seamless square tile, static).
  - IPL Style token set (`IPL_STYLE_THEME` in `artifacts/auction-platform/src/components/display/v1/themes.ts` & `IPL_STYLE_DISPLAY_THEME` in `artifacts/auction-platform/src/lib/display-theme.ts`).
  - Unified stage attributes (`data-led-design-system`, `data-led-theme`) exposed on `StageFrame.tsx` and `SideStageFrame.tsx`.

---

## Phase 1 Final Cross-Output Verification Matrix

Verified via `/browser` on `http://localhost:3000` (Tournament ID `4` — *Ishita School Premier Cricket League*, auction code `D712509`):

| Check | Result | Notes / Routes |
|---|---|---|
| Main LED IPL Style resolution | PASS | `/tournament/4/display?code=D712509` (`data-led-design-system="ipl-style"`, `data-led-theme="ipl-style"`, `--stage-bg: #0B0A2B`, `--stage-surface: #131247`, `--accent: #A3E635`) |
| Side LED Player IPL Style resolution | PASS | `/tournament/4/side-display?panel=player` (`data-led-design-system="ipl-style"`, `data-led-theme="ipl-style"`) |
| Side LED Sponsors IPL Style resolution | PASS | `/tournament/4/side-display?panel=sponsors` (`data-led-design-system="ipl-style"`, `data-led-theme="ipl-style"`) |
| Unified LED design-system selection | PASS | Single Tournament Settings toggle updates all 3 LED outputs together |
| Standard palette isolation | PASS | Switching to `IPL Style` hides Standard swatches; Standard palettes do not override IPL Style tokens |
| Broadcast Texture C loading | PASS | `GET /assets/broadcast/bidwar-broadcast-texture-c.svg` HTTP `200`, repeating `240px 240px` tile |
| Main LED 1920×1080 | PASS | Full `1920×1080` canvas, crisp typography, zero clipping/overlap (both IPL Style and Standard + Stadium Gold) |
| Main LED 1280×800 | PASS | Clean `1280×720` (16:9) letterboxed stage at `y=40`, zero clipping/overlap (both IPL Style and Standard + Stadium Gold) |
| Theme persistence | PASS | `IPL Style` and `Standard + Stadium Gold` persist across page reloads on all 3 LED outputs |
| Custom accent preservation | PASS | Switching `Standard (Custom Accent #00e5ff)` → `IPL Style` → `Standard` preserves `#00e5ff` |
| OBS independence | PASS | `/tournament/4/obs/v2?code=D712509` remained `data-obs-theme="crimson"` (`Crimson Final`) throughout all LED changes |
