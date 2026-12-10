# BIDWAR Broadcast Theme System — Master Specification

Purpose: Code-aware design and implementation baseline for every BIDWAR auction broadcast theme across Live LED, OBS, side LED, and supported public displays.  
Repository: tusharsaraswat1988/updatedbidwarcore  
Functional baseline: Existing Standard theme / current production LED V1 and OBS V2 behaviour.  
Companion: BIDWAR_Broadcast_Theme_Development_Guidelines.md

## 1. How to use this specification
This is a completeness and implementation contract. Re-inspect the active branch before implementation because code evolves. Distinguish CODE CONFIRMED (directly observed), DESIGN STANDARD (required future rule), and VERIFY (unresolved code path/product decision/visual behaviour). Never treat a recommendation as existing functionality or alter auction state meanings to simplify design.

## 2. Product goal and principles
One organiser-selected visual identity should appear consistently across supported outputs. Share theme identity, semantic tokens, asset treatment, sponsor hierarchy, and motion language; use independent layout adapters for different canvases.

Themes are presentation-only. Bidding, auction state, player/team data, purse calculations, timers, realtime updates, persistence, and output URL semantics remain authoritative and unchanged.

Broadcast priorities: legibility, predictable information hierarchy, sponsor integrity, controlled motion, performance mode, graceful failure states, additive architecture, and backward compatibility.

IPL-inspired work uses broadcast conventions as inspiration only. Do not reproduce protected IPL/BCCI marks, team identities, logos, or proprietary artwork. Use licensed or organiser-approved assets.

## 3. Existing implementation map

### 3.1 LED V1
Main composition components include DisplayShell, StageFrame, StageThemeProvider, themes, TopStrip, PlayerPortrait, BidCenter, TimerPanel, TeamsPurseBoard, BidLadder, ChyronStrip, SponsorSpotlight, EffectsLayer, and RandomPlayerReveal.

LED presets include gold / Stadium Gold, sapphire / Royal Sapphire, emerald / Emerald Cup, crimson / Crimson Final, and custom accent construction. The stage CSS variable surface includes accent, strong accent, glow, accent-on, stage background, stage surface, and stage text. StageThemeProvider owns React state for preset/custom accent and syncs from initial display theme. A developer picker exists; this alone does not prove organiser-level persistence.

The display-theme compatibility layer maps current and legacy display theme IDs to V1 presets and can resolve a presentation_execution_policy paint DTO.

### 3.2 OBS V2
OBS V2 uses a distinct design foundation and fixed 1920×1080, 16:9 canvas model. Token geometry defines safe insets 96px horizontal / 54px vertical; header 96px, camera zone 784px, lower-third 160px, footer 40px. Preserve the transparent camera-safe region where camera video is expected.

The OBS token system includes:
- Obsidian/carbon/panel surfaces and restrained brand gold.
- Semantic info/success/danger/warning/neutral colours.
- Bebas Neue display, Inter body, JetBrains Mono numeric typography.
- 4px spacing rhythm, controlled radius/chamfer geometry, shadows/glows.
- Motion: instant 100ms, fast 180ms, standard 300ms, broadcast 450ms, major 700ms; event entrance 220ms, hold 1280ms, exit 500ms, total 2000ms.
- Explicit easing and z-index layers.

Legacy BroadcastTheme values are premium-dark, gold, crimson. Broadcast settings resolve defaults, tournament-scoped browser localStorage, and URL query parameters; URL values can override stored values. Serializer emits theme and other OBS parameters. This is separate from the LED provider.

OBS scene/chrome inventory includes Waiting, Auction, Sold, Unsold, Break, Summary, Top5, Team; header branding and sponsor rails; footer team/sponsor tickers, connection status, and statistics/status elements. Re-inspect active scene registry for completeness.

### 3.3 Side LED
Side-display route exists at /tournament/:id/side-display (also underscore alias) with panel=player or panel=sponsors. It uses SideDisplayShell, SideLedStageContent, and shared broadcast canvas scaling. Code comments identify a fixed 1080×1920 portrait canvas. Developer preview controls can expose guides and scale controls. The shell wraps content in StageThemeProvider, but the audited route does not pass an organiser-resolved theme; it therefore falls back through the shell's default resolution path. Physical venue dimensions and end-to-end theme selection remain to be verified.

