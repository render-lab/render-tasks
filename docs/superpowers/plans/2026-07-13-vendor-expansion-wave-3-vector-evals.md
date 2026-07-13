# Vendor Expansion Wave 3: Vector Data and Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> `superpowers:subagent-driven-development` (recommended) or
> `superpowers:executing-plans` to implement this plan task by task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add complete Pinecone, Braintrust, and LangSmith task packs plus a
hermetic `rag-release-gate` example that composes vector retrieval, LLM
generation, automated evaluation, and release gates.

**Architecture:** Each package exposes 12 namespaced tasks backed by a narrow,
injectable vendor port. Pinecone uses its official SDK with retries disabled,
Braintrust uses direct REST calls, and LangSmith uses its SDK for stable resource
operations plus direct REST for APIs the JavaScript client does not expose
cleanly. Trigger, await, gate, and human-review stages remain separate durable
task runs.

**Tech stack:** TypeScript 7.0.2, Node.js 20.18.1 or later,
`@renderinc/sdk` 0.6.0, pnpm workspaces, Vitest 4.1.10,
`@pinecone-database/pinecone` 8.0.0, and `langsmith` 0.8.1.

## Global constraints

- Follow the package contract in [`AGENTS.md`](../../../AGENTS.md).
- Use Node.js 20.18.1 or later.
- Keep `@renderinc/sdk` at exactly `0.6.0` in `peerDependencies` and
  `devDependencies`.
- Use one namespaced task per file and export both the wrapped task and raw
  `*Impl`.
- Pass only JSON-serializable DTOs across task boundaries.
- Inject one vendor port per package and create the default client lazily.
- Disable Pinecone SDK retries with `maxRetries: 0`.
- Use direct Braintrust REST calls. Do not add the Braintrust SDK, CLI, or
  transpiler dependencies.
- Use the LangSmith SDK only behind `LangSmithPort`. Use REST for bulk run
  ingestion and annotation-queue operations.
- Read credentials only on first vendor call.
- Keep vendor retries disabled. Durable task retry policies are the only
  automatic retries.
- Retry reads, deterministic upserts, deletes, cancels, and convergent updates.
- Do not retry creates or launches that can duplicate work without a stable
  identity.
- Use fixed-interval durable retry for `pinecone.awaitImport`,
  `braintrust.awaitReview`, and `langsmith.awaitReview`.
- Treat repeated deletes and cancels as success when the resource is already
  absent or terminal.
- Keep every list, search, and result task bounded. Reject limits above 1,000
  items and reject serialized task results at or above 4 MB with guidance to
  lower the limit.
- Keep Tier 1 tests hermetic. Live tests remain opt-in behind `RUN_LIVE=1`.
- Do not mark any item in `docs/verification-tracker.md` as end-to-end verified
  unless a real vendor call succeeds.
- Add no ADR. This wave applies the accepted package, retry, webhook, and
  find-or-create rules without changing them.

---

## File map

### Pinecone package

Create:

- `packages/tasks-pinecone/package.json`
- `packages/tasks-pinecone/tsconfig.json`
- `packages/tasks-pinecone/README.md`
- `packages/tasks-pinecone/src/types.ts`
- `packages/tasks-pinecone/src/client.ts`
- `packages/tasks-pinecone/src/retry.ts`
- `packages/tasks-pinecone/src/index.ts`
- `packages/tasks-pinecone/src/provisionIndex.ts`
- `packages/tasks-pinecone/src/deleteIndex.ts`
- `packages/tasks-pinecone/src/createNamespace.ts`
- `packages/tasks-pinecone/src/listNamespaces.ts`
- `packages/tasks-pinecone/src/deleteNamespace.ts`
- `packages/tasks-pinecone/src/upsertVectors.ts`
- `packages/tasks-pinecone/src/fetchVectors.ts`
- `packages/tasks-pinecone/src/deleteVectors.ts`
- `packages/tasks-pinecone/src/search.ts`
- `packages/tasks-pinecone/src/startImport.ts`
- `packages/tasks-pinecone/src/awaitImport.ts`
- `packages/tasks-pinecone/src/cancelImport.ts`
- `packages/tasks-pinecone/test/tasks.test.ts`
- `packages/tasks-pinecone/test/client.test.ts`

Pinecone has no webhook files. Imports expose polling and cancellation.

### Braintrust package

Create:

- `packages/tasks-braintrust/package.json`
- `packages/tasks-braintrust/tsconfig.json`
- `packages/tasks-braintrust/README.md`
- `packages/tasks-braintrust/src/types.ts`
- `packages/tasks-braintrust/src/client.ts`
- `packages/tasks-braintrust/src/retry.ts`
- `packages/tasks-braintrust/src/index.ts`
- `packages/tasks-braintrust/src/ensureDataset.ts`
- `packages/tasks-braintrust/src/upsertDatasetRows.ts`
- `packages/tasks-braintrust/src/listDatasetRows.ts`
- `packages/tasks-braintrust/src/deleteDatasetRows.ts`
- `packages/tasks-braintrust/src/runEval.ts`
- `packages/tasks-braintrust/src/ensureExperiment.ts`
- `packages/tasks-braintrust/src/logExperimentResults.ts`
- `packages/tasks-braintrust/src/summarizeExperiment.ts`
- `packages/tasks-braintrust/src/gateExperiment.ts`
- `packages/tasks-braintrust/src/addFeedback.ts`
- `packages/tasks-braintrust/src/getReviewProgress.ts`
- `packages/tasks-braintrust/src/awaitReview.ts`
- `packages/tasks-braintrust/test/tasks.test.ts`
- `packages/tasks-braintrust/test/client.test.ts`

Braintrust has no webhook files because it does not publish a signed event
contract for this surface.

### LangSmith package

Create:

- `packages/tasks-langsmith/package.json`
- `packages/tasks-langsmith/tsconfig.json`
- `packages/tasks-langsmith/README.md`
- `packages/tasks-langsmith/src/types.ts`
- `packages/tasks-langsmith/src/client.ts`
- `packages/tasks-langsmith/src/retry.ts`
- `packages/tasks-langsmith/src/index.ts`
- `packages/tasks-langsmith/src/ensureDataset.ts`
- `packages/tasks-langsmith/src/upsertExamples.ts`
- `packages/tasks-langsmith/src/listExamples.ts`
- `packages/tasks-langsmith/src/ensureExperiment.ts`
- `packages/tasks-langsmith/src/logExperimentRuns.ts`
- `packages/tasks-langsmith/src/closeExperiment.ts`
- `packages/tasks-langsmith/src/getExperimentStats.ts`
- `packages/tasks-langsmith/src/gateExperiment.ts`
- `packages/tasks-langsmith/src/addFeedback.ts`
- `packages/tasks-langsmith/src/createComparison.ts`
- `packages/tasks-langsmith/src/startReview.ts`
- `packages/tasks-langsmith/src/awaitReview.ts`
- `packages/tasks-langsmith/src/webhooks/index.ts`
- `packages/tasks-langsmith/test/tasks.test.ts`
- `packages/tasks-langsmith/test/client.test.ts`
- `packages/tasks-langsmith/test/webhooks.test.ts`

The `./webhooks` export must remain registration-free. It imports only
`node:crypto`, types from `@render-lab/triggers`, and its own local types.

### Composition example

Create:

- `examples/rag-release-gate/package.json`
- `examples/rag-release-gate/tsconfig.json`
- `examples/rag-release-gate/README.md`
- `examples/rag-release-gate/.env.example`
- `examples/rag-release-gate/src/config.ts`
- `examples/rag-release-gate/src/pipeline.ts`
- `examples/rag-release-gate/src/main.ts`
- `examples/rag-release-gate/test/gate.test.ts`
- `examples/rag-release-gate/test/gate.live.test.ts`

Modify:

- `pnpm-lock.yaml`

## Shared JSON types

Each package defines these locally in `src/types.ts`. Do not create a new shared
package for three aliases:

```ts
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export interface GateThresholds {
  minimumScores?: Record<string, number>;
  maximumErrorRate?: number;
  minimumReviewed?: number;
}

export interface GateViolation {
  metric: string;
  actual: number | null;
  operator: ">=" | "<=";
  threshold: number;
}
```

