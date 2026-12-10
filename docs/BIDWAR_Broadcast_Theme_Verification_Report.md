# Broadcast Theme Architecture Verification Report

Date: 10 December 2026  
Repository: tusharsaraswat1988/updatedbidwarcore  
Branch: docs/broadcast-theme-governance  
Scope: Initial evidence-based closure attempt for Master Specification Section 13 verification items. This report is not a claim that all implementation work or visual QA is complete.

## Executive result

The governance documents have been added on a review branch. The initial code trace confirms that the current system does not yet have one proven organiser-persisted canonical theme selection flowing through LED, OBS, and side LED. The presentation-policy compatibility adapter currently projects the production Stadium Gold/Gold defaults rather than theme tokens from the policy. Side LED has a concrete portrait route and renderer, but the route does not supply an organiser-resolved theme. A complete hardcoded-style audit and live browser visual audit remain open.

## Verification matrix

| ID | Area | Status | Evidence / finding | Required closure |
|---|---|---|---|---|
| V1 | Organiser theme persistence | VERIFY — gap confirmed | LED StageThemeProvider owns local React state seeded by optional initialTheme. LED display shell currently resolves its theme from an optional prop or getDisplayThemeFromPresentationPaint(undefined). OBS BroadcastControlPanel saves settings under a tournament-scoped localStorage key; OBS overlay resolves settings from localStorage and URL query parameters. The UI explicitly describes these settings as saved locally and encoded in the URL. No unified organiser API/database theme field was established in this trace. | Trace organiser settings UI/API/schema and choose canonical tournament-level themeId/version storage. Define migration and all output consumers before code changes. |
| V2 | Side LED routes/dimensions | PARTIALLY VERIFIED | Route: /tournament/:id/side-display, with underscore alias. Query panel supports player and sponsors. SideDisplayShell uses SideLedStageContent and broadcast canvas. Route comments and SideLedStageContent document a fixed 1080×1920 portrait canvas. SideDisplayShell wraps content in StageThemeProvider, but route does not pass a theme prop and shell resolves to default paint when none is supplied. | Trace side panel internals, actual venue hardware dimensions/overscan, route aliases, sponsor data, and operator controls. Wire canonical theme only after V1 contract is settled. |
| V3 | presentation_execution_policy precedence | GAP CONFIRMED / PRECEDENCE UNSETTLED | Compatibility adapter projectPresentationExecutionPolicyToPaintJson hardcodes displayThemeId=stadium-gold, stagePreset=gold, broadcastTheme=gold, and Stadium Gold accent/background/glow defaults. It consumes policy feature flags and score font token, not a canonical theme selection. display-theme.ts consumes a paint DTO when source marker is present. OBS has applyPresentationPaintToBroadcastSettings helper, but OBS overlay currently calls resolveBroadcastSettings(tournamentId) directly in the inspected route; this trace did not establish a runtime paint argument there. | Define precedence between canonical tournament theme, policy feature/token paint, authorised output override, legacy OBS setting, and URL preview override. Add contract tests for LED/OBS/side parity and legacy compatibility. |
| V4 | Hardcoded styles | PARTIALLY VERIFIED — audit incomplete | OBS V2 has a central OBS_V2 token object, but its tokens encode one fixed dark/gold palette. LED EffectsLayer includes theme-specific inline gradients, animation strings, font families, dimensions, and a fallback team colour (#22C55E); team colour itself may be data-driven and must be distinguished from theme values. Side LED has separate panel/layout components. | Audit EffectsLayer, team-wise layout, player/sponsor components, OBS scenes, broadcast.css, side panel components, and CSS keyframes. Classify values as semantic/data-driven/layout constants/theme tokens; migrate only theme-specific values. |
| V5 | Loading/recovery | PARTIALLY VERIFIED | Main LED and side LED shells call resolveReconnectStandby and render BootSplash for standby; both compute connection state and can show a DisplayConnectionBanner in appropriate contexts. OBS overlay derives isStaleFeed from disconnected/reconnecting states and passes it to BroadcastLabLayout. | Trace all actual stale, disconnected, reconnecting, fatal-error, loading, and animation replay branches for every output; test live transitions and reconnect. |
| V6 | Standard baseline screenshots/tests | NOT DONE | Repository code search found existing display work-package tests, but no full visual screenshot matrix was established by this code-only review. | Capture Standard screenshots for every available state and output; create/extend screenshot/component tests; perform /browser verification at actual target dimensions. |

## Files inspected in this pass

- artifacts/auction-platform/src/components/display/v1/StageThemeProvider.tsx
- artifacts/auction-platform/src/components/display/display-shell.tsx
- artifacts/auction-platform/src/components/display/side-display-shell.tsx
- artifacts/auction-platform/src/pages/side-display.tsx
- artifacts/auction-platform/src/components/display/side/SideLedStageContent.tsx
- artifacts/auction-platform/src/components/display/v1/EffectsLayer.tsx
- artifacts/auction-platform/src/lib/display-theme.ts
- artifacts/auction-platform/src/components/broadcast/broadcast-settings.ts
- artifacts/auction-platform/src/components/broadcast/broadcast-control-panel.tsx
- artifacts/auction-platform/src/pages/obs-v2-overlay.tsx
- artifacts/auction-platform/src/components/broadcast/obs-v2/obs-v2-tokens.ts
- artifacts/auction-platform/src/components/broadcast/types.ts
- lib/platform-core/src/presentation-engine/compatibility-adapter.ts
- lib/platform-core/src/presentation-engine/execution-policy.ts

## Important implementation facts

1. OBS local persistence is browser-local, keyed by tournament ID, and OBS URL parameters can override stored settings. This is not equivalent to organiser-level database persistence.
2. The compatibility adapter is explicitly documented as a temporary migration bridge and locks current visual defaults to Stadium Gold in Phase 1. It is not yet a canonical multi-theme token resolver.
3. Side LED currently has player and sponsor portrait panels on a fixed 1080×1920 canvas model. Physical venue output profiles still need confirmation.
4. The LED EffectsLayer has some data-driven colour use (e.g. winning team colour) mixed with inline visual styling. Do not blindly tokenise team identity colours as if they were theme accents.

## Recommended next engineering sequence

1. Decide canonical tournament-level theme storage and ownership (API/schema/settings UI).
2. Write a precedence contract and migration map for legacy LED IDs, OBS theme IDs, URL preview params, and presentation-policy paint.
3. Thread the resolved canonical theme to LED, OBS, and side LED without changing auction logic.
4. Introduce versioned shared semantic tokens and independent output adapters; preserve OBS transparent camera-safe composition and side portrait geometry.
5. Complete the full hardcoded-style and state/recovery audit.
6. Capture Standard baseline screenshots and run Antigravity /browser audits at LED 1920×1080 / venue resolution, OBS 1920×1080, and side LED 1080×1920 / venue resolution.
7. Only then start the IPL-inspired visual implementation from approved reference screenshots.

## Visual verification limitation

This pass used repository source inspection only. No live browser session or rendered screenshots were available in this audit, so no visual approval is claimed. Antigravity must use /browser for the actual UI/UX verification and record screenshots/results before any theme is marked APPROVED.
