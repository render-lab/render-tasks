# Vendor Expansion Wave 5 App Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship four 12-task modern application operations packs and a hermetic `guarded-release-response` example that composes Datadog, LaunchDarkly, WorkOS, and PostHog.

**Architecture:** Each package is a vendor-first, direct-HTTP pack with one task per file, JSON-only DTOs, an injected port, lazy credentials, and durable retry as the only retry layer. Read and convergent-write tasks use transient retry, non-idempotent creates use zero retries, and await tasks poll by throwing under a fixed-interval retry policy. Registration-free webhook subpaths expose only security claims the vendors support.

**Tech Stack:** TypeScript 7, ESM with NodeNext resolution, Node.js 20.18.1 or later, pnpm 10, Vitest 4, `@renderinc/sdk` 0.6.0, `@render-lab/tasks-core`, `@render-lab/triggers`, and vendor REST APIs.

## Global constraints

- Use Node.js 20.18.1 or later. The repository-wide baseline ADR and engine update from Wave 2 must land before this wave executes.
- Pin `@renderinc/sdk` to exact version `0.6.0` in `peerDependencies` and `devDependencies`. Do not add it as a regular dependency.
- Resolve every other newly added external dependency to its latest release at execution time. These packs use direct HTTP and therefore add no vendor SDK dependency.
- Use one namespaced task per file, and export both the wrapped task and its raw `*Impl`.
- Pass only JSON-serializable DTOs across task boundaries. Do not expose `Response`, `Headers`, `Date`, `Map`, `Set`, `bigint`, or vendor client objects.
- Inject a vendor port through a `*Deps` interface. Construct the default fetch-backed port without reading credentials until its first method call.
- Use `createHttpClient` and `FetchLike` from `@render-lab/tasks-core`. Do not implement a second generic HTTP client.
- Keep vendor retries off. Direct HTTP performs one request per port method, while the wrapped task retry policy remains the single retry source.
- Apply transient retry only to reads and replay-safe convergent writes. Use `NO_RETRY` for creates and other operations that can duplicate external work.
- Use `awaitRetry` for fixed-interval polling. Await implementations throw while pending, return on success, and throw a distinct terminal error on failure.
- Treat HTTP `404` or a vendor terminal state as success only for repeated cancel, revoke, or delete semantics explicitly listed in this plan.
- Keep all Tier 1 tests hermetic. Tests inject fake ports, fake fetch implementations, fake clocks, and webhook secrets. They do not read real credentials or use the network.
- Keep every payload and result below the 4 MB Render Workflows limit. List and query inputs have explicit bounds, and PostHog query/export results return bounded JSON or URLs rather than file bytes.
- Put webhook adapters behind a registration-free `./webhooks` export. That subpath must not import the package root, register tasks, initialize clients, or read credentials at import time.
- Add package task tables, retry and idempotency notes, webhook security semantics, installation instructions, and environment contracts to each README.
- Add all package root exports to `src/index.ts`. Add only webhook symbols to `src/webhooks/index.ts`.
- Give every public package version `0.1.0`, MIT license metadata, repository metadata, public npm access, emitted `dist` files, and ESM root exports. Add a `./webhooks` export only to Datadog, LaunchDarkly, and WorkOS.
- Do not add an ADR. Wave 5 follows the accepted package, retry, DTO, and vendor-owned webhook decisions without changing a hard rule.
- Do not mark any item in `docs/verification-tracker.md` as end-to-end verified unless a real vendor call succeeds. Hermetic tests are not end-to-end verification.

## Prerequisite gate

Before Task 1, run:

```bash
node --version
node -p "require('./package.json').engines.node"
test -f docs/adr/0019-node-20-18-1-baseline.md
```

Expected: Node.js reports 20.18.1 or later, the root engine requires 20.18.1 or
later, and the Wave 2 baseline ADR exists. Stop if any check fails.

## File map and milestone boundaries

Each numbered task is an independently reviewable milestone. Commit only after its package or example builds, type-checks, and passes its focused tests.

| Milestone | Creates or modifies | Review boundary |
| --- | --- | --- |
| 1 | Four package manifests, four TypeScript configs, one example manifest/config, and `pnpm-lock.yaml` | Workspaces install with exact SDK pin and current toolchain |
| 2 | `packages/tasks-datadog/**` | All 12 Datadog tasks and truthful shared-secret webhook adapter |
| 3 | `packages/tasks-launchdarkly/**` | All 12 LaunchDarkly tasks, approval polling, instruction union, and signed webhook adapter |
| 4 | `packages/tasks-workos/**` | All 12 WorkOS tasks, ordered event reconciliation, and replay-resistant signed webhook adapter |
| 5 | `packages/tasks-posthog/**` | All 12 PostHog tasks, bounded query/export polling, and no generic webhook adapter |
| 6 | `examples/guarded-release-response/**` | Hermetic cross-package guarded release response |
| 7 | Package and wave verification | All focused and repository-wide gates pass |

The common package source layout is exact:

```text
packages/tasks-VENDOR/
  README.md
  package.json
  tsconfig.json
  src/client.ts
  src/index.ts
  src/retry.ts
  src/types.ts
  src/TASK.ts
  src/webhooks/index.ts       # Datadog, LaunchDarkly, and WorkOS only
  test/tasks.test.ts
  test/webhooks.test.ts       # Datadog, LaunchDarkly, and WorkOS only
```

Every task file uses this complete shape, with the package-specific types, port call, and retry constant listed in its milestone:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type VendorDeps } from "./client.js";
import { TASK_RETRY } from "./retry.js";
import type { OperationInput, OperationResult } from "./types.js";

export async function operationImpl(
  input: OperationInput,
  deps: VendorDeps = defaultDeps,
): Promise<OperationResult> {
  return deps.vendor.operation(input);
}

