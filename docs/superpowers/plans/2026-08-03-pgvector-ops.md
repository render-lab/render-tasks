# pgvector Ops in tasks-render-postgres — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four vector-store tasks on Render Managed Postgres — `postgres.setupVectorStore`, `postgres.upsertVectors`, `postgres.searchVectors`, `postgres.deleteVectors` — plus the `quoteIdent` SQL-identifier helper.

**Architecture:** Spec: `docs/superpowers/specs/2026-08-03-pgvector-ops-design.md` (read it for the why; this plan encodes the how). Everything reuses the existing `PostgresPort` (`query`+`batch`), `PG_RETRY`, and package conventions. Identifier interpolation is confined to `quoteIdent`; embeddings travel as parameter-bound `[a,b,c]` text literals with `::vector` casts; canonical schema, cosine-only, table name is the only configurable identifier.

**Tech Stack:** TypeScript ESM, vitest (Tier 1 hermetic w/ fake `PostgresPort`; Tier 2 live gated on `RUN_LIVE`), `pg` (already a dep), `@renderinc/sdk` task wrapper.

## Global Constraints

- Work in the worktree `/Users/raph/Documents/dev/render-lab/render-tasks-pgvector` (branch `feat/pgvector-impl`). Never touch the sibling checkouts.
- `@renderinc/sdk` stays a peerDependency pinned `0.6.0`; `pg` stays the only vendor dep (no new deps).
- One task per file; each exports the raw `*Impl(input, deps = defaultDeps)` AND the wrapped `task({name, retry: PG_RETRY}, impl)`; registered names exactly `postgres.setupVectorStore`, `postgres.upsertVectors`, `postgres.searchVectors`, `postgres.deleteVectors`; re-exported from `src/index.ts` (else they never register).
- DTOs live in `src/types.ts` (package convention — the spec sketches them inline per task; types.ts is where they go).
- Only JSON DTOs cross task boundaries. Tier-1 tests hermetic (fake port injected via `fakeDeps`, extended in `test/tasks.test.ts`'s existing style or a new sibling test file — see per-task Files).
- Identifier safety: table names pass through `quoteIdent` exactly once; `dimensions` interpolated only after `Number.isInteger` narrowing; everything else is a bound parameter.
- Commits: logical chunks, conventional messages (`feat(tasks-render-postgres): ...`), NO Co-Authored-By trailer.

---

### Task 1: `quoteIdent` + `vectorLiteral` helpers (`src/identifiers.ts`)

**Files:**
- Create: `packages/tasks-render-postgres/src/identifiers.ts`
- Create: `packages/tasks-render-postgres/test/identifiers.test.ts`

**Interfaces (Tasks 2–5 consume these exact signatures):**
- `quoteIdent(name: string): string` — validates against `/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/`, returns `"name"` (double-quoted), throws otherwise.
- `vectorLiteral(embedding: number[]): string` — validates non-empty array of finite numbers, returns `[a,b,c]` text form, throws otherwise.

- [ ] **Step 1: Write the failing tests** — `test/identifiers.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { quoteIdent, vectorLiteral } from "../src/identifiers.js";

describe("quoteIdent", () => {
  it("quotes valid identifiers", () => {
    expect(quoteIdent("documents")).toBe('"documents"');
    expect(quoteIdent("my_table2")).toBe('"my_table2"');
    expect(quoteIdent("_x")).toBe('"_x"');
    expect(quoteIdent("a".repeat(63))).toBe(`"${"a".repeat(63)}"`);
  });
  it.each(["1abc", "a-b", "a.b", 'a"b', "a b", "a".repeat(64), ""])(
    "rejects %j",
    (bad) => {
      expect(() => quoteIdent(bad)).toThrow(/identifier/i);
    },
  );
});

describe("vectorLiteral", () => {
  it("formats a finite vector", () => {
    expect(vectorLiteral([0.1, -2, 3])).toBe("[0.1,-2,3]");
  });
  it.each([[[]], [[NaN]], [[Infinity]], [[1, -Infinity]]])(
    "rejects %j",
    (bad) => {
      expect(() => vectorLiteral(bad as number[])).toThrow(/embedding/i);
    },
  );
});
```

- [ ] **Step 2: Run to verify failure** — `pnpm -C packages/tasks-render-postgres test identifiers` → FAIL (module missing).

- [ ] **Step 3: Implement** — `src/identifiers.ts`:

```ts
// Shared SQL-assembly helpers (utility module like retry.ts — no task() here).
// Identifier interpolation is the ONE place SQL is built from input; it is
// confined to quoteIdent. Vector values are parameter-bound text literals with
// an explicit ::vector cast — this module only formats/validates them.

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

/** Validate and double-quote a SQL identifier. Throws on anything outside the allowlist. */
export function quoteIdent(name: string): string {
  if (!IDENT_RE.test(name)) {
    throw new Error(
      `Invalid SQL identifier "${name}": must match ${IDENT_RE} ` +
        "(letters, digits, underscore; not starting with a digit; max 63 chars).",
    );
  }
  return `"${name}"`;
}

/** Format an embedding as a pgvector text literal ("[1,2,3]"). Throws on empty or non-finite input. */
export function vectorLiteral(embedding: number[]): string {
  if (!Array.isArray(embedding) || embedding.length === 0 || !embedding.every(Number.isFinite)) {
    throw new Error("embedding must be a non-empty array of finite numbers");
  }
  return `[${embedding.join(",")}]`;
}
```

- [ ] **Step 4: Run to verify pass** — `pnpm -C packages/tasks-render-postgres test && pnpm -C packages/tasks-render-postgres typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat(tasks-render-postgres): quoteIdent + vectorLiteral SQL-assembly helpers`

---

### Task 2: `postgres.setupVectorStore`

**Files:**
- Create: `packages/tasks-render-postgres/src/setupVectorStore.ts`
- Modify: `packages/tasks-render-postgres/src/types.ts`
- Create: `packages/tasks-render-postgres/test/setupVectorStore.test.ts` (copy the `fakeDeps` helper from `test/tasks.test.ts`)

**Interfaces:**
- Consumes: `quoteIdent` (Task 1); `PostgresDeps`/`defaultDeps` (client.ts); `PG_RETRY`.
- Produces (types.ts):

```ts
export interface SetupVectorStoreInput {
  /** Table to create (only configurable identifier; canonical columns otherwise). */
  table: string;
  /** Embedding dimensions, e.g. 1536. Integer 1..16000. */
  dimensions: number;
  /** ANN index: "hnsw" (default) | "ivfflat" | "none". Cosine ops only in v1. */
  index?: "hnsw" | "ivfflat" | "none";
}

export interface SetupVectorStoreResult {
  table: string;
  /** True on success — extension created or already present. */
  extensionReady: boolean;
  /** False when the table already existed. */
  tableCreated: boolean;
  /** False when it already existed or index: "none". */
  indexCreated: boolean;
}
```

- [ ] **Step 1: Write the failing tests** — `test/setupVectorStore.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { setupVectorStoreImpl } from "../src/setupVectorStore.js";
import type { PostgresDeps, PostgresPort } from "../src/client.js";

function fakeDeps(port: Partial<PostgresPort>): PostgresDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    db: {
      query: port.query ?? (notCalled("query") as any),
      batch: port.batch ?? (notCalled("batch") as any),
    },
  };
}

/** Fake that answers to_regclass probes (null = absent) and records DDL. */
function ddlFake(existing: { table?: boolean; index?: boolean }) {
  const sqls: string[] = [];
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    sqls.push(sql);
    if (sql.includes("to_regclass")) {
      const probe = String(params?.[0] ?? "");
      const isIndex = probe.includes("_embedding_idx");
      const present = isIndex ? existing.index : existing.table;
      return { rows: [{ r: present ? probe : null }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  return { query, sqls };
}

describe("setupVectorStoreImpl", () => {
  it("creates extension, table, and hnsw index by default", async () => {
    const { query, sqls } = ddlFake({});
    const res = await setupVectorStoreImpl(
      { table: "docs", dimensions: 4 },
      fakeDeps({ query }),
    );
    expect(sqls.some((s) => s.includes("CREATE EXTENSION IF NOT EXISTS vector"))).toBe(true);
    expect(sqls.some((s) => s.includes('CREATE TABLE IF NOT EXISTS "docs"') && s.includes("vector(4) NOT NULL"))).toBe(true);
    expect(sqls.some((s) => s.includes('CREATE INDEX IF NOT EXISTS "docs_embedding_idx"') && s.includes("USING hnsw (embedding vector_cosine_ops)"))).toBe(true);
    expect(res).toEqual({ table: "docs", extensionReady: true, tableCreated: true, indexCreated: true });
  });

  it("uses ivfflat when asked and skips the index for none", async () => {
    const a = ddlFake({});
    await setupVectorStoreImpl({ table: "t", dimensions: 3, index: "ivfflat" }, fakeDeps({ query: a.query }));
    expect(a.sqls.some((s) => s.includes("USING ivfflat (embedding vector_cosine_ops)"))).toBe(true);

    const b = ddlFake({});
    const res = await setupVectorStoreImpl({ table: "t", dimensions: 3, index: "none" }, fakeDeps({ query: b.query }));
    expect(b.sqls.some((s) => s.includes("CREATE INDEX"))).toBe(false);
    expect(res.indexCreated).toBe(false);
  });

  it("reports found-not-created flags", async () => {
    const { query } = ddlFake({ table: true, index: true });
    const res = await setupVectorStoreImpl({ table: "t", dimensions: 3 }, fakeDeps({ query }));
    expect(res.tableCreated).toBe(false);
    expect(res.indexCreated).toBe(false);
  });

  it.each([0, -1, 1.5, 20000, NaN])("rejects dimensions %p before any query", async (d) => {
    const query = vi.fn();
    await expect(
      setupVectorStoreImpl({ table: "t", dimensions: d as number }, fakeDeps({ query })),
    ).rejects.toThrow(/dimensions/);
    expect(query).not.toHaveBeenCalled();
  });

  it("truncates the index name to the 63-char cap, keeping the suffix", async () => {
    const table = "x".repeat(60);
    const { sqls, query } = ddlFake({});
    await setupVectorStoreImpl({ table, dimensions: 3 }, fakeDeps({ query }));
    const idx = sqls.find((s) => s.includes("CREATE INDEX"))!;
    const m = idx.match(/CREATE INDEX IF NOT EXISTS "([^"]+)"/)!;
    expect(m[1]!.length).toBeLessThanOrEqual(63);
    expect(m[1]!.endsWith("_embedding_idx")).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify failure** — `pnpm -C packages/tasks-render-postgres test setupVectorStore` → FAIL.

- [ ] **Step 3: Implement** — add the two interfaces above to `types.ts`, then `src/setupVectorStore.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { SetupVectorStoreInput, SetupVectorStoreResult } from "./types.js";

const INDEX_SUFFIX = "_embedding_idx";

/**
 * Raw implementation of postgres.setupVectorStore — idempotent pgvector DDL:
 * extension, canonical table (id/content/metadata/embedding/timestamps), and a
 * cosine ANN index. Three separate statements (not a transaction) so a re-run
 * after partial failure converges. CREATE EXTENSION needs role privileges; on a
 * locked-down instance Postgres's own permission error propagates untouched.
 */
export async function setupVectorStoreImpl(
  input: SetupVectorStoreInput,
  deps: PostgresDeps = defaultDeps,
): Promise<SetupVectorStoreResult> {
  const table = quoteIdent(input.table);
  const dims = input.dimensions;
  if (!Number.isInteger(dims) || dims < 1 || dims > 16000) {
    throw new Error(
      `dimensions must be an integer between 1 and 16000 (pgvector's limit), got ${dims}`,
    );
  }
  const index = input.index ?? "hnsw";
  // Derived from the validated table name; re-check only the 63-char cap
  // (truncate the table part, never the suffix).
  const indexName = quoteIdent(
    input.table.slice(0, 63 - INDEX_SUFFIX.length) + INDEX_SUFFIX,
  );

  const exists = async (quoted: string): Promise<boolean> => {
    const { rows } = await deps.db.query("SELECT to_regclass($1) AS r", [quoted]);
    return rows[0]?.r != null;
  };

  await deps.db.query("CREATE EXTENSION IF NOT EXISTS vector");

  const tableExisted = await exists(table);
  await deps.db.query(
    `CREATE TABLE IF NOT EXISTS ${table} (` +
      "id text PRIMARY KEY, content text, metadata jsonb, " +
      `embedding vector(${dims}) NOT NULL, ` +
      "created_at timestamptz NOT NULL DEFAULT now(), " +
      "updated_at timestamptz NOT NULL DEFAULT now())",
  );

  let indexCreated = false;
  if (index !== "none") {
    const indexExisted = await exists(indexName);
    await deps.db.query(
      `CREATE INDEX IF NOT EXISTS ${indexName} ON ${table} ` +
        `USING ${index} (embedding vector_cosine_ops)`,
    );
    indexCreated = !indexExisted;
  }

  return {
    table: input.table,
    extensionReady: true,
    tableCreated: !tableExisted,
    indexCreated,
  };
}

/** Idempotent pgvector setup: extension + canonical table + cosine ANN index. */
export const setupVectorStore = task(
  { name: "postgres.setupVectorStore", retry: PG_RETRY },
  setupVectorStoreImpl,
);
```

- [ ] **Step 4: Run to verify pass** — package test + typecheck → PASS.
- [ ] **Step 5: Commit** — `feat(tasks-render-postgres): postgres.setupVectorStore — idempotent pgvector DDL`

---

### Task 3: `postgres.upsertVectors`

**Files:**
- Create: `packages/tasks-render-postgres/src/upsertVectors.ts`
- Modify: `packages/tasks-render-postgres/src/types.ts`
- Create: `packages/tasks-render-postgres/test/upsertVectors.test.ts` (own `fakeDeps` copy)

**Interfaces:**
- Consumes: `quoteIdent`, `vectorLiteral` (Task 1).
- Produces (types.ts):

```ts
export interface VectorRowInput {
  id: string;
  content?: string | null;
  metadata?: Record<string, unknown> | null;
  embedding: number[];
}

export interface UpsertVectorsInput {
  table: string;
  rows: VectorRowInput[];
}

export interface UpsertVectorsResult {
  table: string;
  upserted: number;
}
```

- [ ] **Step 1: Write the failing tests**:

```ts
import { describe, expect, it, vi } from "vitest";
import { upsertVectorsImpl } from "../src/upsertVectors.js";
// + the same fakeDeps helper as in setupVectorStore.test.ts

describe("upsertVectorsImpl", () => {
  it("runs one upsert statement per row in a single batch", async () => {
    const batch = vi.fn(async (stmts: { sql: string; params?: unknown[] }[]) => ({
      rowCounts: stmts.map(() => 1),
    }));
    const res = await upsertVectorsImpl(
      {
        table: "docs",
        rows: [
          { id: "a", content: "hello", metadata: { k: 1 }, embedding: [1, 2] },
          { id: "b", embedding: [3, 4] },
        ],
      },
      fakeDeps({ batch }),
    );
    expect(batch).toHaveBeenCalledOnce();
    const stmts = batch.mock.calls[0]![0];
    expect(stmts).toHaveLength(2);
    expect(stmts[0]!.sql).toContain('INSERT INTO "docs"');
    expect(stmts[0]!.sql).toContain("ON CONFLICT (id) DO UPDATE");
    expect(stmts[0]!.params).toEqual(["a", "hello", { k: 1 }, "[1,2]"]);
    expect(stmts[1]!.params).toEqual(["b", null, null, "[3,4]"]);
    expect(res).toEqual({ table: "docs", upserted: 2 });
  });

  it("returns 0 without touching the DB for empty rows", async () => {
    const batch = vi.fn();
    const res = await upsertVectorsImpl({ table: "docs", rows: [] }, fakeDeps({ batch }));
    expect(res).toEqual({ table: "docs", upserted: 0 });
    expect(batch).not.toHaveBeenCalled();
  });

  it.each([[[]], [[NaN]], [[Infinity]]])(
    "rejects a malformed embedding %j before the batch opens",
    async (bad) => {
      const batch = vi.fn();
      await expect(
        upsertVectorsImpl(
          { table: "docs", rows: [{ id: "a", embedding: [1] }, { id: "b", embedding: bad as number[] }] },
          fakeDeps({ batch }),
        ),
      ).rejects.toThrow(/embedding/);
      expect(batch).not.toHaveBeenCalled();
    },
  );
});
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** — `src/upsertVectors.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent, vectorLiteral } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { UpsertVectorsInput, UpsertVectorsResult } from "./types.js";

/**
 * Raw implementation of postgres.upsertVectors — one transaction, one upsert
 * per row. Embeddings are validated up front so a malformed row fails before
 * the transaction opens. Dimension consistency is NOT pre-checked; pgvector
 * rejects wrong-dimension vectors and that error propagates loudly.
 */
export async function upsertVectorsImpl(
  input: UpsertVectorsInput,
  deps: PostgresDeps = defaultDeps,
): Promise<UpsertVectorsResult> {
  const table = quoteIdent(input.table);
  if (input.rows.length === 0) return { table: input.table, upserted: 0 };

  // Validate every row before any statement is built (fail before the transaction).
  const literals = input.rows.map((r) => vectorLiteral(r.embedding));

  const sql =
    `INSERT INTO ${table} (id, content, metadata, embedding, updated_at) ` +
    "VALUES ($1, $2, $3::jsonb, $4::vector, now()) " +
    "ON CONFLICT (id) DO UPDATE SET " +
    "content = EXCLUDED.content, metadata = EXCLUDED.metadata, " +
    "embedding = EXCLUDED.embedding, updated_at = now()";

  const statements = input.rows.map((r, i) => ({
    sql,
    params: [r.id, r.content ?? null, r.metadata ?? null, literals[i]!],
  }));

  const { rowCounts } = await deps.db.batch(statements);
  return { table: input.table, upserted: rowCounts.reduce((a, b) => a + b, 0) };
}

/** Transactional vector upsert into the canonical schema. */
export const upsertVectors = task(
  { name: "postgres.upsertVectors", retry: PG_RETRY },
  upsertVectorsImpl,
);
```

- [ ] **Step 4: Run to verify pass** (test + typecheck).
- [ ] **Step 5: Commit** — `feat(tasks-render-postgres): postgres.upsertVectors — transactional batch upsert`

---

### Task 4: `postgres.searchVectors`

**Files:**
- Create: `packages/tasks-render-postgres/src/searchVectors.ts`
- Modify: `packages/tasks-render-postgres/src/types.ts`
- Create: `packages/tasks-render-postgres/test/searchVectors.test.ts` (own `fakeDeps` copy)

**Interfaces:**
- Consumes: `quoteIdent`, `vectorLiteral`.
- Produces (types.ts):

```ts
export interface SearchVectorsInput {
  table: string;
  embedding: number[];
  /** Max rows, default 10, cap 1000. */
  limit?: number;
  /** Only rows with cosine distance <= maxDistance (similarity >= 1 - maxDistance). */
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

export interface SearchVectorsResult {
  rows: VectorSearchRow[];
}
```

- [ ] **Step 1: Write the failing tests**:

```ts
import { describe, expect, it, vi } from "vitest";
import { searchVectorsImpl } from "../src/searchVectors.js";
// + fakeDeps helper

const hit = { id: "a", content: "c", metadata: { k: 1 }, similarity: 0.93 };

describe("searchVectorsImpl", () => {
  it("assembles params with defaults (no filter, no maxDistance, limit 10)", async () => {
    const query = vi.fn(async () => ({ rows: [hit], rowCount: 1 }));
    const res = await searchVectorsImpl(
      { table: "docs", embedding: [1, 2] },
      fakeDeps({ query }),
    );
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('FROM "docs"');
    expect(sql).toContain("embedding <=> $1::vector");
    expect(params).toEqual(["[1,2]", null, null, 10]);
    expect(res.rows).toEqual([hit]);
  });

  it("passes filter and maxDistance and caps limit at 1000", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    await searchVectorsImpl(
      { table: "docs", embedding: [1], filter: { lang: "fr" }, maxDistance: 0.3, limit: 5000 },
      fakeDeps({ query }),
    );
    const [, params] = query.mock.calls[0]!;
    expect(params).toEqual(["[1]", { lang: "fr" }, 0.3, 1000]);
  });

  it("rejects a malformed embedding before querying", async () => {
    const query = vi.fn();
    await expect(
      searchVectorsImpl({ table: "docs", embedding: [] }, fakeDeps({ query })),
    ).rejects.toThrow(/embedding/);
    expect(query).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** — `src/searchVectors.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent, vectorLiteral } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { SearchVectorsInput, SearchVectorsResult, VectorSearchRow } from "./types.js";