## 4. Canonical theme contract
Each theme needs stable ID, display name, version/schema version, status, preview asset, supported outputs, and default/organiser-selectable flags.

Shared semantic token groups:
- Brand primary/secondary/highlight.
- Background, surface, elevated, inset, hero.
- Primary/secondary/muted/disabled text.
- Border, divider, focus.
- Semantic live/success/sold, danger/unsold, warning/countdown, information, neutral.
- Typography families, weights, scale, tracking, line heights.
- Spacing, geometry, radius/chamfer, shadow/depth.
- Gradients, textures, lighting and glow.
- Motion timing, easing, holds, exit, interruption and reduced-motion.
- Asset treatment and sponsor rules.

Output-specific tokens define canvas/aspect, safe area/overscan, header/content/ticker/footer zones, grid, sponsor slots, portrait crop, lower-third/takeover behaviour, layer order, and compact/performance behaviour.

## 5. LED screen/state inventory
Every applicable item requires a designed and tested state:
1. Main live auction / bidding.
2. Idle, waiting, standby, on-deck.
3. Pre-auction countdown and auction start.
4. Player reveal, random reveal, transient new-player card.
5. Sold.
6. Unsold.
7. Deferred / awaiting next.
8. Paused and resumed.
9. Break and break-end.
10. Team purse / max-bid board.
11. Team-wise view.
12. Player-wise directory and filters.
13. Top 5 sold.
14. Banner / full-screen banner.
15. Fortune wheel.
16. Purse booster overlay.
17. Sponsor spotlight / sponsor wall / team slides.
18. Bid ladder, chyron/ticker, connection banner.
19. Loading, boot, stale, disconnected, reconnecting.
20. Empty/missing data and error fallbacks.

Main live anatomy: top strip/tournament identity/status; player portrait and identity/specifications; current bid and leading team; timer; team purse/max bid; recent bid ladder; sponsor chyron/ticker; sponsor spotlight and state overlays.

Player content when supplied: photo/fallback, name, serial/lot, role/category/tier, age/city/specifications, tags, base/current/sold price in correct state, historical auction information when enabled, and team identity after sale. Long names and absent optional values need explicit handling.

Team content when supplied: logo/short-code fallback, name, team identity colour, purse/remaining purse/spend, max bid, players acquired, squad limits/slots, captain/coach, last purchase/value, active-bidder highlight, paging/carousel. Preserve existing data behaviour rather than reimplementing it in theme code.

## 6. OBS screen/scene inventory
Inspect active scene registry and director contracts. At minimum cover:
- Waiting, Auction, Sold, Unsold, Break, Summary, Top5, Team.
- Header: tournament/BidWar/live identity, title sponsor, associate sponsor rail/scorebug.
- Footer: team ticker, sponsor ticker, connection status, footer status/stat/bar.
- Lower-third, scorebug, event graphics, overlays, camera feeds and transparent camera-safe region.
- Transitions, audio cues, preload assets, stale-feed state, settings and performance mode.

OBS is not an LED clone. Preserve camera-aware 1920×1080 composition and safe areas.

## 7. Side LED and other outputs
Trace side-display routes, aliases, panel modes, renderers, query parameters, scaling, physical dimensions, sponsor/player sources, and operator preview controls. Cover portrait player and sponsor panels, loading/reconnect, empty/error and safe-area states. Include public-display/mobile/website/replay/AI-highlight targets only where active output contract supports them.

## 8. Sponsor inventory
Create a sponsor matrix per output/state. Include configured title/main, associate, normal, team/franchise, and other tiers; define hierarchy, logo bounds, backgrounds, padding, order, rotation, duration, ticker speed, spotlight/wall, takeover, suppression, missing-logo fallback, and collision rules. Sponsor content must never obscure live bid, player identity, timer, purse, or critical state.

## 9. Data and formatting rules
Use authoritative existing view models. Never fabricate fields. Preserve optionality and suppress missing values rather than showing null/undefined/NaN or fake zeros. Define fallbacks for missing player/team/tournament/sponsor imagery. Preserve configured currency or points unit; use tabular numerals and compact/full formats without changing underlying values. Stress-test long names, large values, one/many teams, and one/many sponsors.

