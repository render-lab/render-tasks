# pgvector operations in tasks-render-postgres

**Date:** 2026-08-03
**Status:** Approved for planning
**Scope:** `packages/tasks-render-postgres` — four new tasks (`postgres.setupVectorStore`, `postgres.upsertVectors`, `postgres.searchVectors`, `postgres.deleteVectors`), one shared identifier-validation helper, one ADR. No changes to existing tasks, the client port, or other packages.

## Problem

Render Managed Postgres ships pgvector, and "RAG on Render" is a story the platform already tells — but the first-party postgres pack offers nothing above raw `postgres.query`. Every workflow that wants a vector store hand-rolls the same things: the extension + table + ANN-index DDL (where index type, operator class, and dimensions are exactly what people get wrong on day one), vector-literal formatting, cosine-search SQL, and upsert plumbing. The shadow-content pipeline is a live example: its `RAG_SEARCH_SQL` and its stale, orphaned `documents` table both exist because there was no pack surface for this.

A planned `tasks-rag` capability pack (fetch → chunk → embed → sync) will need these primitives; they must live below it, in the postgres pack, so they are independently useful.

## Decision summary

| Decision | Choice |
| --- | --- |
| Placement | In `tasks-render-postgres` (first-party primitive, ADR-0015 territory), NOT a separate `tasks-pgvector` pack. Recorded as a new ADR. |
| Naming | Mirror `tasks-pinecone`: `upsertVectors`, `searchVectors`, `deleteVectors` — one portable mental model across vector stores. Setup is `setupVectorStore` (pgvector needs DDL where Pinecone has `provisionIndex`). |
| Schema | Opinionated canonical columns: `id text PK, content text, metadata jsonb, embedding vector(N), created_at timestamptz, updated_at timestamptz`. Only the **table name** is configurable. Column-name configurability is out of scope for v1. |
| Metric | Cosine only in v1 (`<=>`, `vector_cosine_ops`). Other metrics are a later, additive change. |
| Index | `hnsw` (default) \| `ivfflat` \| `none`, chosen at setup. |
| Identifier safety | Table names are validated against `^[a-zA-Z_][a-zA-Z0-9_]{0,62}$` and always double-quoted in generated SQL. Anything else throws before any query runs. |
| Model fingerprints | OUT of this pack. "Which embedding model produced these vectors" belongs to the future `tasks-rag` pack. This pack guarantees dimension mismatches fail loudly (pgvector already errors on wrong-dimension input; we surface that error untouched). |
| Port | Reuse the existing `PostgresPort` (`query` + `batch`) and `PG_RETRY`. No client changes. |

## Design

### Shared helper — `src/identifiers.ts` (not a task)

```ts
/** Validate and quote a SQL identifier. Throws on anything outside the allowlist. */
export function quoteIdent(name: string): string; // /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/ → `"name"`, else throw
```

Utility module like `retry.ts` — no `task()` call, exported for reuse and unit-tested directly. Every task below passes its `table` input through `quoteIdent` exactly once, before building SQL. Embeddings and all values are always bound parameters; identifiers are the only interpolation, and only via this helper.

Vector values cross the wire as text literals bound as parameters: `` `[${embedding.join(",")}]` `` with an explicit `::vector` cast in the SQL (same approach shadow-content uses in production today).

### A. `postgres.setupVectorStore` — `src/setupVectorStore.ts`

```ts
export interface SetupVectorStoreInput {
  table: string;
  /** Embedding dimensions, e.g. 1536. Required. */
  dimensions: number;          // integer, 1..16000 (pgvector's limit); else throw
  /** ANN index: "hnsw" (default) | "ivfflat" | "none". */
  index?: "hnsw" | "ivfflat" | "none";
}
export interface SetupVectorStoreResult {
  table: string;
  extensionReady: boolean;     // true always on success (created or already present)
  tableCreated: boolean;       // false when it already existed
  indexCreated: boolean;       // false when it already existed or index: "none"
}
```

Runs, via `db.query` (three statements, each idempotent — not a transaction, so a re-run after partial failure converges):