export const operation = task(
  { name: "vendor.operation", retry: TASK_RETRY },
  operationImpl,
);
```

## Task 1: Scaffold the five workspaces

**Files:**

- Create: `packages/tasks-datadog/package.json`
- Create: `packages/tasks-datadog/tsconfig.json`
- Create: `packages/tasks-launchdarkly/package.json`
- Create: `packages/tasks-launchdarkly/tsconfig.json`
- Create: `packages/tasks-workos/package.json`
- Create: `packages/tasks-workos/tsconfig.json`
- Create: `packages/tasks-posthog/package.json`
- Create: `packages/tasks-posthog/tsconfig.json`
- Create: `examples/guarded-release-response/package.json`
- Create: `examples/guarded-release-response/tsconfig.json`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Produces: Four public `@render-lab/tasks-*` workspaces and one private example workspace.
- Consumes: Existing workspace discovery from `pnpm-workspace.yaml`, shared TypeScript config, tasks-core, triggers, and SDK 0.6.0.

- [ ] **Step 1: Write exact public package manifests**

Create each public manifest with the common fields below. Set `name`, `description`, and `repository.directory` to the exact values in the following table.

| Directory | `name` | `description` |
| --- | --- | --- |
| `packages/tasks-datadog` | `@render-lab/tasks-datadog` | Durable Datadog monitor, incident, downtime, and event tasks for Render Workflows. |
| `packages/tasks-launchdarkly` | `@render-lab/tasks-launchdarkly` | Durable LaunchDarkly flag, approval, and scheduled change tasks for Render Workflows. |
| `packages/tasks-workos` | `@render-lab/tasks-workos` | Durable WorkOS organization, invitation, directory, and event tasks for Render Workflows. |
| `packages/tasks-posthog` | `@render-lab/tasks-posthog` | Durable PostHog ingestion, feature flag, query, export, and annotation tasks for Render Workflows. |

Use this exact manifest shape for Datadog, LaunchDarkly, and WorkOS, substituting only the table values and the package name in `repository.directory`:

```json
{
  "name": "@render-lab/tasks-datadog",
  "version": "0.1.0",
  "description": "Durable Datadog monitor, incident, downtime, and event tasks for Render Workflows.",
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
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/render-lab/render-tasks.git",
    "directory": "packages/tasks-datadog"
  },
  "homepage": "https://github.com/render-lab/render-tasks#readme",
  "bugs": {
    "url": "https://github.com/render-lab/render-tasks/issues"
  },
  "publishConfig": {
    "access": "public"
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

PostHog has no webhook export and no triggers peer or development dependency. Its `exports` contains only `"."`.

- [ ] **Step 2: Write the exact private example manifest**

Create `examples/guarded-release-response/package.json`:

```json
{
  "name": "@render-lab/guarded-release-response",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Demo Render Workflow: guard a LaunchDarkly release using Datadog, PostHog, and WorkOS signals.",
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
    "@render-lab/tasks-datadog": "workspace:*",
    "@render-lab/tasks-launchdarkly": "workspace:*",
    "@render-lab/tasks-posthog": "workspace:*",
    "@render-lab/tasks-workos": "workspace:*",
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

- [ ] **Step 3: Add identical TypeScript project configs**

Create all five `tsconfig.json` files with:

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

- [ ] **Step 4: Install once and verify workspace discovery**

Run:

```bash
pnpm install
pnpm --filter '@render-lab/tasks-datadog' --filter '@render-lab/tasks-launchdarkly' --filter '@render-lab/tasks-workos' --filter '@render-lab/tasks-posthog' --filter '@render-lab/guarded-release-response' list --depth -1
```

Expected: `pnpm install` exits 0, updates `pnpm-lock.yaml` once, and the list command prints all five workspace names without an unmatched-filter error.

- [ ] **Step 5: Commit the workspace boundary**

```bash
git add packages/tasks-datadog/package.json packages/tasks-datadog/tsconfig.json packages/tasks-launchdarkly/package.json packages/tasks-launchdarkly/tsconfig.json packages/tasks-workos/package.json packages/tasks-workos/tsconfig.json packages/tasks-posthog/package.json packages/tasks-posthog/tsconfig.json examples/guarded-release-response/package.json examples/guarded-release-response/tsconfig.json pnpm-lock.yaml
git commit -m "chore: scaffold app operations wave"
```

## Task 2: Implement `tasks-datadog`

**Files:**

- Create: `packages/tasks-datadog/src/types.ts`
- Create: `packages/tasks-datadog/src/client.ts`
- Create: `packages/tasks-datadog/src/retry.ts`
- Create: `packages/tasks-datadog/src/index.ts`
- Create: `packages/tasks-datadog/src/searchMonitors.ts`
- Create: `packages/tasks-datadog/src/getMonitor.ts`
- Create: `packages/tasks-datadog/src/awaitMonitorRecovery.ts`
- Create: `packages/tasks-datadog/src/createIncident.ts`
- Create: `packages/tasks-datadog/src/getIncident.ts`
- Create: `packages/tasks-datadog/src/updateIncident.ts`
- Create: `packages/tasks-datadog/src/createIncidentTodo.ts`
- Create: `packages/tasks-datadog/src/updateIncidentTodo.ts`
- Create: `packages/tasks-datadog/src/scheduleDowntime.ts`
- Create: `packages/tasks-datadog/src/cancelDowntime.ts`
- Create: `packages/tasks-datadog/src/postEvent.ts`
- Create: `packages/tasks-datadog/src/searchEvents.ts`
- Create: `packages/tasks-datadog/src/webhooks/index.ts`
- Create: `packages/tasks-datadog/test/tasks.test.ts`
- Create: `packages/tasks-datadog/test/webhooks.test.ts`
- Create: `packages/tasks-datadog/README.md`

**Interfaces:**

- Consumes: `createHttpClient`, `awaitRetry`, `pollGate`, `FetchLike`, `WebhookAdapter`, and SDK `Retry`.
- Produces: 12 `datadog.*` tasks, their raw implementations and DTOs, `DatadogPort`, `DatadogDeps`, retry constants, and `datadogSharedSecretAdapter`.

- [ ] **Step 1: Define the DTO contract before tests**

Create `types.ts` with these exact public shapes:

```ts
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type MonitorState = "Alert" | "Warn" | "No Data" | "OK" | "Unknown";
export interface MonitorDTO {
  id: number;
  name: string;
  type: string;
  overallState: MonitorState;
  message: string;
  query: string;
  tags: string[];
}
export interface SearchMonitorsInput { query?: string; page?: number; perPage?: number }
export interface GetMonitorInput { monitorId: number }
export interface AwaitMonitorRecoveryInput { monitorId: number }
export interface AwaitMonitorRecoveryResult {
  monitorId: number;
  state: "OK";
  recovered: true;
}

export type IncidentStatus = "active" | "stable" | "resolved" | "unknown";
export interface IncidentDTO {
  id: string;
  title: string;
  customerImpactScope: string | null;
  severity: string | null;
  status: IncidentStatus;
  createdAt: string | null;
  modifiedAt: string | null;
}
export interface CreateIncidentInput {
  title: string;
  customerImpactScope?: string;
  severity?: string;
}
export interface GetIncidentInput { incidentId: string }
export interface UpdateIncidentInput {
  incidentId: string;
  title?: string;
  customerImpactScope?: string;
  severity?: string;
  status?: Exclude<IncidentStatus, "unknown">;
}

export interface IncidentTodoDTO {
  id: string;
  incidentId: string;
  content: string;
  completed: boolean;
  dueDate: string | null;
  assignees: string[];
}
export interface CreateIncidentTodoInput {
  incidentId: string;
  content: string;
  dueDate?: string;
  assignees?: string[];
}
export interface UpdateIncidentTodoInput {
  incidentId: string;
  todoId: string;
  content?: string;
  completed?: boolean;
  dueDate?: string | null;
  assignees?: string[];
}

export interface DowntimeDTO {
  id: string;
  scope: string;
  monitorId: number | null;
  status: string;
  start: string | null;
  end: string | null;
  message: string | null;
}
export interface ScheduleDowntimeInput {
  scope: string;
  monitorId?: number;
  start?: string;
  end?: string;
  message?: string;
  timezone?: string;
}
export interface CancelDowntimeInput { downtimeId: string }
export interface CancelDowntimeResult { downtimeId: string; canceled: true }

export interface EventDTO {
  id: string;
  title: string;
  text: string;
  timestamp: string | null;
  tags: string[];
  url: string | null;
  alertType: string | null;
}
export interface PostEventInput {
  title: string;
  text: string;
  tags?: string[];
  alertType?: string;
  aggregationKey?: string;
}
export interface SearchEventsInput {
  query?: string;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}
export interface EventPage {
  events: EventDTO[];
  nextCursor: string | null;
}
```

Validate `perPage` and `limit` as integers from 1 through 100. Reject an update incident or todo input with no mutable field before calling the port.

- [ ] **Step 2: Write the failing task tests**

Create `test/tasks.test.ts` with a `fakeDeps(partial: Partial<DatadogPort>)` helper whose unspecified methods throw `unexpected call`. Import and exercise all 12 `*Impl` functions. Use this exact behavior matrix:

| Implementation | Required failing assertion |
| --- | --- |
| `searchMonitorsImpl` | Passes `query`, `page`, and `perPage`. Rejects `perPage: 101`. |
| `getMonitorImpl` | Returns the plain mapped monitor |
| `awaitMonitorRecoveryImpl` | Returns on `OK`, throws `still not recovered` on `Alert`, and throws `monitor state is unknown` on `Unknown` |
| `createIncidentImpl` | Delegates once and returns the incident |
| `getIncidentImpl` | Delegates by incident ID |
| `updateIncidentImpl` | Passes an absolute patch and rejects an empty patch |
| `createIncidentTodoImpl` | Delegates once and returns a todo |
| `updateIncidentTodoImpl` | Passes an absolute patch and rejects an empty patch |
| `scheduleDowntimeImpl` | Delegates once and returns the downtime |
| `cancelDowntimeImpl` | Returns `{ downtimeId, canceled: true }` when the port reports canceled or already absent |
| `postEventImpl` | Delegates once and returns the event |
| `searchEventsImpl` | Returns `events` and `nextCursor`. Rejects `limit: 101`. |

The recovery test must include:

```ts
it("polls an alerting monitor and returns only after recovery", async () => {
  const getMonitor = vi
    .fn()
    .mockResolvedValueOnce({ ...monitor, overallState: "Alert" as const })
    .mockResolvedValueOnce({ ...monitor, overallState: "OK" as const });
  const deps = fakeDeps({ getMonitor });
  await expect(
    awaitMonitorRecoveryImpl({ monitorId: 7 }, deps),
  ).rejects.toThrow(/still not recovered/);
  await expect(
    awaitMonitorRecoveryImpl({ monitorId: 7 }, deps),
  ).resolves.toEqual({ monitorId: 7, state: "OK", recovered: true });
});
```

- [ ] **Step 3: Run the tests to prove the package is red**

Run: `pnpm -C packages/tasks-datadog test`

Expected: FAIL because `../src/client.js` and the task modules do not exist.

- [ ] **Step 4: Implement the port and HTTP mapping**

Define this exact port in `client.ts`:

```ts
export interface DatadogPort {
  searchMonitors(input: SearchMonitorsInput): Promise<MonitorDTO[]>;
  getMonitor(monitorId: number): Promise<MonitorDTO>;
  createIncident(input: CreateIncidentInput): Promise<IncidentDTO>;
  getIncident(incidentId: string): Promise<IncidentDTO>;
  updateIncident(input: UpdateIncidentInput): Promise<IncidentDTO>;
  createIncidentTodo(input: CreateIncidentTodoInput): Promise<IncidentTodoDTO>;
  updateIncidentTodo(input: UpdateIncidentTodoInput): Promise<IncidentTodoDTO>;
  scheduleDowntime(input: ScheduleDowntimeInput): Promise<DowntimeDTO>;
  cancelDowntime(downtimeId: string): Promise<"canceled" | "absent">;
  postEvent(input: PostEventInput): Promise<EventDTO>;
  searchEvents(input: SearchEventsInput): Promise<EventPage>;
}
export interface DatadogDeps { datadog: DatadogPort }
export function datadogFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): DatadogPort;
export const defaultDeps: DatadogDeps;
```

Use `DD_SITE` default `datadoghq.com`, base URL `https://api.${site}`, and lazy values from `DD_API_KEY` and `DD_APP_KEY` for the `DD-API-KEY` and `DD-APPLICATION-KEY` headers. Map these endpoints:

- `GET /api/v1/monitor/search`
- `GET /api/v1/monitor/{monitorId}`
- `POST /api/v2/incidents`
- `GET /api/v2/incidents/{incidentId}`
- `PATCH /api/v2/incidents/{incidentId}`
- `POST /api/v2/incidents/{incidentId}/relationships/todos`
- `PATCH /api/v2/incidents/{incidentId}/relationships/todos/{todoId}`
- `POST /api/v2/downtime`
- `DELETE /api/v2/downtime/{downtimeId}`, normalizing `404` to `"absent"`
- `POST https://event-management-intake.${site}/api/v2/events`
- `POST /api/v2/events/search`

