# meeting-prep

A demo Render Workflow that turns your recent email threads into a ready-to-read meeting brief and a calendar hold, composing four task packages:

```
meetingPrep.run(input)
  └─ gmail.search        chained run — pull the threads matching a query
  └─ llm.summarize       chained run — condense them into a one-paragraph prep brief
  └─ gdrive.upload       chained run — save the brief as a Drive file, get a link
  └─ gcal.suggestTime    chained run — find the next free slot (unless times are given)
  └─ gcal.createEvent    chained run — create the event with the brief + Drive link
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts) — a search, a summarize, an upload, and one event whose description links the brief. Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard.

**Reuse, proven.** `@render-lab/tasks-llm` is imported and used here **unchanged** — `llm.summarize` turns the email snippets into a brief. No LLM glue lives in this example. That is the point of the stdlib: assemble, don't rewrite.

## Google auth

The three Google packages (`tasks-gmail`, `tasks-gdrive`, `tasks-gcal`) take a **pre-issued OAuth access token** from `GOOGLE_ACCESS_TOKEN` (read lazily at first use). Acquiring and refreshing that token is **out of scope for this POC** — mint one with the scopes for Gmail read, Drive file, and Calendar events (e.g. via the OAuth Playground or your own flow) and set it in the environment.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/meeting-prep/.env.example examples/meeting-prep/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/meeting-prep dev
# in another terminal:
render workflows tasks list --local
render workflows start meetingPrep.run --local \
  --input='[{"query":"subject:roadmap newer_than:7d","summary":"Roadmap prep"}]'
render workflows start ping --local --input='[]'   # -> "pong"
```

`GOOGLE_ACCESS_TOKEN` and `ANTHROPIC_API_KEY` (or the `LLM_*` gateway) are required for their respective steps. If `start`/`end` are omitted, `gcal.suggestTime` picks the next free slot of `MEETING_DURATION_MINUTES`.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var                      | Default                  | Purpose                                                        |
| ------------------------ | ------------------------ | ------------------------------------------------------------- |
| `GOOGLE_ACCESS_TOKEN`    | — (required)             | OAuth token for `gmail.*`, `gdrive.*`, `gcal.*` (read lazily). |
| `ANTHROPIC_API_KEY`      | — (required)             | Auth for `llm.summarize` (or use the `LLM_*` gateway).         |
| `MEETING_QUERY`          | — (required)             | Gmail search query selecting the threads to brief on.         |
| `GCAL_CALENDAR_ID`       | `primary`                | Calendar the event is created on.                             |
| `MEETING_SUMMARY`        | `Meeting prep`           | Title of the created calendar event.                          |
| `MEETING_MAX_THREADS`    | `10`                     | Max messages to pull into the brief.                          |
| `MEETING_DURATION_MINUTES` | `30`                   | Slot length when `suggestTime` books the meeting.            |
| `MEETING_START` / `MEETING_END` | suggested          | Explicit event times (ISO-8601); skip `suggestTime` if set.  |
| `MEETING_ATTENDEES`      | none                     | Comma-separated attendee emails to invite.                   |
| `MEETING_MAX_WORDS`      | `150`                    | Soft target length for the brief.                            |
| `MEETING_BRIEF_NAME`     | `meeting-prep-brief.txt` | Name of the Drive file the brief is uploaded as.             |
| `LLM_MODEL`              | package default          | Provider-prefixed model id, e.g. `anthropic/claude-opus-4-8`. |

Per-run overrides: `--input='[{"query":"from:client newer_than:14d","summary":"Client sync","durationMinutes":45}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/meeting-prep test        # Tier 1: composition test, fakes, no network
pnpm -C examples/meeting-prep test:live   # Tier 2: real Gmail + LLM + Drive + Calendar (needs RUN_LIVE=1 + secrets)
```

`test/meeting-prep.test.ts` wires the package impls (`searchImpl` → `summarizeImpl` → `uploadImpl` → `createEventImpl`) with fake ports and asserts the threads are summarized, the brief is uploaded, and the created event's description carries the Drive link. `test/meeting-prep.live.test.ts` is skipped unless `RUN_LIVE=1`; it uploads a real Drive file and creates a real calendar event — point it at a scratch account.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/meeting-prep/dist/main.js`; then a separate cron job runs `node examples/meeting-prep/dist/cron-trigger.js` on a schedule (set `MEETING_QUERY` for a self-contained cron demo, or dispatch with per-run input).
