# ADR-0014: Capability packs may be facades over vendor packs; delegate to impls

- **Status:** Accepted
- **Date:** 2026-07-11
- **Deciders:** Raph

## Context

[ADR-0013](0013-vendor-first-package-shape.md) made vendor (brand) packs the default and kept
capability packs as an enumerated exception, noting a capability *facade* over vendor packs
"can be added later if real swap-demand appears." This ADR settles **how** a capability pack
relates to the providers underneath it.

Two of the capability exceptions abstract providers that are themselves partnership-worthy and
deserve to be first-class packs: `tasks-llm` (Anthropic, OpenAI) and `tasks-email` (Resend,
SendGrid). Today `tasks-llm` owns its provider integration internally via an in-package adapter
([ADR-0006](0006-provider-agnostic-llm-contract.md)). The question: should that integration
live *inside* the capability pack, or in standalone vendor packs the capability pack wraps?

If both a capability pack and standalone vendor packs exist, we don't want the vendor SDK
integration written twice, two conflicting retry policies for the same provider call, or a
provider call nested as a subtask inside another task for no reason.

## Decision

**A capability pack SHOULD be a thin facade over first-class vendor packs when — and only when —
those providers are themselves vendor packs worth shipping** (partnership value / full-fidelity
demand). Otherwise the integration stays inside the capability pack.

- **Facade:** `tasks-llm` over `tasks-anthropic` / `tasks-openai`; `tasks-email` over
  `tasks-resend` / `tasks-sendgrid`. The vendor pack owns the SDK integration and its own
  full-fidelity tasks; the capability pack owns the **provider-agnostic DTO + swap contract**
  (the model-prefixed string of ADR-0006) and exposes the common subset.
- **Self-contained (no facade):** capability packs whose "providers" are commodities or
  protocols with no partnership-worthy vendor to extract — `tasks-http` (fetch), `tasks-scrape`
  (fetch), `tasks-keyvalue` (Redis protocol), `tasks-storage` (S3 API). Keep the integration in
  the pack.
- **Not this pattern at all:** `tasks-agent`, `tasks-eval`, native `tasks-rag`, `tasks-mcp` are
  *composition/orchestration* over other tasks, not provider wrappers. Unaffected.

**Delegation rule: a facade delegates to the vendor pack's `*Impl`, not its wrapped task.** So a
single durable run per capability task (`llm.classify` is one run, not `llm.classify` → an
`anthropic.chat` subtask), with the capability pack as the single owner of the retry policy
([ADR-0005](0005-baked-in-retry-vendor-retries-off.md)) and the agnostic DTO. The vendor pack's
own wrapped task + retry still apply when it is used directly.

This **refines** ADR-0006: the "thin in-package adapter" resolves a model-prefixed string to a
*vendor pack's impl* rather than calling the SDK directly. It does not reverse ADR-0006 or
ADR-0013.

## Consequences

- Provider integration lives once — in the vendor pack — reused by the facade and available
  standalone. DRY, and the partnership pack (`tasks-anthropic`) exists as a first-class unit.
- More packages, and importing a facade transitively registers the vendor packs' task names in
  the shared `TaskRegistry` ([ADR-0001](0001-sdk-peer-dependency-shared-registry.md)). Harmless
  (distinct namespaces), but the surface grows; lazy imports keep installs lean.
- One retry owner per call (the facade, for facade calls); no double-retry, no accidental
  subtask nesting.
- **No forced churn:** existing self-contained caps refactor to facades only when the
  corresponding vendor packs are actually built. `tasks-llm` stays as-is until
  `tasks-anthropic` / `tasks-openai` exist, then its adapter is repointed at their impls.

## References

- [ADR-0013](0013-vendor-first-package-shape.md) — vendor-first default (this refines its facade clause).
- [ADR-0006](0006-provider-agnostic-llm-contract.md) — the agnostic DTO/swap contract the facade keeps.
- [ADR-0005](0005-baked-in-retry-vendor-retries-off.md) — single retry owner.
