# ADR-0007: Each package declares an env contract; credentials are read lazily at first use

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

Every package needs vendor credentials from env vars (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`,
`SLACK_WEBHOOK_URL`). Two forces pull in opposite directions:

- A missing var should not surface as a 401 buried inside a chained run 40 minutes into a
  workflow — that's expensive and far from the cause.
- But a task package is **shared**: a service may import `tasks-llm` only to call
  `llm.summarize` and never touch a task that needs a different key. Validating every
  declared var at import/registration would make importing a package require secrets for
  tasks you never run.

The declared contract is also the discovery surface an agent generator reads to scaffold
`.env.example` and deploy-time env entries (with [ADR-0002](0002-namespaced-task-names.md)
names).

## Decision

**Each package declares a documented env contract in its README** — var name, purpose,
where to get the key, required vs optional — and the example's `.env.example` derives from
it. That declared contract is the single source the README, `.env.example`, and any future
scaffold/generator share.

**Credentials are read lazily at first use — not validated at import or registration.**
Behavior is scoped so a missing var fails close to where it matters:

- `tasks-llm` constructs the vendor client on the first `chat()` call, so a missing key
  surfaces as the SDK's authentication error on that task's first run, not far downstream.
- `tasks-github` reads unauthenticated (a `GITHUB_TOKEN` is only required for writes and
  higher rate limits), so reads work with no setup.
- `tasks-slack` degrades to console when `SLACK_WEBHOOK_URL` is unset, so the demo runs with
  no secret.
- The demo's `loadConfig` throws an actionable error for a missing `TRIAGE_REPO` on the run
  that needs it.

Strict fail-at-registration validation (assert every var when the package loads) is
**deliberately not done** — it would couple importing a package to secrets for tasks you
never call.

## Consequences

- Importing a package never requires unrelated secrets; you only need credentials for the
  tasks you actually run.
- Failures land close to the cause (first run of the task that needs the var) rather than as
  a distant 401, without a global import-time gate.
- The declared contract still enables the deploy-time env UX and generator wiring the
  proposal describes (env groups, `sync: false` prompts) — those read the contract, not
  runtime validation.
- **Tradeoff:** there is no single up-front "you're missing X, Y, Z" check. A future
  generator or a deploy preflight could synthesize one from the declared contract without
  changing task code.

## References

- `proposal.md` — env var names as part of the package contract; "Secrets & env UX".
- `poc-plan.md` — "Documented env contract per package".
- Each `packages/*/README.md` env section; `examples/issue-triage/.env.example`; the lazy
  client construction in `packages/tasks-llm/src/chat.ts` and `packages/tasks-github/src/client.ts`.