A gate returns only a passing result. If any threshold is unmet, the raw
implementation throws an error beginning with `Release gate failed:` and includes
the JSON-serialized `GateViolation[]`. Gate tasks use zero retries. An unmet
quality threshold is a terminal release decision, not a transient vendor error.

## Prerequisite gate

Before Task 1, run:

```bash
node --version
node -p "require('./package.json').engines.node"
test -f docs/adr/0019-node-20-18-1-baseline.md
```

Expected: Node.js reports 20.18.1 or later, the root engine requires 20.18.1 or
later, and the Wave 2 baseline ADR exists. Stop if any check fails.

## Task 1: Build the Pinecone package foundation

**Milestone:** A reviewer can approve Pinecone DTOs, SDK isolation, retry policy,
and package metadata before reviewing task behavior.

**Files:**

- Create: `packages/tasks-pinecone/package.json`
- Create: `packages/tasks-pinecone/tsconfig.json`
- Create: `packages/tasks-pinecone/src/types.ts`
- Create: `packages/tasks-pinecone/src/client.ts`
- Create: `packages/tasks-pinecone/src/retry.ts`
- Create: `packages/tasks-pinecone/test/client.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `pollGate`, `awaitRetry`, and `GateState` from
  `@render-lab/tasks-core`, plus the Pinecone SDK with internal retries disabled.
- Produces: `PineconePort`, `PineconeDeps`, `pineconeSdkPort`, `defaultDeps`,
  Pinecone DTOs, and retry constants used by all 12 Pinecone task files.

- [ ] **Step 1: Install the current Pinecone SDK and package toolchain**

Run:

```bash
mkdir -p packages/tasks-pinecone/src packages/tasks-pinecone/test
pnpm --dir packages/tasks-pinecone init
pnpm add -C packages/tasks-pinecone @pinecone-database/pinecone@^8.0.0 '@render-lab/tasks-core@workspace:*'
pnpm add -C packages/tasks-pinecone -D @renderinc/sdk@0.6.0 @types/node@^26.1.1 typescript@^7.0.2 vitest@^4.1.10
```

Expected: pnpm creates the workspace package manifest and records Pinecone
8.0.0-compatible entries in `pnpm-lock.yaml`. Move `@renderinc/sdk` from
`dependencies` to exact `peerDependencies` and keep the exact dev dependency.

- [ ] **Step 2: Write the package manifest and TypeScript config**

Use this manifest contract:

```json
{
  "name": "@render-lab/tasks-pinecone",
  "version": "0.1.0",
  "description": "Durable Pinecone vector and import tasks for Render Workflows.",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "peerDependencies": {
    "@renderinc/sdk": "0.6.0"
  },
  "dependencies": {
    "@pinecone-database/pinecone": "^8.0.0",
    "@render-lab/tasks-core": "workspace:*"
  },
  "devDependencies": {
    "@renderinc/sdk": "0.6.0",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

`tsconfig.json` extends `../../tsconfig.base.json`, sets `outDir` to `dist`,
sets `rootDir` to `src`, and includes only `src`.

- [ ] **Step 3: Define exact Pinecone DTOs**

Write these public contracts in `src/types.ts`:

```ts
export type PineconeMetric = "cosine" | "dotproduct" | "euclidean";
export type PineconeCloud = "aws" | "gcp" | "azure";
export type IndexStatus =
  | "Initializing"
  | "ScalingUp"
  | "ScalingDown"
  | "Ready"
  | "Terminating"
  | "Unknown";
export type ImportStatus =
  | "Pending"
  | "InProgress"
  | "Completed"
  | "Failed"
  | "Cancelled"
  | "Unknown";

export interface MetadataFieldSchema {
  filterable: true;
}
export interface MetadataSchema {
  fields: Record<string, MetadataFieldSchema>;
}
export interface ProvisionIndexInput {
  name: string;
  dimension: number;
  metric: PineconeMetric;
  cloud: PineconeCloud;
  region: string;
  deletionProtection?: "enabled" | "disabled";
  tags?: Record<string, string>;
}
export interface IndexDTO {
  name: string;
  host: string;
  dimension: number;
  metric: PineconeMetric;
  cloud: PineconeCloud | null;
  region: string | null;
  status: IndexStatus;
  ready: boolean;
}
export interface DeleteIndexInput { name: string }
export interface DeleteIndexResult { name: string; deleted: true }
export interface CreateNamespaceInput {
  indexName: string;
  name: string;
  schema?: MetadataSchema;
}
export interface NamespaceDTO {
  name: string;
  recordCount: number | null;
  schema: MetadataSchema | null;
}
export interface ListNamespacesInput {
  indexName: string;
  prefix?: string;
  limit?: number;
  paginationToken?: string;
}
export interface ListNamespacesResult {
  namespaces: NamespaceDTO[];
  nextPaginationToken: string | null;
  totalCount: number | null;
}
export interface DeleteNamespaceInput { indexName: string; name: string }
export interface DeleteNamespaceResult {
  indexName: string;
  name: string;
  deleted: true;
}
export interface SparseValues { indices: number[]; values: number[] }
export interface VectorDTO {
  id: string;
  values: number[];
  sparseValues?: SparseValues;
  metadata?: JsonObject;
}
export interface UpsertVectorsInput {
  indexName: string;
  namespace?: string;
  vectors: VectorDTO[];
}
export interface UpsertVectorsResult { upsertedCount: number }
export interface FetchVectorsInput {
  indexName: string;
  namespace?: string;
  ids: string[];
}
export interface FetchVectorsResult {
  namespace: string;
  vectors: Record<string, VectorDTO>;
}
export type DeleteVectorsInput =
  | { indexName: string; namespace?: string; ids: string[] }
  | { indexName: string; namespace?: string; deleteAll: true }
  | { indexName: string; namespace?: string; filter: JsonObject };
export interface DeleteVectorsResult { deleted: true }
export type SearchInput =
  | {
      indexName: string;
      namespace?: string;
      vector: number[];
      topK: number;
      filter?: JsonObject;
      includeValues?: boolean;
      includeMetadata?: boolean;
    }
  | {
      indexName: string;
      namespace?: string;
      id: string;
      topK: number;
      filter?: JsonObject;
      includeValues?: boolean;
      includeMetadata?: boolean;
    };
export interface SearchMatchDTO {
  id: string;
  score: number;
  values?: number[];
  metadata?: JsonObject;
}
export interface SearchResult {
  namespace: string;
  matches: SearchMatchDTO[];
}
export interface StartImportInput {
  indexName: string;
  uri: string;
  errorMode?: "abort" | "continue";
  integration?: string;
}
export interface ImportDTO {
  id: string;
  uri: string;
  status: ImportStatus;
  createdAt: string | null;
  finishedAt: string | null;
  percentComplete: number | null;
  error: string | null;
}
export interface AwaitImportInput { indexName: string; importId: string }
export interface CancelImportInput { indexName: string; importId: string }
export interface CancelImportResult {
  indexName: string;
  importId: string;
  cancelled: true;
}
```

Validate that index dimensions, vector values, and sparse index/value arrays are
nonempty and consistent. Cap an upsert at 1,000 vectors, a fetch at 1,000 IDs,
and search `topK` at 1,000.

- [ ] **Step 4: Write failing Pinecone client tests**

In `test/client.test.ts`, inject a fake Pinecone SDK factory and verify:

```ts
it("constructs Pinecone lazily with retries disabled", async () => {
  const createClient = vi.fn(() => fakeSdk);
  const port = pineconeSdkPort({
    env: { PINECONE_API_KEY: "pc_test" },
    createClient,
  });
  expect(createClient).not.toHaveBeenCalled();
  await port.describeIndex("docs");
  expect(createClient).toHaveBeenCalledWith({
    apiKey: "pc_test",
    maxRetries: 0,
  });
});
```

Also test a missing `PINECONE_API_KEY`, raw SDK-to-DTO mapping, host lookup before
data-plane calls, exact-name find-or-create, immutable mismatch rejection,
namespace pagination mapping, `404` delete normalization, and import status
mapping.

- [ ] **Step 5: Run the client tests to verify they fail**

Run: `pnpm -C packages/tasks-pinecone test -- client.test.ts`

Expected: FAIL because `src/client.ts` does not exist.

- [ ] **Step 6: Implement the Pinecone port**

Define this exact port:

```ts
export interface PineconePort {
  ensureIndex(input: ProvisionIndexInput): Promise<IndexDTO>;
  describeIndex(name: string): Promise<IndexDTO>;
  deleteIndex(name: string): Promise<void>;
  createNamespace(input: CreateNamespaceInput): Promise<NamespaceDTO>;
  listNamespaces(input: ListNamespacesInput): Promise<ListNamespacesResult>;
  deleteNamespace(indexName: string, name: string): Promise<void>;
  upsertVectors(input: UpsertVectorsInput): Promise<number>;
  fetchVectors(input: FetchVectorsInput): Promise<FetchVectorsResult>;
  deleteVectors(input: DeleteVectorsInput): Promise<void>;
  search(input: SearchInput): Promise<SearchResult>;
  startImport(input: StartImportInput): Promise<ImportDTO>;
  getImport(indexName: string, importId: string): Promise<ImportDTO>;
  cancelImport(indexName: string, importId: string): Promise<void>;
}
export interface PineconeDeps { pinecone: PineconePort }
```

`ensureIndex` calls `describeIndex`. It creates only on not found. Existing
indexes must match `dimension`, `metric`, `cloud`, and `region`; otherwise throw
`Pinecone index "<name>" exists with incompatible immutable settings:` followed
by the mismatches. Construct `Pinecone` only inside the first port method call
with `{ apiKey, maxRetries: 0 }`. Resolve each data-plane index by
`describeIndex(indexName).host`, then call `sdk.index({ host })`.

- [ ] **Step 7: Define retry and status classifiers**

Use:

```ts
export const PINECONE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const PINECONE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
export const PINECONE_PROVISION_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 20 * 60 * 1_000,
});
export const PINECONE_IMPORT_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 24 * 60 * 60 * 1_000,
});
```

`classifyIndex` returns `done` only for `Ready`, `fail` for `Terminating`, and
`wait` otherwise. `classifyImport` returns `done` for `Completed`, `fail` for
`Failed` or `Cancelled`, and `wait` otherwise. Use exhaustive `switch`
statements with a `never` default.

- [ ] **Step 8: Run the Pinecone foundation tests**

Run:

```bash
pnpm -C packages/tasks-pinecone test -- client.test.ts
pnpm -C packages/tasks-pinecone typecheck
```

Expected: both commands exit 0. Vitest reports all client tests passing.

- [ ] **Step 9: Commit the Pinecone foundation milestone**

```bash
git add packages/tasks-pinecone pnpm-lock.yaml
git commit -m "feat(pinecone): add package contracts and client"
```

## Task 2: Implement all 12 Pinecone tasks

**Milestone:** The Pinecone package is independently buildable, testable, and
documented.

**Files:**

- Create: all 12 task files listed under **Pinecone package**
- Create: `packages/tasks-pinecone/src/index.ts`
- Create: `packages/tasks-pinecone/test/tasks.test.ts`
- Create: `packages/tasks-pinecone/README.md`

**Interfaces:**

- Consumes: `PineconeDeps` and DTOs from Task 1.
- Produces: 12 wrapped tasks and 12 raw implementations.

- [ ] **Step 1: Write failing tests for every Pinecone task**

Use injected fakes. Cover this exact behavior matrix:

| Task | Success assertion | Required edge assertion |
| --- | --- | --- |
| `provisionIndex` | Returns a ready `IndexDTO` | Throws a polling message while initializing and an incompatibility error on immutable mismatch |
| `deleteIndex` | Returns `{ name, deleted: true }` | A missing index is success |
| `createNamespace` | Returns mapped namespace | Rejects an empty name and retries a same-name conflict by describing it |
| `listNamespaces` | Preserves page token and total | Rejects `limit > 1_000` |
| `deleteNamespace` | Returns a normalized delete result | A missing namespace is success |
| `upsertVectors` | Returns the port count | Rejects duplicate IDs and dimension-inconsistent vectors |
| `fetchVectors` | Returns a record keyed by ID | Rejects more than 1,000 IDs |
| `deleteVectors` | Passes one discriminated mode | Rejects zero or multiple delete modes |
| `search` | Maps score, values, and metadata | Rejects both `id` and `vector`, neither selector, or `topK > 1_000` |
| `startImport` | Returns import identity and status | Uses zero retries |
| `awaitImport` | Returns completed import | Distinguishes in-progress, failed, and cancelled errors |
| `cancelImport` | Returns normalized cancellation | Already terminal or absent is success |

Assert the wrapped task names and retry constants by importing every export from
`src/index.ts`.

- [ ] **Step 2: Run the task tests to verify they fail**

Run: `pnpm -C packages/tasks-pinecone test -- tasks.test.ts`

Expected: FAIL with unresolved imports for the 12 task files.

- [ ] **Step 3: Implement provisioning and lifecycle tasks**

Use `pollGate` in `provisionIndexImpl`:

```ts
export async function provisionIndexImpl(
  input: ProvisionIndexInput,
  deps: PineconeDeps = defaultDeps,
): Promise<IndexDTO> {
  let latest: IndexDTO | undefined;
  await pollGate({
    state: async () => {
      latest = await deps.pinecone.ensureIndex(input);
      return classifyIndex(latest.status);
    },
    onDone: async () => undefined,
    waitMessage: `Pinecone index "${input.name}" is still provisioning`,
    failMessage: `Pinecone index "${input.name}" entered terminal status ${latest?.status}`,
  });
  return latest!;
}
export const provisionIndex = task(
  { name: "pinecone.provisionIndex", retry: PINECONE_PROVISION_RETRY },
  provisionIndexImpl,
);
```

Implement `deleteIndex`, `createNamespace`, `listNamespaces`, and
`deleteNamespace` as thin validation and port-delegation tasks. Use
`PINECONE_RETRY` because their replay is convergent.

- [ ] **Step 4: Implement vector tasks**

Implement `upsertVectors`, `fetchVectors`, `deleteVectors`, and `search`. Upserts
use `PINECONE_RETRY` because stable vector IDs overwrite the same records.
Deletes and reads use `PINECONE_RETRY`. Validate serialized outputs before
returning them.

- [ ] **Step 5: Implement import lifecycle tasks**

`startImport` uses `PINECONE_NO_RETRY`. `awaitImportImpl` calls `getImport` once
per durable attempt and uses `pollGate` with `PINECONE_IMPORT_RETRY`.
`cancelImport` uses `PINECONE_RETRY`; the port converts not found and already
terminal responses to success.

- [ ] **Step 6: Export the complete package surface**

`src/index.ts` exports all DTOs, port constructors and types, four retry
constants, both classifiers, and every wrapped/raw task pair. Importing the root
registers exactly:

```text
pinecone.provisionIndex
pinecone.deleteIndex
pinecone.createNamespace
pinecone.listNamespaces
pinecone.deleteNamespace
pinecone.upsertVectors
pinecone.fetchVectors
pinecone.deleteVectors
pinecone.search
pinecone.startImport
pinecone.awaitImport
pinecone.cancelImport
```

- [ ] **Step 7: Document Pinecone**

The README must include:

- Installation and peer dependency requirements.
- A 12-row task table with input, output, retry, and idempotency behavior.
- Serverless-only namespace behavior.
- Stable vector ID and index-name requirements.
- Provision find-or-create and immutable-setting validation.
- Import trigger, await, and cancel examples.
- The 1,000-item and 4 MB limits.
- An environment table with required `PINECONE_API_KEY`.
- A statement that the key is read lazily and SDK retries are disabled.
- A statement that the package has no webhook adapter because imports are
  polled.

- [ ] **Step 8: Verify the Pinecone package**

Run:

```bash
pnpm -C packages/tasks-pinecone build
pnpm -C packages/tasks-pinecone test
pnpm -C packages/tasks-pinecone typecheck
```

Expected: all three commands exit 0. Vitest reports the client and 12-task suites
passing.

- [ ] **Step 9: Commit the complete Pinecone package**

```bash
git add packages/tasks-pinecone
git commit -m "feat(pinecone): add durable vector and import tasks"
```

## Task 3: Build the Braintrust package foundation

**Milestone:** A reviewer can approve Braintrust's REST boundary, DTOs, retry
classification, and package metadata independently.

**Files:**

- Create: `packages/tasks-braintrust/package.json`
- Create: `packages/tasks-braintrust/tsconfig.json`
- Create: `packages/tasks-braintrust/src/types.ts`
- Create: `packages/tasks-braintrust/src/client.ts`
- Create: `packages/tasks-braintrust/src/retry.ts`
- Create: `packages/tasks-braintrust/test/client.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `createHttpClient`, `FetchLike`, and `awaitRetry` from
  `@render-lab/tasks-core`.
- Produces: `BraintrustPort`, `BraintrustDeps`, `braintrustFetchPort`,
  `defaultDeps`, DTOs, and retry constants.

- [ ] **Step 1: Create package metadata**

The package has no vendor dependency:

```json
{
  "name": "@render-lab/tasks-braintrust",
  "version": "0.1.0",
  "description": "Durable Braintrust dataset, evaluation, experiment, and review tasks for Render Workflows.",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "peerDependencies": {
    "@renderinc/sdk": "0.6.0"
  },
  "dependencies": {
    "@render-lab/tasks-core": "workspace:*"
  },
  "devDependencies": {
    "@renderinc/sdk": "0.6.0",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

Use the same focused `tsconfig.json` shape as Pinecone.

- [ ] **Step 2: Define exact Braintrust DTOs**

Write:

```ts
export interface DatasetDTO {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
}
export interface EnsureDatasetInput {
  projectId: string;
  name: string;
  description?: string;
}
export interface DatasetRowDTO {
  id: string;
  input: JsonValue;
  expected?: JsonValue;
  metadata?: JsonObject;
  tags?: string[];
}
export interface UpsertDatasetRowsInput {
  datasetId: string;
  rows: DatasetRowDTO[];
}
export interface UpsertDatasetRowsResult { rowIds: string[] }
export interface ListDatasetRowsInput {
  datasetId: string;
  limit?: number;
  cursor?: string;
}
export interface ListDatasetRowsResult {
  rows: DatasetRowDTO[];
  nextCursor: string | null;
}
export interface DeleteDatasetRowsInput {
  datasetId: string;
  rowIds: string[];
}
export interface DeleteDatasetRowsResult { deletedRowIds: string[] }
export interface SavedFunctionRef {
  functionId: string;
  version?: string;
}
export interface RunEvalInput {
  projectId: string;
  datasetId: string;
  task: SavedFunctionRef;
  scores: SavedFunctionRef[];
  experimentName?: string;
  metadata?: JsonObject;
  repoCommit?: string;
}
export interface ScoreSummaryDTO {
  score: number | null;
  diff: number | null;
  improvements: number;
  regressions: number;
}
export interface MetricSummaryDTO {
  metric: number | null;
  unit: string | null;
}
export interface ExperimentSummaryDTO {
  projectName: string;
  experimentName: string;
  experimentId: string;
  experimentUrl: string;
  comparisonExperimentName: string | null;
  scores: Record<string, ScoreSummaryDTO>;
  metrics: Record<string, MetricSummaryDTO>;
}
export interface ExperimentDTO {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  baseExperimentId: string | null;
}
export interface EnsureExperimentInput {
  projectId: string;
  name: string;
  description?: string;
  baseExperimentId?: string;
}
export interface ExperimentResultRowDTO {
  id: string;
  input: JsonValue;
  output: JsonValue;
  expected?: JsonValue;
  scores?: Record<string, number>;
  metrics?: Record<string, number>;
  metadata?: JsonObject;
  tags?: string[];
}
export interface LogExperimentResultsInput {
  experimentId: string;
  rows: ExperimentResultRowDTO[];
}
export interface LogExperimentResultsResult { rowIds: string[] }
export interface SummarizeExperimentInput {
  experimentId: string;
  comparisonExperimentId?: string;
}
export interface GateExperimentInput extends SummarizeExperimentInput {
  thresholds: GateThresholds;
  reviewScoreKey?: string;
}
export interface GateExperimentResult {
  passed: true;
  summary: ExperimentSummaryDTO;
}
export interface AddFeedbackInput {
  experimentId: string;
  rowId: string;
  scores?: Record<string, number | null>;
  comment?: string;
  source?: "app" | "api";
}
export interface AddFeedbackResult {
  experimentId: string;
  rowId: string;
  applied: true;
}
export interface GetReviewProgressInput {
  experimentId: string;
  scoreKey: string;
}
export interface ReviewProgressDTO {
  experimentId: string;
  scoreKey: string;
  reviewed: number;
  total: number;
  pending: number;
  complete: boolean;
}
export interface AwaitReviewInput extends GetReviewProgressInput {
  minimumReviewed?: number;
}
```

Require one to 1,000 rows per write, stable nonempty row IDs, scores in `[0, 1]`,
one to 1,000 IDs per delete, and list limits from one to 1,000.

- [ ] **Step 3: Write failing Braintrust client tests**

Verify lazy `BRAINTRUST_API_KEY` access, optional
`BRAINTRUST_API_URL` defaulting to `https://api.braintrust.dev`, Bearer auth,
dataset find-or-create by `project_id + name`, stable event IDs,
`_object_delete: true`, eval function references, experiment find-or-create,
summary mapping, feedback mapping, and parameterized BTQL.

The review query builder must escape SQL identifiers and literals and count only
root rows:

```ts
function sqlIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}
function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
const query = `
SELECT
  sum(CASE WHEN scores.${sqlIdentifier(input.scoreKey)} IS NOT NULL THEN 1 ELSE 0 END) AS reviewed,
  sum(CASE WHEN is_root THEN 1 ELSE 0 END) AS total
FROM experiment(${sqlString(input.experimentId)})
`;
```

- [ ] **Step 4: Run client tests to verify they fail**

Run: `pnpm -C packages/tasks-braintrust test -- client.test.ts`

Expected: FAIL because `braintrustFetchPort` is not defined.

- [ ] **Step 5: Implement the Braintrust REST port**

Define:

```ts
export interface BraintrustPort {
  ensureDataset(input: EnsureDatasetInput): Promise<DatasetDTO>;
  upsertDatasetRows(input: UpsertDatasetRowsInput): Promise<string[]>;
  listDatasetRows(input: ListDatasetRowsInput): Promise<ListDatasetRowsResult>;
  deleteDatasetRows(input: DeleteDatasetRowsInput): Promise<void>;
  runEval(input: RunEvalInput): Promise<ExperimentSummaryDTO>;
  ensureExperiment(input: EnsureExperimentInput): Promise<ExperimentDTO>;
  logExperimentResults(input: LogExperimentResultsInput): Promise<string[]>;
  summarizeExperiment(
    input: SummarizeExperimentInput,
  ): Promise<ExperimentSummaryDTO>;
  addFeedback(input: AddFeedbackInput): Promise<void>;
  getReviewProgress(
    input: GetReviewProgressInput,
  ): Promise<ReviewProgressDTO>;
}
export interface BraintrustDeps { braintrust: BraintrustPort }
```

Use these REST operations:

- `GET /v1/dataset?project_id=...&dataset_name=...`
- `POST /v1/dataset`
- `POST /v1/dataset/{id}/insert`
- `POST /v1/dataset/{id}/fetch`
- `POST /v1/eval` with `stream: false`
- `GET /v1/experiment?project_id=...&experiment_name=...`
- `POST /v1/experiment`
- `POST /v1/experiment/{id}/insert`
- `GET /v1/experiment/{id}/summarize?summarize_scores=true`
- `POST /v1/experiment/{id}/feedback`
- `POST /btql` with `{ query, fmt: "json" }`

Map `task` and each score as `{ function_id, version }`. Set
`repo_info: { commit }` only when `repoCommit` is present.

- [ ] **Step 6: Define Braintrust retries**

```ts
export const BRAINTRUST_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const BRAINTRUST_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
export const BRAINTRUST_REVIEW_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 7 * 24 * 60 * 60 * 1_000,
});
```

Use `BRAINTRUST_NO_RETRY` only for `runEval` and `gateExperiment`.
Find-or-create, stable-row writes, feedback updates, reads, and deletes use
`BRAINTRUST_RETRY`. `awaitReview` uses `BRAINTRUST_REVIEW_RETRY`.

- [ ] **Step 7: Verify and commit the Braintrust foundation**

Run:

```bash
pnpm -C packages/tasks-braintrust test -- client.test.ts
pnpm -C packages/tasks-braintrust typecheck
```

Expected: both commands exit 0.

```bash
git add packages/tasks-braintrust pnpm-lock.yaml
git commit -m "feat(braintrust): add package contracts and REST client"
```

## Task 4: Implement all 12 Braintrust tasks

**Milestone:** The Braintrust package is independently buildable, testable, and
documented.

**Files:**

- Create: all 12 Braintrust task files
- Create: `packages/tasks-braintrust/src/index.ts`
- Create: `packages/tasks-braintrust/test/tasks.test.ts`
- Create: `packages/tasks-braintrust/README.md`

**Interfaces:**

- Consumes: `BraintrustPort`, DTOs, and retry constants from Task 3.
- Produces: 12 wrapped tasks and 12 raw implementations.

- [ ] **Step 1: Write failing tests for every Braintrust task**

Cover:

| Task | Success assertion | Required edge assertion |
| --- | --- | --- |
| `ensureDataset` | Returns existing or created dataset | Same project/name does not create twice |
| `upsertDatasetRows` | Preserves input row-ID order | Rejects missing or duplicate stable IDs |
| `listDatasetRows` | Maps rows and cursor | Rejects `limit > 1_000` and oversized output |
| `deleteDatasetRows` | Returns all requested IDs | Empty IDs and missing rows remain idempotent |
| `runEval` | Sends saved function references and maps summary | Rejects no scorers and uses zero retries |
| `ensureExperiment` | Finds by project/name | Rejects a conflicting base experiment |
| `logExperimentResults` | Preserves stable row IDs | Rejects scores outside `[0, 1]` |
| `summarizeExperiment` | Maps score and metric summaries | Includes optional comparison experiment |
| `gateExperiment` | Returns only when every threshold passes | Throws exact violations for low scores, high error rate, and low review count |
| `addFeedback` | Applies scores/comment to one stable row | Rejects an empty feedback payload |
| `getReviewProgress` | Returns reviewed, total, pending, and complete | `total = 0` is not complete |
| `awaitReview` | Returns when complete and minimum is met | Throws a polling message while pending |

- [ ] **Step 2: Run task tests to verify they fail**

Run: `pnpm -C packages/tasks-braintrust test -- tasks.test.ts`

Expected: FAIL with unresolved imports for Braintrust task files.

- [ ] **Step 3: Implement dataset and eval tasks**

Implement `ensureDataset`, `upsertDatasetRows`, `listDatasetRows`,
`deleteDatasetRows`, and `runEval` as validated port calls. `runEval` must not
accept JavaScript callbacks or source code. Only `SavedFunctionRef` values cross
the task boundary.

- [ ] **Step 4: Implement experiment and gate tasks**

`ensureExperiment` and `logExperimentResults` are replay-safe because names and
row IDs are stable. `summarizeExperiment` is read-only.

`gateExperimentImpl` gets one summary and derives:

- Each named score from `summary.scores[key].score`.
- `error_rate` from `summary.metrics.error_rate.metric`.
- Reviewed count from
  `deps.braintrust.getReviewProgress({ experimentId, scoreKey: reviewScoreKey })`
  when `minimumReviewed` is set.

Missing metrics produce violations with `actual: null`. Throw once if violations
exist. Require `reviewScoreKey` when `minimumReviewed` is set. Do not poll or
mutate vendor state.

- [ ] **Step 5: Implement feedback and review tasks**

`addFeedback` treats the tuple `(experimentId, rowId, score key)` as a
convergent update. `getReviewProgress` returns `complete: total > 0 &&
reviewed >= total`. `awaitReview` calls the same port method once per attempt and
uses `pollUntil` to rethrow until `complete` and `reviewed >= minimumReviewed`.

- [ ] **Step 6: Export exactly 12 tasks**

The package root registers:

```text
braintrust.ensureDataset
braintrust.upsertDatasetRows
braintrust.listDatasetRows
braintrust.deleteDatasetRows
braintrust.runEval
braintrust.ensureExperiment
braintrust.logExperimentResults
braintrust.summarizeExperiment
braintrust.gateExperiment
braintrust.addFeedback
braintrust.getReviewProgress
braintrust.awaitReview
```

- [ ] **Step 7: Document Braintrust**

The README includes installation, a 12-task table, direct REST rationale, saved
function references, stable row IDs, eval zero-retry behavior, gate threshold
semantics, BTQL-backed review progress, seven-day review polling, 1,000-item and
4 MB limits, and no webhook adapter. Its environment table contains:

| Variable | Required | Purpose |
| --- | --- | --- |
| `BRAINTRUST_API_KEY` | Yes | Authenticates the first Braintrust API call |
| `BRAINTRUST_API_URL` | No | Overrides `https://api.braintrust.dev` for self-hosted or test endpoints |

- [ ] **Step 8: Verify and commit Braintrust**

Run:

```bash
pnpm -C packages/tasks-braintrust build
pnpm -C packages/tasks-braintrust test
pnpm -C packages/tasks-braintrust typecheck
```

Expected: all commands exit 0 and Vitest reports client plus 12-task coverage.

```bash
git add packages/tasks-braintrust
git commit -m "feat(braintrust): add durable evaluation and review tasks"
```

## Task 5: Build the LangSmith package foundation

**Milestone:** A reviewer can approve the SDK/REST seam, stable identities,
DTOs, retry rules, and package exports before reviewing task implementations.

**Files:**

- Create: `packages/tasks-langsmith/package.json`
- Create: `packages/tasks-langsmith/tsconfig.json`
- Create: `packages/tasks-langsmith/src/types.ts`
- Create: `packages/tasks-langsmith/src/client.ts`
- Create: `packages/tasks-langsmith/src/retry.ts`
- Create: `packages/tasks-langsmith/test/client.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `createHttpClient`, `FetchLike`, and `awaitRetry`.
- Produces: `LangSmithPort`, `LangSmithDeps`, `langSmithHybridPort`,
  `defaultDeps`, DTOs, and retries.

- [ ] **Step 1: Add current LangSmith metadata**

Use:

```json
{
  "name": "@render-lab/tasks-langsmith",
  "version": "0.1.0",
  "description": "Durable LangSmith dataset, experiment, comparison, review, and Engine webhook tools for Render Workflows.",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./webhooks": {
      "types": "./dist/webhooks/index.d.ts",
      "import": "./dist/webhooks/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "peerDependencies": {
    "@render-lab/triggers": "workspace:*",
    "@renderinc/sdk": "0.6.0"
  },
  "peerDependenciesMeta": {
    "@render-lab/triggers": { "optional": true }
  },
  "dependencies": {
    "@render-lab/tasks-core": "workspace:*",
    "langsmith": "^0.8.1"
  },
  "devDependencies": {
    "@render-lab/triggers": "workspace:*",
    "@renderinc/sdk": "0.6.0",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

- [ ] **Step 2: Define exact LangSmith DTOs**

Write:

```ts
export interface DatasetDTO {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
}
export interface EnsureDatasetInput {
  name: string;
  description?: string;
}
export interface ExampleDTO {
  id: string;
  datasetId: string;
  inputs: JsonObject;
  outputs?: JsonObject;
  metadata?: JsonObject;
  createdAt: string;
}
export interface UpsertExampleDTO {
  id: string;
  inputs: JsonObject;
  outputs?: JsonObject;
  metadata?: JsonObject;
}
export interface UpsertExamplesInput {
  datasetId: string;
  examples: UpsertExampleDTO[];
}
export interface UpsertExamplesResult { exampleIds: string[] }
export interface ListExamplesInput {
  datasetId: string;
  limit?: number;
  offset?: number;
  metadata?: JsonObject;
}
export interface ListExamplesResult {
  examples: ExampleDTO[];
  nextOffset: number | null;
}
export interface ExperimentDTO {
  id: string;
  name: string;
  referenceDatasetId: string;
  description: string | null;
  startTime: string;
  endTime: string | null;
}
export interface EnsureExperimentInput {
  name: string;
  referenceDatasetId: string;
  description?: string;
  metadata?: JsonObject;
}
export interface ExperimentRunDTO {
  id: string;
  traceId: string;
  name: string;
  runType: "chain" | "llm" | "tool" | "retriever" | "embedding" | "prompt" | "parser";
  inputs: JsonObject;
  outputs?: JsonObject;
  error?: string;
  startTime: string;
  endTime: string;
  referenceExampleId?: string;
  metadata?: JsonObject;
}
export interface LogExperimentRunsInput {
  experimentId: string;
  runs: ExperimentRunDTO[];
}
export interface LogExperimentRunsResult { runIds: string[] }
export interface CloseExperimentInput {
  experimentId: string;
  endTime?: string;
}
export interface CloseExperimentResult {
  experimentId: string;
  endTime: string;
  closed: true;
}
export interface FeedbackStatsDTO {
  key: string;
  count: number;
  mean: number | null;
}
export interface ExperimentStatsDTO {
  experimentId: string;
  runCount: number;
  errorRate: number;
  latencyP50: number | null;
  latencyP99: number | null;
  totalTokens: number | null;
  totalCost: number | null;
  feedback: Record<string, FeedbackStatsDTO>;
}
export interface GetExperimentStatsInput { experimentId: string }
export interface GateExperimentInput {
  experimentId: string;
  thresholds: GateThresholds;
}
export interface GateExperimentResult {
  passed: true;
  stats: ExperimentStatsDTO;
}
export interface AddFeedbackInput {
  feedbackId: string;
  runId: string;
  key: string;
  score?: number;
  value?: JsonValue;
  comment?: string;
}
export interface AddFeedbackResult {
  feedbackId: string;
  runId: string;
  applied: true;
}
export interface CreateComparisonInput {
  comparisonId: string;
  name: string;
  experimentIds: string[];
  referenceDatasetId: string;
  description?: string;
  metadata?: JsonObject;
}
export interface ComparisonDTO {
  id: string;
  name: string;
  experimentIds: string[];
  referenceDatasetId: string;
  createdAt: string;
}
export interface StartReviewInput {
  queueName: string;
  runIds: string[];
  feedbackKeys: string[];
  description?: string;
  rubricInstructions?: string;
}
export interface StartReviewResult {
  queueId: string;
  runIds: string[];
  feedbackKeys: string[];
}
export interface AwaitReviewInput {
  queueId: string;
  runIds: string[];
  feedbackKeys: string[];
}
export interface ReviewProgressDTO {
  queueId: string;
  reviewedRunIds: string[];
  pendingRunIds: string[];
  complete: boolean;
}
```

Require stable IDs for every example, run, feedback item, and comparison. Accept
one to 1,000 objects per bulk task. Scores must be in `[0, 1]`.

- [ ] **Step 3: Write failing hybrid-client tests**

Test:

- Lazy SDK construction with `LANGSMITH_API_KEY`.
- `LANGSMITH_ENDPOINT` defaulting to
  `https://api.smith.langchain.com`.
- Optional lazy `LANGSMITH_WORKSPACE_ID` mapped to `workspaceId`.
- SDK use for datasets, examples, project lookup, project stats, and feedback.
- REST use for idempotent run creation, experiment close, comparative
  experiments, annotation queues, queue assignment, and queue progress.
- Exact project-name lookup plus `reference_dataset_id` validation.
- Stable IDs in PUT/POST bodies.
- 404 normalization only where the operation is documented as convergent.

- [ ] **Step 4: Run client tests to verify they fail**

Run: `pnpm -C packages/tasks-langsmith test -- client.test.ts`

Expected: FAIL because `langSmithHybridPort` does not exist.

- [ ] **Step 5: Implement the LangSmith port**

Define:

```ts
export interface LangSmithPort {
  ensureDataset(input: EnsureDatasetInput): Promise<DatasetDTO>;
  upsertExamples(input: UpsertExamplesInput): Promise<string[]>;
  listExamples(input: ListExamplesInput): Promise<ListExamplesResult>;
  ensureExperiment(input: EnsureExperimentInput): Promise<ExperimentDTO>;
  logExperimentRuns(input: LogExperimentRunsInput): Promise<string[]>;
  closeExperiment(input: CloseExperimentInput): Promise<CloseExperimentResult>;
  getExperimentStats(input: GetExperimentStatsInput): Promise<ExperimentStatsDTO>;
  addFeedback(input: AddFeedbackInput): Promise<void>;
  createComparison(input: CreateComparisonInput): Promise<ComparisonDTO>;
  startReview(input: StartReviewInput): Promise<StartReviewResult>;
  getReviewProgress(input: AwaitReviewInput): Promise<ReviewProgressDTO>;
}
export interface LangSmithDeps { langsmith: LangSmithPort }
```

Use SDK methods `listDatasets`, `createDataset`, `createExamples`,
`updateExamples`, `listExamples`, `listProjects`, `createProject`,
`readProject({ includeStats: true })`, and `createFeedback`.

Use REST for:

- `POST /api/v1/runs/batch` with stable run and trace IDs.
- `PATCH /api/v1/sessions/{experimentId}` to set `end_time`.
- `POST /api/v1/datasets/comparative` with caller-provided `id`.
- Annotation queue lookup/create under `/api/v1/annotation-queues`.
- `POST /api/v1/annotation-queues/{queueId}/runs` with stable run IDs.
- Queue-run and feedback reads needed to derive review progress.

Keep these operations on REST in this version. Record every selected route in
`client.test.ts` so later SDK upgrades cannot change semantics silently.

- [ ] **Step 6: Define LangSmith retries**

```ts
export const LANGSMITH_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const LANGSMITH_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
export const LANGSMITH_REVIEW_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 7 * 24 * 60 * 60 * 1_000,
});
```

All writes except `gateExperiment` are replay-safe because they use stable
identities or convergent updates. `gateExperiment` uses zero retries.

- [ ] **Step 7: Verify and commit the LangSmith foundation**

Run:

```bash
pnpm -C packages/tasks-langsmith test -- client.test.ts
pnpm -C packages/tasks-langsmith typecheck
```

Expected: both commands exit 0.

```bash
git add packages/tasks-langsmith pnpm-lock.yaml
git commit -m "feat(langsmith): add package contracts and hybrid client"
```

## Task 6: Implement all 12 LangSmith tasks

**Milestone:** The LangSmith task package, excluding its optional webhook
subpath, is independently buildable, testable, and documented.

**Files:**

- Create: all 12 LangSmith task files
- Create: `packages/tasks-langsmith/src/index.ts`
- Create: `packages/tasks-langsmith/test/tasks.test.ts`
- Create: `packages/tasks-langsmith/README.md`

**Interfaces:**

- Consumes: `LangSmithPort`, DTOs, and retry constants from Task 5.
- Produces: 12 wrapped tasks and 12 raw implementations.

- [ ] **Step 1: Write failing tests for all LangSmith tasks**

Cover:

| Task | Success assertion | Required edge assertion |
| --- | --- | --- |
| `ensureDataset` | Finds or creates by exact name | Existing dataset does not create twice |
| `upsertExamples` | Creates missing and updates existing stable IDs | Rejects duplicate or absent IDs |
| `listExamples` | Maps bounded examples and next offset | Rejects `limit > 1_000` and oversized output |
| `ensureExperiment` | Finds or creates by exact name | Rejects a different reference dataset |
| `logExperimentRuns` | Logs stable run and trace IDs | Rejects duplicate IDs and end before start |
| `closeExperiment` | Sets a deterministic end time | Repeated close converges |
| `getExperimentStats` | Maps counts, errors, latency, cost, tokens, and feedback | Missing optional stats map to null |
| `gateExperiment` | Returns only on complete threshold success | Throws exact violations and does not retry |
| `addFeedback` | Uses caller feedback ID | Rejects score outside `[0, 1]` or no value |
| `createComparison` | Uses caller comparison ID and experiment IDs | Requires at least two unique experiments |
| `startReview` | Ensures queue then adds unique run IDs | Repeated assignment converges |
| `awaitReview` | Returns reviewed and pending IDs | Throws a polling message until every required feedback key exists for every run |

- [ ] **Step 2: Run task tests to verify they fail**

Run: `pnpm -C packages/tasks-langsmith test -- tasks.test.ts`

Expected: FAIL with unresolved imports for LangSmith task files.

- [ ] **Step 3: Implement dataset, example, and experiment tasks**

Implement `ensureDataset`, `upsertExamples`, `listExamples`,
`ensureExperiment`, `logExperimentRuns`, and `closeExperiment` as validated port
calls. Stable IDs are mandatory before entering the port.

- [ ] **Step 4: Implement stats, gate, feedback, and comparison tasks**

`gateExperimentImpl` maps:

- `minimumScores[key]` to `stats.feedback[key].mean`.
- `maximumErrorRate` to `stats.errorRate`.
- `minimumReviewed` to the smallest `count` among requested feedback keys.

When `minimumReviewed` is set without `minimumScores`, reject the input because
there is no feedback key from which to derive a reviewed count.

- [ ] **Step 5: Implement review lifecycle tasks**

`startReview` is a convergent start operation: ensure one queue by exact name,
then add stable run IDs. `awaitReview` does one progress read per durable attempt.
It returns only when every requested feedback key exists for every run.

- [ ] **Step 6: Export exactly 12 root tasks**

The package root registers:

```text
langsmith.ensureDataset
langsmith.upsertExamples
langsmith.listExamples
langsmith.ensureExperiment
langsmith.logExperimentRuns
langsmith.closeExperiment
langsmith.getExperimentStats
langsmith.gateExperiment
langsmith.addFeedback
langsmith.createComparison
langsmith.startReview
langsmith.awaitReview
```

- [ ] **Step 7: Document LangSmith tasks**

The README includes the SDK/REST boundary, all 12 tasks, stable-ID requirements,
experiment-as-tracing-project terminology, threshold failures, review queue
lifecycle, seven-day polling, limits, and webhook scope. Include:

| Variable | Required | Purpose |
| --- | --- | --- |
| `LANGSMITH_API_KEY` | Yes | Authenticates LangSmith task calls |
| `LANGSMITH_ENDPOINT` | No | Overrides `https://api.smith.langchain.com` |
| `LANGSMITH_WORKSPACE_ID` | No | Selects a LangSmith workspace when the key has access to multiple workspaces |
| `LANGSMITH_ENGINE_WEBHOOK_SECRET` | For `./webhooks` only | Verifies signed LangSmith Engine deliveries |

- [ ] **Step 8: Verify and commit LangSmith tasks**

Run:

```bash
pnpm -C packages/tasks-langsmith build
pnpm -C packages/tasks-langsmith test -- tasks.test.ts client.test.ts
pnpm -C packages/tasks-langsmith typecheck
```

Expected: all commands exit 0.

```bash
git add packages/tasks-langsmith
git commit -m "feat(langsmith): add durable experiment and review tasks"
```

## Task 7: Add the registration-free LangSmith Engine webhook adapter

**Milestone:** The optional webhook subpath can be reviewed and consumed without
registering tasks or reading credentials at import time.

**Files:**

- Create: `packages/tasks-langsmith/src/webhooks/index.ts`
- Create: `packages/tasks-langsmith/test/webhooks.test.ts`
- Modify: `packages/tasks-langsmith/README.md`

**Interfaces:**

- Consumes: `WebhookAdapter`, `WebhookContext`, `WebhookDispatch`, and
  `WebhookRequest` from `@render-lab/triggers`.
- Produces: `verifyLangSmithEngineSignature`,
  `langSmithEngineAdapter`, and Engine event DTOs from
  `@render-lab/tasks-langsmith/webhooks`.

- [ ] **Step 1: Write failing signature and adapter tests**

Test valid HMAC-SHA256, modified body, wrong secret, missing header, wrong prefix,
unequal digest length, lazy environment lookup, all three documented event
types, unknown event pass-through, and caller mapping to a dispatch.

Also add an import-isolation test:

```ts
it("imports the webhook subpath without registering tasks", async () => {
  vi.resetModules();
  const task = vi.fn();
  vi.doMock("@renderinc/sdk/workflows", () => ({ task }));
  await import("../src/webhooks/index.js");
  expect(task).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-langsmith test -- webhooks.test.ts`

Expected: FAIL because `src/webhooks/index.ts` does not exist.

- [ ] **Step 3: Define the exact Engine event contract**

Use:

```ts
export type LangSmithEngineEventType =
  | "issue.created"
  | "issue.trace.added"
  | "issue.agent_run.failed";

export interface LangSmithIssueObject {
  id: string;
  name: string;
  description: string;
  severity: 0 | 1 | 2 | 3;
  tenant_id: string;
  tenant_name: string;
  session_id: string;
  session_name: string;
  url: string;
}
export interface LangSmithTraceObject {
  run_id: string;
  trace_id: string;
  start_time: string;
  comment?: string | null;
}
export interface LangSmithFailedRunObject {
  tenant_id: string;
  tenant_name: string;
  session_id: string;
  session_name: string;
  url: string;
  thread_id: string;
  run_id?: string;
  status: string;
  error_message?: string;
  occurred_at: string;
}
export type LangSmithEngineEvent =
  | {
      id: string;
      type: "issue.created";
      created: number;
      request_id: string;
      data: { object: LangSmithIssueObject };
    }
  | {
      id: string;
      type: "issue.trace.added";
      created: number;
      request_id: string;
      data: {
        object: LangSmithIssueObject;
        trace: LangSmithTraceObject;
      };
    }
  | {
      id: string;
      type: "issue.agent_run.failed";
      created: number;
      request_id: string;
      data: { object: LangSmithFailedRunObject };
    };
export interface LangSmithEngineAdapterOptions {
  secret?: string;
  onEvent: (event: LangSmithEngineEvent | {
    id?: string;
    type: string;
    [key: string]: unknown;
  }) => WebhookDispatch | null;
}
```

Keep unknown events available to `onEvent` so callers can ignore or route future
event types. Do not claim they are verified schemas.

- [ ] **Step 4: Implement raw-body signature verification**

Compute:

```ts
const expected =
  "sha256=" +
  createHmac("sha256", secret).update(rawBody).digest("hex");
```

Require `x-langsmith-signature` to start with `sha256=`. Compare buffers only
after equal-length validation with `timingSafeEqual`. The adapter reads
`options.secret ?? process.env.LANGSMITH_ENGINE_WEBHOOK_SECRET` inside
`verify`, never during module import.

- [ ] **Step 5: Document exact webhook scope and delivery semantics**

State that the subpath verifies only LangSmith Engine events. It does not verify
unsigned automation webhooks. Document:

- `X-LangSmith-Signature`
- HMAC-SHA256 over the exact raw body
- Four total delivery attempts by LangSmith
- Stable event `id` across retries for caller-side deduplication
- `request_id` for grouping coalesced events
- A 20-second response timeout
- The three documented event types

- [ ] **Step 6: Verify and commit the webhook milestone**

Run:

```bash
pnpm -C packages/tasks-langsmith test
pnpm -C packages/tasks-langsmith build
pnpm -C packages/tasks-langsmith typecheck
```

Expected: all commands exit 0, including import-isolation and signature tests.

```bash
git add packages/tasks-langsmith
git commit -m "feat(langsmith): add signed Engine webhook adapter"
```

## Task 8: Add the `rag-release-gate` composition example

**Milestone:** The Wave 3 packages are proven composable through one hermetic,
reviewable workflow example.

**Files:**

- Create: all files listed under **Composition example**
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: wrapped Pinecone, Braintrust, LangSmith, and LLM tasks.
- Produces: registered task `ragGate.run` and
  `RagReleaseGateResult`.

- [ ] **Step 1: Create example package metadata**

Use:

```json
{
  "name": "@render-lab/rag-release-gate",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Demo Render Workflow: retrieve RAG context, generate an answer, log evaluation results, and enforce Braintrust and LangSmith release gates.",
  "scripts": {
    "dev": "tsx src/main.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/main.js",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "dependencies": {
    "@render-lab/tasks-braintrust": "workspace:*",
    "@render-lab/tasks-langsmith": "workspace:*",
    "@render-lab/tasks-llm": "workspace:*",
    "@render-lab/tasks-pinecone": "workspace:*",
    "@renderinc/sdk": "0.6.0"
  },
  "devDependencies": {
    "@types/node": "^26.1.1",
    "tsx": "^4.23.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

- [ ] **Step 2: Define exact example config**

`src/config.ts` exports:

```ts
export interface RagReleaseGateInput {
  query: string;
  queryVector: number[];
  runId: string;
  pineconeIndex?: string;
  pineconeNamespace?: string;
  topK?: number;
  model?: string;
  braintrustProjectId?: string;
  braintrustExperimentName?: string;
  langsmithDatasetId?: string;
  langsmithExperimentName?: string;
  minimumAnswerScore?: number;
  maximumErrorRate?: number;
}
export interface RagReleaseGateConfig {
  query: string;
  queryVector: number[];
  runId: string;
  pineconeIndex: string;
  pineconeNamespace?: string;
  topK: number;
  model?: string;
  braintrustProjectId: string;
  braintrustExperimentName: string;
  langsmithDatasetId: string;
  langsmithExperimentName: string;
  minimumAnswerScore: number;
  maximumErrorRate: number;
}
```

Resolve optional fields from:

- `PINECONE_INDEX`
- `PINECONE_NAMESPACE`
- `LLM_MODEL`
- `BRAINTRUST_PROJECT_ID`
- `BRAINTRUST_EXPERIMENT_NAME`
- `LANGSMITH_DATASET_ID`
- `LANGSMITH_EXPERIMENT_NAME`
- `RAG_TOP_K` with default `5`
- `RAG_MINIMUM_ANSWER_SCORE` with default `0.8`
- `RAG_MAXIMUM_ERROR_RATE` with default `0.05`

`query`, `queryVector`, and stable `runId` remain required per invocation.

- [ ] **Step 3: Write the failing composition test**

The Tier 1 test composes raw implementations with fakes and proves this data
flow:

1. `searchImpl` returns two matches with `metadata.text`.
2. `completeImpl` receives both snippets in its prompt.
3. `ensureExperimentImpl` and `logExperimentResultsImpl` write the same stable
   `runId` to Braintrust.
4. LangSmith logs the same `runId` and a deterministic trace ID equal to
   `runId`.
5. Both gate implementations receive an answer-score minimum and error-rate
   maximum.
6. The final result is released only when both gates pass.
7. Either gate failure rejects `ragGate.run` before returning `released: true`.

Use this output:

```ts
export interface RagReleaseGateResult {
  runId: string;
  answer: string;
  sourceIds: string[];
  braintrustExperimentId: string;
  langsmithExperimentId: string;
  released: true;
}
```

- [ ] **Step 4: Run the composition test to verify it fails**

Run: `pnpm -C examples/rag-release-gate test -- gate.test.ts`

Expected: FAIL because `src/pipeline.ts` does not exist.

- [ ] **Step 5: Implement `ragGate.run`**

Register one workflow task:

```ts
export const run = task(
  { name: "ragGate.run" },
  async function run(
    input: RagReleaseGateInput,
  ): Promise<RagReleaseGateResult> {
    // The implementation follows the seven tested calls in order.
  },
);
```

Use wrapped package tasks in production code. Build context only from string
`metadata.text` values and include source IDs in the prompt. Use the stable
`runId` for both vendors. Call `closeExperiment` before LangSmith stats and
gating. Do not catch gate failures.

- [ ] **Step 6: Add entry point and live-test guard**

`src/main.ts` imports `./pipeline.js` and registers `ping`. The live test uses:

```ts
describe.skipIf(!process.env.RUN_LIVE)("rag-release-gate live", () => {
  it("runs against configured vendors", async () => {
    // Load explicit live IDs and execute one bounded gate.
  });
});
```

The live test must fail with a clear missing-variable message after
`RUN_LIVE=1` is set without required IDs. It must never run under `pnpm -r test`
without opt-in.

- [ ] **Step 7: Document example environment and execution**

`.env.example` groups the exact package contracts:

- Pinecone: `PINECONE_API_KEY`, `PINECONE_INDEX`, and optional namespace.
- LLM: one supported provider key and optional `LLM_MODEL`.
- Braintrust: `BRAINTRUST_API_KEY`, project ID, and experiment name.
- LangSmith: `LANGSMITH_API_KEY`, dataset ID, and experiment name.
- Example: top K and both thresholds.
- Live test: commented `RUN_LIVE=1`.

The README explains the durable call sequence, stable IDs, gate failure
behavior, local build prerequisite, `render workflows dev`, task listing, and a
complete `render workflows start ragGate.run --local --input='[...]'` command.

- [ ] **Step 8: Verify and commit the example**

Run:

```bash
pnpm -C examples/rag-release-gate build
pnpm -C examples/rag-release-gate test
pnpm -C examples/rag-release-gate typecheck
```

Expected: all commands exit 0. The live suite reports skipped unless
`RUN_LIVE=1`.

```bash
git add examples/rag-release-gate pnpm-lock.yaml
git commit -m "feat(examples): add RAG release gate workflow"
```

## Task 9: Verify Wave 3 as one independently shippable unit

**Milestone:** The full wave satisfies package, composition, and repository
contracts without relying on live credentials.

**Files:**

- Verify: `packages/tasks-pinecone/**`
- Verify: `packages/tasks-braintrust/**`
- Verify: `packages/tasks-langsmith/**`
- Verify: `examples/rag-release-gate/**`
- Verify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: all artifacts from Tasks 1 through 8.
- Produces: a green Wave 3 verification record in command output. It does not
  alter `docs/verification-tracker.md`.

- [ ] **Step 1: Verify exact registration and exports**

Run:

```bash
rg -n 'name: "(pinecone|braintrust|langsmith)\.' \
  packages/tasks-{pinecone,braintrust,langsmith}/src
rg -n 'Impl } from' \
  packages/tasks-{pinecone,braintrust,langsmith}/src/index.ts
```

Expected: the first command reports exactly 36 wrapped task declarations, 12
per namespace. The second command reports every corresponding raw
implementation export.

- [ ] **Step 2: Verify registration-free webhook isolation**

Run:

```bash
rg -n '@renderinc/sdk|task\(' packages/tasks-langsmith/src/webhooks
```

Expected: no matches and exit code 1.

- [ ] **Step 3: Verify package-level gates**

Run:

```bash
pnpm -C packages/tasks-pinecone build
pnpm -C packages/tasks-pinecone test
pnpm -C packages/tasks-pinecone typecheck
pnpm -C packages/tasks-braintrust build
pnpm -C packages/tasks-braintrust test
pnpm -C packages/tasks-braintrust typecheck
pnpm -C packages/tasks-langsmith build
pnpm -C packages/tasks-langsmith test
pnpm -C packages/tasks-langsmith typecheck
pnpm -C examples/rag-release-gate build
pnpm -C examples/rag-release-gate test
pnpm -C examples/rag-release-gate typecheck
```

Expected: all 12 commands exit 0. No Tier 1 test performs a network request or
requires a secret.

- [ ] **Step 4: Verify the whole workspace**

Run:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Expected: all workspace packages build, all hermetic tests pass, and all
projects type-check.

- [ ] **Step 5: Inspect package manifests and dependency lock**

Run:

```bash
pnpm -C packages/tasks-pinecone list --depth 0
pnpm -C packages/tasks-braintrust list --depth 0
pnpm -C packages/tasks-langsmith list --depth 0
```

Expected:

- Pinecone resolves `@pinecone-database/pinecone` 8.0.0.
- Braintrust has no Braintrust SDK, CLI, or transpiler package.
- LangSmith resolves `langsmith` 0.8.1.
- Every task package resolves exactly one `@renderinc/sdk` 0.6.0 peer.

- [ ] **Step 6: Run the final diff self-review**

Run:

```bash
git diff --check
git status --short
```

Expected: `git diff --check` exits 0. Status contains only the three new
packages, the new example, and `pnpm-lock.yaml`.

- [ ] **Step 7: Commit Wave 3 verification fixes if needed**

If verification required focused fixes, stage only those files and commit:

```bash
git add packages/tasks-pinecone packages/tasks-braintrust \
  packages/tasks-langsmith examples/rag-release-gate pnpm-lock.yaml
git commit -m "test(wave-3): verify vector and evaluation packs"
```

If no files changed during verification, do not create an empty commit.

## Completion criteria

Wave 3 is complete only when:

- Pinecone, Braintrust, and LangSmith each export exactly 12 wrapped tasks and
  12 raw implementations.
- Pinecone uses SDK 8.0.0 with `maxRetries: 0`.
- Braintrust has no vendor SDK dependency.
- LangSmith uses the documented SDK/REST seam.
- All create-like retries have stable identity or find-or-create behavior.
- Import and review awaiters use fixed-interval durable retries.
- Both experiment gates fail closed with structured violations.
- The LangSmith webhook subpath verifies only signed Engine events and remains
  registration-free.
- Every README documents environment, retry, idempotency, payload-limit, and
  lifecycle contracts.
- `rag-release-gate` passes its hermetic composition test.
- Package-level and workspace-level build, test, and type-check commands pass.
- No live verification claim is added without a successful `RUN_LIVE=1` run.
