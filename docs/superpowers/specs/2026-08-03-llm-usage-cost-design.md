# Design: usage & estimated cost for `llm.*` tasks

**Date:** 2026-08-03
**Status:** Approved
**Package:** `@render-lab/tasks-llm`

## Goal

Give workflow authors observability into what each `llm.*` task cost, and let them
aggregate cost across a whole workflow run that chains multiple LLM tasks. Observability
only — no budget enforcement.

## Constraints (from the repo contract)

- Only JSON-serializable DTOs cross a task boundary (ADR-0003), so usage data must ride
  the task return values.
- Durable task retries can run in fresh processes, so ambient module-level accumulators
  are unreliable and rejected.
- The change must be additive: existing callers of every `llm.*` task keep working.

## What already exists

Both provider adapters already capture token usage and currently discard it at the task
boundary:

- `chat.ts` `ChatResult.usage` — `{ inputTokens?, outputTokens? }` from Anthropic and
  OpenAI (and OpenAI-compatible gateways).
- `embedding.ts` `EmbedFnResult.usage` — `{ inputTokens? }` from the embeddings API.

## Design

### 1. `LlmUsage` DTO

New type in `types.ts`, added as an **optional** `usage?: LlmUsage` field to every
`llm.*` result DTO: `ClassifyResult`, `SummarizeResult`, `CompleteResult`,
`ExtractResult`, `ChatTurnResult`, `ModerateResult`, `TranslateResult`, `RerankResult`,
`EmbedResult`.

```ts
export interface LlmUsage {
  /** Prompt tokens billed by the provider. */
  inputTokens?: number;
  /** Completion tokens billed by the provider (absent for embeddings). */
  outputTokens?: number;
  /**
   * Estimated USD from the package pricing table (or LLM_PRICING override).
   * Undefined when the model isn't in the table — never guessed.
   */
  estimatedCostUsd?: number;
}
```

- Optional because gateways don't always return usage.
- `estimatedCostUsd` is computed at run time and frozen into the durable task result, so
  replays stay consistent. The raw token counts are always present alongside it, so a
  caller can recompute with fresh prices later.

### 2. Pricing module (`src/pricing.ts`)

```ts
interface ModelPricing {
  inputUsdPerMTok: number;
  outputUsdPerMTok?: number; // absent for embeddings models
}
```

- Table keyed by the **provider-prefixed** model string (e.g.
  `"anthropic/claude-opus-4-8"`, `"openai/text-embedding-3-small"`). That's the form
  callers pass, and it survives gateway routing unchanged (`resolveProvider` keeps the
  whole string when `LLM_BASE_URL` is set), so gateway calls to known models still price.
- Bundled defaults for the models the package already names (Anthropic Opus / Sonnet /
  Haiku / Fable tiers; OpenAI chat + embeddings models). Documented as **estimates**
  with a cached-as-of date in the source. Prices must be verified against provider
  pricing pages at implementation time.
- `LLM_PRICING` env var: a JSON object of the same shape, merged **over** the defaults
  (add or override models). Read lazily at first use, consistent with the env contract
  (ADR-0007). Malformed JSON **throws** with a clear message at first use — silently
  ignoring a user's pricing config is worse than failing loud.
- Unknown model → `estimatedCostUsd: undefined`; tokens are still reported.

### 3. Wiring in the impls

Each impl already receives `usage` from the injected `ChatFn` / `EmbedFn`. It maps that
to `LlmUsage`, calls `estimateCostUsd(model, usage)`, and attaches the result. Tasks
that make more than one provider call in a single run (e.g. a truncation retry) sum
token counts across calls before pricing. The model string used for pricing is the
provider-prefixed one the task resolved (input `model` or the default), not the
stripped id the adapter returns.

### 4. Aggregation helpers (exported pure functions, not tasks)

```ts
estimateCostUsd(
  model: string,
  usage: { inputTokens?: number; outputTokens?: number },
): number | undefined;

type UsageSource = { usage?: LlmUsage } | LlmUsage | null | undefined;
sumUsage(...results: Array<UsageSource | UsageSource[]>): LlmUsage;
```

- `sumUsage` accepts task results directly (anything with an optional `usage` field),
  bare `LlmUsage` objects, or arrays of either (so fan-out results from `Promise.all`
  sum without spreading); skips `null` / `undefined` / missing usage; sums token
  counts; sums the `estimatedCostUsd` values that are defined. The summed cost is
  `undefined` only when **no** input carried a cost.
- Exported from `index.ts` alongside the tasks. They call no `task()` and cross no task
  boundary, so they don't violate the one-task-per-file or registration rules.

Example end-of-workflow usage:

```ts
const total = sumUsage(labels, summary, slackDraft);
// { inputTokens: 8412, outputTokens: 1930, estimatedCostUsd: 0.09 }
```

### How usage flows — the accuracy contract

Usage never flows through an ambient channel; it rides return values. The sum is
accurate exactly over the set of results the caller holds. Three patterns cover the
non-direct-chain cases:

- **Fan-out:** the workflow holds every result after `Promise.all`; `sumUsage` accepts
  arrays, so `sumUsage(fanOutResults, finalSummary)` just works.
- **Nested composition (convention):** a task that composes LLM subtasks aggregates
  their usage into its own result's `usage` field — one line with the helper
  (`usage: sumUsage(labels, summary)`). Accuracy at any level then depends only on the
  level below following the convention. The example workflows (issue-triage,
  deep-research) should demonstrate this.
- **Long workflows / transformed results:** accumulate as you go with a `LlmUsage[]`
  local to the workflow function and push after each task call. This is durable-safe —
  on resume the workflow function replays with memoized task results, so its local
  state is reconstructed deterministically (unlike module state inside tasks).

**Known limitation (document in README):** the estimate covers the work that produced
the returned results. Provider calls made by attempts that later failed (e.g. a
response that failed JSON parsing, then a durable retry succeeded) are billed by the
provider but never surface in any result. Estimates are not a billing reconciliation.

### 5. Docs, env contract, ADR

- Add `LLM_PRICING` to the tasks-llm README env contract and to the examples'
  `.env.example` files.
- README section on usage/cost semantics: estimates not invoices, gateway caveats
  (usage may be absent; unknown model strings price as unknown), unknown-model
  behavior, override mechanism.
- One short ADR recording: bundled-estimate pricing table + usage-on-DTO aggregation,
  with rejected alternatives (ambient collector — breaks under durable retries;
  tokens-only — pushes a pricing table onto every user; dedicated cost-report task —
  ceremony without benefit).

### 6. Testing (Tier 1, hermetic — no network, fakes injected)

- Fake `ChatFn` returning known usage → each chat-based task result carries the correct
  `usage` including `estimatedCostUsd`.
- Fake `EmbedFn` → `llm.embed` result carries input-token usage and cost.
- Pricing: known model prices correctly; unknown model → `undefined` cost with tokens
  intact; `LLM_PRICING` override wins over the bundled default; malformed `LLM_PRICING`
  throws.
- `sumUsage`: mixed result/bare-usage inputs, missing usage entries skipped, all-unknown
  costs → `undefined` total cost, partial-known costs → sum of known.
- Existing tests unaffected (new field is optional).

## Rejected alternatives

- **Ambient collector** (module-level accumulator): breaks under durable retries and
  multi-process execution.
- **Tokens only, no dollars**: zero staleness risk but every user rebuilds the same
  pricing table.
- **User-supplied pricing only**: explicit but adds setup friction for the common case.
- **Budget enforcement**: out of scope; the observability data this adds is the
  foundation if it's wanted later.
