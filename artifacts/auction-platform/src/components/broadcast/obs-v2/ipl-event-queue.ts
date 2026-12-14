/**
 * BIDWAR IPL Style OBS V2 — Auction Event Graphic Queue & Lifecycle
 *
 * Pure, deterministic state machine for SOLD, UNSOLD, and DEFERRED event graphics.
 * - Priority: SOLD (30) > UNSOLD (20) > DEFERRED (10)
 * - Deduplicates identical event keys so duplicate SSE/poll deliveries never re-trigger.
 * - Rejects older events when a newer timestamped event is active.
 * - Provides graceful fallbacks for missing optional player/team fields.
 */

export type IplAuctionEventKind = "SOLD" | "UNSOLD" | "DEFERRED";

export interface IplAuctionEventPayload {
  /** Deterministic unique key for deduplication (e.g. from outcomeEventKey). */
  eventKey: string;
  kind: IplAuctionEventKind;
  /** Epoch milliseconds when this event was observed / emitted. */
  timestamp: number;
  playerName: string;
  playerRole?: string;
  playerPhotoUrl?: string;
  /** Sold amount (for SOLD) or base price (for UNSOLD / DEFERRED) if known. */
  amount?: number | null;
  teamName?: string;
  teamShort?: string;
  teamLogoUrl?: string;
  /** Hold duration override in ms. */
  holdMs?: number;
}

export const IPL_EVENT_PRIORITY: Record<IplAuctionEventKind, number> = {
  SOLD: 30,
  UNSOLD: 20,
  DEFERRED: 10,
};

export const IPL_DEFAULT_EVENT_HOLD_MS = 5500;
export const IPL_MIN_EVENT_HOLD_MS = 3500;
export const IPL_MAX_EVENT_HOLD_MS = 12000;

export function clampEventHoldMs(raw?: number | null): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return IPL_DEFAULT_EVENT_HOLD_MS;
  return Math.min(IPL_MAX_EVENT_HOLD_MS, Math.max(IPL_MIN_EVENT_HOLD_MS, Math.round(raw)));
}

export interface IplEventQueueState {
  active: IplAuctionEventPayload | null;
  activeExpiresAt: number;
  seenKeys: string[];
  pending: IplAuctionEventPayload[];
}

const MAX_SEEN_KEYS = 64;
const MAX_PENDING_EVENTS = 8;

export function createIplEventQueueState(): IplEventQueueState {
  return {
    active: null,
    activeExpiresAt: 0,
    seenKeys: [],
    pending: [],
  };
}

/** Normalize optional fields so missing data never breaks rendering. */
export function normalizeIplEventPayload(raw: IplAuctionEventPayload): IplAuctionEventPayload {
  const playerName = raw.playerName?.trim() || "Player";
  const teamName = raw.teamName?.trim() || (raw.kind === "SOLD" ? "Winning Team" : undefined);
  const teamShort =
    raw.teamShort?.trim() || (teamName ? teamName.slice(0, 3).toUpperCase() : undefined);
  const photoUrl =
    raw.playerPhotoUrl && !raw.playerPhotoUrl.startsWith("data:")
      ? raw.playerPhotoUrl
      : undefined;
  const teamLogoUrl =
    raw.teamLogoUrl && !raw.teamLogoUrl.startsWith("data:") ? raw.teamLogoUrl : undefined;

  return {
    ...raw,
    playerName,
    playerRole: raw.playerRole?.trim() || undefined,
    playerPhotoUrl: photoUrl,
    teamName,
    teamShort,
    teamLogoUrl,
    amount: typeof raw.amount === "number" && Number.isFinite(raw.amount) ? raw.amount : null,
    holdMs: clampEventHoldMs(raw.holdMs),
  };
}

/**
 * Enqueue a real auction event.
 * - Drops duplicates whose eventKey was already processed.
 * - Drops older events (timestamp < active.timestamp).
 * - Higher-or-equal priority newer events replace the active event immediately.
 * - Lower-priority newer events are queued to display after the active event finishes.
 */
