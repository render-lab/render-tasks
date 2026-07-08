# Catalog Phase 3 (Slice A — Data/Infra) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the data/infra plumbing slice — `tasks-postgres`, `tasks-keyvalue`, `tasks-storage` — and a `batch-pipeline` example that fans out over items with durable state (KV dedupe lock), summarizes each (llm), and persists to Postgres + blob storage.

**Architecture:** Same package contract as Phases 1–2 (port injected via `deps`, faked in tests; `*Impl` + wrapped `task`; JSON DTOs; baked-in retry; lazy credential reads). `tasks-queue` is deliberately deferred (it overlaps the SDK's native `Promise.all` subtask fan-out and needs its own design pass). Fan-out in the example uses native `Promise.all` of durable subtasks, as `examples/issue-triage` already does.

**Tech Stack:** TypeScript (ESM/NodeNext), `@renderinc/sdk` 0.6.0 (pinned peer dep), pnpm workspaces, vitest. Vendor deps: `pg` (node-postgres), `ioredis`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`.

## Global Constraints

_Copied verbatim from AGENTS.md. Every task's requirements implicitly include these._

- `@renderinc/sdk` is a **peer dependency pinned to exact `0.6.0`**; also a devDependency at `0.6.0`. Never a regular dependency.
- Task names are namespaced `namespace.taskName`; **one namespace per package; one task per file**.
- **Only JSON-serializable DTOs** cross a task boundary — never a vendor SDK object.
- **Export both** the wrapped `x` task and the raw `xImpl` (deps default to real ones) per operation.
- **Every task ships a vendor-appropriate retry** in the package's `retry.ts`; vendor library retries OFF.
- Credentials read **lazily at first use, never at import**; missing credentials fail close to the task that needs them.
- New tasks re-exported from the package `index.ts` (else they never register).
- New env vars go in the package README env contract AND the example `.env.example`.
- **Two-tier tests** (ADR-0010): Tier 1 `*.test.ts` hermetic (fakes at the port boundary), gates `pnpm -r test`; Tier 2 `*.live.test.ts` guarded by `describe.skipIf(!process.env.RUN_LIVE)`, run only via `pnpm test:live`.
- Node 18+, pnpm 10+. TS strict base config. Mirror `tasks-slack`/`tasks-llm` package shape and `examples/issue-triage` example shape.

---

## Task 1: Scaffolding + single install (serial)

**Files:**
- Create (package.json + tsconfig only, NO src/tests): `packages/tasks-postgres/`, `packages/tasks-keyvalue/`, `packages/tasks-storage/`, `examples/batch-pipeline/`
- Then run `pnpm install` once.

- [ ] **Step 1: Scaffold package.json + tsconfig only** (no src/tests), mirroring templates:
  - `packages/tasks-postgres` — name `@render-lab/tasks-postgres`; dep `"pg": "^8.13.0"`, devDep `"@types/pg": "^8.11.0"`; peer+dev `@renderinc/sdk 0.6.0`; devDep `vitest ^4.1.0`; scripts incl. `test` + `test:live` (`vitest run`).
  - `packages/tasks-keyvalue` — name `@render-lab/tasks-keyvalue`; dep `"ioredis": "^5.4.0"`; same peer/dev/scripts.
  - `packages/tasks-storage` — name `@render-lab/tasks-storage`; deps `"@aws-sdk/client-s3": "^3.700.0"`, `"@aws-sdk/s3-request-presigner": "^3.700.0"`; same peer/dev/scripts.
  - `examples/batch-pipeline` — mirror `examples/issue-triage`; `private:true`; deps `@render-lab/tasks-keyvalue`, `@render-lab/tasks-llm`, `@render-lab/tasks-postgres`, `@render-lab/tasks-storage`, `@render-lab/triggers`, `@renderinc/sdk 0.6.0`; devDeps tsx/typescript/@types/node/vitest; scripts dev/build/start/trigger:cron/typecheck + test/test:live.
  - Every tsconfig: `{"extends":"../../tsconfig.base.json","compilerOptions":{"outDir":"dist","rootDir":"src"},"include":["src"]}`.

- [ ] **Step 2: Install once.** Run `pnpm install` from repo root; confirm it links the 4 new workspace projects and succeeds. ONLY this agent runs `pnpm install` / edits root files.

---

## Task 2: `tasks-postgres` package (brand-ish)

**Files:**
- Create: `packages/tasks-postgres/src/{types,client,retry,sql,index}.ts`, `src/{query,upsert,migrate}.ts`, `README.md`
- Test: `packages/tasks-postgres/test/{sql,tasks}.test.ts`

**Interfaces:**
- Produces (task names): `pg.query`, `pg.upsert`, `pg.migrate`.
- Produces (port): `PgPort { query(sql: string, params?: unknown[]): Promise<{ rows: Row[]; rowCount: number }> }`, `Row = Record<string, Json>`; `PgDeps { pg: PgPort }`; default `pgPoolPort()` lazily builds a `pg.Pool` from `DATABASE_URL`.
- Produces (DTOs):
```ts
export type Json = string|number|boolean|null|Json[]|{[k:string]:Json};
export type Row = { [k: string]: Json };
export interface QueryInput { sql: string; params?: Json[]; }
export interface QueryResult { rows: Row[]; rowCount: number; }
export interface UpsertInput { table: string; rows: Row[]; conflictColumns: string[]; updateColumns?: string[]; }  // updateColumns default = all non-conflict columns
export interface UpsertResult { upserted: number; }
export interface MigrateInput { statements: string[]; }  // run in order, one txn
export interface MigrateResult { applied: number; }
```

- [ ] **Step 1: `retry.ts`** — `PG_RETRY: Retry = { maxRetries: 3, waitDurationMs: 1_000, backoffScaling: 2 }`.
- [ ] **Step 2: `types.ts`** (DTOs above).
- [ ] **Step 3: `sql.ts`** — pure, unit-testable `buildUpsert(input): { text: string; values: Json[] }` producing a parameterized `INSERT INTO <table> (<cols>) VALUES (...) ON CONFLICT (<conflictColumns>) DO UPDATE SET <col>=EXCLUDED.<col>` (or `DO NOTHING` when there are no update columns). Quote identifiers with double quotes; number placeholders `$1..$n` across all rows.
- [ ] **Step 4: `client.ts`** — `PgPort`/`PgDeps`, lazy `pgPoolPort()` (`new Pool({ connectionString: process.env.DATABASE_URL })`, one pool memoized), `defaultDeps`. Map `pg` result to `{ rows, rowCount }` (rows are already plain objects — ensure JSON-safe).
- [ ] **Step 5: Failing test for `buildUpsert`** (`test/sql.test.ts`):
```ts
import { describe, expect, it } from "vitest";
import { buildUpsert } from "../src/sql.js";
describe("buildUpsert", () => {
  it("builds a parameterized ON CONFLICT DO UPDATE", () => {
    const { text, values } = buildUpsert({ table: "summaries", rows: [{ id: "a", summary: "s" }], conflictColumns: ["id"] });
    expect(text).toMatch(/INSERT INTO "summaries" \("id", "summary"\) VALUES \(\$1, \$2\)/);
    expect(text).toMatch(/ON CONFLICT \("id"\) DO UPDATE SET "summary" = EXCLUDED\."summary"/);
    expect(values).toEqual(["a", "s"]);
  });
});
```
- [ ] **Step 6: Run it, verify it fails.**
- [ ] **Step 7: Implement the three task files.** `queryImpl` → `deps.pg.query(sql, params)`. `upsertImpl` → `buildUpsert` then `deps.pg.query`, return `{ upserted: rowCount }`. `migrateImpl` → run each statement in order via `deps.pg.query` (wrap in a `BEGIN`/`COMMIT` if the port supports it; otherwise sequential), return `{ applied }`. Wrap each with `PG_RETRY`.
- [ ] **Step 8: `index.ts`** re-export all.
- [ ] **Step 9: `test/tasks.test.ts`** — fake `PgPort`: assert `queryImpl` passes sql/params through; `upsertImpl` returns `{ upserted }` from a fake `rowCount`; `migrateImpl` calls the port once per statement.
- [ ] **Step 10: README** — task table + env contract `DATABASE_URL` (required; lazy). Note internal-vs-external Render Postgres URLs.
- [ ] **Step 11: Verify:** `pnpm -C packages/tasks-postgres build && pnpm -C packages/tasks-postgres test` → both pass.

---

## Task 3: `tasks-keyvalue` package (cap)

**Files:**
- Create: `packages/tasks-keyvalue/src/{types,client,retry,index}.ts`, `src/{get,set,incr,lock}.ts`, `README.md`
- Test: `packages/tasks-keyvalue/test/tasks.test.ts`

**Interfaces:**
- Produces (task names): `kv.get`, `kv.set`, `kv.incr`, `kv.lock`.
- Produces (port): `KvPort { get(key): Promise<string|null>; set(key, value, ttlSeconds?): Promise<void>; incrBy(key, by): Promise<number>; setNxPx(key, value, ttlMs): Promise<boolean> }`; `KvDeps { kv: KvPort }`; default `redisPort()` lazily builds `new Redis(process.env.KV_URL ?? process.env.REDIS_URL)`.
- Produces (DTOs):
```ts
export interface GetInput { key: string; }
export interface GetResult { value: string | null; }
export interface SetInput { key: string; value: string; ttlSeconds?: number; }
export interface SetResult { ok: true; }
export interface IncrInput { key: string; by?: number; }   // default 1
export interface IncrResult { value: number; }
export interface LockInput { key: string; ttlMs?: number; }  // default 30000
export interface LockResult { acquired: boolean; token: string; }
```

- [ ] **Step 1: `retry.ts`** — `KV_RETRY: Retry = { maxRetries: 3, waitDurationMs: 500, backoffScaling: 2 }`.
- [ ] **Step 2: `types.ts`** (DTOs above).
- [ ] **Step 3: `client.ts`** — `KvPort`/`KvDeps`, lazy `redisPort()` (memoized `ioredis` client; `setNxPx` uses `client.set(key, value, "PX", ttlMs, "NX")` returning `res === "OK"`), `defaultDeps`.
- [ ] **Step 4: Failing test for `lockImpl`** (`test/tasks.test.ts`):
```ts
import { describe, expect, it, vi } from "vitest";
import { lockImpl } from "../src/lock.js";
describe("lockImpl", () => {
  it("acquires when setNxPx returns true", async () => {
    const setNxPx = vi.fn(async () => true);
    const res = await lockImpl({ key: "job:1" }, { kv: { setNxPx } } as any);
    expect(res.acquired).toBe(true);
    expect(typeof res.token).toBe("string");
    expect(setNxPx).toHaveBeenCalledWith("job:1", res.token, 30000);
  });
  it("reports acquired=false when the key already exists", async () => {
    const res = await lockImpl({ key: "job:1" }, { kv: { setNxPx: async () => false } } as any);
    expect(res.acquired).toBe(false);
  });
});
```
- [ ] **Step 5: Run it, verify it fails.**
- [ ] **Step 6: Implement the four task files.** `getImpl`→`{ value }`; `setImpl`→`kv.set(key,value,ttlSeconds)` then `{ ok: true }`; `incrImpl`→`{ value: await kv.incrBy(key, by ?? 1) }`; `lockImpl`→ generate `token = crypto.randomUUID()`, `acquired = await kv.setNxPx(key, token, ttlMs ?? 30000)`, return `{ acquired, token }`. Wrap each with `KV_RETRY`.
- [ ] **Step 7: `index.ts`** re-export all.
- [ ] **Step 8: Add tests** for get/set/incr with fake ports.
- [ ] **Step 9: README** — task table + env contract (`KV_URL` or `REDIS_URL`; lazy). Note `kv.lock` is a best-effort single-instance lock (SET NX PX).
- [ ] **Step 10: Verify:** `pnpm -C packages/tasks-keyvalue build && pnpm -C packages/tasks-keyvalue test` → both pass.

---

## Task 4: `tasks-storage` package (cap — S3-compatible)

**Files:**
- Create: `packages/tasks-storage/src/{types,client,retry,index}.ts`, `src/{put,get,list,presign}.ts`, `README.md`
- Test: `packages/tasks-storage/test/tasks.test.ts`

**Interfaces:**
- Produces (task names): `blob.put`, `blob.get`, `blob.list`, `blob.presign`.
- Produces (port): `BlobPort { put(key, content, contentType?): Promise<{ etag?: string }>; get(key): Promise<{ content: string; contentType?: string }>; list(prefix?, limit?): Promise<string[]>; presign(key, expiresSeconds, method): Promise<string> }`; `BlobDeps { blob: BlobPort }`; default `s3Port()` lazily builds an S3 client from `S3_ENDPOINT`/`S3_REGION`/`S3_BUCKET` + standard AWS creds (endpoint makes it serve S3, R2, and GCS-interop through one driver — see README).
- Produces (DTOs):
```ts
export interface PutInput { key: string; content: string; contentType?: string; }
export interface PutResult { key: string; etag?: string; }
export interface GetInput { key: string; }
export interface GetResult { key: string; content: string; contentType?: string; }
export interface ListInput { prefix?: string; limit?: number; }
export interface ListResult { keys: string[]; }
export interface PresignInput { key: string; expiresSeconds?: number; method?: "GET"|"PUT"; }  // default 900s, GET
export interface PresignResult { url: string; expiresSeconds: number; method: "GET"|"PUT"; }
```

- [ ] **Step 1: `retry.ts`** — `STORAGE_RETRY: Retry = { maxRetries: 3, waitDurationMs: 1_000, backoffScaling: 2 }`.
- [ ] **Step 2: `types.ts`** (DTOs above).
- [ ] **Step 3: `client.ts`** — `BlobPort`/`BlobDeps`, lazy `s3Port()` (memoized `S3Client` with `{ endpoint, region, forcePathStyle: true }` when `S3_ENDPOINT` set; `bucket` from `S3_BUCKET`). Implement port methods via `PutObjectCommand`/`GetObjectCommand`/`ListObjectsV2Command`/`getSignedUrl`. Read object body to a UTF-8 string. Throw a clear error if `S3_BUCKET` is unset (fail-close). `defaultDeps`.
- [ ] **Step 4: Failing test for `putImpl` + `presignImpl`** (`test/tasks.test.ts`), fake port:
```ts
import { describe, expect, it, vi } from "vitest";
import { putImpl } from "../src/put.js";
import { presignImpl } from "../src/presign.js";
describe("storage impls", () => {
  it("put delegates and echoes the key", async () => {
    const put = vi.fn(async () => ({ etag: "e1" }));
    const res = await putImpl({ key: "a/b.txt", content: "hi", contentType: "text/plain" }, { blob: { put } } as any);
    expect(put).toHaveBeenCalledWith("a/b.txt", "hi", "text/plain");
    expect(res).toEqual({ key: "a/b.txt", etag: "e1" });
  });
  it("presign returns url + effective options", async () => {
    const presign = vi.fn(async () => "https://signed");
    const res = await presignImpl({ key: "a/b.txt" }, { blob: { presign } } as any);
    expect(presign).toHaveBeenCalledWith("a/b.txt", 900, "GET");
    expect(res).toEqual({ url: "https://signed", expiresSeconds: 900, method: "GET" });
  });
});
```
- [ ] **Step 5: Run it, verify it fails.**
- [ ] **Step 6: Implement the four task files.** `putImpl`→`{ key, etag }`; `getImpl`→`{ key, content, contentType }`; `listImpl`→`{ keys }`; `presignImpl`→`{ url, expiresSeconds, method }` (defaults 900/GET). Wrap each with `STORAGE_RETRY`.
- [ ] **Step 7: `index.ts`** re-export all.
- [ ] **Step 8: Add tests** for get + list with fake ports.
- [ ] **Step 9: README** — task table + env contract (`S3_BUCKET` required; `S3_ENDPOINT`/`S3_REGION` + AWS creds; lazy). Document the single S3-compatible driver serving S3/R2/GCS via `endpoint`, and the text-only content limitation.
- [ ] **Step 10: Verify:** `pnpm -C packages/tasks-storage build && pnpm -C packages/tasks-storage test` → both pass.

---

## Task 5: `examples/batch-pipeline` (kv + llm + postgres + storage) + tests

**Files:**
- Create: `examples/batch-pipeline/src/{main,config,pipeline,cron-trigger}.ts`, `README.md`, `.env.example`
- Test: `examples/batch-pipeline/test/pipeline.test.ts` (Tier 1), `.../pipeline.live.test.ts` (Tier 2)

**Interfaces:**
- Consumes: `@render-lab/tasks-keyvalue` (`lock`), `@render-lab/tasks-llm` (`summarize`), `@render-lab/tasks-postgres` (`upsert`), `@render-lab/tasks-storage` (`put`), `@render-lab/triggers`.
- Produces: workflow `batchPipeline.run(input: { items?: { id: string; text: string }[] })` → `{ processed: number; skipped: number; results: { id: string; summary: string; stored: boolean }[] }`.

- [ ] **Step 1: Write `pipeline.ts`** — `task({ name: "batchPipeline.run" }, async (input) => {...})`: resolve config; fan out over `items` with `Promise.all` (each a durable subtask chain): (1) `lock({ key: \`item:${id}\` })` — if `!acquired`, count as skipped and return; (2) `summarize({ text })`; (3) `upsert({ table: cfg.table, rows: [{ id, summary }], conflictColumns: ["id"] })`; (4) `put({ key: \`summaries/${id}.txt\`, content: summary })`; return per-item `{ id, summary, stored: true }`. Aggregate processed/skipped. Mirror `examples/issue-triage/src/triage.ts` glue style.
- [ ] **Step 2: Write `config.ts`, `main.ts`, `cron-trigger.ts`** — mirror `examples/issue-triage`. `config.ts` resolves `PIPELINE_TABLE` (default `summaries`), `LLM_MODEL`, and default demo items. `main.ts` imports `./pipeline.js` (registers the workflow + transitively kv/llm/pg/blob tasks) and a `ping` task.
- [ ] **Step 3: Write the Tier 1 composition test** (`test/pipeline.test.ts`) — wire the impls with fakes: `lockImpl` (fake `setNxPx` → true), `summarizeImpl` (fake `chat`/`complete` per tasks-llm's test style), `upsertImpl` (fake `PgPort`), `putImpl` (fake `BlobPort`). Assert one item flows through to a Postgres upsert and a blob put; assert a second call with the SAME id where the lock returns `false` is counted as skipped. No network/secrets. Skeleton:
```ts
import { describe, expect, it, vi } from "vitest";
import { lockImpl } from "@render-lab/tasks-keyvalue";
import { upsertImpl } from "@render-lab/tasks-postgres";
import { putImpl } from "@render-lab/tasks-storage";
describe("batch-pipeline composition", () => {
  it("locks, stores to postgres and blob for a fresh item", async () => {
    const lock = await lockImpl({ key: "item:1" }, { kv: { setNxPx: async () => true } } as any);
    expect(lock.acquired).toBe(true);
    const pg = { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) };
    const up = await upsertImpl({ table: "summaries", rows: [{ id: "1", summary: "s" }], conflictColumns: ["id"] }, { pg } as any);
    expect(up.upserted).toBe(1);
    const put = vi.fn(async () => ({ etag: "e" }));
    const stored = await putImpl({ key: "summaries/1.txt", content: "s" }, { blob: { put } } as any);
    expect(stored.key).toBe("summaries/1.txt");
  });
  it("skips an item whose lock is already held", async () => {
    const lock = await lockImpl({ key: "item:1" }, { kv: { setNxPx: async () => false } } as any);
    expect(lock.acquired).toBe(false);
  });
});
```
- [ ] **Step 4: Write the Tier 2 live test** (`test/pipeline.live.test.ts`) guarded by `describe.skipIf(!process.env.RUN_LIVE)`.
- [ ] **Step 5: README + `.env.example`** — env from kv/llm/pg/storage contracts (`KV_URL`, `ANTHROPIC_API_KEY`/`LLM_MODEL`, `DATABASE_URL`, `S3_BUCKET`/`S3_ENDPOINT`/`S3_REGION`, `PIPELINE_TABLE`, optional `RUN_LIVE`). Explain the fan-out + KV dedupe-lock durable-state story.
- [ ] **Step 6: Verify:** `pnpm -C examples/batch-pipeline build && pnpm -C examples/batch-pipeline test` → build + Tier 1 pass, Tier 2 skipped.

---

## Task 6: Whole-repo integration gate

- [ ] **Step 1:** From repo root run `pnpm -r build` then `pnpm -r test`. Fix any cross-package typecheck/DTO/index-export/test issues in place until both pass. Confirm Tier 2 tests skip (no `RUN_LIVE`).

---

## Self-review notes

- **Spec coverage:** roadmap spec §2 Phase 3 data/infra → Tasks 2 (`tasks-postgres`), 3 (`tasks-keyvalue`), 4 (`tasks-storage`); a new example exercising the slice → Task 5. `tasks-queue` explicitly deferred (documented in the plan header).
- **No new ADR:** these follow the existing cap/brand package contract; `tasks-storage`'s single S3-compatible driver is a README note, not an architecture reversal.
- **Durable patterns:** `kv.lock` = best-effort SET NX PX (documented as single-instance); example fan-out uses native `Promise.all` durable subtasks.
- **Type consistency:** example (Task 5) references exactly `lockImpl`/`LockResult`, `upsertImpl`/`UpsertResult`, `putImpl`/`PutResult`, and `summarize` from tasks-llm; `buildUpsert` output matches the `upsertImpl` usage.
- **Parallelism (for ultramode):** Task 1 serial (scaffold + install). Tasks 2/3/4 independent → wave 1 parallel. Task 5 needs 2/3/4 (+llm) → wave 2. Task 6 final serial gate.
```