## 10. Organiser selection and persistence — target behaviour
Organiser selection should be a tournament-level saved presentation setting, not a developer-only local picker. Recommended fields: canonical themeId, theme/schema version, supported optional overrides, per-output overrides only if product requires them, and audit metadata where conventions exist.

Recommended precedence to explicitly agree and implement:
1. Valid tournament-level canonical theme.
2. Explicit authorised per-output override, if enabled.
3. Migrated legacy setting.
4. Standard/default fallback.

URL query overrides should be preview-only unless product explicitly makes them authoritative. Browser localStorage should not silently become organiser-wide source of truth. Reconcile presentation-policy paint with canonical theme identity and preserve legacy OBS URL compatibility.

## 11. Required QA
Coverage: every LED state and OBS scene mapped; side LED player and sponsor panels mapped; every sponsor slot/tier documented; Standard baseline screenshots captured before visual changes.

State/data: start, pause, resume, break, sold, unsold, deferred and next-player transitions; stale/disconnected/reconnect; no false LIVE or stale animation replay; no/one/many sponsors and teams; empty Top5/fewer than five players; missing imagery; long names; maximum bid/purse and every configured auction unit; optional specs/history/captain/coach absent; animation interruption, reduced motion and performance mode.

Output: LED at 1920×1080 and actual venue resolution/aspect; OBS at 1920×1080 with transparent camera-safe region; side LED at 1080×1920 and actual physical aspect; OBS performance mode on/off; no clipping, scrollbars, unsafe overlays or ticker collision; smooth motion under live updates.

Visual verification: Antigravity must use /browser to inspect actual rendered LED, OBS and side-LED preview routes at target dimensions. Audit hierarchy, clipping, overlap, safe areas, scaling, sponsor placement, readability, transitions and reconnect states. Do not claim visual approval without rendered evidence.

## 12. Reusable implementation prompt
Read this master specification and permanent guidelines first. Inspect current Standard implementation on the active branch. Preserve every auction state, scene, data field, sponsor behaviour, timer, purse calculation, realtime update, output URL, and legacy preference. Build one canonical theme identity/token contract with independent LED, OBS, and side-display layout adapters. Do not duplicate auction logic or implement only the main screen. Map every applicable state/output in the coverage worksheet. Use supplied references and approved assets; do not copy protected IPL/BCCI marks or proprietary artwork. Test empty/missing/long data, image failures, large values, all units, many teams/sponsors, stale/reconnect, transition interruption and performance mode. Ask Antigravity to use /browser for visual verification at actual target dimensions. Publish a report with paths, evidence, tests, screenshots, pass/fail and unresolved risks. Mark uncertainty VERIFY rather than guessing.

## 13. Open verification items

| ID | Item | Current status / evidence required |
|---|---|---|
| V1 | Organiser theme persistence | Verify exact organiser settings UI, API, database field and all output consumers. LED provider local state and OBS localStorage/URL settings do not prove a unified saved setting. |
| V2 | Side LED routes/dimensions | Route and portrait 1080×1920 shell found; trace aliases, player/sponsor panel internals, physical display dimensions and organiser theme propagation. |
| V3 | Presentation-policy precedence | Compatibility paint DTO maps display and OBS theme values. Verify resolution source, precedence versus tournament theme and URL settings, and whether LED/OBS/side consume same resolved paint. |
| V4 | Hardcoded styles | Audit LED EffectsLayer, sponsor/player subcomponents, OBS scenes and CSS for raw theme-specific visual values. Separate semantic/data-driven colours from theme values. |
| V5 | Loading/recovery | Trace actual LED/OBS loading, stale, disconnected, reconnect and fatal-error branches; test stale events do not replay. |
| V6 | Baseline screenshots/tests | Capture Standard screen/state matrix and add automated visual/component coverage where feasible. |

## 14. Definition of done
A theme is complete only when canonical definition/version exists; organiser persistence is verified; LED, OBS, and side displays resolve the same identity using independent layouts; every applicable state/scene/sponsor slot is covered; auction logic remains unchanged; empty/long/media-failure/performance cases pass; /browser audits at target dimensions pass; Standard and legacy outputs remain compatible; and the theme can be added without duplicating the presentation system.

Final rule: A theme is a complete, consistent, tested broadcast package across every supported output and state—not a single attractive screen.
