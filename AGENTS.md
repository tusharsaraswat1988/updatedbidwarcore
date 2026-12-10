# AI AGENT DIRECTIVES — BIDWAR REPOSITORY

## Core Engineering Directives
- **Architecture Contract:** Read .agents/skills/bidwar_architect_skill/SKILL.md before making module-boundary, database, routing, or authentication changes.
- **Protected Surfaces:** Do not modify public marketing pages, OBS broadcast scenes, LED displays, owner app, or live scoring pads during internal organiser UI tasks.
- **Design System Directive:** Use .agents/skills/universal-design-system/SKILL.md when creating, modernising, auditing, or extending UI components, tokens, or layouts for organiser panels and management surfaces. Strictly adhere to token architecture, semantic layers, accessibility, and quality gates while preserving all protected surfaces.

## Broadcast Theme Governance — Mandatory
Before any broadcast theme planning, design, implementation, or review, read:
- docs/BIDWAR_Broadcast_Theme_System_Master_Spec.md
- docs/BIDWAR_Broadcast_Theme_Development_Guidelines.md

These are mandatory requirements, not optional inspiration.

1. **100% functional parity:** Standard is the functional reference across LED V1, OBS V2, and supported side displays. Account for every screen, scene, overlay, state, sponsor slot, ticker, and lifecycle/fallback state.
2. **One identity, separate adapters:** Use one canonical theme identity and shared semantic tokens, with independent layout adapters for LED, OBS, side LED, and supported public displays.
3. **Presentation only:** Never change bidding, auction state machines, player/team data, purse calculations, timers, realtime behaviour, persistence semantics, or output URL semantics as part of visual theme work.
4. **Token-driven styling:** Avoid theme-specific hardcoded visual values inside components. Preserve legacy mappings during migration.
5. **Compatibility:** Do not break existing tournaments, saved preferences, shared OBS URLs, query parameters, or Standard output.
6. **Data integrity:** Render only authoritative view-model data. Do not invent fields or display undefined/null/NaN/fake zero values.
7. **Sponsor completeness:** Define sponsor tiers, placements, hierarchy, sizing, rotation, ticker, suppression, and fallback rules for every relevant output/state.
8. **Broadcast readability:** Respect actual output dimensions, safe areas, camera transparency, overscan, text scale, and performance constraints.
9. **Lifecycle safety:** Design supported loading, waiting, pre-auction, live, reveal, sold, unsold, deferred, paused, resumed, break, stale, disconnected, reconnect, empty, and error states.
10. **Visual verification:** Ask Antigravity to use /browser on actual LED, OBS, and side-LED routes at target dimensions. Code review alone is not visual sign-off.

Required workflow: inspect Standard, capture baseline screenshots, complete a state/output matrix, define tokens and sponsor rules, implement independent output adapters, stress-test edge cases, run /browser audits, and publish an evidence-based verification report. Mark unknowns VERIFY; never guess.

For IPL-inspired work, use broadcast conventions and organiser-approved/licensed assets only. Do not reproduce official IPL/BCCI marks, team identities, logos, or proprietary broadcast artwork.