Map v2 JSON:API `data.attributes` into the DTOs. Use RFC 3339 strings in public inputs and outputs. Follow Datadog cursors for one requested event page only. Do not auto-drain unbounded pages.

- [ ] **Step 5: Implement retries and all 12 task wrappers**

Create `retry.ts`:

```ts
import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

export const DATADOG_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const DATADOG_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const DATADOG_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 60 * 60 * 1_000,
});
```

Use these exact wrappers and policies:

| File | Task name | Port method | Retry | Replay reason |
| --- | --- | --- | --- | --- |
| `searchMonitors.ts` | `datadog.searchMonitors` | `searchMonitors` | `DATADOG_RETRY` | Read-only |
| `getMonitor.ts` | `datadog.getMonitor` | `getMonitor` | `DATADOG_RETRY` | Read-only |
| `awaitMonitorRecovery.ts` | `datadog.awaitMonitorRecovery` | `getMonitor` | `DATADOG_AWAIT_RETRY` | Read-only fixed polling |
| `createIncident.ts` | `datadog.createIncident` | `createIncident` | `DATADOG_NO_RETRY` | Create can duplicate |
| `getIncident.ts` | `datadog.getIncident` | `getIncident` | `DATADOG_RETRY` | Read-only |
| `updateIncident.ts` | `datadog.updateIncident` | `updateIncident` | `DATADOG_RETRY` | Absolute convergent patch |
| `createIncidentTodo.ts` | `datadog.createIncidentTodo` | `createIncidentTodo` | `DATADOG_NO_RETRY` | Create can duplicate |
| `updateIncidentTodo.ts` | `datadog.updateIncidentTodo` | `updateIncidentTodo` | `DATADOG_RETRY` | Absolute convergent patch |
| `scheduleDowntime.ts` | `datadog.scheduleDowntime` | `scheduleDowntime` | `DATADOG_NO_RETRY` | Create can duplicate |
| `cancelDowntime.ts` | `datadog.cancelDowntime` | `cancelDowntime` | `DATADOG_RETRY` | Repeated delete normalizes absent |
| `postEvent.ts` | `datadog.postEvent` | `postEvent` | `DATADOG_NO_RETRY` | Event create can duplicate |
| `searchEvents.ts` | `datadog.searchEvents` | `searchEvents` | `DATADOG_RETRY` | Read-only |

Use `pollGate` in `awaitMonitorRecoveryImpl`: `"OK"` is done, `"Unknown"` is fail, and all other states wait.

- [ ] **Step 6: Write the shared-secret webhook test first**

Create `test/webhooks.test.ts` to prove the adapter rejects a missing secret, missing header, wrong value, and prefix confusion. It accepts the exact configured value and maps only after verification. The test name must say `shared secret`, not `signature`.

Run: `pnpm -C packages/tasks-datadog test -- webhooks`

Expected: FAIL because `src/webhooks/index.ts` does not exist.

- [ ] **Step 7: Implement truthful Datadog webhook authentication**

Export:

```ts
export interface DatadogSharedSecretAdapterOptions {
  secret?: string;
  headerName?: string;
  onEvent: (ctx: { payload: DatadogWebhookPayload }) => WebhookDispatch | null;
}
export interface DatadogWebhookPayload {
  eventType?: string;
  id?: string;
  [key: string]: unknown;
}
export function verifyDatadogSharedSecret(
  expected: string,
  actual: string | undefined,
): boolean;
export function datadogSharedSecretAdapter(
  options: DatadogSharedSecretAdapterOptions,
): WebhookAdapter;
```

Default `headerName` to `x-render-webhook-secret`, default `secret` lazily to `DATADOG_WEBHOOK_SECRET`, and compare UTF-8 buffers with a length check plus `timingSafeEqual`. Document that this authenticates a caller-configured Datadog custom header. It does not prove a Datadog-generated vendor signature, protect the body from mutation in transit, or provide replay protection. Require HTTPS and a high-entropy secret. Never export a function named `verifyDatadogSignature`.

- [ ] **Step 8: Export, document, and verify the milestone**

`src/index.ts` re-exports all DTOs, client symbols, retry constants, and all 12 wrapped/raw task pairs. It does not re-export webhook symbols.

The README includes the task table, fixed recovery cadence, retry distinction table, Datadog site behavior, pagination bounds, shared-secret limitations, install command, extending/testing example, and this environment table:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DD_API_KEY` | Yes | Lazy Datadog API authentication. |
| `DD_APP_KEY` | Yes | Lazy Datadog application authentication. |
| `DD_SITE` | No | Datadog site suffix. Defaults to `datadoghq.com`. |
| `DATADOG_WEBHOOK_SECRET` | For the optional adapter | Exact custom-header value configured in Datadog. This is not a Datadog signature secret. |

Run:

```bash
pnpm -C packages/tasks-datadog test
pnpm -C packages/tasks-datadog build
pnpm -C packages/tasks-datadog typecheck
```

Expected: All three commands exit 0. Vitest reports all task and webhook tests passing. TypeScript emits `dist/index.js`, `dist/index.d.ts`, and `dist/webhooks/index.js` without diagnostics.

- [ ] **Step 9: Commit the Datadog milestone**

```bash
git add packages/tasks-datadog
git commit -m "feat(datadog): add app operations tasks"
```

## Task 3: Implement `tasks-launchdarkly`

**Files:**

- Create: `packages/tasks-launchdarkly/src/types.ts`
- Create: `packages/tasks-launchdarkly/src/client.ts`
- Create: `packages/tasks-launchdarkly/src/retry.ts`
- Create: `packages/tasks-launchdarkly/src/index.ts`
- Create: `packages/tasks-launchdarkly/src/createFlag.ts`
- Create: `packages/tasks-launchdarkly/src/getFlag.ts`
- Create: `packages/tasks-launchdarkly/src/setFlagEnabled.ts`
- Create: `packages/tasks-launchdarkly/src/setFlagRollout.ts`
- Create: `packages/tasks-launchdarkly/src/addFlagTarget.ts`
- Create: `packages/tasks-launchdarkly/src/removeFlagTarget.ts`
- Create: `packages/tasks-launchdarkly/src/createApprovalRequest.ts`
- Create: `packages/tasks-launchdarkly/src/getApprovalRequest.ts`
- Create: `packages/tasks-launchdarkly/src/reviewApprovalRequest.ts`
- Create: `packages/tasks-launchdarkly/src/awaitApproval.ts`
- Create: `packages/tasks-launchdarkly/src/applyApprovalRequest.ts`
- Create: `packages/tasks-launchdarkly/src/scheduleFlagChange.ts`
- Create: `packages/tasks-launchdarkly/src/webhooks/index.ts`
- Create: `packages/tasks-launchdarkly/test/tasks.test.ts`
- Create: `packages/tasks-launchdarkly/test/webhooks.test.ts`
- Create: `packages/tasks-launchdarkly/README.md`

**Interfaces:**

- Consumes: Shared HTTP/poll helpers, trigger webhook types, and LaunchDarkly REST API v2.
- Produces: 12 `launchdarkly.*` tasks, a documented `FlagInstruction` discriminated union, approval polling, and an HMAC-SHA256 LaunchDarkly webhook adapter.

- [ ] **Step 1: Define exact flag and approval DTOs**

Create `types.ts`:

```ts
export type VariationValue = string | number | boolean | null;
export interface FlagVariation {
  id: string;
  value: VariationValue;
  name: string | null;
  description: string | null;
}
export interface FlagEnvironment {
  on: boolean;
  version: number;
}
export interface FeatureFlagDTO {
  key: string;
  name: string;
  description: string;
  kind: "boolean" | "multivariate";
  temporary: boolean;
  archived: boolean;
  variations: FlagVariation[];
  environments: Record<string, FlagEnvironment>;
}
export interface FlagRef {
  projectKey: string;
  flagKey: string;
}
export interface FlagEnvironmentRef extends FlagRef {
  environmentKey: string;
}
export interface CreateFlagInput extends FlagRef {
  name: string;
  description?: string;
  temporary?: boolean;
  variations: Array<{ value: VariationValue; name?: string; description?: string }>;
}
export interface GetFlagInput extends FlagRef {}
export interface SetFlagEnabledInput extends FlagEnvironmentRef { enabled: boolean }
export interface SetFlagRolloutInput extends FlagEnvironmentRef {
  rollout: Array<{ variationId: string; weight: number }>;
}
export interface AddFlagTargetInput extends FlagEnvironmentRef {
  variationId: string;
  values: string[];
  contextKind?: string;
}
export interface RemoveFlagTargetInput extends FlagEnvironmentRef {
  variationId: string;
  values: string[];
  contextKind?: string;
}

export type FlagInstruction =
  | { kind: "turnFlagOn" }
  | { kind: "turnFlagOff" }
  | { kind: "updateFallthroughVariation"; variationId: string }
  | {
      kind: "updateFallthroughRollout";
      rollout: Array<{ variationId: string; weight: number }>;
    }
  | {
      kind: "addIncludedTarget";
      variationId: string;
      values: string[];
      contextKind?: string;
    }
  | {
      kind: "removeIncludedTarget";
      variationId: string;
      values: string[];
      contextKind?: string;
    };

