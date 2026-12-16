# @render-lab/tasks-render

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 16/16 operations passed live checks, 16 on Render. Latest 2026-12-14. Results may predate this release.
> Hosted checks used a relay. Verify workspace access and permissions with your own credentials.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/render/#verification)

**Before running these operations**

- `render.deleteProject`, `render.deleteResource`, `render.suspendService` — Deletion or suspension can interrupt live services and remove data. Confirm workspace and resource IDs and check backups first.
- `render.createPrivateService`, `render.ensureService`, `render.provisionKeyValue`, `render.provisionPostgres`, `render.provisionService`, `render.resumeService`, `render.scaleService`, `render.triggerDeploy` — Deploying or scaling can affect traffic and incur charges. Use a test workspace, check the plan and clean up temporary resources.
<!-- verification:end -->

Durable [Render](https://render.com) **control-plane** tasks for
[Render Workflows](https://render.com/docs/workflows). A **first-party** pack
([ADR-0015](../../docs/adr/0015-render-first-party-primitive-packs.md)) — the workflow runs
on Render, so orchestrating Render itself is first-party, not "one cloud provider among
many."

Scope is deliberately narrow: the **async orchestration verbs that benefit from
durability** — deploy, scale, suspend/resume, provision, convergent deletion, and bounded
deploy diagnostics. This is **not an API mirror.** Low-level lookup, pagination, log
filtering, and resource CRUD stay inside the package's internal `RenderPort`; they are not
registered as one Workflow task per API endpoint.

```ts
import {
  triggerDeploy,
  awaitDeploy,
  provisionService,
  deleteResource,
  getDeployDiagnostics,
} from "@render-lab/tasks-render";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

| Task | Input | Output |
| --- | --- | --- |
| `render.getService` | `{ serviceId }` | `ServiceDTO` |
| `render.triggerDeploy` | `{ serviceId, clearCache?, commitId? }` | `{ serviceId, deployId, status }` |
| `render.awaitInitialDeployId` | `{ serviceId }` | First available deploy ID (string) |
| `render.awaitDeploy` | `{ serviceId, deployId, returnOnFailure? }` | `{ serviceId, deployId, status, live }` |
| `render.scaleService` | `{ serviceId, numInstances?, plan? }` | `{ serviceId, numInstances, plan }` |
| `render.suspendService` | `{ serviceId }` | `{ serviceId, suspended }` |
| `render.resumeService` | `{ serviceId }` | `{ serviceId, suspended }` |
| `render.provisionPostgres` | `{ name, ownerId?, plan?, region?, version?, … }` | `PostgresDTO` |
| `render.provisionKeyValue` | `{ name, ownerId?, plan?, region?, maxmemoryPolicy? }` | `KeyValueDTO` |
| `render.createPrivateService` | `{ name, repo? \| image?, branch?, ownerId?, … }` | `{ serviceId, name, status, live, url }` |
| `render.ensureService` | discriminated union (same as `provisionService`) | `{ service, deployId, created }` |
| `render.provisionService` | discriminated union for `web_service`, `private_service`, `background_worker`, or `static_site` | `{ service, created, deployId, status, live }` |
| `render.createProject` | `{ name, ownerId?, environmentName? }` | `{ project: { id, name }, environmentId }` |
| `render.deleteProject` | `{ projectId }` | `{ projectId, deleted, alreadyMissing }` |
| `render.deleteResource` | `{ kind: "service" \| "postgres" \| "keyValue" \| "disk", id }` | `{ kind, id, deleted, alreadyMissing }` |
| `render.getDeployDiagnostics` | `{ serviceId, deployId, maxBytes?, maxLines? }` | `{ deploy, logs, failureReason, truncated, nextStartTime }` |

### Deploy, then durably wait — the headline pattern

`render.triggerDeploy` kicks a deploy and returns its `deployId`; `render.awaitDeploy`
durably polls until it is `live` (return) or hits a failure terminal (throw a distinct
error a human should see). Splitting them keeps the non-idempotent trigger out of the poll
loop — the CI/CD "promote, then gate" shape, mirroring `github.mergeWhenGreen`.

```ts
const { deployId } = await ctx.run(triggerDeploy, { serviceId });
await ctx.run(awaitDeploy, { serviceId, deployId }); // throws until live / failed
```

### Provision + wait ready — idempotent by name

`provisionPostgres`, `provisionKeyValue`, and `createPrivateService` look up the resource by name on each poll. Use a unique, stable name per environment, such as `orders-db-pr-42`.

`provisionService` is the general service entry point. Its discriminated union supports
web services, private services, background workers, and static sites. Existing services are
reused only when immutable fields such as type and runtime are compatible; incompatible
matches fail rather than silently changing the resource.

The parent dispatches `render.ensureService` once and passes its service and deploy IDs to `render.awaitDeploy`. This read-only child owns the polling retries. Passing `returnOnFailure: true` returns terminal failed deploys with `live: false`. When Render omits the initial deploy ID, `render.awaitInitialDeployId` reads the service’s deploy list once per attempt, every 15 seconds for up to 20 minutes. The parent passes the returned ID to `render.awaitDeploy`.

### Group resources under a project + environment

`createProject` is **find-or-create by name**: it lists the owner's projects, reuses a match,
and otherwise creates the project with a single environment (`environmentName`, default
`"production"`). Because a retried or resumed deploy re-runs the task, matching by name keeps
it from duplicating the project. It returns the project plus that environment's id, which you
thread into every provision so the resources land inside the environment rather than floating
in the workspace:

```ts
const { project, environmentId } = await ctx.run(createProject, { name: "acme-pr-42" });
await ctx.run(provisionService, { type: "web_service", name: "api-pr-42", environmentId, /* … */ });
await ctx.run(provisionPostgres, { name: "orders-db-pr-42", environmentId });
```

`environmentId` is optional on `provisionService`, `provisionPostgres`, and `provisionKeyValue`;
omit it to create a floating workspace resource as before.

`deleteProject` deletes an empty project and treats a missing one as `alreadyMissing: true`.
It does **not** cascade — the Render API rejects the delete while any environment still holds
resources — so delete the contained services and datastores (via `deleteResource`) first, then
the project last.

### Convergent deletion

`deleteResource` deletes services, Render Postgres instances, Render Key Value instances,
and disks by ID. Missing resources are treated as already deleted and returned with
`alreadyMissing: true`, which makes cleanup workflows safe to retry.

### Bounded deploy diagnostics

`getDeployDiagnostics` fetches deploy metadata plus bounded build/runtime log context.
The port owns log pagination, filtering, control-character cleanup, and byte/line limits,
so the task returns a compact DTO with truncation metadata instead of unbounded logs.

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
- `scaleService`, `suspendService`, `resumeService` set an **absolute** target, so retrying
  is safe.
- `provisionService` runs the service reconciliation once per parent attempt. Its deploy checks use the service ID.
- `deleteResource` is convergent, so retrying cleanup does not fail on a resource that is
  already gone.
- `getDeployDiagnostics` is read-only and bounded. Use the Dashboard, CLI, or
  [Render MCP](https://render.com/docs/mcp-server) for exploratory browsing and unbounded
  log analysis.

## Uncertain delivery

`render.triggerDeploy` runs with automatic task retries disabled.
A timeout can occur after the provider accepts a write. Check the destination
before retrying manually or replaying a parent workflow.
