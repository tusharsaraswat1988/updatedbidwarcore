import { getRedisCommandClient, getRedisSubscriberClient, isRedisEnabled, markRedisUnavailable } from "./redis";
import { writeSseToLocalClients } from "./broadcast";
import { logger } from "./logger";
import { db, auctionSessionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { parsePersistedPresentationContext } from "./led-overlay-patch";

export const EVENT_BUFFER_MAX = 500;
const VERSION_KEY = (tid: number) => `auction:version:${tid}`;
const PUB_META_KEY = (tid: number) => `auction:pubMeta:${tid}`;
const EVENTS_KEY = (tid: number) => `auction:events:${tid}`;
const LAST_ACTIVITY_KEY = (tid: number) => `auction:lastActivity:${tid}`;
export const PUBSUB_CHANNEL = (tid: number) => `auction:event:${tid}`;

const ACTIVITY_EVENT_TYPES = new Set(["auction_state", "bid", "manual_bid", "sold", "unsold"]);

/** Outbound auction SSE / pub-sub envelope. */
export type AuctionEventEnvelope = {
  version: number;
  tournamentId: number;
  type: string;
  lastAuctionActivityAt?: string | null;
  [key: string]: unknown;
};

/** In-memory fallbacks when Redis is unavailable (single-node dev ONLY — not cross-instance safe). */
const localVersions = new Map<number, number>();
const localPubMeta = new Map<number, { auctionRev: number; presRev: number }>();
const localBuffers = new Map<number, string[]>();
const localLastActivity = new Map<number, string>();

export function isAuctionActivityEventType(type: string): boolean {
  return ACTIVITY_EVENT_TYPES.has(type);
}

export async function getLastAuctionActivityAt(tournamentId: number): Promise<string | null> {
  const redis = getRedisCommandClient();
  if (redis) {
    try {
      const v = await redis.get(LAST_ACTIVITY_KEY(tournamentId));
      if (v) return v;
    } catch (err) {
      markRedisUnavailable(err, "getLastAuctionActivityAt");
    }
  }
  return localLastActivity.get(tournamentId) ?? null;
}

async function setLastAuctionActivityAt(tournamentId: number, iso: string): Promise<void> {
  localLastActivity.set(tournamentId, iso);
  const redis = getRedisCommandClient();
  if (redis) {
    try {
      await redis.set(LAST_ACTIVITY_KEY(tournamentId), iso);
    } catch (err) {
      markRedisUnavailable(err, "setLastAuctionActivityAt");
    }
  }
}


/**
 * ============================================================================
 * BIDWAR AUCTION REVISION & EVENT VERSIONING CONTRACT
 * ============================================================================
 * 1. Single Authoritative Source of Truth:
 *    PostgreSQL `auction_sessions.revision` is the sole source of truth for
 *    the auction state revision. All state mutations (bid, pause, resume, sell,
 *    unsold, next player) commit within a transaction guarded by PostgreSQL
 *    advisory xact locks (`pg_advisory_xact_lock(tournamentId)`), incrementing
 *    `auction_sessions.revision`.
 *
 * 2. Monotonic Event Stream & Non-Regression Guarantee:
 *    Event versions emitted via Redis pub/sub and SSE (`auction:version:${tid}`)
 *    must be strictly monotonic and must never lag behind the committed database
 *    revision (`eventVersion >= auction_sessions.revision`).
 *
 * 3. Atomic Cold-Start Seeding & Concurrency Guard:
 *    On server boot, Redis restart, or key eviction, event version counters
 *    are atomically initialized via Lua script using the committed database
 *    revision as the base floor. Multi-instance API servers cannot race or
 *    clobber each other's version increments during cold start.
 *
 * 4. Crash Window Healing:
 *    If an API server crashes or network fails between the database transaction
 *    commit (at revision R) and event publication, Redis/local version counters
 *    will be healed to at least R upon next event query or emit. When clients
 *    reconnect across this gap, the sequence gap detector identifies the missing
 *    delta and automatically serves an authoritative `auction_state` snapshot frame
 *    aligned with PostgreSQL state.
 * ============================================================================
 */

export const LUA_NEXT_EVENT_VERSION = `
local key = KEYS[1]
local dbRev = tonumber(ARGV[1]) or 0
local current = redis.call('get', key)
local nextVal
if not current then
  if dbRev > 0 then
    nextVal = dbRev
  else
    nextVal = 1
  end
else
  local num = tonumber(current) or 0
  if dbRev > num then
    nextVal = dbRev
  else
    nextVal = num + 1
  end
end
redis.call('set', key, nextVal)
return nextVal
`;

export const LUA_GET_CURRENT_EVENT_VERSION = `
local key = KEYS[1]
local dbRev = tonumber(ARGV[1]) or 0
local current = redis.call('get', key)
if current then
  local num = tonumber(current) or 0
  if dbRev > num then
    redis.call('set', key, dbRev)
    return dbRev
  else
    return num
  end
else
  if dbRev > 0 then
    redis.call('set', key, dbRev)
    return dbRev
  else
    return 0
  end
end
`;

/**
 * Atomic Redis Lua guard: validates (auctionRev, presRev) watermarks, seeds on
 * cold-start/key-expiry from PostgreSQL floors, allocates monotonic eventVersion,
 * appends to replay buffer, and publishes to Pub/Sub in one atomic step.
 */
export const LUA_ATOMIC_PUBLISH_WITH_WATERMARK = `
local verKey = KEYS[1]
local metaKey = KEYS[2]
local bufKey = KEYS[3]
local pubChan = KEYS[4]

local mode = ARGV[1]
local inAuctionRev = tonumber(ARGV[2]) or -1
local inPresRev = tonumber(ARGV[3]) or -1
local dbAuctionRev = tonumber(ARGV[4]) or 0
local dbPresRev = tonumber(ARGV[5]) or 0
local maxBuf = tonumber(ARGV[6]) or 500
local bodyTail = ARGV[7]

local rawAuction = redis.call('hget', metaKey, 'auctionRev')
local rawPres = redis.call('hget', metaKey, 'presRev')
local storedAuction = tonumber(rawAuction)
local storedPres = tonumber(rawPres)

if not storedAuction or dbAuctionRev > storedAuction then
  storedAuction = dbAuctionRev
end
if not storedPres or dbPresRev > storedPres then
  storedPres = dbPresRev
end

if mode == 'snapshot' then
  if inAuctionRev >= 0 and inAuctionRev < storedAuction then
    redis.call('hset', metaKey, 'auctionRev', storedAuction, 'presRev', storedPres)
    return { 0, storedAuction, storedPres, 'auction_rev' }
  end
  if inPresRev >= 0 and inPresRev < storedPres then
    redis.call('hset', metaKey, 'auctionRev', storedAuction, 'presRev', storedPres)
    return { 0, storedAuction, storedPres, 'pres_rev' }
  end
  if inAuctionRev > storedAuction then storedAuction = inAuctionRev end
  if inPresRev > storedPres then storedPres = inPresRev end
elseif mode == 'delta' then
  if inAuctionRev >= 0 and inAuctionRev < storedAuction then
    redis.call('hset', metaKey, 'auctionRev', storedAuction, 'presRev', storedPres)
    return { 0, storedAuction, storedPres, 'auction_rev' }
  end
  if inAuctionRev > storedAuction then storedAuction = inAuctionRev end
end

redis.call('hset', metaKey, 'auctionRev', storedAuction, 'presRev', storedPres)

local currentVer = redis.call('get', verKey)
local nextVer
if not currentVer then
  nextVer = storedAuction > 0 and storedAuction or 1
else
  local num = tonumber(currentVer) or 0
  if storedAuction > num then
    nextVer = storedAuction
  else
    nextVer = num + 1
  end
end
redis.call('set', verKey, nextVer)

local serialized = '{"version":' .. tostring(nextVer) .. ',' .. bodyTail
redis.call('lpush', bufKey, serialized)
redis.call('ltrim', bufKey, 0, maxBuf - 1)
redis.call('publish', pubChan, serialized)
return { nextVer, storedAuction, storedPres, 'ok' }
`;

async function getPersistedRevisions(tournamentId: number): Promise<{ auctionRev: number; presRev: number }> {
  try {
    const [row] = await db
      .select({
        revision: auctionSessionsTable.revision,
        obsContextJson: auctionSessionsTable.obsContextJson,
      })
      .from(auctionSessionsTable)
      .where(eq(auctionSessionsTable.tournamentId, tournamentId));
    return {
      auctionRev: row?.revision ?? 0,
      presRev: parsePersistedPresentationContext(row?.obsContextJson).revision,
    };
  } catch (err) {
    logger.warn({ err, tournamentId }, "Failed to read persisted revisions from DB");
    return { auctionRev: 0, presRev: 0 };
  }
}

async function getPersistedRevision(tournamentId: number): Promise<number> {
  const { auctionRev } = await getPersistedRevisions(tournamentId);
  return auctionRev;
}

function bumpLocalVersion(tournamentId: number, dbRev: number): number {
  if (!localVersions.has(tournamentId)) {
    const nextVal = dbRev > 0 ? dbRev : 1;
    localVersions.set(tournamentId, nextVal);
    return nextVal;
  }
  const current = localVersions.get(tournamentId) ?? 0;
  const nextVal = dbRev > current ? dbRev : current + 1;
  localVersions.set(tournamentId, nextVal);
  return nextVal;
}

function bufferLocal(tournamentId: number, serialized: string): void {
  const buf = localBuffers.get(tournamentId) ?? [];
  buf.unshift(serialized);
  if (buf.length > EVENT_BUFFER_MAX) buf.length = EVENT_BUFFER_MAX;
  localBuffers.set(tournamentId, buf);
}

export function formatSseFrame(version: number, payload: Record<string, unknown>): string {
  return `id: ${version}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export async function getCurrentEventVersion(tournamentId: number): Promise<number> {
  const redis = getRedisCommandClient();
  const dbRev = await getPersistedRevision(tournamentId);

  if (redis) {
    try {
      const res = await redis.eval(LUA_GET_CURRENT_EVENT_VERSION, 1, VERSION_KEY(tournamentId), String(dbRev));
      return typeof res === "number" ? res : parseInt(String(res), 10);
    } catch (err) {
      markRedisUnavailable(err, "getCurrentEventVersion");
    }
  }

  if (!localVersions.has(tournamentId)) {
    localVersions.set(tournamentId, dbRev);
    return dbRev;
  }
  const current = localVersions.get(tournamentId) ?? 0;
  if (dbRev > current) {
    localVersions.set(tournamentId, dbRev);
    return dbRev;
  }
  return current;
}

export async function nextEventVersion(tournamentId: number, knownRevision?: number): Promise<number> {
  const dbRev = knownRevision !== undefined ? knownRevision : await getPersistedRevision(tournamentId);
  const redis = getRedisCommandClient();

  if (redis) {
    try {
      const res = await redis.eval(LUA_NEXT_EVENT_VERSION, 1, VERSION_KEY(tournamentId), String(dbRev));
      return typeof res === "number" ? res : parseInt(String(res), 10);
    } catch (err) {
      markRedisUnavailable(err, "nextEventVersion");
    }
  }

  return bumpLocalVersion(tournamentId, dbRev);
}

async function bufferEvent(tournamentId: number, serialized: string): Promise<void> {
  const redis = getRedisCommandClient();
  if (redis) {
    try {
      const pipeline = redis.pipeline();
      pipeline.lpush(EVENTS_KEY(tournamentId), serialized);
      pipeline.ltrim(EVENTS_KEY(tournamentId), 0, EVENT_BUFFER_MAX - 1);
      await pipeline.exec();
      return;
    } catch (err) {
      markRedisUnavailable(err, "bufferEvent");
    }
  }
  bufferLocal(tournamentId, serialized);
}

export type PublicationKind = "snapshot" | "delta" | "aux";

export type GuardedPublishOptions = {
  publicVisible?: boolean;
  knownRevision?: number;
  publicationKind?: PublicationKind;
  incomingAuctionRev?: number;
  incomingPresRev?: number;
};

export type GuardedPublishResult =
  | { published: true; envelope: AuctionEventEnvelope }
  | {
      published: false;
      reason: "auction_rev" | "pres_rev";
      storedAuctionRev: number;
      storedPresRev: number;
    };

function publishLocallyWithWatermark(
  tournamentId: number,
  bodyWithoutVersion: Record<string, unknown>,
  mode: PublicationKind,
  inAuctionRev: number,
  inPresRev: number,
  dbAuctionRev: number,
  dbPresRev: number,
): GuardedPublishResult {
  const prevMeta = localPubMeta.get(tournamentId);
  let storedAuction = Math.max(prevMeta?.auctionRev ?? 0, dbAuctionRev);
  let storedPres = Math.max(prevMeta?.presRev ?? 0, dbPresRev);

  if (mode === "snapshot") {
    if (inAuctionRev >= 0 && inAuctionRev < storedAuction) {
      localPubMeta.set(tournamentId, { auctionRev: storedAuction, presRev: storedPres });
      return { published: false, reason: "auction_rev", storedAuctionRev: storedAuction, storedPresRev: storedPres };
    }
    if (inPresRev >= 0 && inPresRev < storedPres) {
      localPubMeta.set(tournamentId, { auctionRev: storedAuction, presRev: storedPres });
      return { published: false, reason: "pres_rev", storedAuctionRev: storedAuction, storedPresRev: storedPres };
    }
    if (inAuctionRev > storedAuction) storedAuction = inAuctionRev;
    if (inPresRev > storedPres) storedPres = inPresRev;
  } else if (mode === "delta") {
    if (inAuctionRev >= 0 && inAuctionRev < storedAuction) {
      localPubMeta.set(tournamentId, { auctionRev: storedAuction, presRev: storedPres });
      return { published: false, reason: "auction_rev", storedAuctionRev: storedAuction, storedPresRev: storedPres };
    }
    if (inAuctionRev > storedAuction) storedAuction = inAuctionRev;
  }

  localPubMeta.set(tournamentId, { auctionRev: storedAuction, presRev: storedPres });
  const version = bumpLocalVersion(tournamentId, storedAuction);
  const envelope: AuctionEventEnvelope = {
    version,
    ...bodyWithoutVersion,
  } as AuctionEventEnvelope;
  const serialized = JSON.stringify(envelope);
  bufferLocal(tournamentId, serialized);
  writeSseToLocalClients(tournamentId, version, envelope);
  return { published: true, envelope };
}

/**
 * Publish an auction event atomically with watermark validation, version allocation,
 * replay buffering, and Pub/Sub delivery.
 */
export async function publishAuctionEventGuarded(
  tournamentId: number,
  event: Omit<AuctionEventEnvelope, "version" | "tournamentId" | "lastAuctionActivityAt"> & { type: string },
  options?: GuardedPublishOptions,
): Promise<GuardedPublishResult> {
  const mode: PublicationKind = options?.publicationKind ?? "aux";
  const inAuctionRev =
    typeof options?.incomingAuctionRev === "number"
      ? options.incomingAuctionRev
      : typeof options?.knownRevision === "number"
        ? options.knownRevision
        : -1;
  const inPresRev = typeof options?.incomingPresRev === "number" ? options.incomingPresRev : -1;

  const dbRevs = await getPersistedRevisions(tournamentId);
  const dbAuctionRev = Math.max(dbRevs.auctionRev, options?.knownRevision ?? 0);
  const dbPresRev = dbRevs.presRev;

  let lastAuctionActivityAt = await getLastAuctionActivityAt(tournamentId);
  if (isAuctionActivityEventType(event.type)) {
    lastAuctionActivityAt = new Date().toISOString();
    await setLastAuctionActivityAt(tournamentId, lastAuctionActivityAt);
  }

  const bodyWithoutVersion: Record<string, unknown> = {
    ...event,
    tournamentId,
    lastAuctionActivityAt,
    ...(options?.publicVisible === false ? { publicVisible: false } : {}),
  };
  delete bodyWithoutVersion.version;

  const bodyJson = JSON.stringify(bodyWithoutVersion);
  const bodyTail = bodyJson.slice(1);

  const redis = getRedisCommandClient();
  if (redis) {
    try {
      const res = (await redis.eval(
        LUA_ATOMIC_PUBLISH_WITH_WATERMARK,
        4,
        VERSION_KEY(tournamentId),
        PUB_META_KEY(tournamentId),
        EVENTS_KEY(tournamentId),
        PUBSUB_CHANNEL(tournamentId),
        mode,
        String(inAuctionRev),
        String(inPresRev),
        String(dbAuctionRev),
        String(dbPresRev),
        String(EVENT_BUFFER_MAX),
        bodyTail,
      )) as [number, number, number, string];

      const version = Number(res?.[0] ?? 0);
      const storedAuctionRev = Number(res?.[1] ?? dbAuctionRev);
      const storedPresRev = Number(res?.[2] ?? dbPresRev);
      const status = String(res?.[3] ?? "ok");

      if (version <= 0 || status === "auction_rev" || status === "pres_rev") {
        return {
          published: false,
          reason: status === "pres_rev" ? "pres_rev" : "auction_rev",
          storedAuctionRev,
          storedPresRev,
        };
      }

      const envelope: AuctionEventEnvelope = {
        version,
        ...bodyWithoutVersion,
      } as AuctionEventEnvelope;
      return { published: true, envelope };
    } catch (err) {
      markRedisUnavailable(err, "publishAuctionEventGuarded");
      if (process.env.BIDWAR_REQUIRE_REDIS === "true") {
        throw err;
      }
      logger.error(
        { err, tournamentId },
        "Redis unavailable for multi-instance watermark guard; falling back to local watermark (single-node only)",
      );
    }
  } else {
    if (process.env.BIDWAR_REQUIRE_REDIS === "true") {
      throw new Error("Redis is required for multi-instance auction publication");
    }
    if (isRedisEnabled() && process.env.NODE_ENV === "production") {
      logger.error(
        { tournamentId },
        "Redis configured in production but client unavailable; falling back to local watermark (single-node only)",
      );
    }
  }

  return publishLocallyWithWatermark(
    tournamentId,
    bodyWithoutVersion,
    mode,
    inAuctionRev,
    inPresRev,
    dbAuctionRev,
    dbPresRev,
  );
}

export class StaleAuctionPublicationError extends Error {
  constructor(
    public readonly reason: "auction_rev" | "pres_rev",
    public readonly storedAuctionRev: number,
    public readonly storedPresRev: number,
  ) {
    super(`Stale auction publication rejected (${reason}): stored=(${storedAuctionRev},${storedPresRev})`);
    this.name = "StaleAuctionPublicationError";
  }
}

/**
 * Publish an auction event to all server instances and local SSE clients.
 * When Redis is enabled, only pub/sub delivers to local clients (avoids duplicates).
 */
export async function publishAuctionEvent(
  tournamentId: number,
  event: Omit<AuctionEventEnvelope, "version" | "tournamentId" | "lastAuctionActivityAt"> & { type: string },
  options?: GuardedPublishOptions,
): Promise<AuctionEventEnvelope> {
  const result = await publishAuctionEventGuarded(tournamentId, event, options);
  if (result.published) {
    return result.envelope;
  }
  throw new StaleAuctionPublicationError(result.reason, result.storedAuctionRev, result.storedPresRev);
}

/** Replay events with version strictly greater than afterVersion (ascending). */
export async function getEventsAfter(
  tournamentId: number,
  afterVersion: number,
  options?: { includePrivate?: boolean },
): Promise<AuctionEventEnvelope[]> {
  const redis = getRedisCommandClient();
  let raw: string[] = [];

  if (redis) {
    try {
      raw = await redis.lrange(EVENTS_KEY(tournamentId), 0, EVENT_BUFFER_MAX - 1);
    } catch (err) {
      markRedisUnavailable(err, "getEventsAfter");
      raw = localBuffers.get(tournamentId) ?? [];
    }
  } else {
    raw = localBuffers.get(tournamentId) ?? [];
  }

  const events: AuctionEventEnvelope[] = [];
  for (const line of raw) {
    try {
      const parsed = JSON.parse(line) as AuctionEventEnvelope;
      if (parsed.version > afterVersion) {
        if (parsed.publicVisible === false && !options?.includePrivate) {
          continue;
        }
        if ("publicVisible" in parsed) {
          delete parsed.publicVisible;
        }
        events.push(parsed);
      }
    } catch {
      // skip corrupt buffer entries
    }
  }

  events.sort((a, b) => a.version - b.version);
  return events;
}

const cacheInvalidators = new Set<(event: AuctionEventEnvelope) => void>();

/** Register a callback to invalidate process-local auction caches on remote Pub/Sub events. */
export function registerAuctionCacheInvalidator(fn: (event: AuctionEventEnvelope) => void): void {
  cacheInvalidators.add(fn);
}

/** Subscribe to cross-instance auction events and fan out to local SSE clients. */
export async function startAuctionEventSubscriber(): Promise<void> {
  if (!isRedisEnabled()) return;

  const subscriber = getRedisSubscriberClient();
  if (!subscriber) return;

  try {
    await subscriber.psubscribe("auction:event:*");
  } catch (err) {
    markRedisUnavailable(err, "auction-event-psubscribe");
    return;
  }

  subscriber.on("pmessage", (_pattern, channel, message) => {
    if (typeof channel !== "string" || !channel.startsWith("auction:event:")) return;
    try {
      const event = JSON.parse(message) as AuctionEventEnvelope;
      for (const invalidator of cacheInvalidators) {
        try {
          invalidator(event);
        } catch (invErr) {
          logger.warn({ err: invErr, tournamentId: event.tournamentId }, "Auction cache invalidator failed");
        }
      }
      writeSseToLocalClients(event.tournamentId, event.version, event);
    } catch (err) {
      logger.warn({ err }, "Failed to process pub/sub auction event");
    }
  });

  logger.info("Auction event Redis subscriber started");
}


export function setLocalEventVersionForTests(tournamentId: number, version: number): void {
  localVersions.set(tournamentId, version);
}

export function resetLocalEventStateForTests(tournamentId?: number): void {
  if (tournamentId != null) {
    localVersions.delete(tournamentId);
    localPubMeta.delete(tournamentId);
    localBuffers.delete(tournamentId);
    localLastActivity.delete(tournamentId);
  } else {
    localVersions.clear();
    localPubMeta.clear();
    localBuffers.clear();
    localLastActivity.clear();
  }
}
