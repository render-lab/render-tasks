# Vendor Expansion Wave 1: Research and Retrieval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship complete Firecrawl and Exa task packs with 12 durable tasks each, signed webhook adapters, and a hermetic `research-agent` composition example.

**Architecture:** `tasks-firecrawl` uses direct HTTP against Firecrawl v2 so every poll, page fetch, and retry remains visible to Render Workflows. `tasks-exa` wraps `exa-js` without its convenience waiters and exposes only package-owned JSON DTOs through an injected `ExaPort`. Both packs split asynchronous work into start, await, result, and cancel operations where the approved surface permits it, enforce bounded results, and keep webhook code behind registration-free `./webhooks` exports.

**Tech Stack:** TypeScript 7.0.2, ESM with NodeNext resolution, Node.js 18 or later, pnpm 10, Vitest 4.1.10, `@renderinc/sdk` 0.6.0, `@render-lab/tasks-core`, `@render-lab/triggers`, Firecrawl v2 HTTP APIs, and `exa-js` 2.16.0.

## Global constraints

- Keep `@renderinc/sdk` at exact version `0.6.0` in `peerDependencies` and `devDependencies`. Do not add it to `dependencies`.
- Use one namespaced task per file, one `firecrawl` namespace, and one `exa` namespace.
- Export every wrapped task and raw `*Impl` function from the package root.
- Pass only JSON-serializable package DTOs across task boundaries.
- Inject a vendor port into every raw implementation and construct the default client lazily.
- Use direct HTTP for Firecrawl because the official SDK retries, polls, and paginates internally.
- Use `exa-js` `^2.16.0`, the latest version confirmed with `npm view exa-js version` on 2026-07-13. Do not use SDK convenience waiters.
- Keep vendor retries off. The Exa SDK does not implement configurable retries, so do not wrap its fetch path with another retry library.
- Use durable task retries as the only retry layer.
- Give Firecrawl start tasks and Exa agent or monitor creates zero retries unless the operation has a stable recoverable identity.
- Require `externalId` for `exa.createWebset` and recover a duplicate create by reading that external ID.
- Use fixed-interval durable retry for every `await*` task.
- Normalize repeated cancel and delete calls to success when the vendor reports an already terminal or missing resource.
- Read `FIRECRAWL_API_KEY`, `FIRECRAWL_WEBHOOK_SECRET`, `EXA_API_KEY`, and `EXA_WEBHOOK_SECRET` only on first use.
- Keep `./webhooks` registration-free. It must not import a package root, call `task()`, initialize a vendor client, or read credentials at import time.
- Keep Tier 1 tests hermetic. Live tests remain opt-in behind `RUN_LIVE=1`.
- Bound every document-bearing result with an explicit caller limit. Reject an oversized result before returning it and include corrective guidance in the error.
- Keep every task argument and result below the Render Workflows 4 MB platform limit.
- Do not update `docs/verification-tracker.md` unless a real vendor-backed run succeeds.
- Do not add an ADR. Wave 1 follows accepted package, retry, DTO, webhook, and payload rules without changing a hard rule.

---

## File map

### `tasks-firecrawl`

Create:

- `packages/tasks-firecrawl/package.json`
- `packages/tasks-firecrawl/tsconfig.json`
- `packages/tasks-firecrawl/README.md`
- `packages/tasks-firecrawl/src/types.ts`
- `packages/tasks-firecrawl/src/client.ts`
- `packages/tasks-firecrawl/src/retry.ts`
- `packages/tasks-firecrawl/src/index.ts`
- `packages/tasks-firecrawl/src/scrape.ts`
- `packages/tasks-firecrawl/src/map.ts`
- `packages/tasks-firecrawl/src/search.ts`
- `packages/tasks-firecrawl/src/startCrawl.ts`
- `packages/tasks-firecrawl/src/awaitCrawl.ts`
- `packages/tasks-firecrawl/src/cancelCrawl.ts`
- `packages/tasks-firecrawl/src/startBatchScrape.ts`
- `packages/tasks-firecrawl/src/awaitBatchScrape.ts`
- `packages/tasks-firecrawl/src/cancelBatchScrape.ts`
- `packages/tasks-firecrawl/src/getJobResults.ts`
- `packages/tasks-firecrawl/src/startExtract.ts`
- `packages/tasks-firecrawl/src/awaitExtract.ts`
- `packages/tasks-firecrawl/src/webhooks/index.ts`
- `packages/tasks-firecrawl/test/client.test.ts`
- `packages/tasks-firecrawl/test/tasks.test.ts`
- `packages/tasks-firecrawl/test/webhooks.test.ts`
- `packages/tasks-firecrawl/test/tasks.live.test.ts`

Responsibilities:

- `types.ts` owns all public JSON DTOs and size-limit constants.
- `client.ts` owns `FirecrawlPort`, direct HTTP mapping, lazy authentication, pagination cursors, 404 normalization, and output-size guards.
- `retry.ts` owns general, trigger, cancel, and fixed-interval await policies.
- Each task file owns one `*Impl` and one wrapped task.
- `webhooks/index.ts` verifies and maps signed crawl, batch scrape, and extraction events without registering tasks.

### `tasks-exa`

Create:

- `packages/tasks-exa/package.json`
- `packages/tasks-exa/tsconfig.json`
- `packages/tasks-exa/README.md`
- `packages/tasks-exa/src/types.ts`
- `packages/tasks-exa/src/client.ts`
- `packages/tasks-exa/src/retry.ts`
- `packages/tasks-exa/src/index.ts`
- `packages/tasks-exa/src/search.ts`
- `packages/tasks-exa/src/getContents.ts`
- `packages/tasks-exa/src/answer.ts`
- `packages/tasks-exa/src/startAgent.ts`
- `packages/tasks-exa/src/awaitAgent.ts`
- `packages/tasks-exa/src/cancelAgent.ts`
- `packages/tasks-exa/src/createWebset.ts`
- `packages/tasks-exa/src/awaitWebset.ts`
- `packages/tasks-exa/src/cancelWebset.ts`
- `packages/tasks-exa/src/listWebsetItems.ts`
- `packages/tasks-exa/src/createWebsetMonitor.ts`
- `packages/tasks-exa/src/deleteWebset.ts`
- `packages/tasks-exa/src/webhooks/index.ts`
- `packages/tasks-exa/test/client.test.ts`
- `packages/tasks-exa/test/tasks.test.ts`
- `packages/tasks-exa/test/webhooks.test.ts`
- `packages/tasks-exa/test/tasks.live.test.ts`

Responsibilities:

- `types.ts` owns all package DTOs. No `exa-js` type appears in a task signature.
- `client.ts` owns `ExaPort`, lazy SDK construction, SDK-to-DTO mapping, duplicate-Webset recovery, and output-size guards.
- `retry.ts` owns read, retry-safe write, zero-retry create, cancel, and fixed-interval await policies.
- Each task file owns one `*Impl` and one wrapped task.
- `webhooks/index.ts` verifies Exa Websets signatures and maps verified events without registering tasks.

### `research-agent`

Create:

- `examples/research-agent/package.json`
- `examples/research-agent/tsconfig.json`
- `examples/research-agent/.env.example`
- `examples/research-agent/README.md`
- `examples/research-agent/src/config.ts`
- `examples/research-agent/src/pipeline.ts`
- `examples/research-agent/src/main.ts`
- `examples/research-agent/src/cron-trigger.ts`
- `examples/research-agent/test/research.test.ts`
- `examples/research-agent/test/research.live.test.ts`

Modify:

- `pnpm-lock.yaml`

The workspace glob already includes `packages/*` and `examples/*`, so do not modify `pnpm-workspace.yaml`.

---

### Task 1: Scaffold all three workspaces and lock dependencies

**Milestone:** Establish package boundaries and one reviewable dependency change before implementation.

**Files:**

- Create: `packages/tasks-firecrawl/package.json`
- Create: `packages/tasks-firecrawl/tsconfig.json`
- Create: `packages/tasks-exa/package.json`
- Create: `packages/tasks-exa/tsconfig.json`
- Create: `examples/research-agent/package.json`
- Create: `examples/research-agent/tsconfig.json`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: Root workspace scripts and `tsconfig.base.json`.
- Produces: Three pnpm workspaces. Later tasks rely on `exa-js@^2.16.0`, `@render-lab/tasks-core`, optional `@render-lab/triggers` peers, and exact `@renderinc/sdk@0.6.0`.

- [ ] **Step 1: Write the package metadata before installing**

Use this exact dependency shape:

```json
{
  "tasks-firecrawl": {
    "dependencies": {
      "@render-lab/tasks-core": "workspace:*"
    }
  },
  "tasks-exa": {
    "dependencies": {
      "@render-lab/tasks-core": "workspace:*",
      "exa-js": "^2.16.0"
    }
  },
  "sharedTaskPackPeers": {
    "@render-lab/triggers": "workspace:*",
    "@renderinc/sdk": "0.6.0"
  }
}
```

Both task packages use version `0.1.0`, `"type": "module"`, `dist` main and types, a root export, and a `./webhooks` export. Include only `dist` in `files`. Use these scripts:

```json
{
  "build": "tsc -p tsconfig.json",
  "typecheck": "tsc -p tsconfig.json --noEmit",
  "test": "vitest run",
  "test:live": "vitest run test/tasks.live.test.ts"
}
```

Make `@render-lab/triggers` an optional peer and include it as a dev dependency. Each task package uses these dev dependencies:

```json
{
  "@render-lab/triggers": "workspace:*",
  "@renderinc/sdk": "0.6.0",
  "@types/node": "^26.1.1",
  "typescript": "^7.0.2",
  "vitest": "^4.1.10"
}
```

