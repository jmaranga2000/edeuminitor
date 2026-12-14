import "dotenv/config";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool, type PoolClient } from "pg";

const ADVISORY_LOCK_NAMESPACE = 41_927;
const ADVISORY_LOCK_ID = 1;

type MigrationRecord = {
  checksum: string;
};

function getDatabasePool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL must be set before running database migrations.");
  }

  const ssl = process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined;
  return new Pool({
    connectionString,
    ...(ssl ? { ssl } : {}),
    max: 1,
    application_name: "edumonitor-migration-runner",
  });
}

async function ensureMigrationLedger(client: PoolClient): Promise<void> {
  await client.query(
    "CREATE TABLE IF NOT EXISTS public.schema_migrations (" +
      "migration_name text PRIMARY KEY, " +
      "checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'), " +
      "applied_at timestamptz NOT NULL DEFAULT now()" +
      ")",
  );
}

async function runMigrations(): Promise<void> {
  const migrationsDirectory = resolve(process.cwd(), "database", "migrations");
  const names = (await readdir(migrationsDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();

  if (names.length === 0) {
    throw new Error("No migration files were found in database/migrations.");
  }

  const pool = getDatabasePool();
  const client = await pool.connect();
  let lockAcquired = false;

  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [ADVISORY_LOCK_NAMESPACE, ADVISORY_LOCK_ID]);
    lockAcquired = true;
    await ensureMigrationLedger(client);

    for (const migrationName of names) {
      const sql = await readFile(resolve(migrationsDirectory, migrationName), "utf8");
      const checksum = createHash("sha256").update(sql, "utf8").digest("hex");
      const applied = await client.query<MigrationRecord>(
        "SELECT checksum FROM public.schema_migrations WHERE migration_name = $1",
        [migrationName],
      );

      if (applied.rowCount) {
        if (applied.rows[0]?.checksum !== checksum) {
          throw new Error(
            "Applied migration " + migrationName + " has changed. Create a new numbered migration instead of editing it.",
          );
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO public.schema_migrations (migration_name, checksum) VALUES ($1, $2)",
          [migrationName, checksum],
        );
        await client.query("COMMIT");
        console.info("Applied " + migrationName);
      } catch (error: unknown) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    console.info("Database is up to date (" + names.length + " migration files checked).");
  } finally {
    if (lockAcquired) {
      await client
        .query("SELECT pg_advisory_unlock($1, $2)", [ADVISORY_LOCK_NAMESPACE, ADVISORY_LOCK_ID])
        .catch(() => undefined);
    }
    client.release();
    await pool.end();
  }
}

void runMigrations().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown migration failure.";
  console.error("Database migration failed: " + message);
  process.exitCode = 1;
});
