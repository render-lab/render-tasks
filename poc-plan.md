# Render Tasks: POC Plan

**Goal:** prove Layer 1 of [proposal.md](proposal.md). Namespaced task packages that a user installs, imports, and composes into a working durable workflow on Render, with much less code than starting from scratch.

**Demo use case:** GitHub issue triage agent. Cron-triggered workflow pulls new issues from a repo, classifies each in parallel with an LLM, applies labels, posts a digest to Slack.

Why this one: exercises every proposal claim (three namespaces composed, parallel chained runs, per-task retry, one-key auth), and it's a workflow every dev watching wants. Alternates considered: deep research loop (stretch demo below), RAG ingestion, changelog digest.

## What gets built

Monorepo (pnpm workspaces), TypeScript only for the POC:

```
render-tasks/
  packages/
    tasks-llm/      # llm.complete, llm.classify, llm.summarize
    tasks-github/   # github.listNewIssues, github.applyLabels
    tasks-slack/    # slack.postMessage
  examples/
    issue-triage/   # the demo workflow service
```

Package rules (from proposal):

- `@renderinc/sdk` as peerDependency, vendor SDKs as regular deps, encapsulated inside task functions.
- Namespaced task names: `llm.classify`, `github.listNewIssues`.
- JSON-serializable DTOs in and out, never SDK objects.
- Export wrapped task + raw impl (`classifyImpl`) per operation.
- Machine-readable env contract per pack (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SLACK_WEBHOOK_URL`): var, purpose, where to get the key. Packs validate at registration and fail fast with instructions, no 401s mid-run. Scaffold emits `.env.example` + `render.yaml` `sync: false` entries from the contracts.
- Vendor-appropriate retry policy baked into each task (LLM: retries with backoff for rate limits).

The demo workflow (`triage.runTriage`):

1. `github.listNewIssues(repo, since)` chained run
2. `Promise.all` over issues: `llm.classify(issue)` parallel chained runs, one instance each
3. `github.applyLabels(issue, labels)` parallel
4. `slack.postMessage('#triage', digest)` where digest comes from `llm.summarize`

Skip `tasks-core`/`invokeRemote` for the POC: single service is enough to prove Layer 1. Cross-service helper comes right after.

## Milestones

1. **Scaffold** monorepo, pnpm workspaces, shared tsconfig, one dummy package proving the peerDep + registration mechanics locally (SDK local dev mode).
2. **tasks-llm** package, the flagship: classify + summarize + complete, retry tuned for rate limits. Unit-testable impls.
3. **tasks-github + tasks-slack**, thin but real.
4. **issue-triage example** deployed as a workflow service on Render (Render-DX workspace), cron-triggered, running against a real repo (render-lab candidate).
5. **Proof pass:** fresh-repo test (install packages, working workflow, time it), kill a mid-flight run to show retry/durability, screenshot the chained-run graph in the dashboard.
6. **Write-up:** README per package + demo script. This becomes the internal pitch material.

Stretch: deep-research example (`llm.plan`, parallel `web.fetch`, `llm.synthesize`) reusing tasks-llm untouched. Two demos from one package is the composability proof in one slide.

## Success criteria

- Fresh repo to deployed working workflow in under 15 minutes, mostly `npm install` and ~40 lines of glue.
- Dashboard shows the parallel chained-run graph.
- A killed/failed run retries per package policy without any user retry code.
- tasks-llm reused across two demos with zero changes (if stretch lands).

## Open items

- Package scope name: `@render/tasks-*` needs the npm org; use `@render-lab/tasks-*` or similar for the POC?
- Which repo does triage run against, and does it write labels for real or dry-run to Slack only?
- ~~LLM provider surface~~ **Decided:** provider-agnostic contract from day one via model-prefixed strings (`anthropic/...`, `openai/...`). Impl is a thin in-package adapter over official SDKs (no LiteLLM: Python-only lib; no Vercel AI SDK: competitor tooling). `LLM_BASE_URL` env override targets any OpenAI-compatible gateway (OpenRouter, LiteLLM Proxy, self-hosted). Agnosticism lives in the task signature, so the impl can change without breaking `llm.*` names.
- SDK local dev ergonomics: verify `render workflows dev` (or equivalent) works with workspace-linked packages.
- Where the eject CLI (`npx @render/tasks add`) fits: post-POC, but the file layout should anticipate it (one task per file).
