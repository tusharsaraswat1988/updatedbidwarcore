import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  runVersionedMigrations,
  MigrationLockTimeoutError,
  MIGRATION_ADVISORY_LOCK_KEY_1,
  MIGRATION_ADVISORY_LOCK_KEY_2,
} from "../../../../lib/db/src/migrator";
import { resolveDirectDatabaseUrl } from "../../../../lib/db/src/database-url";

function makeTempMigrationsDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bidwar-mig-test-"));
  for (const [name, sql] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), sql, "utf8");
  }
  return dir;
}

describe("Phase 2 — Production Migration Pipeline, Advisory Locking & Fail-Closed Boot", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("acquires advisory lock, applies new migration in transaction, skips already-applied, and releases lock", async () => {
    const dir = makeTempMigrationsDir({
      "0001_init.sql": "CREATE TABLE IF NOT EXISTS t1 (id int);",
      "0002_next.sql": "ALTER TABLE t1 ADD COLUMN IF NOT EXISTS name text;",
    });
    tempDirs.push(dir);

    const executedSql: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        if (sql.includes("pg_try_advisory_lock")) return { rows: [{ acquired: true }] };
        if (sql.includes("FROM drizzle.__drizzle_migrations")) {
          return { rows: [{ hash: "0001_init.sql" }] };
        }
        if (sql.includes("FROM __drizzle_migrations")) {
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as any;

    const result = await runVersionedMigrations(client, {
      migrationsDir: dir,
      requireMigrationsDir: true,
      log: () => {},
    });

    expect(result.alreadyAppliedCount).toBe(1);
    expect(result.appliedFiles).toContain("0002_next.sql");
    expect(result.appliedFiles).not.toContain("0001_init.sql");

    expect(executedSql[0]).toContain("pg_try_advisory_lock");
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("pg_try_advisory_lock"),
      [MIGRATION_ADVISORY_LOCK_KEY_1, MIGRATION_ADVISORY_LOCK_KEY_2],
    );
    expect(executedSql.some((s) => s.includes("ALTER TABLE t1"))).toBe(true);
    expect(executedSql.some((s) => s.includes("CREATE TABLE IF NOT EXISTS t1"))).toBe(false);
    expect(executedSql[executedSql.length - 1]).toContain("pg_advisory_unlock");
  });

  it("rolls back failed SQL migration and still releases advisory lock in finally", async () => {
    const dir = makeTempMigrationsDir({
      "0001_bad.sql": "CREATE UNIQUE INDEX bad_idx ON missing_table(col);",
    });
    tempDirs.push(dir);

    const executedSql: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        if (sql.includes("pg_try_advisory_lock")) return { rows: [{ acquired: true }] };
        if (sql.includes("FROM drizzle.__drizzle_migrations") || sql.includes("FROM __drizzle_migrations")) {
          return { rows: [] };
        }
        if (sql.includes("CREATE UNIQUE INDEX bad_idx")) {
          throw new Error("duplicate key value violates unique constraint");
        }
        return { rows: [] };
      }),
    } as any;

    await expect(
      runVersionedMigrations(client, { migrationsDir: dir, requireMigrationsDir: true, log: () => {} }),
    ).rejects.toThrow("Migration failed on 0001_bad.sql");

    expect(executedSql).toContain("ROLLBACK");
    expect(executedSql[executedSql.length - 1]).toContain("pg_advisory_unlock");
  });

  it("times out with MigrationLockTimeoutError when another instance holds the advisory lock", async () => {
    const dir = makeTempMigrationsDir({
      "0001_init.sql": "SELECT 1;",
    });
    tempDirs.push(dir);

    const executedSql: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        if (sql.includes("pg_try_advisory_lock")) return { rows: [{ acquired: false }] };
        return { rows: [] };
      }),
    } as any;

    await expect(
      runVersionedMigrations(client, {
        migrationsDir: dir,
        requireMigrationsDir: true,
        lockTimeoutMs: 60,
        lockPollIntervalMs: 15,
        log: () => {},
      }),
    ).rejects.toBeInstanceOf(MigrationLockTimeoutError);

    // Must never execute ledger DDL or migration SQL without owning the lock
    expect(executedSql.every((s) => s.includes("pg_try_advisory_lock"))).toBe(true);
  });

  it("concurrent migration attempts serialize when lock is released by first runner", async () => {
    const dir = makeTempMigrationsDir({
      "0001_init.sql": "SELECT 1;",
    });
    tempDirs.push(dir);

    let lockHeld = false;
    let appliedCount = 0;

    const makeClient = () =>
      ({
        query: vi.fn(async (sql: string) => {
          if (sql.includes("pg_try_advisory_lock")) {
            if (!lockHeld) {
              lockHeld = true;
              return { rows: [{ acquired: true }] };
            }
            return { rows: [{ acquired: false }] };
          }
          if (sql.includes("pg_advisory_unlock")) {
            lockHeld = false;
            return { rows: [] };
          }
          if (sql.includes("FROM drizzle.__drizzle_migrations")) {
            return { rows: appliedCount > 0 ? [{ hash: "0001_init.sql" }] : [] };
          }
          if (sql.includes("FROM __drizzle_migrations")) {
            return { rows: [] };
          }
          if (sql === "SELECT 1;") {
            await new Promise((r) => setTimeout(r, 40));
            appliedCount++;
          }
          return { rows: [] };
        }),
      }) as any;

    const [r1, r2] = await Promise.all([
      runVersionedMigrations(makeClient(), {
        migrationsDir: dir,
        requireMigrationsDir: true,
        lockTimeoutMs: 500,
        lockPollIntervalMs: 15,
        log: () => {},
      }),
      runVersionedMigrations(makeClient(), {
        migrationsDir: dir,
        requireMigrationsDir: true,
        lockTimeoutMs: 500,
        lockPollIntervalMs: 15,
        log: () => {},
      }),
    ]);

    expect(r1.appliedFiles.includes("0001_init.sql") !== r2.appliedFiles.includes("0001_init.sql")).toBe(true);
    expect(r1.alreadyAppliedCount + r2.alreadyAppliedCount).toBe(1);
  });

  it("throws explicit error when migrations directory is missing and requireMigrationsDir is true", async () => {
    const client = { query: vi.fn() } as any;
    await expect(
      runVersionedMigrations(client, {
        migrationsDir: path.join(os.tmpdir(), "nonexistent-bidwar-migrations-dir"),
        requireMigrationsDir: true,
        log: () => {},
      }),
    ).rejects.toThrow("Migrations directory not found");
  });

  it("throws explicit error when DATABASE_URL and NEON_DATABASE_URL are missing", () => {
    const prevDb = process.env.DATABASE_URL;
    const prevNeon = process.env.NEON_DATABASE_URL;
    const prevDirect = process.env.DIRECT_DATABASE_URL;
    const prevUnpooled = process.env.DATABASE_URL_UNPOOLED;
    try {
      delete process.env.DATABASE_URL;
      delete process.env.NEON_DATABASE_URL;
      delete process.env.DIRECT_DATABASE_URL;
      delete process.env.DATABASE_URL_UNPOOLED;
      expect(() => resolveDirectDatabaseUrl()).toThrow("Database connection string required");
    } finally {
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
      if (prevNeon !== undefined) process.env.NEON_DATABASE_URL = prevNeon;
      if (prevDirect !== undefined) process.env.DIRECT_DATABASE_URL = prevDirect;
      if (prevUnpooled !== undefined) process.env.DATABASE_URL_UNPOOLED = prevUnpooled;
    }
  });

  it("ensure-schema.ts fails closed in production when migrations throw (never swallows migErr)", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../../../../lib/db/src/ensure-schema.ts"),
      "utf8",
    );
    expect(src).toContain('if (environment === "production" || !autoHeal)');
    expect(src).toContain("throw migErr;");

    const indexSrc = fs.readFileSync(
      path.resolve(__dirname, "../index.ts"),
      "utf8",
    );
    expect(indexSrc).toContain("await ensureCoreSchema(pool);");
    // Ensure ensureCoreSchema runs strictly before app.listen
    expect(indexSrc.indexOf("await ensureCoreSchema(pool);")).toBeLessThan(
      indexSrc.indexOf("app.listen("),
    );
  });

  it("separates additive 0050 schema from 0051 duplicate-checked unique index without auto-deleting records", () => {
    const sql50 = fs.readFileSync(
      path.resolve(__dirname, "../../../../lib/db/migrations/0050_player_identity_ownership_pin_reports.sql"),
      "utf8",
    );
    const sql51 = fs.readFileSync(
      path.resolve(__dirname, "../../../../lib/db/migrations/0051_members_verified_mobile_unique_index.sql"),
      "utf8",
    );

    expect(sql50).not.toContain("CREATE UNIQUE INDEX IF NOT EXISTS uq_members_verified_mobile");
    expect(sql50).toContain("player_identity_reports");
    expect(sql50).toContain("ownership_status");
    expect(sql50).toContain("failed_attempts");

    expect(sql51).toContain("uq_members_verified_mobile");
    expect(sql51).toContain("RAISE EXCEPTION");
    expect(sql51).toContain("ERRCODE = '23505'");
    expect(sql51.toUpperCase()).not.toMatch(/\b(DELETE|TRUNCATE|UPDATE)\b/);
  });

  it("railway.json invokes compiled dist/migrate.mjs compatible with Dockerfile runtime image", () => {
    const railwayJson = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "../../../../railway.json"), "utf8"),
    );
    expect(railwayJson.deploy.preDeployCommand).toBe("node artifacts/api-server/dist/migrate.mjs");
    expect(railwayJson.deploy.startCommand).toBe("node --enable-source-maps artifacts/api-server/dist/index.mjs");
  });
});
