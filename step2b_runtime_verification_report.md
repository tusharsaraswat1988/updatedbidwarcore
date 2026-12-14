# BIDWAR Step 2B Runtime Verification Report

Execution date: 2026-12-12 (Asia/Calcutta)  
Scope: authenticated owner LiveBid requests against the synthetic fixture only. No production database, deployment, scoring module, or Step 3B stress test was used.

## Phase 0 — Request Path

**PASS.** The owner frontend is `127.0.0.1:5290`; its Vite API proxy targets fault proxy `127.0.0.1:4102`; the fault proxy forwards to API `127.0.0.1:4100`; the API connects to `127.0.0.1:55432/bidwar_test` as restricted role `bidwar_test_app`. The path verifier confirmed matching synthetic fixture marker `RUNTIME-20261212074411-CEC6F7` at API, proxy, and frontend. Port 5174 was not contacted.

Evidence: `tmp/bidwar-runtime-test/step2b-runtime/phase0-network-path.json`. Redacted API/proxy correlation summary: `tmp/bidwar-runtime-test/step2b-runtime/api-verification-summary.jsonl`.

## Results

| Test | Result | Runtime outcome |
|---|---|---|
| R-001 | **PASS** | Three authenticated UI bids used three distinct keys; exact C retry replayed the stored ACK without a fourth mutation. |
| R-002 | **PASS** | Proxy observed upstream 200, dropped the ACK, and browser showed CONNECTION_ERROR. The UI retry reused the original key/payload and recovered the committed response. |
| R-003 | **PASS** | Proxy returned 503 before forwarding. No bid committed before retry; the same-key UI retry then committed exactly once. |
| R-004 | **PASS** | Two same-owner tabs raced on the same key/payload; both responses were 200, database recorded one mutation, refreshed Tab A showed the leader. |
| R-005 | **PASS** | Commit before timeout, commit after timeout, late HTTP ACK after CONNECTION_ERROR, and refresh during CONNECTION_ERROR all recovered with one mutation. |
| R-006 | **PASS** | Browser evidence captured all eight required states: READY, SUBMITTING, ACCEPTED, LEADING, RECONCILING, RETRYING, CONNECTION_ERROR, REJECTED. |

### R-001 — Three consecutive logical bids

Owner A submitted A, Owner B submitted B, and Owner A submitted C through `5290 → 4102 → 4100 → bidwar_test`. Each received HTTP 200 with authoritative `bidAck: true`. A, B, and C used distinct idempotency keys. C was replayed from the authenticated browser with its original key and exact payload; the replay returned the original ACK.

Auction revision: `1 → 4`. Committed mutation count: **3**. PostgreSQL auction bid event IDs: **38, 39, 40**. Committed idempotency record IDs: **26, 27, 28**. `bids` table rows: none; this route records these auction mutations in `auction_bid_events`.

Evidence: `tmp/bidwar-runtime-test/step2b-runtime/R-001/evidence.json`; screenshots `A-confirmed.png`, `B-confirmed.png`, `C-confirmed.png`, and `C-retry-confirmed.png` in the same directory. The UI has no dedicated retry button for an already accepted bid, so C’s exact replay was issued through authenticated browser `fetch`.

### R-002 — Dropped HTTP acknowledgment after commit

For correlation `R002-03568219-0b5d-413a-bf1c-3bf8466f18fd`, the proxy completed the upstream response with status 200 and then logged `ack_dropped`. The browser received a proxy-generated 502, displayed `CONNECTION_ERROR`, and retained the original pending key/payload. The retry control sent the original request and recovered HTTP 200. PostgreSQL recorded one mutation: revision `1 → 2`, bid event ID **41**, idempotency record ID **29**.

Evidence and screenshots: `tmp/bidwar-runtime-test/step2b-runtime/R-002/evidence.json`, `R-002-fault-ui.png`, `R-002-reconciling.png`, and `R-002-retrying.png`.

### R-003 — Failure before database commit

