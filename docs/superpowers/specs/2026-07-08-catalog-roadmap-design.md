# Catalog Roadmap — Design Spec

**Date:** 2026-07-08
**Status:** Approved (brainstorming) → ready for Phase 1 implementation plan
**Source of truth for *what/why*:** [`catalog.md`](../../../catalog.md), [`proposal.md`](../../../proposal.md), [`AGENTS.md`](../../../AGENTS.md)

This spec sequences the whole [`catalog.md`](../../../catalog.md) into build phases, designs four new
example workflows, and defines a two-tier test strategy for combining packages. It is a
**roadmap**, not an implementation plan: only **Phase 1** is handed to `writing-plans` next.

---

## 1. Deliverable

Four parts:

1. **Package phasing** — every candidate package (P1→P3) placed in a build phase, each phase
   gated on what it unlocks (a sink, a demo, a shared harness).
2. **Four new examples** — dunning, error→Linear, durable agent, human-approval gate — each
   built to the shape of the two shipped examples.
3. **Two-tier test strategy** — always-on composition tests (fakes) + opt-in live integration
   (secrets, skipped in CI).
4. **New ADRs** the above forces.

This document lives under `docs/superpowers/specs/`. The catalog's existing "Recommended build
order" section remains the human-facing backlog; this spec is the sequenced plan that extends it.

---

## 2. Package phasing

