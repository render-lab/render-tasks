# @render-lab/tasks-pagerduty

Durable PagerDuty tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { trigger, acknowledge, resolve, addNote } from "@render-lab/tasks-pagerduty";
```

| Task                    | Input                                                        | Output                       | Transport      |
| ----------------------- | ----------------------------------------------------------- | ---------------------------- | -------------- |
| `pagerduty.trigger`     | `{ summary, source, severity?, dedupKey?, details? }`       | `{ dedupKey, status }`       | Events API v2  |
| `pagerduty.acknowledge` | `{ dedupKey }`                                               | `{ dedupKey, status }`       | Events API v2  |
| `pagerduty.resolve`     | `{ dedupKey }`                                               | `{ dedupKey, status }`       | Events API v2  |
| `pagerduty.addNote`     | `{ incidentId, note }`                                       | `{ incidentId, noteId }`     | REST API       |

`trigger` opens (or deduplicates onto) an incident through the PagerDuty **Events API v2**. `severity` defaults to `"error"` (`"critical" | "error" | "warning" | "info"`). Pass a `dedupKey` to make triggers idempotent and to correlate later `acknowledge` / `resolve` calls — PagerDuty generates one and returns it when omitted. `details` is attached as `custom_details`.

`addNote` uses the PagerDuty **REST API** to append a note to an existing incident (`POST /incidents/{id}/notes`).

Each task ships the `PD_RETRY` policy (4 retries, exponential backoff over ~1s/2s/4s/8s). A non-2xx response throws so the durable task retry handles transient failures — vendor retries are off.

## Install

```bash
pnpm add @render-lab/tasks-pagerduty @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it calls PagerDuty (Events API v2 and REST) with the built-in `fetch`.

## Environment contract

Credentials are read **lazily on first use** (never at import), so importing the package for the Events tasks does not require the REST token, and vice versa. A missing credential throws a clear, named error from the task that needs it.

| Variable                | Required                        | Purpose                                                                 |
| ----------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| `PAGERDUTY_ROUTING_KEY` | required for Events API tasks   | Integration routing key for `trigger`, `acknowledge`, `resolve`.        |
| `PAGERDUTY_API_TOKEN`   | required for `addNote`          | REST API token, sent as `Authorization: Token token=…`.                 |

## Extending & testing

Every task exports its raw `*Impl`, which depends on a `PagerDutyPort`. `pagerDutyHttpPort` accepts an injected `fetchImpl` and `env`, so both the impls and the transport unit-test without network access:

```ts
import { triggerImpl } from "@render-lab/tasks-pagerduty";

const res = await triggerImpl(
  { summary: "DB down", source: "sentry", dedupKey: "err-42" },
  { pagerduty: { enqueue: async (_a, p) => ({ dedupKey: p.dedupKey!, status: "success" }), addNote: async () => ({ noteId: "PN1" }) } },
);
// res.dedupKey === "err-42", severity defaulted to "error"
```

Run the tests with `pnpm -C packages/tasks-pagerduty test`.
