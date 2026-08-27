# Build a Task Pack

Use this guide to add a task pack to this monorepo. A task pack wraps a vendor or
capability API in namespaced, durable tasks for Render Workflows.

Before you begin, read the [package contract](../AGENTS.md#the-package-contract-hard-rules).
This guide puts those rules in implementation order. The contract and
[architecture decisions](adr/README.md) remain the source of truth.

This guide covers packs contributed inside this repository. When a pack is ready
for release, follow [Publishing Packages](publishing-packages.md) to bootstrap its
npm package and configure Trusted Publishing.

## Choose the pack shape

Default to one vendor per pack. Capability packs are limited to the exceptions
listed in `AGENTS.md`: `tasks-llm`, `tasks-embed`, `tasks-storage`,
`tasks-http`, `tasks-scrape`, and orchestration primitives such as `tasks-agent`.
Render primitives belong in first-party packs. This repository currently includes
`tasks-render-postgres` and `tasks-render-kv`; the architecture also calls for a
future `tasks-render` control-plane pack.

Read these ADRs before you pick a shape:

- [ADR-0013: vendor-first package shape](adr/0013-vendor-first-package-shape.md)
- [ADR-0015: Render first-party primitive packs](adr/0015-render-first-party-primitive-packs.md)
- [ADR-0016: transactional communications are vendor-first](adr/0016-transactional-comms-vendor-first.md)

Then confirm the current target surface in:

- [`catalog.md`](../catalog.md)
- [`docs/task-surface-roadmap.md`](task-surface-roadmap.md)

Choose a focused initial surface that solves a real workflow need. Do not mirror
an entire vendor SDK in one pass.

## Select the package name and namespace

1. Name the package `@render-lab/tasks-<vendor>`.
2. Use one namespace per package, such as `github.*` or `stripe.*`.
3. Keep task names globally unique in a workflow service.
4. If you extend existing behavior, register under your own namespace instead of
   reusing an existing package task name.

## Scaffold the package

Start from an existing package and keep the same repository conventions:

```text
packages/tasks-<vendor>/
  package.json
  tsconfig.json
  README.md
  src/
    index.ts
    types.ts
    client.ts
    retry.ts
    <taskName>.ts
  test/
    tasks.test.ts
```

Use these references when choosing your starting point:

- `tasks-slack` for a fetch-based vendor pack
- `tasks-github` or `tasks-linear` for an SDK-backed vendor pack
- `tasks-llm` only for an approved capability pack
- `tasks-render-postgres` for a first-party Render primitive

`pnpm-workspace.yaml` already includes `packages/*`. Run `pnpm install` after
you add the package, and do not edit the workspace file for this step.

Use a minimal `package.json` like this:

```json
{
  "name": "@render-lab/tasks-<vendor>",
  "version": "0.1.0",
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
    "test": "vitest run"
  },
  "peerDependencies": {
    "@renderinc/sdk": "1.0.0"
  },
  "devDependencies": {
    "@renderinc/sdk": "1.0.0",
    "@types/node": "^24.0.0",
    "typescript": "^6.0.0",
    "vitest": "^4.1.0"
  }
}
```

Add `@render-lab/tasks-core` and vendor SDK dependencies as regular
dependencies only when the package uses them.

## Implement a task

For each task, follow this sequence:

1. Define JSON-serializable input and output DTOs in `types.ts`.
2. Define an injected vendor port and `defaultDeps` in `client.ts`.
3. Read credentials lazily at first use.
4. Disable vendor SDK retries.
5. Add vendor-appropriate durable retry policies in `retry.ts`.
6. Implement `<taskName>Impl(ctx, input, deps = defaultDeps)`. The context comes first (SDK 1.0); a leaf task ignores it.
7. Wrap the implementation with `task({ name: "namespace.taskName", retry }, taskNameImpl)`.
8. Export both symbols from `src/index.ts`.

Define the retry policy in `retry.ts`:

```ts
import type { Retry } from "@renderinc/sdk/workflows";

export const ACME_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
```

Then implement the task in its own file:

```ts
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type AcmeDeps } from "./client.js";
import { ACME_RETRY } from "./retry.js";
import type { CreateThingInput, ThingDto } from "./types.js";

export async function createThingImpl(
  ctx: TaskContext,
  input: CreateThingInput,
  deps: AcmeDeps = defaultDeps,
): Promise<ThingDto> {
  return deps.acme.createThing(input);
}

export const createThing = task(
  { name: "acme.createThing", retry: ACME_RETRY },
  createThingImpl,
);
```

## Add tests and documentation

Require both tiers of testing and package docs:

- Keep `*.test.ts` hermetic by injecting fakes at the port boundary.
- Do not require secrets or network access for `pnpm -r test`.
- Add `*.live.test.ts` only as opt-in tests, guarded by
  `describe.skipIf(!process.env.RUN_LIVE)`.
- Put composition tests in the example package that composes multiple packs.
- Document install steps, a task table, the environment contract, and extension
  or testing notes in the package `README.md`.
- Add or update an example workflow when it demonstrates useful cross-pack
  composition.

Live tests do not count as E2E verification by themselves. Mark a task as E2E
only after a real vendor call succeeds and you update
[`docs/verification-tracker.md`](verification-tracker.md).

## Add a webhook adapter

For webhook-capable vendors, webhook support is expected. If you omit it
because the vendor has no usable webhook surface for this monorepo, explain the
exception in the PR.

Build the adapter in `src/webhooks/index.ts` and add a `./webhooks` export map
entry in `package.json`. Use an optional peer dependency on
`@render-lab/triggers`, and include it as a development dependency for local
typechecking and tests. Mark the peer as optional with
`peerDependenciesMeta`:

```json
{
  "peerDependencies": {
    "@render-lab/triggers": "workspace:*"
  },
  "peerDependenciesMeta": {
    "@render-lab/triggers": {
      "optional": true
    }
  },
  "devDependencies": {
    "@render-lab/triggers": "workspace:*"
  }
}
```

A webhook adapter should:

- verify signatures against the raw request body
- use constant-time comparison when the vendor signature scheme supports it
- map verified events to `{ task, args }` or `null`
- leave event-to-workflow routing to the consuming trigger service
- include hermetic signature and event-mapping tests

The webhook subpath must not import the package root, call `task()`, initialize
a vendor client, or read credentials at import time.

Keep process boundaries clear:

- Trigger layer adapter (`WebhookAdapter` in `@render-lab/triggers`): verifies
  inbound vendor webhooks and maps events to workflow task dispatches.
- Workflow task (`http.webhookVerify`): verifies webhook signatures inside
  workflow logic when that flow is intentionally task-driven.

Do not move trigger-layer verification into workflow code by default.

## Common gotchas

- duplicate SDK copies from adding `@renderinc/sdk` as a regular dependency or
  using an unpinned SDK peer dependency
- import-time credential reads that make unrelated imports fail
- vendor objects crossing task boundaries instead of JSON DTOs
- task-name collisions caused by reusing an existing namespace and task string
- nested retries when vendor SDK retries stay enabled
- missing root exports in `src/index.ts`
- package-root imports from webhook subpaths
- webhook signature checks that use parsed bodies instead of raw request bodies
- default test paths that require network access

## Verify the pack

Run:

```bash
pnpm -C packages/tasks-<vendor> build
pnpm -C packages/tasks-<vendor> typecheck
pnpm -C packages/tasks-<vendor> test
pnpm -r build
pnpm -r test
```

Before opening a PR, also:

- update `catalog.md` and `docs/task-surface-roadmap.md` when the pack ships
- add an ADR only when you make a new architectural decision or change a hard rule
- update `docs/verification-tracker.md` only after a real vendor call succeeds
- run a local Render Workflows task-registration check when practical, such as
  `render workflows tasks list --local`
- add the package to `.github/workflows/publish.yml` before its initial npm
  publication