For correlation `R002-545f0142-38e9-4271-9b8a-e1a718e584b1`, the proxy returned HTTP 503 without forwarding the request upstream. Revision, events, and committed idempotency rows remained unchanged until retry. The UI preserved the original request, displayed `CONNECTION_ERROR`, and its retry returned HTTP 200. PostgreSQL then recorded exactly one mutation: revision `1 → 2`, bid event ID **42**, idempotency record ID **30**.

Evidence: `tmp/bidwar-runtime-test/step2b-runtime/R-003/evidence.json`, plus fault, reconciliation, and retry screenshots in that directory.

### R-004 — Multi-tab race

Tab A submitted while its request was delayed in the proxy. Tab B attempted the same owner/tournament bid while A remained unresolved. Both tabs used the same redacted key and payload fingerprint; both HTTP responses were 200. The pending value cleared after authoritative acknowledgment. Refreshing Tab A restored the current leader display.

PostgreSQL revision: `1 → 2`; exactly one bid event (**ID 56**) and one committed idempotency record (**ID 44**). Evidence and screenshots: `tmp/bidwar-runtime-test/step2b-runtime/R-004/evidence.json`, `R-004-tab-A.png`, `R-004-tab-B.png`, and `R-004-tab-A-after-refresh.png`.

### R-005 — Watchdog and late-response races

Each independent subscenario started from the fixture opening state and reset before the next:

- `before-evidence.json`: response arrived before the 8-second acknowledgment timeout; one commit, HTTP 200, no CONNECTION_ERROR.
- `after-evidence.json`: proxy delayed request upload until after CONNECTION_ERROR; database was unchanged at timeout, then committed once. The late HTTP ACK restored the accepted UI state.
- `delayed_ack-evidence.json`: database committed before timeout, response arrived after CONNECTION_ERROR, and the late ACK restored the accepted UI state. One mutation.
- `refresh-evidence.json`: page refreshed during CONNECTION_ERROR; the pending request restored, no commit existed before retry, and the same-key retry committed once.

Screenshots for each transition are stored under `tmp/bidwar-runtime-test/step2b-runtime/R-005/`. Event and idempotency row IDs, timestamps, correlation IDs, payload fingerprints, and response statuses are recorded in the corresponding JSON files.

### R-006 — Eight-state browser verification

Live browser screenshots captured READY, SUBMITTING (disabled bid control/spinner), ACCEPTED (“BID PLACED!”), LEADING, and REJECTED (actual HTTP 400 with no database mutation). R-002 captured CONNECTION_ERROR, RECONCILING, and RETRYING during real lost-ACK recovery. Current bid and purse values are visible in the screenshots.

Evidence index: `tmp/bidwar-runtime-test/step2b-runtime/R-006/evidence.json`; screenshots `READY.png`, `SUBMITTING.png`, `ACCEPTED.png`, `LEADING.png`, and `REJECTED.png`, with the R-002 screenshots linked from the evidence index. The rejected request left revision and committed row counts unchanged; the subsequent valid bid created one mutation (event ID **55**, idempotency record ID **43**).

## Source and Test-Infrastructure Changes

The owner bid path now sends a UUID `Idempotency-Key` and stores the logical payload, player ID, and key in localStorage until authoritative success or a definitive rejection. Connection failures retain the request; the recovery action retries the exact same request. The bid lifecycle preserves CONNECTION_ERROR across refresh, shows RECONCILING/RETRYING feedback during recovery, and lets a late ACK restore the accepted UI state. The local fault proxy supports pre-upstream failure and per-request delay for controlled runtime cases.

Changes were limited to auction bid handling, its lifecycle UI, and local runtime-test scripts/proxy. No scoring source, API server, advisory-lock design, production database configuration, or deployment was changed.

## Safety and Fixture State

All bid requests used the verified local path and the isolated fixture marker. No production database writes or deployment occurred. The fixture is restored to opening state (revision 1, opening bid 100000, no leading team). The local development servers remain on their local test ports.

**Step 3B stress testing has not started.**

Owner-app TypeScript check: **PASS** (	sc -p artifacts/owner-app/tsconfig.json --noEmit).
