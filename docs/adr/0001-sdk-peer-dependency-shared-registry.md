# ADR-0001: `@renderinc/sdk` is a peer dependency, so all packages share one TaskRegistry

- **Status:** Accepted. The exact-version pin is superseded by [ADR-0031](0031-sdk-peer-range.md); the peer-dependency rule stands.
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

The Workflows SDK registers tasks into a `TaskRegistry` that is a **module-level
singleton**: calling `task({ name }, fn)` mutates the registry of whichever physical
copy of `@renderinc/sdk` was imported. A workflow service composes tasks from several
packages (`tasks-llm`, `tasks-github`, `tasks-slack`) that must all register into the
*same* runtime for the service to see them.

If two packages each depend on `@renderinc/sdk` as a regular dependency and resolve to
different physical copies (different versions, or npm's nested `node_modules`), each set
of tasks registers against a different registry. The service starts, but half the tasks
are silently absent — no error, they just never appear in `tasks list`.

## Decision

**Every task package declares `@renderinc/sdk` as a `peerDependency`, pinned to an exact
version. It is never a regular dependency.** The workspace guarantees a single physical
copy via `.npmrc`:

```
dedupe-peer-dependents=true
auto-install-peers=true
```

pnpm dedupes identical versions by default; `dedupe-peer-dependents` makes that guarantee
explicit, and the exact pin ensures every package resolves the same version. Vendor SDKs
(`@anthropic-ai/sdk`, `@octokit/rest`, …) remain regular dependencies — they are fully
encapsulated inside task functions and never cross a registration boundary, so multiple
copies are harmless.

## Consequences

- All tasks from all packages register into one registry; `render workflows dev` shows
  the full set (8 tasks in the POC). This is the mechanism that makes composition work.
- Bumping the SDK is a coordinated change across every package (exact pins), which is the
  intended tradeoff: the SDK is beta and breaking, and a mismatch must be loud.
- **Failure mode if broken:** adding `@renderinc/sdk` to `dependencies` (or letting
  versions drift) reintroduces the silent-missing-tasks bug. Any tooling that adds deps
  must keep the SDK a peer.

## References

- `proposal.md` — "must be a peerDependency of every task package".
- `.npmrc`, and the `peerDependencies` block in each `packages/*/package.json`.
