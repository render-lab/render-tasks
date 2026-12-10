# approval-gate

A demo Render Workflow that turns a Slack reaction into a durable human-in-the-loop
gate, composing one task package:

```
approval.runApproval(input)
  └─ slack.openThread      chained run — posts the request, returns the thread anchor
  └─ slack.awaitReaction   chained run — DURABLY BLOCKS until a human reacts
  └─ slack.postMessage     chained run — announces the outcome
```

The whole workflow lives in one small file, [`src/approval.ts`](src/approval.ts) — the
composition is three `await`s. Every `ctx.run` on a package task is a durable run on its
own instance with that package's retry policy, visible in the dashboard.

## The durable wait, made concrete

SDK 1.0 has no native sleep/await, so `slack.awaitReaction` is a **poll-with-retry**:
it throws while the approve emoji is absent, and its `AWAIT_RETRY` policy re-runs it
(~every 10s for up to ~1h). The run **parks on that step across restarts** — nothing
downstream executes until a person clicks the reaction. That is the human-in-the-loop
gate: no polling loop in your glue code, no external state, just a durable subtask that
resolves when a human acts.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/approval-gate/.env.example examples/approval-gate/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/approval-gate dev
# in another terminal:
render workflows tasks list --local                                    # shows the tasks
render workflows start approval.runApproval --local --input='[{}]'     # config from .env
render workflows start ping --local --input='[]'                       # -> "pong"
```

The run posts the request to `SLACK_CHANNEL` and then parks on `slack.awaitReaction`.
React to the message with :white_check_mark: and the run resolves, posting the outcome
and returning `{ approved, approvers, channel, ts }`.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example)
for the full env contract; the key ones:

| Var               | Default              | Purpose                                                    |
| ----------------- | -------------------- | --------------------------------------------------------- |
| `SLACK_BOT_TOKEN` | — (required)         | Bot token for the Slack Web API (openThread/awaitReaction).|
| `SLACK_CHANNEL`   | — (required)         | Channel id/name to post the approval request into.        |
| `APPROVAL_EMOJI`  | `white_check_mark`   | Emoji (no colons) a human reacts with to approve.         |
| `APPROVAL_TEXT`   | derived from emoji   | The request text posted to open the thread.               |

`SLACK_WEBHOOK_URL` is optional — it drives the outcome `slack.postMessage`; unset, the
outcome prints to the console.

Per-run overrides: `--input='[{"channel":"C0123","text":"Deploy to prod?","emoji":"shipit"}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

- **Tier 1** — [`test/approval.test.ts`](test/approval.test.ts): a hermetic composition test
  wiring the slack impls with a fake Web API port (returns `[]` first, then a reaction). No
  network, no secrets. Runs by default: `pnpm -C examples/approval-gate test`.
- **Tier 2** — [`test/approval.live.test.ts`](test/approval.live.test.ts): posts to a real
  channel and polls for a reaction. Guarded by `describe.skipIf(!RUN_LIVE)`; run with
  `RUN_LIVE=1` and real Slack secrets via `pnpm test:live` at the repo root.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo
root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New >
Workflow**, root directory the repo root (this is a pnpm workspace), build
`pnpm install && pnpm -r build`, start `node examples/approval-gate/dist/main.js`; then a
separate cron job runs `node examples/approval-gate/dist/cron-trigger.js` on a schedule.

## Resume an approval with a flow

`approval.waitForApproval` opens a Slack thread, checks for the configured reaction, and sleeps ten seconds between checks. After 360 sleeps it makes a final check and returns `approved: false` if the reaction is still absent. A flow replay reuses the recorded thread reference and completed reads. A new root run creates a new approval request.

Use Render CLI 2.43 and the workspace SDK. Start the existing dev server, then run:

```sh
render workflows start approval.waitForApproval --local --input='[{"channel":"C0123","text":"Deploy?"}]'
```

For a deployed workflow, use `render workflows flows runs start <workflow-slug>/approval.waitForApproval`. Pass `--idempotency-key` with a stable approval request ID when retrying the same submission. The cron example continues to start the original task.
