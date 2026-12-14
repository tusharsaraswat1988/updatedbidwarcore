# BIDWAR Local Redis Setup and Verification

**Date:** 2026-12-12 (Asia/Calcutta)  
**Overall verdict:** **PARTIAL / BLOCKED** — isolated local Redis is running and its direct PING and bidirectional Pub/Sub checks passed. Both API startup attempts stopped before initialization because isolated PostgreSQL at `127.0.0.1:55432` refused connections. API-to-API delivery and API-level recovery remain blocked.

## Isolation and configuration

- Installed Memurai Developer 4.1.2, a Windows Redis-compatible development/test server. Runtime `INFO server` reported Redis API version 7.2.5, standalone mode.
- Started the test server using [redis-local-test.conf](C:\Users\win 10\updatedbidwarcore\scripts\runtime-test\redis-local-test.conf). It binds to `127.0.0.1:6379`, has protected mode enabled, one in-memory database, and persistence disabled (`save ""`, `appendonly no`). It is a dedicated local process, not the Upstash service.
- `.env.test.local` now contains the user-specified `redis://localhost:6379` plus `BIDWAR_REDIS_ENV=test` and `BIDWAR_REDIS_ISOLATED_TEST_INSTANCE=true`. The file is Git-ignored (`.gitignore:58`). No credentials are configured for this loopback instance.
- `Import-TestEnvironment.ps1` loaded the test setting and printed only sanitized endpoint information. It retains the PostgreSQL restriction to `127.0.0.1:55432/bidwar_test` and places an empty `REDIS_URL` sentinel in PostgreSQL-only mode, preventing development bootstrap from reading production Redis from `.env`.
- Repository `.env` was not modified. Production Redis was not contacted, pinged, inspected, published to, or subscribed to.

To start the local server again from the repository root:

```powershell
$root = (Resolve-Path .).Path
$cfg = Join-Path $root 'scripts/runtime-test/redis-local-test.conf'
Start-Process -FilePath 'C:\Program Files\Memurai\memurai.exe' -ArgumentList ('"' + $cfg + '"') -WorkingDirectory $root -WindowStyle Hidden
```

Local verification commands:

```powershell
& 'C:\Program Files\Memurai\memurai-cli.exe' -h 127.0.0.1 -p 6379 PING
. .\scripts\runtime-test\Import-TestEnvironment.ps1
node .\scripts\runtime-test\verify-local-redis.mjs
```

Memurai is a Redis-compatible substitute rather than upstream Redis. The package source offered Memurai Developer; vendor documentation describes its Windows install options and Redis-compatible Pub/Sub support: [Memurai installation docs](https://docs.memurai.com/en/installation.html), [Memurai feature information](https://www.memurai.com/get-memurai).

## Local Redis evidence

| Check | Result | Evidence |
|---|---|---|
| Local process | PASS | Dedicated Memurai process started from the repository test config; listener verified at `127.0.0.1:6379`. |
| PING | PASS | `memurai-cli -h 127.0.0.1 -p 6379 PING` returned `PONG`. |
| Server version | PASS | `INFO server`: Memurai 4.1.2, Redis API 7.2.5, standalone. |
| Existing client library | PASS | `scripts/runtime-test/verify-local-redis.mjs` uses the API server's existing `ioredis` dependency; no new client was added. |
| Command connections and PING | PASS | Two `ioredis` command clients became ready and both returned `PONG`. |
| Pub/Sub permissions | PASS | Two subscribers accepted `SUBSCRIBE`; each received one message from a separate publisher. Both directions delivered exactly once on unique test-only channels. Channel names/payloads are omitted. |
| Credentials/TLS | PASS | Local URL is unauthenticated plain TCP on loopback by design; no credentials are present. Production TLS credentials were not read into test configuration. |
| Production Redis | PASS (untouched) | No production Redis connection or operation occurred. |

## API instance startup

The same guarded script was invoked separately for ports 4100 and 4101:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/runtime-test/start-api.ps1 -Port 4100
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/runtime-test/start-api.ps1 -Port 4101
```

Both script invocations loaded the sanitized local test Redis setting, then each API aborted before HTTP listen during `ensureCoreSchema`: PostgreSQL connection to `127.0.0.1:55432` returned `ECONNREFUSED`. The Redis initialization step is later in API startup, so neither API created Redis command/subscriber clients.

| API | Startup result | Command client | Subscriber client | Auction Pub/Sub subscription | PING/reconnect |
|---|---|---|---|---|---|
| 4100 | BLOCKED before listen by PostgreSQL refusal | NOT STARTED | NOT STARTED | NOT STARTED | NOT TESTED |
| 4101 | BLOCKED before listen by PostgreSQL refusal | NOT STARTED | NOT STARTED | NOT STARTED | NOT TESTED |

Sanitized startup logs are preserved at `tmp/bidwar-runtime-test/api-redis/api-4100.stdout.log` and `api-4101.stdout.log`; matching `.stderr.log` files contain the startup-aborted notice. They contain no Redis URL or credentials.

## Reconnect and outage recovery

| Scenario | Result | Evidence |
|---|---|---|
| Direct `ioredis` subscriber connection drop | PASS (client-level only) | The recovery harness advanced past the forced local subscriber disconnect and subscription-count assertion before entering the full outage leg. This was not an API subscriber test. |
| Local Redis service outage and subscriber recovery | BLOCKED / INCONCLUSIVE | The harness intentionally shut down only the local test service. Its child-process restart did not produce a ready subscriber within 8 seconds. No API instances were running. The service was restored manually from the test config and PING returned `PONG`; the failure cannot distinguish the harness restart problem from the API retry policy. |
| Fresh client after service restoration | PASS | Local CLI PING returned `PONG` after manual restart. |
| API subscriber resubscription after Redis outage | BLOCKED | Neither API reached Redis initialization because PostgreSQL was unavailable. |

The failed recovery harness was removed rather than left as an unsafe script that might stop Redis without restoring it. The outage failure is retained here; no production endpoint was involved.

## Remaining blockers

1. Isolated PostgreSQL at `127.0.0.1:55432/bidwar_test` is not listening. Restore only that test cluster before starting the APIs.
2. Rerun both guarded API startup scripts separately; independently verify each API's Redis command/subscriber readiness, PING, and auction Pub/Sub subscription using authorized runtime diagnostics or per-instance logs.
3. Repeat controlled subscriber reconnect/outage recovery against the actual API subscribers. The direct client check is not API-level evidence.
4. Only after both APIs are ready, verify bidirectional API-to-API auction SSE with the synthetic fixture and correlate PostgreSQL revisions/bid event IDs. No bid or auction event was sent in this setup task.

Step 3B stress testing remains not started. PostgreSQL remains authoritative; no scoring, auction lock, idempotency, production configuration, or deployment changes were made.
