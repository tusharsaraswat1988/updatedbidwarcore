# BIDWAR Step 3B — PostgreSQL Concurrency Execution Report

**Execution date:** 2026-12-12 (Asia/Calcutta)  
**Verdict:** **BLOCKED — no C-001 through C-005 concurrency runs were started.**  
**Scope:** Local development/test environment only. No production deployment or production write was made.

## Pre-flight results

| Check | Result | Evidence |
|---|---|---|
| Database identity | PASS | `verify-test-database.mjs`: database `bidwar_test`, role `bidwar_test_app`, server `127.0.0.1:55432`, non-superuser. |
| Restricted role and schema | PASS | 48 migrations applied; unique index `uq_bid_idempotency_key` exists. Shared/exclusive advisory-lock smoke checks passed across two sessions and released at transaction end. |
| API 4100 | PASS | TCP reachable; `GET http://127.0.0.1:4100/api/healthz` returned HTTP 200 with `bidwarEnv: local`. |
| API 4101 | PASS | TCP reachable; `GET http://127.0.0.1:4101/api/healthz` returned HTTP 200 with `bidwarEnv: local`. |
| Fixture marker | PASS, current fixture only | Marker `RUNTIME-20261212074411-CEC6F7`; DB has 1 marked tournament, 4 marked teams, 6 marked players. |
| API database path | PARTIAL | PostgreSQL activity showed four other idle connections from `127.0.0.1`; this supports local app connections, but application name is blank and per-process connection configuration was not observable from health responses. The application processes were not restarted or reconfigured. |
| Production isolation | PASS for test commands | The DB verifier and `test-db.mjs` refuse any database except `127.0.0.1:55432/bidwar_test`; the API health marker reports `local`. No production URL was invoked. |
| Database monitoring/cleanup | PARTIAL | Read-only DB identity and lock checks exist. Existing cleanup is scoped to the four-team Step 2B fixture; it is not safe or sufficient for an expanded multi-tournament fixture. No Step 3B monitoring/cleanup harness exists. |
| Redis | BLOCKED | TCP port 6379 was unavailable. PostgreSQL bid correctness can be tested independently, but cross-instance SSE propagation/replay cannot be verified. |
| Port 5174 | Not used | No test request was directed to frontend port 5174. The required owner UI currently responds on local port 5290; proxy port 4102 is reachable. |

The test database verifier reported four additional local app connections. The standalone verifier's synthetic advisory-lock test used test-only key `(1001, 999999)` and committed/rolled back its transactions. It did not mutate auction records.

## Watchdog timeout documentation

The implementation defines `BID_ACK_TIMEOUT_MS = 8,000` and `BID_WATCHDOG_MS = 10,000` in `lib/auction/src/auction-bid-sync.ts`. The ACK timeout races the HTTP submit promise and transitions the owner UI out of `submitting` after eight seconds. The hard watchdog is a separate ten-second guard for a UI that somehow remains in `submitting`; it is not the HTTP acknowledgment timeout. The watchdog starts when the UI enters `submitting`, so the nominal gap is 2,000 ms, subject to browser timer scheduling.

## Why execution stopped before C-001

The approved plan requires every concurrency level to cover all nine scenarios and calls for 2–5 minutes per scenario. The available verified fixture has only four teams and one active auction session/player. It cannot support 6, 10, 20, or 50 distinct authenticated owners. It also cannot represent independent simultaneous tournaments or multiple independently active players in the same tournament. Existing creation and cleanup scripts are specific to one tournament and four teams; extending their scope without a purpose-built, marker-safe migration and cleanup path risks deleting unrelated data. The test database currently contains only the Step 2B fixture, and this execution did not create additional records or make bid requests.

Because the owner count prerequisite is not met, running a reduced C-001 test would not fulfill the requested exact five-level matrix and would consume the opening fixture state before the full fixture could be verified. Therefore **no concurrency or fault-injection traffic was sent**, and there are no request counts, transaction timings, lock waits, latency percentiles, throughput, pool utilization, CPU/memory, or SSE measurements to report. No values below are estimated.

## Scenario and level status

| Scenario | C-001 (2) | C-002 (6) | C-003 (10) | C-004 (20) | C-005 (50) | Notes |
|---|---|---|---|---|---|---|
| Same player, concurrent owners | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Requires 50 verified owner sessions; current fixture has four teams. |
| Different players, same tournament | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Current auction session has one active player. Plan wording about independent per-owner processing conflicts with the tournament-scoped auction mutation lock; actual supported semantics must be measured, not presumed. |
| Different tournaments simultaneously | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Requires a multi-tournament synthetic fixture with a safe cleanup manifest. |
| Multiple API instances | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Both health routes pass, but bid distribution and per-process DB target were not demonstrated by test requests. |
| Slow HTTP clients | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | No Step 3B fixture or calibrated client/proxy scenario was run. |
| Lost HTTP ACK | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Would require a verified multi-owner fixture and a commit-then-drop proxy run. |
| Bid versus auction pause | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Requires a valid concurrent admin pause action and a defined test tournament arrangement. |
| Bid versus timer expiry | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Requires a controlled timer-expiry setup and isolated fixture reset. |
| Bid versus player sale | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Requires concurrent sale operation through its real authorized path and a fixture with saleable auction state. |

Cross-instance PostgreSQL mutation correctness remains testable without Redis. **Cross-instance auction SSE delivery/replay is BLOCKED** until Redis-compatible infrastructure is configured and verified; successful HTTP responses alone would not count as SSE evidence.

## Measurements

No Step 3B workload was sent, so the following are **NOT MEASURED**: requests submitted, accepted/rejected bids and reasons, duplicate mutations, idempotency conflicts, auction revisions under load, PostgreSQL transaction duration, advisory-lock wait duration, API p50/p95/p99, throughput, DB pool utilization, CPU/memory during load, and SSE propagation delay.

## Failures, corrective actions, and safety

- No concurrency test failed because none was started.
- No corrective source changes were made.
- No synthetic fixture records were added or removed.
- No duplicate mutation, purse inconsistency, revision regression, or database corruption was observed during pre-flight checks.
- Existing Step 2B and Step 1 source changes were preserved.
- No scoring module, advisory-lock implementation, deployment, or production database was changed or used.

## Remaining blockers

1. Build and verify a reproducible marker-scoped fixture for 50 synthetic owner teams using the actual access-code authentication flow; emit a machine-readable manifest and a cleanup script that deletes only those records.
2. Add the required tournament/player arrangements only where supported by the actual auction-session model; explicitly mark unsupported scenario semantics rather than simulating them.
3. Add or configure a Step 3B run harness that records request correlation, response outcomes, database record IDs/revisions, transaction duration, advisory-lock wait, latency distributions, throughput, pool utilization, and host CPU/memory.
4. Verify the environment of each API instance against the isolated database through actual authenticated test requests before fault injection.
5. Configure and verify Redis-compatible infrastructure before any cross-instance SSE delivery/replay claim.

**Next allowed action:** resolve these fixture and instrumentation blockers, verify fixture integrity, then execute C-001 through C-005 in the approved order. This report makes no production-readiness determination and does not authorize Step 4.
