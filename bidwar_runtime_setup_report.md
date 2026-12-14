# BIDWAR Runtime Infrastructure Setup Report

**Date:** 2026-12-12  
**Scope:** Isolated local development/test infrastructure for Step 2B and Step 3B. No production deployment, production database write, scoring-module change, or auction architecture change was made. Stress testing has not started.

## 1. PostgreSQL

- PostgreSQL 14, 17, and 18 Windows services are installed and running. The existing listener on port 5432 accepts connections, but it was not used for this setup.
- A separate PostgreSQL 18.4 cluster is running on `127.0.0.1:55432`, with data under `tmp/bidwar-test-postgres/data`. It contains the isolated `bidwar_test` database.
- The application uses `NEON_DATABASE_URL` before `DATABASE_URL`. The repository `.env` points `DATABASE_URL` at hosted Neon `neondb`; it was not used or changed. Test startup scripts remove the higher-priority hosted URL overrides and refuse any database target other than `127.0.0.1:55432/bidwar_test`.
- `.env.test.local` contains the random restricted application login. `.env.test.admin.local` contains the separate cluster-admin connection for local database maintenance. Both match the existing `.env.*.local` ignore rule and are excluded from Git status. No credential values are included here.
- `bidwar_test_app` is the runtime login and has `NOSUPERUSER`, `NOCREATEDB`, and `NOCREATEROLE`. The PostgreSQL bootstrap account is retained only for local cluster maintenance.
- The first API startup against the empty database exposed a baseline requirement: `0001_scoring_foundation.sql` expects `tournaments` to exist. The empty test database was initialized from the current Drizzle schema first, then API startup applied all 48 versioned migrations. Schema governance passed with version `drizzle-bf60c9b14f296465`.
- Query verification returned database `bidwar_test`, role `bidwar_test_app`, address `127.0.0.1`, port `55432`, and PostgreSQL `18.4`. The database contains 48 migration rows and `bid_idempotency_keys` with unique index `uq_bid_idempotency_key`.
- `scripts/runtime-test/verify-test-database.mjs` verified the restricted role, the idempotency table/index, peer connections from the API processes, and PostgreSQL advisory-lock shared/exclusive/release behavior.

## 2. API and Owner Frontend

- Dependencies were already present. Playwright `1.66.0` was added as an owner-app development dependency because Antigravity `/browser` was unavailable in this session.
- API build passed: `pnpm --filter @workspace/api-server build`.
- Owner frontend build passed: `pnpm --filter @workspace/owner-app build`. Vite reports the existing main JS chunk is over 500 kB; the build completes successfully.
- Two API instances are running on ports `4100` and `4101`. Both use the same restricted test database login. Both completed a warm boot with 48/48 migrations present and successful schema governance. Their `/api/healthz` endpoints returned 200.
- The earlier owner frontend on `127.0.0.1:5174` was later found to proxy `/api` to unrelated hosted data; do not use that process for test verification. The verified isolated owner frontend is on `127.0.0.1:5287/owner-app/`, with `API_DEV_PROXY_TARGET=http://127.0.0.1:4100`. Port `4102` remains the separate pass-through fault proxy for later fault-injection runs.
- External communication workers, email, AI, and Redis are disabled in the test environment.

### Exact startup commands

Run these from the repository root in separate PowerShell windows. The local PostgreSQL cluster is already initialized; start it after a reboot with:

```powershell
$repo = 'C:\Users\win 10\updatedbidwarcore'
$pg = 'C:\Program Files\PostgreSQL\18\bin'
& "$pg\pg_ctl.exe" -D "$repo\tmp\bidwar-test-postgres\data" -l "$repo\tmp\bidwar-test-postgres\postgres.log" -o '-p 55432 -h 127.0.0.1' start
```

Build both applications:

```powershell
pnpm --filter @workspace/api-server build
pnpm --filter @workspace/owner-app build
```

Start two API instances. Each startup script imports the ignored test environment and checks that its database URL is the isolated localhost target.

```powershell
.\scripts\runtime-test\start-api.ps1 -Port 4100
.\scripts\runtime-test\start-api.ps1 -Port 4101
```

Start the local fault proxy in pass-through mode, then the owner app through it:

```powershell
node .\scripts\runtime-test\http-fault-proxy.mjs
.\scripts\runtime-test\start-owner-app.ps1 -ApiProxyPort 4100 -OwnerPort 5287
```

Verify the test database and owner UI:

```powershell
. .\scripts\runtime-test\Import-TestEnvironment.ps1
node .\scripts\runtime-test\verify-test-database.mjs
pnpm --filter @workspace/owner-app run verify:browser
```

Ports: PostgreSQL `55432`; API instances `4100` and `4101`; fault proxy `4102`; isolated owner frontend `5287`. Do not use the existing owner frontend on `5174` because its proxy target is not isolated.

## 3. Browser Verification

