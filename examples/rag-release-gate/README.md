# rag-release-gate

A demo Render Workflow that composes **four** task packs into one durable RAG
release gate: retrieve context from Pinecone, generate an answer with an LLM, log
the result to both Braintrust and LangSmith under one stable run ID, and refuse to
release unless **both** evaluation gates pass.

It registers a single task, `ragGate.run`, plus a `ping` smoke task.

## The durable call sequence

Every `await` below is a chained durable subtask run with that package's own
retry policy — one observable attempt per call:

1. `pinecone.search` — top-K nearest neighbors for the query embedding.
2. `llm.complete` — generate one answer grounded in the retrieved `metadata.text`
   snippets. Source IDs are carried into the prompt as `[n]` citation tags.
3. `braintrust.ensureExperiment` → `braintrust.logExperimentResults` — find-or-create
   the experiment, then log the answer row keyed by the stable `runId`.
4. `langsmith.ensureExperiment` → `langsmith.logExperimentRuns` →
   `langsmith.closeExperiment` — log the same answer with a deterministic
   `traceId == runId`, then close the experiment **before** stats and gating.
5. `braintrust.gateExperiment` and `langsmith.gateExperiment` — enforce the same
   `minimumScores[answer_correctness]` and `maximumErrorRate` thresholds on each
   vendor.
6. Return `released: true` only after both gates pass.

### Stable IDs

The caller supplies `runId` on every invocation. It is used verbatim as the
Braintrust row ID, the LangSmith run ID, and the LangSmith trace ID, so replays
converge on the same rows instead of duplicating evaluation data.

### Gate failure behavior

Each gate throws an error beginning with `Release gate failed:` (carrying the
JSON-serialized violations) on any unmet threshold, and uses **zero retries** — an
unmet quality threshold is a terminal release decision, not a transient vendor
error. The pipeline never catches these, so a failing gate rejects `ragGate.run`
before it can return `released: true`. The Braintrust gate runs first, so a
Braintrust failure short-circuits before LangSmith is gated.

## Configuration

Per-run inputs (`query`, `queryVector`, `runId`) are required on every call. All
other fields fall back to the environment, then to a documented default. See
[`.env.example`](.env.example) for the full contract.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PINECONE_API_KEY` | Yes | Authenticates Pinecone (read lazily; SDK retries off) |
| `PINECONE_INDEX` | Yes | Index to retrieve from |
| `PINECONE_NAMESPACE` | No | Serverless namespace to search |
| `ANTHROPIC_API_KEY` (or another supported provider key) | Yes | Authenticates the LLM |
| `LLM_MODEL` | No | Provider-prefixed model override |
| `BRAINTRUST_API_KEY` | Yes | Authenticates Braintrust |
| `BRAINTRUST_PROJECT_ID` | Yes | Braintrust project to gate |
| `BRAINTRUST_EXPERIMENT_NAME` | Yes | Experiment name (find-or-create) |
| `LANGSMITH_API_KEY` | Yes | Authenticates LangSmith |
| `LANGSMITH_DATASET_ID` | Yes | Reference dataset for the experiment |
| `LANGSMITH_EXPERIMENT_NAME` | Yes | Experiment name (find-or-create) |
| `RAG_TOP_K` | No | Retrieval breadth, default `5` (clamped to 1..1,000) |
| `RAG_MINIMUM_ANSWER_SCORE` | No | Gate minimum, default `0.8` |
| `RAG_MAXIMUM_ERROR_RATE` | No | Gate maximum, default `0.05` |

## Run it locally

Build the packages first — the example imports the built packs:

```bash
pnpm -r build
```

Then start the dev task server and drive the workflow:

```bash
render workflows dev -- pnpm -C examples/rag-release-gate dev
render workflows tasks list --local
render workflows start ragGate.run --local --input='[{
  "query": "How do durable tasks retry?",
  "queryVector": [0.1, 0.2, 0.3],
  "runId": "rag-2026-07-13-001",
  "topK": 3
}]'
```

`queryVector` must match your index dimension; the three-element vector above is
only illustrative.

## Testing

- `pnpm -C examples/rag-release-gate test` — Tier 1: hermetic composition test.
  It injects fakes at the operation boundary; no secrets, no network.
- `pnpm -C examples/rag-release-gate test:live` — Tier 2: billed, opt-in. Requires
  `RUN_LIVE=1` plus `RAG_LIVE_QUERY`, `RAG_LIVE_QUERY_VECTOR`, `RAG_LIVE_RUN_ID`,
  and every vendor credential. It fails with a clear missing-variable message
  rather than a vendor error when a coordinate is absent, and never runs under
  `pnpm -r test`.
