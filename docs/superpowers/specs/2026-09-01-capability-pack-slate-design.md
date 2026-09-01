# Capability Pack Slate — Design

- **Date:** 2026-09-01
- **Status:** Draft for review
- **Scope:** Four independent workstreams. Each ships working software alone.

## Context

`packages/` holds 50 packages. Four are capability packs (`tasks-llm`, `tasks-scrape`,
`tasks-http`, `tasks-agent`); the closed exception list in
[ADR-0013](../../adr/0013-vendor-first-package-shape.md) also reserves `tasks-embed`,
`tasks-storage`, `tasks-keyvalue`, `tasks-eval`, `tasks-mcp`, and native `tasks-rag`.
`tasks-keyvalue` was already struck by [ADR-0015](../../adr/0015-render-first-party-primitive-packs.md).

A survey of all 506 registered task names, plus how `examples/` actually compose, produced
the evidence below. The bar is not repetition of plumbing — 27 `await*` durable-wait tasks
share mechanism through `tasks-core`'s `pollUntil` with no capability pack. The bar is
repetition of a **contract**, or a contract that shipped packs already reference and nothing
provides.

## Findings

### `tasks-eval` — build (strongest evidence)

`tasks-braintrust` and `tasks-langsmith` converged independently:

- **Byte-identical types.** `GateThresholds` (`minimumScores`, `maximumErrorRate`,
  `minimumReviewed`) and `GateViolation` (`metric`, `actual`, `operator`, `threshold`) are
  character-for-character the same in `packages/tasks-braintrust/src/types.ts:19-31` and
  `packages/tasks-langsmith/src/types.ts:17-30`.
- **Five identically named tasks:** `ensureDataset`, `ensureExperiment`, `gateExperiment`,
  `addFeedback`, `awaitReview`.
- **Three same-intent pairs under different names:** `upsertDatasetRows`/`upsertExamples`,
  `logExperimentResults`/`logExperimentRuns`, `summarizeExperiment`/`getExperimentStats`.
- **Duplicated gate logic.** `gateExperimentImpl` in both packs is the same threshold
  evaluation over a summary, both with zero retries because a failed quality gate is a
  terminal release decision.
- **A caller already paying for it.** `examples/rag-release-gate` imports 8 symbols across
  the two packs, injects 7 parallel operations, and carries 4 duplicate config fields.

The summary DTOs are where they genuinely differ, and that difference is the facade's real
work: Braintrust returns `ExperimentSummaryDTO` (`scores: Record<string, ScoreSummaryDTO>`
with `diff`/`improvements`/`regressions`, `metrics: Record<string, MetricSummaryDTO>`);
LangSmith returns a flat `ExperimentStatsDTO` (`runCount`, `errorRate`, `latencyP50/P99`,
`totalTokens`, `totalCost`, `feedback: Record<string, FeedbackStatsDTO>`).

**Honest scoping of the argument.** `rag-release-gate` runs both trackers *in parallel*, not
one instead of the other. So the demonstrated demand is de-duplication and multi-tracker
fan-out, **not** the provider-swapping of [ADR-0006](../../adr/0006-provider-agnostic-llm-contract.md).
The ADR must argue on that basis rather than borrowing the LLM one.

This is also the repo's **first** facade under
[ADR-0030](../../adr/0030-capability-packs-as-facades.md) — `tasks-llm` still owns its
providers internally because `tasks-anthropic`/`tasks-openai` do not exist. Building
`tasks-eval` proves the pattern before `tasks-llm` ever refactors to it.

### `tasks-storage` — build (a missing sink, not de-duplication)

Four shipped things reference a package that does not exist, and no S3/R2/GCS dependency
exists anywhere in `packages/`:

- `packages/tasks-http/src/download.ts:11` and `tasks-http/README.md:89` — "streaming to a
  future `tasks-storage` is the intended composition"
- `postgres.snapshotToStorage` — unbuilt, blocked on it (`docs/task-surface-roadmap.md:100`)
- `cloudflare.uploadToR2` — unbuilt, "Prefer `tasks-storage` unless CF-specific" (roadmap:380)
- [ADR-0022](../../adr/0022-bounded-media-handoff.md)'s signed-PUT `MediaDestination`, which
  **nothing in the repo currently mints**

Self-contained, not a facade — ADR-0030 names it explicitly: the S3 API is a protocol with no
partnership-worthy vendor to extract.

### `tasks-rag` — build (all primitives ready, responsibility pre-reserved)

