const COOKIE_NAME = "bidwar_auth"; // Existing cookie name from artifacts/api-server/src/lib/jwt.ts.
const port = Number(process.argv[2]);
if (![4100, 4101].includes(port)) throw new Error("Pass API test port 4100 or 4101.");
const db = new URL(process.env.DATABASE_URL ?? "");
if (db.hostname !== "127.0.0.1" || db.port !== "55432" || db.pathname !== "/bidwar_test") {
  throw new Error("Refusing diagnostics: isolated test PostgreSQL is not selected.");
}
if (process.env.REDIS_URL !== "redis://localhost:6379") {
  throw new Error("Refusing diagnostics: local test Redis is not selected.");
}
const password = process.env.ADMIN_PASSWORD?.trim();
if (!password) throw new Error("Test-only admin password is unavailable.");

const base = `http://127.0.0.1:${port}/api`;
const login = await fetch(`${base}/auth/admin/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ password }),
});
if (!login.ok) throw new Error(`Test admin authentication failed with HTTP ${login.status}.`);
const loginResult = await login.json();
if (loginResult?.adminLevel !== "master") {
  throw new Error(`Test admin authenticated as ${String(loginResult?.adminLevel ?? "unknown")}; master diagnostics are not authorized.`);
}
const setCookies = login.headers.getSetCookie?.() ?? [login.headers.get("set-cookie") ?? ""];
const cookieHeader = setCookies
  .map((cookie) => cookie.split(";")[0])
  .find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`) && cookie.slice(COOKIE_NAME.length + 1).length > 32);
if (!cookieHeader) throw new Error("Authenticated test admin cookie was not issued.");

const sessionResponse = await fetch(`${base}/auth/admin/me`, {
  headers: { cookie: cookieHeader },
});
const session = await sessionResponse.json();
if (session?.isAdmin !== true || session?.adminLevel !== "master") {
  throw new Error(`Test admin session check failed (isAdmin=${Boolean(session?.isAdmin)}, level=${String(session?.adminLevel ?? "none")}).`);
}

const response = await fetch(`${base}/auth/admin/diagnostics/startup`, {
  headers: { cookie: cookieHeader },
});
if (!response.ok) {
  const failure = await response.json().catch(() => ({}));
  throw new Error(`Authorized startup diagnostics returned HTTP ${response.status} (${String(failure?.error ?? "no detail")}).`);
}
const payload = await response.json();
const redis = payload?.redis;
if (!redis) throw new Error("Authorized diagnostics did not include Redis client status.");
const result = {
  apiPort: port,
  authenticatedDiagnostics: "passed",
  loginAdminLevel: loginResult.adminLevel,
  configured: redis.configured,
  status: redis.status,
  initAttempted: redis.initAttempted,
  commandClientStatus: redis.commandClientStatus,
  subscriberClientStatus: redis.subscriberClientStatus,
  ready: redis.configured === true
    && redis.status === "ready"
    && redis.initAttempted === true
    && redis.commandClientStatus === "ready"
    && redis.subscriberClientStatus === "ready",
};
console.log(JSON.stringify(result, null, 2));
if (!result.ready) process.exitCode = 1;