export type ApprovalReviewStatus = "pending" | "approved" | "declined";
export type ApprovalStatus = "pending" | "completed" | "failed" | "scheduled";
export interface ApprovalRequestDTO {
  id: string;
  projectKey: string;
  flagKey: string;
  environmentKey: string;
  description: string;
  reviewStatus: ApprovalReviewStatus;
  status: ApprovalStatus;
  creationDate: string | null;
  executionDate: string | null;
}
export interface CreateApprovalRequestInput extends FlagEnvironmentRef {
  description: string;
  instructions: FlagInstruction[];
  notifyMemberIds?: string[];
}
export interface GetApprovalRequestInput { approvalRequestId: string }
export interface ReviewApprovalRequestInput {
  approvalRequestId: string;
  kind: "approve" | "decline" | "comment";
  comment?: string;
}
export interface AwaitApprovalInput { approvalRequestId: string }
export interface AwaitApprovalResult {
  approvalRequestId: string;
  reviewStatus: "approved";
}
export interface ApplyApprovalRequestInput { approvalRequestId: string }
export interface ApplyApprovalRequestResult {
  approvalRequestId: string;
  status: ApprovalStatus;
}
export interface ScheduleFlagChangeInput extends FlagEnvironmentRef {
  executionDate: string;
  instructions: FlagInstruction[];
  comment?: string;
}
export interface ScheduledChangeDTO {
  id: string;
  executionDate: string;
  instructions: FlagInstruction[];
}
```

Require rollout weights to be nonnegative integers totaling exactly 100,000. Require nonempty target values and instruction lists. Implement an exhaustive `switch` with a `never` default when mapping `FlagInstruction` to LaunchDarkly semantic-patch instructions.

- [ ] **Step 2: Write failing tests for all 12 implementations**

Create `test/tasks.test.ts` with a complete fake `LaunchDarklyPort`. Assert:

- `createFlagImpl` rejects zero variations and delegates once.
- `getFlagImpl` returns a mapped DTO.
- `setFlagEnabledImpl` calls the convergent port operation with the desired boolean.
- `setFlagRolloutImpl` rejects totals other than 100,000 and passes valid weighted variation IDs.
- `addFlagTargetImpl` and `removeFlagTargetImpl` reject empty values and pass `contextKind`.
- `createApprovalRequestImpl` rejects no instructions and delegates once.
- `getApprovalRequestImpl` returns the DTO.
- `reviewApprovalRequestImpl` requires a comment for `comment` and delegates once.
- `awaitApprovalImpl` throws `still pending`, returns approved, and throws distinct declined/failed errors.
- `applyApprovalRequestImpl` delegates once and returns status.
- `scheduleFlagChangeImpl` rejects an invalid RFC 3339 date and delegates once.

Include this polling test:

```ts
it("waits for a pending approval and resolves an approved request", async () => {
  const getApprovalRequest = vi
    .fn()
    .mockResolvedValueOnce({ ...approval, reviewStatus: "pending" as const })
    .mockResolvedValueOnce({ ...approval, reviewStatus: "approved" as const });
  const deps = fakeDeps({ getApprovalRequest });
  await expect(
    awaitApprovalImpl({ approvalRequestId: "apr-1" }, deps),
  ).rejects.toThrow(/still pending/);
  await expect(
    awaitApprovalImpl({ approvalRequestId: "apr-1" }, deps),
  ).resolves.toEqual({ approvalRequestId: "apr-1", reviewStatus: "approved" });
});
```

- [ ] **Step 3: Run the tests to prove the package is red**

Run: `pnpm -C packages/tasks-launchdarkly test`

Expected: FAIL with unresolved imports for the not-yet-created source modules.

- [ ] **Step 4: Implement the LaunchDarkly port**

Define:

```ts
export interface LaunchDarklyPort {
  createFlag(input: CreateFlagInput): Promise<FeatureFlagDTO>;
  getFlag(input: GetFlagInput): Promise<FeatureFlagDTO>;
  setFlagEnabled(input: SetFlagEnabledInput): Promise<FeatureFlagDTO>;
  setFlagRollout(input: SetFlagRolloutInput): Promise<FeatureFlagDTO>;
  addFlagTarget(input: AddFlagTargetInput): Promise<FeatureFlagDTO>;
  removeFlagTarget(input: RemoveFlagTargetInput): Promise<FeatureFlagDTO>;
  createApprovalRequest(input: CreateApprovalRequestInput): Promise<ApprovalRequestDTO>;
  getApprovalRequest(approvalRequestId: string): Promise<ApprovalRequestDTO>;
  reviewApprovalRequest(input: ReviewApprovalRequestInput): Promise<ApprovalRequestDTO>;
  applyApprovalRequest(
    approvalRequestId: string,
  ): Promise<ApplyApprovalRequestResult>;
  scheduleFlagChange(input: ScheduleFlagChangeInput): Promise<ScheduledChangeDTO>;
}
export interface LaunchDarklyDeps { launchdarkly: LaunchDarklyPort }
export function launchdarklyFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): LaunchDarklyPort;
export const defaultDeps: LaunchDarklyDeps;
```

Use base URL `https://app.launchdarkly.com/api/v2`, lazy `Authorization: ${LAUNCHDARKLY_ACCESS_TOKEN}`, `LD-API-Version: beta` only where the current endpoint requires it, and `Content-Type: application/json; domain-model=launchdarkly.semanticpatch` for semantic patches. Map:

- `POST /flags/{projectKey}`
- `GET /flags/{projectKey}/{flagKey}`
- `PATCH /flags/{projectKey}/{flagKey}` for convergent environment updates
- `POST /projects/{projectKey}/flags/{flagKey}/environments/{environmentKey}/approval-requests`
- `GET /approval-requests/{approvalRequestId}`
- `POST /approval-requests/{approvalRequestId}/reviews`
- `POST /approval-requests/{approvalRequestId}/apply`
- `POST /projects/{projectKey}/flags/{flagKey}/environments/{environmentKey}/scheduled-changes`

For the four flag mutation methods, fetch current state, return it without a patch if the desired state already holds, otherwise send one semantic patch using the current environment version. A retry therefore converges rather than toggles or duplicates a target.

- [ ] **Step 5: Implement retries and wrappers**

Create `retry.ts`:

```ts
import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

export const LAUNCHDARKLY_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const LAUNCHDARKLY_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const LAUNCHDARKLY_APPROVAL_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 24 * 60 * 60 * 1_000,
});
```

Apply this exact policy:

| Task | Retry | Reason |
| --- | --- | --- |
| `launchdarkly.createFlag` | `LAUNCHDARKLY_NO_RETRY` | A timed-out create is ambiguous |
| `launchdarkly.getFlag` | `LAUNCHDARKLY_RETRY` | Read-only |
| `launchdarkly.setFlagEnabled` | `LAUNCHDARKLY_RETRY` | Converges to desired boolean |
| `launchdarkly.setFlagRollout` | `LAUNCHDARKLY_RETRY` | Converges to absolute rollout |
| `launchdarkly.addFlagTarget` | `LAUNCHDARKLY_RETRY` | No-op when all targets already exist |
| `launchdarkly.removeFlagTarget` | `LAUNCHDARKLY_RETRY` | No-op when all targets are absent |
| `launchdarkly.createApprovalRequest` | `LAUNCHDARKLY_NO_RETRY` | Request creation can duplicate |
| `launchdarkly.getApprovalRequest` | `LAUNCHDARKLY_RETRY` | Read-only |
| `launchdarkly.reviewApprovalRequest` | `LAUNCHDARKLY_NO_RETRY` | Repeating a review can duplicate it |
| `launchdarkly.awaitApproval` | `LAUNCHDARKLY_APPROVAL_RETRY` | Read-only fixed polling |
| `launchdarkly.applyApprovalRequest` | `LAUNCHDARKLY_NO_RETRY` | Apply has no recoverable operation identity |
| `launchdarkly.scheduleFlagChange` | `LAUNCHDARKLY_NO_RETRY` | Scheduled change creation can duplicate |

- [ ] **Step 6: Test and implement the signed webhook adapter**

First create tests that compute HMAC-SHA256 over the exact raw body. Assert missing, malformed, and wrong `x-ld-signature` values fail. Assert a correct lowercase or uppercase hex digest succeeds and payload mapping receives `_id`, `kind`, and `name`.

Run: `pnpm -C packages/tasks-launchdarkly test -- webhooks`

Expected: FAIL because the adapter does not exist.

Then export:

```ts
export interface LaunchDarklyWebhookPayload {
  _id?: string;
  kind?: string;
  name?: string;
  [key: string]: unknown;
}
export interface LaunchDarklyAdapterOptions {
  secret?: string;
  onEvent: (
    ctx: { payload: LaunchDarklyWebhookPayload },
  ) => WebhookDispatch | null;
}
export function verifyLaunchDarklySignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean;
export function launchDarklyAdapter(
  options: LaunchDarklyAdapterOptions,
): WebhookAdapter;
```

Verify LaunchDarkly's `X-LD-Signature` as a hex HMAC-SHA256 of the raw body with a constant-time byte comparison. Read `LAUNCHDARKLY_WEBHOOK_SECRET` only inside `verify`. Document that LaunchDarkly does not include a signed timestamp, so the adapter authenticates and integrity-checks the payload but cannot independently reject replayed valid payloads. Recommend event-ID deduplication in the receiving workflow.

- [ ] **Step 7: Export, document, and verify the milestone**

README environment contract:

| Variable | Required | Purpose |
| --- | --- | --- |
| `LAUNCHDARKLY_ACCESS_TOKEN` | Yes | Lazy REST API authentication with flag and approval permissions. |
| `LAUNCHDARKLY_WEBHOOK_SECRET` | For the webhook adapter | HMAC secret configured when creating the signed LaunchDarkly webhook. |