/**
 * Raw implementation of postgres.searchVectors — cosine nearest-neighbor search
 * over the canonical schema. The embedding column itself is intentionally not
 * returned (large, rarely wanted); use postgres.query when you need it.
 */
export async function searchVectorsImpl(
  input: SearchVectorsInput,
  deps: PostgresDeps = defaultDeps,
): Promise<SearchVectorsResult> {
  const table = quoteIdent(input.table);
  const literal = vectorLiteral(input.embedding);
  const limit = Math.min(Math.max(Math.floor(input.limit ?? 10), 1), 1000);

  const sql =
    "SELECT id, content, metadata, 1 - (embedding <=> $1::vector) AS similarity " +
    `FROM ${table} ` +
    "WHERE ($2::jsonb IS NULL OR metadata @> $2::jsonb) " +
    "AND ($3::float8 IS NULL OR (embedding <=> $1::vector) <= $3) " +
    "ORDER BY embedding <=> $1::vector " +
    "LIMIT $4";

  const { rows } = await deps.db.query(sql, [
    literal,
    input.filter ?? null,
    input.maxDistance ?? null,
    limit,
  ]);
  return { rows: rows as unknown as VectorSearchRow[] };
}

/** Cosine similarity search (metadata containment filter + max-distance cutoff). */
export const searchVectors = task(
  { name: "postgres.searchVectors", retry: PG_RETRY },
  searchVectorsImpl,
);
```

- [ ] **Step 4: Run to verify pass** (test + typecheck).
- [ ] **Step 5: Commit** — `feat(tasks-render-postgres): postgres.searchVectors — cosine ANN search`

---

### Task 5: `postgres.deleteVectors`

**Files:**
- Create: `packages/tasks-render-postgres/src/deleteVectors.ts`
- Modify: `packages/tasks-render-postgres/src/types.ts`
- Create: `packages/tasks-render-postgres/test/deleteVectors.test.ts` (own `fakeDeps` copy)

**Interfaces:**
- Produces (types.ts):

```ts
export interface DeleteVectorsInput {
  table: string;
  /** Provide exactly one of ids | filter. */
  ids?: string[];
  /** jsonb containment filter: metadata @> filter. Must be non-empty. */
  filter?: Record<string, unknown>;
}

