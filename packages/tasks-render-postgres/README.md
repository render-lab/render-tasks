# @render-lab/tasks-render-postgres

> ⚠️ **Experimental: proof of concept.** This package is part of the [Render Tasks](https://github.com/render-lab/render-tasks) POC and is published for testing only. It is not fully tested or production ready. Task names, inputs, outputs, and behavior can change or break in any release. Pin exact versions and expect breaking changes.

Durable [Render Postgres](https://render.com/docs/postgresql) tasks for
[Render Workflows](https://render.com/docs/workflows). A **first-party** pack
([ADR-0015](../../docs/adr/0015-render-first-party-primitive-packs.md)): it owns the
zero-config private-network connection to your Render Postgres, rather than being one driver
behind a generic capability.

```ts
import { query, upsert, migrate } from "@render-lab/tasks-render-postgres";
```

| Task                   | Input                                                   | Output                  |
| ---------------------- | ------------------------------------------------------- | ----------------------- |
| `postgres.query`       | `{ sql, params? }`                                      | `{ rows, rowCount }`    |
| `postgres.execute`     | `{ sql, params? }`                                      | `{ rowCount }`          |
| `postgres.upsert`      | `{ table, rows, conflictColumns, updateColumns? }`      | `{ rowCount }`          |
| `postgres.transaction` | `{ statements: [{ sql, params? }] }`                    | `{ rowCounts }`         |
| `postgres.migrate`     | `{ migrations: [{ name, sql }] }`                       | `{ applied: string[] }` |

- **`query`** runs a parameterized SELECT (values via `$1`, `$2`, …) and returns the rows.
- **`execute`** runs a parameterized write and returns only the affected row count.
- **`upsert`** builds one `INSERT … ON CONFLICT (…) DO UPDATE` from a batch of rows. Values
  are parameterized; the **table and column names are interpolated** — pass trusted
  identifiers, never user input. Idempotent, so it's safe under the durable retry.
- **`transaction`** runs statements in a single BEGIN/COMMIT; any error rolls the batch back.
- **`migrate`** applies named migrations at most once via a `_render_migrations` ledger, in
  one transaction with their ledger inserts — a crash/retry never double-applies. Re-running
  with the same input is a no-op.

## Install

```bash
pnpm add @render-lab/tasks-render-postgres @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The `pg` driver is a regular dependency, encapsulated
inside the default port.

## Environment contract

| Variable       | Required | Purpose |
| -------------- | -------- | ------- |
| `DATABASE_URL` | yes (at first use) | Postgres connection string. Render injects it for a linked Postgres, reachable over the private network. Read lazily on the first query. |
| `DATABASE_SSL` | no | TLS for EXTERNAL connection strings (e.g. a Postgres in another workspace): `true`/`require` = TLS with certificate verification, `no-verify` = TLS without chain verification. Unset for the private-network URL. Alternatively pass `?ssl=true` or `?sslmode=no-verify` in the URL itself. |

## Durability notes

The durable retry re-runs the **whole** task, so a non-idempotent single write
(`execute` of a plain `INSERT`) that partially succeeded before a crash could double-apply.
Prefer `upsert` / idempotent SQL, or group writes in `transaction` (one atomic attempt).
Timestamps come back as JS `Date`s and serialize to ISO strings across the task boundary.

## Extending & testing

Every task exports its raw `*Impl`, which depends on a `PostgresPort`. Tests inject a fake
port — no database, no network:

```ts
import { upsertImpl } from "@render-lab/tasks-render-postgres";

await upsertImpl(
  { table: "users", rows: [{ id: 1, name: "a" }], conflictColumns: ["id"] },
  { db: { query: async () => ({ rows: [], rowCount: 1 }), batch: async () => ({ rowCounts: [] }) } },
);
```

Run the tests with `pnpm -C packages/tasks-render-postgres test`.
