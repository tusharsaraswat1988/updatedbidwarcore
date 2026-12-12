import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const testEnv = path.join(root, ".env.test.local");
const fs = await import("node:fs");
if (!process.env.DATABASE_URL && fs.existsSync(testEnv)) {
  for (const line of fs.readFileSync(testEnv, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i > 0) process.env[line.slice(0, i).trim()] = line.slice(i + 1);
  }
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing; import .env.test.local first.");
const target = new URL(url);
if (target.protocol !== "postgresql:" || target.hostname !== "127.0.0.1" || target.port !== "55432" || target.pathname !== "/bidwar_test") {
  throw new Error("Refusing fixture operation: only 127.0.0.1:55432/bidwar_test is allowed.");
}
const require = createRequire(path.join(root, "node_modules", ".pnpm", "pg@8.20.0", "node_modules", "pg", "package.json"));
export const { Client } = require("pg");
export const connectionString = url;
export const repoRoot = root;
