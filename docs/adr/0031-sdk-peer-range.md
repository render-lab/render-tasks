# ADR-0031: Accept any `@renderinc/sdk` 1.x as the peer, and build against the latest

- **Status:** Accepted
- **Date:** 2026-11-27
- **Deciders:** Raph

## Context

ADR-0001 made `@renderinc/sdk` a peer dependency of every pack, pinned to an exact
version, so that one physical copy carries one `TaskRegistry`. ADR-0029 then pinned
every pack to exactly `1.0.0`.

The exact pin broke the thing it was protecting. An app on any later 1.x SDK cannot
install a pack: `npm install @renderinc/sdk@1.11.0 @render-lab/tasks-llm` fails with
`ERESOLVE`, because the peer asks for `1.0.0` and nothing else. The public Workflows
examples pin `1.11.0`, so none of them could use a pack. `@render-lab/triggers` was
worse: it listed the SDK under `dependencies`, so npm installed a private `1.0.0` copy
next to the app's, which is the exact two-copies failure ADR-0001 exists to prevent.

The single-copy guarantee does not need an exact pin. A peer dependency is never
installed by the pack itself; it resolves to the app's copy. One copy follows from the
peer, not from the pin. Within 1.x the SDK has kept the task API additive (1.11 added
`TaskContext.metadata`; `task()`, `ctx.run` and registration are unchanged).

## Decision

**Every pack declares `"@renderinc/sdk": "^1.0.0"` under `peerDependencies`, and
`"@renderinc/sdk": "<latest 1.x>"` (now `1.11.0`) under `devDependencies`. No package
lists it under `dependencies`.** The app chooses the SDK version; the pack builds and
tests against the newest 1.x so new SDK types are caught here first.

This includes `@render-lab/triggers`, which ADR-0009 kept as a regular dependency
because it never calls `task()`. That reasoning holds for the registry, but a
dependency still installs its own SDK copy whenever its range misses the app's, and an
exact `1.0.0` always missed. Apps that import triggers next to packs (webhook adapters,
a dispatch server in the workflow repo) then carry two SDKs. As a peer it uses the
app's copy; npm 7+ and pnpm install peers automatically, so a standalone trigger service
still installs with one command.

Optional peers on sibling packs (`@render-lab/triggers`) use `workspace:^`, which pnpm
publishes as a caret range, for the same reason: an exact pin on a sibling peer turns
every sibling release into an `ERESOLVE` for apps that mix versions.

Inside this workspace every package and example still resolves one SDK copy, checked by
`scripts/check-single-sdk.mjs` in CI.

## Consequences

- Apps on any SDK 1.x can install any pack, and `npm ls @renderinc/sdk` shows one copy.
- Bumping the SDK used for building is no longer a forced republish wave. Republish only
  when a pack needs a new SDK feature, and then raise that pack's peer floor
  (`^1.11.0`, for example).
- An SDK 2.0 needs a new decision and a coordinated wave, as ADR-0029 did for 1.0.
- **Failure mode if broken:** an exact peer pin brings back `ERESOLVE` for apps on any
  other 1.x, and an SDK entry under `dependencies` brings back a second `TaskRegistry`.

## References

- [ADR-0009](0009-trigger-layer.md) (triggers' SDK as a regular dependency, replaced here),
  [ADR-0001](0001-sdk-peer-dependency-shared-registry.md) (the peer rule this keeps) and
  [ADR-0029](0029-sdk-1.0-task-context.md) (the exact `1.0.0` pin this replaces).
- `scripts/check-single-sdk.mjs`, `.npmrc`, and each `packages/*/package.json`.
