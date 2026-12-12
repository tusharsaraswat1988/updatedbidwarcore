import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(repoRoot, "artifacts", "api-server", "package.json"));
const Redis = require("ioredis");
const urlValue = process.env.REDIS_URL?.trim();
if (!urlValue) throw new Error("REDIS_URL is disabled; import the test environment first.");
const endpoint = new URL(urlValue);
if (endpoint.protocol !== "redis:" || endpoint.hostname !== "localhost" || endpoint.port !== "6379" || endpoint.username || endpoint.password || !["", "/"].includes(endpoint.pathname)) {
  throw new Error("Refusing Redis verification: only unauthenticated redis://localhost:6379 is permitted.");
}

const redisOptions = {
  lazyConnect: false,
  connectTimeout: 3_000,
  maxRetriesPerRequest: 1,
  retryStrategy: (attempt) => attempt > 6 ? null : 250,
};
const publisherA = new Redis(urlValue, redisOptions);
const subscriberB = new Redis(urlValue, redisOptions);
const publisherB = new Redis(urlValue, redisOptions);
const subscriberA = new Redis(urlValue, redisOptions);
const clients = [publisherA, subscriberB, publisherB, subscriberA];

function receive(client, channel, expected) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for local test Pub/Sub message.")), 3_000);
    const handler = (receivedChannel, message) => {
      if (receivedChannel !== channel) return;
      clearTimeout(timer);
      client.off("message", handler);
      if (message !== expected) reject(new Error("Local test Pub/Sub payload did not match."));
      else resolve(message);
    };
    client.on("message", handler);
  });
}

try {
  await Promise.all(clients.map((client) => new Promise((resolve, reject) => {
    if (client.status === "ready") return resolve();
    const timer = setTimeout(() => reject(new Error("Local test Redis client did not become ready.")), 5_000);
    client.once("ready", () => { clearTimeout(timer); resolve(); });
    client.once("error", (error) => { clearTimeout(timer); reject(new Error(`Local test Redis connection failed: ${error.message}`)); });
  })));

  const pings = await Promise.all([publisherA.ping(), publisherB.ping()]);
  if (pings.some((value) => value !== "PONG")) throw new Error("Local test Redis PING failed.");
  const info = await publisherA.info("server");
  const version = info.match(/^redis_version:(.+)$/m)?.[1] ?? "unknown";

  const suffix = randomUUID();
  const aToB = `bidwar:test:redis-smoke:${suffix}:a-to-b`;
  const bToA = `bidwar:test:redis-smoke:${suffix}:b-to-a`;
  await Promise.all([subscriberB.subscribe(aToB), subscriberA.subscribe(bToA)]);
  const gotAtoB = receive(subscriberB, aToB, `probe-a-${suffix}`);
  const gotBtoA = receive(subscriberA, bToA, `probe-b-${suffix}`);
  const [countAtoB, countBtoA] = await Promise.all([
    publisherA.publish(aToB, `probe-a-${suffix}`),
    publisherB.publish(bToA, `probe-b-${suffix}`),
  ]);
  await Promise.all([gotAtoB, gotBtoA]);
  if (countAtoB !== 1 || countBtoA !== 1) throw new Error("Expected exactly one local test subscriber per Pub/Sub probe.");
  await Promise.all([subscriberB.unsubscribe(aToB), subscriberA.unsubscribe(bToA)]);

  console.log(JSON.stringify({
    result: "passed",
    endpoint: "localhost:6379 (loopback test instance)",
    credentials: "not configured",
    tls: false,
    ping: pings,
    serverVersion: version,
    pubsub: { aToB: "delivered", bToA: "delivered", subscriberCounts: [countAtoB, countBtoA], channels: "unique test-only channels; names omitted" },
  }, null, 2));
} finally {
  await Promise.all(clients.map((client) => client.quit().catch(() => client.disconnect())));
}
