/**
 * Start API + auction-platform + owner-app + scoring-app + mobile-app together with shared root .env.
 * Scoring is on by default (auction-platform redirects badminton/scoring routes there).
 * Opt out with DEV_ENABLE_SCORING=0 or `pnpm dev -- --no-scoring`.
 * Automatically frees stale dev ports before starting.
 * Usage: pnpm dev   (from repository root)
 */
import { spawn, execSync } from "node:child_process";
import { loadRootEnv, repoRoot } from "./load-root-env.mjs";
import {
  getDevPorts,
  freePorts,
  waitForPortsFree,
  waitForApiHealth,
  resolveApiHealthTimeoutMs,
  getDevStackStatus,
  killChildTree,
} from "./dev-ports.mjs";

const { loaded, path: envPath, file } = loadRootEnv();
const { api: API_PORT, frontend: FRONTEND_PORT, ownerApp: OWNER_APP_PORT, scoringApp: SCORING_APP_PORT, mobileApp: MOBILE_APP_PORT, fanPlatform: FAN_PLATFORM_PORT } =
  getDevPorts();

const API_PORT_STR = String(API_PORT);
const FRONTEND_PORT_STR = String(FRONTEND_PORT);
const OWNER_APP_PORT_STR = String(OWNER_APP_PORT);
const SCORING_APP_PORT_STR = String(SCORING_APP_PORT);
const MOBILE_APP_PORT_STR = String(MOBILE_APP_PORT);
const FAN_PLATFORM_PORT_STR = String(FAN_PLATFORM_PORT);

/**
 * Scoring-app is required for badminton/cricket scoring URLs proxied via auction-platform.
 * Default on; opt out with --no-scoring or DEV_ENABLE_SCORING=0|false|off.
 */
function resolveEnableScoring() {
  if (process.argv.includes("--no-scoring")) return false;
  if (process.argv.includes("--scoring")) return true;
  const flag = process.env.DEV_ENABLE_SCORING?.trim();
  if (flag && /^(0|false|no|off)$/i.test(flag)) return false;
  if (flag && /^(1|true|yes|on)$/i.test(flag)) return true;
  return true;
}

const enableScoring = resolveEnableScoring();
const enableGateway = !process.argv.includes("--no-gateway");

/** Local dev public origin — always overrides production APP_* from .env so OAuth stays on localhost. */
function resolveDevPublicEnv(frontendPort) {
  const explicit = process.env.DEV_PUBLIC_ORIGIN?.trim()?.replace(/\/+$/, "");
  if (explicit) {
    let hostname;
    try {
      hostname = new URL(
        explicit.includes("://") ? explicit : `http://${explicit}`,
      ).host;
    } catch {
      hostname = `localhost:${frontendPort}`;
    }
    return {
      APP_URL: explicit.includes("://") ? explicit : `http://${explicit}`,
      APP_DOMAIN: hostname,
      APP_PUBLIC_SCHEME: explicit.startsWith("https://") ? "https" : "http",
    };
  }
  const origin = `http://localhost:${frontendPort}`;
  return {
    APP_URL: origin,
    APP_DOMAIN: `localhost:${frontendPort}`,
    APP_PUBLIC_SCHEME: "http",
  };
}

const devPublicEnv = resolveDevPublicEnv(FRONTEND_PORT);

