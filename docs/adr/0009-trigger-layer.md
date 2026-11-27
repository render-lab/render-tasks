# ADR-0009: The trigger layer is separate services (cron + HTTP), not part of the workflow

- **Status:** Accepted. The SDK-as-regular-dependency choice is superseded by [ADR-0031](0031-sdk-peer-range.md).
- **Date:** 2026-07-07
- **Deciders:** Raph
- **Amended by:** [ADR-0017](0017-vendor-packs-own-webhook-adapters.md) moves
  vendor-specific webhook adapters into vendor packs while keeping the generic
  trigger layer here.

## Context

A workflow is inert until something starts a run. Render Workflows have **no
built-in scheduler and no built-in HTTP/webhook trigger** — the only way to start
a run is an SDK/API call (`render.workflows.startTask`). The proposal names this
as hard problem #3: "every composed workflow still needs webhook/cron scaffolding
to feel complete." So the stdlib needs a *default* answer for what triggers a
workflow, both on a schedule and on demand.

The Workflow service itself cannot be a Blueprint (`render.yaml` doesn't support
Workflows yet). But a cron job and a web service **are** ordinary Render services
that Blueprints fully support.

## Decision

**Ship a trigger layer as its own package (`@render-lab/triggers`) plus a
`render.yaml`, deployed as services separate from the workflow.** Two triggers:

- **Cron** — `runCron()`, the entry point for a Render cron job; dispatches a task
  on the schedule set in `render.yaml`. Async by default (the run proceeds durably
  in the workflow service; the cron job just triggers it).
- **On-demand HTTP** — `createDispatchServer()` (Hono), a Render web service with a
  bearer-authed `POST /tasks/:task` (async, bounded `?wait=1`) and signed
  `POST /webhooks/:name` adapters (HMAC-verified). Vendor-specific adapters live
  in their vendor packs, per [ADR-0017](0017-vendor-packs-own-webhook-adapters.md).

Both are **clients**, not task packages: `@renderinc/sdk` is a regular dependency
(not the peer of [ADR-0001](0001-sdk-peer-dependency-shared-registry.md)) because
the trigger runs as its own service and never calls `task()`, so there is no
shared `TaskRegistry` to protect. The trigger services carry dispatch credentials
(`RENDER_API_KEY`, `WORKFLOW_SLUG`, `DISPATCH_TOKEN`) and any webhook verification
secrets they need. Task vendor keys stay on the workflow service.

## Consequences

- Every workflow gets a default, deployable trigger story: a `render.yaml` with a
  cron job + web service and an env group. The one part we *can* express as IaC.
- Triggering a run from the web/cron service is a **cross-service** call over the
  API (the deferred `invokeRemote` shape from
  [ADR-0008](0008-poc-scope-task-packs-only.md)) — it's untyped and not
  tracked as chaining in the dashboard. That's the known cross-service lineage gap, papered over
  here for real use.
- Auth is the trigger's responsibility: a bearer token for the generic API, HMAC
  for provider webhooks. Getting this wrong exposes an open dispatch endpoint.
- **Failure mode if broken:** making triggers depend on `@renderinc/sdk` as a peer
  (copying the task-package rule) is unnecessary here and complicates install; and
  a webhook route that skips signature verification is an open relay.

## References

- `proposal.md` — hard problem #3 (missing trigger layer); the agent generator "owns
  triggers (webhook/cron)".
- `packages/triggers/` (`server.ts`, `cron.ts`, `webhooks/types.ts`), `render.yaml`,
  `packages/tasks-github/src/webhooks/index.ts`, and
  `examples/issue-triage/src/{trigger-server,cron-trigger}.ts`.
