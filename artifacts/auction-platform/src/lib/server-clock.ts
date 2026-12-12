/**
 * Server-client clock skew compensation for auction timers.
 *
 * `timerEndsAt` is generated on the server using server `Date.now()`.
 * If the client device clock is ahead or behind the server clock, comparing
 * `timerEndsAt` directly against client `Date.now()` shifts the displayed
 * countdown (e.g. a 30s timer starting at 15s when the PC clock is 15s ahead).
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