`examples/research-agent/package.json` is private, version `0.1.0`, and depends on:

```json
{
  "@render-lab/tasks-exa": "workspace:*",
  "@render-lab/tasks-firecrawl": "workspace:*",
  "@render-lab/tasks-llm": "workspace:*",
  "@render-lab/tasks-notion": "workspace:*",
  "@render-lab/triggers": "workspace:*",
  "@renderinc/sdk": "0.6.0"
}
```

Its dev dependencies are `@types/node: ^26.1.1`, `tsx: ^4.23.0`,
`typescript: ^7.0.2`, and `vitest: ^4.1.10`. Its scripts are `dev`, `build`,
`start`, `trigger:cron`, `typecheck`, `test`, and `test:live`.

- [ ] **Step 2: Add the exact TypeScript configs**

Use this content in all three `tsconfig.json` files:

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

- [ ] **Step 3: Install once from the repository root**

Run: `pnpm install`

Expected: Exit code 0, `exa-js@2.16.0` appears in `pnpm-lock.yaml`, and pnpm reports all workspace projects without a peer dependency warning for `@renderinc/sdk`.

- [ ] **Step 4: Verify package metadata without source files**

Run: `pnpm --filter @render-lab/tasks-firecrawl exec node -p "require('./package.json').peerDependencies['@renderinc/sdk']" && pnpm --filter @render-lab/tasks-exa exec node -p "require('./package.json').dependencies['exa-js']"`

Expected: The first command prints `0.6.0`. The second prints `^2.16.0`.

- [ ] **Step 5: Commit the scaffold milestone**

```bash
git add packages/tasks-firecrawl/package.json packages/tasks-firecrawl/tsconfig.json packages/tasks-exa/package.json packages/tasks-exa/tsconfig.json examples/research-agent/package.json examples/research-agent/tsconfig.json pnpm-lock.yaml
git commit -m "chore: scaffold research vendor workspaces"
```

---

### Task 2: Define the Firecrawl DTO, port, and retry contract

**Milestone:** Produce a compileable, hermetically tested Firecrawl boundary that a reviewer can approve before any task registration.

**Files:**

- Create: `packages/tasks-firecrawl/src/types.ts`
- Create: `packages/tasks-firecrawl/src/client.ts`
- Create: `packages/tasks-firecrawl/src/retry.ts`
- Create: `packages/tasks-firecrawl/test/client.test.ts`

**Interfaces:**

- Consumes: `createHttpClient`, `FetchLike`, `HttpClient`, and `awaitRetry` from `@render-lab/tasks-core`.
- Produces: `FirecrawlPort`, `FirecrawlDeps`, `firecrawlHttpPort`, `defaultDeps`, all Firecrawl DTOs, `FIRECRAWL_RETRY`, `FIRECRAWL_TRIGGER_RETRY`, `FIRECRAWL_CANCEL_RETRY`, and `FIRECRAWL_AWAIT_RETRY`.

- [ ] **Step 1: Write failing client contract tests**

Create tests that prove:

- Authentication is read lazily and missing `FIRECRAWL_API_KEY` throws only on the first port call.
- The base URL is `https://api.firecrawl.dev/v2`.
- `startCrawl` calls `POST /crawl` and maps `{ id, url }`.
- `getJobPage("crawl", id)` calls `GET /crawl/{id}`.
- `getJobPage("batch", id, next)` treats `next` as an opaque absolute URL and does not rebuild it.
- A `404` from cancel maps to `{ status: "cancelled" }`.
- Documents exceeding `maxContentChars` throw an error containing `Reduce maxResults or maxContentChars`.
- Extract data exceeding `maxOutputBytes` throws an error containing `Reduce the extraction schema or maxOutputBytes`.

Use an injected `FetchLike`. The first test should include this shape:

```ts
import { describe, expect, it, vi } from "vitest";
import { firecrawlHttpPort } from "../src/client.js";
import type { FetchLike } from "@render-lab/tasks-core";

describe("firecrawlHttpPort", () => {
  it("starts a crawl through Firecrawl v2 with lazy bearer auth", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        id: "crawl_1",
        url: "https://api.firecrawl.dev/v2/crawl/crawl_1",
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(
      port.startCrawl({
        url: "https://example.com",
        limit: 10,
        scrapeOptions: { formats: ["markdown"] },
      }),
    ).resolves.toEqual({
      jobId: "crawl_1",
      kind: "crawl",
      statusUrl: "https://api.firecrawl.dev/v2/crawl/crawl_1",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.firecrawl.dev/v2/crawl",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer fc_test",
        }),
      }),
    );
  });
});
```

- [ ] **Step 2: Run the client test and confirm the red state**

Run: `pnpm -C packages/tasks-firecrawl test -- test/client.test.ts`

Expected: FAIL because `../src/client.js` does not exist.

- [ ] **Step 3: Define exact Firecrawl DTOs**

Implement these public contracts in `types.ts`. Keep comments explaining defaults and limits.

```ts
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type FirecrawlFormat =
  | "markdown"
  | "html"
  | "rawHtml"
  | "links"
  | "images"
  | "summary";
export type FirecrawlJobKind = "crawl" | "batch";
export type FirecrawlJobStatus = "scraping" | "completed" | "failed" | "cancelled";

export interface FirecrawlDocument {
  url: string;
  title: string;
  description: string;
  statusCode: number | null;
  markdown?: string;
  html?: string;
  rawHtml?: string;
  links?: string[];
  images?: string[];
  summary?: string;
}

export interface ScrapeOptions {
  formats?: FirecrawlFormat[];
  onlyMainContent?: boolean;
  includeTags?: string[];
  excludeTags?: string[];
  maxAge?: number;
}

export interface WebhookConfig {
  url: string;
  events?: Array<"started" | "page" | "completed" | "failed" | "cancelled">;
  metadata?: Record<string, string>;
}

export interface ScrapeInput extends ScrapeOptions {
  url: string;
  maxContentChars: number;
}
export interface ScrapeResult {
  document: FirecrawlDocument;
  warning?: string;
}

export interface MapInput {
  url: string;
  search?: string;
  limit: number;
  sitemap?: "include" | "skip" | "only";
  includeSubdomains?: boolean;
}
export interface MapLink {
  url: string;
  title: string;
  description: string;
}
export interface MapResult {
  links: MapLink[];
}

export interface SearchInput {
  query: string;
  limit: number;
  sources?: Array<"web" | "news">;
  scrapeOptions?: ScrapeOptions;
  maxContentChars: number;
}
export interface SearchHit {
  source: "web" | "news";
  url: string;
  title: string;
  description: string;
  position: number | null;
  document?: FirecrawlDocument;
}
export interface SearchResult {
  hits: SearchHit[];
  warning?: string;
}

export interface FirecrawlJobRef {
  jobId: string;
  kind: FirecrawlJobKind;
  statusUrl: string;
}
export interface StartCrawlInput {
  url: string;
  limit: number;
  maxDepth?: number;
  includePaths?: string[];
  excludePaths?: string[];
  allowExternalLinks?: boolean;
  scrapeOptions?: ScrapeOptions;
  webhook?: WebhookConfig;
}
export interface StartBatchScrapeInput {
  urls: string[];
  maxConcurrency?: number;
  ignoreInvalidURLs?: boolean;
  options?: ScrapeOptions;
  webhook?: WebhookConfig;
}
export interface AwaitJobInput {
  jobId: string;
}
export interface FirecrawlJobState {
  jobId: string;
  kind: FirecrawlJobKind;
  status: FirecrawlJobStatus;
  completed: number;
  total: number;
  creditsUsed: number;
  expiresAt: string;
}
export interface CancelJobInput {
  jobId: string;
}
export interface CancelJobResult {
  jobId: string;
  kind: FirecrawlJobKind;
  status: "cancelled";
}
export interface GetJobResultsInput {
  jobId: string;
  kind: FirecrawlJobKind;
  cursor?: string;
  maxResults: number;
  maxContentChars: number;
}
export interface JobResultsPage {
  job: FirecrawlJobState;
  documents: FirecrawlDocument[];
  nextCursor: string | null;
}

export interface StartExtractInput {
  urls?: string[];
  prompt?: string;
  schema?: { [key: string]: JsonValue };
  enableWebSearch?: boolean;
  ignoreInvalidURLs?: boolean;
  webhook?: WebhookConfig;
}
export interface ExtractJobRef {
  jobId: string;
  statusUrl: string;
  invalidURLs: string[];
}
export interface AwaitExtractInput {
  jobId: string;
  maxOutputBytes: number;
}
export interface ExtractResult {
  jobId: string;
  status: "completed";
  data: JsonValue;
  expiresAt: string;
  sources?: Array<{ url: string; title: string }>;
}
```

Inputs use required limits so callers make payload budgets explicit. Tests and the README use recommended values of `maxContentChars: 200_000`, `maxResults: 50`, and `maxOutputBytes: 1_000_000`. Do not silently insert those values in task implementations.

- [ ] **Step 4: Define the exact Firecrawl port**

Implement:

```ts
export interface FirecrawlPort {
  scrape(input: ScrapeInput): Promise<ScrapeResult>;
  map(input: MapInput): Promise<MapResult>;
  search(input: SearchInput): Promise<SearchResult>;
  startCrawl(input: StartCrawlInput): Promise<FirecrawlJobRef>;
  getJobState(kind: FirecrawlJobKind, jobId: string): Promise<FirecrawlJobState>;
  cancelJob(kind: FirecrawlJobKind, jobId: string): Promise<CancelJobResult>;
  startBatchScrape(input: StartBatchScrapeInput): Promise<FirecrawlJobRef>;
  getJobResults(input: GetJobResultsInput): Promise<JobResultsPage>;
  startExtract(input: StartExtractInput): Promise<ExtractJobRef>;
  getExtract(jobId: string, maxOutputBytes: number): Promise<
    | { jobId: string; status: "processing" }
    | { jobId: string; status: "failed" | "cancelled"; error: string }
    | ExtractResult
  >;
}

export interface FirecrawlDeps {
  firecrawl: FirecrawlPort;
}

export interface FirecrawlHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}
```

