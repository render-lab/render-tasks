# ADR-0006: LLM tasks are provider-agnostic via model-prefixed strings

- **Status:** Accepted
- **Date:** 2026-07-07
- **Deciders:** Raph

## Context

`tasks-llm` is the flagship package and is meant to be reused across demos unchanged. If
its task signatures encoded a specific provider (an Anthropic client, provider-specific
options), reuse would fork on provider choice, and the durable task *names* (`llm.classify`)
would be coupled to an implementation detail. Task names are the stable contract
([ADR-0002](0002-namespaced-task-names.md)); the provider is not.

Off-the-shelf abstraction layers were considered and rejected: **LiteLLM** is a
Python-only library (this POC is TypeScript), and the **Vercel AI SDK** is competitor
tooling we don't want as a hard dependency.

## Decision

**The provider is selected by a model-prefixed string** (`anthropic/claude-…`,
`openai/gpt-…`), resolved by a **thin in-package adapter** over the official vendor SDKs.
Agnosticism lives in the *task signature*, so the adapter can change without breaking the
`llm.*` names. An `LLM_BASE_URL` env override targets any OpenAI-compatible gateway
(OpenRouter, a LiteLLM Proxy, self-hosted), and `LLM_MODEL` sets a default. Vendor SDKs
stay regular deps, encapsulated inside the adapter ([ADR-0003](0003-json-serializable-dtos.md)).

## Consequences

- `tasks-llm` is reusable across workflows with zero changes when switching providers —
  the composability proof (one package, two demos).
- No dependency on a Python-only or competitor abstraction layer; we own a small adapter
  (`chat.ts` / `resolveProvider`) instead.
- Supporting a new provider means extending the adapter, not changing any task signature
  or name.
- The adapter is a maintenance surface tracking two vendor SDKs, accepted as the cost of
  agnosticism.

## References

- `poc-plan.md` — "LLM provider surface — Decided: provider-agnostic contract … via
  model-prefixed strings … no LiteLLM … no Vercel AI SDK … `LLM_BASE_URL` override".
- `packages/tasks-llm/src/chat.ts` (`resolveProvider`, `DEFAULT_MODEL`), `README`.
