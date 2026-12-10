# BIDWAR — IPL Style: Honest Audit & Revised Visual Design Proposal

> **Status:** Design Audit & Visual Proposal for Approval (Coding Stopped — Standard LED, Side LED, and OBS untouched)
> **Visual Concept Keyframe:** `C:\Users\ishit\.gemini\antigravity\brain\212262e8-56ac-46c6-ac77-1a2fe3374002\bidwar_auction_broadcast_ui_v2_1796926708106.jpg`

---

## 1. Honest Audit Against the 8 Original Design Characteristics

| # | Original Characteristic | Status | Honest Assessment of Current `components/display/ipl/` |
|---|---|---|---|
| 1 | **Deep navy / royal-blue broadcast foundation** | **Implemented (Partially)** | Uses `#0B0A2B` / `#131247`, which is a good base, but lacks multi-plane stadium depth (horizon glow, studio vignette, layered surface elevation). |
| 2 | **Neon-lime visual highlights** | **Implemented** | `#A3E635` is used on `CURRENT BID`, `HIGHEST BIDDER`, `HAMMER TIME` arc, `OUR SPONSORS` tab, and `LOT #` tag. |
| 3 | **Metallic silver + electric-blue hybrid frames** | **Partially Implemented** | Currently only a flat `1.5px` CSS linear-gradient border (`IplHybridFrame`). It lacks the true **3D bevelled metallic silver + electric-blue stepped broadcast bezel**, inner specular rim, and corner notch hardware. |
| 4 | **Distinctive orange decorative wave accents** | **Missing Completely** | Currently reduced to a single `0.5cqw` vertical bar on `IplPlayerMonolith` and tiny `◆` chyron separators. There are **no** sweeping aerodynamic orange broadcast waves, ribbons, or curved stadium arcs anywhere in the UI. |
| 5 | **Condensed, powerful sports-broadcast typography** | **Implemented** | `Barlow Condensed` + `Space Grotesk` + `JetBrains Mono` tabular numerals are wired cleanly and legible at `1920×1080` and `1280×800`. |
| 6 | **Recognizable embossed geometric / concentric BIDWAR signature patterns** | **Partially Implemented** | Broadcast Texture C SVG exists and drifts smoothly, but reads as a uniform wallpaper behind flat translucent boxes rather than an integrated, studio-lit embossed broadcast wall. |
| 7 | **Visually rich stadium-broadcast atmosphere** | **Missing Completely** | Current stage feels like a flat dark-blue web dashboard with chamfered cards. It lacks stadium floodlight beams, atmospheric depth behind the player & bid command, and physical broadcast-studio layering. |
| 8 | **Original BIDWAR identity, tournament crests, franchise logos & sponsor assets** | **Implemented** | Uses 100% authoritative `LedView` data, tournament logos, franchise crests/colours, and sponsor tiers with no copied IPL/BCCI marks. |

---

## 2. Revised Visual Design Proposal (Cohesive Broadcast Package)

Instead of treating frames, waves, textures, and stadium lighting as separate CSS tweaks, the revised **IPL Style** unifies them into **4 coordinated visual planes**:

### Plane 1 — Stadium Atmosphere & Embossed Signature Wall
- Deep navy-to-royal-blue stadium horizon (`#060B24` → `#0E1D56` → `#081138`) with subtle upper-left and upper-right stadium floodlight cones (static or ultra-gentle breath) that illuminate the **matte-embossed BIDWAR Broadcast Texture C** (concentric rings + geometric mesh) naturally — bright in lit zones, deep in shadowed corners.

### Plane 2 — Sweeping Orange Decorative Wave System (`#F97316` → `#FB923C`)
- **Top Rail Wave:** A sleek curved orange ribbon sweeps from beneath the left Tournament Crest into the center brand cradle.
- **Player Nameplate Wave:** An aerodynamic orange + electric-blue dual-wave arc wraps the bottom-right edge of the `IplPlayerMonolith` nameplate, visually bridging the player portrait into the Command Stage.
- **Command Deck Accent:** Subtle orange corner chevrons and an angled wave-bar framing the `Hammer Chronometer` and `Bid Ladder` header.

### Plane 3 — 3D Metallic Silver + Electric-Blue Hybrid Bezel Geometry
- Replace the flat `1.5px` border with a **two-step broadcast bezel**:
  - Outer brushed metallic silver rim (`#E2E8F0` → `#64748B` specular gradient).
  - Inner electric-blue recessed channel (`#2563EB` / `#38BDF8` subtle rim glow) with chamfered corner hardware brackets.
- Used consistently across `IplPlayerMonolith`, `IplBidCommandPlate`, `IplHammerChronometer`, `IplFranchisePurseMatrix`, and `IplIdleStage` / outcome slates.

