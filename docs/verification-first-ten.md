# First ten packs to verify

December 14, 2026. The first ten packs expose 132 tasks per language.
[Hosted checks](verification-tracker.md#hosted-checks-on-december-14-2026),
[Wave 5](verification-tracker.md#production-usage-checks-on-december-14-2026),
[Wave 6](verification-tracker.md#wave-6-on-december-14-2026),
[Wave 7](verification-tracker.md#wave-7-on-december-14-2026),
[Wave 8](verification-tracker.md#wave-8-on-december-14-2026)
and [Wave 9](verification-tracker.md#wave-9-on-december-14-2026)
cover all 132 operations in both languages. Earlier runs are documented under
[issue triage](verification-tracker.md#issue-triage-checks-on-december-14-2026),
[infrastructure](verification-tracker.md#infrastructure-checks-on-december-14-2026)
and [research and inbox](verification-tracker.md#research-and-inbox-checks-on-december-14-2026).

Rebuild the task-by-task report from the current TypeScript catalog and
the pinned Python snapshot. Omit the pack names for all 47 packs.

```sh
pnpm -C website verification llm notion github render-postgres exa slack gmail http render render-kv
```

## Checks to run first

Run each scenario in both languages on Render and inspect the actual result.
Record the package versions, date, service and observed outcome in the
[tracker](verification-tracker.md). Add only successfully exercised tasks
to the corresponding implementation's evidence. Repeat the historical
checks against the versions used in each public example.

| Pack | Live records (TS / Python) | First scenario and pass condition | Next checks |
| --- | --- | --- | --- |
| LLM | 13 / 13 of 13 | With a provider key, classify and summarize one public issue, then use `extractStrict` and validate its schema. | Check malformed output, rate limits and concurrent ledger updates. Cover provider variants separately. |
| GitHub | 26 / 26 of 26 | Read a public issue and repository. Apply a label to a disposable issue and read it back. | Check pagination and permissions. Test failing checks and a change to the head commit during a merge. |
| Notion | 15 / 15 of 15 | Share a test data source with an integration. Upsert the same key twice, confirm one page, then read blocks and comments. | Check direct authentication, block IDs, comment pagination and search visibility. |
| Slack | 10 / 10 of 10 | Use a test channel and bot. Post a thread, react, verify acknowledgment in the same thread, and exercise the timeout path. | Check webhook delivery and direct Web API permissions for channel replies, links and uploads. |
| HTTP | 6 / 6 of 6 | Use a controlled endpoint. Follow two pages, poll to completion and verify downloaded bytes. | Check response size limits and retry exhaustion. |
| Render Postgres | 9 / 9 of 9 | In a disposable schema, rerun a migration and upsert, query one row and verify that a failing transaction rolls back. | Check schema migrations under contention and vector dimension errors. |
| Render Key Value | 9 / 9 of 9 | Use a unique key prefix. Race two lock owners, reject the wrong token and confirm reacquisition after expiry. | Check list expiry and wrong-type errors. |
| Exa | 12 / 12 of 12 | Start with the [bounded search](../packages/tasks-exa/test/tasks.live.test.ts). Retrieve a result's contents and inspect citations in an answer. | Check scheduled monitor execution and pagination across multiple results. |
| Gmail | 16 / 16 of 16 | Use a test mailbox with a seeded thread. Read it, label it, draft a reply, and verify the draft stays unsent. | Check direct OAuth and multi-message labels. Check reply selection with multiple participants in a test mailbox. |
| Render | 16 / 16 of 16 | In a disposable project, provision a service, resolve the initial deployment, await that ID and inspect diagnostics. | Check rollback and failed deployment handling. Check direct authentication with workspace-scoped credentials. |

## How to interpret the baseline

The first three waves established real service results across issue triage,
infrastructure, research and inbox tasks. Wave 4 added hosted evidence for
20 TypeScript operations and 23 Python operations, including the first
Python results for `llm.complete` and `notion.upsertPage`.

The hosted tasks called OpenAI and Exa directly. An authenticated relay
forwarded GitHub label changes and Render management calls. Slack, Gmail
and Notion used connectors through that relay. Bot permissions, direct OAuth,
Notion integration permissions, block IDs and multi-message labeling still
need separate checks. The approval flow used simulated Slack responses.

Wave 5 added 30 operations in these packs, including all five remaining
Postgres operations. It also checked three Sanity operations outside this
list. We selected 32 operations from successful production runs and used
`postgres.searchVectors` as an extra readback. The production samples only
guided selection. The evidence comes from dedicated hosted runs.

Wave 6 added 15 operations. HTTP, Key Value, LLM and Notion joined Postgres
with hosted evidence for every operation in both languages. Notion used a
connector. Render provisioning used a relay. See the [progress table](https://render-tasks-website.onrender.com/status/#first-ten-packs)
for the current totals by language.

Wave 7 added 20 operations across GitHub and Render. The temporary
relay kept provider credentials outside the runners. The GitHub merge check
used an isolated pull request with a successful Actions run.

Wave 8 added six Slack operations and eleven Gmail operations. The two
runners used connected accounts. The Slack upload checks used the new
source implementations with signed URLs.

Wave 9 covered the remaining nine Exa operations in both languages. We
checked agent and Webset completion, canceled active work and read back
the monitor schedule. We removed the monitors before their first run.
Every operation in these ten packs now has hosted evidence in both
languages. The table still lists configurations and edge cases to test.
