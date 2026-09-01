# tasks-storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@render-lab/tasks-storage` — a blob capability pack over S3, R2, and GCS — and make it the thing that finally mints ADR-0022 signed-PUT destinations, unblocking three tasks that reference a package that does not exist.

**Architecture:** Self-contained, not a facade (ADR-0030 names it explicitly: the S3 API is a protocol with no partnership vendor to extract). One S3-compatible code path serves all three providers via an endpoint override. `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` are regular deps fully encapsulated inside task functions, with SDK retries disabled so the durable task retry is the single source of truth.

**Tech Stack:** TypeScript (NodeNext, strict), `@renderinc/sdk` 1.0 exact-pinned peer dep, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, `@render-lab/media-contract`, vitest, `@render-lab/test-utils`.

**Spec:** `docs/superpowers/specs/2026-09-01-capability-pack-slate-design.md` (Workstream 2)

## Global Constraints

- `@renderinc/sdk` is a **peer** dependency pinned to exactly `1.0.0` (ADR-0001).
- Task names are `blob.<taskName>` — one namespace per package (ADR-0002).
- Only JSON-serializable DTOs cross a task boundary. **Never return a `Buffer`, `Blob`, `ReadableStream`, or unbounded binary string** (ADR-0003, ADR-0022).
- Both the wrapped task and the raw `*Impl` are exported; `ctx: TaskContext` is the first parameter (ADR-0004, ADR-0029).
- Retry policy lives in `src/retry.ts`; **AWS SDK retries are off** via `maxAttempts: 1` (ADR-0005).
- Credentials are read lazily at first use, never at import (ADR-0007).
- Inline media is capped at `MAX_INLINE_MEDIA_BYTES` (1 MiB) from `@render-lab/media-contract`; anything larger must use a URL or a signed PUT (ADR-0022).
- Multipart upload is **out of scope for v1**.
- Tier 1 tests are hermetic — no network, no credentials; the S3 client is injected as a port (ADR-0010).

---

### Task 1: Scaffold the package

**Files:**
- Create: `packages/tasks-storage/package.json`, `tsconfig.json`, `README.md`, `src/index.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: a buildable `@render-lab/tasks-storage`.

- [ ] **Step 1: Create `package.json`**

Same shape as `packages/tasks-braintrust/package.json` (copy its `exports`, `files`, `scripts`, `devDependencies` blocks verbatim), with:
```json
  "name": "@render-lab/tasks-storage",
  "version": "0.1.0",
  "description": "Durable blob storage tasks over S3, Cloudflare R2, and Google Cloud Storage.",
  "dependencies": {
    "@aws-sdk/client-s3": "^3.700.0",
    "@aws-sdk/s3-request-presigner": "^3.700.0",
    "@render-lab/media-contract": "workspace:*",
    "@render-lab/tasks-core": "workspace:*"
  }
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create a placeholder `src/index.ts`**

```ts
// @render-lab/tasks-storage — blob tasks over S3-compatible storage.
export {};
```

- [ ] **Step 4: Install, build, and confirm the SDK version resolved**

Run:
```bash
pnpm install
pnpm -C packages/tasks-storage build
pnpm -C packages/tasks-storage why @aws-sdk/client-s3
pnpm -C packages/tasks-storage why @renderinc/sdk
```
Expected: build PASSES; `@aws-sdk/client-s3` resolves to a single 3.x version; `@renderinc/sdk` resolves as a peer at `1.0.0` only. If the AWS SDK pulls a second copy of anything large, note the installed size in the commit message — this is the one heavy dependency the repo takes on for this pack.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-storage pnpm-lock.yaml
git commit -m "feat(storage): scaffold tasks-storage package"
```

---

### Task 2: Types and the provider config

**Files:**
- Create: `packages/tasks-storage/src/types.ts`
- Create: `packages/tasks-storage/src/config.ts`
- Test: `packages/tasks-storage/test/config.test.ts`

**Interfaces:**
- Consumes: `MediaSource`, `MediaDestination`, `MediaResult` from `@render-lab/media-contract`.
- Produces:
  - `BlobProvider = "s3" | "r2" | "gcs"`
  - `StorageConfig { provider, bucket, region, endpoint?, accessKeyId, secretAccessKey }`
  - `loadStorageConfig(env?: NodeJS.ProcessEnv): StorageConfig`
  - The per-task input/result types used by Tasks 4–6.

- [ ] **Step 1: Write the failing test**

Create `packages/tasks-storage/test/config.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { loadStorageConfig } from "../src/config.js";

