# @render-lab/test-utils

<!-- verification:start -->
> **Experimental · Supporting package**
> This library registers no tasks. Pin a version. APIs can change.
> [How task packs are tested](https://render-tasks-website.onrender.com/status/#verification)
<!-- verification:end -->

`TaskContext` fakes for testing Render Workflows tasks. Defines no tasks and pulls in no
vendor dependencies.

SDK 1.0 passes a `TaskContext` to every task function as its first argument, so any test
that calls a task's implementation directly has to supply one. These are the two shapes
worth having.

## Install

```bash
pnpm add -D @render-lab/test-utils @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency that accepts any 1.x, for the same reason the task
packs make it a peer: one physical copy so every task registers against the same
`TaskRegistry` (ADR-0001, ADR-0031).

## `fakeCtx(overrides?)`

A context whose `run` **throws**. Use it for unit tests of leaf tasks, which is most of them.

```ts
import { fakeCtx } from "@render-lab/test-utils";

const res = await draftImpl(fakeCtx(), { to: "a@b.com", subject: "Hi", body: "..." }, deps);
```

Throwing is the point: a leaf task that unexpectedly chains a subtask should fail loudly
rather than receive `undefined`. It mirrors the `fakeDeps` convention, where an un-stubbed
port method throws.

Stub `run` when the task under test really does chain:

```ts
const ctx = fakeCtx({ run: async (task, ...args) => ({ ok: true }) });
```

## `localCtx()`

A context that executes chained tasks **in-process**, by invoking the target's undecorated
`func` with the same context. Use it for composition tests, where `fakeCtx` would throw on
the first chained call.

```ts
import { localCtx } from "@render-lab/test-utils";

const result = await runPipeline.func(localCtx(), { url: "https://example.com" });
```

Everything runs on one process with no retries and no timeouts, so this verifies wiring and
results, not durability. `TaskDefinition.func` is the seam the SDK types name for exactly
this.

## Choosing between them

| | `fakeCtx()` | `localCtx()` |
|---|---|---|
| `ctx.run` | throws | runs the task inline |
| For | leaf task unit tests | composition tests |
| Verifies | the impl's own logic | the chain wiring |

To assert *what* was dispatched rather than run it, write a recording context:

```ts
const calls: unknown[] = [];
const ctx = fakeCtx({ run: async (task, ...args) => { calls.push({ task, args }); return undefined; } });
```