Also document the `FlagInstruction` variants, exact 100,000 rollout weight total, Enterprise requirement for approvals and scheduled changes, approval polling cadence, retry table, and webhook replay limitation.

Run:

```bash
pnpm -C packages/tasks-launchdarkly test
pnpm -C packages/tasks-launchdarkly build
pnpm -C packages/tasks-launchdarkly typecheck
```

Expected: All commands exit 0. All 12 impl tests and webhook tests pass. Root and `./webhooks` declarations emit.

- [ ] **Step 8: Commit the LaunchDarkly milestone**

```bash
git add packages/tasks-launchdarkly
git commit -m "feat(launchdarkly): add release control tasks"
```

## Task 4: Implement `tasks-workos`

**Files:**

- Create: `packages/tasks-workos/src/types.ts`
- Create: `packages/tasks-workos/src/client.ts`
- Create: `packages/tasks-workos/src/retry.ts`
- Create: `packages/tasks-workos/src/index.ts`
- Create: `packages/tasks-workos/src/createOrganization.ts`
- Create: `packages/tasks-workos/src/updateOrganization.ts`
- Create: `packages/tasks-workos/src/createInvitation.ts`
- Create: `packages/tasks-workos/src/revokeInvitation.ts`
- Create: `packages/tasks-workos/src/createPortalLink.ts`
- Create: `packages/tasks-workos/src/listDirectories.ts`
- Create: `packages/tasks-workos/src/getDirectoryUser.ts`
- Create: `packages/tasks-workos/src/listDirectoryUsers.ts`
- Create: `packages/tasks-workos/src/listDirectoryGroups.ts`
- Create: `packages/tasks-workos/src/listGroupUsers.ts`
- Create: `packages/tasks-workos/src/listEvents.ts`
- Create: `packages/tasks-workos/src/awaitEvent.ts`
- Create: `packages/tasks-workos/src/webhooks/index.ts`
- Create: `packages/tasks-workos/test/tasks.test.ts`
- Create: `packages/tasks-workos/test/webhooks.test.ts`
- Create: `packages/tasks-workos/README.md`

**Interfaces:**

- Consumes: Shared HTTP and polling helpers, WorkOS REST API, and trigger webhook interfaces.
- Produces: 12 `workos.*` tasks, cursor-page DTOs, an ordered event awaiter, and a timestamp-checked WorkOS webhook adapter.

- [ ] **Step 1: Define exact WorkOS DTOs**

Create `types.ts` with:

```ts
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export interface ListMetadata {
  before: string | null;
  after: string | null;
}
export interface PageInput {
  limit?: number;
  before?: string;
  after?: string;
}
export interface OrganizationDTO {
  id: string;
  name: string;
  externalId: string | null;
  domains: string[];
  createdAt: string | null;
  updatedAt: string | null;
}
export interface CreateOrganizationInput {
  name: string;
  externalId?: string;
  domains?: string[];
}
export interface UpdateOrganizationInput {
  organizationId: string;
  name?: string;
  externalId?: string | null;
  domains?: string[];
}
export interface InvitationDTO {
  id: string;
  email: string;
  state: string;
  organizationId: string | null;
  expiresAt: string | null;
  createdAt: string | null;
}
export interface CreateInvitationInput {
  email: string;
  organizationId?: string;
  expiresInDays?: number;
}
export interface RevokeInvitationInput { invitationId: string }
export interface RevokeInvitationResult { invitationId: string; revoked: true }
export interface CreatePortalLinkInput {
  organizationId: string;
  intent: "sso" | "dsync" | "log_streams" | "certificate_renewal";
  returnUrl?: string;
}
export interface PortalLinkDTO {
  link: string;
  expiresAt: string | null;
}
export interface DirectoryDTO {
  id: string;
  name: string;
  type: string;
  state: string;
  organizationId: string | null;
  domain: string | null;
}
export interface DirectoryUserDTO {
  id: string;
  directoryId: string;
  organizationId: string | null;
  idpId: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  emails: Array<{ primary: boolean; value: string }>;
  state: string;
  rawAttributes: { [key: string]: JsonValue };
}
export interface DirectoryGroupDTO {
  id: string;
  directoryId: string;
  organizationId: string | null;
  name: string;
}
export interface ListDirectoriesInput extends PageInput {
  organizationId?: string;
}
export interface GetDirectoryUserInput { directoryUserId: string }
export interface ListDirectoryUsersInput extends PageInput {
  directoryId: string;
}
export interface ListDirectoryGroupsInput extends PageInput {
  directoryId: string;
}
export interface ListGroupUsersInput extends PageInput {
  directoryGroupId: string;
}
export interface Page<T> { data: T[]; listMetadata: ListMetadata }
export interface WorkOSEventDTO {
  id: string;
  event: string;
  createdAt: string;
  data: JsonValue;
  context: JsonValue | null;
}
export interface ListEventsInput extends PageInput {
  events?: string[];
  organizationId?: string;
  rangeStart?: string;
  rangeEnd?: string;
  order?: "asc" | "desc" | "normal";
}
export interface AwaitEventInput {
  after?: string;
  rangeStart?: string;
  events: string[];
  organizationId?: string;
}
export interface AwaitEventResult {
  event: WorkOSEventDTO;
  cursor: string;
}
```

Do not add `groups` to `DirectoryUserDTO`. Reject `before` plus `after`, `after` plus `rangeStart`, limits outside 1 through 100, empty await event types, and organization updates with no mutable field.

- [ ] **Step 2: Write failing tests**

Test every implementation against a fake `WorkOSPort`. Required cases:

| Area | Assertions |
| --- | --- |
| Organization | Create delegates once. Update is absolute and rejects an empty patch. |
| Invitation | Create delegates once. Revoke treats revoked and absent as success. |
| Portal | Create returns URL and expiry and has no retry expectation |
| Directory reads | Preserve cursor metadata and never expose a user `groups` field |
| Memberships | `listGroupUsersImpl` resolves members only through the group endpoint |
| Events | `listEventsImpl` forces no implicit pagination and validates cursor combinations |
| Await | Uses `order: "asc"`, throws on no match, returns the first matching event and its ID as cursor |

The deprecated-field regression must be explicit:

```ts
it("does not expose embedded DirectoryUser.groups", async () => {
  const getDirectoryUser = vi.fn(async () => directoryUser);
  const result = await getDirectoryUserImpl(
    { directoryUserId: "directory_user_1" },
    fakeDeps({ getDirectoryUser }),
  );
  expect(result).not.toHaveProperty("groups");
});
```

- [ ] **Step 3: Run the tests to prove the package is red**

Run: `pnpm -C packages/tasks-workos test`

Expected: FAIL with unresolved source-module imports.

- [ ] **Step 4: Implement the WorkOS port**

Define:

```ts
export interface WorkOSPort {
  createOrganization(input: CreateOrganizationInput): Promise<OrganizationDTO>;
  updateOrganization(input: UpdateOrganizationInput): Promise<OrganizationDTO>;
  createInvitation(input: CreateInvitationInput): Promise<InvitationDTO>;
  revokeInvitation(invitationId: string): Promise<"revoked" | "absent">;
  createPortalLink(input: CreatePortalLinkInput): Promise<PortalLinkDTO>;
  listDirectories(input: ListDirectoriesInput): Promise<Page<DirectoryDTO>>;
  getDirectoryUser(directoryUserId: string): Promise<DirectoryUserDTO>;
  listDirectoryUsers(input: ListDirectoryUsersInput): Promise<Page<DirectoryUserDTO>>;
  listDirectoryGroups(input: ListDirectoryGroupsInput): Promise<Page<DirectoryGroupDTO>>;
  listGroupUsers(input: ListGroupUsersInput): Promise<Page<DirectoryUserDTO>>;
  listEvents(input: ListEventsInput): Promise<Page<WorkOSEventDTO>>;
}
export interface WorkOSDeps { workos: WorkOSPort }
export function workosFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): WorkOSPort;
export const defaultDeps: WorkOSDeps;
```

Use base URL `https://api.workos.com`, lazy bearer `WORKOS_API_KEY`, and these endpoints:

- `POST /organizations`
- `PATCH /organizations/{organizationId}`
- `POST /user_management/invitations`
- `DELETE /user_management/invitations/{invitationId}`, normalizing already revoked or `404`
- `POST /portal/generate_link`
- `GET /directories`
- `GET /directory_users/{directoryUserId}`
- `GET /directory_users`
- `GET /directory_groups`
- `GET /directory_groups/{directoryGroupId}/users`
- `GET /events`

Map snake_case into the DTOs. Pass one page and `list_metadata` through. Never auto-drain. Strip the deprecated embedded `groups` property even if WorkOS returns it.

- [ ] **Step 5: Implement retries and 12 wrappers**

```ts
import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

export const WORKOS_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const WORKOS_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const WORKOS_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
```

Policy:

| Task | Retry | Reason |
| --- | --- | --- |
| `workos.createOrganization` | `WORKOS_NO_RETRY` | Creation can duplicate. `externalId` is not treated as a proven request idempotency key. |
| `workos.updateOrganization` | `WORKOS_RETRY` | Absolute convergent patch |
| `workos.createInvitation` | `WORKOS_NO_RETRY` | Can send duplicate invitations |
| `workos.revokeInvitation` | `WORKOS_RETRY` | Repeated revoke normalizes terminal/absent |
| `workos.createPortalLink` | `WORKOS_NO_RETRY` | Creates a new short-lived link |
| Five directory read tasks | `WORKOS_RETRY` | Read-only |
| `workos.listEvents` | `WORKOS_RETRY` | Read-only ordered reconciliation |
| `workos.awaitEvent` | `WORKOS_AWAIT_RETRY` | Read-only fixed polling |