function devEnv(overrides) {
  const ports = getDevPorts();
  return {
    ...process.env,
    NODE_ENV: "development",
    PLAYER_SPECS_V2_ENABLED:
      process.env.PLAYER_SPECS_V2_ENABLED?.trim() || "true",
    PLAYER_SPORT_PROFILES_ENABLED:
      process.env.PLAYER_SPORT_PROFILES_ENABLED?.trim() || "true",
    SERVE_STATIC: "false",
    ...devPublicEnv,
    ...Object.fromEntries(Object.entries(ports).map(([k, v]) => [k.toUpperCase() + "_PORT", String(v)])),
    API_PORT: API_PORT_STR,
    FRONTEND_PORT: FRONTEND_PORT_STR,
    OWNER_APP_PORT: OWNER_APP_PORT_STR,
    SCORING_APP_PORT: SCORING_APP_PORT_STR,
    MOBILE_APP_PORT: MOBILE_APP_PORT_STR,
    FAN_PLATFORM_PORT: FAN_PLATFORM_PORT_STR,
    GATEWAY_PORT: String(ports.gateway),
    API_DEV_PROXY_TARGET:
      process.env.API_DEV_PROXY_TARGET?.trim() ||
      `http://127.0.0.1:${API_PORT}`,
    OWNER_APP_DEV_PROXY_TARGET:
      process.env.OWNER_APP_DEV_PROXY_TARGET?.trim() ||
      `http://127.0.0.1:${OWNER_APP_PORT}`,
    SCORING_APP_DEV_PROXY_TARGET:
      process.env.SCORING_APP_DEV_PROXY_TARGET?.trim() ||
      `http://127.0.0.1:${SCORING_APP_PORT}`,
    MOBILE_APP_DEV_PROXY_TARGET:
      process.env.MOBILE_APP_DEV_PROXY_TARGET?.trim() ||
      `http://127.0.0.1:${MOBILE_APP_PORT}`,
    FAN_PLATFORM_DEV_PROXY_TARGET:
      process.env.FAN_PLATFORM_DEV_PROXY_TARGET?.trim() ||
      `http://127.0.0.1:${FAN_PLATFORM_PORT}`,
    ...overrides,
  };
}

const isWin = process.platform === "win32";
const forceStart = process.argv.includes("--force");
/** @type {import("node:child_process").ChildProcess[]} */
const children = [];
let shuttingDown = false;

function isCoreStackRunning(stack) {
  return Boolean(stack.api && stack.web && stack.owner);
}

function isFullStackRunning(stack) {
  return isCoreStackRunning(stack) && (!enableScoring || Boolean(stack.scoring)) && Boolean(stack.mobile);
}