1. `CREATE EXTENSION IF NOT EXISTS vector;`
2. `CREATE TABLE IF NOT EXISTS "t" (id text PRIMARY KEY, content text, metadata jsonb, embedding vector(N) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());`
3. `CREATE INDEX IF NOT EXISTS "t_embedding_idx" ON "t" USING hnsw (embedding vector_cosine_ops);` (or `ivfflat (embedding vector_cosine_ops)`; skipped for `"none"`)

`tableCreated`/`indexCreated` are derived by checking `to_regclass` for the table/index name before creating. `dimensions` is validated as a positive integer and interpolated only after `Number.isInteger` narrowing (never from raw string input). The index name is derived from the validated table name, so it needs no separate validation beyond a length re-check (63-char cap after suffixing — on overflow, truncate the table part, never the suffix).

Failure note for the README: `CREATE EXTENSION` requires the connecting role to have sufficient privileges. On Render Managed Postgres the default user can create extensions on its own database; on a locked-down instance this task fails with Postgres's own permission error — we do not pre-check.

### B. `postgres.upsertVectors` — `src/upsertVectors.ts`

```ts
export interface VectorRowInput {
  id: string;
  content?: string | null;
  metadata?: Record<string, unknown> | null;
  embedding: number[];
}
export interface UpsertVectorsInput { table: string; rows: VectorRowInput[]; }
export interface UpsertVectorsResult { table: string; upserted: number; }
```

One `db.batch` transaction, one statement per row:

```sql
INSERT INTO "t" (id, content, metadata, embedding, updated_at)
VALUES ($1, $2, $3::jsonb, $4::vector, now())
ON CONFLICT (id) DO UPDATE SET
  content = EXCLUDED.content, metadata = EXCLUDED.metadata,
  embedding = EXCLUDED.embedding, updated_at = now();
```

Empty `rows` returns `{upserted: 0}` without touching the DB. Every row's embedding must be a non-empty `number[]` with only finite numbers — validated up front so one malformed row fails the task before the transaction opens, not halfway through. Dimension consistency is NOT pre-checked across rows; pgvector rejects wrong-dimension vectors and that error propagates (loud failure per the fingerprint decision).

### C. `postgres.searchVectors` — `src/searchVectors.ts`

```ts
export interface SearchVectorsInput {
  table: string;
  embedding: number[];
  /** Max rows, default 10, cap 1000. */
  limit?: number;
  /** Only rows with cosine distance <= maxDistance (i.e. similarity >= 1 - maxDistance). */
  maxDistance?: number;
  /** jsonb containment filter: metadata @> filter. */
  filter?: Record<string, unknown>;
}
export interface VectorSearchRow {
  id: string;
  content: string | null;
  metadata: Record<string, unknown> | null;
  /** Cosine similarity, 1 - distance, higher is better. */
  similarity: number;
}
export interface SearchVectorsResult { rows: VectorSearchRow[]; }
```

```sql
SELECT id, content, metadata, 1 - (embedding <=> $1::vector) AS similarity
FROM "t"
WHERE ($2::jsonb IS NULL OR metadata @> $2::jsonb)
  AND ($3::float8 IS NULL OR (embedding <=> $1::vector) <= $3)
ORDER BY embedding <=> $1::vector
LIMIT $4;
```

The `embedding` column is intentionally not returned (large, rarely wanted, and keeps the DTO lean); callers who need it can `postgres.query`.

### D. `postgres.deleteVectors` — `src/deleteVectors.ts`

```ts
export interface DeleteVectorsInput {
  table: string;
  /** Provide exactly one of ids | filter. */
  ids?: string[];
  filter?: Record<string, unknown>;
}
export interface DeleteVectorsResult { table: string; deleted: number; }
```

`ids` → `DELETE FROM "t" WHERE id = ANY($1)`; `filter` → `DELETE FROM "t" WHERE metadata @> $1::jsonb`. Providing both, neither, or an empty `ids`/`filter` object throws (an empty filter would match — and delete — every row; refusing is the safe default). There is deliberately no "delete all" affordance; that's `postgres.execute` with explicit SQL.