`awaitEventImpl` calls `listEvents` with `order: "asc"` and `limit: 100`, returns the first result, and throws `No matching WorkOS event after cursor yet` when empty. It must not mutate or persist the cursor. Callers persist the returned event ID after processing.

- [ ] **Step 6: Test and implement WorkOS signature verification**

Test HMAC-SHA256 over `${timestamp}.${rawBody}` with `WorkOS-Signature: t=<milliseconds>,v1=<hex>`. Cover missing fields, malformed timestamp, wrong digest, a correct digest, multiple `v1` values, a timestamp older than the tolerance, and a timestamp too far in the future. Inject `nowMs` in the verifier test.

Run: `pnpm -C packages/tasks-workos test -- webhooks`

Expected: FAIL because the webhook module does not exist.

Export:

```ts
export interface WorkOSWebhookPayload {
  id?: string;
  event?: string;
  data?: unknown;
  created_at?: string;
  [key: string]: unknown;
}
export interface WorkOSAdapterOptions {
  secret?: string;
  toleranceMs?: number;
  now?: () => number;
  onEvent: (
    ctx: { event: string; payload: WorkOSWebhookPayload },
  ) => WebhookDispatch | null;
}
export function verifyWorkOSSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
  nowMs?: number,
  toleranceMs?: number,
): boolean;
export function workOSAdapter(options: WorkOSAdapterOptions): WebhookAdapter;
```

Default tolerance to 180,000 ms and `now` to `Date.now`. Accept when any `v1` digest matches in constant time and the signed timestamp is within absolute tolerance. Read `WORKOS_WEBHOOK_SECRET` only during verification.

- [ ] **Step 7: Export, document, and verify the milestone**

README environment contract:

| Variable | Required | Purpose |
| --- | --- | --- |
| `WORKOS_API_KEY` | Yes | Lazy WorkOS REST authentication. |
| `WORKOS_WEBHOOK_SECRET` | For the webhook adapter | Endpoint secret for timestamped WorkOS HMAC verification. |

Document cursor ownership, 90-day Events API availability, maximum 30-day event range, no embedded `DirectoryUser.groups`, zero-retry creates, fixed event polling, and timestamp replay defense.

Run:

```bash
pnpm -C packages/tasks-workos test
pnpm -C packages/tasks-workos build
pnpm -C packages/tasks-workos typecheck
```

Expected: All commands exit 0. All task and webhook tests pass. The package root and webhook subpath emit.

- [ ] **Step 8: Commit the WorkOS milestone**

```bash
git add packages/tasks-workos
git commit -m "feat(workos): add identity operations tasks"
```

## Task 5: Implement `tasks-posthog`

**Files:**

- Create: `packages/tasks-posthog/src/types.ts`
- Create: `packages/tasks-posthog/src/client.ts`
- Create: `packages/tasks-posthog/src/retry.ts`
- Create: `packages/tasks-posthog/src/index.ts`
- Create: `packages/tasks-posthog/src/capture.ts`
- Create: `packages/tasks-posthog/src/captureBatch.ts`
- Create: `packages/tasks-posthog/src/identify.ts`
- Create: `packages/tasks-posthog/src/groupIdentify.ts`
- Create: `packages/tasks-posthog/src/evaluateFlags.ts`
- Create: `packages/tasks-posthog/src/createFeatureFlag.ts`
- Create: `packages/tasks-posthog/src/updateFeatureFlag.ts`
- Create: `packages/tasks-posthog/src/runQuery.ts`
- Create: `packages/tasks-posthog/src/awaitQuery.ts`
- Create: `packages/tasks-posthog/src/createExport.ts`
- Create: `packages/tasks-posthog/src/awaitExport.ts`
- Create: `packages/tasks-posthog/src/createAnnotation.ts`
- Create: `packages/tasks-posthog/test/tasks.test.ts`
- Create: `packages/tasks-posthog/README.md`

**Interfaces:**

- Consumes: Shared HTTP and polling helpers plus PostHog ingestion and REST APIs.
- Produces: 12 `posthog.*` tasks, bounded async query/export lifecycles, and no webhook subpath.

- [ ] **Step 1: Define exact PostHog DTOs**

Create:

```ts
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export interface CaptureInput {
  event: string;
  distinctId: string;
  properties?: JsonObject;
  timestamp?: string;
  eventId?: string;
}
export interface CaptureBatchInput { events: CaptureInput[] }
export interface IngestionResult { accepted: true; eventCount: number }
export interface IdentifyInput {
  distinctId: string;
  properties: JsonObject;
  propertiesSetOnce?: JsonObject;
  eventId?: string;
}
export interface GroupIdentifyInput {
  groupType: string;
  groupKey: string;
  properties: JsonObject;
  eventId?: string;
}
export interface EvaluateFlagsInput {
  distinctId: string;
  groups?: Record<string, string>;
  personProperties?: JsonObject;
  groupProperties?: Record<string, JsonObject>;
}
export interface FlagEvaluationDTO {
  key: string;
  enabled: boolean;
  variant: string | boolean | null;
  reason: string | null;
}
export interface EvaluateFlagsResult { flags: FlagEvaluationDTO[] }
export interface FeatureFlagDTO {
  id: number;
  key: string;
  name: string;
  active: boolean;
  filters: JsonObject;
  rolloutPercentage: number | null;
}
export interface CreateFeatureFlagInput {
  key: string;
  name: string;
  active?: boolean;
  filters?: JsonObject;
  rolloutPercentage?: number;
}
export interface UpdateFeatureFlagInput {
  flagId: number;
  name?: string;
  active?: boolean;
  filters?: JsonObject;
  rolloutPercentage?: number | null;
}
export interface RunQueryInput {
  query: JsonObject;
  clientQueryId: string;
  name?: string;
  maxResultBytes?: number;
}
export interface QueryRunDTO {
  queryId: string;
  complete: boolean;
  error: boolean;
  errorMessage: string | null;
}
export interface AwaitQueryInput {
  queryId: string;
  maxResultBytes?: number;
}
export interface QueryResultDTO extends QueryRunDTO {
  complete: true;
  results: JsonValue;
  byteCount: number;
}
export interface CreateExportInput {
  exportFormat: "csv" | "xlsx";
  insightId?: number;
  dashboardId?: number;
  query?: JsonObject;
}
export interface ExportRunDTO {
  exportId: string;
  status: "pending" | "running" | "completed" | "failed";
}
export interface AwaitExportInput { exportId: string }
export interface ExportResultDTO extends ExportRunDTO {
  status: "completed";
  downloadUrl: string;
}
export interface CreateAnnotationInput {
  content: string;
  dateMarker?: string;
  scope?: "project" | "organization";
  dashboardItemId?: number;
}
export interface AnnotationDTO {
  id: number;
  content: string;
  dateMarker: string;
  scope: string;
}
```

Defaults: `maxResultBytes` 1,000,000 with a hard maximum of 3,500,000. Rollout 0 through 100. Capture batch 1 through 500 events and serialized body below 3,500,000 bytes. Require exactly one of `insightId`, `dashboardId`, or `query` for an export. Reject an empty feature flag update.

- [ ] **Step 2: Write failing tests for all tasks**

Use a fake `PostHogPort` and assert:

- Four ingestion implementations map `$identify` and `$groupidentify` correctly, preserve optional `eventId`, enforce batch limits, and delegate exactly once.
- `evaluateFlagsImpl` maps variants and reasons into a stable DTO.
- Flag create delegates once. Flag update rejects an empty patch and applies absolute values.
- `runQueryImpl` requires nonempty `clientQueryId`, forces asynchronous execution at the port, and returns `queryId`.
- `awaitQueryImpl` throws while incomplete, throws a distinct vendor error, rejects results over the byte limit, and returns bounded results.
- `createExportImpl` enforces exactly one source and delegates once.
- `awaitExportImpl` throws while pending/running, fails distinctly, and returns only a URL when complete.
- `createAnnotationImpl` delegates once.

Include:

```ts
it("rejects an oversized completed query instead of crossing the task boundary", async () => {
  const getQuery = vi.fn(async () => ({
    queryId: "q-1",
    complete: true,
    error: false,
    errorMessage: null,
    results: "x".repeat(101),
    byteCount: 103,
  }));
  await expect(
    awaitQueryImpl(
      { queryId: "q-1", maxResultBytes: 100 },
      fakeDeps({ getQuery }),
    ),
  ).rejects.toThrow(/exceeds maxResultBytes/);
});
```

- [ ] **Step 3: Run the tests to prove the package is red**

Run: `pnpm -C packages/tasks-posthog test`

Expected: FAIL because source modules do not exist.

- [ ] **Step 4: Implement the PostHog port**

Define:

