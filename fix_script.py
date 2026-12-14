import re

with open(r"C:\Users\win 10\updatedbidwarcore\artifacts\api-server\src\routes\auction.ts", "r") as f:
    content = f.read()

# Replace the idempotency key SELECT block
old_block = """if (idempotencyKey) {
    const [existing] = await db
      .select({ status: bidIdempotencyKeysTable.status, body: bidIdempotencyKeysTable.response_body })
      .from(bidIdempotencyKeysTable)
      .where(and(
        eq(bidIdempotencyKeysTable.tournament_id, tid),
        eq(bidIdempotencyKeysTable.team_id, teamId),
        eq(bidIdempotencyKeysTable.idempotency_key, idempotencyKey),
      ));

    if (existing && existing.status === "committed") {
      // Return the original committed result — no re-mutation, no revision increment
      storedResult = { status: existing.response_status, body: existing.body };
    }
  }"""

new_block = """if (idempotencyKey) {
    const [existing] = await db
      .select({ 
        status: bidIdempotencyKeysTable.status, 
        body: bidIdempotencyKeysTable.response_body,
        fingerprint: bidIdempotencyKeysTable.payload_fingerprint 
      })
      .from(bidIdempotencyKeysTable)
      .where(and(
        eq(bidIdempotencyKeysTable.tournament_id, tid),
        eq(bidIdempotencyKeysTable.team_id, teamId),
        eq(bidIdempotencyKeysTable.idempotency_key, idempotencyKey),
      ));

    if (existing && existing.status === "committed") {
      // Check payload fingerprint matches current request to prevent
      // reuse of the same idempotency key with different bid parameters.
      const currentFingerprint = JSON.stringify({
        amount: amount,
        currentBid: session.currentBid,
        teamId: teamId,
        tournamentId: tid,
      });
      if (existing.fingerprint === currentFingerprint) {
        // Same idempotency key + same payload: return original committed result
        // — no re-mutation, no revision increment
        storedResult = { status: existing.response_status, body: existing.body };
      } else {
        // Same idempotency key + different payload: reject
        res.status(409).json({
          error: "A concurrent bid or auction state change occurred — please refresh and bid again.",
          hint: "stale_bid",
        });
        return;
      }
    } else if (existing && existing.status !== "committed") {
      // Existing record is pending or rolled_back (e.g. from a concurrent request
      // that hasn't committed yet). Treat as a new idempotency key.
      existing = null;
    }
  }"""

if old_block in content:
    content = content.replace(old_block, new_block)
    with open(r"C:\Users\win 10\updatedbidwarcore\artifacts\api-server\src\routes\auction.ts", "w") as f:
        f.write(content)
    print('Block 1 replaced successfully')
else:
    print('Old block NOT found')
    # Debug: print what we have around that area
    idx = content.find('if (idempotencyKey)')
    if idx >= 0:
        print('Found at index', idx)
        print(content[idx:idx+300])
PYEND