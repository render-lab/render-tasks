# merge-train

A demo Render Workflow that runs a GitLab **merge train**: it merges green merge
requests one at a time, each behind a Key Value lock so two triggers never
double-merge, and posts a Slack notice per merge. It composes four task packages:

```
mergeTrain.run(input)
  └─ gitlab.listMergeRequests   chained run — the sweep: every opened MR (cron path)
  └─ kv.lock                    chained run per MR — guard so only one run merges an MR
  └─ gitlab.getMergeRequest     chained run per MR — confirm it's still opened
  └─ gitlab.mergeWhenGreen      chained run per MR — durable wait, then merge once green
  └─ gitlab.comment             chained run per merged MR — note "merged by merge-train"
  └─ slack.postMessage          chained run per merged MR — notify the channel
  └─ kv.unlock                  chained run per MR — release the lock (always, in a finally)
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts).
Every `ctx.run` on a package task is a durable run on its own instance with that
package's retry policy, visible in the dashboard.

**The lock is the point.** Two things can trigger a run at once — the GitLab
webhook (an MR opened/updated) and the cron sweep — so each MR is merged under a
`kv.lock` keyed `mergeTrain:<project>:<iid>` with a unique fencing token. If a
second run can't acquire the lock, it skips that MR instead of double-merging.

**`gitlab.mergeWhenGreen` is a durable wait.** SDK 1.0 has no native await, so
the task "waits" by throwing while the pipeline is pending; the baked-in durable
retry re-runs it until checks resolve. Green → merge. Failing checks → a distinct
error so a human is alerted rather than the MR silently merging or looping.

## Targeting: webhook vs sweep

- **Webhook (single MR).** The [trigger server](src/trigger-server.ts) maps a
  GitLab **Merge Request Hook** with `action` `open` or `update` to
  `mergeTrain.run({ project, mrIid })`. With `mrIid` set, the run targets that one
  MR and lets `mergeWhenGreen`'s pending-throw propagate, so the run itself
  durably re-polls until the MR is green.
- **Cron (sweep).** The [cron trigger](src/cron-trigger.ts) dispatches
  `mergeTrain.run({})`, which lists every opened MR and attempts each. A
  pending/failing MR is recorded (`pending`/`failing`) and the sweep continues
  rather than wedging — the next cron tick is the coarse re-poll.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/merge-train/.env.example examples/merge-train/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/merge-train dev
# in another terminal:
render workflows tasks list --local
render workflows start mergeTrain.run --local \
  --input='[{"project":"acme/app"}]'                         # sweep all opened MRs
render workflows start mergeTrain.run --local \
  --input='[{"project":"acme/app","mrIid":7}]'               # a single MR
render workflows start ping --local --input='[]'             # -> "pong"
```

`GITLAB_TOKEN` is required for the `gitlab.*` steps and `REDIS_URL` for the KV
lock; with no `SLACK_WEBHOOK_URL`, the merge notice prints to the dev-server
console.

## Configuration

Config resolves per-run overrides → environment → defaults. See
[`.env.example`](.env.example) for the full env contract; the key ones:

| Var                     | Default      | Purpose                                                     |
| ----------------------- | ------------ | ----------------------------------------------------------- |
| `GITLAB_TOKEN`          | — (required) | Auth for the `gitlab.*` tasks (read lazily).                |
| `GITLAB_URL`            | gitlab.com   | Override for self-hosted GitLab.                            |
| `GITLAB_WEBHOOK_SECRET` | — (required for the trigger server) | Verifies the GitLab `X-Gitlab-Token`.       |
| `REDIS_URL`             | — (required) | Render Key Value / Redis backing the merge lock.            |
| `SLACK_WEBHOOK_URL`     | — (optional) | Unset => the merge notice prints to console.                |
| `MERGE_PROJECT`         | — (required) | GitLab project path (`group/name`) or numeric id.           |
| `MERGE_MR_IID`          | — (optional) | Target a single MR by iid; omit to sweep all opened MRs.    |
| `MERGE_LABEL`           | — (optional) | Advisory label filter, echoed in the result.                |
| `MERGE_LOCK_TTL`        | `300`        | Merge lock TTL in seconds.                                  |
| `SLACK_CHANNEL`         | `#merges`    | Informational label echoed in the Slack notice.             |

Per-run overrides: `--input='[{"project":"acme/app","mrIid":7,"lockTtlSeconds":600}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/merge-train test        # Tier 1: composition test, fakes, no network
pnpm -C examples/merge-train test:live   # Tier 2: real GitLab + KV + Slack (needs RUN_LIVE=1 + secrets)
```

`test/merge-train.test.ts` wires the package impls (`lockImpl` → `getMergeRequestImpl`
→ `mergeWhenGreenImpl` → `commentImpl` → `postMessageImpl` → `unlockImpl`) with fake
ports and asserts: the lock is acquired, a green MR is merged (`mergeMr` called) and
its web URL reaches the Slack payload; a skipped path when the lock is held
elsewhere; and that `mergeWhenGreen` throws (durable re-poll) while checks are
pending without merging. `test/merge-train.live.test.ts` is skipped unless
`RUN_LIVE=1`; it performs a **real merge** — point it at a scratch project/MR.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See
the repo root [README](../../README.md#deploy-runbook) for the full runbook. In
short: **New > Workflow**, root directory the repo root (this is a pnpm
workspace), build `pnpm install && pnpm -r build`, start
`node examples/merge-train/dist/main.js`. Then deploy two trigger services that
carry only dispatch credentials (`WORKFLOW_SLUG` + `RENDER_API_KEY`): a **web
service** running `node examples/merge-train/dist/trigger-server.js` for the
GitLab webhook (`POST /webhooks/gitlab`, set `GITLAB_WEBHOOK_SECRET`), and a
**cron job** running `node examples/merge-train/dist/cron-trigger.js` for the
periodic sweep (set `MERGE_PROJECT`).