```ts
export interface PostHogPort {
  capture(input: CaptureInput): Promise<void>;
  captureBatch(input: CaptureBatchInput): Promise<void>;
  identify(input: IdentifyInput): Promise<void>;
  groupIdentify(input: GroupIdentifyInput): Promise<void>;
  evaluateFlags(input: EvaluateFlagsInput): Promise<EvaluateFlagsResult>;
  createFeatureFlag(input: CreateFeatureFlagInput): Promise<FeatureFlagDTO>;
  updateFeatureFlag(input: UpdateFeatureFlagInput): Promise<FeatureFlagDTO>;
  runQuery(input: RunQueryInput): Promise<QueryRunDTO>;
  getQuery(input: AwaitQueryInput): Promise<QueryResultDTO | QueryRunDTO>;
  createExport(input: CreateExportInput): Promise<ExportRunDTO>;
  getExport(exportId: string): Promise<ExportRunDTO & { downloadUrl?: string }>;
  createAnnotation(input: CreateAnnotationInput): Promise<AnnotationDTO>;
}
export interface PostHogDeps { posthog: PostHogPort }
export function posthogFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): PostHogPort;
export const defaultDeps: PostHogDeps;
```

Use `POSTHOG_HOST` default `https://us.posthog.com`. Read `POSTHOG_PROJECT_API_KEY` lazily for `/capture`, `/batch`, and `/flags/?v=2`. Read `POSTHOG_PERSONAL_API_KEY` and `POSTHOG_PROJECT_ID` lazily for management endpoints:

- `POST /api/projects/{projectId}/feature_flags/`
- `PATCH /api/projects/{projectId}/feature_flags/{flagId}/`
- `POST /api/projects/{projectId}/query/` with `refresh: "force_async"` and `client_query_id`
- `GET /api/projects/{projectId}/query/{queryId}/`
- `POST /api/projects/{projectId}/exports/`
- `GET /api/projects/{projectId}/exports/{exportId}/`
- `GET /api/projects/{projectId}/exports/{exportId}/content/`, following only the redirect to capture the final HTTPS URL and never loading file bytes
- `POST /api/projects/{projectId}/annotations/`

Map `eventId` to PostHog's event UUID field, but do not claim that optional event IDs make the static task wrapper retry-safe. Measure query result bytes with `Buffer.byteLength(JSON.stringify(results), "utf8")`.

- [ ] **Step 5: Implement retries and wrappers**

```ts
import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

export const POSTHOG_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const POSTHOG_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
export const POSTHOG_QUERY_RETRY: Retry = awaitRetry({
  everyMs: 5_000,
  forMs: 30 * 60 * 1_000,
});
export const POSTHOG_EXPORT_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 2 * 60 * 60 * 1_000,
});
```

Apply:

| Tasks | Retry | Reason |
| --- | --- | --- |
| `capture`, `captureBatch`, `identify`, `groupIdentify` | `POSTHOG_NO_RETRY` | Optional event identity does not prove every ingestion replay deduplicates |
| `evaluateFlags` | `POSTHOG_RETRY` | Read-only evaluation |
| `createFeatureFlag` | `POSTHOG_NO_RETRY` | Create can duplicate after ambiguous timeout |
| `updateFeatureFlag` | `POSTHOG_RETRY` | Absolute convergent patch |
| `runQuery` | `POSTHOG_NO_RETRY` | `clientQueryId` tracks but is not documented as a creation idempotency key |
| `awaitQuery` | `POSTHOG_QUERY_RETRY` | Read-only fixed polling |
| `createExport` | `POSTHOG_NO_RETRY` | Export creation can duplicate work |
| `awaitExport` | `POSTHOG_EXPORT_RETRY` | Read-only fixed polling |
| `createAnnotation` | `POSTHOG_NO_RETRY` | Annotation creation can duplicate |

Do not create `src/webhooks`, a `./webhooks` export, or a webhook test. PostHog does not define one generic outbound signature contract.

- [ ] **Step 6: Export, document, and verify the milestone**

README environment contract:

| Variable | Required | Purpose |
| --- | --- | --- |
| `POSTHOG_PROJECT_API_KEY` | For ingestion and flag evaluation | Project key read lazily by public ingestion/evaluation endpoints. |
| `POSTHOG_PERSONAL_API_KEY` | For flags, queries, exports, and annotations | Personal key with the documented least-privilege scopes. |
| `POSTHOG_PROJECT_ID` | For management endpoints | Numeric project/environment ID. |
| `POSTHOG_HOST` | No | PostHog host. Defaults to `https://us.posthog.com`. |

Document zero-retry ingestion, query API not being a bulk export mechanism, result byte limits, URL-only exports, polling cadences, personal-key scopes, and absence of a generic webhook adapter.

Run:

```bash
pnpm -C packages/tasks-posthog test
pnpm -C packages/tasks-posthog build
pnpm -C packages/tasks-posthog typecheck
```

Expected: All commands exit 0. All 12 implementation suites pass. No `dist/webhooks` directory or `./webhooks` export exists.

- [ ] **Step 7: Commit the PostHog milestone**

```bash
git add packages/tasks-posthog
git commit -m "feat(posthog): add product analytics tasks"
```

## Task 6: Build `guarded-release-response`

**Files:**

- Create: `examples/guarded-release-response/src/config.ts`
- Create: `examples/guarded-release-response/src/pipeline.ts`
- Create: `examples/guarded-release-response/src/main.ts`
- Create: `examples/guarded-release-response/src/cron-trigger.ts`
- Create: `examples/guarded-release-response/test/pipeline.test.ts`
- Create: `examples/guarded-release-response/test/pipeline.live.test.ts`
- Create: `examples/guarded-release-response/README.md`
- Create: `examples/guarded-release-response/.env.example`

**Interfaces:**

- Consumes: `datadog.getMonitor`, `datadog.createIncident`, `datadog.awaitMonitorRecovery`, `posthog.runQuery`, `posthog.awaitQuery`, `workos.listEvents`, `launchdarkly.createApprovalRequest`, `launchdarkly.awaitApproval`, and `launchdarkly.applyApprovalRequest`.
- Produces: Workflow task `release.guardAndRespond`, a direct-run entry point, a cron trigger, a hermetic composition test, and an opt-in live read-only smoke test.

- [ ] **Step 1: Define configuration and workflow result types**

Create `config.ts`:

```ts
export interface GuardedReleaseInput {
  launchdarklyProjectKey?: string;
  launchdarklyFlagKey?: string;
  launchdarklyEnvironmentKey?: string;
  datadogMonitorId?: number;
  posthogQuery?: { [key: string]: unknown };
  posthogClientQueryId?: string;
  workosAfter?: string;
  workosRangeStart?: string;
  workosEventTypes?: string[];
  approvalMemberIds?: string[];
}
export interface GuardedReleaseConfig {
  launchdarklyProjectKey: string;
  launchdarklyFlagKey: string;
  launchdarklyEnvironmentKey: string;
  datadogMonitorId: number;
  posthogQuery: { [key: string]: unknown };
  posthogClientQueryId: string;
  workosAfter?: string;
  workosRangeStart?: string;
  workosEventTypes: string[];
  approvalMemberIds: string[];
}
export function loadConfig(
  input?: GuardedReleaseInput,
  env?: NodeJS.ProcessEnv,
): GuardedReleaseConfig;
```

Input overrides environment. Require LaunchDarkly project, flag, environment, Datadog monitor ID, valid JSON `POSTHOG_RELEASE_QUERY`, and at least one WorkOS event type. Reject both WorkOS cursor and range start.

Create these result types in `pipeline.ts`:

```ts
export interface GuardedReleaseResult {
  action: "none" | "flag-disabled";
  monitorState: string;
  queryId: string;
  affectedEventCount: number;
  incidentId: string | null;
  approvalRequestId: string | null;
  recovered: boolean;
}
```

- [ ] **Step 2: Write the failing composition tests**

The Tier 1 test must use raw implementations and fake ports without calling a wrapped task registry. Extract `guardAndRespondImpl(config, deps)` as a testable orchestration function, where:

```ts
export interface GuardedReleaseDeps {
  getMonitor: typeof getMonitorImpl;
  createIncident: typeof createIncidentImpl;
  awaitMonitorRecovery: typeof awaitMonitorRecoveryImpl;
  runQuery: typeof runQueryImpl;
  awaitQuery: typeof awaitQueryImpl;
  listEvents: typeof listEventsImpl;
  createApprovalRequest: typeof createApprovalRequestImpl;
  awaitApproval: typeof awaitApprovalImpl;
  applyApprovalRequest: typeof applyApprovalRequestImpl;
}
```

Test these exact branches:

1. An `OK` monitor runs and awaits the PostHog query, reads WorkOS context, creates no incident or approval, and returns `action: "none"`.
2. An `Alert` monitor creates one Datadog incident with zero-retry task semantics, requests approval for `[{ kind: "turnFlagOff" }]`, awaits approval, applies it, awaits monitor recovery, and returns `action: "flag-disabled"`.
3. Pending approval propagates the awaiter's polling error before apply or recovery.
4. Declined approval propagates the terminal error before apply.

The alert assertion includes:

```ts
expect(createApprovalRequest).toHaveBeenCalledWith(
  expect.objectContaining({
    projectKey: "proj",
    flagKey: "checkout-v2",
    environmentKey: "production",
    instructions: [{ kind: "turnFlagOff" }],
  }),
  expect.anything(),
);
expect(result).toEqual({
  action: "flag-disabled",
  monitorState: "Alert",
  queryId: "query-1",
  affectedEventCount: 2,
  incidentId: "incident-1",
  approvalRequestId: "approval-1",
  recovered: true,
});
```

- [ ] **Step 3: Run the composition test to prove it is red**

Run: `pnpm -C examples/guarded-release-response test -- pipeline.test.ts`

Expected: FAIL because `config.ts` and `pipeline.ts` do not exist.

- [ ] **Step 4: Implement the workflow**

