# ADR-0008: Scope the POC to Layer 1, TypeScript, and a single service

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

The full proposal has three layers: (1) official task packages, (2) an agent generator
that composes them, (3) first-class cross-service ergonomics. It also raises TS-vs-Python
and a `tasks-core`/`invokeRemote` helper for cross-workflow calls. Trying to prove all of
it at once would blur the demo and stall on platform questions that aren't blockers.

The goal of this repo is narrow: **prove Layer 1** — that namespaced task packages install,
compose, and run durably with far less code than from scratch.

## Decision

**This POC is Layer 1 only, TypeScript only, single-service.** Specifically:

- **Layer 1 only.** The agent generator (Layer 2) and first-class cross-service chaining
  (Layer 3) are out of scope, though the one-task-per-file layout and declared env
  contracts are chosen to *anticipate* them.
- **`tasks-core` / `invokeRemote` deferred.** A single workflow service composing three
  packages is enough to prove composition; cross-service calls (which already work via the
  API, just clunkily) come right after.
- **TypeScript only.** Python day-one is deferred; the contract is language-agnostic in
  principle but proven in TS first.
- **Deploy is manual from the Dashboard.** Blueprints (`render.yaml`) don't support
  Workflows yet and Workflows have no built-in scheduler, so scheduling uses a separate
  cron job. This is a platform limitation to revisit, not a design choice.

## Consequences

- A tight, demoable scope: one monorepo, three packages, one example, ~40 lines of glue.
- Deliberate deferral, not omission — the file layout and metadata are forward-compatible
  with Layers 2–3, so those build on this rather than replacing it.
- Anything tempting from Layers 2–3 (a generator, cross-service stubs) is explicitly out
  of scope for this repo; propose it against the proposal, not as POC creep.

## References

- `proposal.md` — "The idea, in layers"; Layer 3 "later, not a blocker".
- `poc-plan.md` — "prove Layer 1"; "Skip `tasks-core`/`invokeRemote` for the POC".
- `README.md` — "Notes": TypeScript-only, `tasks-core`/`invokeRemote` out of scope; deploy
  runbook (Blueprints don't support Workflows yet).
