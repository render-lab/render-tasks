# @render-lab/tasks-zendesk

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 11 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/zendesk/#verification)

**Before running these operations**

- `zendesk.createTicket`, `zendesk.replyToTicket`, `zendesk.startBulkUpdate`, `zendesk.updateTicket` — Ticket updates can notify customers or change many records. Use a sandbox and check recipients and the full list of ticket IDs.
- `zendesk.incrementalExportTickets` — Ticket exports can contain private customer details. Use a sandbox, limit the export period and restrict access to the results.
<!-- verification:end -->

Durable [Zendesk](https://developer.zendesk.com/api-reference/) Support tasks for [Render Workflows](https://render.com/docs/workflows).

This pack talks to the Zendesk Support API v2 over direct HTTP rather than through a helper library. Zendesk's helpers paginate, poll job statuses, and retry internally, which would hide each attempt from Render Workflows. Direct HTTP keeps every cursor page, incremental-export step, and bulk-job poll as one observable durable run, with the baked-in retry policy as the single source of truth (vendor retries are off).

## Install

```bash
pnpm add @render-lab/tasks-zendesk
```

`@renderinc/sdk` is a peer dependency (any 1.x). `@render-lab/triggers` is an optional peer, needed only if you wire the `./webhooks` adapter into a dispatch server.

```ts
import {
  getTicket,
  searchTickets,
  createTicket,
  updateTicket,
  replyToTicket,
  listTicketComments,
  startBulkUpdate,
  getJobStatus,
  awaitJob,
  incrementalExportTickets,
  verifyWebhook,
} from "@render-lab/tasks-zendesk";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

Importing the package registers all eleven `zendesk.*` tasks. The `./webhooks` subpath is registration-free and imported separately (see below).

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `zendesk.getTicket` | `GetTicketInput` | `ZendeskTicket` | read (3× backoff) |
| `zendesk.searchTickets` | `SearchTicketsInput` | `TicketPage` | read (3× backoff) |
| `zendesk.createTicket` | `CreateTicketInput` | `CreateTicketResult` | **0 retries** |
| `zendesk.updateTicket` | `UpdateTicketInput` | `UpdateTicketResult` | safe-write (3× backoff) |
| `zendesk.replyToTicket` | `ReplyToTicketInput` | `ReplyToTicketResult` | **0 retries** |
| `zendesk.listTicketComments` | `ListTicketCommentsInput` | `CommentPage` | read (3× backoff) |
| `zendesk.startBulkUpdate` | `StartBulkUpdateInput` | `ZendeskJobRef` | safe-write (3× backoff) |
| `zendesk.getJobStatus` | `GetJobStatusInput` | `ZendeskJob` | read (3× backoff) |
| `zendesk.awaitJob` | `AwaitJobInput` | `ZendeskJob` | await (poll every 10s up to 30m) |
| `zendesk.incrementalExportTickets` | `IncrementalExportTicketsInput` | `IncrementalTicketPage` | read (3× backoff) |
| `zendesk.verifyWebhook` | `VerifyWebhookInput` | `VerifyWebhookResult` | read (3× backoff) |

### Why these retry policies

- **Reads and safe reads** retry on transient network failures, HTTP 429, and 5xx.
- **`createTicket` and `replyToTicket` get zero retries.** Neither carries an idempotency key, so a retried attempt would open a second ticket or post a duplicate comment. The durable task fails fast and lets upstream logic decide.
- **`updateTicket` and `startBulkUpdate` retry safely.** Every update sends `safe_update` + `updated_stamp` (the caller's `updatedAt`), so a replay against a since-changed ticket surfaces as a conflict rather than clobbering a concurrent edit. This is why the Zendesk bulk job — unlike a fire-and-forget submission — is safe to retry.

## Authentication

Set `ZENDESK_SUBDOMAIN` (your `<subdomain>.zendesk.com`) plus **one** of:

1. **OAuth bearer (preferred):** `ZENDESK_OAUTH_TOKEN`.
2. **API-token Basic auth (fallback):** both `ZENDESK_EMAIL` and `ZENDESK_API_TOKEN`. The header is `Basic base64(<email>/token:<api-token>)`, used only when `ZENDESK_OAUTH_TOKEN` is absent.

Credentials are read lazily on the first API call, never at import (ADR-0007), so pulling in one task never demands another's secret.

## Safe (optimistic) updates and 409 conflicts

`updateTicket` requires a nonempty `patch` and the `updatedAt` you last observed. The port sends it as `safe_update` + `updated_stamp`. If the ticket changed since then, Zendesk returns HTTP 409 and the task throws a `ZendeskUpdateConflictError` (carrying the `ticketId`) instead of masking the conflict as a transient failure. The caller must re-fetch the current ticket and decide whether to replay:

```ts
try {
  const { ticket } = await ctx.run(updateTicket, {
    ticketId: 42,
    updatedAt: current.updatedAt,
    patch: { status: "pending", assigneeId: 900 },
  });
} catch (err) {
  if (err instanceof ZendeskUpdateConflictError) {
    const fresh = await ctx.run(getTicket, { ticketId: err.ticketId });
    // reconcile against `fresh` and retry with fresh.updatedAt
  }
}
```

## Cursor pagination

`searchTickets` and `listTicketComments` return one bounded page and an opaque `nextCursor`. The tasks never auto-paginate — you walk the cursor yourself, which keeps each page a separate durable run and each page's serialized size under the workflow payload budget:

```ts
let cursor: string | undefined = undefined;
do {
  const page = await ctx.run(searchTickets, { query: "status:open", pageSize: 100, afterCursor: cursor });
  handle(page.tickets);
  cursor = page.nextCursor ?? undefined;
} while (cursor);
```

`pageSize` defaults to 100 and must be 1–100; oversized pages are rejected before returning.

## Incremental ticket export

`incrementalExportTickets` reads the cursor-based export. The **first** call passes `startTime` (a Unix epoch second); every **later** call passes only the opaque `cursor` from the previous page. Completion is driven by `endOfStream`, not the ticket count. Note Zendesk's one-minute exclusion window: the export excludes tickets updated in the last 60 seconds, so a page can be empty while `endOfStream` is `false` — keep following the cursor.

```ts
let page = await ctx.run(incrementalExportTickets, { startTime: 1_700_000_000 });
while (true) {
  handle(page.tickets);
  if (page.endOfStream) break;
  page = await ctx.run(incrementalExportTickets, { cursor: page.nextCursor });
}
```

## Bulk update job flow

`startBulkUpdate` submits an `update_many` job over up to 100 tickets (each carrying its own `updatedAt` for a safe update) and returns a `ZendeskJobRef`. Poll it with `awaitJob`, which blocks by throwing:

```ts
const ref = await ctx.run(startBulkUpdate, {
  tickets: [
    { id: 1, updatedAt: t1, patch: { status: "solved" } },
    { id: 2, updatedAt: t2, patch: { tags: ["triaged"] } },
  ],
});
const job = await ctx.run(awaitJob, { jobId: ref.id }); // queued/working → re-poll; failed/killed → throw; completed → return
handle(job.results);
```

`awaitJob` is a durable wait — SDK 1.0 has no native sleep, so it polls by throwing: `queued`/`working` throws a progress error the fixed-interval retry re-runs; `failed`/`killed` throws a terminal error so a failure is never retried as ordinary progress; `completed` returns. **Zendesk offers no cancel operation for `update_many` jobs, so there is no cancel task** — a submitted job runs to completion. Use `getJobStatus` for a single, non-blocking read.

## Payload limits

Every returned page is checked against a hard ceiling (~3.5 MB, well under the 4 MB task limit) and rejected if it would blow the workflow payload budget — lower `pageSize` if you hit it. Only JSON-serializable DTOs cross a task boundary; no raw Zendesk response, `Date`, or `Buffer` is ever returned (ADR-0003).

## Environment contract

| Variable | Required | Used by | Read |
| --- | --- | --- | --- |
| `ZENDESK_SUBDOMAIN` | Yes | all API tasks | first API call |
| `ZENDESK_OAUTH_TOKEN` | One of these two auth options | all API tasks | first API call |
| `ZENDESK_EMAIL` + `ZENDESK_API_TOKEN` | Fallback when no OAuth token | all API tasks | first API call |
| `ZENDESK_WEBHOOK_SECRET` | Only for `verifyWebhook` / the adapter | `zendesk.verifyWebhook`, `zendeskAdapter` | inside verification only |

## Webhooks

Verify a Zendesk webhook signature inside a workflow with the `zendesk.verifyWebhook` task, or route inbound webhooks with the registration-free adapter. Zendesk signs `timestamp + rawBody` with HMAC-SHA256 (keyed by the webhook secret) and Base64-encodes it, sending the digest in `X-Zendesk-Webhook-Signature` and the timestamp in `X-Zendesk-Webhook-Signature-Timestamp`.

The `./webhooks` subpath imports only `node:crypto`, `@render-lab/triggers` types, and the local pure verifier — it never imports the package root, calls `task()`, constructs a client, or reads credentials at import time (ADR-0017). The secret and clock are read inside `verify()` only.

```ts
import { zendeskAdapter } from "@render-lab/tasks-zendesk/webhooks";

const adapter = zendeskAdapter({
  // secret defaults to ZENDESK_WEBHOOK_SECRET; maxAgeSeconds defaults to 300
  onEvent: ({ event, payload }) =>
    event === "zen:event-type:ticket.status_changed"
      ? { task: "supportDataOps.run", args: [{ ticketId: payload.ticket?.id }] }
      : null,
});
```

`verify()` fails closed on a missing header, an unparseable or stale timestamp (older than `maxAgeSeconds` from `now`), a wrong secret, or a length-mismatched signature; the comparison is constant-time. `map()` derives `event` from `payload.type ?? ""`.

## Testing

```bash
pnpm -C packages/tasks-zendesk test        # Tier 1: hermetic, no secrets, no network
pnpm -C packages/tasks-zendesk build
pnpm -C packages/tasks-zendesk typecheck
RUN_LIVE=1 pnpm -C packages/tasks-zendesk test:live   # Tier 2: real Zendesk, read-only
```

The live suite needs `RUN_LIVE=1`, real credentials, and `ZENDESK_LIVE_TICKET_ID`; it only reads (a ticket fetch and a one-page search) and never creates, replies, updates, or bulk-updates.