Everything below it exists: `postgres.setupVectorStore/upsertVectors/searchVectors/deleteVectors`,
the `pinecone.*` mirror, `llm.embed`, `llm.rerank`, `scrape.toMarkdown`.
[ADR-0028](../../adr/0028-pgvector-ops-in-render-postgres-pack.md) did not merely anticipate
this pack — it **reserved a responsibility for it**: embedding-model fingerprints ("which
model produced these vectors") are deliberately unowned today. Orchestration, not a facade.

### `tasks-embed` — strike

`llm.embed` already ships (`packages/tasks-llm/src/embed.ts`) and takes provider-prefixed
embedding models (`openai/text-embedding-3-small`, `packages/tasks-llm/src/types.ts:96`),
with `llm.rerank` as the retrieval half. A separate pack would duplicate a shipped surface —
the exact thing `docs/task-surface-roadmap.md:421` warns against. Referenced as pending in
four places that must be corrected.

### `search.web` — reject

ADR-0013 permits a thin `search.web` over `tasks-exa`/`tasks-tavily` "if real swap-demand
appears — but only then, never speculatively." Tested: `examples/research-agent` is the only
example importing two search vendors, and it uses them for **different jobs** — `exa.search`
for discovery, `firecrawl.startBatchScrape` for extraction. Composition, not swapping. Six
packs expose a `.search` task (`exa`, `firecrawl`, `gdrive`, `gmail`, `notion`, `pinecone`)
but they share a verb, not a contract.

### `tasks-mcp` — spike, do not build

Zero in-repo evidence: no reference, no duplication, no unbuilt row pointing at it. There is
also a real architectural tension to resolve first: an MCP bridge turns *runtime-discovered*
servers into tasks, but task names are global strings registered statically at import
([ADR-0001](../../adr/0001-sdk-peer-dependency-shared-registry.md),
[ADR-0002](../../adr/0002-namespaced-task-names.md)). `mcp.callTool` as one generic task is
registrable; `mcp.bridge` generating a task per discovered tool may not be. Out of scope for
these plans.

## Decisions

### Workstream 0 — ADR cleanup

`docs/adr/` has a **numbering collision**: the facades ADR was filed twice, as
`0014-capability-packs-as-facades.md` and `0018-capability-packs-as-facades.md`, colliding
with `0014-shared-task-core-mechanism-library.md` and
`0018-idempotent-provision-find-or-create.md`. The 0018 copy is current (it accounts for
ADR-0015/0016 removing `tasks-email` and the keyvalue capability); the 0014 copy still lists
both as live.

**The facades ADR is also absent from `docs/adr/README.md` entirely** — which is very likely
why the double-filing went unnoticed. A survey of the whole repo found **zero inbound
references to it** under either number: every `ADR-0014` reference points at
`0014-shared-task-core-mechanism-library.md`, and every `ADR-0018` reference at
`0018-idempotent-provision-find-or-create.md`. Renumbering it therefore costs nothing.

1. Renumber the facades ADR to the next free number, **0030**, keeping the current (0018)
   body. Delete both misfiled copies. This is a filing correction, not a reversal — the
   decision's Status and content are unchanged, so ADR-0013's "never edit an Accepted ADR to
   flip it" rule is not in play.
2. Add the missing `docs/adr/README.md` row for it.
3. New **ADR-0031**: strike `tasks-embed` from the closed list; record the `search.web`
   rejection with its evidence, closing ADR-0013's deferred clause.
4. Correct the stale references in `catalog.md`, `docs/task-surface-roadmap.md`, and
   `docs/build-a-task-pack.md`.

### Workstream 1 — `tasks-eval`

**New ADR-0032.** Namespace `eval`. **Eight** tasks: `eval.ensureDataset`,
`eval.upsertRows`, `eval.listRows`, `eval.ensureExperiment`, `eval.logResults`,
`eval.summarize`, `eval.gate`, `eval.addFeedback`.

**`awaitReview` is deliberately excluded from the facade.** It is one of the five
identically-named tasks, but the names are the only thing that match — the surfaces are
structurally incompatible. Braintrust scopes review to an experiment plus a `scoreKey` and
returns counts (`reviewed`, `total`, `pending`); LangSmith requires a review **queue** created
by `startReview`, then tracks `queueId` + `runIds` + `feedbackKeys` and returns id arrays.
Braintrust has no queue concept to map onto. A unified `eval.awaitReview` would either drop
LangSmith's queue (breaking it) or leak `queueId` into the agnostic input (a
lowest-common-denominator interface of exactly the kind ADR-0013 warns about). Human review
stays vendor-specific; `braintrust.awaitReview` and `langsmith.awaitReview` are used directly.
This is the honest boundary of the abstraction, and finding it is why the surfaces were
diffed rather than assumed from the matching task names.

