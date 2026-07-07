# Demo script — Render Tasks

A ~15-minute walkthrough that proves Layer 1 of [proposal.md](proposal.md): install task packages, compose them into a durable workflow, run it. The story is **"assemble a workflow," not "write one."**

## Setup (once, before the demo)

- Node 18+, pnpm 10+, Render CLI 2.11+ (`render --version`).
- `pnpm install && pnpm -r build`
- `cp examples/issue-triage/.env.example examples/issue-triage/.env`, then set `ANTHROPIC_API_KEY` and `TRIAGE_REPO=<a repo with a few open issues>`. Leave `DRY_RUN=true` and `SLACK_WEBHOOK_URL` unset for the first pass.

---

## Act 1 — The packages already exist (2 min)

> "Every Workflows user rebuilds LLM calls, GitHub auth, retry tuning, serialization. What if they didn't?"

- Show the three packages: `packages/tasks-llm`, `tasks-github`, `tasks-slack`. Each is a handful of small files — one task per file, a `README`, a documented env contract.
- Open [`examples/issue-triage/src/triage.ts`](examples/issue-triage/src/triage.ts). The whole issue-triage agent is one small file — the composition is just these `await`s:

  ```ts
  const issues = await listNewIssues({ repo, limit });
  const results = await Promise.all(issues.map((i) => classify({ ... })));
  if (!dryRun) await Promise.all(labeled.map((i) => applyLabels({ ... })));
  const { summary } = await summarize({ text: digest });
  await postMessage({ text: summary });
  ```

> "Three namespaces, imported and composed. No SDK setup, no retry code, no serialization."

## Act 2 — It runs, and it's all durable (5 min)

```bash
render workflows dev -- pnpm -C examples/issue-triage dev
```

In a second terminal:

```bash
render workflows tasks list --local
```

> "Eight tasks are registered — from three separate packages plus the demo — in one runtime. That only works because `@renderinc/sdk` is a peer dependency, so there's a single shared task registry."

```bash
render workflows start ping --local --input='[]'                 # -> "pong"
render workflows start triage.runTriage --local --input='[{}]'   # the real thing
```

> "Dry-run and no Slack webhook, so it classifies every issue and prints the digest to the console without touching GitHub or Slack. Flip `DRY_RUN=false` and add a webhook and it's live — same code."

Show the dev-server console: each `classify` is its own run; the digest is the `summarize` output.

## Act 3 — Durability & composability, in the dashboard (5 min)

Deploy once (Dashboard → **New > Workflow**, root `examples/issue-triage`; see the [deploy runbook](README.md#deploy-runbook)), then trigger a run.

- **Composability graph:** open the run — the parallel `llm.classify` subtasks fan out from `triage.runTriage` as chained runs, each on its own instance.
- **Durability, no retry code:** point `SLACK_WEBHOOK_URL` at a bad URL (or `render workflows tasks runs cancel <id>` mid-flight). The task retries on its package's own policy (Slack: 4 tries, ~1→8s backoff). The workflow author wrote zero retry logic.

> "You can't get per-task durable retries and dashboard lineage from a plain npm helper. That's the moat."

## The ask (3 min)

- **Layer 1 (this):** official task packages — shippable now. Each package = a docs page + a blog post + an example repo.
- **Layer 2:** an agent generator — "describe your workflow," it composes imports + triggers + env stubs. This repo's one-task-per-file layout is already agent-friendly.
- **Layer 3:** make cross-service calls as good as local chaining (typed stubs, tracked lineage). `invokeRemote` papers over it short-term and doubles as the demand signal.

Stretch proof (if built): a deep-research demo reuses `@render-lab/tasks-llm` untouched — two demos from one package, the composability claim on one slide.

---

### Fallbacks if something's offline

- **No LLM key:** run `github.listNewIssues` and `slack.postMessage` directly — both work with no secrets (Slack falls back to console); `ping` proves the runtime.
- **Rate-limited GitHub:** set `TRIAGE_REPO` to a small/quiet repo, or lower `TRIAGE_MAX_ISSUES`.
