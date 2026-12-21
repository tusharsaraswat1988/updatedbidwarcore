import Redis from "ioredis";
import { getRuntimeConfig } from "./runtime-env";
import { logger } from "./logger";

let commandClient: Redis | null = null;
let subscriberClient: Redis | null = null;
let initAttempted = false;
let redisUnavailable = false;
let warnedFallback = false;
let healthCheckTimer: ReturnType<typeof setTimeout> | null = null;
let shutdownRequested = false;
const reconnectHooks = new Set<() => void>();

/** Register a callback invoked when the Redis subscriber reconnects and resubscribes. */
export function registerRedisReconnectHook(fn: () => void): void {
  reconnectHooks.add(fn);
}

function areBothClientsReady(): boolean {
  return commandClient?.status === "ready" && subscriberClient?.status === "ready";
}

/** Bounded exponential reconnect backoff with jitter. */
const REDIS_CONNECT_TIMEOUT_MS = 5_000;
const REDIS_STARTUP_PING_TIMEOUT_MS = 8_000;

/** Shared Redis client for commands (lock, buffer, publish). */
function createClient(label: string): Redis {
  const { redisUrl } = getRuntimeConfig();
  if (!redisUrl) {
    throw new Error("REDIS_URL is not configured");
  }

  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    // Use bounded exponential backoff with jitter instead of the default strategy.
    retryStrategy: makeRetryStrategy(),
  });

  if (label === "command") {
    client.on("error", (err) => {
      redisUnavailable = true;
      if (!warnedFallback) {
        warnedFallback = true;
        logger.warn({ err, label }, "Redis command client unavailable — falling back to in-memory locks and SSE on this instance");
      } else {
        logger.warn({ err, label }, "Redis client error");
      }
    });

    client.on("ready", () => {
      if (areBothClientsReady()) {
        redisUnavailable = false;
        warnedFallback = false;
      }
      logger.info({ label }, "Redis command client ready");
    });

    client.on("reconnect", () => {
      logger.info({ label: "redis", client: "command" }, "Redis command client reconnected");
    });
  } else if (label === "subscriber") {
    client.on("error", (err) => {
      redisUnavailable = true;
      if (!warnedFallback) {
        warnedFallback = true;
        logger.warn({ err, label }, "Redis subscriber client unavailable — falling back to in-memory locks and SSE on this instance");
      } else {
        logger.warn({ err, label }, "Redis client error");
      }
    });

    client.on("ready", () => {
      if (areBothClientsReady()) {
        redisUnavailable = false;
        warnedFallback = false;
      }
      logger.info({ label }, "Redis subscriber client ready");
    });

    client.on("reconnect", () => {
      logger.info({ label: "redis", client: "subscriber" }, "Redis subscriber client reconnected — attempting pattern resubscription");
      attemptSubscriberResubscription(client)
        .then(() => {
          for (const hook of reconnectHooks) {
            try { hook(); } catch {}
          }
        })
        .catch(() => {
          // Transient failure — will be retried on next health check cycle
        });
    });
  }

  return client;
}

/** Try to resubscribe the subscriber client to auction:event:* patterns. Idempotent. */
async function attemptSubscriberResubscription(subscriber: Redis): Promise<void> {
  try {
    // unsubscribing first ensures idempotency if already subscribed
    await subscriber.psubscribe("auction:event:*");
    logger.info({ label: "redis" }, "Subscriber resubscribed to auction:event:* patterns");
  } catch (err) {
    logger.warn({ err, label: "redis" }, "Failed to resubscribe subscriber to auction:event:* patterns");
    throw err;
  }
}

const REDIS_RECOVERY_BASE_MS = 200;
const REDIS_RECOVERY_MAX_MS = 10_000;
const REDIS_HEALTH_CHECK_INTERVAL_MS = 10_000;

function makeRetryStrategy() {
  let consecutiveFailures = 0;
  return function retryStrategy(times: number) {
    // Use bounded exponential backoff with jitter, never return null to stop retries entirely
    const base = Math.min(REDIS_RECOVERY_BASE_MS * Math.pow(2, times), REDIS_RECOVERY_MAX_MS);
    const jitter = base * 0.25 * (Math.random() * 2 - 1); // ±25% jitter
    const delay = Math.max(1, base + jitter);
    consecutiveFailures++;
    return delay;
  };
}

/** Gracefully stop health checks and reconnect background tasks. */
export function shutdownRedisMonitor(): void {
  shutdownRequested = true;
  if (healthCheckTimer !== null) {
    clearTimeout(healthCheckTimer);
    healthCheckTimer = null;
  }
}

