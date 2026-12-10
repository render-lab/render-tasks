# design-review

A demo Render Workflow that turns a Figma file into a critique — pulling the file's structure and open comments, asking an LLM to review it, optionally writing the critique back as a Figma comment, and posting a digest to Slack. It composes three task packages:

```
design.review(input)
  └─ figma.getFile        chained run — file metadata (name, version)
  └─ figma.getComponents  chained run — published components (fanned out)
  └─ figma.getStyles      chained run — published styles (fanned out)
  └─ figma.listComments   chained run — comment threads (open ones kept)
  └─ figma.getVersions    chained run — saved version history
  └─ llm.complete         chained run — free-form design critique of the assembled context
  └─ figma.postComment    chained run — (only if postBack) write the critique back into the file
  └─ slack.postMessage    chained run — post the digest to Slack
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts) — a five-way fan-out over the file's structure, one `llm.complete` critique, an optional write-back, and one Slack digest. Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard.

**Reuse, proven.** `@render-lab/tasks-llm` is imported and used here **unchanged** — `llm.complete` is handed a design-review system prompt over a compact text context and returns a critique. No LLM glue lives in this example. That is the point of the stdlib: assemble, don't rewrite.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/design-review/.env.example examples/design-review/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/design-review dev
# in another terminal:
render workflows tasks list --local
render workflows start design.review --local \
  --input='[{"fileKey":"abc123XYZ"}]'
render workflows start ping --local --input='[]'   # -> "pong"
```

With no `SLACK_WEBHOOK_URL`, the digest prints to the dev-server console; `FIGMA_TOKEN` and `ANTHROPIC_API_KEY` (or the `LLM_*` gateway) are required for their respective steps.

## Write-back is opt-in

By default a review is **read-only**: it pulls, critiques, and digests, but does not touch the file. Set `postBack` (per run, or `DESIGN_POST_BACK=1`) to also write the critique back into the file as a **real** Figma comment via `figma.postComment` — point it at a scratch file you own.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var                 | Default      | Purpose                                                   |
| ------------------- | ------------ | --------------------------------------------------------- |
| `FIGMA_TOKEN`       | — (required) | Auth for the `figma.*` tasks (read lazily).               |
| `ANTHROPIC_API_KEY` | — (required) | Auth for `llm.complete` (or use the `LLM_*` gateway).     |
| `SLACK_WEBHOOK_URL` | — (optional) | Unset => the digest prints to console.                    |
| `DESIGN_FILE_KEY`   | — (required) | Figma file key to review.                                 |
| `DESIGN_POST_BACK`  | `false`      | `1`/`true` => write the critique back as a Figma comment. |
| `LLM_MODEL`         | `anthropic/claude-opus-4-8` | Provider-prefixed model id.                |
| `SLACK_CHANNEL`     | `#design`    | Informational label echoed in the digest.                 |

Per-run overrides: `--input='[{"fileKey":"abc123XYZ","postBack":true,"model":"anthropic/claude-opus-4-8"}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/design-review test        # Tier 1: composition test, fakes, no network
pnpm -C examples/design-review test:live   # Tier 2: real Figma + LLM (needs RUN_LIVE=1 + secrets)
```

`test/design-review.test.ts` wires the package impls (`getFileImpl` / `getComponentsImpl` / `getStylesImpl` / `listCommentsImpl` / `getVersionsImpl` → `completeImpl` → `postCommentImpl` → `postMessageImpl`) with fake ports and asserts the flow: a file with an open comment is critiqued, the critique is written back, and the file name + critique reach the Slack digest. `test/design-review.live.test.ts` is skipped unless `RUN_LIVE=1`; with `postBack` it writes a **real** Figma comment, so point `DESIGN_FILE_KEY` at a scratch file.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/design-review/dist/main.js`; then a separate cron job runs `node examples/design-review/dist/cron-trigger.js` on a schedule (set `DESIGN_FILE_KEY` for a self-contained cron demo, or dispatch with per-run input).