## Files

- Create: `packages/tasks-render-postgres/src/identifiers.ts` — `quoteIdent`.
- Create: `packages/tasks-render-postgres/src/setupVectorStore.ts`, `upsertVectors.ts`, `searchVectors.ts`, `deleteVectors.ts` — one task per file, each exporting `xImpl(input, deps = defaultDeps)` + the wrapped `task({name, retry: PG_RETRY})` per ADR-0004/0005.
- Modify: `packages/tasks-render-postgres/src/index.ts` — re-export all four (registration) + `quoteIdent`.
- Modify: `packages/tasks-render-postgres/README.md` — document the four tasks, the canonical schema, the cosine-only v1 scope, and the `CREATE EXTENSION` privilege note. Env contract unchanged (`DATABASE_URL`, `DATABASE_SSL`).
- Create: `docs/adr/0028-pgvector-ops-in-render-postgres-pack.md` — placement decision (rejected: separate `tasks-pgvector` pack — pgvector is a Postgres extension, not a vendor; a generic `tasks-vector` capability — people choose their vector store like a database, vendor/first-party packs each own their surface per ADR-0013) + naming symmetry with `tasks-pinecone` + fingerprint exclusion. Add row to `docs/adr/README.md` index.
- Modify: `docs/verification-tracker.md` — add rows for the four tasks (E2E unticked until proven live).
- Website catalog regenerates from source (`pnpm website:build`); no manual edits.

## Testing

**Tier 1 (hermetic, `*.test.ts`, fake `PostgresPort`):**
- `quoteIdent`: accepts `documents`, `my_table2`, `_x`; rejects `1abc`, `a-b`, `a.b`, `a"b`, `a b`, 64-char names, empty string.
- `setupVectorStore`: generated SQL for hnsw/ivfflat/none; `dimensions` validation (0, -1, 1.5, 20000 throw); created-vs-found flags from faked `to_regclass` results; index-name truncation at the 63-char cap.
- `upsertVectors`: batch statement shape + params (vector literal formatting, jsonb passthrough, null content/metadata); empty rows short-circuit; malformed embedding (`[]`, `[NaN]`, `[Infinity]`) throws before `batch` is called.
- `searchVectors`: param assembly for each optional (filter/maxDistance/limit default + cap); similarity passthrough from faked rows.
- `deleteVectors`: ids path, filter path, and the throw matrix (both/neither/empty).

**Tier 2 (live, `*.live.test.ts`, `RUN_LIVE=1` + real `DATABASE_URL`):** one end-to-end round trip — setup (hnsw, 4 dims) → upsert 3 rows → search finds nearest with expected similarity ordering → filtered search → delete by id → delete by filter → re-run setup is a no-op. Cleans up its table.

**Dogfood (separate follow-up, not this change):** shadow-content swaps `RAG_SEARCH_SQL` for `postgres.searchVectors`, and the future `content.refreshDocs` + `tasks-rag` build on `setupVectorStore`/`upsertVectors`.

## Risks

- **Identifier interpolation** is the one place SQL is assembled from input; it is confined to `quoteIdent` + the integer-narrowed `dimensions`. The test matrix covers the rejection cases.
- **IVFFlat on an empty table** builds a useless index (lists are computed from existing data). README notes: prefer hnsw (the default), or create the ivfflat index after bulk load.
- **HNSW availability** requires pgvector ≥ 0.5 (Render's managed instances ship newer). Older self-managed instances fail with Postgres's own error; not pre-checked.
- **Canonical-schema rigidity**: existing tables with different column names can't use these tasks. Accepted for v1; column configurability is an additive change if demand shows up.

## Out of scope

- Metrics other than cosine; index tuning parameters (`m`, `ef_construction`, `lists`).
- Column-name configurability.
- Embedding-model fingerprints and re-embed orchestration (`tasks-rag`).
- Chunking, fetching, embedding — the `tasks-rag` composition pack (separate spec).
- Query-side helpers beyond containment filtering (hybrid search, reranking).
- npm publishing (repo-wide POC status, ADR-0008).
