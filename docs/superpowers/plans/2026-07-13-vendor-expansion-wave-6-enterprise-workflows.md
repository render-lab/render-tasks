# Vendor Expansion Wave 6: Enterprise Workflows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship 42 durable enterprise workflow tasks across Salesforce, Zendesk, Snowflake, and Twilio, then prove their composition in the `support-data-ops` example.

**Architecture:** Each vendor pack uses a narrow injected port, lazy credentials, JSON-only DTOs, operation-specific durable retries, and one task per file. Salesforce, Zendesk, and Snowflake use direct HTTP to keep pagination and asynchronous job stages observable. Twilio uses the official helper library with automatic retries disabled. Zendesk and Twilio also expose registration-free signed webhook adapters.

**Tech Stack:** TypeScript with ESM and NodeNext, Node.js 20.18.1 or later, pnpm 10, Vitest 4, `@renderinc/sdk` 0.6.0, the shared `@render-lab/tasks-core` HTTP and polling helpers, Salesforce REST and Bulk API 2.0 v67.0, Zendesk API v2, Snowflake SQL API v2, and `twilio` 6.0.2.

## Global constraints

- Use Node.js 20.18.1 or later. The repository-wide baseline ADR and `package.json` engine update from the approved vendor-expansion design must land before this wave executes.
- Keep `@renderinc/sdk` as an exact `0.6.0` peer dependency and development dependency in task packs. Never add it as a regular dependency.
- Use the latest dependency versions available at implementation time except for `@renderinc/sdk`. This plan records `twilio` 6.0.2, `@types/node` 26.1.1, TypeScript 7.0.2, and Vitest 4.1.10 as the latest verified versions on 2026-07-13.
- Use one namespaced task per file. Export both the wrapped task and raw `*Impl`.
- Pass only JSON-serializable DTOs across task boundaries. Do not return SDK objects, `Date`, `Buffer`, streams, `bigint`, or raw `Response` values.
- Put vendor ports, dependency interfaces, lazy default clients, response mapping, and vendor errors in `client.ts`.
- Put operation-specific durable retry constants in `retry.ts`. Disable vendor retries.
- Retry reads after network errors, HTTP 429 responses, and HTTP 5xx responses. Do not retry caller errors.
- Retry writes only when a stable external ID, request ID, optimistic concurrency token, or convergent update makes replay safe.
- Use zero retries for Salesforce bulk submissions and for Twilio message, conversation, and verification writes.
- Keep trigger, await, result, and cancel stages separate for asynchronous work.
- Use fixed-interval durable retry for await tasks. Normalize repeated delete and cancel operations only where the vendor documents an already-terminal response.
- Keep task arguments and results below 4 MB. Every CSV, ticket page, message page, or SQL result task must use explicit page or byte limits.
- Read credentials at first use, not at import.
- Keep Tier 1 tests hermetic. Put live tests behind `describe.skipIf(!process.env.RUN_LIVE)`.
- Put signed vendor adapters behind `./webhooks`. The subpath must not import the package root, call `task()`, initialize a vendor SDK client, or read credentials at import time.
- Do not add Salesforce or Snowflake webhook adapters. Salesforce Change Data Capture and Platform Events use streaming APIs. Snowflake SQL work uses explicit polling.
- Do not mark `docs/verification-tracker.md` E2E boxes from unit tests. Update it only after real vendor calls succeed.
- Use top-level imports only. Add an exhaustive `never` default when switching over a discriminated union or enum.

## Delivery order and ownership

The execution order is:

1. Scaffold all packages and the example, then run one workspace install.
2. Implement and review each vendor package independently.
3. Start the example only after all four package review gates pass.
4. Run example verification, then the whole-wave gate.

Only the scaffolding owner edits `pnpm-lock.yaml` or runs `pnpm install`. Package implementers do not change the lockfile. Each package task ends at a review gate. Do not begin the example with a package gate still open.

## Required task inventory

`tasks-salesforce` registers exactly:

```text
salesforce.getRecord
salesforce.queryRecords
salesforce.createRecord
salesforce.updateRecord
salesforce.upsertRecord
salesforce.deleteRecord
salesforce.submitBulkIngest
salesforce.submitBulkQuery
salesforce.getBulkJob
salesforce.awaitBulkJob
salesforce.getBulkResults
salesforce.cancelBulkJob
```

`tasks-zendesk` registers exactly:

```text
zendesk.getTicket
zendesk.searchTickets
zendesk.createTicket
zendesk.updateTicket
zendesk.replyToTicket
zendesk.listTicketComments
zendesk.startBulkUpdate
zendesk.getJobStatus
zendesk.awaitJob
zendesk.incrementalExportTickets
zendesk.verifyWebhook
```

`tasks-snowflake` registers exactly:

```text
snowflake.query
snowflake.execute
snowflake.insertRows
snowflake.executeMany
snowflake.submitStatement
snowflake.getStatementStatus
snowflake.awaitStatement
snowflake.getStatementResults
snowflake.cancelStatement
```

`tasks-twilio` registers exactly:

```text
twilio.sendMessage
twilio.getMessage
twilio.listMessages
twilio.awaitMessageDelivery
twilio.cancelScheduledMessage
twilio.replyToConversation
twilio.listConversationMessages
twilio.startVerification
twilio.checkVerification
twilio.verifyWebhook
```

---

### Task 1: Scaffold Wave 6 workspaces

**Files:**

- Create: `packages/tasks-salesforce/package.json`
- Create: `packages/tasks-salesforce/tsconfig.json`
- Create: `packages/tasks-zendesk/package.json`
- Create: `packages/tasks-zendesk/tsconfig.json`
- Create: `packages/tasks-snowflake/package.json`
- Create: `packages/tasks-snowflake/tsconfig.json`
- Create: `packages/tasks-twilio/package.json`
- Create: `packages/tasks-twilio/tsconfig.json`
- Create: `examples/support-data-ops/package.json`
- Create: `examples/support-data-ops/tsconfig.json`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Produces five linked pnpm workspaces with build, typecheck, test, and live-test scripts.
- Produces optional `./webhooks` exports only for `tasks-zendesk` and `tasks-twilio`.
- Does not create source, test, or README files. Package tasks own those files.

- [ ] **Step 1: Confirm the Node.js baseline prerequisite**

Run:

```bash
node --version
node -e 'const [major,minor,patch]=process.versions.node.split(".").map(Number); process.exit(major>20 || (major===20 && (minor>18 || (minor===18 && patch>=1))) ? 0 : 1)'
node -e 'const e=require("./package.json").engines.node;if(e!==">=20.18.1")process.exit(1)'
test -f docs/adr/0019-node-20-18-1-baseline.md
```

Expected: The first command prints `v20.18.1` or later, and every subsequent
command exits 0. If any check fails, stop and land the approved Node.js baseline
ADR and root engine change before this wave.

- [ ] **Step 2: Confirm dependency versions before writing manifests**

Run:

```bash
pnpm view twilio version
pnpm view @types/node version
pnpm view typescript version
pnpm view vitest version
```

Expected on 2026-07-13: `6.0.2`, `26.1.1`, `7.0.2`, and `4.1.10`.
Use the returned latest versions in the manifests. Keep `@renderinc/sdk` at
`0.6.0` even if a newer release exists.

- [ ] **Step 3: Create the four package manifests**

Use this complete shape for Salesforce and Snowflake, changing the package name, description, and task list:

```json
{
  "name": "@render-lab/tasks-salesforce",
  "version": "0.1.0",
  "description": "Durable Salesforce REST and Bulk API 2.0 tasks for Render Workflows.",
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

Use this additional manifest shape for Zendesk:

```json
{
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
  "peerDependencies": {
    "@render-lab/triggers": "workspace:*",
    "@renderinc/sdk": "0.6.0"
  },
  "peerDependenciesMeta": {
    "@render-lab/triggers": {
      "optional": true
    }
  },
  "dependencies": {
    "@render-lab/tasks-core": "workspace:*"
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

Use the Zendesk shape for Twilio and add `"twilio": "^6.0.2"` to `dependencies`. Set these names and descriptions:

- `@render-lab/tasks-zendesk`: `Durable Zendesk ticket, bulk job, incremental export, and webhook tasks for Render Workflows.`
- `@render-lab/tasks-snowflake`: `Durable Snowflake SQL API tasks for Render Workflows.`
- `@render-lab/tasks-twilio`: `Durable Twilio Messaging, Conversations, Verify, and webhook tasks for Render Workflows.`

- [ ] **Step 4: Create every package TypeScript configuration**

Write the same content to each package `tsconfig.json`:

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

- [ ] **Step 5: Create the example manifest and TypeScript configuration**

Create `examples/support-data-ops/package.json`:

```json
{
  "name": "@render-lab/support-data-ops",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Demo Render Workflow that syncs Zendesk support data through LLM classification into Salesforce, Snowflake, and Twilio.",
  "scripts": {
    "dev": "tsx src/main.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/main.js",
    "trigger:cron": "node dist/cron-trigger.js",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "dependencies": {
    "@render-lab/tasks-llm": "workspace:*",
    "@render-lab/tasks-salesforce": "workspace:*",
    "@render-lab/tasks-snowflake": "workspace:*",
    "@render-lab/tasks-twilio": "workspace:*",
    "@render-lab/tasks-zendesk": "workspace:*",
    "@render-lab/triggers": "workspace:*",
    "@renderinc/sdk": "0.6.0"
  },
  "devDependencies": {
    "@types/node": "^26.1.1",
    "tsx": "^4.23.0",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

Create `examples/support-data-ops/tsconfig.json` with the package TypeScript configuration from Step 4.

- [ ] **Step 6: Install once from the repository root**

Run:

```bash
pnpm install
```

Expected: pnpm discovers five new workspace projects, resolves `twilio` 6.0.2 or the newer version confirmed in Step 2, updates `pnpm-lock.yaml`, and exits 0.

- [ ] **Step 7: Verify manifest syntax without source files**

Run:

```bash
pnpm --filter @render-lab/tasks-salesforce exec node -p 'require("./package.json").name'
pnpm --filter @render-lab/tasks-zendesk exec node -p 'require("./package.json").name'
pnpm --filter @render-lab/tasks-snowflake exec node -p 'require("./package.json").name'
pnpm --filter @render-lab/tasks-twilio exec node -p 'require("./package.json").name'
pnpm --filter @render-lab/support-data-ops exec node -p 'require("./package.json").name'
```

Expected: The commands print the five exact package names and exit 0.

- [ ] **Step 8: Commit workspace scaffolding**

```bash
git add packages/tasks-salesforce/package.json packages/tasks-salesforce/tsconfig.json \
  packages/tasks-zendesk/package.json packages/tasks-zendesk/tsconfig.json \
  packages/tasks-snowflake/package.json packages/tasks-snowflake/tsconfig.json \
  packages/tasks-twilio/package.json packages/tasks-twilio/tsconfig.json \
  examples/support-data-ops/package.json examples/support-data-ops/tsconfig.json \
  pnpm-lock.yaml
git commit -m "chore: scaffold enterprise workflow packages"
```

---

### Task 2: Implement and review `tasks-salesforce`

**Files:**

- Create: `packages/tasks-salesforce/src/types.ts`
- Create: `packages/tasks-salesforce/src/client.ts`
- Create: `packages/tasks-salesforce/src/retry.ts`
- Create: `packages/tasks-salesforce/src/getRecord.ts`
- Create: `packages/tasks-salesforce/src/queryRecords.ts`
- Create: `packages/tasks-salesforce/src/createRecord.ts`
- Create: `packages/tasks-salesforce/src/updateRecord.ts`
- Create: `packages/tasks-salesforce/src/upsertRecord.ts`
- Create: `packages/tasks-salesforce/src/deleteRecord.ts`
- Create: `packages/tasks-salesforce/src/submitBulkIngest.ts`
- Create: `packages/tasks-salesforce/src/submitBulkQuery.ts`
- Create: `packages/tasks-salesforce/src/getBulkJob.ts`
- Create: `packages/tasks-salesforce/src/awaitBulkJob.ts`
- Create: `packages/tasks-salesforce/src/getBulkResults.ts`
- Create: `packages/tasks-salesforce/src/cancelBulkJob.ts`
- Create: `packages/tasks-salesforce/src/index.ts`
- Create: `packages/tasks-salesforce/test/tasks.test.ts`
- Create: `packages/tasks-salesforce/test/client.test.ts`
- Create: `packages/tasks-salesforce/test/tasks.live.test.ts`
- Create: `packages/tasks-salesforce/README.md`

**Interfaces:**

- Consumes: `createHttpClient`, `throwIfNotOk`, `FetchLike`, and `awaitRetry` from `@render-lab/tasks-core`.
- Produces: `SalesforcePort`, `SalesforceDeps`, `salesforceFetchPort()`, and `defaultDeps`.
- Produces 12 wrapped tasks under the `salesforce` namespace and 12 matching `*Impl` exports.
- Uses REST and Bulk API 2.0 under the pinned path `/services/data/v67.0`.
- Uses `SALESFORCE_INSTANCE_URL` and `SALESFORCE_ACCESS_TOKEN`, both required and read lazily.
- Does not produce a webhook subpath.

- [ ] **Step 1: Define the complete JSON DTO surface**

Create `packages/tasks-salesforce/src/types.ts`:

```ts
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export interface SalesforceRecord {
  id: string;
  object: string;
  fields: JsonObject;
}

export interface GetRecordInput {
  object: string;
  recordId: string;
  fields?: string[];
}
export interface QueryRecordsInput {
  soql?: string;
  nextRecordsUrl?: string;
}
export interface QueryRecordsResult {
  records: SalesforceRecord[];
  totalSize: number;
  done: boolean;
  nextRecordsUrl: string | null;
}
export interface CreateRecordInput {
  object: string;
  fields: JsonObject;
}
export interface RecordMutationResult {
  id: string;
  object: string;
  created: boolean;
}
export interface UpdateRecordInput {
  object: string;
  recordId: string;
  fields: JsonObject;
}
export interface UpdateRecordResult {
  id: string;
  object: string;
  updated: true;
}
export interface UpsertRecordInput {
  object: string;
  externalIdField: string;
  externalId: string;
  fields: JsonObject;
}
export interface DeleteRecordInput {
  object: string;
  recordId: string;
}
export interface DeleteRecordResult {
  id: string;
  object: string;
  deleted: true;
}

export type BulkJobKind = "ingest" | "query";
export type BulkIngestOperation = "insert" | "update" | "upsert" | "delete";
export type BulkJobState =
  | "Open"
  | "UploadComplete"
  | "InProgress"
  | "JobComplete"
  | "Aborted"
  | "Failed";

export interface SubmitBulkIngestInput {
  object: string;
  operation: BulkIngestOperation;
  csv: string;
  externalIdFieldName?: string;
  lineEnding?: "LF" | "CRLF";
  columnDelimiter?: "BACKQUOTE" | "CARET" | "COMMA" | "PIPE" | "SEMICOLON" | "TAB";
}
export interface SubmitBulkQueryInput {
  soql: string;
  operation?: "query" | "queryAll";
  columnDelimiter?: "BACKQUOTE" | "CARET" | "COMMA" | "PIPE" | "SEMICOLON" | "TAB";
  lineEnding?: "LF" | "CRLF";
}
export interface BulkJobRef {
  id: string;
  kind: BulkJobKind;
  state: BulkJobState;
}
export interface GetBulkJobInput {
  jobId: string;
  kind: BulkJobKind;
}
export interface BulkJob extends BulkJobRef {
  object: string | null;
  operation: string;
  createdAt: string | null;
  processedRecords: number;
  failedRecords: number;
  errorMessage: string | null;
}
export interface AwaitBulkJobInput extends GetBulkJobInput {}
export type BulkResultType = "query" | "successful" | "failed" | "unprocessed";
export interface GetBulkResultsInput {
  jobId: string;
  kind: BulkJobKind;
  resultType: BulkResultType;
  locator?: string;
  maxRecords?: number;
  maxBytes?: number;
}
export interface BulkResults {
  jobId: string;
  resultType: BulkResultType;
  csv: string;
  nextLocator: string | null;
  recordCount: number | null;
  byteCount: number;
}
export interface CancelBulkJobInput extends GetBulkJobInput {}
export interface CancelBulkJobResult extends BulkJobRef {}
```

Validate `SubmitBulkIngestInput`: `externalIdFieldName` is required only for `operation: "upsert"`. Reject UTF-8 CSV payloads above 4 MB before network I/O. `getBulkResults` defaults `maxRecords` to 10,000 and `maxBytes` to 3,500,000. Reject responses above `maxBytes` with guidance to lower `maxRecords`.

- [ ] **Step 2: Write failing client tests for auth, versioning, pagination headers, and size limits**

Create `packages/tasks-salesforce/test/client.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { salesforceFetchPort } from "../src/client.js";

describe("salesforceFetchPort", () => {
  it("reads auth lazily and pins REST calls to v67.0", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () => JSON.stringify({ Id: "001", Name: "Acme" }),
      json: async () => ({ Id: "001", Name: "Acme" }),
    }));
    const env: NodeJS.ProcessEnv = {};
    const port = salesforceFetchPort({ fetchImpl, env });
    await expect(port.getRecord("Account", "001", ["Name"])).rejects.toThrow(
      "SALESFORCE_ACCESS_TOKEN",
    );
    env.SALESFORCE_INSTANCE_URL = "https://acme.my.salesforce.com";
    env.SALESFORCE_ACCESS_TOKEN = "secret";
    await port.getRecord("Account", "001", ["Name"]);
    expect(fetchImpl.mock.calls[0]?.[0]).toContain("/services/data/v67.0/sobjects/Account/001");
    expect(fetchImpl.mock.calls[0]?.[1]?.headers?.authorization).toBe("Bearer secret");
  });

  it("returns an opaque Bulk API query locator", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({
        "sforce-locator": "opaque-next",
        "sforce-numberofrecords": "2",
      }),
      text: async () => "Id\n001\n002\n",
      json: async () => ({}),
    }));
    const port = salesforceFetchPort({
      fetchImpl,
      env: {
        SALESFORCE_INSTANCE_URL: "https://acme.my.salesforce.com",
        SALESFORCE_ACCESS_TOKEN: "secret",
      },
    });
    const result = await port.getBulkResults({
      jobId: "750",
      kind: "query",
      resultType: "query",
      maxBytes: 100,
    });
    expect(result.nextLocator).toBe("opaque-next");
    expect(result.recordCount).toBe(2);
  });
});
```

The local Salesforce fetch type must extend the shared `FetchLike` response with `headers: { get(name: string): string | null }`. Do not change `tasks-core` only for Salesforce response headers.

- [ ] **Step 3: Run the client tests and confirm the red state**

Run:

```bash
pnpm -C packages/tasks-salesforce test -- client.test.ts
```

Expected: FAIL because `../src/client.js` does not exist.

- [ ] **Step 4: Define the port and direct HTTP client**

Create `packages/tasks-salesforce/src/client.ts` with this public interface:

```ts
import type { FetchLike } from "@render-lab/tasks-core";
import type {
  BulkJob,
  BulkJobRef,
  BulkResults,
  CancelBulkJobInput,
  CreateRecordInput,
  DeleteRecordInput,
  GetBulkJobInput,
  GetBulkResultsInput,
  JsonObject,
  QueryRecordsInput,
  QueryRecordsResult,
  SalesforceRecord,
  SubmitBulkIngestInput,
  SubmitBulkQueryInput,
  UpdateRecordInput,
  UpsertRecordInput,
} from "./types.js";

export type SalesforceFetchLike = (
  ...args: Parameters<FetchLike>
) => Promise<
  Awaited<ReturnType<FetchLike>> & {
    headers: { get(name: string): string | null };
  }
>;
export interface SalesforcePort {
  getRecord(object: string, recordId: string, fields?: string[]): Promise<SalesforceRecord>;
  queryRecords(input: QueryRecordsInput): Promise<QueryRecordsResult>;
  createRecord(input: CreateRecordInput): Promise<{ id: string }>;
  updateRecord(input: UpdateRecordInput): Promise<void>;
  upsertRecord(input: UpsertRecordInput): Promise<{ id: string; created: boolean }>;
  deleteRecord(input: DeleteRecordInput): Promise<void>;
  submitBulkIngest(input: SubmitBulkIngestInput): Promise<BulkJobRef>;
  submitBulkQuery(input: SubmitBulkQueryInput): Promise<BulkJobRef>;
  getBulkJob(input: GetBulkJobInput): Promise<BulkJob>;
  getBulkResults(input: GetBulkResultsInput): Promise<BulkResults>;
  cancelBulkJob(input: CancelBulkJobInput): Promise<BulkJobRef>;
}
export interface SalesforceDeps {
  salesforce: SalesforcePort;
}
export function salesforceFetchPort(
  options?: { fetchImpl?: SalesforceFetchLike; env?: NodeJS.ProcessEnv },
): SalesforcePort;
export const defaultDeps: SalesforceDeps;
```

Implement these exact HTTP behaviors:

- Normalize `SALESFORCE_INSTANCE_URL` by removing a trailing slash.
- Add `Authorization: Bearer <token>` lazily for every call.
- Map REST records by removing `attributes` and `Id`, preserving the remaining JSON fields under `fields`, and using `attributes.type` or the requested object for `object`.
- Call `GET /sobjects/{object}/{id}?fields=...` for `getRecord`.
- Call `GET /query?q=...` for the first query page and the server-provided relative `nextRecordsUrl` for later pages. Require exactly one of `soql` and `nextRecordsUrl`.
- Call the sObject create, PATCH, external-ID PATCH, and DELETE endpoints for record mutations. Map the external-ID upsert HTTP status: 201 means created and 204 means updated. Read the `Location` header or response body for the record ID.
- For bulk ingest, create the job, upload the CSV to `/jobs/ingest/{id}/batches`, then PATCH `{ state: "UploadComplete" }`. If upload or close fails, include the created job ID in the thrown error so callers can inspect or abort it.
- For bulk query, POST `/jobs/query` with the SOQL and selected format.
- Route job status and cancel calls to `/jobs/ingest` or `/jobs/query` from the discriminant. Use exhaustive switching with a `never` default.
- For query results, read `Sforce-Locator` and `Sforce-NumberOfRecords`. Convert the string `"null"` locator to `null`.
- For ingest results, require `resultType` to be `successful`, `failed`, or `unprocessed` and call the matching CSV endpoint. Return `nextLocator: null`.

- [ ] **Step 5: Implement operation-specific durable retries**

Create `packages/tasks-salesforce/src/retry.ts`:

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const SALESFORCE_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const SALESFORCE_SAFE_WRITE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const SALESFORCE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const SALESFORCE_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 60 * 60 * 1_000,
});
```

