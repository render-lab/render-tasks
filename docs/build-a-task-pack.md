# Build a Task Pack

A task pack wraps a vendor or capability API in namespaced, durable tasks for Render
Workflows. This guide is for packs contributed inside this monorepo, and it puts the
[package contract](../AGENTS.md#the-package-contract-hard-rules) in implementation
order. Read the contract first: it and the [architecture decisions](adr/README.md) are
the source of truth, and this guide is only their running order.

When the pack is ready for release, [Publishing Packages](publishing-packages.md) covers
the npm side.

## Choose the pack shape

Default to one pack per product. Capability packs, where several drivers sit behind one
surface, are a closed list of commodities: `tasks-llm`, `tasks-embed`, `tasks-storage`,
`tasks-http`, `tasks-scrape`, and orchestration primitives such as `tasks-agent`.
Render's own primitives get first-party packs, which is what `tasks-render-postgres`,
`tasks-render-kv`, and `tasks-render` are.

The tell: do people *choose* this tool for what makes it different, or *swap* it for an
equivalent? Choosing means a vendor pack. Three ADRs settle the edge cases:

- [ADR-0013: vendor-first package shape](adr/0013-vendor-first-package-shape.md)
- [ADR-0015: Render first-party primitive packs](adr/0015-render-first-party-primitive-packs.md)
- [ADR-0016: transactional communications are vendor-first](adr/0016-transactional-comms-vendor-first.md)

Then check what the pack is expected to cover in [`catalog.md`](../catalog.md) and
[`docs/task-surface-roadmap.md`](task-surface-roadmap.md). Ship a focused surface that
solves a real workflow need. Mirroring an entire vendor SDK in one pass is how a pack
becomes unmaintainable.

## Name the package and the namespace

The package is `@render-lab/tasks-<vendor>` and it owns exactly one namespace, such as
`github.*` or `stripe.*`. Task names are global strings inside a workflow service, so
registering `github.openPR` twice is a collision that silently changes behavior for
every caller. If you extend an existing task, register the new one under your own
namespace.

## Scaffold the package

Copy the pack closest to what you are building and keep its layout:

- `tasks-slack` — a `fetch`-based vendor pack
- `tasks-github` or `tasks-linear` — an SDK-backed vendor pack
- `tasks-render-postgres` — a first-party Render primitive
- `tasks-llm` — only if you are building one of the approved capability packs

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

`pnpm-workspace.yaml` already covers `packages/*`, so run `pnpm install` after adding
the directory and leave the workspace file alone.

A minimal `package.json`:

```json
{
  "name": "@render-lab/tasks-<vendor>",
  "version": "0.1.0",
  "description": "Durable <Vendor> tasks for Render Workflows.",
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
    "@renderinc/sdk": "^1.0.0"
  },
  "devDependencies": {
    "@renderinc/sdk": "1.11.0",
    "@render-lab/test-utils": "workspace:*",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

Copy the tool versions from a pack that was added recently rather than from this
snippet, which will drift. Add `@render-lab/tasks-core` and the vendor SDK as regular
dependencies only if the pack actually uses them.

## Implement a task

Per task, in this order:

1. Define JSON-serializable input and output DTOs in `types.ts`.
2. Define an injected vendor port and `defaultDeps` in `client.ts`.
3. Read credentials lazily, on the first call that needs them.
4. Turn the vendor SDK's own retries off.
5. Add a vendor-appropriate retry policy in `retry.ts`.
6. Implement `<taskName>Impl(ctx, input, deps = defaultDeps)`. The context comes first
   (SDK 1.0); a leaf task ignores it but still declares it.
7. Wrap the impl: `task({ name: "namespace.taskName", retry }, taskNameImpl)`.
8. Export both symbols from `src/index.ts`.

The retry policy:

```ts
import type { Retry } from "@renderinc/sdk/workflows";

export const ACME_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
```

The task, in its own file:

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

- Keep `*.test.ts` hermetic by injecting fakes at the port boundary. If a change makes
  the default suite want a key or a socket, inject a fake instead.
- Add `*.live.test.ts` as opt-in only, guarded by
  `describe.skipIf(!process.env.RUN_LIVE)`.
- Put cross-pack composition tests in the example package that composes them.
- Document the install step, a task table, the environment contract, and extension or
  testing notes in the package `README.md`.
- Add or update an example workflow when the pack makes a genuinely new composition
  possible.

A live test that exists is not evidence. Mark a task E2E in
[`docs/verification-tracker.md`](verification-tracker.md) only after a real vendor call
has succeeded and you watched it happen.

## Add a webhook adapter

Webhook support is expected for any vendor that offers it. If you skip it because the
vendor has no usable webhook surface, say so in the PR.

The adapter lives in `src/webhooks/index.ts` behind a `./webhooks` export map entry.
`@render-lab/triggers` is an *optional* peer dependency, plus a dev dependency for local
typechecking and tests:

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

The adapter verifies signatures against the raw request body, compares in constant time
when the vendor's scheme allows it, maps a verified event to `{ task, args }` or `null`,
and leaves event-to-workflow routing to the consuming trigger service because task names
are workflow-specific. Test both the signature check and the event mapping hermetically.

The webhook subpath must not import the package root, call `task()`, construct a vendor
client, or read a credential at import time.

Two verification points exist, and they are not interchangeable. The trigger-layer
adapter (`WebhookAdapter` in `@render-lab/triggers`) verifies inbound vendor webhooks at
the edge and dispatches a task. `http.webhookVerify` verifies a signature inside
workflow logic, for flows that are deliberately task-driven. Edge verification is the
default; don't move it into workflow code without a reason.

## Common gotchas

- a duplicate SDK copy, from adding `@renderinc/sdk` as a regular dependency
- an `ERESOLVE` for apps on a newer SDK, from pinning the `@renderinc/sdk` peer to an
  exact version instead of `^1.0.0`
- import-time credential reads, which make an unrelated import fail
- vendor objects crossing a task boundary instead of JSON DTOs
- a task-name collision from reusing an existing namespace and task string
- nested retries, because the vendor SDK's retries are still on
- a task missing from `src/index.ts`, which means it never registers
- a webhook subpath importing the package root
- a signature check reading the parsed body instead of the raw one
- a default test path that reaches the network

## Verify the pack

```bash
pnpm -C packages/tasks-<vendor> build
pnpm -C packages/tasks-<vendor> typecheck
pnpm -C packages/tasks-<vendor> test
pnpm -r build
pnpm -r test
```

Then, before opening the PR:

- update `catalog.md` and `docs/task-surface-roadmap.md` to reflect what shipped
- add an ADR only if you made a new architectural decision or changed a hard rule
- update `docs/verification-tracker.md` only after a real vendor call succeeded
- run `render workflows tasks list --local` against an example that imports the pack,
  which is the cheapest proof that every task registered
- add the package to `.github/workflows/publish.yml` before its first npm publication
