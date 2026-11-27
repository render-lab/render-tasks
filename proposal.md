# Render Tasks: the workflow stdlib

**Status:** design document for the proof of concept in this repo
**Date:** July 7, 2026 (updated November 27, 2026)
**GitHub:** [github.com/render-lab/render-tasks](https://github.com/render-lab/render-tasks)

## One-liner

Render Tasks is a stdlib for Render Workflows: ready-made, versioned tasks with stable names that any workflow can import and call, plus an agent generator that composes them into new workflows. In one sentence: you assemble a workflow instead of writing one, and the value compounds as tasks build on each other.

## Problem

Workflows (public beta) gives users durable primitives, but every user starts from zero. Common patterns like Stripe dunning, webhook fan-out, data pipeline steps, and LLM agent loops get rebuilt in every repo. There's no way to share a task, no stable names to build against, and no story for "I want this workflow to call that one."

Integration platforms solve this with a connector catalog: a reusable, named building block per vendor. In Workflows that building block is a task with a stable name, and unlike a hosted connector it is code you own and can extend.

## The idea

### Official task packs

- Publish npm/PyPI packages exporting decorated tasks with namespaced names: `@render-lab/tasks-stripe`, `@render-lab/tasks-slack` (and `render-lab-tasks-*` on PyPI).
- Packages rather than vendored files, because packages come with versioning, lockfiles, and types, and vendored copies drift out of date.
- Naming convention: `namespace.task_name` (e.g. `stripe.retry_failed_charges`), with the `render/*` namespace reserved for first-party tasks.
- The user flow is `npm install @render-lab/tasks-stripe`, import, call from their own workflow. Adding a new file and calling it from another workflow works the same way, since there's no new concept beyond plain code.

The full candidate backlog (every pack with kind, priority, providers, and the demo it unlocks) lives in the catalog:

[Task Pack Catalog](catalog.md)

### Agent generation

- The user describes their workflow and the agent composes imports from the task library, then scaffolds the glue code, triggers (webhook/cron), and env var stubs.
- This works with any coding agent that can read source: it composes from installed task packs instead of scaffolding raw SDK code.
- No pack manifest. The skill reads what already exists: the catalog, each pack's exported tasks and types, and its env contract (the README plus `.env.example`), then writes the glue task and emits `render.yaml` and `.env.example` stubs. Agents read source, so Claude, Cursor, and similar tools can compose from the library without anything Render-specific, and there's no metadata format to keep in sync.

## Worked example: GitHub issue triage (the working POC)

Grounded in the actual SDK (`@renderinc/sdk` 1.x, a peer dependency of every pack): `task({ name }, fn)`, dispatching a task with `ctx.run(task, args)` chains a durable run on its own instance, and registration is a side effect of import. This is not hypothetical: it's the [issue-triage demo](https://github.com/render-lab/render-tasks/tree/main/examples/issue-triage) running in the render-tasks repo today, composing three shipped packs (`tasks-github`, `tasks-llm`, `tasks-slack`).

### Inside `@render-lab/tasks-github`

```ts
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { IssueDTO, ListNewIssuesInput } from "./types.js";

/** Raw implementation of github.listNewIssues. */
export async function listNewIssuesImpl(
  ctx: TaskContext,
  input: ListNewIssuesInput,
  deps: GitHubDeps = defaultDeps,
): Promise<IssueDTO[]> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.listIssues(owner, repo, input.sinceISO, input.limit ?? 50);
}

/** github.listNewIssues — open issues in a repo, newest first. */
export const listNewIssues = task(
  { name: "github.listNewIssues", retry: GITHUB_RETRY },
  listNewIssuesImpl,
);
```

Vendor-appropriate retry ships with the task (`GITHUB_RETRY`), JSON-serializable DTOs in and out, and the raw `listNewIssuesImpl` is exported alongside the wrapped task (the wrap / reuse-impl / eject contract). `@render-lab/tasks-llm` and `@render-lab/tasks-slack` are the same shape: `llm.classify` / `llm.summarize` reading `ANTHROPIC_API_KEY`, `slack.postMessage` reading `SLACK_WEBHOOK_URL`.

### The user's workflow, composing them

```ts
// examples/issue-triage/src/triage.ts (condensed; the file is ~120 lines, six of them ctx.run)
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { classify, summarize } from "@render-lab/tasks-llm";
import { listNewIssues, applyLabels } from "@render-lab/tasks-github";
import { postMessage } from "@render-lab/tasks-slack";

export const runTriage = task(
  { name: "triage.runTriage" },
  async function runTriage(ctx: TaskContext, input: TriageInput = {}) {
    const cfg = loadConfig(input);

    // 1) Chained run: pull open issues from GitHub.
    const issues = await ctx.run(listNewIssues, { repo: cfg.repo, sinceISO: cfg.sinceISO, limit: cfg.maxIssues });

    // 2) Fan-out: classify every issue in parallel — one chained run each.
    const classifications = await Promise.all(
      issues.map((issue) =>
        ctx.run(classify, { text: `${issue.title}\n\n${issue.body}`, labels: cfg.labels, maxLabels: cfg.maxLabelsPerIssue }),
      ),
    );
    const perIssue = issues.map((issue, i) => ({ number: issue.number, title: issue.title, labels: classifications[i]!.labels }));

    // 3) Apply labels in parallel — unless this is a dry run (the default).
    if (!cfg.dryRun) {
      await Promise.all(
        perIssue
          .filter((it) => it.labels.length > 0)
          .map((it) => ctx.run(applyLabels, { repo: cfg.repo, issueNumber: it.number, labels: it.labels })),
      );
    }

    // 4) Summarize the triage into a digest, then post it to Slack.
    const { summary } = await ctx.run(summarize, {
      text: perIssue.map((it) => `#${it.number} ${it.title} -> [${it.labels.join(", ")}]`).join("\n"),
      instructions: `Write a short triage digest for ${cfg.repo}. Group by theme and call out anything urgent.`,
    });
    await ctx.run(postMessage, { text: `Issue triage - ${cfg.repo}`, markdown: summary, channel: cfg.slackChannel });

    return { repo: cfg.repo, issuesProcessed: issues.length, perIssue };
  },
);
```

`main.ts` imports the file; registration is a side effect. Triggers are separate small services (`@render-lab/triggers`): a web service catches the GitHub webhook, and a cron job dispatches `triage.runTriage` on a schedule via the Render API. With `DRY_RUN=true` (the default) it classifies issues and prints the digest without writing anything back to GitHub.

### What the exercise proves

1. This works today with zero platform changes. Dot-namespaced names are just strings, unique per workflow service, so the packs amount to "npm install + import".
2. `@renderinc/sdk` has to be a peerDependency of every task pack. Two SDK copies means tasks registering against different runtimes, and that breaks silently. Vendor SDKs like `stripe` can stay regular deps since they're fully encapsulated inside task functions.
3. This is the main benefit: each vendor call is a separate durable run with a retry policy tuned by whoever wrote the pack, which a plain npm helper library can't offer. The `Promise.all` fan-out means one durable run per issue, each with its own retry and dashboard lineage.
4. Env var names are part of the pack contract (`GITHUB_TOKEN`, `ANTHROPIC_API_KEY`, `SLACK_WEBHOOK_URL`) and need a documented convention per pack.
5. On granularity: every chained run spins up its own instance, so packs should expose coarse tasks per vendor operation rather than micro-tasks.

## Secrets & env UX

Every pack needs vendor credentials via env vars. This has to be as close to zero-friction as possible, and most of it can be built on platform features that already exist.

1. A documented env contract per pack. Each pack's README and `.env.example` declare var name, purpose, where to get the key (`GITHUB_TOKEN: repo scope, github.com/settings/tokens`), and whether it's required or optional. Everything below builds on this. No separate manifest: agents discover the library by reading the source, the types, and the README.
2. Fail close to the task that needs the key, not at import. Credentials are read lazily at first use, so pulling in a package for one task never requires another task's secret ([ADR-0007](docs/adr/0007-env-contract-and-fail-fast.md)). A missing var surfaces right where it's needed: `tasks-llm` errors on the first LLM call, `tasks-github` reads public repos unauthenticated, `tasks-slack` degrades to console. Keeping a one-task import from demanding an unrelated pack's credentials is most of what makes setup feel easy.
3. Env groups for shared keys. One `task-packs` env group, keys set once, linked to every workflow service, so the many-small-workflows architecture costs nothing extra per service. This is a docs pattern using an existing feature.
4. Blueprint prompts at deploy. `render.yaml` `envVars` with `sync: false` makes the dashboard prompt for exactly the needed keys at deploy time, so the Deploy to Render button flow becomes click, paste three keys, running. Also an existing feature.
5. The generator wires it all. Because packs declare contracts, the scaffold/agent emits the `render.yaml` entries and a `.env.example` computed from the imports, and the user never has to read a setup doc.

POC scope: items 1, 2, 5. Items 3 and 4 are documentation patterns.

## Extending and overriding pack tasks

Three mechanisms, in order of depth. The pack contract that enables them: export the wrapped task and the raw impl function, plus an eject path.

### 1. Wrap (add logic around)

Composition is the default extension point. The user's own task chains the pack task plus their logic:

```ts
import { retryCharge } from '@render-lab/tasks-stripe'

