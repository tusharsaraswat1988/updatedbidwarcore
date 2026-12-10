# BIDWAR — Permanent Broadcast Theme Development Guidelines

Status: Mandatory baseline for all future BIDWAR broadcast themes  
Functional reference: Existing Standard theme across LED V1, OBS V2, and supported side displays  
Companion: BIDWAR_Broadcast_Theme_System_Master_Spec.md

## 1. Purpose
A BIDWAR theme is a complete broadcast presentation system—not a palette swap or one hero screen. It includes every supported screen state, scene, overlay, information component, sponsor placement, motion, transition, lifecycle state, asset treatment, and output-specific layout.

## 2. Mandatory principles

### 2.1 Full functional parity
Standard remains the functional baseline. Preserve every supported screen, scene, state, overlay, data field, sponsor position, ticker, and lifecycle behaviour. Mark unsupported only when the product/code genuinely does not support it, and document evidence.

### 2.2 Shared identity; independent output adapters
Maintain one canonical theme identity and shared token contract. Implement independent layout adapters for:
- Main Live LED.
- OBS / streaming browser source.
- Side LED player and sponsor panels.
- Other public displays only where supported.

Different outputs have different geometry. OBS must preserve its transparent camera-safe region and 1920×1080 canvas model unless an approved profile changes it. Side LED must preserve its portrait canvas model. Never duplicate auction logic to achieve a different composition.

### 2.3 Presentation must not change product behaviour
Do not change bidding, auction state machines, sold/unsold/deferred semantics, timer or purse calculations, player/team data, sponsor configuration, realtime transport, or persistence semantics as part of visual theme work.

### 2.4 Token-driven design
Each theme defines semantic colour roles, backgrounds/surfaces, typography, type scale, spacing, geometry, borders, shadows, gradients/textures, sponsor styles, asset treatment, safe areas, and motion presets. Components consume tokens; they should not contain theme-specific raw visual values. Preserve data-driven team colours and approved brand assets as separate identity inputs.

### 2.5 Broadcast-first readability
Prioritise player identity, current bid/sold amount, leading team, timer, purse, and auction status. Keep type legible at venue distance and normal stream size. Avoid tiny metadata, excessive glow, competing hero elements, unreadable tickers, or motion that obscures live information.

### 2.6 Lifecycle and failure safety
Waiting, loading, pre-auction, live, reveal, sold, unsold, deferred, paused, resumed, break, stale feed, disconnected, reconnecting, empty data, missing media, and error states must be intentionally designed wherever they exist. Never show a false LIVE/connected state or replay stale event animations after reconnect.

### 2.7 Compatibility and migration
Keep Standard available. Preserve existing tournament preferences and OBS URLs/query parameters. Treat browser localStorage as local/preview state unless product explicitly defines it as authoritative organiser persistence. Define precedence among canonical tournament theme, authorised output override, legacy settings, URL preview override, and presentation-policy paint before implementation.

### 2.8 Sponsor integrity
For each output/state, define title/main, associate, team/franchise, normal, and other configured sponsor tiers; slot geometry; logo bounds; backgrounds; padding; order; rotation; ticker; spotlight/wall; takeover; suppression; missing-logo fallback; and collision rules. Sponsors must never cover essential auction data.

### 2.9 Assets and data
Use only fields supplied by authoritative view models. Respect optionality. Do not invent fields or display undefined, null, NaN, or fake zeros. Define fallbacks for missing tournament/team/player/sponsor imagery. Preserve configured currency/auction units and formatting.

### 2.10 Performance and motion
Support OBS performance mode and reduced-motion behaviour. Avoid expensive blur/filter/animation where performance mode is enabled. Use controlled entry, readable hold, and exit timing. New events must safely interrupt old animations.

## 3. Coverage inventory

### 3.1 LED V1
Map every applicable state:
- Main live auction / bidding.
- Idle, waiting, standby, on-deck.
- Pre-auction countdown and auction start.
- Player reveal / random reveal / transient new-player card.
- Sold, unsold, deferred / awaiting-next.
- Paused, resumed, break, break-end.
- Team purse / max-bid board, team-wise view, player-wise directory and filters.
- Top 5 sold, banner / full-screen banner, fortune wheel, purse booster overlay.
- Sponsor spotlight / sponsor wall / team slides.
- Bid ladder, chyron/ticker, connection banner, loading/reconnect, empty/error states.

