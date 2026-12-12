/**
 * Server-client clock skew compensation for all BidWar auction timers.
 *
 * `timerEndsAt` and `displayCountdown.endsAt` are generated on the server using
 * server `Date.now()`. If a client device clock is ahead or behind the server
 * clock, comparing `timerEndsAt` directly against client `Date.now()` shifts
 * every countdown (Operator, LED, OBS, Owner, Fan) by the skew amount.
 *
 * Every REST snapshot and SSE envelope includes `serverTimeMs`; clients call
 * `syncServerClock(serverTimeMs)` on receipt and compute remaining time using
 * `getServerNowMs()` instead of raw `Date.now()`.
 */
let serverClockOffsetMs = 0;

export function syncServerClock(serverTimeMs: unknown): void {
  if (typeof serverTimeMs === "number" && Number.isFinite(serverTimeMs) && serverTimeMs > 0) {
    serverClockOffsetMs = serverTimeMs - Date.now();
  }
}

export function getServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}
