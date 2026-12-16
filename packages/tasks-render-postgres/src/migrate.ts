import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps, type PostgresPort } from "./client.js";
import { PG_RETRY } from "./retry.js";
import type { MigrateInput, MigrateResult, Statement } from "./types.js";

/** Table that records which named migrations have been applied. */
const MIGRATIONS_TABLE = "_render_migrations";

/**
 * Raw implementation of postgres.migrate — apply named migrations at most once.
 *
 * Ensures a `_render_migrations` ledger exists, skips already-applied names, and
 * applies the pending ones with their ledger inserts in a single transaction —
 * so a crash/retry never double-applies and never records a migration that
 * didn't run. Idempotent by design: re-running with the same input is a no-op.
 */
export async function migrateImpl(
  ctx: TaskContext,
  input: MigrateInput,
  deps: PostgresDeps = defaultDeps,
): Promise<MigrateResult> {
  if (!deps.db.withMigrationLock) throw new Error("postgres.migrate requires withMigrationLock");
  return deps.db.withMigrationLock((db) => applyPending(db, input));
}

async function applyPending(db: PostgresPort, input: MigrateInput): Promise<MigrateResult> {
  await db.query(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} ` +
      `(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
  );

  const { rows } = await db.query(`SELECT name FROM ${MIGRATIONS_TABLE}`);
  const applied = new Set(rows.map((r) => String(r.name)));
  const pending = input.migrations.filter((m) => !applied.has(m.name));
  if (pending.length === 0) return { applied: [] };

  const statements: Statement[] = [];
  for (const m of pending) {
    statements.push({ sql: m.sql });
    statements.push({
      sql: `INSERT INTO ${MIGRATIONS_TABLE} (name) VALUES ($1)`,
      params: [m.name],
    });
  }
  await db.batch(statements);

  return { applied: pending.map((m) => m.name) };
}

/** Apply named, idempotent schema migrations. */
export const migrate = task({ name: "postgres.migrate", retry: PG_RETRY }, migrateImpl);