### 3.2 OBS V2
Inspect the live scene registry and cover all supported scenes, including:
- Waiting, Auction, Sold, Unsold, Break, Summary, Top5, Team.
- Header branding, title sponsor, associate sponsor rail/scorebug.
- Lower-third, scorebug, event graphics and overlays.
- Team ticker, sponsor ticker, connection status, footer statistics/status.
- Camera-safe transparent region, stale feed, preload, transitions, audio cues, and performance mode.

This list is not assumed exhaustive; inspect the active scene registry and director/frame contracts.

### 3.3 Side LED
Audit route, panel modes, renderer, source data, scaling/preview controls, portrait canvas, safe area, sponsor/player panels, loading/reconnect, and physical display dimensions. Verify both player and sponsor panels where supported.

### 3.4 Cross-output lifecycle and content
Start, pause, resume, break, break end, completion; sold, unsold, deferred, next player; loading, boot, stale, disconnected, reconnecting, fatal error; missing player/team/tournament/sponsor assets; empty player/team/sponsor/Top-5 datasets; long names, large bids/purses, all configured auction units; one/many teams and sponsors.

## 4. Required design-system deliverables
For each theme document:
1. Stable ID, display name, version, compatibility version, status, preview asset, supported outputs.
2. Semantic palette and surface roles.
3. Typography families, weights, scale, tracking, line heights, truncation rules.
4. Spacing, grid, geometry, borders, shadows, depth, gradients, textures.
5. Output canvas dimensions, aspect behaviour, safe areas, overscan, responsive rules.
6. Component variants and information hierarchy.
7. Sponsor tier/slot matrix, logo bounds, rotation, fallbacks.
8. Asset rules for tournament, BidWar, team, player, sponsor identities.
9. Motion presets, easing, holds, exits, interruption, reduced motion.
10. Empty/error/stale/reconnect states and performance-mode rules.

## 5. Required implementation workflow
1. Inspect active Standard implementation and all referenced components.
2. Capture Standard baseline screenshots for every available state and output.
3. Complete coverage matrix before implementation; use VERIFY for unknowns.
4. Define visual direction from approved references. Do not copy protected marks or proprietary artwork.
5. Define canonical theme contract and tokens before restyling components.
6. Implement LED, OBS, and side-display adapters independently while sharing theme identity/tokens.
7. Preserve auction logic and output compatibility.
8. Stress-test missing/long data, large values, sponsor/team counts, image failures, stale/reconnect, and animation interruption.
9. Verify at target dimensions, including OBS transparent camera-safe composition and side LED portrait scaling.
10. Ask Antigravity to use /browser for rendered UI/UX verification. Fix clipping, overlap, readability, sponsor collisions, and transition defects.
11. Publish a report with changed paths, evidence, tests, screenshots, pass/fail, and open risks.

## 6. Theme coverage worksheet
Complete one row per screen/state/output:

| Field | Required detail |
|---|---|
| Screen/state | Exact code state/scene and human-readable name |
| Output | LED / OBS / side LED / public display |
| Trigger/source | Existing authoritative state/data |
| Canvas/safe area | Dimensions, aspect, insets, crop |
| Layout | Header, hero, panels, ticker, footer, overlays |
| Hierarchy | Primary, secondary, tertiary information |
| Player/team data | Exact fields, optionality, fallbacks |
| Sponsor treatment | Tier, slot, size, order, rotation, suppression |
| Tokens | Semantic colour, type, spacing, geometry |
| Assets | Logo/photo/background treatment and fallback |
| Motion | Entry, hold, exit, easing, interruption, reduced motion |
| Layers | z-index and overlap rules |
| Performance | Simplifications that do not hide information |
| Empty/error | Missing data, stale, disconnected, reconnect |
| Evidence | Screenshot, test, pass/fail and reviewer |

Statuses: NOT STARTED, DESIGNED, IMPLEMENTED, TESTED, APPROVED, VERIFY, NOT SUPPORTED. APPROVED requires rendered evidence at target dimensions.

## 7. Definition of done
A theme is production-ready only when canonical theme definition/version exists; organiser-level selection and persistence are verified; LED, OBS, and supported side displays resolve the same identity through their own layouts; all applicable states/scenes and sponsor slots are covered; player/team/purse/ticker/loading/error/stale/reconnect behaviour is covered; auction logic and existing tournament/OBS URL compatibility remain unchanged; empty/long-content/media-failure/performance cases pass; Antigravity /browser visual audit is complete at target dimensions; Standard remains available and rollback is safe.

Final rule: A theme is a complete broadcast package across every supported output and state—not one attractive screen.
