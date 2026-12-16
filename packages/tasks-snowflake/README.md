# @render-lab/tasks-snowflake

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 9 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/snowflake/#verification)

**Before running these operations**

- `snowflake.execute`, `snowflake.executeMany`, `snowflake.insertRows`, `snowflake.query`, `snowflake.submitStatement` — SQL can modify data and consume warehouse credits. Use a restricted role and a test schema with a statement timeout.
<!-- verification:end -->

Durable [Snowflake SQL API v2](https://docs.snowflake.com/en/developer-guide/sql-api/index)
tasks for [Render Workflows](https://render.com/docs/workflows).

## What this pack does and why

The official Snowflake Node.js driver is connection-oriented: it holds a live
session and hides each statement's lifecycle behind a callback. That is a poor
fit for durable workflows, where every step must be an observable, replayable
unit. This pack instead talks to the **SQL API v2 over direct HTTP**
(`https://<account>.snowflakecomputing.com/api/v2/statements`), so each stage of
an asynchronous statement — **submit → status → results → cancel** — is its own
durably-retried task you can see, resume, and reason about.

The pack **never generates, refreshes, or persists tokens.** You supply a ready
credential (OAuth access token, key-pair JWT, or programmatic access token) and
tell the pack which kind it is. Every submission requires a **caller-generated
UUID `requestId`** and always sends `retry=true`, which is what makes a retried
submission safe: Snowflake deduplicates the resend against the original instead
of running the statement twice.

There is **no webhook subpath.** Asynchronous statements are driven by explicit
polling (`snowflake.awaitStatement`), not inbound callbacks.

## Install

```bash
pnpm add @render-lab/tasks-snowflake
# peer dependency, pinned exact:
pnpm add @renderinc/sdk
```

## Import

```ts
// Importing the package registers every snowflake.* task as a side effect.
import {
  query,
  submitStatement,
  awaitStatement,
  getStatementResults,
} from "@render-lab/tasks-snowflake";
```

## Tasks

| Task | Kind | Input | Output | Retry |
| --- | --- | --- | --- | --- |
| `snowflake.query` | sync read | `QueryInput` | `StatementResult` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.execute` | sync DML/DDL | `ExecuteInput` | `ExecuteResult` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.insertRows` | sync write | `InsertRowsInput` | `InsertRowsResult` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.executeMany` | sync multi | `ExecuteManyInput` | `ExecuteManyResult` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.submitStatement` | async submit | `SubmitStatementInput` | `StatementRef` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.getStatementStatus` | async status | `GetStatementStatusInput` | `StatementStatusResult` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.awaitStatement` | async poll | `AwaitStatementInput` | `StatementStatusResult` | `SNOWFLAKE_AWAIT_RETRY` |
| `snowflake.getStatementResults` | async read | `GetStatementResultsInput` | `StatementResult` | `SNOWFLAKE_REQUEST_RETRY` |
| `snowflake.cancelStatement` | async cancel | `CancelStatementInput` | `CancelStatementResult` | `SNOWFLAKE_REQUEST_RETRY` |

**Synchronous** tasks (`query`, `execute`, `insertRows`, `executeMany`) submit
with `async: false` and return once Snowflake completes within the statement
timeout. **Asynchronous** tasks are the explicit lifecycle for long-running work:
`submitStatement` returns a handle immediately, then you poll and read.

Every submission uses `SNOWFLAKE_REQUEST_RETRY` (retries on network / 429 / 5xx)
because the caller UUID plus `retry=true` makes resubmission idempotent. Status,
results, and cancel are naturally idempotent, so they share it. `awaitStatement`
uses the fixed-interval `SNOWFLAKE_AWAIT_RETRY` for poll-by-throwing.

## Why every cell stays a string

The SQL API returns every value as a `string | null`, and this pack keeps it
that way: `StatementResult.rows` is `(string | null)[][]`, never parsed back into
a JS `number`. Parsing would silently corrupt wide values — `9007199254740993`
exceeds `Number.MAX_SAFE_INTEGER`, and `123.4500` would lose its scale. Bind
values you send follow the same rule: numbers are stringified without a lossy
round trip.

## Result partitions and the 3.5 MB limit

`getStatementResults` returns exactly **one partition per call** (default
partition `0`) and never concatenates partitions. Each partition is capped at
`maxBytes`, defaulting to **3,500,000 bytes (~3.5 MB)**; a partition larger than
the cap fails with guidance to request a smaller partition rather than returning
an oversized payload. Iterate by calling `getStatementResults` once per
`partition` index reported in `StatementResult.partitions`.

## Lifecycle examples

### Synchronous query

```ts
import { randomUUID } from "node:crypto";
import { queryImpl } from "@render-lab/tasks-snowflake";

const result = await queryImpl({
  statement: "select id, amount from orders where region = ?",
  bindings: [{ type: "TEXT", value: "EU" }],
  requestId: randomUUID(),
  maxRows: 1_000,
});
// result.rows: (string | null)[][]
```

If a synchronous `query` exceeds the statement timeout, Snowflake answers 202
(a running handle with no rows). `query` rejects that and tells you to use the
asynchronous lifecycle below rather than silently returning nothing.

### Bulk insert

```ts
import { insertRowsImpl } from "@render-lab/tasks-snowflake";

const { insertedRows } = await insertRowsImpl({
  table: "SUPPORT_TICKETS",
  columns: ["TICKET_ID", "URGENT", "SCORE"],
  rows: [
    [42, true, "9007199254740993"],
    [43, false, "12"],
  ],
  requestId: randomUUID(),
});
```

Identifiers are double-quoted and every value is a positional bind, so wide
numeric and timestamp values stay exact and no caller data reaches SQL text.

### Multiple statements in one submission

```ts
import { executeManyImpl } from "@render-lab/tasks-snowflake";

const { statementHandles } = await executeManyImpl({
  statements: [
    "create temporary table stg like orders",
    "insert into stg select * from orders_raw",
    "merge into orders using stg on orders.id = stg.id ...",
  ],
  requestId: randomUUID(),
});
```

### Long-running async job: submit → await → read → (cancel)

```ts
import {
  submitStatementImpl,
  awaitStatementImpl,
  getStatementResultsImpl,
  cancelStatementImpl,
} from "@render-lab/tasks-snowflake";

const requestId = randomUUID();
const ref = await submitStatementImpl({
  statement: "call long_running_transform()",
  requestId,
  timeoutSeconds: 45,
});

// awaitStatement polls by throwing: it re-runs on the fixed interval while the
// statement is running, returns when it succeeds, and throws a terminal error
// for failed/canceled.
const status = await awaitStatementImpl({
  statementHandle: ref.statementHandle,
  requestId,
});

// Read one bounded partition at a time.
const page = await getStatementResultsImpl({
  statementHandle: ref.statementHandle,
  requestId,
  partition: 0,
});

// If you need to abandon the statement, cancel is convergent and replay-safe:
await cancelStatementImpl({ statementHandle: ref.statementHandle, requestId });
```

## Environment contract

Credentials are read **lazily on first use, never at import** (ADR-0007), so
importing the pack never requires a Snowflake secret; a missing required value
fails on the first task call.

| Variable | Required | Purpose |
| --- | --- | --- |
| `SNOWFLAKE_ACCOUNT_URL` | yes | Account base URL, e.g. `https://acme.snowflakecomputing.com` |
| `SNOWFLAKE_TOKEN` | yes | Caller-supplied bearer credential (sent as `Authorization: Bearer <token>`) |
| `SNOWFLAKE_TOKEN_TYPE` | no | One of `OAUTH` (default), `KEYPAIR_JWT`, `PROGRAMMATIC_ACCESS_TOKEN`; sets `X-Snowflake-Authorization-Token-Type` |
| `SNOWFLAKE_DATABASE` | no | Default database, overridable per task input |
| `SNOWFLAKE_SCHEMA` | no | Default schema, overridable per task input |
| `SNOWFLAKE_WAREHOUSE` | no | Default warehouse, overridable per task input |
| `SNOWFLAKE_ROLE` | no | Default role, overridable per task input |

## Testing

```bash
# Tier 1 — hermetic unit tests (no secrets, no network):
pnpm -C packages/tasks-snowflake test

# Build and type-check:
pnpm -C packages/tasks-snowflake build
pnpm -C packages/tasks-snowflake typecheck

# Tier 2 — opt-in live, read-only (needs RUN_LIVE=1 + real credentials):
RUN_LIVE=1 pnpm -C packages/tasks-snowflake test:live
```

The live suite submits
`select 9007199254740993::number(38,0), 123.4500::number(10,4), current_timestamp()`
with a fresh UUID and asserts every returned cell is a string or null. It never
runs DDL or DML.
