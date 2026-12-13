/**
 * Self-contained production/runtime migration runner.
 * Compiled by build.mjs to artifacts/api-server/dist/migrate.mjs.
 * Executes directly with Node.js without pnpm, tsx, or scripts/.
 */
import { loadAppEnv } from "@workspace/db/load-app-env";
import { runDirectMigrations } from "@workspace/db/migrator";

async function main() {
  const env = loadAppEnv();
  if (!env.loaded) {
    const hasDbUrl = Boolean(
      process.env.NEON_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim(),
    );
    if (!hasDbUrl) {
      console.error(
        `[migrate] Missing ${env.file} and no DATABASE_URL/NEON_DATABASE_URL in process environment (NODE_ENV=${env.nodeEnv}).`,
      );
      process.exit(1);
    }
    console.log(
      `[migrate] Using host-injected environment variables (NODE_ENV=${env.nodeEnv}).`,
    );
  } else {
    console.log(`[migrate] Loaded ${env.file} (${env.nodeEnv}).`);
  }

  try {
    const result = await runDirectMigrations({
      log: (msg) => console.log(msg),
    });

    console.log(
      `[migrate] Success. ${result.appliedCount} migration(s) applied, ${result.alreadyAppliedCount} previously recorded.`,
    );
  } catch (err) {
    console.error("[migrate] Fatal migration error:", {
      message: err instanceof Error ? err.message : String(err),
      code: (err as { code?: string })?.code,
    });
    process.exit(1);
  }
}

void main();