### Plane 4 — Neon-Lime Broadcast Highlight Hierarchy (`#A3E635`)
- Reserved strictly for **live action & leadership**:
  - `CURRENT BID` kicker & active bid pulse.
  - `HIGHEST BIDDER` badge & leader card lock-in in the `2×4` Purse Matrix.
  - `HAMMER TIME` active countdown arc (switching to `#EF4444` urgency at `<= 5s`).
  - `OUR SPONSORS` angled chyron anchor.

### Cohesive Application Across All Main LED Surfaces
1. **Player Monolith (`36%`):** Stadium-lit backdrop behind clean portrait cutout, brushed-silver/electric-blue stepped bezel, `LOT #` metallic tag, and sweeping orange-wave nameplate.
2. **Bid Command (`65%` upper-right):** Specular metallic frame, giant `Barlow Condensed` bid figure, and full-width franchise banner with team-colour slash + neon-lime `HIGHEST BIDDER` pill.
3. **Hammer Chronometer (`35%` upper-right):** Recessed metallic dial housing the neon-lime/urgency-red countdown ring, flanked by bevelled `NEXT MIN` & `INCREMENT` tiles.
4. **Purse Matrix (`2×4` middle-right) & Bid Ladder (`lower-right`):** Dark royal-navy recessed tiles with team-colour left bars, leader-pinned neon-lime highlight, and angled 3-slot bid ticker.
5. **Idle / Sponsor Spotlight & Outcomes (`SOLD` / `UNSOLD` / `PAUSED` / `BREAK`):** Share the exact same stadium lighting, orange-wave ribbons, metallic bezels, and embossed Broadcast Texture C wall.

---

## 3. Component-Level Visual Specification & Implementation Plan

### Reusable 4-Plane Primitives (`IplStageFrame.tsx` + `IplOrangeWave.tsx`)
1. **`IplStageFrame` (Plane 1):**
   - Deep navy-to-royal-blue stadium horizon (`#060B24` → `#0E1D56` → `#081138`).
   - Dual upper stadium floodlight cones (`radial-gradient` beams with subtle `28s` breath animation, disabled under `prefers-reduced-motion`).
   - Embossed `bidwar-broadcast-texture-c.svg` (`40s` GPU drift) + `34s` light/shadow sweep.
2. **`IplOrangeWave` (Plane 2 — Shared SVG Wave System):**
   - `header-ribbon`: Curved aerodynamic orange gradient (`#F97316` → `#FB923C` → `#EA580C`) sweeping from the left Tournament Crest toward the center BidWar brand cradle.
   - `nameplate-arc`: Dual-layer orange + electric-blue wave hugging the `IplPlayerMonolith` nameplate.
   - `deck-accent`: Angled orange corner chevron / wave-bar accenting `IplHammerChronometer` and `IplBidTicker`.
   - `outcome-sweep`: Sweeping diagonal orange + electric-blue broadcast ribbon across `IplIdleStage` and `IplEffectsLayer` (`sold` / `unsold` / `paused` / `break`) cards.
3. **`IplHybridFrame` (Plane 3 — 3D Stepped Metallic-Silver + Electric-Blue Bezel):**
   - Outer brushed metallic silver rim (`#F1F5F9` → `#94A3B8` → `#E2E8F0` → `#475569`) with chamfered corners.
   - Inner recessed electric-blue channel (`#2563EB` / `#38BDF8` specular rim + `inset` depth glow) + metallic corner ticks.
4. **Component Rollout:**
   - `IplTopRail`: Adds `header-ribbon` orange wave + metallic cradle around `LedTopBrandMark`.
   - `IplPlayerMonolith`: Stadium-lit portrait backdrop, 3D stepped bezel, `nameplate-arc` orange/electric-blue wave, metallic `LOT #` tag.
   - `IplBidCommandPlate`: 3D stepped bezel, neon-lime `CURRENT BID`, `whitespace-nowrap` tabular amount, franchise banner with `HIGHEST BIDDER` lime pill.
   - `IplHammerChronometer`: Recessed metallic dial, `deck-accent` orange chevron, `NEXT MIN` / `INCREMENT` stepped bevel tiles.
   - `IplFranchisePurseMatrix` & `IplBidTicker`: 3D stepped bezel, dark royal-navy recessed tiles, `deck-accent` header bar, leader-pinned neon-lime highlight.
   - `IplIdleStage` & `IplEffectsLayer`: Unified 3D stepped bezels, `outcome-sweep` orange waves, and translucent texture-backed stadium surfaces across `idle`, `sold`, `unsold`, `paused`, `break`, `preAuction`, `teamPurse`, `teamWise`, and `topSold`.