function hasAnyDevProcess(stack) {
  return Boolean(
    stack.api || stack.web || stack.owner || stack.mobile || (enableScoring && stack.scoring),
  );
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of children) {
    killChildTree(c);
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

function run(label, command, args, env, { restartOnCrash = false, maxRestarts = 100 } = {}) {
  let restarts = 0;

  const start = () => {
    const child = spawn(command, args, {
      cwd: repoRoot,
      env,
      stdio: "inherit",
      shell: isWin,
    });
    child.on("exit", (code, signal) => {
      if (shuttingDown) return;
      if (signal) return;
      if (code !== 0 && code !== null) {
        if (restartOnCrash && restarts < maxRestarts) {
          restarts += 1;
          const hint =
            isWin && code === 3221226505
              ? " (Windows native crash — common with Node 24 + Vite; try Node 22 LTS if this repeats)"
              : "";
          console.warn(
            `\n[${label}] crashed with exit code ${code}${hint}. ` +
              `Auto-restarting in 2s (${restarts}/${maxRestarts})…\n`,
          );
          setTimeout(start, 2000);
          return;
        }
        console.error(`\n[${label}] exited with code ${code}\n`);
        shutdown(code);
      }
    });
    children.push(child);
    return child;
  };

  return start();
}

// Always free scoring port too so a leftover scoring-app from older runs does not linger.
const devPorts = [
  ...new Set([
    API_PORT,
    FRONTEND_PORT,
    OWNER_APP_PORT,
    SCORING_APP_PORT,
    MOBILE_APP_PORT,
    FAN_PLATFORM_PORT,
  ]),
];

console.log("\nBidWar — local development\n");
if (loaded) {
  console.log(`  Env:      ${envPath} (${file})`);
} else {
  console.warn(
    `  Env:      (no ${file} at ${envPath} — copy .env.example to .env)\n`,
  );
}
console.log(
  `  Scoring:   ${enableScoring ? "enabled" : "disabled (opted out — use --scoring or DEV_ENABLE_SCORING=1)"}`,
);

const devPortsConfig = { api: API_PORT, frontend: FRONTEND_PORT, ownerApp: OWNER_APP_PORT, scoringApp: SCORING_APP_PORT, mobileApp: MOBILE_APP_PORT };

let startServers = true;

if (!forceStart) {
  const stack = await getDevStackStatus(devPortsConfig);

  // Scoring disabled but still listening → treat as stale so freePorts stops it.
  const staleScoring = !enableScoring && Boolean(stack.scoring);

  if (isFullStackRunning(stack) && !staleScoring) {
    console.log(
      "\n  Dev servers are already running.\n" +
        `  API:       http://127.0.0.1:${API_PORT}/api/healthz\n` +
        `  Frontend:  http://127.0.0.1:${FRONTEND_PORT}/admin/login\n` +
        `  Owner app: http://127.0.0.1:${FRONTEND_PORT}/owner-app/join\n` +
        (enableScoring
          ? `  Scoring:   http://127.0.0.1:${FRONTEND_PORT}/scoring-app/\n`
          : "") +
        `  Mobile:    http://127.0.0.1:${FRONTEND_PORT}/mobile/\n` +
        "\n  Use `pnpm dev:restart` to restart, or `pnpm dev:stop` then `pnpm dev`.\n" +
        "  To force-kill existing processes: `pnpm dev -- --force`\n",
    );
    startServers = false;
    process.exitCode = 0;
  } else if (hasAnyDevProcess(stack) || staleScoring) {
    console.warn(
      "\n  Partial / stale dev stack detected — restarting services.\n" +
        `  API (${API_PORT}):           ${stack.api ? "running" : "NOT running"}\n` +
        `  Frontend (${FRONTEND_PORT}):      ${stack.web ? "running" : "NOT running"}\n` +
        `  Owner app (${OWNER_APP_PORT}):    ${stack.owner ? "running" : "NOT running"}\n` +
        (enableScoring
          ? `  Scoring app (${SCORING_APP_PORT}): ${stack.scoring ? "running" : "NOT running"}\n`
          : stack.scoring
            ? `  Scoring app (${SCORING_APP_PORT}): running (will be stopped — scoring disabled)\n`
            : "") +
        `  Mobile app (${MOBILE_APP_PORT}):   ${stack.mobile ? "running" : "NOT running"}\n`,
    );
    // Continue below — freePorts will stop orphaned processes and start fresh.
  }
}

if (startServers) {
  console.log("Checking dev ports…");
  const { freed } = freePorts(devPorts);
  if (freed.length > 0) {
    console.log("  Waiting for ports to release…");
    const ready = await waitForPortsFree(devPorts, 12000);
    if (!ready) {
      console.error(
        "\n  Could not free dev ports. Run `pnpm dev:stop` and try again.\n",
      );
      process.exit(1);
    }
    console.log("  Replaced processes that were using dev ports.");
  } else {
    console.log("  All dev ports are free.");
  }

  console.log(`\n  API:       http://127.0.0.1:${API_PORT}/api/healthz`);
  console.log(`  Frontend:  http://127.0.0.1:${FRONTEND_PORT}/admin/login`);
  console.log(
    `  Owner app: http://127.0.0.1:${FRONTEND_PORT}/owner-app/join`,
  );
  console.log(
    `             (direct) http://127.0.0.1:${OWNER_APP_PORT}/owner-app/`,
  );
  if (enableScoring) {
    console.log(
      `  Scoring:   http://127.0.0.1:${FRONTEND_PORT}/scoring-app/tournament/1/score`,
    );
    console.log(
      `             (direct) http://127.0.0.1:${SCORING_APP_PORT}/scoring-app/`,
    );
  }
  console.log(
    `  Mobile:    http://127.0.0.1:${FRONTEND_PORT}/mobile/`,
  );
  console.log(
    `             (direct) http://127.0.0.1:${MOBILE_APP_PORT}/mobile/`,
  );
  console.log(
    `  Fan:       http://127.0.0.1:${FRONTEND_PORT}/fan/`,
  );
  console.log(
    `             (direct) http://127.0.0.1:${FAN_PLATFORM_PORT}/fan/\n`,
  );

  console.log("Building API (one-time)…\n");
  try {
    execSync("pnpm --filter @workspace/api-server run build", {
      cwd: repoRoot,
      env: devEnv({ PORT: API_PORT_STR }),
      stdio: "inherit",
      shell: isWin,
    });
  } catch {
    shutdown(1);
  }

  // Re-free API port after build — a slow-starting API from a prior dev run can bind
  // during the build window and cause the health check to pass before this process listens.
  const apiRefree = freePorts([API_PORT], { verbose: false });
  if (apiRefree.freed.length > 0) {
    console.log("  Waiting for API port to release…");
    const apiPortReady = await waitForPortsFree([API_PORT], 12000);
    if (!apiPortReady) {
      console.error("\n  Could not free API port. Run `pnpm dev:stop` and try again.\n");
      process.exit(1);
    }
  }

  run(
    "api",
    "pnpm",
    ["--filter", "@workspace/api-server", "run", "start"],
    devEnv({ PORT: API_PORT_STR }),
    { restartOnCrash: true },
  );

  // Must exceed SCHEMA_BOOT_TIMEOUT_MS (90s default) — API binds PORT only after schema.
  const healthTimeoutMs = resolveApiHealthTimeoutMs();
  console.log(
    `Waiting for API health check (up to ${Math.round(healthTimeoutMs / 1000)}s)…`,
  );
  try {
    await waitForApiHealth(API_PORT, healthTimeoutMs);
    console.log("  API is ready.\n");
  } catch (err) {
    console.error(`\n  ${err instanceof Error ? err.message : err}\n`);
    console.error(
      "  Tip: schema boot alone may take up to 90s (Neon wake / heal).",
    );
    console.error(
      "  If Redis is slow, API should still listen after a short Redis fallback.\n",
    );
    shutdown(1);
  }

  run(
    "web",
    "pnpm",
    ["--filter", "@workspace/auction-platform", "run", "dev"],
    devEnv({ PORT: FRONTEND_PORT_STR, VITE_BASE_PATH: "/" }),
    { restartOnCrash: true },
  );

  run(
    "owner",
    "pnpm",
    ["--filter", "@workspace/owner-app", "run", "dev"],
    devEnv({ OWNER_APP_PORT: OWNER_APP_PORT_STR, PORT: OWNER_APP_PORT_STR, VITE_BASE_PATH: "/owner-app/" }),
    { restartOnCrash: true },
  );

  if (enableScoring) {
    run(
      "scoring",
      "pnpm",
      ["--filter", "@workspace/scoring-app", "run", "dev"],
      devEnv({ SCORING_APP_PORT: SCORING_APP_PORT_STR, PORT: SCORING_APP_PORT_STR, VITE_BASE_PATH: "/scoring-app/" }),
      { restartOnCrash: true },
    );
  }

  run(
    "mobile",
    "pnpm",
    ["--filter", "@workspace/mobile-app", "run", "dev"],
    devEnv({ MOBILE_APP_PORT: MOBILE_APP_PORT_STR, PORT: MOBILE_APP_PORT_STR, VITE_BASE_PATH: "/mobile/" }),
    { restartOnCrash: true },
  );

  run(
    "fan",
    "pnpm",
    ["--filter", "@workspace/fan-platform", "run", "dev"],
    devEnv({ FAN_PLATFORM_PORT: FAN_PLATFORM_PORT_STR, PORT: FAN_PLATFORM_PORT_STR, VITE_BASE_PATH: "/fan/" }),
    { restartOnCrash: true },
  );

  if (enableGateway) {
    run(
      "gateway",
      "node",
      ["artifacts/gateway/index.mjs"],
      devEnv({ PORT: String(devPortsConfig.gateway) }),
      { restartOnCrash: true },
    );
  }

  console.log("All dev processes started. Press Ctrl+C to stop.\n");
}