`firecrawlHttpPort()` must:

- Build the normal non-cancel client with `createHttpClient`.
- Read `FIRECRAWL_API_KEY` inside the auth callback.
- Add `authorization: Bearer <key>`.
- Use a second internal `callAbsolute(nextUrl)` helper for opaque pagination URLs.
- Retain the injected `FetchLike` in a local `callDelete()` helper so cancel
  operations can inspect and normalize HTTP 404 before generic error handling.
- Flatten Firecrawl metadata into `FirecrawlDocument`.
- Count all returned string characters for document limits.
- Count UTF-8 bytes with `Buffer.byteLength(JSON.stringify(data), "utf8")` for extraction limits.
- Never poll or auto-paginate.

- [ ] **Step 5: Define retry constants**

Implement:

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const FIRECRAWL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const FIRECRAWL_TRIGGER_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};

export const FIRECRAWL_CANCEL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const FIRECRAWL_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
```

- [ ] **Step 6: Run Firecrawl client tests and type-check**

Run: `pnpm -C packages/tasks-firecrawl test -- test/client.test.ts && pnpm -C packages/tasks-firecrawl typecheck`

Expected: All client tests pass. TypeScript reports no errors.

- [ ] **Step 7: Commit the Firecrawl boundary**

```bash
git add packages/tasks-firecrawl/src/types.ts packages/tasks-firecrawl/src/client.ts packages/tasks-firecrawl/src/retry.ts packages/tasks-firecrawl/test/client.test.ts
git commit -m "feat: define Firecrawl task boundary"
```

---

### Task 3: Implement all 12 Firecrawl tasks test-first

**Milestone:** Register the complete approved Firecrawl surface with hermetic task tests.

**Files:**

- Create: `packages/tasks-firecrawl/src/scrape.ts`
- Create: `packages/tasks-firecrawl/src/map.ts`
- Create: `packages/tasks-firecrawl/src/search.ts`
- Create: `packages/tasks-firecrawl/src/startCrawl.ts`
- Create: `packages/tasks-firecrawl/src/awaitCrawl.ts`
- Create: `packages/tasks-firecrawl/src/cancelCrawl.ts`
- Create: `packages/tasks-firecrawl/src/startBatchScrape.ts`
- Create: `packages/tasks-firecrawl/src/awaitBatchScrape.ts`
- Create: `packages/tasks-firecrawl/src/cancelBatchScrape.ts`
- Create: `packages/tasks-firecrawl/src/getJobResults.ts`
- Create: `packages/tasks-firecrawl/src/startExtract.ts`
- Create: `packages/tasks-firecrawl/src/awaitExtract.ts`
- Create: `packages/tasks-firecrawl/src/index.ts`
- Create: `packages/tasks-firecrawl/test/tasks.test.ts`

**Interfaces:**

- Consumes: `FirecrawlDeps`, `defaultDeps`, Firecrawl DTOs, and retry constants from Task 2.
- Produces: All 12 approved `firecrawl.*` wrapped tasks and raw implementations.

The exact task contract is:

| File | Task name | Raw signature | Retry |
| --- | --- | --- | --- |
| `scrape.ts` | `firecrawl.scrape` | `scrapeImpl(input: ScrapeInput, deps?: FirecrawlDeps): Promise<ScrapeResult>` | `FIRECRAWL_RETRY` |
| `map.ts` | `firecrawl.map` | `mapImpl(input: MapInput, deps?: FirecrawlDeps): Promise<MapResult>` | `FIRECRAWL_RETRY` |
| `search.ts` | `firecrawl.search` | `searchImpl(input: SearchInput, deps?: FirecrawlDeps): Promise<SearchResult>` | `FIRECRAWL_RETRY` |
| `startCrawl.ts` | `firecrawl.startCrawl` | `startCrawlImpl(input: StartCrawlInput, deps?: FirecrawlDeps): Promise<FirecrawlJobRef>` | `FIRECRAWL_TRIGGER_RETRY` |
| `awaitCrawl.ts` | `firecrawl.awaitCrawl` | `awaitCrawlImpl(input: AwaitJobInput, deps?: FirecrawlDeps): Promise<FirecrawlJobState>` | `FIRECRAWL_AWAIT_RETRY` |
| `cancelCrawl.ts` | `firecrawl.cancelCrawl` | `cancelCrawlImpl(input: CancelJobInput, deps?: FirecrawlDeps): Promise<CancelJobResult>` | `FIRECRAWL_CANCEL_RETRY` |
| `startBatchScrape.ts` | `firecrawl.startBatchScrape` | `startBatchScrapeImpl(input: StartBatchScrapeInput, deps?: FirecrawlDeps): Promise<FirecrawlJobRef>` | `FIRECRAWL_TRIGGER_RETRY` |
| `awaitBatchScrape.ts` | `firecrawl.awaitBatchScrape` | `awaitBatchScrapeImpl(input: AwaitJobInput, deps?: FirecrawlDeps): Promise<FirecrawlJobState>` | `FIRECRAWL_AWAIT_RETRY` |
| `cancelBatchScrape.ts` | `firecrawl.cancelBatchScrape` | `cancelBatchScrapeImpl(input: CancelJobInput, deps?: FirecrawlDeps): Promise<CancelJobResult>` | `FIRECRAWL_CANCEL_RETRY` |
| `getJobResults.ts` | `firecrawl.getJobResults` | `getJobResultsImpl(input: GetJobResultsInput, deps?: FirecrawlDeps): Promise<JobResultsPage>` | `FIRECRAWL_RETRY` |
| `startExtract.ts` | `firecrawl.startExtract` | `startExtractImpl(input: StartExtractInput, deps?: FirecrawlDeps): Promise<ExtractJobRef>` | `FIRECRAWL_TRIGGER_RETRY` |
| `awaitExtract.ts` | `firecrawl.awaitExtract` | `awaitExtractImpl(input: AwaitExtractInput, deps?: FirecrawlDeps): Promise<ExtractResult>` | `FIRECRAWL_AWAIT_RETRY` |

- [ ] **Step 1: Write failing delegation tests for synchronous tasks**

Add one test each for `scrapeImpl`, `mapImpl`, and `searchImpl`. Assert exact input forwarding, output forwarding, and required limit forwarding.

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "synchronous"`

Expected: FAIL because the three task modules do not exist.

- [ ] **Step 2: Implement synchronous tasks**

Each implementation is a thin typed delegation. For example:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_RETRY } from "./retry.js";
import type { ScrapeInput, ScrapeResult } from "./types.js";