export interface DeleteVectorsResult {
  table: string;
  deleted: number;
}
```

- [ ] **Step 1: Write the failing tests**:

```ts
import { describe, expect, it, vi } from "vitest";
import { deleteVectorsImpl } from "../src/deleteVectors.js";
// + fakeDeps helper

describe("deleteVectorsImpl", () => {
  it("deletes by ids", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 2 }));
    const res = await deleteVectorsImpl(
      { table: "docs", ids: ["a", "b"] },
      fakeDeps({ query }),
    );
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('DELETE FROM "docs" WHERE id = ANY($1)');
    expect(params).toEqual([["a", "b"]]);
    expect(res).toEqual({ table: "docs", deleted: 2 });
  });

  it("deletes by filter", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 7 }));
    const res = await deleteVectorsImpl(
      { table: "docs", filter: { source: "old" } },
      fakeDeps({ query }),
    );
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('DELETE FROM "docs" WHERE metadata @> $1::jsonb');
    expect(params).toEqual([{ source: "old" }]);
    expect(res.deleted).toBe(7);
  });

  it.each([
    [{ table: "t" }],
    [{ table: "t", ids: ["a"], filter: { k: 1 } }],
    [{ table: "t", ids: [] }],
    [{ table: "t", filter: {} }],
  ])("throws on invalid selector %j without querying", async (input) => {
    const query = vi.fn();
    await expect(
      deleteVectorsImpl(input as never, fakeDeps({ query })),
    ).rejects.toThrow(/exactly one|non-empty/i);
    expect(query).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** — `src/deleteVectors.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { DeleteVectorsInput, DeleteVectorsResult } from "./types.js";

/**
 * Raw implementation of postgres.deleteVectors — delete by ids OR by metadata
 * containment filter, never both, never neither. An empty filter would match —
 * and delete — every row, so it is refused; "delete all" is deliberately not an
 * affordance here (use postgres.execute with explicit SQL).
 */
export async function deleteVectorsImpl(
  input: DeleteVectorsInput,
  deps: PostgresDeps = defaultDeps,
): Promise<DeleteVectorsResult> {
  const table = quoteIdent(input.table);
  const hasIds = input.ids !== undefined;
  const hasFilter = input.filter !== undefined;
  if (hasIds === hasFilter) {
    throw new Error("deleteVectors requires exactly one of `ids` or `filter`");
  }
  if (hasIds && input.ids!.length === 0) {
    throw new Error("deleteVectors: `ids` must be non-empty");
  }
  if (hasFilter && Object.keys(input.filter!).length === 0) {
    throw new Error(
      "deleteVectors: `filter` must be non-empty (an empty filter would delete every row)",
    );
  }

  const { rowCount } = hasIds
    ? await deps.db.query(`DELETE FROM ${table} WHERE id = ANY($1)`, [input.ids])
    : await deps.db.query(`DELETE FROM ${table} WHERE metadata @> $1::jsonb`, [input.filter]);

  return { table: input.table, deleted: rowCount };
}

/** Delete vectors by ids or metadata filter (exactly one selector required). */
export const deleteVectors = task(
  { name: "postgres.deleteVectors", retry: PG_RETRY },
  deleteVectorsImpl,
);
```

- [ ] **Step 4: Run to verify pass** (test + typecheck).
- [ ] **Step 5: Commit** — `feat(tasks-render-postgres): postgres.deleteVectors — ids/filter delete with safety matrix`

---

### Task 6: Exports, live test, README

**Files:**
- Modify: `packages/tasks-render-postgres/src/index.ts`
- Create: `packages/tasks-render-postgres/test/vector.live.test.ts`
- Modify: `packages/tasks-render-postgres/README.md`

- [ ] **Step 1: index.ts** — add (and extend the header comment's registered-task list):

```ts
export { quoteIdent, vectorLiteral } from "./identifiers.js";
export { setupVectorStore, setupVectorStoreImpl } from "./setupVectorStore.js";
export { upsertVectors, upsertVectorsImpl } from "./upsertVectors.js";
export { searchVectors, searchVectorsImpl } from "./searchVectors.js";
export { deleteVectors, deleteVectorsImpl } from "./deleteVectors.js";
```

(If `index.ts` re-exports types wholesale, the new DTOs are covered; otherwise add them.)

- [ ] **Step 2: Tier-2 live test** — `test/vector.live.test.ts`, guarded per ADR-0010 (`describe.skipIf(!process.env.RUN_LIVE)`), driving the real impls against `DATABASE_URL` via `pgPort()`:
  - setup (`hnsw`, 4 dims, table `vector_live_test_<Date.now()>`) → re-run setup returns `tableCreated: false`
  - upsert 3 rows with distinct 4-dim embeddings → search with a query vector nearest to row 1 → expect row 1 first with the highest similarity and descending order
  - filtered search (`filter` matching one row's metadata) → only that row
  - delete by id (deleted: 1) → delete by filter (deleted: ≥1)
  - cleanup: `DROP TABLE IF EXISTS` via `postgres.execute`'s impl in `afterAll`.

Write real assertions (ordering, counts) — not smoke-only. Keep the whole file self-contained; it must be skipped (not failing) without `RUN_LIVE`.

- [ ] **Step 3: README** — document the four tasks in the package's task table + a "Vector store (pgvector)" section: canonical schema, cosine-only v1, `hnsw`/`ivfflat`/`none` (note: ivfflat on an empty table builds a useless index — prefer hnsw or index after bulk load), the `CREATE EXTENSION` privilege note, identifier validation rule, and that the embedding column is not returned by search. Env contract unchanged.

- [ ] **Step 4: Verify** — `pnpm -C packages/tasks-render-postgres test && pnpm -C packages/tasks-render-postgres typecheck && pnpm -C packages/tasks-render-postgres build` (live file must skip cleanly).
- [ ] **Step 5: Commit** — `feat(tasks-render-postgres): register vector tasks, live round-trip test, README`

---

### Task 7: ADR-0028, tracker, spec fix, version bump, full gate

**Files:**
- Create: `docs/adr/0028-pgvector-ops-in-render-postgres-pack.md`
- Modify: `docs/adr/README.md` (index row)
- Modify: `docs/verification-tracker.md` (four rows, E2E unticked)
- Modify: `docs/superpowers/specs/2026-08-03-pgvector-ops-design.md` (its Files section says ADR-0027 — that number is taken by the cost ledger; correct to 0028)
- Modify: `packages/tasks-render-postgres/package.json` (minor version bump)

- [ ] **Step 1: ADR-0028** — copy `docs/adr/0000-adr-template.md`; ~half page. Context: RAG-on-Render needs first-party vector primitives; every workflow hand-rolls the same DDL/search SQL. Decision: pgvector ops live in `tasks-render-postgres` (first-party primitive per ADR-0015) with `tasks-pinecone`-mirroring names; canonical schema, cosine-only v1; identifier safety confined to `quoteIdent`; embedding-model fingerprints excluded (future `tasks-rag`). Rejected: separate `tasks-pgvector` pack (pgvector is a Postgres extension, not a vendor); generic `tasks-vector` capability (people choose vector stores like databases — vendor/first-party packs own their surface per ADR-0013). Add index row.
- [ ] **Step 2: Tracker + spec fix** — add the four task rows to `docs/verification-tracker.md` with E2E unticked; fix the spec's ADR number reference (0027 → 0028).
- [ ] **Step 3: Version bump** — `packages/tasks-render-postgres/package.json`: bump the minor version (additive feature; read the current value and bump, e.g. `0.x.y` → `0.(x+1).0`).
- [ ] **Step 4: Full gate** — `pnpm -r build && pnpm -r test && pnpm -r typecheck` from the worktree root (revert `website/src/generated/catalog.json` if the build regenerates it — known drift, out of scope).
- [ ] **Step 5: Commit** — `docs: ADR-0028 pgvector placement, verification-tracker rows, version bump` (split docs/bump into two commits if cleaner).

---

## Self-review notes (already applied)

- Spec coverage: helper → Task 1; four tasks → Tasks 2–5; index/README/live test → Task 6; ADR/tracker/website-regen note → Task 7. Website catalog regenerates from source at build; no manual edits (verified in gate step).
- The spec's inline DTO sketches land in `types.ts` per package convention (deliberate, documented in Global Constraints).
- `vectorLiteral` lives in `identifiers.ts` (the spec's "shared helper" module) — it's SQL-assembly validation, same trust boundary as `quoteIdent`.
- Type/name consistency verified across tasks: `quoteIdent`/`vectorLiteral` signatures match all four consumers; all registered names carry the `postgres.` namespace; `PG_RETRY` everywhere.
- ADR number corrected to 0028 (0027 = cost ledger, merged to main).
