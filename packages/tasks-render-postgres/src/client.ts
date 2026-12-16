import { Pool, type PoolClient } from "pg";
import type { JsonRow, Statement } from "./types.js";

/**
 * The slice of Postgres the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is a `pg.Pool`. Every
 * method returns JSON-serializable data — never a raw `pg` result object.
 */
export interface PostgresPort {
  /** Required by migrate. The callback runs on one locked connection. */
  withMigrationLock?<T>(work: (db: PostgresPort) => Promise<T>): Promise<T>;
  /** Run one statement and return its rows + affected count. */
  query(sql: string, params?: unknown[]): Promise<{ rows: JsonRow[]; rowCount: number }>;
  /** Run statements in order inside a single transaction (BEGIN/COMMIT, ROLLBACK on error). */
  batch(statements: Statement[]): Promise<{ rowCounts: number[] }>;
}

export interface PostgresDeps {
  db: PostgresPort;
}

/**
 * Default Postgres port backed by a `pg.Pool`.
 *
 * The connection string is read lazily from `DATABASE_URL` on first use (never
 * at import) per ADR-0007 — Render injects it for a linked Postgres, reachable
 * over the private network. Vendor-side retries do not apply; a thrown error
 * lets the durable task retry fire (ADR-0005).
 */
/**
 * Map DATABASE_SSL to a `pg` ssl config. The private-network URL Render
 * injects needs no TLS (the default), but an EXTERNAL connection string —
 * e.g. reaching a Postgres in another workspace — requires it:
 * - "true" | "require" -> TLS with certificate verification
 * - "no-verify"        -> TLS without chain verification
 * - unset / anything else -> no TLS
 * Exported for tests.
 */
export function sslOptions(
  value: string | undefined,
): { ssl?: boolean | { rejectUnauthorized: false } } {
  if (value === "true" || value === "require") return { ssl: true };
  if (value === "no-verify") return { ssl: { rejectUnauthorized: false } };
  return {};
}

export function pgPort(opts: { env?: NodeJS.ProcessEnv; pool?: Pool } = {}): PostgresPort {
  const env = opts.env ?? process.env;
  let pool: Pool | undefined = opts.pool;

  const getPool = (): Pool => {
    if (!pool) {
      const connectionString = env.DATABASE_URL;
      if (!connectionString) {
        throw new Error(
          "DATABASE_URL is required for the render-postgres tasks " +
            "(postgres.query, execute, upsert, transaction, migrate). Render injects it " +
            "for a linked Postgres instance, reachable over the private network.",
        );
      }
      pool = new Pool({ connectionString, ...sslOptions(env.DATABASE_SSL) });
    }
    return pool;
  };

  async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async function batch(client: PoolClient, statements: Statement[]) {
    const rowCounts: number[] = [];
    for (const s of statements) {
      const res = await client.query(s.sql, s.params);
      rowCounts.push(res.rowCount ?? 0);
    }
    return { rowCounts };
  }

  async function queryOn(connection: Pool | PoolClient, sql: string, params?: unknown[]) {
    const res = await connection.query(sql, params);
    return { rows: res.rows as JsonRow[], rowCount: res.rowCount ?? 0 };
  }

  return {
    query: (sql, params) => queryOn(getPool(), sql, params),
    batch: (statements) => transaction((client) => batch(client, statements)),
    withMigrationLock: (work) => transaction(async (client) => {
      // The Python pack uses the same database-local key, including on first use.
      await client.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('render-lab'), hashtext('_render_migrations'))");
      return work({
        query: (sql, params) => queryOn(client, sql, params),
        batch: (statements) => batch(client, statements),
      });
    }),
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: PostgresDeps = { db: pgPort() };
