# @render-lab/tasks-exa

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 12/12 operations passed live checks, 12 on Render. Latest 2026-12-14. Results may predate this release.
> Monitor creation and scheduling passed. Scheduled delivery remains unverified.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/exa/#verification)

**Before running these operations**

- `exa.startAgent`, `exa.createWebset`, `exa.createWebsetMonitor` — Research and scheduled searches can incur recurring charges. Limit results, check the schedule and remove test monitors.
- `exa.deleteWebset` — Check the Webset ID and export any results you need before deletion.
<!-- verification:end -->

Durable [Exa](https://exa.ai) tasks for [Render Workflows](https://render.com/docs/workflows).

This pack wraps the official `exa-js` SDK but never calls its convenience waiters (`agent.runs.pollUntilFinished`, `agent.runs.createAndWait`, `websets.waitUntilIdle`). Those hide the waiting inside a single opaque call; here the durable task retry owns the waiting, so every poll of an agent run or Webset is one observable durable run. Only package-owned JSON DTOs cross a task boundary — no `exa-js` type leaks out (ADR-0003). Vendor retries are off (`exa-js` has no configurable retry); the baked-in retry policy is the single source of truth.

```ts
import {
  search,
  getContents,
  answer,
  startAgent,
  awaitAgent,
  cancelAgent,
  createWebset,
  awaitWebset,
  cancelWebset,
  listWebsetItems,
  createWebsetMonitor,
  deleteWebset,
} from "@render-lab/tasks-exa";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `exa.search` | `SearchInput` | `SearchResult` | read (3× backoff) |
| `exa.getContents` | `GetContentsInput` | `ContentsResult` | read (3× backoff) |
| `exa.answer` | `AnswerInput` | `AnswerResult` | read (3× backoff) |
| `exa.startAgent` | `StartAgentInput` | `AgentRunRef` | create (0 retries) |
| `exa.awaitAgent` | `AwaitAgentInput` | `AgentResult` | await (poll every 10s up to 1h) |
| `exa.cancelAgent` | `CancelAgentInput` | `CancelAgentResult` | cancel (3× backoff) |
| `exa.createWebset` | `CreateWebsetInput` | `WebsetDTO` | idempotent write (3× backoff) |
| `exa.awaitWebset` | `AwaitWebsetInput` | `WebsetDTO` | await (poll every 10s up to 1h) |
| `exa.cancelWebset` | `CancelWebsetInput` | `CancelWebsetResult` | cancel (3× backoff) |
| `exa.listWebsetItems` | `ListWebsetItemsInput` | `WebsetItemsPage` | read (3× backoff) |
| `exa.createWebsetMonitor` | `CreateWebsetMonitorInput` | `WebsetMonitorDTO` | create (0 retries) |
| `exa.deleteWebset` | `DeleteWebsetInput` | `DeleteWebsetResult` | cancel (3× backoff) |

`exa.startAgent` and `exa.createWebsetMonitor` get **zero retries**: neither an agent run nor a monitor has a stable recoverable identity, so a retried create would silently spawn a second one. You resume an agent run via `exa.awaitAgent` using the returned `runId`. The `await*` tasks are **durable waits** — SDK 1.0 has no native sleep, so they poll by throwing: still queued/running (or a non-idle Webset) → throw a progress error the fixed-interval retry re-runs; terminal failure → throw a terminal error so a failure is never retried as ordinary progress; completed/idle → return. `cancel*` and `deleteWebset` are idempotent — an already-terminal or missing resource (404/409) normalizes to success.

## Agent example

`startAgent` returns a `runId`; `awaitAgent` blocks on it; `cancelAgent` stops it. `awaitAgent` requires `maxOutputBytes` so the completed result stays under the platform cap:

```ts
const run = await ctx.run(startAgent, { query: "Summarize durable workflow patterns.", effort: "high" });
const result = await ctx.run(awaitAgent, { runId: run.runId, maxOutputBytes: 1_000_000 });
console.log(result.text, result.grounding);
// If you need to abort:
await ctx.run(cancelAgent, { runId: run.runId });
```

## Webset example

`createWebset` **requires** an `externalId` — the pack uses it to recover a duplicate create (a `409` reads the existing Webset back), which is what makes the idempotent-write retry safe. Await it to idle, page its items by the opaque `nextCursor`, schedule refreshes with a monitor, then cancel or delete:

```ts
const ws = await ctx.run(createWebset, {
  externalId: "competitors-2026-q3",
  query: "Series B developer tooling startups",
  count: 25,
  enrichments: [{ description: "employee headcount", format: "number" }],
});
await ctx.run(awaitWebset, { websetId: ws.id });

let cursor: string | undefined = undefined;
do {
  const page = await ctx.run(listWebsetItems, {
    websetId: ws.id,
    cursor,
    limit: 20,
    maxOutputBytes: 1_000_000,
  });
  handle(page.items);
  cursor = page.nextCursor ?? undefined;
} while (cursor);

// Refresh weekly (a five-field Unix cron; timezone defaults to "Etc/UTC",
// behavior defaults to "append"):
await ctx.run(createWebsetMonitor, {
  websetId: ws.id,
  cron: "0 9 * * 1",
  query: "Series B developer tooling startups",
  count: 25,
});

await ctx.run(cancelWebset, { websetId: ws.id }); // stop running searches (idempotent to idle)
await ctx.run(deleteWebset, { websetId: ws.id }); // remove it (idempotent to already-gone)
```

## Webhook adapter

Use `@render-lab/tasks-exa/webhooks` from a trigger web service to verify Exa Websets webhooks and map verified events to Workflow task runs:

```ts
import { exaWebsetsAdapter } from "@render-lab/tasks-exa/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer({
  webhooks: {
    exa: exaWebsetsAdapter({
      onEvent: ({ type, payload }) => {
        if (type === "webset.idle") {
          return { task: "research.ingestWebset", args: [{ id: payload.id }] };
        }
        return null;
      },
    }),
  },
});
```

Exa Websets signs with an `exa-signature` header of the form `t=<unix-seconds>,v1=<hex>` (Stripe-style). The signed payload is `${t}.${rawBody}`, HMAC-SHA256 hex-encoded; the adapter accepts if any `v1` matches (constant-time) **and** the timestamp is within a tolerance window (default 300s, overridable via `toleranceSeconds`; inject `nowSeconds` in tests). The `/webhooks` subpath does not import the package root, register `exa.*` tasks, initialize an Exa client, or read credentials at import time. Keep event routing in the trigger service because task names are workflow-specific.

## Payload limits

Every document- or output-bearing task requires an explicit caller limit so payload budgets are visible in the DTO, not hidden defaults:

- `maxContentChars` bounds the combined text/highlight/summary/citation characters of a returned document set (recommended `200_000`). Used by `search`, `getContents`, and `answer`.
- `maxOutputBytes` bounds a serialized UTF-8 payload (recommended `1_000_000`). Used by `awaitAgent` and `listWebsetItems`.
- `numResults` (recommended `10`) and `limit` (recommended `20`) bound how many results a call returns.

An oversized result throws before it returns, with corrective guidance (e.g. `Reduce numResults or maxContentChars`). These limits keep every task argument and result under the Render Workflows 4 MB platform cap.

## Install

```bash
pnpm add @render-lab/tasks-exa @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. If you use the webhook adapter in a trigger web service, also install `@render-lab/triggers`.

## Environment contract

| Variable | Required | Purpose |
| --- | --- | --- |
| `EXA_API_KEY` | for all `exa.*` tasks | Exa API key. Read lazily on the first port call, never at import. |
| `EXA_WEBHOOK_SECRET` | for the default webhook verifier | HMAC secret used by `@render-lab/tasks-exa/webhooks` to verify the `exa-signature` header before dispatch. Read only inside `verify()`. Belongs on the trigger web service, not the Workflow service. |

Both credentials are read lazily at first use. Constructing the port or the webhook adapter never reads them, so importing this pack for one task never requires the other's secret.

## Testing

```bash
pnpm -C packages/tasks-exa build
pnpm -C packages/tasks-exa test        # hermetic Tier 1 (no secrets, no network)
pnpm -C packages/tasks-exa typecheck
RUN_LIVE=1 EXA_API_KEY=exa_... pnpm -C packages/tasks-exa test:live  # opt-in Tier 2
```

The raw `*Impl` functions take an injected `ExaDeps`, so they unit-test against a fake `ExaPort` with no network.