Assign retries exactly:

- Read retry: `getRecord`, `queryRecords`, `getBulkJob`, and `getBulkResults`
- Safe-write retry: `updateRecord`, `upsertRecord`, `deleteRecord`, and `cancelBulkJob`
- Zero retry: `createRecord`, `submitBulkIngest`, and `submitBulkQuery`
- Await retry: `awaitBulkJob`

- [ ] **Step 6: Write failing task tests for all 12 operations**

Create `packages/tasks-salesforce/test/tasks.test.ts`. Use a fully typed fake `SalesforcePort`, not `as any`. Cover this matrix:

- `getRecordImpl` passes object, ID, and field selection.
- `queryRecordsImpl` preserves records and opaque `nextRecordsUrl`.
- `createRecordImpl` returns `{ id, object, created: true }`.
- `updateRecordImpl` returns the convergent update result.
- `upsertRecordImpl` preserves the port's created flag.
- `deleteRecordImpl` treats a successful port call as deleted.
- `submitBulkIngestImpl` requires an external ID field for upsert and returns a job ref.
- `submitBulkQueryImpl` defaults operation to `query`.
- `getBulkJobImpl` preserves state and counters.
- `awaitBulkJobImpl` throws for `Open`, `UploadComplete`, and `InProgress`; returns `JobComplete`; throws a terminal message containing the job ID for `Aborted` and `Failed`.
- `getBulkResultsImpl` applies 10,000-record and 3,500,000-byte defaults.
- `cancelBulkJobImpl` returns `Aborted`.

Include this concrete await test:

```ts
import { describe, expect, it, vi } from "vitest";
import { awaitBulkJobImpl } from "../src/awaitBulkJob.js";
import type { BulkJob } from "../src/types.js";
import type { SalesforceDeps, SalesforcePort } from "../src/client.js";

const job = (state: BulkJob["state"]): BulkJob => ({
  id: "750",
  kind: "query",
  state,
  object: null,
  operation: "query",
  createdAt: "2026-07-13T08:00:00Z",
  processedRecords: 2,
  failedRecords: 0,
  errorMessage: null,
});

describe("awaitBulkJobImpl", () => {
  it("polls pending jobs and returns completed jobs", async () => {
    const getBulkJob = vi.fn<() => Promise<BulkJob>>()
      .mockResolvedValueOnce(job("InProgress"))
      .mockResolvedValueOnce(job("JobComplete"));
    const salesforce = { getBulkJob } as unknown as SalesforcePort;
    const deps: SalesforceDeps = { salesforce };
    await expect(awaitBulkJobImpl({ jobId: "750", kind: "query" }, deps)).rejects.toThrow(
      "Salesforce bulk job 750 is InProgress",
    );
    await expect(awaitBulkJobImpl({ jobId: "750", kind: "query" }, deps)).resolves.toEqual(
      job("JobComplete"),
    );
  });
});
```

- [ ] **Step 7: Run the task tests and confirm the red state**

Run:

```bash
pnpm -C packages/tasks-salesforce test -- tasks.test.ts
```

Expected: FAIL because the task modules do not exist.

- [ ] **Step 8: Implement the 12 task files**

Every file imports `task` from `@renderinc/sdk/workflows`, imports its input and result types, delegates to `deps.salesforce`, and exports the raw implementation plus wrapped task. Use this complete shape for `upsertRecord.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_SAFE_WRITE_RETRY } from "./retry.js";
import type { RecordMutationResult, UpsertRecordInput } from "./types.js";

export async function upsertRecordImpl(
  input: UpsertRecordInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<RecordMutationResult> {
  const result = await deps.salesforce.upsertRecord(input);
  return { id: result.id, object: input.object, created: result.created };
}

export const upsertRecord = task(
  { name: "salesforce.upsertRecord", retry: SALESFORCE_SAFE_WRITE_RETRY },
  upsertRecordImpl,
);
```

Implement the other files with their exact exported names and DTO return types:

- `getRecordImpl(input: GetRecordInput): Promise<SalesforceRecord>`
- `queryRecordsImpl(input: QueryRecordsInput): Promise<QueryRecordsResult>`
- `createRecordImpl(input: CreateRecordInput): Promise<RecordMutationResult>`
- `updateRecordImpl(input: UpdateRecordInput): Promise<UpdateRecordResult>`
- `deleteRecordImpl(input: DeleteRecordInput): Promise<DeleteRecordResult>`
- `submitBulkIngestImpl(input: SubmitBulkIngestInput): Promise<BulkJobRef>`
- `submitBulkQueryImpl(input: SubmitBulkQueryInput): Promise<BulkJobRef>`
- `getBulkJobImpl(input: GetBulkJobInput): Promise<BulkJob>`
- `awaitBulkJobImpl(input: AwaitBulkJobInput): Promise<BulkJob>`
- `getBulkResultsImpl(input: GetBulkResultsInput): Promise<BulkResults>`
- `cancelBulkJobImpl(input: CancelBulkJobInput): Promise<CancelBulkJobResult>`

Use an exhaustive state switch in `awaitBulkJobImpl`. Do not catch its pending-state error.

- [ ] **Step 9: Export the full package surface**

Create `packages/tasks-salesforce/src/index.ts`. Export all DTOs, port types, port factories, retry constants, and both exports from each task file. Importing this root must register exactly 12 task names.

- [ ] **Step 10: Run unit tests, build, and typecheck**

Run:

```bash
pnpm -C packages/tasks-salesforce test
pnpm -C packages/tasks-salesforce build
pnpm -C packages/tasks-salesforce typecheck
```

Expected: All tests pass, TypeScript emits `dist`, and typecheck exits 0.

- [ ] **Step 11: Add opt-in live coverage**

Create `packages/tasks-salesforce/test/tasks.live.test.ts`. Guard the suite with `describe.skipIf(!process.env.RUN_LIVE)`. Read `SALESFORCE_LIVE_OBJECT` and `SALESFORCE_LIVE_RECORD_ID` only inside the suite. Exercise `getRecordImpl` and a bounded `queryRecordsImpl` query. Do not create, update, delete, or submit bulk work in the default live suite.

- [ ] **Step 12: Document tasks, auth, pagination, and bulk recovery**

Create `packages/tasks-salesforce/README.md` with:

- An install and import example
- A 12-task reference
- An environment contract for required `SALESFORCE_INSTANCE_URL` and `SALESFORCE_ACCESS_TOKEN`
- The pinned API version `v67.0`
- External-ID upsert guidance for replay-safe workflows
- SOQL pagination through `nextRecordsUrl`
- The ingest lifecycle: create, upload CSV, close, inspect or await, fetch result categories, and abort
- The query lifecycle: submit, await, fetch bounded CSV pages using opaque locators
- A warning that bulk submission and record creation have zero retries
- A note that the package does not expose Salesforce streaming APIs or a generic webhook adapter
- A 4 MB workflow payload warning and the `maxRecords` and `maxBytes` controls

- [ ] **Step 13: Pass the Salesforce package review gate**

Run:

```bash
test "$(rg -l 'name: "salesforce\.' packages/tasks-salesforce/src/*.ts | wc -l | tr -d ' ')" = "12"
test "$(rg -l 'export async function .*Impl' packages/tasks-salesforce/src/*.ts | wc -l | tr -d ' ')" = "12"
pnpm -C packages/tasks-salesforce test
pnpm -C packages/tasks-salesforce build
pnpm -C packages/tasks-salesforce typecheck
```

Expected: Both count checks pass, all Tier 1 tests pass, and build and typecheck exit 0. Reviewer confirms no webhook export, no unbounded CSV return, no retries on creates or bulk submissions, and no vendor object crosses the task boundary.

- [ ] **Step 14: Commit the reviewed Salesforce package**

```bash
git add packages/tasks-salesforce
git commit -m "feat: add durable Salesforce tasks"
```

---

### Task 3: Implement and review `tasks-zendesk`

**Files:**

- Create: `packages/tasks-zendesk/src/types.ts`
- Create: `packages/tasks-zendesk/src/client.ts`
- Create: `packages/tasks-zendesk/src/retry.ts`
- Create: `packages/tasks-zendesk/src/webhook-verification.ts`
- Create: `packages/tasks-zendesk/src/getTicket.ts`
- Create: `packages/tasks-zendesk/src/searchTickets.ts`
- Create: `packages/tasks-zendesk/src/createTicket.ts`
- Create: `packages/tasks-zendesk/src/updateTicket.ts`
- Create: `packages/tasks-zendesk/src/replyToTicket.ts`
- Create: `packages/tasks-zendesk/src/listTicketComments.ts`
- Create: `packages/tasks-zendesk/src/startBulkUpdate.ts`
- Create: `packages/tasks-zendesk/src/getJobStatus.ts`
- Create: `packages/tasks-zendesk/src/awaitJob.ts`
- Create: `packages/tasks-zendesk/src/incrementalExportTickets.ts`
- Create: `packages/tasks-zendesk/src/verifyWebhook.ts`
- Create: `packages/tasks-zendesk/src/webhooks/index.ts`
- Create: `packages/tasks-zendesk/src/index.ts`
- Create: `packages/tasks-zendesk/test/tasks.test.ts`
- Create: `packages/tasks-zendesk/test/client.test.ts`
- Create: `packages/tasks-zendesk/test/webhooks.test.ts`
- Create: `packages/tasks-zendesk/test/tasks.live.test.ts`
- Create: `packages/tasks-zendesk/README.md`

**Interfaces:**

- Consumes: `createHttpClient`, `FetchLike`, and `awaitRetry` from `@render-lab/tasks-core`.
- Produces 11 wrapped tasks under the `zendesk` namespace.
- Produces a registration-free `zendeskAdapter()` and pure `verifyZendeskSignature()`.
- Supports OAuth bearer auth first, with API-token Basic auth as a fallback.
- Uses `ZENDESK_SUBDOMAIN` plus either `ZENDESK_OAUTH_TOKEN` or both `ZENDESK_EMAIL` and `ZENDESK_API_TOKEN`.
- Uses `ZENDESK_WEBHOOK_SECRET` only for signature verification.

- [ ] **Step 1: Define Zendesk DTOs and discriminated inputs**

Create `packages/tasks-zendesk/src/types.ts`:

```ts
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export type TicketStatus = "new" | "open" | "pending" | "hold" | "solved" | "closed";

export interface ZendeskTicket {
  id: number;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: "urgent" | "high" | "normal" | "low" | null;
  requesterId: number | null;
  assigneeId: number | null;
  organizationId: number | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  customFields: { id: number; value: Json }[];
}
export interface ZendeskComment {
  id: number;
  authorId: number;
  body: string;
  public: boolean;
  createdAt: string;
}
export interface GetTicketInput {
  ticketId: number;
}
export interface SearchTicketsInput {
  query: string;
  pageSize?: number;
  afterCursor?: string;
}
export interface TicketPage {
  tickets: ZendeskTicket[];
  nextCursor: string | null;
  hasMore: boolean;
}
export interface CreateTicketInput {
  subject: string;
  comment: { body: string; public?: boolean };
  requester?: { email: string; name?: string };
  priority?: "urgent" | "high" | "normal" | "low";
  tags?: string[];
  customFields?: { id: number; value: Json }[];
}
export interface CreateTicketResult {
  ticket: ZendeskTicket;
}
export interface TicketPatch {
  status?: Exclude<TicketStatus, "closed">;
  priority?: "urgent" | "high" | "normal" | "low" | null;
  assigneeId?: number | null;
  tags?: string[];
  customFields?: { id: number; value: Json }[];
}
export interface UpdateTicketInput {
  ticketId: number;
  updatedAt: string;
  patch: TicketPatch;
}
export interface UpdateTicketResult {
  ticket: ZendeskTicket;
}
export interface ReplyToTicketInput {
  ticketId: number;
  body: string;
  public?: boolean;
  authorId?: number;
}
export interface ReplyToTicketResult {
  ticket: ZendeskTicket;
}
export interface ListTicketCommentsInput {
  ticketId: number;
  pageSize?: number;
  afterCursor?: string;
}
export interface CommentPage {
  comments: ZendeskComment[];
  nextCursor: string | null;
  hasMore: boolean;
}
export interface BulkTicketUpdate {
  id: number;
  updatedAt: string;
  patch: TicketPatch;
}
export interface StartBulkUpdateInput {
  tickets: BulkTicketUpdate[];
}
export interface ZendeskJobRef {
  id: string;
  status: "queued" | "working" | "completed" | "failed" | "killed";
}
export interface ZendeskJob extends ZendeskJobRef {
  total: number;
  progress: number;
  results: Json[];
  message: string | null;
}
export interface GetJobStatusInput {
  jobId: string;
}
export interface AwaitJobInput extends GetJobStatusInput {}
export type IncrementalExportTicketsInput =
  | { startTime: number; cursor?: never }
  | { startTime?: never; cursor: string };
export interface IncrementalTicketPage {
  tickets: ZendeskTicket[];
  nextCursor: string;
  endOfStream: boolean;
}
export interface VerifyWebhookInput {
  rawBody: string;
  signature: string;
  timestamp: string;
  maxAgeSeconds?: number;
}
export interface VerifyWebhookResult {
  valid: boolean;
}
```

Default `pageSize` to 100 and reject values outside 1 through 100. Limit bulk updates to 100 tickets. Require nonempty patches and `updatedAt` on every update. Default `maxAgeSeconds` to 300.

- [ ] **Step 2: Write failing auth, concurrency, pagination, and export client tests**

Create `packages/tasks-zendesk/test/client.test.ts`. Include these assertions:

```ts
import { describe, expect, it, vi } from "vitest";
import { zendeskFetchPort } from "../src/client.js";

describe("zendeskFetchPort", () => {
  it("prefers OAuth and reads it lazily", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: { headers?: Record<string, string> }) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({ ticket: { id: 1, subject: "A", status: "open", tags: [] } }),
    }));
    const env: NodeJS.ProcessEnv = { ZENDESK_SUBDOMAIN: "acme" };
    const port = zendeskFetchPort({ fetchImpl, env });
    await expect(port.getTicket(1)).rejects.toThrow("ZENDESK_OAUTH_TOKEN");
    env.ZENDESK_OAUTH_TOKEN = "oauth";
    await port.getTicket(1);
    expect(fetchImpl.mock.calls[0]?.[1]?.headers?.authorization).toBe("Bearer oauth");
  });

  it("sends safe_update and updated_stamp", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: { body?: string }) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({ ticket: { id: 1, subject: "A", status: "pending", tags: [] } }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    await port.updateTicket({
      ticketId: 1,
      updatedAt: "2026-07-13T08:00:00Z",
      patch: { status: "pending" },
    });
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toContain('"safe_update":true');
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toContain(
      '"updated_stamp":"2026-07-13T08:00:00Z"',
    );
  });
});
```

Also test:

- API-token auth uses Basic base64 of `<email>/token:<api-token>` only when OAuth is absent.
- HTTP 409 throws `ZendeskUpdateConflictError` with the ticket ID and does not hide the conflict as a transient failure.
- Search and comment pages return opaque cursors without auto-pagination.
- Initial incremental export uses `start_time`. Later pages use only `cursor`.
- `end_of_stream`, not ticket count, controls completion.

- [ ] **Step 3: Run client tests and confirm the red state**

Run:

```bash
pnpm -C packages/tasks-zendesk test -- client.test.ts
```

Expected: FAIL because `../src/client.js` does not exist.

- [ ] **Step 4: Define and implement the Zendesk port**

Create `packages/tasks-zendesk/src/client.ts` with:

```ts
export interface ZendeskPort {
  getTicket(ticketId: number): Promise<ZendeskTicket>;
  searchTickets(input: SearchTicketsInput): Promise<TicketPage>;
  createTicket(input: CreateTicketInput): Promise<ZendeskTicket>;
  updateTicket(input: UpdateTicketInput): Promise<ZendeskTicket>;
  replyToTicket(input: ReplyToTicketInput): Promise<ZendeskTicket>;
  listTicketComments(input: ListTicketCommentsInput): Promise<CommentPage>;
  startBulkUpdate(input: StartBulkUpdateInput): Promise<ZendeskJobRef>;
  getJobStatus(jobId: string): Promise<ZendeskJob>;
  incrementalExportTickets(
    input: IncrementalExportTicketsInput,
  ): Promise<IncrementalTicketPage>;
}
export interface ZendeskDeps {
  zendesk: ZendeskPort;
  webhookSecret: () => string;
  now: () => Date;
}
export function zendeskFetchPort(
  options?: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv },
): ZendeskPort;
export const defaultDeps: ZendeskDeps;
```

Implement direct HTTP under `https://<subdomain>.zendesk.com/api/v2`. Map snake_case responses to the DTOs. Use these endpoints:

- `GET /tickets/{id}.json`
- `GET /search.json?query=type%3Aticket...&page[size]=...&page[after]=...`
- `POST /tickets.json`
- `PUT /tickets/{id}.json` with `safe_update` and `updated_stamp`
- `PUT /tickets/{id}.json` with a comment for replies
- `GET /tickets/{id}/comments.json?page[size]=...&page[after]=...`
- `PUT /tickets/update_many.json` with safe-update fields per ticket
- `GET /job_statuses/{id}.json`
- `GET /incremental/tickets/cursor.json?start_time=...` or `?cursor=...`

Reject oversized pages before returning. Preserve a 409 conflict as `ZendeskUpdateConflictError`. The caller must fetch the current ticket and decide whether to retry.

- [ ] **Step 5: Implement retry constants**

Create `packages/tasks-zendesk/src/retry.ts`:

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const ZENDESK_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const ZENDESK_SAFE_WRITE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const ZENDESK_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const ZENDESK_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 30 * 60 * 1_000,
});
```

Use read retry for reads, comments, job status, incremental export, and webhook verification. Use safe-write retry for `updateTicket` and `startBulkUpdate` because each update includes optimistic concurrency fields. Use zero retry for `createTicket` and `replyToTicket`. Use await retry for `awaitJob`.

- [ ] **Step 6: Test webhook verification before implementing it**

Create `packages/tasks-zendesk/test/webhooks.test.ts`:

```ts
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  zendeskAdapter,
  verifyZendeskSignature,
} from "../src/webhooks/index.js";

const secret = "zendesk-secret";
const timestamp = "2026-07-13T08:00:00Z";
const body = '{"type":"zen:event-type:ticket.status_changed","ticket":{"id":42}}';
const signature = createHmac("sha256", secret)
  .update(timestamp + body)
  .digest("base64");

describe("Zendesk webhook verification", () => {
  it("accepts the documented HMAC and rejects tampering", () => {
    expect(verifyZendeskSignature(secret, timestamp, body, signature)).toBe(true);
    expect(verifyZendeskSignature(secret, timestamp, body + "x", signature)).toBe(false);
  });

  it("maps a verified event without importing package task registration", () => {
    const adapter = zendeskAdapter({
      secret,
      maxAgeSeconds: 300,
      now: () => new Date("2026-07-13T08:01:00Z"),
      onEvent: ({ payload }) =>
        payload.ticket?.id === 42
          ? { task: "supportDataOps.run", args: [{ ticketId: 42 }] }
          : null,
    });
    expect(
      adapter.verify({
        rawBody: body,
        headers: {
          "x-zendesk-webhook-signature": signature,
          "x-zendesk-webhook-signature-timestamp": timestamp,
        },
      }),
    ).toBe(true);
  });
});
```

Run:

```bash
pnpm -C packages/tasks-zendesk test -- webhooks.test.ts
```

Expected: FAIL because the webhook subpath does not exist.

- [ ] **Step 7: Implement shared verification, the task, and the adapter**

Create `src/webhook-verification.ts` with constant-time Base64 HMAC-SHA256 verification of `timestamp + rawBody`. Reject missing headers, invalid timestamps, timestamps more than `maxAgeSeconds` from `now`, and unequal signature lengths.

Create `src/verifyWebhook.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import { verifyZendeskSignature } from "./webhook-verification.js";
import type { VerifyWebhookInput, VerifyWebhookResult } from "./types.js";

