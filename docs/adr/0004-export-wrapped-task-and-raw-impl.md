# ADR-0004: Export both the wrapped task and the raw `*Impl`

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

Users need to extend package tasks without forking the package. The proposal defines three
extension mechanisms in order of depth: **wrap** (chain the task from your own, add logic
around it), **reuse the impl** (build your own task around the inner function with your own
name and retry policy), and **eject** (copy the source in and own it). Mechanisms 2 and 3
require access to the logic *without* the `task()` wrapper and its baked-in name/retry.

The same inner function also needs to be unit-testable without a live vendor call.

## Decision

**Each operation exports the wrapped task and the raw implementation function**, one task
per file:

```ts
export async function classifyImpl(input, deps = defaultDeps) { /* logic */ }
export const classify = task({ name: "llm.classify", retry: LLM_RETRY }, classifyImpl);
```

The impl takes an injected `deps` argument that defaults to the real dependencies, so
production calls need no wiring while tests pass a fake (e.g. a stub `chat` function). To
override, a caller wraps `classify`, or re-registers `classifyImpl` under their own
namespaced name and retry policy.

**Rename on override — never shadow.** Re-registering under an existing package name
(`llm.classify`) is a collision that silently changes behavior for every caller. Extended
and ejected tasks always get a new name.

## Consequences

- Extension and config override (retry, instance type) need no factory functions — just
  re-wrap the impl.
- Impls are unit-tested with injected fakes: no network, no secrets (the POC's 33 tests
  run this way).
- One task per file keeps eject viable and is the layout the future eject CLI and agent
  generator expect.
- Slightly more surface area per operation (two exports), accepted for the flexibility.

## Amendments

- **ADR-0029** (SDK 1.0): the impl signature gained a leading `TaskContext`, so the shape
  above is now `classifyImpl(ctx, input, deps = defaultDeps)`. The decision here stands
  unchanged; only the arity moved.

## References

- `proposal.md` — "Extending and overriding package tasks" (wrap / reuse impl / eject),
  "Hard convention: rename on override".
- `packages/*/src/*.ts` (each exports `foo` and `fooImpl`), `packages/*/test/`.
