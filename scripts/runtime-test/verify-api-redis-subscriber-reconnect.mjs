import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "artifacts", "api-server", "package.json"));
const Redis = require("ioredis");
const url = process.env.REDIS_URL?.trim();
if (url !== "redis://localhost:6379") throw new Error("Refusing reconnect test outside local test Redis.");
const redis = new Redis(url, { connectTimeout: 3000, maxRetriesPerRequest: 1, retryStrategy: n => n > 3 ? null : n * 100 });
const localPsubs = async () => {
  const rows = String(await redis.call("CLIENT", "LIST")).split(/\r?\n/).filter(Boolean);
  return rows.map(line => Object.fromEntries(line.split(" ").map(kv => { const i = kv.indexOf("="); return [kv.slice(0, i), kv.slice(i + 1)]; })))
    .filter(x => x.cmd === "psubscribe" && (x.addr ?? "").startsWith("127.0.0.1:"));
};
try {
  await redis.ping();
  const before = await localPsubs();
  if (before.length !== 2 || before.some(x => Number(x.psub) < 1)) throw new Error(`Expected exactly 2 API auction subscribers; observed ${before.length}.`);
  const target = before[0];
  await redis.call("CLIENT", "KILL", "ID", target.id);
  let after = [];
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    await delay(250);
    after = await localPsubs();
    if (after.length === 2 && after.every(x => Number(x.psub) >= 1) && after.every(x => x.id !== target.id)) break;
  }
  if (after.length !== 2 || after.some(x => Number(x.psub) < 1) || after.some(x => x.id === target.id)) {
    throw new Error(`Auction subscriber did not resubscribe; active local API subscriber count=${after.length}.`);
  }
  console.log(JSON.stringify({ result: "PASS", timestamp: new Date().toISOString(), action: "one local API Pub/Sub connection killed by Redis CLIENT KILL", subscriberCountBefore: before.length, subscriberCountAfter: after.length, resubscribed: true, clientIds: "redacted" }, null, 2));
} finally { await redis.quit().catch(() => redis.disconnect()); }
