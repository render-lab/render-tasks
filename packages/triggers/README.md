# @render-lab/triggers

> ⚠️ **Experimental: proof of concept.** This package is part of the [Render Tasks](https://github.com/render-lab/render-tasks) POC and is published for testing only. It is not fully tested or production ready. Task names, inputs, outputs, and behavior can change or break in any release. Pin exact versions and expect breaking changes.

The **trigger layer** for [Render Workflows](https://render.com/docs/workflows). Workflows have no built-in scheduler or HTTP entry point — a run is started by an SDK/API call. This package gives you the two triggers you deploy *alongside* a workflow:

- **`createDispatchServer` / `serveDispatchServer`** — a [Hono](https://hono.dev) web service: an on-demand HTTP dispatcher plus signed inbound webhooks.
- **`runCron`** — a one-shot dispatch for a Render cron job.

Both are thin clients over the Render SDK's workflow dispatch (`Render().workflows.startTask`). Unlike the task packages, this is **not** a task package — it depends on `@renderinc/sdk` as a regular dependency and never calls `task()`, because it runs as its *own* service (see [ADR-0009](../../docs/adr/0009-trigger-layer.md)).

## HTTP dispatch server

```ts
import { githubAdapter } from "@render-lab/tasks-github/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer({
  // workflowSlug, token default from env (WORKFLOW_SLUG, DISPATCH_TOKEN)
  webhooks: {
    github: githubAdapter({
      onEvent: ({ event, payload }) => {
        if (event !== "issues" || payload.action !== "opened") return null;
        const repo = payload.repository?.full_name;
        if (typeof repo !== "string") return null;
        return { task: "triage.runTriage", args: [{ repo }] };
      },
    }),
  },
});
```

| Route | Auth | Behavior |
| --- | --- | --- |
| `GET /healthz` | — | `200 ok` (Render health check) |
| `POST /tasks/:task` | `Authorization: Bearer $DISPATCH_TOKEN` | Dispatch a task. Body → args (a JSON array is positional args; any other value is a single arg). Async by default → `202 {runId}`; `?wait=1` waits up to 25s → `200 {status,results}` or falls back to `202 {runId}`. |
| `POST /webhooks/:name` | provider signature | Registered adapter verifies the signature, maps the event to a task, dispatches **async** → `202 {runId}` (or `204` if the event is ignored). |

Errors: `401` bad token/signature · `400` bad JSON · `413` body over the size cap · `500` `WORKFLOW_SLUG` not configured · `502` dispatch failure.

### Request body cap

Every request to the app is capped at `maxBodyBytes`, which defaults to `DEFAULT_MAX_BODY_BYTES` (1 MiB). The cap is app-level middleware, so it also covers routes you mount on the app that `createDispatchServer` returns, and paths with no route at all. An oversized request gets `413 {"error":"payload too large"}` before the handler reads anything.

```ts
import { createDispatchServer, DEFAULT_MAX_BODY_BYTES } from "@render-lab/triggers";
import { bodyLimit } from "hono/body-limit";

const app = createDispatchServer({ maxBodyBytes: DEFAULT_MAX_BODY_BYTES });

// This route inherits the 1 MiB cap. Add a route-level `bodyLimit` to tighten it.
app.post("/slack/interactivity", bodyLimit({ maxSize: 65_536 }), async (c) => {
  const rawBody = await c.req.text();
  // ... verify the signature over rawBody, then handle it
});
```

## Webhook adapters

An adapter is `{ verify(req), map(ctx) }`. The server reads the **raw body** (needed for HMAC), verifies it, parses it, and maps the event to `{ task, args }` (or `null` to ignore). `@render-lab/triggers` owns the generic contract. Provider adapters live in vendor packs under registration-free subpaths, for example `@render-lab/tasks-github/webhooks`.

```ts
import { githubAdapter } from "@render-lab/tasks-github/webhooks";

githubAdapter({
  // secret defaults to env GITHUB_WEBHOOK_SECRET
  onEvent: ({ event, payload }) => {
    if (event !== "issues" || payload.action !== "opened") return null;
    const repo = payload.repository?.full_name;
    if (typeof repo !== "string") return null;
    return { task: "triage.runTriage", args: [{ repo }] };
  },
});
```

## Cron trigger

```ts
import { runCron } from "@render-lab/triggers";
// reads WORKFLOW_SLUG / CRON_TASK / CRON_INPUT from env
await runCron();
```

Async by default (a cron job's job is to *trigger* the run, which then proceeds durably up to 24h in the workflow service). Pass `wait: true` for short tasks whose result you want in the cron logs.

## Environment contract

| Variable                | Used by            | Purpose                                                  |
| ----------------------- | ------------------ | -------------------------------------------------------- |
| `RENDER_API_KEY`        | both               | Auth for the Render SDK dispatch call.                   |
| `WORKFLOW_SLUG`         | both               | The target Workflow service's slug.                      |
| `DISPATCH_TOKEN`        | server             | Bearer token required on `POST /tasks/*`.                |
| `CRON_TASK`             | cron               | Task to dispatch (e.g. `triage.runTriage`).              |
| `CRON_INPUT`            | cron               | JSON args (array = positional, else one arg). Default `{}`. |
| `PORT`                  | server             | Set by Render; the server binds it.                      |

Note the trigger services only need dispatch credentials and webhook verification secrets. The *vendor* keys used by tasks (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, etc.) live on the Workflow service, not here.

## Deploy

The trigger services are ordinary Render web/cron services, so — unlike the Workflow itself — they can be a `render.yaml` Blueprint. See the repo root [`render.yaml`](../../render.yaml) and the [deploy runbook](../../README.md#deploy-runbook).

## Testing

Both surfaces take an injected dispatcher (a fake `WorkflowDispatcher`), and the Hono app is exercised via `app.request()` — so the tests run with no network and no secrets. `pnpm -C packages/triggers test`.