export async function verifyWebhookImpl(
  input: VerifyWebhookInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<VerifyWebhookResult> {
  return {
    valid: verifyZendeskSignature(
      deps.webhookSecret(),
      input.timestamp,
      input.rawBody,
      input.signature,
      input.maxAgeSeconds ?? 300,
      deps.now(),
    ),
  };
}
export const verifyWebhook = task(
  { name: "zendesk.verifyWebhook", retry: ZENDESK_READ_RETRY },
  verifyWebhookImpl,
);
```

Create `src/webhooks/index.ts`. Export the pure verifier and:

```ts
export interface ZendeskWebhookPayload {
  type?: string;
  ticket?: { id?: number };
  [key: string]: unknown;
}
export interface ZendeskAdapterOptions {
  secret?: string;
  maxAgeSeconds?: number;
  now?: () => Date;
  onEvent: (context: {
    event: string;
    payload: ZendeskWebhookPayload;
  }) => WebhookDispatch | null;
}
export function zendeskAdapter(options: ZendeskAdapterOptions): WebhookAdapter;
```

The adapter reads `ZENDESK_WEBHOOK_SECRET` only inside `verify()`. `map()` derives `event` from `payload.type ?? ""`.

- [ ] **Step 8: Write failing task tests and implement all 11 task files**

Add hermetic tests for each impl before its source file. Include this concurrency assertion:

```ts
const updateTicket = vi.fn(async () => ticket);
await updateTicketImpl(
  {
    ticketId: 42,
    updatedAt: "2026-07-13T08:00:00Z",
    patch: { status: "pending" },
  },
  { ...deps, zendesk: { ...zendesk, updateTicket } },
);
expect(updateTicket).toHaveBeenCalledWith({
  ticketId: 42,
  updatedAt: "2026-07-13T08:00:00Z",
  patch: { status: "pending" },
});
```

Implement these exact exports:

- `getTicketImpl(input: GetTicketInput): Promise<ZendeskTicket>`
- `searchTicketsImpl(input: SearchTicketsInput): Promise<TicketPage>`
- `createTicketImpl(input: CreateTicketInput): Promise<CreateTicketResult>`
- `updateTicketImpl(input: UpdateTicketInput): Promise<UpdateTicketResult>`
- `replyToTicketImpl(input: ReplyToTicketInput): Promise<ReplyToTicketResult>`
- `listTicketCommentsImpl(input: ListTicketCommentsInput): Promise<CommentPage>`
- `startBulkUpdateImpl(input: StartBulkUpdateInput): Promise<ZendeskJobRef>`
- `getJobStatusImpl(input: GetJobStatusInput): Promise<ZendeskJob>`
- `awaitJobImpl(input: AwaitJobInput): Promise<ZendeskJob>`
- `incrementalExportTicketsImpl(input: IncrementalExportTicketsInput): Promise<IncrementalTicketPage>`
- `verifyWebhookImpl(input: VerifyWebhookInput): Promise<VerifyWebhookResult>`

`awaitJobImpl` throws to repoll `queued` and `working`, returns `completed`, and throws terminal errors for `failed` and `killed`. Use an exhaustive state switch.

Run after writing tests and before task implementations:

```bash
pnpm -C packages/tasks-zendesk test -- tasks.test.ts
```

Expected: FAIL with missing task modules. Run it again after implementation. Expected: PASS.

- [ ] **Step 9: Export root and webhook surfaces**

Create `src/index.ts` with DTO, port, retry, and all 11 task exports. Do not export `zendeskAdapter` from the root. The adapter is available only through `@render-lab/tasks-zendesk/webhooks`.

- [ ] **Step 10: Add safe live tests and README**

Create a guarded live test that calls `getTicketImpl` for `ZENDESK_LIVE_TICKET_ID` and a one-page search. Do not create, reply, update, or bulk-update in the default live suite.

Document:

- OAuth and API-token auth precedence
- All 11 tasks
- `ZENDESK_SUBDOMAIN`, `ZENDESK_OAUTH_TOKEN`, `ZENDESK_EMAIL`, `ZENDESK_API_TOKEN`, and `ZENDESK_WEBHOOK_SECRET`
- Safe updates with `updatedAt`, 409 conflict handling, and caller review
- Search and comment cursor pagination
- Cursor-based incremental export and the one-minute exclusion window
- Bulk update job polling and the absence of a cancel operation
- Zero retries for ticket creation and replies
- HMAC-SHA256 webhook verification over timestamp plus raw body
- The registration-free `./webhooks` import

- [ ] **Step 11: Pass the Zendesk package review gate**

Run:

```bash
test "$(rg -l 'name: "zendesk\.' packages/tasks-zendesk/src/*.ts | wc -l | tr -d ' ')" = "11"
test "$(rg -l 'export async function .*Impl' packages/tasks-zendesk/src/*.ts | wc -l | tr -d ' ')" = "11"
test -z "$(rg 'task\(' packages/tasks-zendesk/src/webhooks)"
pnpm -C packages/tasks-zendesk test
pnpm -C packages/tasks-zendesk build
pnpm -C packages/tasks-zendesk typecheck
```

Expected: Counts pass, no task registration appears under `src/webhooks`, all tests pass, and build and typecheck exit 0. Reviewer confirms conflicts surface to callers, no bulk cancel was invented, and ticket or reply creation cannot retry.

- [ ] **Step 12: Commit the reviewed Zendesk package**

```bash
git add packages/tasks-zendesk
git commit -m "feat: add durable Zendesk tasks"
```

---

### Task 4: Implement and review `tasks-snowflake`

**Files:**

- Create: `packages/tasks-snowflake/src/types.ts`
- Create: `packages/tasks-snowflake/src/client.ts`
- Create: `packages/tasks-snowflake/src/retry.ts`
- Create: `packages/tasks-snowflake/src/sql.ts`
- Create: `packages/tasks-snowflake/src/query.ts`
- Create: `packages/tasks-snowflake/src/execute.ts`
- Create: `packages/tasks-snowflake/src/insertRows.ts`
- Create: `packages/tasks-snowflake/src/executeMany.ts`
- Create: `packages/tasks-snowflake/src/submitStatement.ts`
- Create: `packages/tasks-snowflake/src/getStatementStatus.ts`
- Create: `packages/tasks-snowflake/src/awaitStatement.ts`
- Create: `packages/tasks-snowflake/src/getStatementResults.ts`
- Create: `packages/tasks-snowflake/src/cancelStatement.ts`
- Create: `packages/tasks-snowflake/src/index.ts`
- Create: `packages/tasks-snowflake/test/sql.test.ts`
- Create: `packages/tasks-snowflake/test/client.test.ts`
- Create: `packages/tasks-snowflake/test/tasks.test.ts`
- Create: `packages/tasks-snowflake/test/tasks.live.test.ts`
- Create: `packages/tasks-snowflake/README.md`

**Interfaces:**

- Uses `https://<account>.snowflakecomputing.com/api/v2/statements`.
- Supports caller-supplied OAuth, key-pair JWT, or programmatic access tokens. The package does not generate, refresh, or persist tokens.
- Requires a caller-generated UUID `requestId` for every submission and always sends `retry=true`.
- Preserves every SQL API cell as `string | null`.
- Keeps result partitions explicit and returns one bounded partition per call.
- Does not expose a webhook subpath.

- [ ] **Step 1: Define exact SQL API DTOs**

Create `packages/tasks-snowflake/src/types.ts`:

```ts
export type SnowflakeTokenType = "OAUTH" | "KEYPAIR_JWT" | "PROGRAMMATIC_ACCESS_TOKEN";
export type SnowflakeBindingType =
  | "TEXT"
  | "FIXED"
  | "REAL"
  | "BOOLEAN"
  | "DATE"
  | "TIME"
  | "TIMESTAMP_LTZ"
  | "TIMESTAMP_NTZ"
  | "TIMESTAMP_TZ";
export interface SnowflakeBinding {
  type: SnowflakeBindingType;
  value: string | null;
}
export interface StatementContext {
  database?: string;
  schema?: string;
  warehouse?: string;
  role?: string;
}
export interface StatementInput extends StatementContext {
  statement: string;
  requestId: string;
  bindings?: SnowflakeBinding[];
  timeoutSeconds?: number;
}
export interface QueryInput extends StatementInput {
  maxRows?: number;
}
export interface ExecuteInput extends StatementInput {}
export interface SnowflakeColumn {
  name: string;
  type: string;
  nullable: boolean;
  precision: number | null;
  scale: number | null;
}
export interface SnowflakePartition {
  index: number;
  rowCount: number;
  uncompressedSize: number;
}
export interface StatementRef {
  statementHandle: string;
  requestId: string;
}
export interface StatementResult extends StatementRef {
  status: "succeeded";
  columns: SnowflakeColumn[];
  rows: (string | null)[][];
  partitions: SnowflakePartition[];
  partition: number;
}
export interface ExecuteResult extends StatementRef {
  status: "succeeded" | "running";
  affectedRows: number | null;
}
export interface InsertRowsInput extends StatementContext {
  table: string;
  columns: string[];
  rows: (string | number | boolean | null)[][];
  requestId: string;
}
export interface InsertRowsResult extends StatementRef {
  insertedRows: number | null;
}
export interface ExecuteManyInput extends StatementContext {
  statements: string[];
  requestId: string;
  timeoutSeconds?: number;
}
export interface ExecuteManyResult extends StatementRef {
  statementHandles: string[];
}
export interface SubmitStatementInput extends StatementInput {}
export type StatementStatus = "running" | "succeeded" | "failed" | "canceled";
export interface GetStatementStatusInput {
  statementHandle: string;
  requestId: string;
}
export interface StatementStatusResult extends StatementRef {
  status: StatementStatus;
  code: string | null;
  message: string | null;
}
export interface AwaitStatementInput extends GetStatementStatusInput {}
export interface GetStatementResultsInput extends GetStatementStatusInput {
  partition?: number;
  maxBytes?: number;
}
export interface CancelStatementInput extends GetStatementStatusInput {}
export interface CancelStatementResult extends StatementRef {
  canceled: true;
}
```

Validate UUID request IDs before network I/O. Default `timeoutSeconds` to 45, `maxRows` to 10,000, `partition` to 0, and `maxBytes` to 3,500,000. Reject identifiers that cannot be safely double-quoted.

- [ ] **Step 2: Write failing SQL-builder tests**

Create `packages/tasks-snowflake/test/sql.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildInsertRows } from "../src/sql.js";

describe("buildInsertRows", () => {
  it("quotes identifiers and converts every binding to a string", () => {
    const result = buildInsertRows({
      table: "SUPPORT_TICKETS",
      columns: ["TICKET_ID", "URGENT", "SCORE"],
      rows: [[42, true, "9007199254740993"]],
      requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    expect(result.statement).toBe(
      'INSERT INTO "SUPPORT_TICKETS" ("TICKET_ID", "URGENT", "SCORE") VALUES (?, ?, ?)',
    );
    expect(result.bindings).toEqual([
      { type: "FIXED", value: "42" },
      { type: "BOOLEAN", value: "true" },
      { type: "TEXT", value: "9007199254740993" },
    ]);
  });

  it("rejects rows whose width does not match columns", () => {
    expect(() =>
      buildInsertRows({
        table: "T",
        columns: ["A", "B"],
        rows: [["one"]],
        requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    ).toThrow("row 0 has 1 value; expected 2");
  });
});
```

Run:

```bash
pnpm -C packages/tasks-snowflake test -- sql.test.ts
```

Expected: FAIL because `../src/sql.js` does not exist.

- [ ] **Step 3: Implement safe SQL builders**

Create `src/sql.ts` with:

```ts
export function quoteIdentifier(value: string): string;
export function buildInsertRows(input: InsertRowsInput): {
  statement: string;
  bindings: SnowflakeBinding[];
};
export function buildMultiStatement(statements: string[]): {
  statement: string;
  statementCount: number;
};
```

`quoteIdentifier` must reject empty strings and NUL bytes, then escape `"` as `""`. `buildInsertRows` supports one or more rows, emits one parenthesized placeholder group per row, and converts numbers without parsing them back. It maps booleans to lowercase strings, numbers to `FIXED` or `REAL`, strings to `TEXT`, and null to `{ type: "TEXT", value: null }`. `buildMultiStatement` rejects empty input and joins trimmed statements with `";\n"`.

- [ ] **Step 4: Write failing client tests for auth, request identity, and value preservation**

Create `packages/tasks-snowflake/test/client.test.ts`. Test:

- Missing account URL and token fail only on first call.
- Authorization is `Bearer <token>`.
- `X-Snowflake-Authorization-Token-Type` uses the configured token type.
- Every POST includes `requestId=<uuid>&retry=true`.
- The body includes `async`, `timeout`, context fields, bindings keyed from `"1"`, and `parameters.MULTI_STATEMENT_COUNT` when needed.
- HTTP 202 maps to `running` and preserves `statementHandle`.
- HTTP 200 result data remains `(string | null)[][]`, including `"9007199254740993"`, `"123.4500"`, and timestamp strings.
- GET results send the explicit partition and request ID.
- DELETE cancel sends the request ID.
- Responses larger than `maxBytes` fail with partition guidance.

- [ ] **Step 5: Implement the SQL API port**

Create `src/client.ts`:

```ts
export interface SnowflakePort {
  submit(input: StatementInput, options: {
    async: boolean;
    multiStatementCount?: number;
  }): Promise<ExecuteResult | StatementResult | ExecuteManyResult>;
  status(input: GetStatementStatusInput): Promise<StatementStatusResult>;
  results(input: GetStatementResultsInput): Promise<StatementResult>;
  cancel(input: CancelStatementInput): Promise<CancelStatementResult>;
}
export interface SnowflakeDeps {
  snowflake: SnowflakePort;
}
export function snowflakeFetchPort(
  options?: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv },
): SnowflakePort;
export const defaultDeps: SnowflakeDeps;
```

Use these lazy environment variables:

- `SNOWFLAKE_ACCOUNT_URL`, required
- `SNOWFLAKE_TOKEN`, required
- `SNOWFLAKE_TOKEN_TYPE`, optional and validated against the three token types
- `SNOWFLAKE_DATABASE`, `SNOWFLAKE_SCHEMA`, `SNOWFLAKE_WAREHOUSE`, and `SNOWFLAKE_ROLE`, optional defaults overridden by task input

Do not generate JWTs or refresh OAuth tokens. Map HTTP 202 to running. Map 422 status responses by Snowflake code and message. Preserve raw cell strings.

- [ ] **Step 6: Define durable retry policies**

Create `src/retry.ts`:

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const SNOWFLAKE_REQUEST_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const SNOWFLAKE_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
```

All submissions can use `SNOWFLAKE_REQUEST_RETRY` because the caller-supplied UUID and `retry=true` make resubmission idempotent. Status, results, and cancel also use request retry. Await uses the fixed interval.

- [ ] **Step 7: Write failing tests for all nine task implementations**

Create `test/tasks.test.ts` with a typed fake port. Cover:

- `queryImpl` rejects a running response and instructs callers to use `submitStatement`, then returns only bounded completed rows.
- `executeImpl` returns affected-row metadata or a running handle.
- `insertRowsImpl` uses `buildInsertRows`.
- `executeManyImpl` sends `multiStatementCount`.
- `submitStatementImpl` forces `async: true`.
- `getStatementStatusImpl` passes both handle and request ID.
- `awaitStatementImpl` repolls running, returns succeeded, and throws terminal messages for failed and canceled.
- `getStatementResultsImpl` defaults partition and byte limit.
- `cancelStatementImpl` returns the statement and request IDs.

Use this request identity assertion:

```ts
await submitStatementImpl(
  {
    statement: "select 1",
    requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  },
  deps,
);
expect(submit).toHaveBeenCalledWith(
  expect.objectContaining({
    requestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  }),
  { async: true },
);
```

Run before implementation:

```bash
pnpm -C packages/tasks-snowflake test -- tasks.test.ts
```

Expected: FAIL because the task files do not exist.

- [ ] **Step 8: Implement and export all nine tasks**

Create one file per task with these signatures:

- `queryImpl(input: QueryInput): Promise<StatementResult>`
- `executeImpl(input: ExecuteInput): Promise<ExecuteResult>`
- `insertRowsImpl(input: InsertRowsInput): Promise<InsertRowsResult>`
- `executeManyImpl(input: ExecuteManyInput): Promise<ExecuteManyResult>`
- `submitStatementImpl(input: SubmitStatementInput): Promise<StatementRef>`
- `getStatementStatusImpl(input: GetStatementStatusInput): Promise<StatementStatusResult>`
- `awaitStatementImpl(input: AwaitStatementInput): Promise<StatementStatusResult>`
- `getStatementResultsImpl(input: GetStatementResultsInput): Promise<StatementResult>`
- `cancelStatementImpl(input: CancelStatementInput): Promise<CancelStatementResult>`

Wrap them under the exact names from the design. Use an exhaustive status switch in `awaitStatementImpl`. Export all DTOs, port types, builders, retries, tasks, and impls from `src/index.ts`.

- [ ] **Step 9: Add live read-only coverage and README**

The guarded live test submits `select 9007199254740993::number(38,0), 123.4500::number(10,4), current_timestamp()` with a fresh UUID, then asserts every returned cell is a string or null. Do not execute DDL or DML in the default live suite.

The README documents:

- All nine tasks and which are synchronous or asynchronous
- Token types and environment variables
- Caller-generated UUID requirements and `retry=true`
- Why values remain strings
- Explicit result partitions and 3.5 MB default limit
- Trigger, status, await, result, and cancel lifecycle
- `query` behavior when Snowflake returns 202
- The absence of webhooks and the connection-oriented Node driver

- [ ] **Step 10: Pass the Snowflake package review gate**

Run:

```bash
test "$(rg -l 'name: "snowflake\.' packages/tasks-snowflake/src/*.ts | wc -l | tr -d ' ')" = "9"
test "$(rg -l 'export async function .*Impl' packages/tasks-snowflake/src/*.ts | wc -l | tr -d ' ')" = "9"
pnpm -C packages/tasks-snowflake test
pnpm -C packages/tasks-snowflake build
pnpm -C packages/tasks-snowflake typecheck
```

Expected: Counts pass, tests pass, and build and typecheck exit 0. Reviewer confirms every submission requires a UUID, retries resend that UUID with `retry=true`, no result task combines partitions, and no numeric or timestamp cell is parsed.

- [ ] **Step 11: Commit the reviewed Snowflake package**

```bash
git add packages/tasks-snowflake
git commit -m "feat: add durable Snowflake tasks"
```

---

### Task 5: Implement and review `tasks-twilio`

**Files:**

- Create: `packages/tasks-twilio/src/types.ts`
- Create: `packages/tasks-twilio/src/client.ts`
- Create: `packages/tasks-twilio/src/retry.ts`
- Create: `packages/tasks-twilio/src/webhook-validation.ts`
- Create: `packages/tasks-twilio/src/sendMessage.ts`
- Create: `packages/tasks-twilio/src/getMessage.ts`
- Create: `packages/tasks-twilio/src/listMessages.ts`
- Create: `packages/tasks-twilio/src/awaitMessageDelivery.ts`
- Create: `packages/tasks-twilio/src/cancelScheduledMessage.ts`
- Create: `packages/tasks-twilio/src/replyToConversation.ts`
- Create: `packages/tasks-twilio/src/listConversationMessages.ts`
- Create: `packages/tasks-twilio/src/startVerification.ts`
- Create: `packages/tasks-twilio/src/checkVerification.ts`
- Create: `packages/tasks-twilio/src/verifyWebhook.ts`
- Create: `packages/tasks-twilio/src/webhooks/index.ts`
- Create: `packages/tasks-twilio/src/index.ts`
- Create: `packages/tasks-twilio/test/tasks.test.ts`
- Create: `packages/tasks-twilio/test/client.test.ts`
- Create: `packages/tasks-twilio/test/webhooks.test.ts`
- Create: `packages/tasks-twilio/test/tasks.live.test.ts`
- Create: `packages/tasks-twilio/README.md`

**Interfaces:**

- Consumes `twilio` 6.0.2 with `autoRetry: false`.
- Produces 10 wrapped tasks under `twilio`.
- Produces a registration-free `twilioAdapter()` based on the official `validateRequest` and `validateRequestWithBody` helpers.
- Reads `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` lazily.
- Accepts service SIDs per input, with lazy environment fallbacks for Conversations and Verify.

- [ ] **Step 1: Define Twilio DTOs**

Create `src/types.ts`:

```ts
export type MessageStatus =
  | "accepted"
  | "scheduled"
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "undelivered"
  | "failed"
  | "canceled"
  | "receiving"
  | "received";
export interface TwilioMessage {
  sid: string;
  from: string;
  to: string;
  body: string;
  status: MessageStatus;
  direction: string;
  errorCode: number | null;
  errorMessage: string | null;
  dateCreated: string | null;
  dateUpdated: string | null;
  dateSent: string | null;
  numSegments: string;
  price: string | null;
  priceUnit: string | null;
}
export interface SendMessageInput {
  to: string;
  body: string;
  from?: string;
  messagingServiceSid?: string;
  mediaUrls?: string[];
  statusCallback?: string;
  sendAt?: string;
}
export interface GetMessageInput {
  messageSid: string;
}
export interface ListMessagesInput {
  to?: string;
  from?: string;
  dateSentAfter?: string;
  dateSentBefore?: string;
  pageSize?: number;
  pageToken?: string;
}
export interface MessagePage {
  messages: TwilioMessage[];
  nextPageToken: string | null;
}
export interface AwaitMessageDeliveryInput {
  messageSid: string;
  target: "sent" | "delivered" | "read";
}
export interface CancelScheduledMessageInput {
  messageSid: string;
}
export interface CancelScheduledMessageResult {
  message: TwilioMessage;
  canceled: true;
}
export interface ReplyToConversationInput {
  conversationSid: string;
  author: string;
  body: string;
  serviceSid?: string;
}
export interface ConversationMessage {
  sid: string;
  conversationSid: string;
  author: string;
  body: string;
  index: number;
  createdAt: string | null;
}
export interface ListConversationMessagesInput {
  conversationSid: string;
  serviceSid?: string;
  order?: "asc" | "desc";
  pageSize?: number;
  pageToken?: string;
}
export interface ConversationMessagePage {
  messages: ConversationMessage[];
  nextPageToken: string | null;
}
export interface StartVerificationInput {
  to: string;
  channel: "sms" | "call" | "whatsapp" | "email";
  serviceSid?: string;
  locale?: string;
  customFriendlyName?: string;
}
export interface Verification {
  sid: string;
  to: string;
  channel: string;
  status: "pending" | "approved" | "canceled";
  valid: boolean;
}
export interface CheckVerificationInput {
  to: string;
  code: string;
  serviceSid?: string;
}
export interface VerifyWebhookInput {
  url: string;
  signature: string;
  rawBody: string;
  contentType: "application/json" | "application/x-www-form-urlencoded";
}
export interface VerifyWebhookResult {
  valid: boolean;
}
```

Require exactly one of `from` and `messagingServiceSid`. Scheduling requires `messagingServiceSid`, sets `scheduleType: "fixed"`, and validates an ISO timestamp. Default page size to 50 and cap it at 1,000.

- [ ] **Step 2: Write failing client tests for lazy construction and disabled retries**

Create `test/client.test.ts`. Inject a `clientFactory` and assert it is not called at `twilioSdkPort()` construction. On the first operation, assert:

```ts
expect(clientFactory).toHaveBeenCalledWith("AC123", "token", {
  autoRetry: false,
});
```

Also test SDK-object mapping, date conversion to ISO strings, page-token extraction, Conversations service fallback, Verify service fallback, and a clear error when service SIDs are absent.

- [ ] **Step 3: Implement the Twilio port**

Create `src/client.ts`:

```ts
import type { Twilio as TwilioClient } from "twilio";

export interface TwilioPort {
  sendMessage(input: SendMessageInput): Promise<TwilioMessage>;
  getMessage(messageSid: string): Promise<TwilioMessage>;
  listMessages(input: ListMessagesInput): Promise<MessagePage>;
  cancelScheduledMessage(messageSid: string): Promise<TwilioMessage>;
  replyToConversation(input: ReplyToConversationInput): Promise<ConversationMessage>;
  listConversationMessages(
    input: ListConversationMessagesInput,
  ): Promise<ConversationMessagePage>;
  startVerification(input: StartVerificationInput): Promise<Verification>;
  checkVerification(input: CheckVerificationInput): Promise<Verification>;
}
export interface TwilioDeps {
  twilio: TwilioPort;
  authToken: () => string;
}
export function twilioSdkPort(options?: {
  env?: NodeJS.ProcessEnv;
  clientFactory?: (
    accountSid: string,
    authToken: string,
    options: { autoRetry: false },
  ) => TwilioClient;
}): TwilioPort;
export const defaultDeps: TwilioDeps;
```

Use `.page()` rather than `.list()` so each task returns one explicit page. Parse only the `PageToken` query parameter from `nextPageUrl`. Do not return SDK instances.

- [ ] **Step 4: Define Twilio retry policies**

Create `src/retry.ts`:

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const TWILIO_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const TWILIO_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const TWILIO_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 30 * 60 * 1_000,
});
```

Use zero retries for `sendMessage`, `cancelScheduledMessage`, `replyToConversation`, `startVerification`, and `checkVerification`. Use read retry for `getMessage`, both list tasks, and webhook verification. Use await retry for delivery polling.

- [ ] **Step 5: Write failing delivery and write-safety task tests**

Create `test/tasks.test.ts` with a typed fake port. Test every impl. For delivery polling, use:

```ts
it.each([
  ["sent", "sent"],
  ["sent", "delivered"],
  ["sent", "read"],
  ["delivered", "delivered"],
  ["delivered", "read"],
  ["read", "read"],
] as const)("accepts target %s at status %s", async (target, status) => {
  const deps = depsWithMessage({ ...message, status });
  await expect(
    awaitMessageDeliveryImpl({ messageSid: "SM1", target }, deps),
  ).resolves.toMatchObject({ sid: "SM1", status });
});
```

Also assert:

- `accepted`, `scheduled`, `queued`, `sending`, and an insufficient success status throw a poll message.
- `undelivered`, `failed`, and `canceled` throw a terminal error containing `errorCode` and `errorMessage`.
- Send defaults and scheduling validation reach the port.
- Cancellation returns `canceled: true`.
- Conversation and Verify writes delegate once.
- Pages preserve explicit next tokens.

Run:

```bash
pnpm -C packages/tasks-twilio test -- tasks.test.ts
```

Expected: FAIL because task files do not exist.

- [ ] **Step 6: Implement the nine API-backed task files**

Implement:

- `sendMessageImpl(input: SendMessageInput): Promise<TwilioMessage>`
- `getMessageImpl(input: GetMessageInput): Promise<TwilioMessage>`
- `listMessagesImpl(input: ListMessagesInput): Promise<MessagePage>`
- `awaitMessageDeliveryImpl(input: AwaitMessageDeliveryInput): Promise<TwilioMessage>`
- `cancelScheduledMessageImpl(input: CancelScheduledMessageInput): Promise<CancelScheduledMessageResult>`
- `replyToConversationImpl(input: ReplyToConversationInput): Promise<ConversationMessage>`
- `listConversationMessagesImpl(input: ListConversationMessagesInput): Promise<ConversationMessagePage>`
- `startVerificationImpl(input: StartVerificationInput): Promise<Verification>`
- `checkVerificationImpl(input: CheckVerificationInput): Promise<Verification>`

Use exhaustive switches for message status handling. Do not infer that `sent` means `delivered` or `read`.

- [ ] **Step 7: Write webhook tests before implementing the tenth task**

Create `test/webhooks.test.ts`. Test both official validation modes:

- Form-encoded body: parse every key and repeated key from `rawBody`, then call `validateRequest(authToken, signature, url, params)`.
- JSON body: pass the untouched raw body and full URL, including `bodySHA256`, to `validateRequestWithBody`.
- Reject a missing signature or auth token.
- Map a verified status callback to a caller-provided dispatch.
- Confirm `src/webhooks/index.ts` has no import from `../index.js`.

Inject validator functions for deterministic tests instead of reproducing Twilio's signing algorithm.

- [ ] **Step 8: Implement shared validation, `verifyWebhook`, and the adapter**

Create `src/webhook-validation.ts`:

```ts
export interface TwilioValidators {
  validateRequest(
    authToken: string,
    signature: string,
    url: string,
    params: Record<string, string>,
  ): boolean;
  validateRequestWithBody(
    authToken: string,
    signature: string,
    url: string,
    rawBody: string,
  ): boolean;
}
export function verifyTwilioRequest(
  input: VerifyWebhookInput,
  authToken: string,
  validators?: TwilioValidators,
): boolean;
```

Default validators come from top-level imports from `twilio`. Create `verifyWebhook.ts` as a wrapped task using `deps.authToken()` and the shared function.

Create `src/webhooks/index.ts`:

```ts
export interface TwilioWebhookPayload {
  MessageSid?: string;
  MessageStatus?: string;
  ConversationSid?: string;
  [key: string]: unknown;
}
export interface TwilioAdapterOptions {
  url: string;
  authToken?: string;
  contentType?: "application/json" | "application/x-www-form-urlencoded";
  validators?: TwilioValidators;
  onEvent: (context: {
    payload: TwilioWebhookPayload;
  }) => WebhookDispatch | null;
}
export function twilioAdapter(options: TwilioAdapterOptions): WebhookAdapter;
```

Read `TWILIO_AUTH_TOKEN` inside `verify()`. Use the configured canonical public URL exactly. Explain proxy and hostname mismatches in the README.

- [ ] **Step 9: Export, test, and document the package**

Export all DTOs, port symbols, retries, and 10 task pairs from root. Export only validation helpers and adapter symbols from `./webhooks`.

Create a guarded live test that fetches `TWILIO_LIVE_MESSAGE_SID` and optionally lists one message. Do not send, cancel, reply, start a verification, or check a verification in the default live suite.

The README covers:

- All 10 tasks
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_CONVERSATIONS_SERVICE_SID`, and `TWILIO_VERIFY_SERVICE_SID`
- `from` versus `messagingServiceSid`
- Scheduling and cancellation constraints
- Delivery target semantics and terminal failures
- Explicit message and conversation pagination
- Zero retries for all communication and verification writes
- Exact public URL requirements for signature validation
- Form and JSON request validation
- The registration-free webhook import

- [ ] **Step 10: Pass the Twilio package review gate**

Run:

```bash
test "$(rg -l 'name: "twilio\.' packages/tasks-twilio/src/*.ts | wc -l | tr -d ' ')" = "10"
test "$(rg -l 'export async function .*Impl' packages/tasks-twilio/src/*.ts | wc -l | tr -d ' ')" = "10"
test -z "$(rg 'task\(' packages/tasks-twilio/src/webhooks)"
pnpm -C packages/tasks-twilio test
pnpm -C packages/tasks-twilio build
pnpm -C packages/tasks-twilio typecheck
```

Expected: Counts pass, webhook code is registration-free, tests pass, and build and typecheck exit 0. Reviewer confirms `autoRetry: false`, explicit pages, zero-retry writes, and exact URL plus raw-body validation.

- [ ] **Step 11: Commit the reviewed Twilio package**

```bash
git add packages/tasks-twilio
git commit -m "feat: add durable Twilio tasks"
```

---

### Task 6: Build `examples/support-data-ops`

**Files:**

- Create: `examples/support-data-ops/src/config.ts`
- Create: `examples/support-data-ops/src/pipeline.ts`
- Create: `examples/support-data-ops/src/main.ts`
- Create: `examples/support-data-ops/src/cron-trigger.ts`
- Create: `examples/support-data-ops/test/pipeline.test.ts`
- Create: `examples/support-data-ops/test/pipeline.live.test.ts`
- Create: `examples/support-data-ops/.env.example`
- Create: `examples/support-data-ops/README.md`

**Interfaces:**

- Consumes `zendesk.incrementalExportTickets`, `llm.classify`, `salesforce.upsertRecord`, `snowflake.insertRows`, and `twilio.sendMessage`.
- Produces `supportDataOps.run`.
- Requires caller-provided `runId` as a UUID. Uses it as Snowflake's request ID.
- Processes one Zendesk incremental-export page per workflow run. Returns the next cursor to the caller.
- Sends Twilio alerts only for tickets classified `urgent`.

- [ ] **Step 1: Define configuration and workflow types**

Create `src/config.ts`:

```ts
export interface SupportDataOpsInput {
  runId: string;
  startTime?: number;
  cursor?: string;
  alertTo?: string;
}
export interface SupportDataOpsConfig {
  runId: string;
  exportInput: { startTime: number } | { cursor: string };
  salesforceObject: string;
  salesforceExternalIdField: string;
  snowflakeTable: string;
  alertTo: string | null;
  alertFrom: string | null;
  alertMessagingServiceSid: string | null;
  model: string | undefined;
}
export function loadConfig(
  input: SupportDataOpsInput,
  env?: NodeJS.ProcessEnv,
): SupportDataOpsConfig;
```

Require exactly one of `startTime` and `cursor`. Require a valid UUID `runId`. Read:

- `SUPPORT_SALESFORCE_OBJECT`, default `Case`
- `SUPPORT_SALESFORCE_EXTERNAL_ID_FIELD`, default `Zendesk_Ticket_ID__c`
- `SUPPORT_SNOWFLAKE_TABLE`, default `SUPPORT_TICKET_EVENTS`
- `SUPPORT_ALERT_TO`, optional
- `TWILIO_FROM` or `TWILIO_MESSAGING_SERVICE_SID`, required only when alerting
- `LLM_MODEL`, optional

- [ ] **Step 2: Write the failing composition test**

Create `test/pipeline.test.ts`. Test two tickets in one export page:

- The urgent ticket is classified, upserted to Salesforce by Zendesk ticket ID, written to Snowflake, and sent as one Twilio alert.
- The normal ticket is classified, upserted, and written to Snowflake without a Twilio alert.
- Snowflake receives `runId` unchanged as `requestId`.
- The workflow result preserves `nextCursor` and `endOfStream`.
- A rerun with the same run ID uses the same Salesforce external ID and Snowflake request ID.
- Every classify call uses labels `["urgent", "normal"]` and `maxLabels: 1`.
- The fake `"urgent"` and `"normal"` labels map to the matching urgency values.
- Separate cases for an empty label list, multiple labels, and an unknown label
  each reject with `Support classification returned no single urgency label`.

Use a dependency-injected orchestration function:

```ts
export interface SupportDataOpsOperations {
  exportTickets: typeof incrementalExportTicketsImpl;
  classify: typeof classifyImpl;
  upsertSalesforce: typeof upsertRecordImpl;
  insertSnowflake: typeof insertRowsImpl;
  sendTwilio: typeof sendMessageImpl;
}
export async function runSupportDataOps(
  input: SupportDataOpsInput,
  operations: SupportDataOpsOperations,
): Promise<SupportDataOpsResult>;
```

The test supplies closures around each impl with typed fake vendor deps. It must not call wrapped tasks, read real environment variables, or use the network.

Run:

```bash
pnpm -C examples/support-data-ops test -- pipeline.test.ts
```

Expected: FAIL because `src/pipeline.ts` does not exist.

- [ ] **Step 3: Implement the orchestration function and wrapped workflow**

Create `src/pipeline.ts` with:

```ts
export interface ProcessedTicket {
  ticketId: number;
  urgency: "urgent" | "normal";
  salesforceRecordId: string;
  alerted: boolean;
}
export interface SupportDataOpsResult {
  runId: string;
  processed: ProcessedTicket[];
  nextCursor: string;
  endOfStream: boolean;
  warehouseRows: number;
}
```

The flow is:

1. Fetch one incremental Zendesk page.
2. For each ticket, call `llm.classify` with labels `urgent` and `normal` and
   `maxLabels: 1`. Include ticket subject, description, status, priority, and
   tags. Require exactly one returned label. Map `"urgent"` to `"urgent"` and
   `"normal"` to `"normal"`. Throw `Support classification returned no single
   urgency label` for an empty, multiple, or unknown result instead of guessing
   or silently defaulting.
3. Upsert one Salesforce record using the ticket ID string as the configured external ID. Fields include `Subject`, `Description`, `Status`, `Priority`, `Zendesk_Updated_At__c`, and the external ID field.
4. Build one Snowflake row per ticket with columns `RUN_ID`, `ZENDESK_TICKET_ID`, `SALESFORCE_RECORD_ID`, `URGENCY`, `STATUS`, `UPDATED_AT`, and `SUMMARY`. Call `insertRows` once with the input `runId`.
5. Send a Twilio message for each urgent ticket only when `alertTo` is configured. Include ticket ID, subject, and Salesforce record ID.
6. Return the processed tickets and Zendesk cursor.

Export `runSupportDataOps` for Tier 1 tests. Export the wrapped task:

```ts
export const run = task(
  { name: "supportDataOps.run" },
  async (input: SupportDataOpsInput): Promise<SupportDataOpsResult> =>
    runSupportDataOps(input, wrappedOperations),
);
```

`wrappedOperations` uses the wrapped vendor tasks. It must be defined at module scope with top-level imports.

- [ ] **Step 4: Add service entry points**

Create `src/main.ts` that imports `./pipeline.js`, registers a `supportDataOps.ping` task, and starts the local example using the same shape as `examples/support-to-crm/src/main.ts`.

Create `src/cron-trigger.ts` using `@render-lab/triggers`. Generate a UUID for `runId` once per cron dispatch and use a start time at least 60 seconds in the past. Do not loop pages inside the cron helper.

- [ ] **Step 5: Add guarded live composition coverage**

Create `test/pipeline.live.test.ts`, guarded by `describe.skipIf(!process.env.RUN_LIVE)`. Require `SUPPORT_LIVE_START_TIME` and a fresh `SUPPORT_LIVE_RUN_ID`. The live test may read Zendesk, classify, upsert a dedicated Salesforce sandbox object, and insert into a dedicated Snowflake test table. It sends Twilio only when `SUPPORT_LIVE_SEND_ALERT=1`.

Keep the default `RUN_LIVE=1` behavior safe by requiring all dedicated live-resource variables before making writes. A missing variable must skip the test with a clear message, not fall back to production names.

- [ ] **Step 6: Document the example and environment contract**

Create `.env.example` with names and empty values only:

```dotenv
ZENDESK_SUBDOMAIN=
ZENDESK_OAUTH_TOKEN=
ZENDESK_EMAIL=
ZENDESK_API_TOKEN=
SALESFORCE_INSTANCE_URL=
SALESFORCE_ACCESS_TOKEN=
SNOWFLAKE_ACCOUNT_URL=
SNOWFLAKE_TOKEN=
SNOWFLAKE_TOKEN_TYPE=
SNOWFLAKE_DATABASE=
SNOWFLAKE_SCHEMA=
SNOWFLAKE_WAREHOUSE=
SNOWFLAKE_ROLE=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM=
TWILIO_MESSAGING_SERVICE_SID=
SUPPORT_ALERT_TO=
SUPPORT_SALESFORCE_OBJECT=Case
SUPPORT_SALESFORCE_EXTERNAL_ID_FIELD=Zendesk_Ticket_ID__c
SUPPORT_SNOWFLAKE_TABLE=SUPPORT_TICKET_EVENTS
LLM_MODEL=
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
```

The README explains the one-page reconciliation model, cursor handoff, external-ID upsert, Snowflake request ID, zero-retry Twilio alert, local commands, task input, result shape, and live-test safeguards.

- [ ] **Step 7: Verify the example**

Run:

```bash
pnpm -C examples/support-data-ops test
pnpm -C examples/support-data-ops build
pnpm -C examples/support-data-ops typecheck
```

Expected: Tier 1 composition tests pass, live tests are skipped without `RUN_LIVE`, and build and typecheck exit 0.

- [ ] **Step 8: Pass the example review gate**

Reviewer confirms:

- All four new vendor packs and `tasks-llm` are exercised.
- One run processes one explicit Zendesk page.
- Salesforce uses an external ID.
- Snowflake receives the caller's UUID.
- Twilio sends only urgent alerts and cannot retry.
- No secret appears in source, tests, `.env.example`, logs, or returned DTOs.
- The example does not claim E2E verification from hermetic tests.

- [ ] **Step 9: Commit the reviewed composition example**

```bash
git add examples/support-data-ops
git commit -m "feat: add support data operations example"
```

---

### Task 7: Run Wave 6 verification

**Files:**

- Modify only if real live tests succeeded: `docs/verification-tracker.md`

**Interfaces:**

- Consumes all package and example review gates.
- Produces a buildable, type-safe, hermetically tested Wave 6.

- [ ] **Step 1: Re-run each package gate independently**

Run:

```bash
pnpm -C packages/tasks-salesforce build
pnpm -C packages/tasks-salesforce test
pnpm -C packages/tasks-salesforce typecheck
pnpm -C packages/tasks-zendesk build
pnpm -C packages/tasks-zendesk test
pnpm -C packages/tasks-zendesk typecheck
pnpm -C packages/tasks-snowflake build
pnpm -C packages/tasks-snowflake test
pnpm -C packages/tasks-snowflake typecheck
pnpm -C packages/tasks-twilio build
pnpm -C packages/tasks-twilio test
pnpm -C packages/tasks-twilio typecheck
```

Expected: Every command exits 0. Tier 1 tests make no network calls.

- [ ] **Step 2: Verify task registration counts and package exports**

Run:

```bash
test "$(rg -l 'name: "salesforce\.' packages/tasks-salesforce/src/*.ts | wc -l | tr -d ' ')" = "12"
test "$(rg -l 'name: "zendesk\.' packages/tasks-zendesk/src/*.ts | wc -l | tr -d ' ')" = "11"
test "$(rg -l 'name: "snowflake\.' packages/tasks-snowflake/src/*.ts | wc -l | tr -d ' ')" = "9"
test "$(rg -l 'name: "twilio\.' packages/tasks-twilio/src/*.ts | wc -l | tr -d ' ')" = "10"
node -e 'Promise.all([
  import("./packages/tasks-salesforce/dist/index.js"),
  import("./packages/tasks-zendesk/dist/index.js"),
  import("./packages/tasks-snowflake/dist/index.js"),
  import("./packages/tasks-twilio/dist/index.js"),
  import("./packages/tasks-zendesk/dist/webhooks/index.js"),
  import("./packages/tasks-twilio/dist/webhooks/index.js")
]).then(() => console.log("Wave 6 exports load"))'
```

Expected: All count checks pass and Node prints `Wave 6 exports load`.

- [ ] **Step 3: Verify webhook isolation**

Run:

```bash
test -z "$(rg '@renderinc/sdk|task\(' packages/tasks-zendesk/src/webhooks packages/tasks-twilio/src/webhooks)"
test -z "$(rg 'from "\.\./index\.js"|from "\.\./\.\./src/index\.js"' packages/tasks-zendesk/src/webhooks packages/tasks-twilio/src/webhooks)"
```

Expected: Both commands exit 0 with no output.

- [ ] **Step 4: Run the example gate**

Run:

```bash
pnpm -C examples/support-data-ops build
pnpm -C examples/support-data-ops test
pnpm -C examples/support-data-ops typecheck
```

Expected: Build, Tier 1 composition tests, and typecheck pass. Live tests skip.

- [ ] **Step 5: Run whole-repository verification**

Run:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Expected: Every workspace builds, all Tier 1 tests pass, all live tests skip without `RUN_LIVE`, and all typechecks pass.

- [ ] **Step 6: Check package contents**

Run:

```bash
pnpm -C packages/tasks-salesforce pack --dry-run
pnpm -C packages/tasks-zendesk pack --dry-run
pnpm -C packages/tasks-snowflake pack --dry-run
pnpm -C packages/tasks-twilio pack --dry-run
```

Expected: Each tarball preview includes only package metadata and `dist`; Zendesk and Twilio include compiled webhook subpaths. No tests, source credentials, `.env` files, or workspace-only artifacts appear.

- [ ] **Step 7: Run optional real-service verification**

Run only with dedicated sandbox credentials:

```bash
RUN_LIVE=1 pnpm -C packages/tasks-salesforce test -- tasks.live.test.ts
RUN_LIVE=1 pnpm -C packages/tasks-zendesk test -- tasks.live.test.ts
RUN_LIVE=1 pnpm -C packages/tasks-snowflake test -- tasks.live.test.ts
RUN_LIVE=1 pnpm -C packages/tasks-twilio test -- tasks.live.test.ts
RUN_LIVE=1 pnpm -C examples/support-data-ops test -- pipeline.live.test.ts
```

Expected: Configured live suites pass. Unconfigured suites skip with named missing-variable reasons. Update `docs/verification-tracker.md` only for vendors and example paths that made successful real calls.

## Self-review notes

- **Spec coverage:** The plan includes exactly 12 Salesforce tasks, 11 Zendesk tasks, nine Snowflake tasks, 10 Twilio tasks, and `examples/support-data-ops`.
- **Auth coverage:** Salesforce uses a lazy instance URL and OAuth access token. Zendesk prefers OAuth and supports API-token Basic auth. Snowflake accepts caller-managed OAuth, key-pair JWT, or programmatic access tokens. Twilio lazily constructs the official client from account SID and auth token.
- **Async coverage:** Salesforce bulk work separates submit, status, await, results, and cancel. Zendesk bulk updates separate submit, status, and await because Zendesk exposes no cancel. Snowflake separates submit, status, await, partitioned results, and cancel. Twilio separates message send, status read, delivery await, and scheduled cancellation.
- **Pagination and result coverage:** Salesforce preserves SOQL URLs and Bulk API locators. Zendesk preserves search, comments, and incremental-export cursors. Snowflake returns one explicit result partition. Twilio uses one SDK page and exposes page tokens.
- **Replay safety:** Salesforce creation and bulk submission use zero retries. Salesforce external-ID upserts can retry. Zendesk creates and replies use zero retries, and updates carry optimistic concurrency timestamps. Every Snowflake submission requires a caller UUID and sends `retry=true`. Twilio communication and verification writes use zero retries.
- **Webhook coverage:** Zendesk verifies Base64 HMAC-SHA256 over timestamp plus raw body and enforces freshness. Twilio uses the official form or JSON validator with the exact public URL. Salesforce and Snowflake intentionally have no adapters.
- **Payload coverage:** CSV and SQL result tasks default below the 4 MB workflow limit and expose bounded paging controls.
- **Documentation coverage:** Every package includes task reference, auth and environment contract, retry semantics, paging or lifecycle behavior, live-test notes, and limitations. The example `.env.example` derives from all composed packages.
- **Metadata coverage:** Each task pack is publishable from `dist`, uses exact SDK 0.6.0 peer and development dependencies, and uses current toolchain dependencies. Zendesk and Twilio declare the optional triggers peer for webhook type imports.
- **ADR coverage:** This wave follows ADRs 0001 through 0017. It does not add a new package-shape decision. The Node.js 20.18.1 baseline ADR from the approved cross-cutting design is a prerequisite, not duplicated here.
- **Type consistency:** Example operations consume the exact `*Impl` and DTO names defined in package tasks. `runId` is the same UUID passed to Snowflake, Zendesk ticket IDs become Salesforce external IDs, and all webhook adapters use the existing `WebhookAdapter` contract.
- **Placeholder scan:** The plan contains no deferred implementation markers. Every implementation step names exact files, interfaces, behavior, tests, commands, and expected outcomes.
- **Execution boundaries:** Task 1 is serial. Tasks 2 through 5 can run independently after scaffolding. Task 6 starts only after all four package gates. Task 7 is the final serial gate.