/** Periodic health check that resets redisUnavailable when Redis is truly reachable. */
function startRedisHealthCheck(commandClient: Redis | null, subscriberClient: Redis | null): void {
  if (shutdownRequested) return;

  function performHealthCheck(): void {
    if (shutdownRequested) return;

    let allReady = true;
    let anyError = false;

    // Check command client
    if (commandClient) {
      try {
        const cmdStatus = commandClient.status;
        if (cmdStatus !== "ready") allReady = false;
      } catch {
        allReady = false;
        anyError = true;
      }
    } else {
      allReady = false;
    }

    // Check subscriber client
    if (subscriberClient) {
      try {
        const subStatus = subscriberClient.status;
        if (subStatus !== "ready") allReady = false;
      } catch {
        allReady = false;
        anyError = true;
      }
    } else {
      allReady = false;
    }

    if (allReady && redisUnavailable) {
      // Both clients are truly ready — reset the unavailable flag
      redisUnavailable = false;
      warnedFallback = false;
      logger.info({ label: "redis" }, "Redis recovered via health check — resuming distributed locks and SSE pub/sub");
    } else if (anyError) {
      // At least one client has an error — ensure flag is set if not already
      if (!redisUnavailable) {
        redisUnavailable = true;
        warnedFallback = true;
        logger.warn({ label: "redis" }, "Redis health check detected error — falling back to in-memory locks and SSE on this instance");
      }
    }

    // Schedule next health check, respecting shutdown
    if (!shutdownRequested) {
      healthCheckTimer = setTimeout(performHealthCheck, REDIS_HEALTH_CHECK_INTERVAL_MS);
    }
  }

  performHealthCheck(); // run first check immediately and schedule subsequent checks
}

/** Fail fast on hung Redis ops so scoring / SSE never wait forever. */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** True when REDIS_URL is configured and clients are available. */
export function isRedisEnabled(): boolean {
  return !!getRuntimeConfig().redisUrl;
}

/** Shared Redis client for commands (lock, buffer, publish). */
export function getRedisCommandClient(): Redis | null {
  if (!isRedisEnabled() || redisUnavailable) return null;
  if (!commandClient) {
    commandClient = createClient("command");
    // Start health check once both command and subscriber clients are available
    if (subscriberClient && !healthCheckStarted) {
      startRedisHealthCheck(commandClient, subscriberClient);
      healthCheckStarted = true;
    }
  }
  return commandClient;
}

/** Dedicated subscriber client (Redis requires separate connection for SUBSCRIBE). */
export function getRedisSubscriberClient(): Redis | null {
  if (!isRedisEnabled() || redisUnavailable) return null;
  if (!subscriberClient) {
    subscriberClient = createClient("subscriber");
    // Start health check once both command and subscriber clients are available
    if (commandClient && !healthCheckStarted) {
      startRedisHealthCheck(commandClient, subscriberClient);
      healthCheckStarted = true;
    }
  }
  return subscriberClient;
}

/** Flag to prevent double-starting the health check. */
let healthCheckStarted = false;

/** Connect subscriber on startup; safe to call when Redis is disabled unless BIDWAR_REQUIRE_REDIS=true. */
export async function initRedisClients(): Promise<void> {
  if (initAttempted) return;
  initAttempted = true;
  const requireRedis = process.env.BIDWAR_REQUIRE_REDIS === "true";
  if (!isRedisEnabled()) {
    if (requireRedis) {
      throw new Error("REDIS_URL is required when BIDWAR_REQUIRE_REDIS=true");
    }
    logger.info("Redis not configured — using in-memory fallbacks for locks and SSE");
    return;
  }
  const command = getRedisCommandClient();
  const subscriber = getRedisSubscriberClient();
  try {
    await withTimeout(
      Promise.all([command?.ping(), subscriber?.ping()]),
      REDIS_STARTUP_PING_TIMEOUT_MS,
      `Redis startup ping timed out after ${REDIS_STARTUP_PING_TIMEOUT_MS}ms`,
    );
    logger.info("Redis configured for distributed locks and SSE pub/sub");
  } catch (err) {
    redisUnavailable = true;
    warnedFallback = true;
    if (requireRedis) {
      logger.error({ err }, "Redis startup check failed while BIDWAR_REQUIRE_REDIS=true — aborting startup");
      throw err;
    }
    logger.warn({ err }, "Redis startup check failed — falling back to in-memory locks and SSE on this instance");
  }
}

export function markRedisUnavailable(err: unknown, context: string): void {
  redisUnavailable = true;
  if (!warnedFallback) {
    warnedFallback = true;
  }
  logger.warn({ err, context }, "Redis operation failed — falling back to in-memory locks and SSE on this instance");
}

/** Read-only Redis status for diagnostics (no ping; uses existing in-memory flags). */
export function getRedisDiagnosticsStatus(): {
  configured: boolean;
  status: "disabled" | "ready" | "unavailable" | "unknown";
  initAttempted: boolean;
  commandClientStatus: string | null;
  subscriberClientStatus: string | null;
} {
  let configured = false;
  try {
    configured = isRedisEnabled();
  } catch {
    configured = Boolean(process.env.REDIS_URL?.trim());
  }

  if (!configured) {
    return {
      configured: false,
      status: "disabled",
      initAttempted,
      commandClientStatus: null,
      subscriberClientStatus: null,
    };
  }

  if (redisUnavailable) {
    return {
      configured: true,
      status: "unavailable",
      initAttempted,
      commandClientStatus: commandClient?.status ?? null,
      subscriberClientStatus: subscriberClient?.status ?? null,
    };
  }

  const commandClientStatus = commandClient?.status ?? null;
  const subscriberClientStatus = subscriberClient?.status ?? null;
  const status =
    commandClientStatus === "ready" || subscriberClientStatus === "ready"
      ? "ready"
      : "unknown";

  return {
    configured: true,
    status,
    initAttempted,
    commandClientStatus,
    subscriberClientStatus,
  };
}
