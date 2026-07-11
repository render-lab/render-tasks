# ADR-0018: Capability packs may be facades over vendor packs; delegate to impls

- **Status:** Accepted
- **Date:** 2026-07-11
- **Deciders:** Raph

## Context

[ADR-0013](0013-vendor-first-package-shape.md) made vendor (brand) packs the default and kept
capability packs as a narrow, enumerated exception, noting a capability *facade* over vendor
packs "can be added later if real swap-demand appears." This ADR settles **how** such a
capability pack relates to the providers underneath it.

The landscape narrowed the candidates: [ADR-0016](0016-transactional-comms-vendor-first.md)
made transactional comms vendor-first (removing the `tasks-email` capability), and
[ADR-0015](0015-render-first-party-primitive-packs.md) moved Render primitives to first-party
packs. What remains as a genuine *swap-the-provider-without-rewriting* capability over
partnership-worthy vendors is **`tasks-llm`** (Anthropic, OpenAI, …), which today owns its
provider integration internally via an in-package adapter
([ADR-0006](0006-provider-agnostic-llm-contract.md)).

The question: when a capability abstracts providers that also deserve their own packs, should
the SDK integration live *inside* the capability pack, or in standalone vendor packs the
capability wraps? We want to avoid writing the vendor integration twice, two conflicting retry
policies for one provider call, or a provider call needlessly nested as a subtask.

## Decision

**A capability pack SHOULD be a thin facade over first-class vendor packs when — and only when —
those providers are themselves vendor packs worth shipping** (partnership value / full-fidelity
demand). Otherwise the integration stays inside the capability pack.

- **Facade (the case that qualifies today):** `tasks-llm` over `tasks-anthropic` /
  `tasks-openai`. The vendor pack owns the SDK integration and its own full-fidelity tasks; the
  capability pack owns the **provider-agnostic DTO + swap contract** (the model-prefixed string
  of ADR-0006) and exposes the common subset.
- **Self-contained (no facade):** capability packs whose "providers" are commodities/protocols
  with no partnership-worthy vendor to extract — e.g. `tasks-http` (fetch), `tasks-scrape`
  (fetch). The mechanism they share lives in `tasks-core`
  ([ADR-0014](0014-shared-task-core-mechanism-library.md)), not in a vendor pack.
- **Not this pattern at all:** `tasks-agent`, `tasks-eval`, native `tasks-rag`, `tasks-mcp` are
  *composition/orchestration* over other tasks, not provider wrappers. Unaffected.

**Delegation rule: a facade delegates to the vendor pack's `*Impl`, not its wrapped task.** So a
single durable run per capability task (`llm.classify` is one run, not `llm.classify` → an
`anthropic.chat` subtask), with the capability pack as the single owner of the retry policy
([ADR-0005](0005-baked-in-retry-vendor-retries-off.md)) and the agnostic DTO. The vendor pack's
own wrapped task + retry still apply when it is used directly.

This **refines** ADR-0006: the "thin in-package adapter" resolves a model-prefixed string to a
*vendor pack's impl* rather than calling the SDK directly. It does not reverse ADR-0006 or
ADR-0013, and it does not reintroduce the `tasks-email` capability removed by ADR-0016 —
transactional comms stay vendor-first.

## Consequences

- Provider integration lives once — in the vendor pack — reused by the facade and available
  standalone. DRY, and the partnership pack (`tasks-anthropic`) exists as a first-class unit.
- More packages, and importing a facade transitively registers the vendor packs' task names in
  the shared `TaskRegistry` ([ADR-0001](0001-sdk-peer-dependency-shared-registry.md)). Harmless
  (distinct namespaces), but the surface grows; lazy imports keep installs lean.
- One retry owner per call (the facade, for facade calls); no double-retry, no accidental
  subtask nesting. Provider packs get HTTP/poll mechanism from `tasks-core`.
- **No forced churn:** `tasks-llm` stays self-contained until `tasks-anthropic` /
  `tasks-openai` are built, then its adapter is repointed at their impls. The criterion above is
  what decides future capability packs; it is not a mandate to refactor working ones.

## References

- [ADR-0013](0013-vendor-first-package-shape.md) — vendor-first default (this refines its facade clause).
- [ADR-0014](0014-shared-task-core-mechanism-library.md) — shared mechanism the self-contained caps and vendor packs use.
- [ADR-0016](0016-transactional-comms-vendor-first.md) — why email is not a facade case.
- [ADR-0006](0006-provider-agnostic-llm-contract.md) — the agnostic DTO/swap contract the facade keeps.
- [ADR-0005](0005-baked-in-retry-vendor-retries-off.md) — single retry owner.
