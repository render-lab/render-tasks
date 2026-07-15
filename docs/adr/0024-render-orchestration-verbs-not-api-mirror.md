# ADR-0024: Render control-plane tasks expose orchestration verbs, not API mirrors

- **Status:** Accepted
- **Date:** 2026-07-15
- **Deciders:** Render Tasks maintainers

## Context

ADR-0015 made `@render-lab/tasks-render` the first-party Render control-plane pack and
kept it deliberately narrower than the Render Public API. The first version exposed
specific verbs such as deploy, scale, suspend, resume, and provisioning selected
resources.

Workflows now need broader service lifecycle operations, cleanup, and deploy diagnostics.
Adding one Workflow task per Public API endpoint would weaken the package contract: it
would expose low-level pagination, lookup, config CRUD, and log retrieval details across
durable task boundaries.

## Decision

`@render-lab/tasks-render` exposes generalized durable orchestration verbs instead of
mirroring endpoints:

- `render.provisionService` provisions or reconciles web services, private services,
  background workers, and static sites through one discriminated-union input.
- `render.deleteResource` convergently deletes supported resource kinds through one
  discriminated union.
- `render.getDeployDiagnostics` returns bounded deploy metadata and logs.

Low-level lookup, creation payloads, deletion endpoints, log pagination, filtering, and
control-character cleanup live inside `RenderPort` and `client.ts`. They are not exported
as separate Workflow tasks unless they gain a durable orchestration behavior of their own.

## Consequences

The package can support more Render lifecycle workflows without becoming an API mirror.
Task inputs remain stable orchestration contracts, and raw Public API response shapes stay
behind the port.

Adding a new Render endpoint to `RenderPort` is not enough reason to register a new task.
Future tasks should explain their durable behavior: find-or-create reconciliation,
polling, convergent cleanup, bounded diagnostics, or another workflow-level invariant.

## References

- [ADR-0015](0015-render-first-party-primitive-packs.md)
- [`packages/tasks-render/src/provisionService.ts`](../../packages/tasks-render/src/provisionService.ts)
- [`packages/tasks-render/src/deleteResource.ts`](../../packages/tasks-render/src/deleteResource.ts)
- [`packages/tasks-render/src/getDeployDiagnostics.ts`](../../packages/tasks-render/src/getDeployDiagnostics.ts)