**Provider selection is a discriminated `EvalTarget`, not a prefixed string.** ADR-0006's
`provider/model` string works for LLMs because the model id is the only coordinate. Eval
trackers have *structurally different* coordinates — Braintrust experiments live under a
`projectId`, LangSmith experiments under a `datasetId` — so a flat string would lie:

```ts
export type EvalTracker = "braintrust" | "langsmith";

export type EvalTarget =
  | { tracker: "braintrust"; projectId: string; comparisonExperimentId?: string }
  | { tracker: "langsmith"; datasetId: string };
```

**The facade owns one normalized summary.** This is the abstraction that earns the pack:

```ts
export interface EvalScore {
  value: number | null;
  sampleCount: number | null;
}

export interface EvalSummary {
  tracker: EvalTracker;
  experimentId: string;
  experimentName: string;
  url: string | null;
  runCount: number | null;
  errorRate: number | null;
  scores: Record<string, EvalScore>;
  reviewedCount: number | null;
}
```

Mapping, owned in `src/normalize.ts`:

| `EvalSummary` field | Braintrust source | LangSmith source |
| --- | --- | --- |
| `scores[k].value` | `scores[k].score` | `feedback[k].mean` |
| `scores[k].sampleCount` | `null` (not reported) | `feedback[k].count` |
| `errorRate` | `metrics.error_rate.metric` | `errorRate` |
| `runCount` | `null` (not reported) | `runCount` |
| `url` | `experimentUrl` | `null` (not reported) |
| `experimentName` | `experimentName` | caller's experiment name |
| `reviewedCount` | `getReviewProgress().reviewed` when `reviewScoreKey` set | `null` — LangSmith review is queue-scoped, not experiment-scoped, so there is nothing to read from an experiment id alone |

`eval.gate` reads **only** `EvalSummary`. That is the win: the threshold logic duplicated
across both vendor packs gets written once, against the normalized shape.

**Delegation to `*Impl`, per ADR-0030.** `eval.summarize` calls
`braintrustSummarizeExperimentImpl(ctx, input, deps.braintrust)` — never `ctx.run` on the
vendor pack's wrapped task. One durable run per `eval.*` call; `tasks-eval` is the sole retry
owner for facade calls. Deps reuse the vendor packs' own port types, so tests reuse their
existing fakes rather than inventing a third:

```ts
export interface EvalDeps {
  braintrust: BraintrustDeps;   // { braintrust: BraintrustPort }
  langsmith: LangSmithDeps;     // { langsmith: LangSmithPort }
}
```