const base = {
  BLOB_BUCKET: "my-bucket",
  BLOB_ACCESS_KEY_ID: "AKIA_TEST",
  BLOB_SECRET_ACCESS_KEY: "secret",
};

describe("loadStorageConfig", () => {
  it("defaults to s3 with the given region", () => {
    const config = loadStorageConfig({ ...base, BLOB_REGION: "us-east-1" });
    expect(config.provider).toBe("s3");
    expect(config.bucket).toBe("my-bucket");
    expect(config.region).toBe("us-east-1");
    expect(config.endpoint).toBeUndefined();
  });

  it("defaults the s3 region to us-east-1 when unset", () => {
    expect(loadStorageConfig(base).region).toBe("us-east-1");
  });

  it("defaults the r2 region to auto and requires an endpoint", () => {
    const config = loadStorageConfig({
      ...base,
      BLOB_PROVIDER: "r2",
      BLOB_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
    });
    expect(config.region).toBe("auto");
    expect(config.endpoint).toBe("https://acct.r2.cloudflarestorage.com");
  });

  it("rejects r2 without an endpoint, naming the variable to set", () => {
    expect(() => loadStorageConfig({ ...base, BLOB_PROVIDER: "r2" })).toThrow(
      /BLOB_ENDPOINT/,
    );
  });

  it("rejects gcs without an endpoint", () => {
    expect(() => loadStorageConfig({ ...base, BLOB_PROVIDER: "gcs" })).toThrow(
      /BLOB_ENDPOINT/,
    );
  });

  it("rejects an unknown provider by name", () => {
    expect(() =>
      loadStorageConfig({ ...base, BLOB_PROVIDER: "azure" }),
    ).toThrow(/azure/);
  });

  it("rejects a missing bucket, naming the variable to set", () => {
    expect(() =>
      loadStorageConfig({ BLOB_ACCESS_KEY_ID: "k", BLOB_SECRET_ACCESS_KEY: "s" }),
    ).toThrow(/BLOB_BUCKET/);
  });

  it("rejects missing credentials", () => {
    expect(() => loadStorageConfig({ BLOB_BUCKET: "b" })).toThrow(
      /BLOB_ACCESS_KEY_ID/,
    );
  });

  it("never includes the secret in an error message", () => {
    try {
      loadStorageConfig({ BLOB_BUCKET: "b", BLOB_SECRET_ACCESS_KEY: "s3cr3t" });
      throw new Error("expected loadStorageConfig to throw");
    } catch (err) {
      expect((err as Error).message).not.toContain("s3cr3t");
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm -C packages/tasks-storage test`
Expected: FAIL — cannot resolve `../src/config.js`.

- [ ] **Step 3: Write `src/types.ts`**

Define, with a doc comment on each: `BlobProvider`, `StorageConfig`, then `PutInput { key, source: MediaSource, contentType?, metadata? }`, `PutResult { key, reference, bytes, contentType }`, `GetInput { key, as?: "url" | "base64", expiresInSeconds? }`, `GetResult { key, media: MediaResult }`, `PresignInput { key, method: "get" | "put", expiresInSeconds?, maxBytes?, contentType? }`, `PresignResult { key, destination?: MediaDestination, url?: string, expiresAt: string }`, `ListInput { prefix?, limit?, cursor? }`, `ListResult { objects: BlobObject[], nextCursor: string | null }`, `BlobObject { key, bytes, contentType: string | null, lastModified: string }`, `HeadInput { key }`, `HeadResult { key, exists, bytes: number | null, contentType: string | null, lastModified: string | null }`, `DeleteInput { key }`, `DeleteResult { key, deleted: boolean }`.

Every timestamp is an ISO-8601 string, never a `Date` — `Date` does not survive a task boundary as itself (ADR-0003).

- [ ] **Step 4: Write `src/config.ts`**

`loadStorageConfig(env = process.env)` reads the six variables, applies the defaults asserted in the tests (`provider` → `s3`, `region` → `auto` for `r2` else `us-east-1`), requires `BLOB_ENDPOINT` for `r2`/`gcs`, and throws naming the exact missing variable. It must **never interpolate a secret value into an error message** — name the variable, not its content. Follow the `required()` helper style in `examples/rag-release-gate/src/config.ts`.

This function is called from inside the port factory, not at module scope — that is what makes the credential read lazy (ADR-0007).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-storage test`
Expected: PASS, 9 tests.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-storage
git commit -m "feat(storage): add blob DTOs and lazy provider config"
```

---

### Task 3: The injectable S3 port

**Files:**
- Create: `packages/tasks-storage/src/client.ts`
- Create: `packages/tasks-storage/src/retry.ts`
- Test: `packages/tasks-storage/test/client.test.ts`

**Interfaces:**
- Consumes: `StorageConfig`, `loadStorageConfig` (Task 2).
- Produces:
  - `StoragePort` with `put`, `get`, `presign`, `list`, `head`, `delete`
  - `StorageDeps { storage: StoragePort }`, `defaultDeps: StorageDeps`
  - `BLOB_RETRY: Retry`, `BLOB_NO_RETRY: Retry`

- [ ] **Step 1: Write `src/retry.ts`**

```ts
import type { Retry } from "@renderinc/sdk/workflows";

/**
 * General retry for blob operations, all of which are idempotent by key: `put`
 * overwrites the same key, `get`/`head`/`list` are reads, and `delete` on an
 * absent key succeeds. Backoff over ~1s, 2s, 4s.
 *
 * The AWS SDK's own retries are disabled (`maxAttempts: 1` in the port), so
 * this is the single source of truth and every attempt is one observable
 * durable run (ADR-0005).
 */
export const BLOB_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for `blob.presign`. Presigning is a local signing operation with
 * no network call to fail, and a retry would mint a second URL with a later
 * expiry — churning credentials for no benefit.
 */
export const BLOB_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
```

- [ ] **Step 2: Write `src/client.ts`**

Define `StoragePort` as the six-method interface over the DTOs from Task 2, then `s3Port(options?: { config?: StorageConfig; env?: NodeJS.ProcessEnv }): StoragePort` which:
- calls `loadStorageConfig(options.env)` **inside the factory**, not at module scope;
- constructs one `S3Client` with `{ region, endpoint, forcePathStyle: provider !== "s3", credentials: { accessKeyId, secretAccessKey }, maxAttempts: 1 }` — `forcePathStyle` is required for R2 and GCS, and `maxAttempts: 1` is the ADR-0005 requirement;
- maps every AWS response to the plain DTOs from Task 2 — never returns an AWS SDK object across the port (ADR-0003);
- converts `LastModified` (a `Date`) to `.toISOString()`;
- uses `getSignedUrl` from `@aws-sdk/s3-request-presigner` for `presign`.

`defaultDeps: StorageDeps = { storage: s3Port() }` — note `s3Port()` is called at module load, but it only *stores* options; `loadStorageConfig` must run on first use, so keep the `S3Client` construction lazy inside a memoized getter. Write it so that importing this module with **no env vars set does not throw**.

- [ ] **Step 3: Write the failing test proving the import is credential-free**

Create `packages/tasks-storage/test/client.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { BLOB_NO_RETRY, BLOB_RETRY } from "../src/retry.js";

describe("tasks-storage import safety", () => {
  it("imports without any BLOB_* env var set (ADR-0007 lazy credentials)", async () => {
    const saved = { ...process.env };
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("BLOB_")) delete process.env[key];
    }
    try {
      // A fresh import with no credentials present must not throw. If this
      // fails, loadStorageConfig is running at module scope instead of on first
      // use, and importing this pack for one task would demand another task's
      // secret.
      await expect(import("../src/client.js")).resolves.toBeDefined();
    } finally {
      process.env = saved;
    }
  });

  it("disables SDK retries in favour of the durable retry", () => {
    expect(BLOB_RETRY.maxRetries).toBe(3);
    expect(BLOB_NO_RETRY.maxRetries).toBe(0);
  });
});
```

- [ ] **Step 4: Run the tests**

Run: `pnpm -C packages/tasks-storage test`
Expected: PASS. If the import test fails, move the `loadStorageConfig` call into the memoized client getter — do not work around it by setting env vars in the test.

- [ ] **Step 5: Verify `maxAttempts: 1` is actually set**

Run:
```bash
grep -n "maxAttempts" packages/tasks-storage/src/client.ts
```
Expected: `maxAttempts: 1`. Its absence is a silent ADR-0005 violation — the SDK would retry three times inside one durable attempt, making retries unobservable.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-storage
git commit -m "feat(storage): add the injectable S3-compatible port and retry policies"
```

---

### Task 4: `blob.presign` — the ADR-0022 destination minter

**Files:**
- Create: `packages/tasks-storage/src/presign.ts`
- Modify: `packages/tasks-storage/src/index.ts`
- Test: `packages/tasks-storage/test/presign.test.ts`

**Interfaces:**
- Consumes: `PresignInput`, `PresignResult` (Task 2); `StorageDeps`, `defaultDeps`, `BLOB_NO_RETRY` (Task 3); `assertMediaDestination`, `MAX_INLINE_MEDIA_BYTES` from `@render-lab/media-contract`.
- Produces: `presignImpl(ctx, input, deps?)`, `presign` (name `blob.presign`). This is the task the rest of the repo has been waiting for — nothing currently mints a `MediaDestination`.

- [ ] **Step 1: Write the failing test**

Create `packages/tasks-storage/test/presign.test.ts`:
```ts
import { fakeCtx } from "@render-lab/test-utils";
import { assertMediaDestination } from "@render-lab/media-contract";
import { describe, expect, it, vi } from "vitest";
import { presignImpl } from "../src/presign.js";
import { presign } from "../src/index.js";
import { BLOB_NO_RETRY } from "../src/retry.js";
import type { StorageDeps } from "../src/client.js";

function deps(presignFn: unknown): StorageDeps {
  return { storage: { presign: presignFn } } as unknown as StorageDeps;
}

describe("blob.presign", () => {
  it("returns a valid ADR-0022 signedPut MediaDestination for a put", async () => {
    const signed = vi.fn().mockResolvedValue({
      url: "https://bucket.s3.amazonaws.com/k?X-Amz-Signature=abc",
      expiresAt: "2026-09-01T12:00:00.000Z",
    });

    const result = await presignImpl(
      fakeCtx(),
      { key: "reports/q3.pdf", method: "put", maxBytes: 5_000_000 },
      deps(signed),
    );

    expect(result.destination).toBeDefined();
    expect(result.destination?.kind).toBe("signedPut");
    expect(result.destination?.reference).toBe("reports/q3.pdf");
    expect(result.destination?.maxBytes).toBe(5_000_000);
    // The contract's own validator is the assertion that matters: this is the
    // shape every media-consuming pack expects.
    expect(() => assertMediaDestination(result.destination!)).not.toThrow();
  });

  it("returns a plain url for a get, not a destination", async () => {
    const signed = vi.fn().mockResolvedValue({
      url: "https://bucket.s3.amazonaws.com/k?X-Amz-Signature=abc",
      expiresAt: "2026-09-01T12:00:00.000Z",
    });
    const result = await presignImpl(
      fakeCtx(),
      { key: "k", method: "get" },
      deps(signed),
    );
    expect(result.url).toContain("https://");
    expect(result.destination).toBeUndefined();
  });

  it("rejects a non-https signed url rather than returning it", async () => {
    const signed = vi.fn().mockResolvedValue({
      url: "http://insecure.example.com/k",
      expiresAt: "2026-09-01T12:00:00.000Z",
    });
    await expect(
      presignImpl(fakeCtx(), { key: "k", method: "put", maxBytes: 1 }, deps(signed)),
    ).rejects.toThrow(/HTTPS/);
  });

  it("requires maxBytes for a put, since the contract requires it", async () => {
    await expect(
      presignImpl(fakeCtx(), { key: "k", method: "put" }, deps(vi.fn())),
    ).rejects.toThrow(/maxBytes/);
  });

  it("rejects an empty key, which would be a nonsense reference", async () => {
    await expect(
      presignImpl(fakeCtx(), { key: "  ", method: "get" }, deps(vi.fn())),
    ).rejects.toThrow(/key/);
  });

  it("never retries, because a retry would mint a second url", () => {
    expect(presign.name).toBe("blob.presign");
    expect(presign.retry).toEqual(BLOB_NO_RETRY);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm -C packages/tasks-storage test`
Expected: FAIL — cannot resolve `../src/presign.js`.

- [ ] **Step 3: Implement `src/presign.ts`**

Validate the key is non-blank; require `maxBytes` when `method === "put"`; call `deps.storage.presign`; for `put`, build `{ kind: "signedPut", reference: input.key, url, maxBytes, expiresAt }` and run it through `assertMediaDestination` before returning — reusing the contract's validator rather than re-implementing its rules is the point. For `get`, return `{ key, url, expiresAt }` with no destination.

The doc comment must state that `url` is a **bearer secret**: it must never be logged, and error messages must not include it (`assertMediaDestination` already follows that rule).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-storage test`
Expected: PASS, 6 tests.

- [ ] **Step 5: Re-export and commit**

Add `export { presign, presignImpl } from "./presign.js";` to `src/index.ts`, then:
```bash
git add packages/tasks-storage
git commit -m "feat(storage): add blob.presign, the first ADR-0022 destination minter"
```

---

### Task 5: `blob.put` and `blob.get`

**Files:**
- Create: `packages/tasks-storage/src/put.ts`, `packages/tasks-storage/src/get.ts`
- Modify: `packages/tasks-storage/src/index.ts`
- Test: `packages/tasks-storage/test/tasks.test.ts`

**Interfaces:**
- Consumes: Task 2 types, Task 3 port, `assertMediaSource` / `assertInlineByteCount` / `MAX_INLINE_MEDIA_BYTES` from `@render-lab/media-contract`.
- Produces: `putImpl`/`put` (`blob.put`), `getImpl`/`get` (`blob.get`), both under `BLOB_RETRY`.

- [ ] **Step 1: Write the failing tests**

Create `packages/tasks-storage/test/tasks.test.ts` covering:
- `blob.put` with a `dataUri` source: calls `assertMediaSource` first, decodes, uploads, returns `{ key, reference, bytes, contentType }`.
- `blob.put` with a `url` source: fetches through the port and uploads without ever materializing the bytes in a task result.
- `blob.put` rejects a `dataUri` over `MAX_INLINE_MEDIA_BYTES` with guidance naming the signed-PUT alternative.
- `blob.put` rejects a non-HTTPS url source (delegated to `assertMediaSource`).
- `blob.get` with `as: "url"` (the default) returns `{ kind: "url" }` and never base64.
- `blob.get` with `as: "base64"` under 1 MiB returns `{ kind: "base64" }` with correct `metadata.byteCount`.
- `blob.get` with `as: "base64"` over 1 MiB **throws**, pointing at `as: "url"` — the ADR-0022 cap.
- Both register as `blob.put` / `blob.get` under `BLOB_RETRY`.

Assert the oversize errors with `rejects.toThrow(/signed PUT|url/i)` so the guidance text is actually checked, not just the failure.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm -C packages/tasks-storage test`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `src/put.ts`**

Call `assertMediaSource(input.source)` **before** anything else, then branch on `source.kind`. `default:` must be an exhaustiveness `never` check, matching the style in `packages/media-contract/src/index.ts`.

- [ ] **Step 4: Implement `src/get.ts`**

Default `as` to `"url"`. Only when `as === "base64"` may bytes enter the result, and then only after `assertInlineByteCount` passes. The error for an oversize object must name `as: "url"` as the fix.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-storage test`
Expected: PASS.

- [ ] **Step 6: Verify no unbounded binary can cross a boundary**

Run:
```bash
grep -n "Buffer\|Uint8Array\|ReadableStream\|Blob" packages/tasks-storage/src/*.ts
```
Expected: `Buffer` appears only inside impls for decode/encode, never in an exported type. Any `ReadableStream` or `Blob` in a `*Result` type is an ADR-0003/0022 violation — fix it before committing.

- [ ] **Step 7: Commit**

```bash
git add packages/tasks-storage
git commit -m "feat(storage): add blob.put and blob.get with bounded media handoff"
```

---

### Task 6: `blob.list`, `blob.head`, `blob.delete`

**Files:**
- Create: `packages/tasks-storage/src/list.ts`, `head.ts`, `delete.ts`
- Modify: `packages/tasks-storage/src/index.ts`
- Test: `packages/tasks-storage/test/tasks.test.ts` (extend)

**Interfaces:**
- Consumes: Task 2 types, Task 3 port.
- Produces: `listImpl`/`list` (`blob.list`), `headImpl`/`head` (`blob.head`), `deleteImpl`/`delete` — **registered as `blob.delete`, exported as `deleteBlob`/`deleteBlobImpl`** because `delete` is a reserved word and cannot be a JS binding name.

- [ ] **Step 1: Write the failing tests**

Extend `test/tasks.test.ts` with: `blob.list` clamps `limit` to a documented cap (use 1000, matching `postgres.searchVectors`' cap) and returns `nextCursor: null` on the last page; `blob.head` returns `exists: false` with null fields for a missing key rather than throwing; `blob.delete` returns `deleted: true` for an absent key (idempotent, which is what makes `BLOB_RETRY` safe); and all three register under `BLOB_RETRY`.

- [ ] **Step 2: Run to verify they fail, implement, re-run**

Run `pnpm -C packages/tasks-storage test` before and after writing each file. `blob.list` must convert every `LastModified` `Date` to an ISO string.

- [ ] **Step 3: Verify the six names register exactly once**

Run:
```bash
grep -rhoE 'name: "blob\.[a-zA-Z]+"' packages/tasks-storage/src/*.ts | sort
grep -rhoE 'name: "[a-z][a-zA-Z]*\.[a-zA-Z]+"' packages/*/src/*.ts | sort | uniq -d
```
Expected: exactly `blob.delete`, `blob.get`, `blob.head`, `blob.list`, `blob.presign`, `blob.put`; and no output from the duplicate check.

- [ ] **Step 4: Commit**

```bash
git add packages/tasks-storage
git commit -m "feat(storage): add blob.list, blob.head, and blob.delete"
```

---

### Task 7: README, env contract, and a live test

**Files:**
- Modify: `packages/tasks-storage/README.md`
- Create: `packages/tasks-storage/test/tasks.live.test.ts`

**Interfaces:**
- Consumes: the six tasks.
- Produces: the documented env contract that Task 8's integrations and any example's `.env.example` derive from.

- [ ] **Step 1: Write the README**

Document the six tasks with retry policies; the env contract (`BLOB_PROVIDER`, `BLOB_BUCKET`, `BLOB_REGION`, `BLOB_ENDPOINT`, `BLOB_ACCESS_KEY_ID`, `BLOB_SECRET_ACCESS_KEY`) with the per-provider requirements; a worked R2 and GCS endpoint example; the 1 MiB inline cap and when to use `blob.presign` instead; and that **multipart upload is not supported in v1** — use `blob.presign` for large objects.

- [ ] **Step 2: Write the Tier 2 live test**

Create `test/tasks.live.test.ts` guarded by `describe.skipIf(!process.env.RUN_LIVE)`, doing a full round trip against a real bucket: `put` → `head` → `get` (url) → `list` (prefix) → `delete` → `head` (now `exists: false`). Follow the guard style in `packages/tasks-braintrust/test/tasks.live.test.ts`.

- [ ] **Step 3: Verify Tier 1 still needs no credentials**

Run:
```bash
env -u BLOB_BUCKET -u BLOB_ACCESS_KEY_ID -u BLOB_SECRET_ACCESS_KEY pnpm -C packages/tasks-storage test
```
Expected: PASS, and the live suite reported as skipped. If Tier 1 needs a credential, inject a fake instead (ADR-0010).

- [ ] **Step 4: Commit**

```bash
git add packages/tasks-storage
git commit -m "docs(storage): document the env contract; add the live round-trip test"
```

---

### Task 8: Resolve the three dangling references

**Files:**
- Modify: `packages/tasks-http/src/download.ts` (the doc comment), `packages/tasks-http/README.md:89-91`
- Create: `packages/tasks-render-postgres/src/snapshotToStorage.ts`
- Modify: `packages/tasks-render-postgres/src/index.ts`, `packages/tasks-render-postgres/package.json`
- Modify: `docs/task-surface-roadmap.md` (the `postgres.snapshotToStorage` and `cloudflare.uploadToR2` rows)
- Test: `packages/tasks-render-postgres/test/` (extend)

**Interfaces:**
- Consumes: `blob.put`, `blob.presign` from Tasks 4–5.
- Produces: `snapshotToStorageImpl`/`snapshotToStorage` (`postgres.snapshotToStorage`); corrected `tasks-http` docs.

- [ ] **Step 1: Correct the `http.download` composition note — do not wire it naively**

`downloadImpl` reads the body via `res.text()` and re-encodes to base64, which its own doc admits is "exact for text payloads". A UTF-8 decode/re-encode round trip **corrupts arbitrary binary**, so piping `http.download` output into `blob.put` would silently corrupt images and PDFs.

Change the note in `packages/tasks-http/src/download.ts` from:
```
 * it (streaming to a future `tasks-storage` is the intended composition). It
```
to:
```
 * it. For binary payloads use `blob.put` with a `{ kind: "url" }` MediaSource
 * instead: this task decodes the body as UTF-8 text before re-encoding, which
 * is exact for text but lossy for arbitrary bytes. It
```
and make the matching correction in `packages/tasks-http/README.md:89-91`.

- [ ] **Step 2: Verify the corruption claim before writing the note**

Run:
```bash
node -e 'const b=Buffer.from([0xff,0xfe,0x00,0x80]); const rt=Buffer.from(b.toString("utf8"),"utf8"); console.log(b.equals(rt) ? "lossless" : "LOSSY: " + b.length + " -> " + rt.length);'
```
Expected: `LOSSY`. If it somehow prints `lossless`, drop this step's note and wire `http.download` directly instead — but do not write a claim you have not run.

- [ ] **Step 3: Write the failing test for `postgres.snapshotToStorage`**

The task runs a query and writes the rows to a blob key as newline-delimited JSON, returning `{ key, rowCount, bytes }` — **never the rows themselves**, which is the whole point of a snapshot task. Test with both the `PostgresPort` fake and a `StoragePort` fake; assert an empty result set still writes an empty object and returns `rowCount: 0`.

- [ ] **Step 4: Implement it**

Add `@render-lab/tasks-storage` to `packages/tasks-render-postgres/package.json` dependencies. Follow the existing pgvector task files as the template. Per ADR-0030 delegation, call `putImpl` — not `ctx.run(put, …)` — so the snapshot is one durable run.

- [ ] **Step 5: Decide the `cloudflare.uploadToR2` row**

Read the roadmap row and `packages/tasks-cloudflare/src/` to see whether anything CF-specific (Workers bindings, custom domains on the bucket) justifies a separate task now that `blob.put` covers R2 via `BLOB_PROVIDER=r2`. If nothing does, strike the row and note that R2 is served by `tasks-storage`. Record whichever way you decide in the commit message — leaving the row unresolved is what this task exists to fix.

- [ ] **Step 6: Run everything**

Run:
```bash
pnpm -r build && pnpm -r test
```
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/tasks-http packages/tasks-render-postgres docs/task-surface-roadmap.md pnpm-lock.yaml
git commit -m "feat(storage): resolve the three dangling tasks-storage references"
```

---

### Task 9: ADR-0033 and roadmap

**Files:**
- Create: `docs/adr/0033-tasks-storage-blob-capability.md`
- Modify: `docs/adr/README.md`, `docs/task-surface-roadmap.md`, `catalog.md`

**Interfaces:**
- Consumes: the shipped pack.
- Produces: the recorded decision.

- [ ] **Step 1: Write the ADR**

Record: the four dangling references as the motivation; self-contained rather than a facade (ADR-0030); one S3-compatible path for all three providers; **the rejected alternative of hand-rolled SigV4 over `tasks-core`'s `createHttpClient`** — rejected because request signing is security-sensitive crypto with no upside to owning, and the `tasks-braintrust` no-SDK precedent applies to bearer-token REST, not signing; `maxAttempts: 1` for ADR-0005; multipart deferred; and that this pack is the first minter of ADR-0022 destinations.

- [ ] **Step 2: Add the index row, roadmap section, and catalog update**

```markdown
| [0033](0033-tasks-storage-blob-capability.md) | `tasks-storage` is a self-contained blob capability over one S3-compatible path for S3/R2/GCS, and the first minter of ADR-0022 signed-PUT destinations |
```
Add a `### tasks-storage` table under Capability packages listing the six tasks as ✅, and drop `tasks-storage` from the "not yet built" note.

- [ ] **Step 3: Verify no duplicate ADR numbers and commit**

Run:
```bash
ls docs/adr/*.md | grep -oE '/[0-9]{4}' | sort | uniq -d
```
Expected: no output.

```bash
git add docs/ catalog.md
git commit -m "docs(adr): 0033 — tasks-storage blob capability"
```

---

### Task 10: Register the package for npm publishing

**Files:**
- Modify: `.github/workflows/publish.yml` (the `package` input options)
- Modify: `packages/tasks-storage/package.json` (confirm metadata)

**Interfaces:**
- Consumes: the finished, tested package.
- Produces: a package the release workflow can publish. Until this lands, `tasks-storage` is unpublishable and `pnpm add @render-lab/tasks-storage` fails for anyone outside this repo.

Every package in this repo is published to npm under `@render-lab/*` via GitHub Actions Trusted Publishing (see `docs/publishing-packages.md`). A new package name has **no Trusted Publisher**, so its first release needs one manual bootstrap that later releases do not.

- [ ] **Step 1: Add the package to the workflow's options, in alphabetical order**

In `.github/workflows/publish.yml`, add to the `package` input `options` list:
```yaml
          - "@render-lab/tasks-storage"
```
The list is alphabetical — insert it in the right place rather than appending, so the dispatch dropdown stays readable.

- [ ] **Step 2: Confirm the package is publishable**

Run:
```bash
node -e 'const p=require("./packages/tasks-storage/package.json"); console.log({name:p.name,version:p.version,private:p.private,files:p.files,main:p.main})'
```
Expected: name `@render-lab/tasks-storage`, a version, `private` undefined, `files: ["dist"]`, `main: "./dist/index.js"`. A `private: true` or a missing `files` entry blocks or breaks publication.

- [ ] **Step 3: Verify the dependency order this package sits at**

`tasks-storage` depends on `tasks-core` and `media-contract`, both already published, so it publishes **after** them. Note that `tasks-render-postgres` gains a dependency on `tasks-storage` in Task 8, which moves it to a later level — check the dry run reflects that.

Run:
```bash
node scripts/publish-all.mjs --dry-run
```
Expected: `tasks-storage` appears at dependency level 2 or later — **after** every intra-repo package it depends on. Intra-repo deps are pinned to exact versions at publish time, so publishing a dependent before its dependency leaves `npm install` broken until the dependency lands.

- [ ] **Step 4: Bootstrap the Trusted Publisher (one time, needs npm auth)**

This step needs an interactive npm login and cannot be done by an agent. Follow `docs/publishing-packages.md` → "Bootstrapping a new package", trying `npm trust github` **before** a local publish:
```bash
npm trust github @render-lab/tasks-storage \
  --repo render-lab/render-tasks \
  --file publish.yml \
  --env npm-publish \
  --allow-publish \
  --yes
npm trust list @render-lab/tasks-storage
```
If npm rejects configuring trust for a name with no published versions, publish `0.1.0` locally first (`pnpm --filter @render-lab/tasks-storage publish --access public --no-git-checks`), then re-run the trust command.

**If you are an agent: stop here and hand this step to the user.** It requires interactive credentials, and it publishes to a public registry — an outward-facing, hard-to-reverse action that needs a human decision.

- [ ] **Step 5: Run the repo checks and commit**

Run:
```bash
pnpm -r build && pnpm -r test
```
Expected: PASS. The build regenerates the website catalog with the new package, so expect catalog changes in the diff and commit them.

```bash
git add .github/workflows/publish.yml packages/tasks-storage website/
git commit -m "chore(storage): register tasks-storage for npm publishing"
```

---

## Self-Review

**Spec coverage.** Six tasks → Tasks 4–6; one S3-compatible driver + `maxAttempts: 1` → Task 3; env contract read lazily → Tasks 2–3, with Task 3 Step 3 asserting import-without-credentials directly; ADR-0022 minting → Task 4; bounded inline media → Task 5; multipart deferred → documented in Tasks 7 and 9; the three follow-on integrations → Task 8; rejected SigV4 alternative → Task 9.

**Placeholders.** Tasks 2, 5, 6, 7 describe types and tests by their required behavior rather than pasting every line, because the DTO list is mechanical once the port is fixed — but each names the exact fields, the exact caps (1 MiB, 1000), and the exact commands. Tasks 3, 4, and 8 carry full code or exact before/after text for the parts where getting it wrong is silent: lazy credentials, destination validity, and the binary-corruption note.

**Type consistency.** `StorageDeps` is `{ storage: StoragePort }` in Tasks 3–6. `BLOB_RETRY`/`BLOB_NO_RETRY` are named identically throughout. `delete` is registered as `blob.delete` but bound as `deleteBlob` (Task 6) — flagged because the reserved word is a real trap. All timestamps are ISO strings, asserted in Tasks 2 and 6.

**One correction worth flagging to the reader:** Task 8 Step 1 changes what the spec implied. The spec said "wire `http.download` to stream into `blob.put`"; reading `downloadImpl` showed it round-trips bodies through UTF-8 text, so that composition would corrupt binary. The plan corrects the docs instead and routes binary through `blob.put` with a URL source, with Step 2 verifying the lossiness claim before anyone writes it down.
