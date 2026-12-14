# BIDWAR Synthetic Auction Fixture and Authenticated LiveBid Report

**Date:** 2026-12-12  
**Scope:** Isolated development/test infrastructure for Step 2B runtime scenarios R-001–R-006. No production deployment, production database write, scoring change, advisory-lock redesign, stress test, or lost-ACK scenario was performed.

## Result

The test fixture is verified and restored to its opening-bid baseline. It lives only in PostgreSQL at `127.0.0.1:55432/bidwar_test`, currently as tournament ID `5`, with four synthetic teams, six players, and two live owner sessions. The current player is player ID `25`; the opening bid is `100000`, with no leading team. The fixture IDs and test-only access codes are in the ignored machine-readable file `tmp/bidwar-runtime-test/synthetic-auction-fixture.json`.

## Model and Authentication Findings

The records use the existing auction and owner-auth systems:

- `tournaments`: active, `license_status='active'`, auction enabled, owner bidding enabled, scoring disabled; the fixture has no organizer account because the owner-auth route does not require one.
- `teams`: four tournament-scoped owner teams with unique synthetic `bidwar.test` emails/mobile numbers, generated access codes, ten-million-point purses, zero spent, and bidding enabled.
- `players`: six available players with tournament serials, 100,000-point base prices, and no owner-identifying mobile number.
- `auction_sessions`: one per tournament, active, player 25 selected, opening/current price 100,000, no current leading team, revision 1, and a future timer.
- `owner_sessions`: created by the real `POST /api/tournaments/:tournamentId/teams/:teamId/verify-access` route after Playwright entered each generated team code. The API set its regular httpOnly owner-session cookie. No session row or token was fabricated by the fixture script.

The owner app route is `/owner-app/tournament/:id/owner/:teamId`. Both test contexts independently entered the access code, passed the authenticated `owner-session` API check, and rendered the active LiveBid screen. The screen showed the synthetic current player, `Current Bid` at `1,00,000 Pt.`, and the team's `1.00 Cr Pt.` purse.

## Fixture Commands

Run these from the repository root in PowerShell. Each fixture script independently refuses any database other than `127.0.0.1:55432/bidwar_test`.

```powershell
node .\scripts\runtime-test\create-synthetic-auction-fixture.mjs
node .\scripts\runtime-test\verify-authenticated-livebid.mjs
node .\scripts\runtime-test\reset-synthetic-auction-fixture.mjs
```

The API verification sends four limited requests: Owner A's valid opening bid; its exact same-key retry; Owner B's competing valid bid; and an invalid increment, which the API rejected with HTTP 400. The test confirms committed bid values replay for the retry, two `bid_idempotency_keys` rows, two auction bid events, and two live owner sessions. The evidence is in `tmp/bidwar-runtime-test/authenticated-livebid/api-verification.json`.

The reset command keeps both authenticated DB sessions but removes only bid, idempotency, auction-event, and fixture-tagged audit rows for this fixture, then restores player availability, team purse state, and the opening auction state. To remove the entire fixture and its ID file safely:

```powershell
node .\scripts\runtime-test\cleanup-synthetic-auction-fixture.mjs
```

Cleanup verifies the fixture marker and tournament ID before deleting its owner sessions, bid/idempotency/event/audit rows, players, teams, tournament, and generated JSON file. All credentials, fixture IDs, and browser evidence live under ignored local test files; no production owner data is used.

## Browser Evidence

Antigravity's `/browser` capability is not exposed in this environment. Playwright Chrome was used as the supported fallback. Separate browser contexts performed the code-entry flow and opened the same tournament.

- [Owner A LiveBid screenshot](tmp/bidwar-runtime-test/authenticated-livebid/owner-a-livebid.png)
- [Owner B LiveBid screenshot](tmp/bidwar-runtime-test/authenticated-livebid/owner-b-livebid.png)
- [Browser and API verification log](tmp/bidwar-runtime-test/authenticated-livebid/api-verification.json)

Neither page had uncaught JavaScript errors. Owner A's browser log records three non-blocking favicon 404s (`/favicon-32.png` twice and `/favicon.svg`); Owner B had none. Several in-flight React query requests were aborted during initial route hydration, then the corresponding reads completed with HTTP 200. The actual owner-session, auction-state, purse, team, and player API reads returned 200.

## Exact Runtime Startup Commands

Test PostgreSQL cluster start after a reboot (run from repository root):

```powershell
$repo = 'C:\Users\win 10\updatedbidwarcore'
$pg = 'C:\Program Files\PostgreSQL\18\bin'
& "$pg\pg_ctl.exe" -D "$repo\tmp\bidwar-test-postgres\data" -l "$repo\tmp\bidwar-test-postgres\postgres.log" -o '-p 55432 -h 127.0.0.1' start
```

Start API instances in separate PowerShell windows:

```powershell
.\scripts\runtime-test\start-api.ps1 -Port 4100
.\scripts\runtime-test\start-api.ps1 -Port 4101
```

Start the localhost fault proxy in pass-through mode and a dedicated owner frontend whose proxy target is pinned to test API 4100:

```powershell
node .\scripts\runtime-test\http-fault-proxy.mjs
.\scripts\runtime-test\start-owner-app.ps1 -ApiProxyPort 4100 -OwnerPort 5287
```

In this session, the frontend process was started with `.env.test.local` imported and an explicit `API_DEV_PROXY_TARGET=http://127.0.0.1:4100`; its direct checks returned the fixture tournament and team at `http://127.0.0.1:5287`. The Vite UI is at `http://127.0.0.1:5287/owner-app/`. PostgreSQL is `55432`; API instances are `4100` and `4101`; pass-through fault proxy is `4102`.

Verify the database identity, schema and connections:

```powershell
. .\scripts\runtime-test\Import-TestEnvironment.ps1
node .\scripts\runtime-test\verify-test-database.mjs
```

The final check passed for database `bidwar_test`, role `bidwar_test_app` (not superuser), PostgreSQL `127.0.0.1:55432`, 48 migrations, the unique idempotency index, and PostgreSQL advisory-lock behavior across connections. Both APIs and the owner frontend returned HTTP 200. After reset, direct query verification found the expected opening state, two live owner sessions, zero idempotency records, and zero bid events.

## Proxy Safety Correction

The pre-existing frontend on port `5174` was not safe for this test: its `/api` proxy returned unrelated hosted tournament data instead of the isolated fixture. The Playwright attempt was stopped before authentication or mutation; the only requests there were reads and no production write occurred. Do not use `5174` for this fixture. All final browser and API checks used the dedicated frontend on `5287`, and its tournament/team responses were checked against the synthetic marker before authentication.

## Remaining Blockers and Boundaries

- The authenticated fixture is ready. R-001–R-006 fault scenarios, API restart, disconnection/reconnection, slow-network tests, lost-ACK, concurrency load, and stress tests have not been started.
- Redis is not configured. PostgreSQL remains authoritative for bids, idempotency, and advisory locks; cross-instance auction SSE pub/sub/replay remains unverified.
- `/browser` is unavailable in Antigravity here; Playwright coverage is implemented and passed.
- Owner A's frontend references two favicon URLs that return 404; this does not prevent authentication, LiveBid rendering, or API checks.