export const retryWithGrace = task(
  { name: 'acme.retryWithGrace' },
  async function retryWithGrace(ctx: TaskContext, invoiceId: string) {
    if (await isVIP(invoiceId)) await extendGracePeriod(invoiceId)  // plain fn, inline
    const result = await ctx.run(retryCharge, invoiceId)            // pack task, chained run
    await recordOutcome(invoiceId, result)
    return result
  }
)
```

This keeps pack upgrades intact and covers most cases.

### 2. Reuse the impl (change logic inside)

Packs export the raw function alongside the wrapped task:

```ts
// inside @render-lab/tasks-stripe
async function retryChargeImpl(invoiceId: string) { /* actual logic */ }
export const retryCharge = task({ name: 'stripe.retryCharge', retry: {...} }, retryChargeImpl)
export { retryChargeImpl } // plain function, no task wrapper
```

The user builds their own task around the impl with their name, their retry policy, and their modifications. This also solves config overrides (retry, instance type) without needing factories.

### 3. Eject (own it fully)

The shadcn model: a command like `npx @render-lab/tasks add stripe.retryCharge` (not built) copies the source into the repo. The user renames it, owns it, and loses upgrades. Since tasks are small decorated functions, ejecting is realistic here in a way it wouldn't be for a large SDK. It's also the most agent-friendly path, because the source sits in the repo for the agent to modify.

One hard convention: rename on override. Registering a user task under a pack name like `stripe.retryCharge` is a collision, and even if it worked it would silently change behavior for every caller. Overrides always get a new name.

## Status

This repository is the proof of concept: 51 TypeScript packs on npm under `@render-lab/*`,
Python ports on PyPI under `render-lab-*`, and runnable examples in `examples/`. Everything is
experimental and versioned `0.x`, so pin exact pack versions. Design decisions are recorded in
[`docs/adr/`](docs/adr/).
