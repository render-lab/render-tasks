# support-data-ops

A demo Render Workflow that composes **five** task packages into a durable
support-data reconciliation pipeline:

```
supportDataOps.run(input)
  └─ zendesk.incrementalExportTickets  chained run — ONE bounded cursor page
  └─ llm.classify (per ticket)         chained runs — urgent vs normal, one label
  └─ salesforce.upsertRecord (per ticket)  chained runs — idempotent external-ID upsert
  └─ snowflake.insertRows (once)       chained run — one bind-safe row per ticket
  └─ twilio.sendMessage (urgent only)  chained runs — a single alert, zero retries
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts).
Every `ctx.run` on a package task is a durable run on its own instance with that
package's retry policy, visible in the dashboard.

## The one-page reconciliation model

Each `supportDataOps.run` processes **exactly one** Zendesk incremental-export
page and returns the page's `nextCursor` and `endOfStream`. The caller — a cron
job or an upstream workflow — owns the cursor:

- Start a stream by passing `startTime` (Unix seconds).
- Continue it by passing back the `cursor` from the previous run's result.
- Stop when a run returns `endOfStream: true`.

This keeps every run's arguments and result well under the Render Workflows 4 MB
payload cap and makes each page an independently observable run.

## Idempotency: external-ID upsert and Snowflake request ID

`runId` is a required UUID and the single idempotency key for the run:

- **Salesforce** writes are keyed on the Zendesk ticket ID via an external-ID
  upsert (`SUPPORT_SALESFORCE_EXTERNAL_ID_FIELD`, default `Zendesk_Ticket_ID__c`).
  A replay converges on the same record instead of creating a duplicate.
- **Snowflake** receives `runId` unchanged as the insert request ID, so a retried
  attempt is deduped by Snowflake rather than double-inserting.

Reusing the same `runId` for a retried page is therefore safe end to end.

## Urgent-only alerts, with zero retries

Each ticket is classified `urgent` or `normal` (exactly one label; an empty,
multiple, or unknown result is a hard error, never a silent default). Only
`urgent` tickets trigger a Twilio message, and only when an alert destination is
configured. `twilio.sendMessage` runs with **zero retries** so a transient
failure can never silently send a second SMS.

## Task input

`supportDataOps.run` takes one object:

| Field       | Type              | Notes                                             |
| ----------- | ----------------- | ------------------------------------------------- |
| `runId`     | `string` (UUID)   | Required. Idempotency key / Snowflake request ID. |
| `startTime` | `number`          | Unix seconds. Exactly one of `startTime`/`cursor`. |
| `cursor`    | `string`          | Opaque Zendesk cursor for a follow-on page.       |
| `alertTo`   | `string`          | Optional. Overrides `SUPPORT_ALERT_TO`.           |

## Result shape

```ts
interface SupportDataOpsResult {
  runId: string;
  processed: {
    ticketId: number;
    urgency: "urgent" | "normal";
    salesforceRecordId: string;
    alerted: boolean;
  }[];
  nextCursor: string;
  endOfStream: boolean;
  warehouseRows: number;
}
```

## Prerequisites

```bash
pnpm install
pnpm -r build   # build the task packages this example imports
```

## Run it locally

```bash
cp examples/support-data-ops/.env.example examples/support-data-ops/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/support-data-ops dev
# in another terminal:
render workflows tasks list --local     # lists supportDataOps.run, supportDataOps.ping, + composed tasks
render workflows start supportDataOps.run --local \
  --input='[{"runId":"11111111-2222-4333-8444-555555555555","startTime":1752393600}]'
```

Deploy [`src/cron-trigger.ts`](src/cron-trigger.ts) as a separate Render cron job
to dispatch one run per tick: it mints a fresh `runId` and a `startTime` 60s in
the past, and does **not** loop pages itself — schedule cadence drives how far the
stream advances.

## Environment contract

See [`.env.example`](.env.example). Each vendor pack reads its own credentials
lazily at first use:

- **Zendesk** — `ZENDESK_SUBDOMAIN` plus either `ZENDESK_OAUTH_TOKEN` or both
  `ZENDESK_EMAIL` and `ZENDESK_API_TOKEN`.
- **Salesforce** — `SALESFORCE_INSTANCE_URL`, `SALESFORCE_ACCESS_TOKEN`.
- **Snowflake** — `SNOWFLAKE_ACCOUNT_URL`, `SNOWFLAKE_TOKEN`,
  `SNOWFLAKE_TOKEN_TYPE`, and the `SNOWFLAKE_DATABASE`/`SCHEMA`/`WAREHOUSE`/`ROLE`
  context.
- **Twilio** — `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and one of `TWILIO_FROM`
  or `TWILIO_MESSAGING_SERVICE_SID` (required only when alerting).
- **LLM** — `LLM_MODEL` (optional) and the provider key (`ANTHROPIC_API_KEY` or
  `OPENAI_API_KEY`).

This-example knobs: `SUPPORT_ALERT_TO`, `SUPPORT_SALESFORCE_OBJECT` (default
`Case`), `SUPPORT_SALESFORCE_EXTERNAL_ID_FIELD` (default `Zendesk_Ticket_ID__c`),
and `SUPPORT_SNOWFLAKE_TABLE` (default `SUPPORT_TICKET_EVENTS`).

## Tests

```bash
pnpm -C examples/support-data-ops test        # Tier 1: hermetic composition tests
RUN_LIVE=1 pnpm -C examples/support-data-ops test:live   # Tier 2: opt-in, real vendors
```

The Tier 1 composition tests inject fakes at each package's port boundary and
call the raw `*Impl` functions — no secrets, no network. They do **not** prove
end-to-end integration.

The live test ([`test/pipeline.live.test.ts`](test/pipeline.live.test.ts)) is
guarded by `RUN_LIVE` and, before making any write, requires dedicated sandbox
resources: `SUPPORT_LIVE_START_TIME`, a fresh `SUPPORT_LIVE_RUN_ID`, a dedicated
`SUPPORT_SALESFORCE_OBJECT`, and a dedicated `SUPPORT_SNOWFLAKE_TABLE`. A missing
variable **skips** the test with a clear message rather than falling back to the
production object or table. Twilio is sent only when `SUPPORT_LIVE_SEND_ALERT=1`.
