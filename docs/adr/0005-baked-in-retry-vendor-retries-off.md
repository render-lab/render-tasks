# ADR-0005: Each task bakes in a vendor-appropriate retry policy; vendor SDK retries are off

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

Durability is the core sell of Workflows: each task call is a durable run that Workflows
can retry on failure per a policy, with every attempt tracked in the dashboard. Vendor
SDKs *also* ship their own retry logic (the Anthropic and OpenAI SDKs retry 429s
internally by default). With both layers active, a single logical failure retries
invisibly inside the SDK *and* as a durable run — opaque backoff, doubled attempts, and no
clean dashboard lineage.

Different vendors also fail differently: LLM providers rate-limit (429) and want backoff
over tens of seconds; a webhook post wants a few quick tries.

## Decision

**Every task ships a vendor-appropriate retry policy as part of the `task()` config, and
the vendor SDK's own retries are disabled** (e.g. `maxRetries: 0` when constructing the
client). The durable task retry is the single source of truth, so every attempt is one
distinct, observable run. Each package keeps its policy in `retry.ts` (e.g.
`LLM_RETRY = { maxRetries: 5, waitDurationMs: 2000, backoffScaling: 2 }`).

## Consequences

- The workflow author writes **zero retry code** and still gets tuned, durable retries —
  the durability story the proposal sells.
- Retry behavior is observable: each attempt is a run in the dashboard, not a hidden loop
  inside an SDK.
- The package author owns the policy and must tune it per vendor; the reuse-the-impl path
  ([ADR-0004](0004-export-wrapped-task-and-raw-impl.md)) lets a user override it.
- **Failure mode if broken:** leaving vendor SDK retries on double-retries and muddies
  lineage; forgetting a policy falls back to the SDK default (often no durable retry).

## References

- `proposal.md` — retry policy ships with the task; "durability sell writes itself".
- `poc-plan.md` — "Vendor-appropriate retry policy baked into each task".
- `packages/*/src/retry.ts`, and the client construction in each package's `client.ts` /
  `chat.ts`.