Antigravity is installed, but its existing `/browser` capability is not available through the tools exposed to this session. The Windows browser helper stopped because it could not determine the existing Chrome tab URL with enough confidence. Playwright was configured as the fallback and launched the installed Chrome browser against the local owner app.

The browser smoke check passed: owner UI HTTP 200, page title `BidWar Owner`, “Join with mobile number” control visible, same-origin `/api/healthz` proxy returned 200, and no page errors were reported. Evidence:

- Screenshot: `tmp/bidwar-runtime-test/owner-ui.png`
- Result JSON: `tmp/bidwar-runtime-test/owner-ui-smoke.json`
- Script: `scripts/runtime-test/owner-ui-smoke.mjs`
- Command: `pnpm --filter @workspace/owner-app run verify:browser`

This verified the owner entry screen and API health route at the time. A later proxy audit found that the existing frontend on `5174` was not isolated; do not treat that instance as test-safe. Authenticated LiveBid verification against dedicated port `5287` is documented in [bidwar_synthetic_auction_fixture_report.md](bidwar_synthetic_auction_fixture_report.md).

## 4. Fault Injection and Request Correlation

`scripts/runtime-test/http-fault-proxy.mjs` binds only to `127.0.0.1:4102` and only permits an HTTP localhost API target. It supports per-request `X-Test-Fault-Mode` values:

| Mode | Behavior |
|---|---|
| `pass-through` | Normal streaming proxy; this is the current mode. |
| `delay-response` | Waits for the complete upstream response, then delays the client response by `BIDWAR_FAULT_DELAY_MS` (default 2000 ms). |
| `drop-ack-after-upstream` | Waits for the complete upstream response, logs its status, then closes the client response without forwarding it. Bid requests to `/auction/bid` are refused unless they include `Idempotency-Key`. |
| `slow-network` | Paces request and response chunks using `BIDWAR_FAULT_DELAY_MS` and `BIDWAR_FAULT_CHUNK_BYTES`. |

The proxy logs a generated or supplied `X-Test-Correlation-ID`, the `Idempotency-Key`, route path, mode, and upstream response completion. For bid recovery, use a UUID `Idempotency-Key`; the durable record is queryable with:

```sql
SELECT id, tournament_id, team_id, idempotency_key, status,
       response_status, created_at
FROM bid_idempotency_keys
WHERE idempotency_key = '<the same UUID sent by the client>';
```

The current bid handler checks the idempotency record before bid guards, inserts the committed result in the same transaction as the auction-session update, and uses `lockAuctionMutation` in that transaction. The unique key is scoped by tournament, team, and idempotency UUID. No bid request or fault mode was executed during setup.

For disconnect/reconnect, use the same browser/client with the same idempotency UUID after the proxy drops the response. For an API restart, stop and restart one `start-api.ps1` process on the same port; the other API instance can remain up. The proxy and browser can then be pointed to the restarted instance or to port 4101. Fault scenarios are prepared only; no stress or concurrency load test has run.

## 5. Multiple API Instances and Database Locks

Both instances passed health and warm-schema checks against the same database. The code path uses PostgreSQL-backed idempotency storage and transaction-scoped advisory locks: lifecycle namespace `1001` and auction-lot namespace `1002`. The database smoke script verified shared-lock coexistence, exclusive-lock blocking, and release at transaction end using separate PostgreSQL clients. This was a small lock-mechanism check, not a bid load test.

## 6. Redis and SSE

- Redis is not installed as a Windows service or command in this environment, and `REDIS_URL` is unset.
- Auction SSE is exposed at `GET /api/tournaments/:tournamentId/auction/events`, using `text/event-stream`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, and `X-Accel-Buffering: no`.
- The API logs confirm PostgreSQL `LISTEN` is active for the scoring realtime channel. Auction event version/buffer/pub-sub code falls back to per-process memory when Redis is disabled. Therefore cross-instance auction SSE delivery/replay is not verified and will require a local Redis-compatible service.
- PostgreSQL remains authoritative for bid state, idempotency, and advisory locks. Redis is not required for authoritative bid correctness.

## Remaining Blockers

1. The isolated database has the schema and application bootstrap rows, but no synthetic tournament/player/team/owner session fixture. A real authenticated LiveBid bid, dropped-ack retry, client reconnect, or database-record reconciliation cannot be exercised until a safe test auction fixture and owner credentials are available.
2. Redis is unavailable, so cross-instance auction SSE pub/sub and replay are not ready to verify. Single-instance fallback is process-local.
3. The Playwright run covered the owner welcome screen and API proxy, not the authenticated LiveBid screen.
4. Network fault modes are configured but not exercised. Step 3B stress testing has not started.

No production database write was made. During the later proxy audit, read-only requests through the old `5174` frontend reached an unrelated hosted API; this was stopped, documented above, and no further test requests use that process. Step 1 and Step 2B source changes were left intact.
