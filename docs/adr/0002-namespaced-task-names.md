# ADR-0002: Task names are namespaced as `namespace.taskName`

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

Task names are global strings within a workflow service — the registry is flat. Once
tasks are shared across packages and composed into one service, two packages could pick
the same name (`postMessage`, `classify`) and collide. There is no platform-level
namespace enforcement today; names are just unique strings per service.

The stdlib also needs stable, guessable names to build against, and eventually a way to
reserve official packages from community ones.

## Decision

**Every task name is `namespace.taskName`, one namespace per package**, matching the
package's domain: `llm.classify`, `llm.summarize`, `github.listNewIssues`,
`slack.postMessage`. The namespace is the vendor/domain; the suffix is a coarse operation
(see [ADR-0003](0003-json-serializable-dtos.md) for granularity). An official namespace
(`render/*` in the proposal) is reserved by convention for first-party packages;
community publishing is a later, separate decision.

## Consequences

- Names are stable identifiers users import and call; they read as `namespace.operation`
  and are easy for an agent generator to compose.
- Collisions become a naming-convention problem, not a silent-shadowing one — reinforced
  by the rename-on-override rule (see [ADR-0004](0004-export-wrapped-task-and-raw-impl.md)):
  never re-register a task under a name you don't own.
- Convention, not enforcement, in v1. Whether the reserved namespace needs platform
  enforcement is an open question deferred past the POC.

## References

- `proposal.md` — naming convention `namespace.task_name`, reserved `render/*`.
- `poc-plan.md` — namespaced task names in the package rules.
- `name:` fields in `packages/*/src/*.ts`.
