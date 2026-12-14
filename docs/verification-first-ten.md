# First ten packs to verify

December 14, 2026. The first ten packs expose 132 tasks per language.
[Hosted checks](verification-tracker.md#hosted-checks-on-december-14-2026)
cover the same 41 operations in each language. The remaining 91 operations
per language have no recorded live check. Earlier runs are documented under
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
| LLM | 4 / 4 of 13 | With a provider key, classify and summarize one public issue, then use `extractStrict` and validate its schema. | Check usage accounting, malformed output and rate limits. Cover provider variants separately. |
| GitHub | 3 / 3 of 26 | Read a public issue and repository. Apply a label to a disposable issue and read it back. | Check pagination and permissions. Use a disposable repo for branch, pull request and cleanup operations. |
| Notion | 4 / 4 of 15 | Share a test data source with an integration. Upsert the same key twice, confirm one page, then read blocks and comments. | Check direct authentication, block IDs, comments, pagination and archiving. |
| Slack | 4 / 4 of 10 | Use a test channel and bot. Post a thread, react, verify acknowledgment in the same thread, and exercise the timeout path. | Test webhook delivery separately. The flow reads reactions inline, so exercise `slack.awaitReaction` as a separate task. |
| HTTP | 4 / 4 of 6 | Use a controlled endpoint. Follow two pages, poll to completion and verify downloaded bytes. | Check GraphQL errors, retryable failures, size limits and valid and invalid signatures on a signed payload. |
| Render Postgres | 4 / 4 of 9 | In a disposable schema, rerun a migration and upsert, query one row and verify that a failing transaction rolls back. | Run the [vector round trip](../packages/tasks-render-postgres/test/vector.live.test.ts) on pgvector. Verify filtered retrieval and deletion. |
| Render Key Value | 5 / 5 of 9 | Use a unique key prefix. Race two lock owners, reject the wrong token and confirm reacquisition after expiry. | Check counter increments, list ordering and deletion. |
| Exa | 3 / 3 of 12 | Start with the [bounded search](../packages/tasks-exa/test/tasks.live.test.ts). Retrieve a result's contents and inspect citations in an answer. | Exercise agent and Webset completion, cancellation and cleanup with a bounded test budget. |
| Gmail | 4 / 4 of 16 | Use a test mailbox with a seeded thread. Read it, label it, draft a reply, and verify the draft stays unsent. | Check direct OAuth and multi-message labels. Use controlled recipients and explicit authorization for sends. |
| Render | 6 / 6 of 16 | In a disposable project, provision a service, resolve the initial deployment, await that ID and inspect diagnostics. | Check scaling, suspension and resumption. Check direct authentication with workspace-scoped credentials. |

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
