import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(repoRoot, "node_modules", ".pnpm", "pg@8.20.0", "node_modules", "pg", "package.json"));
const { Client } = require("pg");
const connectionString = process.env.DATABASE_URL;

if (!connectionString) throw new Error("Import scripts/runtime-test/Import-TestEnvironment.ps1 first.");
const target = new URL(connectionString);
if (target.hostname !== "127.0.0.1" || target.port !== "55432" || target.pathname !== "/bidwar_test") {
  throw new Error("Refusing DB verification: target is not localhost:55432/bidwar_test.");
}

const left = new Client({ connectionString });
const right = new Client({ connectionString });
let leftInTransaction = false;
let rightInTransaction = false;

try {
  await Promise.all([left.connect(), right.connect()]);
  const identity = await left.query(`
    SELECT current_database() AS database,
           current_user AS role,
           inet_server_addr() AS server_address,
           inet_server_port() AS server_port,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser,
           (SELECT count(*) FROM drizzle.__drizzle_migrations) AS applied_migrations,
           (SELECT count(*) FROM information_schema.tables
              WHERE table_schema = 'public' AND table_name = 'bid_idempotency_keys') AS idempotency_table_count,
           (SELECT count(*) FROM pg_stat_activity
              WHERE datname = current_database() AND usename = current_user
                AND client_addr = inet_server_addr() AND pid <> pg_backend_pid()) AS peer_connections
  `);
  const db = identity.rows[0];
  if (db.database !== "bidwar_test" || db.role !== "bidwar_test_app" || db.is_superuser) {
    throw new Error("Test database identity/role verification failed.");
  }
  if (Number(db.applied_migrations) !== 48 || Number(db.idempotency_table_count) !== 1) {
    throw new Error("Expected 48 migrations and the bid idempotency table.");
  }

  const uniqueKey = await left.query(`
    SELECT indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'bid_idempotency_keys'
       AND indexname = 'uq_bid_idempotency_key'
  `);
  if (!uniqueKey.rowCount || !uniqueKey.rows[0].indexdef.includes("UNIQUE")) {
    throw new Error("Database-backed bid idempotency unique index is missing.");
  }

  const tournamentId = 999999;
  await left.query("BEGIN");
  leftInTransaction = true;
  await left.query("SELECT pg_advisory_xact_lock_shared($1, $2)", [1001, tournamentId]);
  await right.query("BEGIN");
  rightInTransaction = true;
  const shared = await right.query(
    "SELECT pg_try_advisory_xact_lock_shared($1, $2) AS acquired",
    [1001, tournamentId],
  );
  if (shared.rows[0].acquired !== true) throw new Error("Cross-session shared PostgreSQL lock check failed.");
  await right.query("ROLLBACK");
  rightInTransaction = false;
  await left.query("COMMIT");
  leftInTransaction = false;

  await left.query("BEGIN");
  leftInTransaction = true;
  await left.query("SELECT pg_advisory_xact_lock($1, $2)", [1001, tournamentId]);
  await right.query("BEGIN");
  rightInTransaction = true;
  const blocked = await right.query(
    "SELECT pg_try_advisory_xact_lock_shared($1, $2) AS acquired",
    [1001, tournamentId],
  );
  if (blocked.rows[0].acquired !== false) throw new Error("Exclusive PostgreSQL lock did not block a shared lock.");
  await right.query("ROLLBACK");
  rightInTransaction = false;
  await left.query("COMMIT");
  leftInTransaction = false;

  await right.query("BEGIN");
  rightInTransaction = true;
  const released = await right.query(
    "SELECT pg_try_advisory_xact_lock_shared($1, $2) AS acquired",
    [1001, tournamentId],
  );
  if (released.rows[0].acquired !== true) throw new Error("PostgreSQL lock was not released on commit.");
  await right.query("ROLLBACK");
  rightInTransaction = false;

  console.log(JSON.stringify({
    result: "passed",
    database: db.database,
    role: db.role,
    serverAddress: db.server_address,
    serverPort: db.server_port,
    superuser: db.is_superuser,
    appliedMigrations: Number(db.applied_migrations),
    idempotencyUniqueIndex: uniqueKey.rows[0].indexdef,
    otherAppConnections: Number(db.peer_connections),
    postgresAdvisoryLockSmoke: "shared coexistence, exclusive blocking, and transaction release passed",
  }, null, 2));
} finally {
  if (leftInTransaction) await left.query("ROLLBACK").catch(() => {});
  if (rightInTransaction) await right.query("ROLLBACK").catch(() => {});
  await Promise.all([left.end(), right.end()]);
}
