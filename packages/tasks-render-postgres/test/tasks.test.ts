import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { queryImpl } from "../src/query.js";
import { executeImpl } from "../src/execute.js";
import { upsertImpl } from "../src/upsert.js";
import { transactionImpl } from "../src/transaction.js";
import { migrateImpl } from "../src/migrate.js";
import { pgPort, type PostgresDeps, type PostgresPort } from "../src/client.js";

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<PostgresPort>): PostgresDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    db: {
      withMigrationLock: async (work) => work({ query: port.query!, batch: port.batch! }),
      query: port.query ?? (notCalled("query") as any),
      batch: port.batch ?? (notCalled("batch") as any),
    },
  };
}

describe("queryImpl", () => {
  it("passes sql/params to the port and returns rows + rowCount", async () => {
    const query = vi.fn(async () => ({ rows: [{ id: 1, name: "a" }], rowCount: 1 }));
    const res = await queryImpl(
      fakeCtx(),
      { sql: "SELECT * FROM t WHERE id = $1", params: [1] },
      fakeDeps({ query }),
    );
    expect(query).toHaveBeenCalledWith("SELECT * FROM t WHERE id = $1", [1]);
    expect(res).toEqual({ rows: [{ id: 1, name: "a" }], rowCount: 1 });
  });
});

describe("executeImpl", () => {
  it("returns only the affected row count", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 3 }));
    const res = await executeImpl(
      fakeCtx(),
      { sql: "DELETE FROM t WHERE flag = $1", params: [true] },
      fakeDeps({ query }),
    );
    expect(query).toHaveBeenCalledWith("DELETE FROM t WHERE flag = $1", [true]);
    expect(res).toEqual({ rowCount: 3 });
  });
});

describe("upsertImpl", () => {
  it("builds a parameterized INSERT … ON CONFLICT DO UPDATE", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 2 }));
    const res = await upsertImpl(
      fakeCtx(),
      {
        table: "users",
        rows: [
          { id: 1, name: "a" },
          { id: 2, name: "b" },
        ],
        conflictColumns: ["id"],
      },
      fakeDeps({ query }),
    );
    const [sql, values] = query.mock.calls[0]!;
    expect(sql).toBe(
      "INSERT INTO users (id, name) VALUES ($1, $2), ($3, $4) " +
        "ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name",
    );
    expect(values).toEqual([1, "a", 2, "b"]);
    expect(res).toEqual({ rowCount: 2 });
  });

  it("emits DO NOTHING when every column is a conflict column", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 1 }));
    await upsertImpl(
      fakeCtx(),
      { table: "tags", rows: [{ id: 1 }], conflictColumns: ["id"] },
      fakeDeps({ query }),
    );
    expect(query.mock.calls[0]![0]).toContain("ON CONFLICT (id) DO NOTHING");
  });

  it("no-ops on empty rows without touching the port", async () => {
    const res = await upsertImpl(
      fakeCtx(),
      { table: "users", rows: [], conflictColumns: ["id"] },
      fakeDeps({}),
    );
    expect(res).toEqual({ rowCount: 0 });
  });
});

describe("transactionImpl", () => {
  it("delegates the statements to the port batch and returns the row counts", async () => {
    const batch = vi.fn(async () => ({ rowCounts: [1, 1] }));
    const statements = [
      { sql: "INSERT INTO a DEFAULT VALUES" },
      { sql: "UPDATE b SET x = $1", params: [2] },
    ];
    const res = await transactionImpl(fakeCtx(), { statements }, fakeDeps({ batch }));
    expect(batch).toHaveBeenCalledWith(statements);
    expect(res).toEqual({ rowCounts: [1, 1] });
  });
});

describe("migrateImpl", () => {
  it("locks before creating or reading the ledger and rolls back on the same connection", async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql === "broken") throw new Error("bad migration");
        return { rows: [], rowCount: 0 };
      }),
      release: vi.fn(),
    };
    const db = pgPort({ pool: { connect: async () => client } as never });
    await expect(migrateImpl(fakeCtx(), {
      migrations: [{ name: "test", sql: "broken" }],
    }, { db })).rejects.toThrow("bad migration");
    expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN", "SET TRANSACTION ISOLATION LEVEL READ COMMITTED",
      "SELECT pg_advisory_xact_lock(hashtext('render-lab'), hashtext('_render_migrations'))",
      expect.stringMatching(/^CREATE TABLE/), "SELECT name FROM _render_migrations", "broken", "ROLLBACK",
    ]);
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("applies only pending migrations and records them atomically", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.startsWith("SELECT name")) return { rows: [{ name: "001_init" }], rowCount: 1 };
      return { rows: [], rowCount: 0 }; // CREATE TABLE IF NOT EXISTS
    });
    const batch = vi.fn(async () => ({ rowCounts: [0, 1] }));

    const res = await migrateImpl(
      fakeCtx(),
      {
        migrations: [
          { name: "001_init", sql: "CREATE TABLE a ()" },
          { name: "002_add_col", sql: "ALTER TABLE a ADD COLUMN x int" },
        ],
      },
      fakeDeps({ query, batch }),
    );

    expect(res).toEqual({ applied: ["002_add_col"] });
    const statements = batch.mock.calls[0]![0];
    expect(statements).toEqual([
      { sql: "ALTER TABLE a ADD COLUMN x int" },
      { sql: "INSERT INTO _render_migrations (name) VALUES ($1)", params: ["002_add_col"] },
    ]);
  });

  it("is a no-op when all migrations are already applied", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.startsWith("SELECT name")) return { rows: [{ name: "001_init" }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const batch = vi.fn();
    const res = await migrateImpl(
      fakeCtx(),
      { migrations: [{ name: "001_init", sql: "CREATE TABLE a ()" }] },
      fakeDeps({ query, batch: batch as any }),
    );
    expect(res).toEqual({ applied: [] });
    expect(batch).not.toHaveBeenCalled();
  });
});

describe("sslOptions", () => {
  it("maps DATABASE_SSL to pg ssl config", async () => {
    const { sslOptions } = await import("../src/client.js");
    expect(sslOptions(undefined)).toEqual({});
    expect(sslOptions("false")).toEqual({});
    expect(sslOptions("true")).toEqual({ ssl: true });
    expect(sslOptions("require")).toEqual({ ssl: true });
    expect(sslOptions("no-verify")).toEqual({ ssl: { rejectUnauthorized: false } });
  });
});