Each package still follows the hard rules in [`AGENTS.md`](../../../AGENTS.md#the-package-contract-hard-rules)
(peer-dep SDK, namespaced names, JSON DTOs, wrapped task + raw `*Impl`, baked-in retry, documented
env contract). Phasing is about **order**, not shape.

### Phase 0 — Shipped
`tasks-llm`, `tasks-github`, `tasks-slack`, `tasks-notion`, `tasks-scrape`, `triggers`
+ examples `issue-triage`, `deep-research`.

### Phase 1 — Complete the dev-tools core + canonical demos
- **`tasks-linear`** (brand, P1) — `createIssue/moveIssue/commentOnIssue/listCycleIssues/linkPR`.
- **`tasks-stripe`** (brand, P1) — `getFailedInvoice/retryCharge/dunningStep/refund`.
- **Extend `tasks-github`** (P1) — `openPR/reviewPR/mergeWhenGreen/dispatchWorkflow/searchCode`.
- **Extend `tasks-slack`** (P1) — `openThread/updateMessage/awaitReaction/uploadFile`
  (`awaitReaction` is the durable human-approval primitive).
- **Test harness** — stand up the composition test tier + live-tier scaffolding (see §4).

Unlocks examples: **dunning**, **error-to-linear**, **approval-gate**.

### Phase 2 — The moat + escape hatches
- **`tasks-agent`** (cap, flagship P2) — `plan/step/loop/reflect`, durable ReAct loop. Depends on
  a sink; Notion (Phase 0) satisfies it. Scope tightly: loop control + tool-calling + state only.
- **`tasks-http`** (cap, P1) — `request/poll/webhookVerify`; universal REST escape hatch.
- **`tasks-email`** (cap, P1) — `send/template/awaitReply`; second durable human-loop primitive.

Unlocks example: **durable-agent**.

### Phase 3 — Breadth (P2)
- Data/infra: `tasks-postgres`, `tasks-storage`, `tasks-keyvalue`, `tasks-queue`.
- Agent/AI: `tasks-rag`, `tasks-vectordb`, `tasks-mcp`, `tasks-eval`.
- Brand dev-tools: `tasks-sentry`, `tasks-pagerduty`, `tasks-discord`, `tasks-jira`.
- Comms/analytics/devops: `tasks-sms`, `tasks-analytics`, `tasks-render`.

### Phase 4 — Wishlist (P3, on demand)
The exotic shelf from `catalog.md` §1–8 (e.g. `tasks-gitlab`, `tasks-figma`, `tasks-browser`,
`tasks-vision`, `tasks-pdf`, `tasks-git`, `tasks-onchain`, the remaining CRM/commerce/cloud packs).
Built only when a concrete demand or demo justifies it.

---

## 3. Four new examples

Each mirrors the shipped example layout: `src/main.ts`, `src/config.ts`, one workflow file,
`src/cron-trigger.ts`, `README.md`, `.env.example` (derived from the composed packages' env
contracts). Examples compose packages; they never define tasks of their own beyond thin glue.

| Example | Packages composed | Flow | Proves |
| --- | --- | --- | --- |
| `dunning` | `tasks-stripe` + `tasks-slack` | `getFailedInvoice → retryCharge (durable backoff) → dunningStep → slack.postMessage` | The canonical durable-retry story (proposal's worked example). |
| `error-to-linear` | `tasks-llm` + `tasks-linear` + `tasks-slack` | `classify → linear.createIssue → slack.postMessage` | Third demo reusing `tasks-llm` untouched. |
| `durable-agent` | `tasks-agent` + `tasks-llm` + `tasks-notion` | `agent.loop` ReAct that survives a mid-loop restart, writes results to Notion | The moat: an agent that resumes where it crashed. |
| `approval-gate` | `tasks-slack` (`awaitReaction`) — or `tasks-email` (`awaitReply`) | workflow pauses durably on human input before proceeding | Durable human-in-the-loop. |

Sequencing: dunning / error-to-linear / approval-gate land with **Phase 1**; durable-agent with
**Phase 2** (after `tasks-agent`).

---

## 4. Two-tier test strategy

The current contract (AGENTS.md: *"Tests need no secrets… no network"*) stays the default. We add a
clearly separated opt-in tier.

### Tier 1 — Composition tests (always-on, CI)
- Live in each **example** package's `test/` dir.
- Assemble the real task **impls** across packages and inject fakes at the vendor boundary using
  the existing `deps` seam ([ADR-0004](../../../docs/adr/0004-export-wrapped-task-and-raw-impl.md)).
- Assert data flows package→package (e.g. a `github.listNewIssues` DTO feeds `llm.classify` feeds
  `slack.postMessage`), with **no network, no secrets**.
- Plus a cross-cutting **seam check**: every DTO crossing a task boundary is JSON-serializable, and
  combining packages produces no namespaced-name collisions.

### Tier 2 — Live integration (opt-in, not in default CI)
- A separate suite (e.g. `*.live.test.ts` or a `test:live` script) gated on env flags / real
  secrets; **skipped by default**, run pre-release as a smoke check.
- Never required for `pnpm -r test` to pass.

### Fakes: start per-example
Fakes are defined per-example (co-located with the composition tests). Promote to a shared
`packages/testkit` **only if** duplication across examples becomes real (YAGNI). Recorded as
ADR-0011 so the deferral is deliberate.

---

## 5. New ADRs

- **ADR-0010 — Two-tier testing.** Extends the "tests need no secrets / no network" rule to permit
  an opt-in live-integration tier that is skipped by default and never gates `pnpm -r test`.
- **ADR-0011 — Composition tests live in the example package.** Cross-package tests and their fakes
  are co-located with the example that composes them; a shared `testkit` is deferred until
  duplication justifies it.

Per-package architectural ADRs (notably the `tasks-agent` durable-loop shape) are written when those
packages are built, per the existing ADR guidance.

---

## 6. Handoff to Phase 1

`writing-plans` will turn **Phase 1 only** into an implementation plan:

1. `tasks-linear` (new brand package, template: `tasks-slack` thin shape).
2. `tasks-stripe` (new brand package).
3. `tasks-github` + `tasks-slack` P1 task extensions (including `slack.awaitReaction`).
4. ADR-0010 + ADR-0011.
5. Composition test tier + live-tier scaffolding.
6. Examples: `dunning`, `error-to-linear`, `approval-gate`.

Phases 2–4 get their own spec → plan cycles when their gates are met.