**Type duplication is accepted deliberately.** `GateThresholds` and `GateViolation` stay in
both vendor packs *and* get defined in `tasks-eval`. A vendor pack must never depend on a
capability pack (that inverts ADR-0013's direction), and ADR-0014 bars DTOs from `tasks-core`
— it holds mechanism only, no DTO mapping. Twelve lines of triplicated type declarations is
the honest cost of a correct dependency graph. **Rejected alternative:** hoisting the gate
vocabulary into `tasks-core` alongside `pollGate`/`GateState`. Tempting by precedent, but
`GateThresholds` is a DTO, not mechanism, and ADR-0014 draws that line explicitly.

**Retry policy** in `src/retry.ts`, mirroring the vendor packs: `EVAL_RETRY` (3 retries, 1s,
×2) for convergent find-or-create / stable-row writes / reads; `EVAL_NO_RETRY` for
`eval.gate` (a failed threshold is terminal, not transient). No await-cadence retry is
needed, because `awaitReview` is out of scope (above).

**No forced churn.** The vendor packs keep their own `gateExperiment` tasks and retry
policies, which still apply when used directly (ADR-0030).

**`minimumReviewed` is Braintrust-only in the facade.** `GateThresholds` keeps all three
fields for shape-compatibility with the vendor packs, but `eval.gate` throws a clear error if
`minimumReviewed` is set on a `langsmith` target, since `reviewedCount` is always `null`
there. Failing loudly beats silently skipping a release threshold.

### Workstream 2 — `tasks-storage`

**New ADR-0033.** Namespace `blob` (per `catalog.md:173`). Six tasks: `blob.put`, `blob.get`,
`blob.presign`, `blob.list`, `blob.head`, `blob.delete`.

**One S3-compatible driver for all three providers.** S3, R2, and GCS are reached through the
same S3 API with an endpoint override, so there is one code path, not three drivers.
`@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` are regular dependencies —
encapsulated inside task functions like any vendor SDK. **Rejected alternative:** hand-rolled
SigV4 over `tasks-core`'s `createHttpClient`, as `tasks-braintrust` does for REST. Rejected
because SigV4 presigning is security-sensitive cryptographic code with no upside to owning;
the `tasks-braintrust` precedent applies to plain bearer-token REST, not request signing.

SDK retries are disabled (`maxAttempts: 1`) so the durable task retry is the single source of
truth (ADR-0005).

**Env contract**, read lazily at first use (ADR-0007): `BLOB_PROVIDER` (`s3`|`r2`|`gcs`,
default `s3`), `BLOB_BUCKET`, `BLOB_REGION` (default `auto` for R2), `BLOB_ENDPOINT`
(required for `r2`/`gcs`), `BLOB_ACCESS_KEY_ID`, `BLOB_SECRET_ACCESS_KEY`.

**This pack is what finally mints ADR-0022 destinations.** `blob.presign` with
`method: "put"` returns a `MediaDestination` (`kind: "signedPut"`), validated through
`assertMediaDestination`. `blob.put` accepts a `MediaSource`. `blob.get` returns a
`MediaResult` — `kind: "url"` by default, `kind: "base64"` only when the object is within
`MAX_INLINE_MEDIA_BYTES` (1 MiB) and the caller asks for it.

**Multipart upload is out of scope for v1** — the three providers diverge most there, and
`blob.presign` covers the large-object path without it.

Follow-on integrations, in the same workstream: wire `http.download` to stream into
`blob.put` and drop its "future `tasks-storage`" notes; build `postgres.snapshotToStorage`;
resolve the `cloudflare.uploadToR2` row.

### Workstream 3 — `tasks-rag`

**New ADR-0034.** Namespace `rag`. Five tasks: `rag.chunk`, `rag.embedChunks`, `rag.index`,
`rag.retrieve`, `rag.answer`.

**Store selection is a discriminated union**, mirroring `EvalTarget`:

```ts
export type RagStore =
  | { kind: "pgvector"; table: string }
  | { kind: "pinecone"; index: string; namespace?: string };
```

**Fingerprints are the reserved responsibility, and the reason this pack exists.** Every
indexed row carries a fingerprint under a reserved metadata key:

```ts
export interface RagFingerprint {
  model: string;       // the resolved embedding model, e.g. "openai/text-embedding-3-small"
  dimensions: number;
  chunker: string;     // chunker identity, e.g. "char-v1"
  contentHash: string; // sha256 of the source text, for change detection
}
```

`rag.retrieve` embeds the query, then **asserts the query model matches the fingerprint on
the returned rows** and throws on mismatch. That is the concrete guarantee ADR-0028 deferred
here: pgvector only fails loudly on *dimension* mismatch, which silently permits two
same-dimension models being mixed in one table.

**Chunking is deterministic and dependency-free** — paragraph, then sentence, then hard split
at `maxChars`, with `overlapChars` carried between chunks. No tokenizer dependency; character
bounds are honest about what they measure.

**`rag.index` chains.** It fans `rag.embedChunks` out as parallel durable subtasks via
`ctx.run`, so its impl is *not* a leaf. AGENTS.md rule 4 notes impls in this repo are leaf
tasks that ignore `ctx`; `tasks-agent` already breaks that (`agent.runTool`, `agent.loop`),
and the ADR records `tasks-rag` as the second. Fan-out is the whole point of doing embedding
as durable tasks.

## Publishing

Every package in this repo now ships to npm under `@render-lab/*` via GitHub Actions Trusted
Publishing (`docs/publishing-packages.md`). All three new packs therefore need a publishing
task: registration in `.github/workflows/publish.yml`, plus a **one-time Trusted Publisher
bootstrap** that requires interactive npm auth and so cannot be done by an agent. Each pack
sits one dependency level above the packages it composes, and intra-repo deps are pinned to
exact versions at publish time, so publish order matters:

| Pack | Must publish after |
| --- | --- |
| `tasks-eval` | `tasks-braintrust`, `tasks-langsmith` |
| `tasks-storage` | `tasks-core`, `media-contract` (and it moves `tasks-render-postgres` a level later, since Workstream 2 adds a dep on it) |
| `tasks-rag` | `tasks-llm`, `tasks-pinecone`, `tasks-render-postgres` |

## Out of scope

- `tasks-mcp` (spike first — see Findings)
- `tasks-anthropic` / `tasks-openai` vendor packs, and repointing `tasks-llm` at them
- Non-cosine vector metrics and pgvector column-name configurability (ADR-0028 deferred both)
- Multipart upload in `tasks-storage`