export async function scrapeImpl(
  input: ScrapeInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<ScrapeResult> {
  return deps.firecrawl.scrape(input);
}

export const scrape = task(
  { name: "firecrawl.scrape", retry: FIRECRAWL_RETRY },
  scrapeImpl,
);
```

Implement `map.ts` and `search.ts` with their exact names and types from the table.

- [ ] **Step 3: Run synchronous task tests**

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "synchronous"`

Expected: Three tests pass.

- [ ] **Step 4: Write failing crawl lifecycle tests**

Test these behaviors:

- `startCrawlImpl` delegates once and returns `kind: "crawl"`.
- `awaitCrawlImpl` returns a `completed` state.
- `awaitCrawlImpl` throws `Firecrawl crawl <id> is still scraping` for `scraping`.
- `awaitCrawlImpl` throws a terminal error for `failed` or `cancelled`.
- `cancelCrawlImpl` delegates with kind `"crawl"`.

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "crawl lifecycle"`

Expected: FAIL because the lifecycle modules do not exist.

- [ ] **Step 5: Implement crawl lifecycle tasks**

Use `pollUntil` only for nonterminal presence checks. Handle status explicitly so failures are not retried as ordinary progress:

```ts
export async function awaitCrawlImpl(
  input: AwaitJobInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<FirecrawlJobState> {
  const state = await deps.firecrawl.getJobState("crawl", input.jobId);
  if (state.status === "scraping") {
    throw new Error(`Firecrawl crawl ${input.jobId} is still scraping.`);
  }
  if (state.status !== "completed") {
    throw new Error(`Firecrawl crawl ${input.jobId} ended with status ${state.status}.`);
  }
  return state;
}
```

Use exhaustive status handling with a `never` check if implemented as a `switch`.

- [ ] **Step 6: Run crawl lifecycle tests**

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "crawl lifecycle"`

Expected: Five tests pass.

- [ ] **Step 7: Write failing batch lifecycle and result-page tests**

Test:

- Start, await, and cancel use kind `"batch"`.
- Await throws for `scraping` and terminal non-success.
- `getJobResultsImpl` forwards `kind`, `cursor`, `maxResults`, and `maxContentChars`.
- A result page preserves an opaque `nextCursor`.
- `getJobResultsImpl` does not require the job to be completed, which allows incremental page consumption.

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "batch and results"`

Expected: FAIL because the four task modules do not exist.

- [ ] **Step 8: Implement batch lifecycle and result tasks**

Implement direct delegation for start, cancel, and result retrieval. Implement `awaitBatchScrapeImpl` with the same explicit terminal-state policy as crawl, but use `"batch"` and the batch-specific error text.

- [ ] **Step 9: Run batch lifecycle and result tests**

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "batch and results"`

Expected: All batch and result tests pass.

- [ ] **Step 10: Write failing extraction lifecycle tests**

Test:

- `startExtractImpl` rejects an input with neither `urls` nor `prompt` before calling the port.
- `startExtractImpl` delegates a valid prompt-only request.
- `awaitExtractImpl` returns completed data.
- `awaitExtractImpl` throws `Firecrawl extract <id> is still processing` for `processing`.
- `awaitExtractImpl` throws the vendor error for `failed` and `cancelled`.
- `maxOutputBytes` reaches `getExtract`.

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts -t "extract lifecycle"`

Expected: FAIL because extraction task modules do not exist.

- [ ] **Step 11: Implement extraction lifecycle tasks**

Validate the start input:

```ts
if ((!input.urls || input.urls.length === 0) && !input.prompt) {
  throw new Error("firecrawl.startExtract requires at least one URL or a prompt.");
}
```

Keep `awaitExtractImpl` status handling exhaustive and return only `ExtractResult`.

- [ ] **Step 12: Export the complete package surface**

`src/index.ts` exports:

- Everything from `types.ts`.
- `firecrawlHttpPort`, `defaultDeps`, `FirecrawlPort`, `FirecrawlDeps`, and `FirecrawlHttpPortOptions`.
- All four retry constants.
- Every wrapped task and raw `*Impl` pair from the 12 task files.

Do not export the webhook adapter from the root.

- [ ] **Step 13: Run the complete Firecrawl task suite**

Run: `pnpm -C packages/tasks-firecrawl test -- test/tasks.test.ts && pnpm -C packages/tasks-firecrawl typecheck`

Expected: All 12 implementations have at least one passing test. All await paths include progress and terminal-failure tests. TypeScript reports no errors.

- [ ] **Step 14: Commit all Firecrawl tasks**

```bash
git add packages/tasks-firecrawl/src packages/tasks-firecrawl/test/tasks.test.ts
git commit -m "feat: add durable Firecrawl tasks"
```

---

### Task 4: Add Firecrawl webhooks, documentation, and package verification

**Milestone:** Finish an independently reviewable and publishable `tasks-firecrawl` package.

**Files:**

- Create: `packages/tasks-firecrawl/src/webhooks/index.ts`
- Create: `packages/tasks-firecrawl/test/webhooks.test.ts`
- Create: `packages/tasks-firecrawl/test/tasks.live.test.ts`
- Create: `packages/tasks-firecrawl/README.md`

**Interfaces:**

- Consumes: `WebhookAdapter`, `WebhookContext`, `WebhookDispatch`, and `WebhookRequest` from `@render-lab/triggers`.
- Produces: Registration-free `verifyFirecrawlSignature()` and `firecrawlAdapter()`.

- [ ] **Step 1: Write failing signature and mapping tests**

Cover:

- `X-Firecrawl-Signature: sha256=<hex>` over the exact raw body.
- Correct secret succeeds.
- Wrong secret, malformed algorithm, malformed hex, missing header, and tampered body fail.
- Constant-time comparison never throws for unequal lengths.
- The adapter reads an explicitly supplied secret.
- The adapter reads `FIRECRAWL_WEBHOOK_SECRET` only when `verify()` runs.
- Crawl, batch scrape, and extraction payloads reach `onEvent`.
- An ignored event maps to `null`.

Run: `pnpm -C packages/tasks-firecrawl test -- test/webhooks.test.ts`

Expected: FAIL because `src/webhooks/index.ts` does not exist.

- [ ] **Step 2: Implement the signed adapter**

Use this public contract:

```ts
export type FirecrawlWebhookFamily = "crawl" | "batch_scrape" | "extract";
export type FirecrawlWebhookEvent =
  | "started"
  | "page"
  | "completed"
  | "failed"
  | "cancelled";

export interface FirecrawlWebhookPayload {
  id: string;
  type: string;
  success?: boolean;
  data?: unknown;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FirecrawlAdapterOptions {
  secret?: string;
  onEvent: (event: {
    family: FirecrawlWebhookFamily;
    event: FirecrawlWebhookEvent;
    payload: FirecrawlWebhookPayload;
  }) => WebhookDispatch | null;
}

export function verifyFirecrawlSignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean;

export function firecrawlAdapter(
  options: FirecrawlAdapterOptions,
): WebhookAdapter;
```

Derive `family` and `event` from Firecrawl's payload `type`, accepting documented forms such as `crawl.completed`, `batch_scrape.page`, and `extract.failed`. Reject an unrecognized family or event by mapping it to `null`. Verify before mapping through the generic trigger server.

- [ ] **Step 3: Run webhook tests**

Run: `pnpm -C packages/tasks-firecrawl test -- test/webhooks.test.ts`

Expected: All webhook tests pass.

- [ ] **Step 4: Add the opt-in live test**

Guard the suite at declaration time:

```ts
import { describe, expect, it } from "vitest";
import { scrapeImpl } from "../src/scrape.js";

describe.skipIf(!process.env.RUN_LIVE)("firecrawl live", () => {
  it("scrapes example.com through the default port", async () => {
    const result = await scrapeImpl({
      url: "https://example.com",
      formats: ["markdown"],
      maxContentChars: 50_000,
    });
    expect(result.document.url).toContain("example.com");
    expect(result.document.markdown).toContain("Example Domain");
  });
});
```

Do not run it without explicit user approval and a real `FIRECRAWL_API_KEY`.

- [ ] **Step 5: Write the Firecrawl README**

Include:

- What the pack does and why it uses direct HTTP.
- Installation and one import example.
- A table of all 12 task names, input type, output type, and retry behavior.
- A start, await, and results example that stores `jobId` and `nextCursor`.
- An extraction example with `maxOutputBytes`.
- A webhook example importing `@render-lab/tasks-firecrawl/webhooks`.
- A payload-limits section that explains required limits and the 4 MB platform cap.
- An environment table with `FIRECRAWL_API_KEY` required for tasks and `FIRECRAWL_WEBHOOK_SECRET` required only for the default webhook verifier.
- A statement that credentials are read lazily.
- A testing section with package build, test, type-check, and opt-in live commands.

- [ ] **Step 6: Verify the Firecrawl package milestone**

Run: `pnpm -C packages/tasks-firecrawl build && pnpm -C packages/tasks-firecrawl test && pnpm -C packages/tasks-firecrawl typecheck`

Expected: Build and type-check exit 0. Unit and webhook tests pass. The live suite reports skipped when `RUN_LIVE` is unset.

- [ ] **Step 7: Verify registration-free webhooks**

Run: `node -e "import('./packages/tasks-firecrawl/dist/webhooks/index.js').then(() => console.log('webhooks import ok'))"`

Expected: Prints `webhooks import ok` without requiring either Firecrawl environment variable and without a duplicate task registration error.

- [ ] **Step 8: Commit the complete Firecrawl package**

```bash
git add packages/tasks-firecrawl
git commit -m "feat: finish Firecrawl package"
```

---

### Task 5: Define the Exa DTO, port, and retry contract

**Milestone:** Produce a compileable, hermetically tested Exa boundary without leaking SDK types.

**Files:**

- Create: `packages/tasks-exa/src/types.ts`
- Create: `packages/tasks-exa/src/client.ts`
- Create: `packages/tasks-exa/src/retry.ts`
- Create: `packages/tasks-exa/test/client.test.ts`

**Interfaces:**

- Consumes: `exa-js@^2.16.0` and `awaitRetry` from `@render-lab/tasks-core`.
- Produces: `ExaPort`, `ExaDeps`, `exaSdkPort`, `defaultDeps`, package-owned DTOs, and all Exa retry constants.

- [ ] **Step 1: Write failing Exa client tests**

Use a structural fake SDK object injected through `ExaSdkFactory`. Prove:

- `EXA_API_KEY` is read only when the first port method runs.
- Search, contents, and answer results map to package DTOs.
- The port calls `agent.runs.create`, `agent.runs.get`, and `agent.runs.cancel`, never `pollUntilFinished` or `createAndWait`.
- `createWebset` first calls `websets.create`.
- A duplicate external ID error calls `websets.get(externalId)` and returns that Webset.
- Webset await support calls `websets.get`, never `waitUntilIdle`.
- Item pagination preserves `nextCursor`.
- Oversized text, agent output, and Webset item pages throw corrective errors.

Run: `pnpm -C packages/tasks-exa test -- test/client.test.ts`

Expected: FAIL because `../src/client.js` does not exist.

- [ ] **Step 2: Define exact Exa DTOs**

Implement:

```ts
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type ExaSearchType =
  | "auto"
  | "fast"
  | "deep-lite"
  | "deep"
  | "deep-reasoning"
  | "instant";

export interface ExaDocument {
  id: string;
  url: string;
  title: string;
  publishedDate: string | null;
  author: string | null;
  text?: string;
  highlights?: string[];
  summary?: string;
}
export interface ExaContentsOptions {
  text?: boolean | { maxCharacters: number };
  highlights?: boolean | { query?: string; numSentences?: number };
  summary?: boolean | { query?: string };
}
export interface SearchInput {
  query: string;
  type?: ExaSearchType;
  numResults: number;
  includeDomains?: string[];
  excludeDomains?: string[];
  startPublishedDate?: string;
  endPublishedDate?: string;
  contents?: ExaContentsOptions;
  maxContentChars: number;
}
export interface SearchResult {
  requestId: string;
  searchType: string;
  results: ExaDocument[];
  costDollars: number | null;
}
export interface GetContentsInput extends ExaContentsOptions {
  urls: string[];
  maxContentChars: number;
}
export interface ContentsResult {
  requestId: string;
  results: ExaDocument[];
  statuses: Array<{
    id: string;
    status: "success" | "error";
    error?: { tag: string; httpStatusCode: number | null };
  }>;
  costDollars: number | null;
}
export interface AnswerInput {
  query: string;
  includeCitationText?: boolean;
  maxContentChars: number;
}
export interface AnswerResult {
  requestId: string;
  answer: JsonValue;
  citations: ExaDocument[];
  costDollars: number | null;
}

export type AgentEffort = "minimal" | "low" | "medium" | "high" | "xhigh" | "auto";
export type AgentStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export interface StartAgentInput {
  query: string;
  outputSchema?: JsonObject;
  effort?: AgentEffort;
  previousRunId?: string;
}
export interface AgentRunRef {
  runId: string;
  status: AgentStatus;
}
export interface AgentPendingState {
  runId: string;
  status: "queued" | "running";
}
export interface AwaitAgentInput {
  runId: string;
  maxOutputBytes: number;
}
export interface AgentGrounding {
  field: string;
  citations: Array<{ url: string; title: string }>;
  confidence: "low" | "medium" | "high" | null;
}
export interface AgentResult {
  runId: string;
  status: "completed";
  text: string | null;
  structured: JsonValue | null;
  grounding: AgentGrounding[];
  costDollars: number | null;
}
export interface CancelAgentInput {
  runId: string;
}
export interface CancelAgentResult {
  runId: string;
  status: "cancelled";
}

export interface WebsetCriterion {
  description: string;
}
export interface WebsetEnrichment {
  description: string;
  format: "text" | "number" | "date" | "boolean";
}
export interface CreateWebsetInput {
  externalId: string;
  query: string;
  count: number;
  criteria?: WebsetCriterion[];
  entity?: { type: string };
  enrichments?: WebsetEnrichment[];
  metadata?: Record<string, string>;
}
export type WebsetStatus = "idle" | "pending" | "running" | "paused";
export interface WebsetDTO {
  id: string;
  externalId: string;
  status: WebsetStatus;
  title: string | null;
  dashboardUrl: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface AwaitWebsetInput {
  websetId: string;
}
export interface CancelWebsetInput {
  websetId: string;
}
export interface CancelWebsetResult {
  websetId: string;
  status: "idle";
}
export interface WebsetItem {
  id: string;
  websetId: string;
  url: string;
  title: string;
  entity: JsonObject;
  enrichments: JsonObject;
  createdAt: string;
  updatedAt: string;
}
export interface ListWebsetItemsInput {
  websetId: string;
  cursor?: string;
  limit: number;
  maxOutputBytes: number;
}
export interface WebsetItemsPage {
  items: WebsetItem[];
  nextCursor: string | null;
  hasMore: boolean;
}
export interface CreateWebsetMonitorInput {
  websetId: string;
  cron: string;
  timezone?: string;
  query: string;
  count: number;
  behavior?: "append" | "override";
}
export interface WebsetMonitorDTO {
  id: string;
  websetId: string;
  status: "enabled" | "disabled";
  cron: string;
  timezone: string;
  nextRunAt: string | null;
}
export interface DeleteWebsetInput {
  websetId: string;
}
export interface DeleteWebsetResult {
  websetId: string;
  deleted: true;
}
```

Recommended README values are `numResults: 10`, `maxContentChars: 200_000`, `limit: 20`, and `maxOutputBytes: 1_000_000`. Keep limits required in DTOs.

- [ ] **Step 3: Define the exact Exa port and SDK seam**

Implement:

```ts
export interface ExaPort {
  search(input: SearchInput): Promise<SearchResult>;
  getContents(input: GetContentsInput): Promise<ContentsResult>;
  answer(input: AnswerInput): Promise<AnswerResult>;
  startAgent(input: StartAgentInput): Promise<AgentRunRef>;
  getAgent(runId: string, maxOutputBytes: number): Promise<
    | AgentPendingState
    | { runId: string; status: "failed" | "cancelled"; error: string }
    | AgentResult
  >;
  cancelAgent(runId: string): Promise<CancelAgentResult>;
  createWebset(input: CreateWebsetInput): Promise<WebsetDTO>;
  getWebset(websetId: string): Promise<WebsetDTO>;
  cancelWebset(websetId: string): Promise<CancelWebsetResult>;
  listWebsetItems(input: ListWebsetItemsInput): Promise<WebsetItemsPage>;
  createWebsetMonitor(input: CreateWebsetMonitorInput): Promise<WebsetMonitorDTO>;
  deleteWebset(websetId: string): Promise<DeleteWebsetResult>;
}

export interface ExaDeps {
  exa: ExaPort;
}

export interface ExaSdkFactory {
  create(apiKey: string): ExaSdk;
}

export interface ExaSdkPortOptions {
  env?: NodeJS.ProcessEnv;
  sdkFactory?: ExaSdkFactory;
}
```

Define `ExaSdk` structurally in `client.ts` with only the SDK methods the port calls. Keep `Exa` and any SDK type imports at the top of the module. The default factory lazily creates `new Exa(apiKey)`.

Mapping requirements:

- Convert absent titles and authors to `""` and `null`.
- Convert `costDollars.total` to one `number | null`.
- Convert SDK output objects recursively to `JsonValue`.
- Measure all document text, highlights, summaries, and citation text against `maxContentChars`.
- Measure agent and item-page JSON with UTF-8 bytes against `maxOutputBytes`.
- Detect duplicate Webset creation through a typed SDK error status of `409`, then call `websets.get(input.externalId)`.
- Use `websets.monitors.create({ websetId, cadence, behavior })` with `behavior.config.parameters`.
- Normalize agent cancel, Webset cancel, and Webset delete 404 or already-terminal responses.

- [ ] **Step 4: Define Exa retry constants**

Implement:

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const EXA_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const EXA_IDEMPOTENT_WRITE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const EXA_CREATE_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};

export const EXA_CANCEL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const EXA_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
```

- [ ] **Step 5: Run Exa client tests and type-check**

Run: `pnpm -C packages/tasks-exa test -- test/client.test.ts && pnpm -C packages/tasks-exa typecheck`

Expected: Client mapping, lazy initialization, no-waiter, idempotency, pagination, and size-limit tests pass. TypeScript reports no errors.

- [ ] **Step 6: Commit the Exa boundary**

```bash
git add packages/tasks-exa/src/types.ts packages/tasks-exa/src/client.ts packages/tasks-exa/src/retry.ts packages/tasks-exa/test/client.test.ts
git commit -m "feat: define Exa task boundary"
```

---

### Task 6: Implement all 12 Exa tasks test-first

**Milestone:** Register the complete approved Exa surface with hermetic task tests.

**Files:**

- Create: `packages/tasks-exa/src/search.ts`
- Create: `packages/tasks-exa/src/getContents.ts`
- Create: `packages/tasks-exa/src/answer.ts`
- Create: `packages/tasks-exa/src/startAgent.ts`
- Create: `packages/tasks-exa/src/awaitAgent.ts`
- Create: `packages/tasks-exa/src/cancelAgent.ts`
- Create: `packages/tasks-exa/src/createWebset.ts`
- Create: `packages/tasks-exa/src/awaitWebset.ts`
- Create: `packages/tasks-exa/src/cancelWebset.ts`
- Create: `packages/tasks-exa/src/listWebsetItems.ts`
- Create: `packages/tasks-exa/src/createWebsetMonitor.ts`
- Create: `packages/tasks-exa/src/deleteWebset.ts`
- Create: `packages/tasks-exa/src/index.ts`
- Create: `packages/tasks-exa/test/tasks.test.ts`

**Interfaces:**

- Consumes: `ExaDeps`, `defaultDeps`, Exa DTOs, and retry constants from Task 5.
- Produces: All 12 approved `exa.*` wrapped tasks and raw implementations.

The exact task contract is:

| File | Task name | Raw signature | Retry |
| --- | --- | --- | --- |
| `search.ts` | `exa.search` | `searchImpl(input: SearchInput, deps?: ExaDeps): Promise<SearchResult>` | `EXA_READ_RETRY` |
| `getContents.ts` | `exa.getContents` | `getContentsImpl(input: GetContentsInput, deps?: ExaDeps): Promise<ContentsResult>` | `EXA_READ_RETRY` |
| `answer.ts` | `exa.answer` | `answerImpl(input: AnswerInput, deps?: ExaDeps): Promise<AnswerResult>` | `EXA_READ_RETRY` |
| `startAgent.ts` | `exa.startAgent` | `startAgentImpl(input: StartAgentInput, deps?: ExaDeps): Promise<AgentRunRef>` | `EXA_CREATE_RETRY` |
| `awaitAgent.ts` | `exa.awaitAgent` | `awaitAgentImpl(input: AwaitAgentInput, deps?: ExaDeps): Promise<AgentResult>` | `EXA_AWAIT_RETRY` |
| `cancelAgent.ts` | `exa.cancelAgent` | `cancelAgentImpl(input: CancelAgentInput, deps?: ExaDeps): Promise<CancelAgentResult>` | `EXA_CANCEL_RETRY` |
| `createWebset.ts` | `exa.createWebset` | `createWebsetImpl(input: CreateWebsetInput, deps?: ExaDeps): Promise<WebsetDTO>` | `EXA_IDEMPOTENT_WRITE_RETRY` |
| `awaitWebset.ts` | `exa.awaitWebset` | `awaitWebsetImpl(input: AwaitWebsetInput, deps?: ExaDeps): Promise<WebsetDTO>` | `EXA_AWAIT_RETRY` |
| `cancelWebset.ts` | `exa.cancelWebset` | `cancelWebsetImpl(input: CancelWebsetInput, deps?: ExaDeps): Promise<CancelWebsetResult>` | `EXA_CANCEL_RETRY` |
| `listWebsetItems.ts` | `exa.listWebsetItems` | `listWebsetItemsImpl(input: ListWebsetItemsInput, deps?: ExaDeps): Promise<WebsetItemsPage>` | `EXA_READ_RETRY` |
| `createWebsetMonitor.ts` | `exa.createWebsetMonitor` | `createWebsetMonitorImpl(input: CreateWebsetMonitorInput, deps?: ExaDeps): Promise<WebsetMonitorDTO>` | `EXA_CREATE_RETRY` |
| `deleteWebset.ts` | `exa.deleteWebset` | `deleteWebsetImpl(input: DeleteWebsetInput, deps?: ExaDeps): Promise<DeleteWebsetResult>` | `EXA_CANCEL_RETRY` |

- [ ] **Step 1: Write failing read-task tests**

Test `searchImpl`, `getContentsImpl`, and `answerImpl` with a fake `ExaPort`. Assert exact forwarding of query, URLs, result counts, and required output limits.

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "read tasks"`

Expected: FAIL because the task modules do not exist.

- [ ] **Step 2: Implement read tasks**

Use thin typed delegation. For example:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_READ_RETRY } from "./retry.js";
import type { SearchInput, SearchResult } from "./types.js";

export async function searchImpl(
  input: SearchInput,
  deps: ExaDeps = defaultDeps,
): Promise<SearchResult> {
  return deps.exa.search(input);
}

export const search = task(
  { name: "exa.search", retry: EXA_READ_RETRY },
  searchImpl,
);
```

- [ ] **Step 3: Run read-task tests**

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "read tasks"`

Expected: Three tests pass.

- [ ] **Step 4: Write failing agent lifecycle tests**

Test:

- Start delegates and returns a run ID.
- Await throws for `queued` and `running`.
- Await returns only `completed`.
- Await throws the vendor error for `failed` and `cancelled`.
- Await forwards `maxOutputBytes`.
- Cancel delegates once and normalizes its result.

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "agent lifecycle"`

Expected: FAIL because agent task modules do not exist.

- [ ] **Step 5: Implement agent lifecycle tasks**

Use exhaustive status handling:

```ts
export async function awaitAgentImpl(
  input: AwaitAgentInput,
  deps: ExaDeps = defaultDeps,
): Promise<AgentResult> {
  const run = await deps.exa.getAgent(input.runId, input.maxOutputBytes);
  switch (run.status) {
    case "queued":
    case "running":
      throw new Error(`Exa agent ${input.runId} is still ${run.status}.`);
    case "completed":
      return run;
    case "failed":
    case "cancelled":
      throw new Error(run.error);
    default: {
      const unexpected: never = run;
      return unexpected;
    }
  }
}
```

- [ ] **Step 6: Run agent lifecycle tests**

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "agent lifecycle"`

Expected: All agent lifecycle tests pass.

- [ ] **Step 7: Write failing Webset lifecycle tests**

Test:

- `createWebsetImpl` rejects blank `externalId`.
- Create forwards external ID, query, criteria, enrichments, and metadata.
- Await returns `idle`.
- Await throws for `pending`, `running`, and `paused`.
- Cancel delegates.
- Delete delegates and returns `deleted: true`.

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "Webset lifecycle"`

Expected: FAIL because Webset lifecycle task modules do not exist.

- [ ] **Step 8: Implement Webset lifecycle tasks**

Validate `externalId.trim().length > 0`. Keep the port responsible for duplicate-create recovery. `awaitWebsetImpl` returns only `idle` and throws `Exa Webset <id> is <status>.` for every non-idle status.

- [ ] **Step 9: Run Webset lifecycle tests**

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "Webset lifecycle"`

Expected: All Webset lifecycle tests pass.

- [ ] **Step 10: Write failing Webset item and monitor tests**

Test:

- Item listing forwards cursor, limit, and byte limit.
- The returned page preserves `hasMore` and `nextCursor`.
- Monitor creation defaults `timezone` to `"Etc/UTC"` and `behavior` to `"append"` before calling the port.
- Monitor creation forwards a five-field cron expression.
- An invalid cron with anything other than five whitespace-separated fields throws before calling the port.

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts -t "Webset items and monitor"`

Expected: FAIL because item and monitor task modules do not exist.

- [ ] **Step 11: Implement Webset item and monitor tasks**

Use:

```ts
const fields = input.cron.trim().split(/\s+/);
if (fields.length !== 5) {
  throw new Error("exa.createWebsetMonitor requires a five-field Unix cron expression.");
}
return deps.exa.createWebsetMonitor({
  ...input,
  timezone: input.timezone ?? "Etc/UTC",
  behavior: input.behavior ?? "append",
});
```

Do not add a scheduler or convenience waiter.

- [ ] **Step 12: Export the complete Exa package surface**

`src/index.ts` exports:

- Everything from `types.ts`.
- `exaSdkPort`, `defaultDeps`, `ExaPort`, `ExaDeps`, `ExaSdkFactory`, and `ExaSdkPortOptions`.
- All five retry constants.
- Every wrapped task and raw `*Impl` pair from the 12 task files.

Do not export webhook code from the root.

- [ ] **Step 13: Run the complete Exa task suite**

Run: `pnpm -C packages/tasks-exa test -- test/tasks.test.ts && pnpm -C packages/tasks-exa typecheck`

Expected: All 12 implementations have at least one passing test. Every async status branch is covered. TypeScript reports no errors.

- [ ] **Step 14: Commit all Exa tasks**

```bash
git add packages/tasks-exa/src packages/tasks-exa/test/tasks.test.ts
git commit -m "feat: add durable Exa tasks"
```

---

### Task 7: Add Exa webhooks, documentation, and package verification

**Milestone:** Finish an independently reviewable and publishable `tasks-exa` package.

**Files:**

- Create: `packages/tasks-exa/src/webhooks/index.ts`
- Create: `packages/tasks-exa/test/webhooks.test.ts`
- Create: `packages/tasks-exa/test/tasks.live.test.ts`
- Create: `packages/tasks-exa/README.md`

**Interfaces:**

- Consumes: Generic webhook interfaces from `@render-lab/triggers`.
- Produces: Registration-free `verifyExaSignature()` and `exaWebsetsAdapter()`.

- [ ] **Step 1: Write failing Exa webhook tests**

Cover:

- Header form `t=<unix-seconds>,v1=<hex>`.
- Signed payload `<timestamp>.<rawBody>`.
- Multiple `v1` entries succeed if any signature matches.
- Correct secret succeeds.
- Missing timestamp, missing signature, malformed timestamp, malformed hex, wrong secret, and tampered body fail.
- Default tolerance rejects timestamps older or newer than 300 seconds.
- An injected `nowSeconds` makes time tests deterministic.
- An explicit secret wins over `EXA_WEBHOOK_SECRET`.
- The environment is read only inside `verify()`.
- Verified `webset.created`, `webset.idle`, `webset.item.created`, `webset.item.enriched`, and `webset.deleted` events reach `onEvent`.

Run: `pnpm -C packages/tasks-exa test -- test/webhooks.test.ts`

Expected: FAIL because `src/webhooks/index.ts` does not exist.

- [ ] **Step 2: Implement the Exa Websets adapter**

Use:

```ts
export interface ExaWebhookPayload {
  id: string;
  object: "event";
  type: string;
  data: unknown;
  createdAt?: string;
  [key: string]: unknown;
}

export interface ExaWebsetsAdapterOptions {
  secret?: string;
  toleranceSeconds?: number;
  nowSeconds?: () => number;
  onEvent: (event: {
    type: string;
    payload: ExaWebhookPayload;
  }) => WebhookDispatch | null;
}

export function verifyExaSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
  options?: { toleranceSeconds?: number; nowSeconds?: () => number },
): boolean;

export function exaWebsetsAdapter(
  options: ExaWebsetsAdapterOptions,
): WebhookAdapter;
```

Parse all comma-separated pairs without using `Object.fromEntries`, which would discard repeated `v1` signatures. Use `timingSafeEqual` after equal-length checks.

- [ ] **Step 3: Run Exa webhook tests**

Run: `pnpm -C packages/tasks-exa test -- test/webhooks.test.ts`

Expected: All signature, tolerance, lazy-environment, and mapping tests pass.

- [ ] **Step 4: Add the opt-in live test**

Guard with `describe.skipIf(!process.env.RUN_LIVE)`. Run one bounded `searchImpl` call for `"Render Workflows"` with `numResults: 1`, no contents, and `maxContentChars: 20_000`. Assert one URL and a nonempty request ID.

Do not run it without explicit user approval and a real `EXA_API_KEY`.

- [ ] **Step 5: Write the Exa README**

Include:

- What the pack does and why it uses the official SDK without convenience waiters.
- Installation and import examples.
- A table of all 12 tasks, input type, output type, and retry behavior.
- Agent start, await, and cancel examples.
- Webset create, await, item pagination, monitor, cancel, and delete examples.
- A warning that `externalId` is required and used to recover duplicate creates.
- A warning that `createWebsetMonitor` and `startAgent` use zero retries.
- Payload-limit guidance and the 4 MB cap.
- A signed webhook example from `@render-lab/tasks-exa/webhooks`.
- An environment table with `EXA_API_KEY` and `EXA_WEBHOOK_SECRET`.
- A statement that credentials are read lazily.
- Package build, test, type-check, and opt-in live commands.

- [ ] **Step 6: Verify the Exa package milestone**

Run: `pnpm -C packages/tasks-exa build && pnpm -C packages/tasks-exa test && pnpm -C packages/tasks-exa typecheck`

Expected: Build and type-check exit 0. Client, task, and webhook tests pass. The live suite reports skipped when `RUN_LIVE` is unset.

- [ ] **Step 7: Verify registration-free webhooks**

Run: `node -e "import('./packages/tasks-exa/dist/webhooks/index.js').then(() => console.log('webhooks import ok'))"`

Expected: Prints `webhooks import ok` without requiring Exa environment variables and without task registration.

- [ ] **Step 8: Commit the complete Exa package**

```bash
git add packages/tasks-exa
git commit -m "feat: finish Exa package"
```

---

### Task 8: Build the `research-agent` composition example test-first

**Milestone:** Demonstrate Firecrawl, Exa, LLM, and Notion composition only after both vendor packages pass their package gates.

**Files:**

- Create: `examples/research-agent/src/config.ts`
- Create: `examples/research-agent/src/pipeline.ts`
- Create: `examples/research-agent/src/main.ts`
- Create: `examples/research-agent/src/cron-trigger.ts`
- Create: `examples/research-agent/test/research.test.ts`
- Create: `examples/research-agent/test/research.live.test.ts`
- Create: `examples/research-agent/.env.example`
- Create: `examples/research-agent/README.md`

**Interfaces:**

- Consumes: `exa.search`, `firecrawl.startBatchScrape`, `firecrawl.awaitBatchScrape`, `firecrawl.getJobResults`, `llm.summarize`, `llm.complete`, and `notion.upsertPage`.
- Produces: `research.run`, `ResearchInput`, `ResearchConfig`, `ResearchRunResult`, and one hermetic cross-package composition proof.

The workflow contract is:

```ts
export interface ResearchInput {
  topic?: string;
  maxSources?: number;
  maxSourceChars?: number;
  model?: string;
  notionDatabaseId?: string;
  notionTitleProperty?: string;
  dryRun?: boolean;
}

export interface ResearchConfig {
  topic: string;
  maxSources: number;
  maxSourceChars: number;
  model?: string;
  notionDatabaseId?: string;
  notionTitleProperty: string;
  dryRun: boolean;
}

export interface ResearchRunResult {
  topic: string;
  sourcesDiscovered: number;
  sourcesRead: number;
  reportChars: number;
  notionUrl: string | null;
  dryRun: boolean;
}
```

Workflow sequence:

1. `exa.search` discovers bounded URLs for the topic.
2. `firecrawl.startBatchScrape` starts one observable batch job for those URLs.
3. `firecrawl.awaitBatchScrape` waits for terminal completion.
4. Repeated `firecrawl.getJobResults` calls consume bounded pages by opaque `nextCursor`.
5. `llm.summarize` fans out across bounded source Markdown.
6. `llm.complete` synthesizes one cited Markdown report.
7. `notion.upsertPage` writes the report by deterministic title unless `dryRun` is true.

- [ ] **Step 1: Write failing config tests**

Test:

- Missing topic throws with guidance for `RESEARCH_TOPIC` or input.
- Input overrides environment.
- Defaults are `maxSources: 8`, `maxSourceChars: 8_000`, `notionTitleProperty: "Name"`, and `dryRun: true`.
- `maxSources` is clamped to 1 through 25.
- `maxSourceChars` is clamped to 1,000 through 50,000.

Run: `pnpm -C examples/research-agent test -- test/research.test.ts -t "config"`

Expected: FAIL because `src/config.ts` does not exist.

- [ ] **Step 2: Implement configuration**

Read:

- `RESEARCH_TOPIC`
- `RESEARCH_MAX_SOURCES`
- `RESEARCH_MAX_SOURCE_CHARS`
- `LLM_MODEL`
- `NOTION_DATABASE_ID`
- `NOTION_TITLE_PROPERTY`
- `DRY_RUN`

Do not read vendor credentials in example code.

- [ ] **Step 3: Run config tests**

Run: `pnpm -C examples/research-agent test -- test/research.test.ts -t "config"`

Expected: Config tests pass.

- [ ] **Step 4: Write the failing composition test**

The Tier 1 test injects fake package operations through the exact pipeline
interface:

```ts
import { describe, expect, it, vi } from "vitest";
import {
  runResearchImpl,
  type ResearchOperations,
} from "../src/pipeline.js";

describe("research-agent composition", () => {
  it("discovers, scrapes, summarizes, synthesizes, and upserts a report", async () => {
    const search: ResearchOperations["search"] = vi.fn(async () => ({
      requestId: "req_1",
      searchType: "auto",
      costDollars: 0.01,
      results: [
        {
          id: "https://example.com/a",
          url: "https://example.com/a",
          title: "Source A",
          publishedDate: null,
          author: null,
        },
        {
          id: "https://example.com/b",
          url: "https://example.com/b",
          title: "Source B",
          publishedDate: null,
          author: null,
        },
      ],
    }));
    const startBatchScrape: ResearchOperations["startBatchScrape"] = vi.fn(
      async () => ({
        jobId: "batch_1",
        kind: "batch",
        statusUrl: "https://api.firecrawl.dev/v2/batch/scrape/batch_1",
      }),
    );
    const awaitBatchScrape: ResearchOperations["awaitBatchScrape"] = vi.fn(
      async () => ({
        jobId: "batch_1",
        kind: "batch",
        status: "completed",
        completed: 2,
        total: 2,
        creditsUsed: 2,
        expiresAt: "2026-07-14T00:00:00Z",
      }),
    );
    const getJobResults: ResearchOperations["getJobResults"] = vi
      .fn()
      .mockResolvedValueOnce({
        job: {
          jobId: "batch_1",
          kind: "batch",
          status: "completed",
          completed: 2,
          total: 2,
          creditsUsed: 2,
          expiresAt: "2026-07-14T00:00:00Z",
        },
        documents: [{
          url: "https://example.com/a",
          title: "Source A",
          description: "",
          statusCode: 200,
          markdown: "A".repeat(12_000),
        }],
        nextCursor: "https://api.firecrawl.dev/v2/batch/scrape/batch_1?skip=1",
      })
      .mockResolvedValueOnce({
        job: {
          jobId: "batch_1",
          kind: "batch",
          status: "completed",
          completed: 2,
          total: 2,
          creditsUsed: 2,
          expiresAt: "2026-07-14T00:00:00Z",
        },
        documents: [{
          url: "https://example.com/b",
          title: "Source B",
          description: "",
          statusCode: 200,
          markdown: "Source B body",
        }],
        nextCursor: null,
      });
    const summarize: ResearchOperations["summarize"] = vi.fn(async (input) => ({
      summary: `Summary of ${input.text.slice(0, 1)}`,
      model: "test/model",
    }));
    const complete: ResearchOperations["complete"] = vi.fn(async () => ({
      text: [
        "# Durable workflows",
        "## Key findings",
        "- Finding",
        "## Sources",
        "- [Source A](https://example.com/a)",
        "- [Source B](https://example.com/b)",
      ].join("\n"),
      model: "test/model",
    }));
    const upsertPage: ResearchOperations["upsertPage"] = vi.fn(async (input) => ({
      id: "page_1",
      url: "https://notion.so/page_1",
      title: input.title,
      properties: {},
      createdTime: "2026-07-13T00:00:00Z",
      lastEditedTime: "2026-07-13T00:00:00Z",
    }));
    const operations: ResearchOperations = {
      search,
      startBatchScrape,
      awaitBatchScrape,
      getJobResults,
      summarize,
      complete,
      upsertPage,
    };

    const result = await runResearchImpl(
      {
        topic: "Durable workflows",
        maxSources: 2,
        maxSourceChars: 8_000,
        notionDatabaseId: "db_1",
        dryRun: false,
      },
      operations,
    );

    expect(startBatchScrape).toHaveBeenCalledWith(
      expect.objectContaining({
        urls: ["https://example.com/a", "https://example.com/b"],
      }),
    );
    expect(awaitBatchScrape).toHaveBeenCalledWith({ jobId: "batch_1" });
    expect(getJobResults).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        jobId: "batch_1",
        cursor: "https://api.firecrawl.dev/v2/batch/scrape/batch_1?skip=1",
      }),
    );
    expect(summarize).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ text: "A".repeat(8_000) }),
    );
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining("https://example.com/a"),
      }),
    );
    expect(upsertPage).toHaveBeenCalledWith(
      expect.objectContaining({
        databaseId: "db_1",
        title: "Research: Durable workflows",
        markdown: expect.stringContaining("[Source A](https://example.com/a)"),
      }),
    );
    expect(result).toEqual({
      topic: "Durable workflows",
      sourcesDiscovered: 2,
      sourcesRead: 2,
      reportChars: expect.any(Number),
      notionUrl: "https://notion.so/page_1",
      dryRun: false,
    });
  });
});
```

Run: `pnpm -C examples/research-agent test -- test/research.test.ts -t "composition"`

Expected: FAIL until the workflow helpers and complete fake chain exist.

- [ ] **Step 5: Implement pipeline helpers and the wrapped workflow**

Keep orchestration testable with an injected operation interface:

```ts
import type {
  SearchInput,
  SearchResult,
} from "@render-lab/tasks-exa";
import type {
  AwaitJobInput,
  FirecrawlJobState,
  FirecrawlJobRef,
  GetJobResultsInput,
  JobResultsPage,
  StartBatchScrapeInput,
} from "@render-lab/tasks-firecrawl";
import type {
  CompleteInput,
  CompleteResult,
  SummarizeInput,
  SummarizeResult,
} from "@render-lab/tasks-llm";
import type {
  PageDTO,
  UpsertPageInput,
} from "@render-lab/tasks-notion";

export interface ResearchOperations {
  search(input: SearchInput): Promise<SearchResult>;
  startBatchScrape(input: StartBatchScrapeInput): Promise<FirecrawlJobRef>;
  awaitBatchScrape(input: AwaitJobInput): Promise<FirecrawlJobState>;
  getJobResults(input: GetJobResultsInput): Promise<JobResultsPage>;
  summarize(input: SummarizeInput): Promise<SummarizeResult>;
  complete(input: CompleteInput): Promise<CompleteResult>;
  upsertPage(input: UpsertPageInput): Promise<PageDTO>;
}

export async function runResearchImpl(
  input: ResearchInput = {},
  operations: ResearchOperations = defaultOperations,
): Promise<ResearchRunResult>;

export const run = task(
  { name: "research.run" },
  (input: ResearchInput = {}) => runResearchImpl(input),
);
```

`runResearchImpl` must:

- Deduplicate Exa URLs before slicing to `maxSources`.
- Throw if Exa returns no usable URLs.
- Request Firecrawl Markdown only.
- Pass `maxResults: maxSources` and `maxContentChars: maxSources * maxSourceChars` to each result-page call.
- Stop when `nextCursor` is null or `maxSources` documents are collected.
- Reject a repeated cursor to prevent a pagination loop.
- Drop documents with empty Markdown.
- Throw if no readable source remains.
- Preserve URL-to-summary ordering.
- Produce a report with `## Key findings` and `## Sources`.
- Print in dry-run mode and skip Notion.
- Use `notion.upsertPage` only when `dryRun` is false and a database ID exists.

- [ ] **Step 6: Run the hermetic example tests**

Run: `pnpm -C examples/research-agent test -- test/research.test.ts`

Expected: Config, pagination-loop, no-results, dry-run, and full composition tests pass.

- [ ] **Step 7: Add service entry points**

`main.ts` imports `./pipeline.js` and registers a `ping` task. `cron-trigger.ts` calls:

```ts
runCron({ task: process.env.CRON_TASK ?? "research.run" })
```

Keep all imports at the top.

- [ ] **Step 8: Add the opt-in live composition test**

Guard with `describe.skipIf(!process.env.RUN_LIVE)`. Run `runResearchImpl` with `maxSources: 1`, `maxSourceChars: 4_000`, and `dryRun: true`. Require Firecrawl, Exa, and the configured LLM credential. Do not write to Notion in this test.

Do not run it without explicit approval because it uses billable vendor APIs.

- [ ] **Step 9: Write `.env.example`**

Include:

- `FIRECRAWL_API_KEY`
- `EXA_API_KEY`
- `ANTHROPIC_API_KEY`
- `LLM_BASE_URL`
- `LLM_API_KEY`
- `LLM_MODEL`
- `NOTION_TOKEN`
- `NOTION_DATABASE_ID`
- `NOTION_TITLE_PROPERTY`
- `RESEARCH_TOPIC`
- `RESEARCH_MAX_SOURCES`
- `RESEARCH_MAX_SOURCE_CHARS`
- `DRY_RUN`
- `RENDER_API_KEY`
- `WORKFLOW_SLUG`
- `CRON_TASK`
- `CRON_INPUT`

Group variables by package. Explain which values are optional in comments. Do not include webhook secrets because this example does not host a webhook receiver.

- [ ] **Step 10: Write the example README**

Include:

- The four-package composition and durable execution sequence.
- A prerequisite build command.
- Local setup and `render workflows dev` commands.
- A local task-list command.
- A `research.run` start command with exact JSON input.
- The dry-run default.
- The environment contract derived from all composed packages.
- Tier 1 and opt-in live test commands.
- Payload-limit behavior.
- A statement that passing Tier 1 tests does not count as end-to-end verification.

- [ ] **Step 11: Verify the example milestone**

Run: `pnpm -C examples/research-agent build && pnpm -C examples/research-agent test && pnpm -C examples/research-agent typecheck`

Expected: Build and type-check exit 0. Hermetic tests pass. The live suite skips without `RUN_LIVE`.

- [ ] **Step 12: Commit the example**

```bash
git add examples/research-agent
git commit -m "feat: add research agent example"
```

---

### Task 9: Run the Wave 1 verification gate

**Milestone:** Prove both packages and the example work together without network access or secrets.

**Files:**

- Modify only if verification exposes a defect: files created in Tasks 1 through 8.
- Do not modify: `docs/verification-tracker.md` unless a separately approved live run succeeds.

**Interfaces:**

- Consumes: Every Wave 1 export and workspace dependency.
- Produces: A green repository build, test, and type-check result.

- [ ] **Step 1: Verify package-level gates independently**

Run:

```bash
pnpm -C packages/tasks-firecrawl build
pnpm -C packages/tasks-firecrawl test
pnpm -C packages/tasks-firecrawl typecheck
pnpm -C packages/tasks-exa build
pnpm -C packages/tasks-exa test
pnpm -C packages/tasks-exa typecheck
```

Expected: All six commands exit 0. Live suites report skipped without `RUN_LIVE`.

- [ ] **Step 2: Verify package exports**

Run:

```bash
node -e "import('@render-lab/tasks-firecrawl').then(m => console.log(['scrape','map','search','startCrawl','awaitCrawl','cancelCrawl','startBatchScrape','awaitBatchScrape','cancelBatchScrape','getJobResults','startExtract','awaitExtract'].every(k => k in m)))"
node -e "import('@render-lab/tasks-exa').then(m => console.log(['search','getContents','answer','startAgent','awaitAgent','cancelAgent','createWebset','awaitWebset','cancelWebset','listWebsetItems','createWebsetMonitor','deleteWebset'].every(k => k in m)))"
```

Expected: Each command prints `true`.

- [ ] **Step 3: Verify example-level gates**

Run:

```bash
pnpm -C examples/research-agent build
pnpm -C examples/research-agent test
pnpm -C examples/research-agent typecheck
```

Expected: All commands exit 0. The Tier 1 composition test proves Exa to Firecrawl to LLM to Notion data flow with fakes.

- [ ] **Step 4: Verify the complete repository**

Run:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Expected: Every workspace builds. Every Tier 1 test passes. Every live suite skips. TypeScript reports no errors.

- [ ] **Step 5: Check task count and naming**

Run:

```bash
rg 'name: "firecrawl\.' packages/tasks-firecrawl/src --glob '*.ts'
rg 'name: "exa\.' packages/tasks-exa/src --glob '*.ts'
```

Expected: Exactly 12 matches for `firecrawl.*` and exactly 12 matches for `exa.*`. Every approved task name appears once.

- [ ] **Step 6: Check webhook isolation and environment access**

Run:

```bash
rg 'task\(' packages/tasks-firecrawl/src/webhooks packages/tasks-exa/src/webhooks
rg 'process\.env' packages/tasks-firecrawl/src packages/tasks-exa/src
```

Expected: The first command returns no matches. The second returns only lazy reads inside client auth or webhook `verify()` paths, never module-level credential constants.

- [ ] **Step 7: Review the final diff**

Run: `git diff --check && git status --short`

Expected: `git diff --check` exits 0. Status contains only intended Wave 1 files and no `.env`, generated `dist`, or credential files.

- [ ] **Step 8: Commit verification fixes only if required**

```bash
git add packages/tasks-firecrawl packages/tasks-exa examples/research-agent pnpm-lock.yaml
git commit -m "test: verify research vendor wave"
```

Skip this commit when verification required no changes.

---

## Self-review checklist

- [x] The Firecrawl surface includes exactly `scrape`, `map`, `search`, `startCrawl`, `awaitCrawl`, `cancelCrawl`, `startBatchScrape`, `awaitBatchScrape`, `cancelBatchScrape`, `getJobResults`, `startExtract`, and `awaitExtract`.
- [x] The Exa surface includes exactly `search`, `getContents`, `answer`, `startAgent`, `awaitAgent`, `cancelAgent`, `createWebset`, `awaitWebset`, `cancelWebset`, `listWebsetItems`, `createWebsetMonitor`, and `deleteWebset`.
- [x] Every task has one file, one raw implementation, one wrapped task, an exact DTO signature, a retry policy, an export, and a hermetic test.
- [x] Firecrawl uses direct HTTP and does not install the Firecrawl SDK.
- [x] Exa uses `exa-js@^2.16.0` without convenience waiters or a second retry layer.
- [x] `exa.createWebset` requires `externalId` and recovers HTTP 409 by reading the existing Webset.
- [x] Start tasks without recoverable identities and monitor creation use zero retries.
- [x] Await tasks use fixed 10-second retries for up to one hour.
- [x] Cancel and delete operations normalize missing or already-terminal resources.
- [x] Document, item, extraction, and agent results enforce explicit output limits.
- [x] Firecrawl and Exa webhook adapters use documented HMAC schemes, constant-time comparison, lazy secrets, and registration-free subpaths.
- [x] Both package READMEs include every task, retry behavior, payload limits, lazy environment contracts, webhook usage, and verification commands.
- [x] Package metadata includes root and `./webhooks` exports, exact SDK peer version `0.6.0`, optional triggers peer metadata, and current dev dependency versions.
- [x] `pnpm-lock.yaml` is the only root file changed.
- [x] The example composes Firecrawl, Exa, LLM, and Notion only after both package milestones pass.
- [x] Tier 1 tests use fakes and no secrets or network.
- [x] Live tests are guarded by `RUN_LIVE=1` and do not update the verification tracker automatically.
- [x] The placeholder and type-consistency scans pass, and all imports remain at module scope.