Implement `guardAndRespondImpl` in this order:

1. Run `getMonitor`, `runQuery`, and `listEvents` concurrently because they are independent reads/triggers.
2. Await the PostHog query by returned query ID.
3. If the monitor state is `OK`, return without writes.
4. Create a Datadog incident summarizing the monitor, bounded PostHog query result metadata, and WorkOS event count.
5. Create a LaunchDarkly approval request containing exactly one `turnFlagOff` instruction and optional members.
6. Await approval.
7. Apply the approval request.
8. Await Datadog monitor recovery.
9. Return only IDs, counts, states, and booleans.

Wrap it:

```ts
export const guardAndRespond = task(
  { name: "release.guardAndRespond" },
  async function guardAndRespond(
    input: GuardedReleaseInput = {},
  ): Promise<GuardedReleaseResult> {
    return guardAndRespondImpl(loadConfig(input), defaultGuardedReleaseDeps);
  },
);
```

Use wrapped vendor tasks in `defaultGuardedReleaseDeps`. Tests inject raw implementations already bound to fake vendor deps. This preserves each package's task boundary, retry policy, and observability in production.

- [ ] **Step 5: Add entry points and opt-in live coverage**

`main.ts` imports `guardAndRespond` to register it and keeps the process alive like `examples/approval-gate/src/main.ts`. `cron-trigger.ts` uses `startCron` from `@render-lab/triggers` to invoke `release.guardAndRespond`.

Create `pipeline.live.test.ts` guarded by:

```ts
describe.skipIf(!process.env.RUN_LIVE)("guarded release live reads", () => {
  it("reads the configured Datadog monitor and WorkOS event page", async () => {
    const monitorId = Number(process.env.DATADOG_MONITOR_ID);
    if (!Number.isInteger(monitorId)) {
      throw new Error("DATADOG_MONITOR_ID is required when RUN_LIVE=1");
    }
    await expect(getMonitorImpl({ monitorId })).resolves.toHaveProperty("id", monitorId);
    await expect(
      listEventsImpl({
        events: (process.env.WORKOS_EVENT_TYPES ?? "").split(",").filter(Boolean),
        limit: 1,
      }),
    ).resolves.toHaveProperty("data");
  });
});
```

The live test performs reads only. It does not create incidents, approvals, exports, or annotations.

- [ ] **Step 6: Document and verify the example**

`.env.example` contains names only, never values:

```dotenv
DD_API_KEY=
DD_APP_KEY=
DD_SITE=datadoghq.com
DATADOG_MONITOR_ID=
LAUNCHDARKLY_ACCESS_TOKEN=
LAUNCHDARKLY_PROJECT_KEY=
LAUNCHDARKLY_FLAG_KEY=
LAUNCHDARKLY_ENVIRONMENT_KEY=
POSTHOG_PROJECT_API_KEY=
POSTHOG_PERSONAL_API_KEY=
POSTHOG_PROJECT_ID=
POSTHOG_HOST=https://us.posthog.com
POSTHOG_RELEASE_QUERY=
WORKOS_API_KEY=
WORKOS_EVENT_TYPES=
WORKOS_RANGE_START=
APPROVAL_MEMBER_IDS=
CRON_SCHEDULE=*/15 * * * *
```

README explains the alert branch, human approval, polling boundaries, non-idempotent zero-retry writes, required vendor permissions, local commands, live-test read-only scope, and that a unit test does not establish end-to-end verification.

Run:

```bash
pnpm -C examples/guarded-release-response test
pnpm -C examples/guarded-release-response build
pnpm -C examples/guarded-release-response typecheck
```

Expected: All commands exit 0. The live suite is skipped without `RUN_LIVE=1`. The four hermetic branch tests pass.

- [ ] **Step 7: Commit the composition milestone**

```bash
git add examples/guarded-release-response
git commit -m "feat(example): add guarded release response"
```

## Task 7: Verify Wave 5

**Files:**

- Modify only if verification exposes an error: files created in Tasks 1 through 6.
- Do not modify: `docs/verification-tracker.md` unless a real opt-in live test was intentionally run and succeeded.

**Interfaces:**

- Consumes: All four package public APIs and the example workflow.
- Produces: A buildable, type-safe, hermetically tested Wave 5 with valid package exports.

- [ ] **Step 1: Re-run each independently reviewable package gate**

Run:

```bash
pnpm -C packages/tasks-datadog build && pnpm -C packages/tasks-datadog test && pnpm -C packages/tasks-datadog typecheck
pnpm -C packages/tasks-launchdarkly build && pnpm -C packages/tasks-launchdarkly test && pnpm -C packages/tasks-launchdarkly typecheck
pnpm -C packages/tasks-workos build && pnpm -C packages/tasks-workos test && pnpm -C packages/tasks-workos typecheck
pnpm -C packages/tasks-posthog build && pnpm -C packages/tasks-posthog test && pnpm -C packages/tasks-posthog typecheck
pnpm -C examples/guarded-release-response build && pnpm -C examples/guarded-release-response test && pnpm -C examples/guarded-release-response typecheck
```

Expected: Every command exits 0. Each package exposes exactly 12 wrapped tasks and 12 raw implementations. Datadog, LaunchDarkly, and WorkOS webhook tests pass. PostHog has no webhook export. Live tests skip.

- [ ] **Step 2: Verify registration-free webhook subpaths**

Run:

```bash
node -e "import('@render-lab/tasks-datadog/webhooks').then(m => console.log(Object.keys(m).sort()))"
node -e "import('@render-lab/tasks-launchdarkly/webhooks').then(m => console.log(Object.keys(m).sort()))"
node -e "import('@render-lab/tasks-workos/webhooks').then(m => console.log(Object.keys(m).sort()))"
node -e "import('@render-lab/tasks-posthog/webhooks').then(() => process.exit(1)).catch(() => console.log('no posthog webhook export'))"
```

Expected: The first three commands print only their adapter, verifier, and runtime exports without task symbols. The fourth prints `no posthog webhook export`.

- [ ] **Step 3: Verify package contents**

Run:

```bash
pnpm --filter '@render-lab/tasks-datadog' pack --pack-destination /tmp
pnpm --filter '@render-lab/tasks-launchdarkly' pack --pack-destination /tmp
pnpm --filter '@render-lab/tasks-workos' pack --pack-destination /tmp
pnpm --filter '@render-lab/tasks-posthog' pack --pack-destination /tmp
```

Expected: Each command exits 0. Package contents include `dist`, `README.md`, `package.json`, and `LICENSE` inherited from npm packaging rules. They exclude source tests, local environment files, and secrets.

- [ ] **Step 4: Run the repository-wide wave gate**

Run:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Expected: all workspaces build, all Tier 1 tests pass without credentials or network, live tests report skipped, and type-checking reports no diagnostics.

- [ ] **Step 5: Check task counts and forbidden security claims**

Run:

```bash
rg -n 'name: "(datadog|launchdarkly|workos|posthog)\.' packages/tasks-{datadog,launchdarkly,workos,posthog}/src
rg -n 'Datadog signature|verifyDatadogSignature|PostHog webhook adapter' packages/tasks-{datadog,posthog}
rg -n 'groups:' packages/tasks-workos/src/types.ts
```

Expected: the first command reports 48 task registrations, exactly 12 per namespace. The second and third commands produce no matches.

- [ ] **Step 6: Review the final diff without committing verification-only changes**

Run:

```bash
git status --short
git diff --check
git diff --stat
```

Expected: `git diff --check` exits 0 with no whitespace errors. Status contains only intentional Wave 5 files if earlier commit steps were intentionally skipped. Verification creates no source changes.

## Self-review results

- **Spec coverage:** The plan includes all 48 named tasks, all four package contracts, three truthful webhook decisions, one composition example, package-level gates, and the wave gate.
- **Task counts:** Datadog, LaunchDarkly, WorkOS, and PostHog each have exactly 12 task files and registrations.
- **Retry coverage:** Every task has an explicit static policy and replay rationale. All creates with ambiguous replay use zero retries. Only reads, convergent absolute updates, and normalized terminal cancels/revokes retry.
- **Polling coverage:** Datadog monitor recovery, LaunchDarkly approval, WorkOS event arrival, PostHog query completion, and PostHog export completion use fixed-interval durable retry with distinct pending and terminal outcomes.
- **Approval coverage:** LaunchDarkly request, retrieve, review, await, apply, and scheduled-change operations are separate observable tasks. The example waits for approval before applying the flag change.
- **Webhook security:** LaunchDarkly verifies raw-body HMAC without claiming replay protection. WorkOS verifies timestamped raw-body HMAC with tolerance. Datadog is labeled caller-configured shared-secret authentication, never vendor signature verification. PostHog has no adapter.
- **DTO consistency:** The example references exact package input/result types and `*Impl` names defined in prior milestones. WorkOS directory users intentionally omit deprecated embedded groups.
- **Payload safety:** Lists are bounded, PostHog query results enforce explicit byte limits, and exports return HTTPS URLs rather than bytes.
- **Package completeness:** Every public package has exact SDK peer pin, current direct dependencies, publication metadata, README, environment contract, TypeScript config, exports, tests, and package commands.
- **ADR check:** No new architectural decision is introduced, so no ADR is planned.
- **Verification truthfulness:** Hermetic tests do not update the end-to-end tracker. The optional live example test is read-only and remains gated by `RUN_LIVE=1`.
- **Placeholder scan:** The plan contains no deferred implementation markers. Every public type, port method, task file, retry assignment, command, and expected result is specified.
