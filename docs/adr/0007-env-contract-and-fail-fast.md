# ADR-0007: Each package declares an env contract and fails fast at registration

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

Every package needs vendor credentials from env vars (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`,
`SLACK_WEBHOOK_URL`). If a required var is missing, the natural failure is a 401 buried
inside a chained run 40 minutes into a workflow — expensive, confusing, and far from the
cause. Setup friction is most of the perceived difficulty of adopting the stdlib.

The same declared contract is also what an agent generator reads to scaffold `.env.example`
and `render.yaml` entries — task/env metadata lives in the package
([ADR-0002](0002-namespaced-task-names.md) names + this contract are the discovery surface).

## Decision

**Each package documents a machine-readable env contract** — var name, purpose, where to
get the key, required/optional — and **validates required vars at registration/boot,
failing fast with an actionable message** (what's missing, where to get it) rather than
deferring to a runtime 401. The contract is the single declared source the README, the
example's `.env.example`, and any future scaffold/generator all derive from.

## Consequences

- A misconfigured service fails at startup with instructions, not mid-run — "90% of
  perceived ease".
- Env vars are part of the package's public contract; adding one means updating the
  contract, the README, and the example `.env.example` (see AGENTS.md finish checklist).
- Enables the deploy-time UX the proposal describes (env groups, `sync: false` Blueprint
  prompts) and the generator wiring, without those being built in the POC.

## References

- `proposal.md` — "Secrets & env UX": machine-readable contract, fail fast at
  registration; POC scope = items 1, 2, 5.
- `poc-plan.md` — env contract per pack, validate at registration, no 401s mid-run.
- Each `packages/*/README.md` env section, `examples/issue-triage/.env.example`.
