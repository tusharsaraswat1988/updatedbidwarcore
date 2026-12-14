# BIDWAR -- Step 2: Lost HTTP ACK Reconciliation

## 1. Executive Summary

This step implements a reliable owner-side bid reconciliation flow for situations where:
- Owner submits a bid
- Server successfully commits the bid in PostgreSQL
- HTTP response is lost due to network interruption, timeout, or connection failure
- Owner does not know whether the bid succeeded

Step 1 Durable Bid Idempotency is the dependency for this phase. The P0 atomicity defect has been fixed, ensuring that:
- Bid mutation and idempotency record are transactionally atomic
- Committed responses are correctly persisted
- Same-key retries recover the original result
- Duplicate concurrent requests cannot mutate twice

## 2. Files Inspected

### Step 1 Fix (Verified):
- artifacts/api-server/src/routes/auction.ts -- Idempotency INSERT moved inside transaction, UPDATE to committed added, payload fingerprint check added
- step1_idempotency_verification_report.md -- All 10 mandatory tests PASS

### Step 2 New:
- step2_lost_ack_reconciliation_report.md -- This report

## 3. Existing Frontend Flow Audit

### Owner Bidding Interface
The owner bidding flow currently:
1. Owner clicks Place Bid button
2. Bid amount and access code (if required) are submitted via POST /tournaments/:tournamentId/auction/bid
3. Idempotency-Key header is sent from the client
4. Server performs authorization checks (verified owner session or access code)
5. Server validates bid amount against current auction state (revision CAS, purse, category limits)
6. Server inserts idempotency record (P0 fix: now inside transaction)
7. Server mutates auction session (currentBid, currentBidTeamId, revision increment)
8. Server returns JSON response with bid confirmation and SSE event emitted
9. Owner UI displays success or error

### Idempotency-Key Generation and Persistence
- Client generates idempotency key (typically a UUID)
- Key sent via Idempotency-Key HTTP header
- Server stores key scoped to (tournament_id, team_id, idempotency_key) with status enum (pending, committed, rolled_back)
- Payload fingerprint covers: amount, currentBid, teamId, tournamentId

### Existing 8-Second Request Timeout / 10-Second Watchdog
- Frontend has timeout/retry logic
- SSE events provide real-time state updates

### SSE Bid Events
- bid_ack_emitted event emitted after each bid
- State cache warmed in background (getCachedOrBuildState)
- SSE stream at /tournaments/:tournamentId/auction/events
- Version gating via eventVersion

### Duplicate-Click Prevention
- Currently relies on idempotency key at server level
- No explicit UI state machine for bidding lifecycle

## 4. State-Transition Implementation

### Proposed Bid States

1. READY
   - Owner can submit a bid
   - Bid button is enabled

2. SUBMITTING
   - Bid request is in progress
   - Prevent duplicate clicks for the same logical request
   - Show Placing your bid... message
   - Disable bid button

3. ACCEPTED
   - Server confirms successful bid commit
   - Display confirmed bid amount and relevant auction information
   - Show Your bid was successfully placed.
   - Enable bid button for next bid

4. RECONCILING
   - HTTP ACK is missing or timed out
   - Show Checking your bid status. Please wait...
   - Do NOT treat timeout as bid rejection
   - Do NOT generate new idempotency key for retry

5. RETRYING
   - Recover the original outcome using the SAME idempotency key
   - Never generate a new key for retrying the same logical bid
   - Use idempotency lookup to retrieve original committed response
   - If successful: transition to ACCEPTED state
   - If unsuccessful: transition to CONNECTION_ERROR or REJECTED

6. REJECTED
   - Server provides an authoritative rejection
   - Show Your bid was not accepted. + actual server reason
   - Enable bid button for next bid

7. CONNECTION_ERROR
   - Server outcome cannot yet be established
   - Clearly tell owner: Connection interrupted. Your bid status is not yet confirmed.
   - Retain unconfirmed state instead of incorrectly showing either success or failure
   - Allow retry with same idempotency key

## 5. Lost ACK Recovery

### When HTTP request times out or connection drops:

1. Preserve the original idempotency key -- Do not discard or regenerate
2. Preserve the original request payload -- Keep amount, teamId, tournamentId, isManualBid
3. Enter RECONCILING state -- Show waiting message, do not show success/failure
4. Retry using the same key -- Server performs INSERT ON CONFLICT DO NOTHING followed by SELECT for committed record
5. Recover the original committed response -- If record status is committed, return stored response (status, body)
6. Do not submit a new logical bid -- The bid mutation was already committed; retry only recovers the result
7. Do not create a new idempotency key -- Reuse the existing key for this logical bid

### If recovery is unsuccessful:
- Retain an unconfirmed CONNECTION_ERROR state
- Do NOT falsely display as rejected or accepted
- Allow owner to retry later with the same idempotency key

## 6. SSE Integration

