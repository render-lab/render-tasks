# ADR-0003: Only JSON-serializable DTOs cross a task boundary

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

Each task call is a **separate durable run on its own instance**. Arguments and return
values are serialized, persisted for replay, and shipped between instances — they must
survive a round trip through JSON. A vendor SDK object (an Octokit response, a
`Stripe.Invoice`, an Anthropic message) carries methods, class identity, and non-JSON
fields that do not survive that trip and couple every caller to the vendor's type.

Separately, every chained run spins its own instance, so task granularity matters:
micro-tasks per SDK field would explode instance count.

## Decision

**Tasks accept and return plain JSON-serializable DTOs, never vendor SDK objects.** The
impl calls the vendor SDK internally and maps the result to a plain object before
returning (e.g. `listNewIssues` returns `IssueDTO[]`, not Octokit issues). DTO types live
in each package's `types.ts`. Tasks are **coarse — one per vendor operation**, not one per
field, to keep instance count and serialization sane.

## Consequences

- Task signatures are stable and vendor-agnostic; the impl can swap SDK versions or even
  providers (see [ADR-0006](0006-provider-agnostic-llm-contract.md)) without changing the
  contract callers depend on.
- Replay and dashboard lineage work because every boundary value is serializable.
- A little mapping boilerplate per task (SDK object → DTO), which is the point: it is the
  encapsulation seam.
- **Failure mode if broken:** returning a vendor object may work locally and fail on
  replay/serialization or leak vendor types across the whole call graph.

## References

- `proposal.md` — "return JSON-serializable DTOs, never Stripe objects"; granularity caution.
- `poc-plan.md` — "JSON-serializable DTOs in and out, never SDK objects".
- `packages/*/src/types.ts`, and the mapping in each `*Impl`.