export function enqueueIplAuctionEvent(
  state: IplEventQueueState,
  incomingRaw: IplAuctionEventPayload,
  nowMs: number,
): { state: IplEventQueueState; changed: boolean } {
  if (!incomingRaw.eventKey) return { state, changed: false };
  if (state.seenKeys.includes(incomingRaw.eventKey)) {
    return { state, changed: false };
  }

  const incoming = normalizeIplEventPayload(incomingRaw);
  const seenKeys = [...state.seenKeys, incoming.eventKey].slice(-MAX_SEEN_KEYS);

  // If nothing active or current active has already expired, activate immediately.
  if (!state.active || nowMs >= state.activeExpiresAt) {
    return {
      changed: true,
      state: {
        active: incoming,
        activeExpiresAt: nowMs + clampEventHoldMs(incoming.holdMs),
        seenKeys,
        pending: state.pending.filter((e) => e.timestamp >= incoming.timestamp),
      },
    };
  }

  // Never let an older event overwrite a newer active event.
  if (incoming.timestamp < state.active.timestamp) {
    return {
      changed: false,
      state: { ...state, seenKeys },
    };
  }

  const incomingPriority = IPL_EVENT_PRIORITY[incoming.kind];
  const activePriority = IPL_EVENT_PRIORITY[state.active.kind];

  if (incomingPriority >= activePriority) {
    return {
      changed: true,
      state: {
        active: incoming,
        activeExpiresAt: nowMs + clampEventHoldMs(incoming.holdMs),
        seenKeys,
        pending: state.pending.filter((e) => e.timestamp >= incoming.timestamp),
      },
    };
  }

  // Lower priority but newer — queue cleanly up to cap, keeping highest priority first.
  const nextPending = [...state.pending, incoming]
    .sort((a, b) => IPL_EVENT_PRIORITY[b.kind] - IPL_EVENT_PRIORITY[a.kind] || a.timestamp - b.timestamp)
    .slice(0, MAX_PENDING_EVENTS);

  return {
    changed: false,
    state: {
      ...state,
      seenKeys,
      pending: nextPending,
    },
  };
}

/** Advance queue when active event hold expires. */
export function advanceIplEventQueue(
  state: IplEventQueueState,
  nowMs: number,
): { state: IplEventQueueState; changed: boolean } {
  if (!state.active || nowMs < state.activeExpiresAt) {
    return { state, changed: false };
  }

  const [next, ...rest] = state.pending;
  if (!next) {
    return {
      changed: true,
      state: {
        ...state,
        active: null,
        activeExpiresAt: 0,
        pending: [],
      },
    };
  }

  return {
    changed: true,
    state: {
      ...state,
      active: next,
      activeExpiresAt: nowMs + clampEventHoldMs(next.holdMs),
      pending: rest,
    },
  };
}

/**
 * Derive an IPL auction event payload from the authoritative AuctionDisplayOutcome
 * emitted by the backend (`auction_sessions.lastOutcome`). Never fabricates events.
 */
export function mapOutcomeToIplEvent(input: {
  eventKey: string | null;
  outcomeType: "sold" | "unsold" | "deferred" | null;
  playerName?: string | null;
  playerRole?: string | null;
  playerPhotoUrl?: string | null;
  amount?: number | null;
  teamName?: string | null;
  teamShort?: string | null;
  teamLogoUrl?: string | null;
  holdMs?: number | null;
  timestamp: number;
}): IplAuctionEventPayload | null {
  if (!input.eventKey || !input.outcomeType) return null;

  const kind: IplAuctionEventKind =
    input.outcomeType === "sold"
      ? "SOLD"
      : input.outcomeType === "deferred"
        ? "DEFERRED"
        : "UNSOLD";

  return normalizeIplEventPayload({
    eventKey: input.eventKey,
    kind,
    timestamp: input.timestamp,
    playerName: input.playerName || "Player",
    playerRole: input.playerRole ?? undefined,
    playerPhotoUrl: input.playerPhotoUrl ?? undefined,
    amount: input.amount ?? null,
    teamName: input.teamName ?? undefined,
    teamShort: input.teamShort ?? undefined,
    teamLogoUrl: input.teamLogoUrl ?? undefined,
    holdMs: clampEventHoldMs(input.holdMs),
  });
}
