# First ten packs to verify

December 14, 2026. The first ten packs expose 132 tasks per language.
Of those, 39 operations have passed in both languages. TypeScript has 41
live records, including 21 hosted checks. Python has 39 live records,
including 18 hosted checks. See [issue triage](verification-tracker.md#issue-triage-checks-on-december-14-2026),
[infrastructure](verification-tracker.md#infrastructure-checks-on-december-14-2026)
and [research and inbox](verification-tracker.md#research-and-inbox-checks-on-december-14-2026)
for individual run references.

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
| LLM | 4 / 3 of 13 | With a provider key, classify and summarize one public issue, then use `extractStrict` and validate its schema. | Check usage accounting, malformed output and rate limits. Cover provider variants separately. |
| GitHub | 3 / 3 of 26 | Read a public issue and repository. Apply a label to a disposable issue and read it back. | Check pagination and permissions. Use a disposable repo for branch, pull request and cleanup operations. |
| Notion | 4 / 3 of 15 | Share a test data source with an integration. Upsert the same key twice, confirm one page, then read blocks and comments. | Check direct authentication, block IDs, comments, pagination and archiving. |
| Slack | 4 / 4 of 10 | Use a test channel and bot. Post a thread, react, verify acknowledgment in the same thread, and exercise the timeout path. | Test webhook delivery separately. The flow reads reactions inline, so exercise `slack.awaitReaction` as a separate task. |
| HTTP | 4 / 4 of 6 | Use a controlled endpoint. Follow two pages, poll to completion and verify downloaded bytes. | Check GraphQL errors, retryable failures, size limits and valid and invalid signatures on a signed payload. |
| Render Postgres | 4 / 4 of 9 | In a disposable schema, rerun a migration and upsert, query one row and verify that a failing transaction rolls back. | Run the [vector round trip](../packages/tasks-render-postgres/test/vector.live.test.ts) on pgvector. Verify filtered retrieval and deletion. |
| Render Key Value | 5 / 5 of 9 | Use a unique key prefix. Race two lock owners, reject the wrong token and confirm reacquisition after expiry. | Check counter increments, list ordering and deletion. |
| Exa | 3 / 3 of 12 | Start with the [bounded search](../packages/tasks-exa/test/tasks.live.test.ts). Retrieve a result's contents and inspect citations in an answer. | Exercise agent and Webset completion, cancellation and cleanup with a bounded test budget. |
| Gmail | 4 / 4 of 16 | Use a test mailbox with a seeded thread. Read it, label it, draft a reply, and verify the draft stays unsent. | Check direct OAuth and multi-message labels. Use controlled recipients and explicit authorization for sends. |
| Render | 6 / 6 of 16 | In a disposable project, provision a service, resolve the initial deployment, await that ID and inspect diagnostics. | Check scaling, suspension and resumption. Run provisioning from a hosted runner with scoped credentials. |

## How to interpret the baseline

Both languages have hosted issue reads and LLM classification, summarization
and strict extraction. Label writes and four Slack operations passed locally.
The hosted approval flow still uses simulated Slack responses. TypeScript also
has historical checks for LLM completion and a Notion page upsert.

Wave 2 covered HTTP, Postgres and Key Value on Render. The local CLI ran
the six Render operations against real resources. Fresh installs of the
published fixes passed native service provisioning and binary download checks.

Wave 3 exercised Exa directly in both languages, hosted in TypeScript and
local in Python. Notion and Gmail ran locally with connector transports.
Next, check direct authentication and hosted execution for those two packs,
Slack bot delivery, and the Python Exa tasks on Render. The Notion block
check verified text and count. The Gmail test used a single-message thread.
No email was sent.

For services with existing application traffic, recover a successful run only
when the implementation, exercised path and real effect can be established.
A scheduled invocation or a matching task name alone cannot establish that.

A guide can document a checked path while other operations remain unverified.
Reserve the full pack label for real hosted checks of every registered task in
that language. For local computations such as signature checks, exercise the
actual implementation with a real signed input on Render.
