# @render-lab/tasks-gcal

Durable Google Calendar tasks for [Render Workflows](https://render.com/docs/workflows).
A **brand** package: the task surface follows Google Calendar's own object model.

## Tasks

| Task | Input | Result |
| --- | --- | --- |
| `gcal.createEvent` | `{ calendarId?, summary, start, end, description?, attendees? }` | `CalEvent` |
| `gcal.suggestTime` | `{ calendarId?, durationMinutes, withinDays? }` | `{ start, end }` |
| `gcal.respond` | `{ calendarId?, eventId, response }` | `{ eventId, response }` |
| `gcal.listEvents` | `{ calendarId?, timeMin?, timeMax?, limit? }` | `CalEvent[]` |

`suggestTime` lists events in the next `withinDays` (default 7) and returns the
first free slot via the pure, exported `firstFreeSlot(busy, durationMinutes,
fromIso, untilIso)` helper. Times are ISO 8601.

Every task exports both the wrapped task and a raw `*Impl` (deps-injectable) per
[ADR-0004](../../docs/adr/0004-export-wrapped-task-and-raw-impl.md). Retries are
baked in (`GCAL_RETRY`); the API's own retries are not used
([ADR-0005](../../docs/adr/0005-baked-in-retry-vendor-retries-off.md)).

## Env contract

Read lazily at first use, never at import
([ADR-0007](../../docs/adr/0007-env-contract-and-fail-fast.md)):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_ACCESS_TOKEN` | yes | Pre-issued OAuth access token (Bearer). |
| `GCAL_CALENDAR_ID` | no | Default calendar; falls back to `"primary"`. |

OAuth token acquisition (the OAuth dance / refresh) is out of scope for this POC:
the tasks expect a valid access token to be provided in the environment.