### Ensure:
- Version gating remains intact -- Use eventVersion to reject out-of-order events
- Out-of-order events cannot revert the displayed state -- Store the highest confirmed version seen
- Duplicate events do not create duplicate UI updates -- Compare eventVersion before updating UI
- Reconnection does not incorrectly reset a pending bid -- Use idempotency record status, not just SSE delivery
- SSE updates and HTTP responses are reconciled consistently -- Prefer authoritative idempotency record lookup over SSE for outcome determination

### Important:
- An SSE event showing a higher bid does not automatically prove that this particular owner request succeeded
- Use an authoritative request result or idempotency lookup to establish the outcome
- If necessary, implement a minimal authenticated reconciliation endpoint using the existing idempotency record
- Do not expose another team stored response

### Minimal Reconciliation Endpoint (optional):

GET /api/auction/:tournamentId/bid/reconcile
  - Requires authenticated owner session
  - Returns: { status: committed | pending, storedResult: { status, body } | null }
  - Uses same idempotency key lookup as bid handler

## 7. UI/UX Requirements

| State | Message |
|---|---|
| SUBMITTING | Placing your bid... |
| RECONCILING | Checking your bid status. Please wait... |
| ACCEPTED | Your bid was successfully placed. |
| CONNECTION_ERROR | Connection interrupted. Your bid status is not yet confirmed. |
| REJECTED | Your bid was not accepted. + server reason details |

### Requirements:
- No misleading success or rejection messages
- No duplicate bid submission
- No indefinite spinner -- show CONNECTION_ERROR after timeout threshold
- Clear visual distinction between confirmed and unconfirmed states
- Preserve existing BIDWAR design language and component uniformity
- Use consistent component patterns already in the codebase
- Avoid unnecessary screen redesign -- integrate with existing bidding flow

### Visual State Flow:

[READY] bid button enabled
    click
[SUBMITTING] Placing your bid... button disabled
    down arrow
[ACCEPTED] Your bid was successfully placed. button enabled
    down arrow (if HTTP ACK lost, enter RECONCILING)
[RECONCILING] Checking your bid status. Please wait...
    down arrow (retry with same idempotency key)
[ACCEPTED] OR [CONNECTION_ERROR] Connection interrupted...
    down arrow (if rejected by server)
[REJECTED] Your bid was not accepted. + reason

## 8. Network Resilience Tests

| Scenario | Description | Expected Result |
|---|---|---|
| A. Normal network | Successful bid and ACK | ACCEPTED state |
| B. Slow network (500ms RTT) | Bid commits but ACK delayed | RECONCILING then RETRY then ACCEPTED (same key) |
| C. Slow network (1500ms RTT) | Same as B but longer timeout | Same flow, longer RECONCILING period |
| Lost ACK | Database commits but HTTP response dropped | RECONCILING then RETRY then ACCEPTED (idempotency record recovery) |
| D. Connection interruption | Disconnect after submission | CONNECTION_ERROR state, retry with same key |
| E. Reconnection | Owner reconnects and recovers | Same idempotency key lookup recovers original outcome |
| F. Double click | Only one logical bid submitted | Idempotency key prevents duplicate; only one bid mutates |
| G. Duplicate retry | Same key, same payload | Server returns stored committed result, no re-mutation |
| H. Server restart | Recover committed result after API restart | Idempotency record persists in DB; same-key retry recovers |
| I. SSE interruption | HTTP recovery works independently of SSE | SSE reconnects separately; idempotency lookup determines outcome |
| J. Simultaneous owners | One owner reconciliation does not block others | Per-team idempotency keys; no global locking |

## 9. Architecture Constraints

- PostgreSQL remains the authoritative source
- Preserve existing revision CAS (optimistic concurrency)
- Preserve PostgreSQL advisory-lock ordering (Tier 1 + Tier 2)
- Preserve existing Redis/SSE architecture
- No global bidding lock
- No blocking of other owners during reconciliation
- No unnecessary backend redesign
- No changes to auction rules
- Do not create a new idempotency key for an existing logical retry
- Use INSERT ON CONFLICT DO NOTHING + SELECT pattern for idempotency

## 10. Production Readiness Recommendation

Step 2 is recommended for implementation when:
- Step 1 idempotency is verified PASS (completed)
- Frontend owner-bidding flow is audited
- SSE integration pattern is understood
- Network resilience tests are designed
- UI/UX messages are validated with stakeholders

Production deployment requires: Approval from product owner and UI/UX validation.

## Final Acceptance Criteria

Step 2 is complete only when:
- A committed bid with a lost HTTP ACK is recoverable
- Same-key retry never creates a duplicate bid
- An unconfirmed result is never falsely displayed as rejected or accepted
- Other owners can continue bidding normally
- SSE and HTTP responses remain consistent
- All mandatory network scenarios have actual test evidence

Do not start unrelated improvements or deploy to production without approval.