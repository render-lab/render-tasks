# @render-lab/tasks-render

> ⚠️ **Experimental: proof of concept.** This package is part of the [Render Tasks](https://github.com/render-lab/render-tasks) POC and is published for testing only. It is not fully tested or production ready. Task names, inputs, outputs, and behavior can change or break in any release. Pin exact versions and expect breaking changes.

Durable [Render](https://render.com) **control-plane** tasks for
[Render Workflows](https://render.com/docs/workflows). A **first-party** pack
([ADR-0015](../../docs/adr/0015-render-first-party-primitive-packs.md)) — the workflow runs
on Render, so orchestrating Render itself is first-party, not "one cloud provider among
many."

Scope is deliberately narrow: the **async orchestration verbs that benefit from
durability** — deploy, scale, suspend/resume, provision. This is **not an API mirror.**
Read-only browsing and config CRUD stay with the Dashboard, CLI, Blueprints, and the
[Render MCP](https://render.com/docs/mcp-server).

```ts
import { triggerDeploy, awaitDeploy, provisionPostgres } from "@render-lab/tasks-render";
```

| Task | Input | Output |
| --- | --- | --- |
| `render.getService` | `{ serviceId }` | `ServiceDTO` |
| `render.triggerDeploy` | `{ serviceId, clearCache?, commitId? }` | `{ serviceId, deployId, status }` |
| `render.awaitDeploy` | `{ serviceId, deployId }` | `{ serviceId, deployId, status, live }` |
| `render.scaleService` | `{ serviceId, numInstances?, plan? }` | `{ serviceId, numInstances, plan }` |
| `render.suspendService` | `{ serviceId }` | `{ serviceId, suspended }` |
| `render.resumeService` | `{ serviceId }` | `{ serviceId, suspended }` |
| `render.provisionPostgres` | `{ name, ownerId?, plan?, region?, version?, … }` | `PostgresDTO` |
| `render.provisionKeyValue` | `{ name, ownerId?, plan?, region?, maxmemoryPolicy? }` | `KeyValueDTO` |
| `render.createPrivateService` | `{ name, repo? \| image?, branch?, ownerId?, … }` | `{ serviceId, name, status, live, url }` |

### Deploy, then durably wait — the headline pattern

`render.triggerDeploy` kicks a deploy and returns its `deployId`; `render.awaitDeploy`
durably polls until it is `live` (return) or hits a failure terminal (throw a distinct
error a human should see). Splitting them keeps the non-idempotent trigger out of the poll
loop — the CI/CD "promote, then gate" shape, mirroring `github.mergeWhenGreen`.

```ts
const { deployId } = await triggerDeploy({ serviceId });
await awaitDeploy({ serviceId, deployId }); // throws until live / failed
```

### Provision + wait ready — idempotent by name

`provisionPostgres`, `provisionKeyValue`, and `createPrivateService` create a resource and
then durably poll until it is ready. Because the durable poll re-runs the **whole** task,
the create is made **idempotent by `name`** (find-or-create): a re-run finds the in-flight
resource and keeps waiting rather than provisioning a duplicate. Use unique, stable names
per environment (e.g. `orders-db-pr-42`).

## Install

```bash
pnpm add @render-lab/tasks-render @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. HTTP goes through `@render-lab/tasks-core`'s shared
client — no vendor SDK.

## Environment contract

| Variable | Required | Purpose |
| --- | --- | --- |
| `RENDER_API_KEY` | yes (at first use) | Render API key. Read lazily on the first call (ADR-0007). |
| `RENDER_OWNER_ID` | for `provision*` / `createPrivateService` | Default owner (team/user) id for created resources. Overridable per-input via `{ ownerId }`. |

## Durability notes

- The durable retry re-runs the **whole** task.
- **`triggerDeploy` is not idempotent** — a retry after a network failure can kick a second
  deploy. Where exactness matters, trigger once and rely on `awaitDeploy` to wait rather
  than on the retry to re-fire the trigger.
- `scaleService`, `suspendService`, `resumeService` set an **absolute** target, so retrying
  is safe.
- `provision*` / `createPrivateService` are idempotent by `name` (see above), so their
  create-then-poll retry does not duplicate resources.

## Not in scope (use the MCP / CLI / Dashboard)

Listing/browsing services, editing env vars & config, managing custom domains, reading
logs and metrics. Those have no durability payoff and are better served by the
[Render MCP](https://render.com/docs/mcp-server), CLI, and Blueprints.
