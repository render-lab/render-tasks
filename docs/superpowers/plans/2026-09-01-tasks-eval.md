# tasks-eval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@render-lab/tasks-eval` — a capability pack that normalizes Braintrust and LangSmith behind one evaluation surface, so a release gate is written once instead of per tracker.

**Architecture:** The repo's **first** facade under ADR-0030. `tasks-eval` owns two things the vendor packs cannot: a normalized `EvalSummary` (the two packs' summary DTOs genuinely differ) and the threshold-evaluation logic currently duplicated in both `gateExperimentImpl`s. It delegates to the vendor packs' exported `*Impl` functions — never their wrapped tasks — so each `eval.*` call is one durable run with `tasks-eval` as the sole retry owner.

**Tech Stack:** TypeScript (NodeNext, strict), `@renderinc/sdk` 1.0 as an exact-pinned peer dep, `@render-lab/tasks-braintrust` and `@render-lab/tasks-langsmith` as regular workspace deps, vitest, `@render-lab/test-utils` for `fakeCtx`.

**Spec:** `docs/superpowers/specs/2026-09-01-capability-pack-slate-design.md` (Workstream 1)

## Global Constraints

- `@renderinc/sdk` is a **peer** dependency pinned to exactly `1.0.0`, never a regular dep (ADR-0001). A second physical copy silently breaks task registration.
- Task names are `eval.<taskName>` — one namespace per package (ADR-0002).
- Only JSON-serializable DTOs cross a task boundary (ADR-0003).
- Every operation exports both the wrapped task and the raw `*Impl`, and every impl takes `ctx: TaskContext` first (ADR-0004, ADR-0029).
- Retry policy lives in `src/retry.ts`; vendor retries stay off (ADR-0005).
- Credentials are read lazily at first use, never at import (ADR-0007) — inherited here, since the vendor packs' ports own their own env reads.
- A facade delegates to the vendor pack's `*Impl`, not its wrapped task (ADR-0030).
- Tier 1 tests are hermetic: no secrets, no network, fakes injected at the port boundary (ADR-0010).
- One task per file. `index.ts` re-exports, and importing it is what registers the tasks.
- The real vendor type names are `BraintrustPort`/`BraintrustDeps` and `LangSmithPort`/`LangSmithDeps` — note the capital `S` in `LangSmith`.

---

### Task 1: Scaffold the package

**Files:**
- Create: `packages/tasks-eval/package.json`
- Create: `packages/tasks-eval/tsconfig.json`
- Create: `packages/tasks-eval/README.md`
- Create: `packages/tasks-eval/src/index.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: a buildable empty package at `@render-lab/tasks-eval`. Later tasks add `src/*.ts` files and re-export them from `index.ts`.

- [ ] **Step 1: Create `package.json`**

Copy the `tasks-braintrust` shape exactly, adding the two vendor packs as regular deps:
```json
{
  "name": "@render-lab/tasks-eval",
  "version": "0.1.0",
  "description": "Provider-agnostic durable evaluation tasks (datasets, experiments, release gates) over Braintrust and LangSmith.",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./*": {
      "types": "./dist/*.d.ts",
      "import": "./dist/*.js"
    }
  },
  "files": [
    "dist"
  ],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "peerDependencies": {
    "@renderinc/sdk": "1.0.0"
  },
  "dependencies": {
    "@render-lab/tasks-braintrust": "workspace:*",
    "@render-lab/tasks-langsmith": "workspace:*"
  },
  "devDependencies": {
    "@renderinc/sdk": "1.0.0",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10",
    "@render-lab/test-utils": "workspace:*"
  }
}
```

Note: `@render-lab/tasks-core` is **not** a direct dep. This pack makes no HTTP calls of its own — the vendor packs own their transports.

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create a placeholder `src/index.ts`**

```ts
// @render-lab/tasks-eval — provider-agnostic evaluation tasks (ADR-0030 facade).
export {};
```

- [ ] **Step 4: Install and verify it builds**

Run:
```bash
pnpm install
pnpm -C packages/tasks-eval build
```
Expected: PASS, `packages/tasks-eval/dist/index.js` exists.

- [ ] **Step 5: Verify the peer dep is not duplicated**

Run:
```bash
pnpm -C packages/tasks-eval why @renderinc/sdk
```
Expected: resolved as a peer, one version (`1.0.0`). If a second physical copy appears, fix it before continuing — this is the ADR-0001 failure mode and it fails silently at runtime.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-eval pnpm-lock.yaml
git commit -m "feat(eval): scaffold tasks-eval package"
```

---

### Task 2: The agnostic DTOs

**Files:**
- Create: `packages/tasks-eval/src/types.ts`
- Modify: `packages/tasks-eval/src/index.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `EvalTracker`, `EvalTarget`, `EvalScore`, `EvalSummary`, `GateThresholds`, `GateViolation`, `EvalRow`, and the per-task input/result types. Every later task imports from here.

- [ ] **Step 1: Write `src/types.ts`**

```ts
/**
 * Provider-agnostic evaluation DTOs. `GateThresholds` and `GateViolation` are
 * intentionally duplicated from `tasks-braintrust` and `tasks-langsmith`: a
 * vendor pack must never depend on a capability pack (that inverts ADR-0013's
 * direction), and ADR-0014 keeps DTOs out of `tasks-core`, which holds
 * mechanism only. Twelve lines of triplication is the cost of a correct
 * dependency graph. See ADR-0032.
 */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type EvalTracker = "braintrust" | "langsmith";

/**
 * Where an evaluation lives. A discriminated union rather than ADR-0006's
 * `provider/model` string: eval trackers have structurally different
 * coordinates (Braintrust experiments hang off a `projectId`, LangSmith's off a
 * `datasetId`), so a flat prefixed string would lie about what it identifies.
 */
export type EvalTarget =
  | { tracker: "braintrust"; projectId: string; comparisonExperimentId?: string }
  | { tracker: "langsmith"; datasetId: string };

/** Threshold set a release gate evaluates against. An absent field is not checked. */
export interface GateThresholds {
  minimumScores?: Record<string, number>;
  maximumErrorRate?: number;
  minimumReviewed?: number;
}

/** One unmet gate condition. `actual` is `null` when the metric is missing. */
export interface GateViolation {
  metric: string;
  actual: number | null;
  operator: ">=" | "<=";
  threshold: number;
}

/** One normalized score. `sampleCount` is null when the tracker does not report it. */
export interface EvalScore {
  value: number | null;
  sampleCount: number | null;
}

/**
 * The normalized experiment summary — the abstraction that earns this pack.
 * Braintrust returns nested score/metric summaries; LangSmith returns flat
 * stats plus feedback aggregates. `eval.gate` reads only this shape, so the
 * threshold logic is written once. Fields a tracker does not report are `null`
 * rather than invented.
 */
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

/** One dataset row / example, in the agnostic shape. */
export interface EvalRow {
  id?: string;
  input: JsonValue;
  expected?: JsonValue;
  metadata?: JsonObject;
}

/** One logged experiment result. */
export interface EvalResultRow {
  id?: string;
  input: JsonValue;
  output: JsonValue;
  expected?: JsonValue;
  scores?: Record<string, number>;
  metadata?: JsonObject;
}

export interface EnsureDatasetInput {
  target: EvalTarget;
  name: string;
  description?: string;
}
export interface EvalDatasetResult {
  tracker: EvalTracker;
  id: string;
  name: string;
}

export interface UpsertRowsInput {
  target: EvalTarget;
  datasetId: string;
  rows: EvalRow[];
}
export interface UpsertRowsResult {
  tracker: EvalTracker;
  rowIds: string[];
}

export interface ListRowsInput {
  target: EvalTarget;
  datasetId: string;
  limit?: number;
}
export interface ListRowsResult {
  tracker: EvalTracker;
  rows: EvalRow[];
}

export interface EnsureExperimentInput {
  target: EvalTarget;
  name: string;
  description?: string;
}
export interface EvalExperimentResult {
  tracker: EvalTracker;
  id: string;
  name: string;
}

export interface LogResultsInput {
  target: EvalTarget;
  experimentId: string;
  rows: EvalResultRow[];
}
export interface LogResultsResult {
  tracker: EvalTracker;
  rowIds: string[];
}

export interface SummarizeInput {
  target: EvalTarget;
  experimentId: string;
  experimentName?: string;
  /** Braintrust only: the score key whose human-review progress to read. */
  reviewScoreKey?: string;
}

export interface GateInput extends SummarizeInput {
  thresholds: GateThresholds;
}
export interface GateResult {
  passed: true;
  summary: EvalSummary;
}

export interface AddFeedbackInput {
  target: EvalTarget;
  experimentId: string;
  rowId: string;
  scores?: Record<string, number>;
  comment?: string;
}
export interface AddFeedbackResult {
  tracker: EvalTracker;
  rowId: string;
}
```

- [ ] **Step 2: Re-export from `index.ts`**

```ts
// @render-lab/tasks-eval — provider-agnostic evaluation tasks (ADR-0030 facade).
export type * from "./types.js";
```

- [ ] **Step 3: Verify it type-checks**

Run:
```bash
pnpm -C packages/tasks-eval typecheck
```
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/tasks-eval
git commit -m "feat(eval): add provider-agnostic evaluation DTOs"
```

---

### Task 3: The normalizer — the heart of the facade

**Files:**
- Create: `packages/tasks-eval/src/normalize.ts`
- Test: `packages/tasks-eval/test/normalize.test.ts`

**Interfaces:**
- Consumes: `EvalSummary`, `EvalScore`, `EvalTracker` from `src/types.ts` (Task 2).
- Produces:
  - `normalizeBraintrust(summary: ExperimentSummaryDTO, reviewedCount: number | null): EvalSummary`
  - `normalizeLangSmith(stats: ExperimentStatsDTO, experimentName: string): EvalSummary`

  `src/summarize.ts` (Task 5) and `src/gate.ts` (Task 6) both call these. No `task()` call in this file — it is a utility module like `retry.ts`.

- [ ] **Step 1: Write the failing test**

Create `packages/tasks-eval/test/normalize.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { normalizeBraintrust, normalizeLangSmith } from "../src/normalize.js";
import type { ExperimentSummaryDTO } from "@render-lab/tasks-braintrust";
import type { ExperimentStatsDTO } from "@render-lab/tasks-langsmith";

const btSummary: ExperimentSummaryDTO = {
  projectName: "proj",
  experimentName: "exp-1",
  experimentId: "e1",
  experimentUrl: "https://braintrust.dev/exp/e1",
  comparisonExperimentName: null,
  scores: {
    accuracy: { score: 0.91, diff: 0.02, improvements: 3, regressions: 1 },
    missing: { score: null, diff: null, improvements: 0, regressions: 0 },
  },
  metrics: {
    error_rate: { metric: 0.03, unit: "percent" },
  },
};

const lsStats: ExperimentStatsDTO = {
  experimentId: "e2",
  runCount: 120,
  errorRate: 0.04,
  latencyP50: 210,
  latencyP99: 900,
  totalTokens: 45_000,
  totalCost: 1.23,
  feedback: {
    accuracy: { key: "accuracy", count: 118, mean: 0.88 },
    empty: { key: "empty", count: 0, mean: null },
  },
};

describe("normalizeBraintrust", () => {
  it("maps nested scores and the error_rate metric onto EvalSummary", () => {
    const result = normalizeBraintrust(btSummary, 42);
    expect(result).toEqual({
      tracker: "braintrust",
      experimentId: "e1",
      experimentName: "exp-1",
      url: "https://braintrust.dev/exp/e1",
      runCount: null,
      errorRate: 0.03,
      scores: {
        accuracy: { value: 0.91, sampleCount: null },
        missing: { value: null, sampleCount: null },
      },
      reviewedCount: 42,
    });
  });

  it("reports a null errorRate when the error_rate metric is absent", () => {
    const withoutMetric: ExperimentSummaryDTO = { ...btSummary, metrics: {} };
    expect(normalizeBraintrust(withoutMetric, null).errorRate).toBeNull();
  });
});

describe("normalizeLangSmith", () => {
  it("maps flat stats and feedback means onto EvalSummary", () => {
    const result = normalizeLangSmith(lsStats, "exp-2");
    expect(result).toEqual({
      tracker: "langsmith",
      experimentId: "e2",
      experimentName: "exp-2",
      url: null,
      runCount: 120,
      errorRate: 0.04,
      scores: {
        accuracy: { value: 0.88, sampleCount: 118 },
        empty: { value: null, sampleCount: 0 },
      },
      reviewedCount: null,
    });
  });
});

describe("both normalizers", () => {
  it("produce the same key set, so gate logic is tracker-blind", () => {
    const a = normalizeBraintrust(btSummary, null);
    const b = normalizeLangSmith(lsStats, "exp-2");
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm -C packages/tasks-eval test`
Expected: FAIL — cannot resolve `../src/normalize.js`.

- [ ] **Step 3: Write the implementation**

Create `packages/tasks-eval/src/normalize.ts`:
```ts
import type { ExperimentSummaryDTO } from "@render-lab/tasks-braintrust";
import type { ExperimentStatsDTO } from "@render-lab/tasks-langsmith";
import type { EvalScore, EvalSummary } from "./types.js";

/**
 * Braintrust's key for the error-rate metric inside `ExperimentSummaryDTO.metrics`.
 * LangSmith reports the same quantity as a first-class `errorRate` field.
 */
const BRAINTRUST_ERROR_RATE_METRIC = "error_rate";

/**
 * Map a Braintrust experiment summary onto the agnostic shape.
 *
 * Braintrust nests each score as `{ score, diff, improvements, regressions }`;
 * only `score` is portable, and it reports no per-score sample count, so
 * `sampleCount` is null. It also reports no run count. `reviewedCount` comes
 * from a separate `getReviewProgress` read and is passed in rather than fetched
 * here, so this module stays pure and testable without a port.
 */
export function normalizeBraintrust(
  summary: ExperimentSummaryDTO,
  reviewedCount: number | null,
): EvalSummary {
  const scores: Record<string, EvalScore> = {};
  for (const [key, value] of Object.entries(summary.scores)) {
    scores[key] = { value: value.score, sampleCount: null };
  }
  const errorRateMetric = summary.metrics[BRAINTRUST_ERROR_RATE_METRIC];
  return {
    tracker: "braintrust",
    experimentId: summary.experimentId,
    experimentName: summary.experimentName,
    url: summary.experimentUrl,
    runCount: null,
    errorRate: errorRateMetric?.metric ?? null,
    scores,
    reviewedCount,
  };
}

/**
 * Map LangSmith experiment stats onto the agnostic shape.
 *
 * LangSmith reports scores as feedback aggregates (`mean` + `count`), so both
 * `value` and `sampleCount` are populated. It returns no experiment URL, and
 * its stats are not experiment-name-bearing, so the caller's name is threaded
 * through. `reviewedCount` is always null: LangSmith review is queue-scoped,
 * not experiment-scoped, so there is nothing to read from an experiment id
 * alone (see ADR-0032 on why `awaitReview` is not part of this facade).
 */
export function normalizeLangSmith(
  stats: ExperimentStatsDTO,
  experimentName: string,
): EvalSummary {
  const scores: Record<string, EvalScore> = {};
  for (const [key, value] of Object.entries(stats.feedback)) {
    scores[key] = { value: value.mean, sampleCount: value.count };
  }
  return {
    tracker: "langsmith",
    experimentId: stats.experimentId,
    experimentName,
    url: null,
    runCount: stats.runCount,
    errorRate: stats.errorRate,
    scores,
    reviewedCount: null,
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-eval test`
Expected: PASS, 4 tests.

- [ ] **Step 5: Confirm the vendor packs export the types this imports**

Run:
```bash
grep -n "ExperimentSummaryDTO" packages/tasks-braintrust/src/index.ts
grep -n "ExperimentStatsDTO" packages/tasks-langsmith/src/index.ts
```
Expected: both re-exported. If either is missing, add the type re-export to that package's `index.ts` (a type-only export — it registers nothing) and commit it as part of this task.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-eval
git commit -m "feat(eval): normalize braintrust and langsmith summaries onto EvalSummary"
```

---

### Task 4: Retry policy and the deps port

**Files:**
- Create: `packages/tasks-eval/src/retry.ts`
- Create: `packages/tasks-eval/src/client.ts`
- Test: `packages/tasks-eval/test/retry.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  - `EVAL_RETRY: Retry`, `EVAL_NO_RETRY: Retry`
  - `EvalDeps { braintrust: BraintrustDeps; langsmith: LangSmithDeps }`
  - `defaultDeps: EvalDeps`

  Every task file from Task 5 on imports these.

- [ ] **Step 1: Write `src/retry.ts`**

```ts
import type { Retry } from "@renderinc/sdk/workflows";

/**
 * General retry for facade calls whose replay is convergent: find-or-create
 * (`ensureDataset`, `ensureExperiment`), stable-row writes (`upsertRows`,
 * `logResults`), convergent updates (`addFeedback`), and reads (`listRows`,
 * `summarize`). Backoff over ~1s, 2s, 4s.
 *
 * This pack is the single retry owner for facade calls (ADR-0005, ADR-0030):
 * it delegates to the vendor packs' `*Impl` functions, never their wrapped
 * tasks, so the vendor retry policies do not also fire. Vendor SDK retries are
 * off inside those packs already.
 */
export const EVAL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries, used only for `eval.gate`. An unmet quality threshold is a
 * terminal release decision, not a transient vendor error — retrying it would
 * just re-read the same failing summary three more times.
 */
export const EVAL_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
```

- [ ] **Step 2: Write `src/client.ts`**

```ts
import {
  defaultDeps as braintrustDefaultDeps,
  type BraintrustDeps,
} from "@render-lab/tasks-braintrust";
import {
  defaultDeps as langsmithDefaultDeps,
  type LangSmithDeps,
} from "@render-lab/tasks-langsmith";

/**
 * The facade's injected deps are simply the two vendor packs' own deps.
 *
 * This is deliberate: tests reuse the existing `BraintrustPort` / `LangSmithPort`
 * fakes rather than inventing a third fake shape, and there is no new transport
 * or credential to own here — the vendor packs read their own env lazily at
 * first use (ADR-0007), so importing `tasks-eval` requires neither key until a
 * task actually runs against that tracker.
 */
export interface EvalDeps {
  braintrust: BraintrustDeps;
  langsmith: LangSmithDeps;
}

export const defaultDeps: EvalDeps = {
  braintrust: braintrustDefaultDeps,
  langsmith: langsmithDefaultDeps,
};

export type { BraintrustDeps, LangSmithDeps };
```

- [ ] **Step 3: Write the failing test**

Create `packages/tasks-eval/test/retry.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { EVAL_NO_RETRY, EVAL_RETRY } from "../src/retry.js";

describe("eval retry policies", () => {
  it("retries convergent calls with exponential backoff", () => {
    expect(EVAL_RETRY).toEqual({
      maxRetries: 3,
      waitDurationMs: 1_000,
      backoffScaling: 2,
    });
  });

  it("never retries the gate, because a failed threshold is terminal", () => {
    expect(EVAL_NO_RETRY.maxRetries).toBe(0);
  });
});
```

- [ ] **Step 4: Run the tests**

Run: `pnpm -C packages/tasks-eval test`
Expected: PASS.

- [ ] **Step 5: Verify the vendor packs export `defaultDeps` and their deps types**

Run:
```bash
grep -n "defaultDeps\|BraintrustDeps" packages/tasks-braintrust/src/index.ts
grep -n "defaultDeps\|LangSmithDeps" packages/tasks-langsmith/src/index.ts
```
Expected: both exported. If a pack exports `defaultDeps` only from `./client.js` and not from `index.ts`, import it from the subpath instead — `@render-lab/tasks-braintrust/client` — which the `"./*"` exports map already allows. Do not add a root re-export that would change either pack's public API.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-eval
git commit -m "feat(eval): add retry policies and the two-vendor deps port"
```

---

### Task 5: `eval.summarize` — the first delegating task

**Files:**
- Create: `packages/tasks-eval/src/summarize.ts`
- Modify: `packages/tasks-eval/src/index.ts`
- Test: `packages/tasks-eval/test/summarize.test.ts`

**Interfaces:**
- Consumes: `EvalSummary`, `SummarizeInput`, `EvalTarget` (Task 2); `normalizeBraintrust`, `normalizeLangSmith` (Task 3); `EVAL_RETRY`, `EvalDeps`, `defaultDeps` (Task 4).
- Produces:
  - `summarizeImpl(ctx: TaskContext, input: SummarizeInput, deps?: EvalDeps): Promise<EvalSummary>`
  - `summarize` — the wrapped task, name `eval.summarize`

  `src/gate.ts` (Task 6) calls `summarizeImpl` directly.

- [ ] **Step 1: Write the failing test**

Create `packages/tasks-eval/test/summarize.test.ts`:
```ts
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { summarizeImpl } from "../src/summarize.js";
import { summarize } from "../src/index.js";
import { EVAL_RETRY } from "../src/retry.js";
import type { EvalDeps } from "../src/client.js";

// An un-stubbed port method throws, matching the repo's fakeDeps convention: a
// test that reaches an unexpected vendor call fails loudly instead of getting
// undefined.
function fakeDeps(overrides: {
  braintrust?: Partial<Record<string, unknown>>;
  langsmith?: Partial<Record<string, unknown>>;
} = {}): EvalDeps {
  const trap = (name: string) => () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    braintrust: {
      braintrust: {
        summarizeExperiment: trap("braintrust.summarizeExperiment"),
        getReviewProgress: trap("braintrust.getReviewProgress"),
        ...overrides.braintrust,
      },
    },
    langsmith: {
      langsmith: {
        getExperimentStats: trap("langsmith.getExperimentStats"),
        ...overrides.langsmith,
      },
    },
  } as unknown as EvalDeps;
}

describe("eval.summarize", () => {
  it("delegates to braintrust and returns a normalized summary", async () => {
    const summarizeExperiment = vi.fn().mockResolvedValue({
      projectName: "p",
      experimentName: "exp-1",
      experimentId: "e1",
      experimentUrl: "https://braintrust.dev/exp/e1",
      comparisonExperimentName: null,
      scores: { accuracy: { score: 0.9, diff: null, improvements: 0, regressions: 0 } },
      metrics: { error_rate: { metric: 0.01, unit: "percent" } },
    });

    const result = await summarizeImpl(
      fakeCtx(),
      { target: { tracker: "braintrust", projectId: "p1" }, experimentId: "e1" },
      fakeDeps({ braintrust: { summarizeExperiment } }),
    );

    expect(summarizeExperiment).toHaveBeenCalledWith({ experimentId: "e1" });
    expect(result.tracker).toBe("braintrust");
    expect(result.scores.accuracy).toEqual({ value: 0.9, sampleCount: null });
    expect(result.errorRate).toBe(0.01);
    expect(result.reviewedCount).toBeNull();
  });

  it("passes comparisonExperimentId through to braintrust when set", async () => {
    const summarizeExperiment = vi.fn().mockResolvedValue({
      projectName: "p",
      experimentName: "exp-1",
      experimentId: "e1",
      experimentUrl: null,
      comparisonExperimentName: "base",
      scores: {},
      metrics: {},
    });

    await summarizeImpl(
      fakeCtx(),
      {
        target: { tracker: "braintrust", projectId: "p1", comparisonExperimentId: "e0" },
        experimentId: "e1",
      },
      fakeDeps({ braintrust: { summarizeExperiment } }),
    );

    expect(summarizeExperiment).toHaveBeenCalledWith({
      experimentId: "e1",
      comparisonExperimentId: "e0",
    });
  });

  it("reads braintrust review progress only when reviewScoreKey is set", async () => {
    const summarizeExperiment = vi.fn().mockResolvedValue({
      projectName: "p",
      experimentName: "exp-1",
      experimentId: "e1",
      experimentUrl: null,
      comparisonExperimentName: null,
      scores: {},
      metrics: {},
    });
    const getReviewProgress = vi.fn().mockResolvedValue({
      experimentId: "e1",
      scoreKey: "human",
      reviewed: 17,
      total: 20,
      pending: 3,
      complete: false,
    });

    const result = await summarizeImpl(
      fakeCtx(),
      {
        target: { tracker: "braintrust", projectId: "p1" },
        experimentId: "e1",
        reviewScoreKey: "human",
      },
      fakeDeps({ braintrust: { summarizeExperiment, getReviewProgress } }),
    );

    expect(getReviewProgress).toHaveBeenCalledWith({
      experimentId: "e1",
      scoreKey: "human",
    });
    expect(result.reviewedCount).toBe(17);
  });

  it("delegates to langsmith and threads the caller's experiment name", async () => {
    const getExperimentStats = vi.fn().mockResolvedValue({
      experimentId: "e2",
      runCount: 10,
      errorRate: 0.2,
      latencyP50: null,
      latencyP99: null,
      totalTokens: null,
      totalCost: null,
      feedback: { accuracy: { key: "accuracy", count: 10, mean: 0.7 } },
    });

    const result = await summarizeImpl(
      fakeCtx(),
      {
        target: { tracker: "langsmith", datasetId: "ds1" },
        experimentId: "e2",
        experimentName: "exp-2",
      },
      fakeDeps({ langsmith: { getExperimentStats } }),
    );

    expect(getExperimentStats).toHaveBeenCalledWith({ experimentId: "e2" });
    expect(result.tracker).toBe("langsmith");
    expect(result.experimentName).toBe("exp-2");
    expect(result.scores.accuracy).toEqual({ value: 0.7, sampleCount: 10 });
    expect(result.runCount).toBe(10);
  });

  it("rejects reviewScoreKey on a langsmith target instead of ignoring it", async () => {
    await expect(
      summarizeImpl(
        fakeCtx(),
        {
          target: { tracker: "langsmith", datasetId: "ds1" },
          experimentId: "e2",
          reviewScoreKey: "human",
        },
        fakeDeps(),
      ),
    ).rejects.toThrow(/reviewScoreKey is Braintrust-only/);
  });

  it("registers under the eval namespace with the convergent retry", () => {
    expect(summarize.name).toBe("eval.summarize");
    expect(summarize.retry).toEqual(EVAL_RETRY);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm -C packages/tasks-eval test`
Expected: FAIL — cannot resolve `../src/summarize.js`.

- [ ] **Step 3: Write the implementation**

Create `packages/tasks-eval/src/summarize.ts`:
```ts
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { summarizeExperimentImpl as braintrustSummarize } from "@render-lab/tasks-braintrust/summarizeExperiment";
import { getReviewProgressImpl as braintrustReviewProgress } from "@render-lab/tasks-braintrust/getReviewProgress";
import { getExperimentStatsImpl as langsmithStats } from "@render-lab/tasks-langsmith/getExperimentStats";
import { defaultDeps, type EvalDeps } from "./client.js";
import { normalizeBraintrust, normalizeLangSmith } from "./normalize.js";
import { EVAL_RETRY } from "./retry.js";
import type { EvalSummary, SummarizeInput } from "./types.js";

/**
 * Raw implementation of eval.summarize. Reads one experiment from whichever
 * tracker the target names and returns the normalized `EvalSummary`.
 *
 * Delegation goes to each vendor pack's `*Impl`, never its wrapped task
 * (ADR-0030), so this is one durable run rather than `eval.summarize` plus a
 * nested `braintrust.summarizeExperiment` subtask, and `EVAL_RETRY` is the only
 * retry policy in play.
 */
export async function summarizeImpl(
  ctx: TaskContext,
  input: SummarizeInput,
  deps: EvalDeps = defaultDeps,
): Promise<EvalSummary> {
  switch (input.target.tracker) {
    case "braintrust": {
      const summary = await braintrustSummarize(
        ctx,
        {
          experimentId: input.experimentId,
          ...(input.target.comparisonExperimentId !== undefined
            ? { comparisonExperimentId: input.target.comparisonExperimentId }
            : {}),
        },
        deps.braintrust,
      );
      let reviewedCount: number | null = null;
      if (input.reviewScoreKey !== undefined) {
        const progress = await braintrustReviewProgress(
          ctx,
          { experimentId: input.experimentId, scoreKey: input.reviewScoreKey },
          deps.braintrust,
        );
        reviewedCount = progress.reviewed;
      }
      return normalizeBraintrust(summary, reviewedCount);
    }
    case "langsmith": {
      // Fail loudly rather than silently dropping the option: LangSmith review
      // is queue-scoped, so there is no experiment-scoped progress to read.
      if (input.reviewScoreKey !== undefined) {
        throw new Error(
          "eval.summarize: reviewScoreKey is Braintrust-only. LangSmith review is " +
            "queue-scoped, so review progress cannot be read from an experiment id. " +
            "Use langsmith.awaitReview directly.",
        );
      }
      const stats = await langsmithStats(
        ctx,
        { experimentId: input.experimentId },
        deps.langsmith,
      );
      return normalizeLangSmith(stats, input.experimentName ?? stats.experimentId);
    }
    default: {
      const exhaustive: never = input.target;
      throw new Error(`Unhandled eval tracker: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Read one experiment's scores and metrics as a tracker-agnostic summary. */
export const summarize = task(
  { name: "eval.summarize", retry: EVAL_RETRY },
  summarizeImpl,
);
```

- [ ] **Step 4: Verify the vendor packs expose those impl subpaths**

Run:
```bash
ls packages/tasks-braintrust/dist/summarizeExperiment.d.ts packages/tasks-braintrust/dist/getReviewProgress.d.ts packages/tasks-langsmith/dist/getExperimentStats.d.ts
```
Expected: all three exist (the `"./*"` exports map in each `package.json` makes them importable). If the packs are not built yet, run `pnpm -r build` first. If you prefer root imports, `import { summarizeExperimentImpl } from "@render-lab/tasks-braintrust"` also works when `index.ts` re-exports it — but the subpath import is narrower and avoids pulling the whole registration surface into the module graph.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-eval test`
Expected: PASS, all 6 `eval.summarize` tests plus the earlier suites.

- [ ] **Step 6: Re-export from `index.ts`**

```ts
// @render-lab/tasks-eval — provider-agnostic evaluation tasks (ADR-0030 facade).
export type * from "./types.js";
export { EVAL_NO_RETRY, EVAL_RETRY } from "./retry.js";
export { defaultDeps, type EvalDeps } from "./client.js";
export { normalizeBraintrust, normalizeLangSmith } from "./normalize.js";
export { summarize, summarizeImpl } from "./summarize.js";
```

- [ ] **Step 7: Commit**

```bash
git add packages/tasks-eval
git commit -m "feat(eval): add eval.summarize delegating to both tracker impls"
```

---

### Task 6: `eval.gate` — the logic that was duplicated

**Files:**
- Create: `packages/tasks-eval/src/gate.ts`
- Modify: `packages/tasks-eval/src/index.ts`
- Test: `packages/tasks-eval/test/gate.test.ts`

**Interfaces:**
- Consumes: `GateInput`, `GateResult`, `GateViolation`, `GateThresholds`, `EvalSummary` (Task 2); `summarizeImpl` (Task 5); `EVAL_NO_RETRY`, `EvalDeps`, `defaultDeps` (Task 4).
- Produces:
  - `evaluateThresholds(summary: EvalSummary, thresholds: GateThresholds): GateViolation[]` — exported for direct unit testing
  - `gateImpl(ctx, input: GateInput, deps?: EvalDeps): Promise<GateResult>`
  - `gate` — the wrapped task, name `eval.gate`

- [ ] **Step 1: Write the failing test**

Create `packages/tasks-eval/test/gate.test.ts`:
```ts
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { evaluateThresholds, gateImpl } from "../src/gate.js";
import { gate } from "../src/index.js";
import { EVAL_NO_RETRY } from "../src/retry.js";
import type { EvalDeps } from "../src/client.js";
import type { EvalSummary } from "../src/types.js";

const summary: EvalSummary = {
  tracker: "braintrust",
  experimentId: "e1",
  experimentName: "exp-1",
  url: null,
  runCount: null,
  errorRate: 0.02,
  scores: {
    accuracy: { value: 0.91, sampleCount: null },
    absent: { value: null, sampleCount: null },
  },
  reviewedCount: 12,
};

describe("evaluateThresholds", () => {
  it("returns no violations when every threshold is met", () => {
    expect(
      evaluateThresholds(summary, {
        minimumScores: { accuracy: 0.9 },
        maximumErrorRate: 0.05,
        minimumReviewed: 10,
      }),
    ).toEqual([]);
  });

  it("reports a score below its minimum", () => {
    expect(evaluateThresholds(summary, { minimumScores: { accuracy: 0.95 } })).toEqual([
      { metric: "accuracy", actual: 0.91, operator: ">=", threshold: 0.95 },
    ]);
  });

  it("reports a missing score as a null actual rather than passing it", () => {
    expect(evaluateThresholds(summary, { minimumScores: { absent: 0.5 } })).toEqual([
      { metric: "absent", actual: null, operator: ">=", threshold: 0.5 },
    ]);
  });

  it("reports a score key the tracker never returned", () => {
    expect(evaluateThresholds(summary, { minimumScores: { nope: 0.5 } })).toEqual([
      { metric: "nope", actual: null, operator: ">=", threshold: 0.5 },
    ]);
  });

  it("reports an error rate above its maximum", () => {
    expect(evaluateThresholds(summary, { maximumErrorRate: 0.01 })).toEqual([
      { metric: "error_rate", actual: 0.02, operator: "<=", threshold: 0.01 },
    ]);
  });

  it("reports too few reviewed rows", () => {
    expect(evaluateThresholds(summary, { minimumReviewed: 20 })).toEqual([
      { metric: "reviewed", actual: 12, operator: ">=", threshold: 20 },
    ]);
  });

  it("accumulates every violation rather than stopping at the first", () => {
    const violations = evaluateThresholds(summary, {
      minimumScores: { accuracy: 0.99 },
      maximumErrorRate: 0.001,
      minimumReviewed: 100,
    });
    expect(violations).toHaveLength(3);
  });

  it("checks nothing when no thresholds are supplied", () => {
    expect(evaluateThresholds(summary, {})).toEqual([]);
  });
});

describe("eval.gate", () => {
  function depsReturning(overrides: Record<string, unknown>): EvalDeps {
    return {
      braintrust: { braintrust: overrides },
      langsmith: { langsmith: {} },
    } as unknown as EvalDeps;
  }

  it("returns passed: true with the summary when the gate holds", async () => {
    const summarizeExperiment = vi.fn().mockResolvedValue({
      projectName: "p",
      experimentName: "exp-1",
      experimentId: "e1",
      experimentUrl: null,
      comparisonExperimentName: null,
      scores: { accuracy: { score: 0.95, diff: null, improvements: 0, regressions: 0 } },
      metrics: { error_rate: { metric: 0.0, unit: "percent" } },
    });

    const result = await gateImpl(
      fakeCtx(),
      {
        target: { tracker: "braintrust", projectId: "p1" },
        experimentId: "e1",
        thresholds: { minimumScores: { accuracy: 0.9 } },
      },
      depsReturning({ summarizeExperiment }),
    );

    expect(result.passed).toBe(true);
    expect(result.summary.experimentId).toBe("e1");
  });

  it("throws with the serialized violations when the gate fails", async () => {
    const summarizeExperiment = vi.fn().mockResolvedValue({
      projectName: "p",
      experimentName: "exp-1",
      experimentId: "e1",
      experimentUrl: null,
      comparisonExperimentName: null,
      scores: { accuracy: { score: 0.5, diff: null, improvements: 0, regressions: 0 } },
      metrics: {},
    });

    await expect(
      gateImpl(
        fakeCtx(),
        {
          target: { tracker: "braintrust", projectId: "p1" },
          experimentId: "e1",
          thresholds: { minimumScores: { accuracy: 0.9 } },
        },
        depsReturning({ summarizeExperiment }),
      ),
    ).rejects.toThrow(/Release gate failed:/);
  });

  it("rejects minimumReviewed on a langsmith target instead of skipping it", async () => {
    const getExperimentStats = vi.fn().mockResolvedValue({
      experimentId: "e2",
      runCount: 1,
      errorRate: 0,
      latencyP50: null,
      latencyP99: null,
      totalTokens: null,
      totalCost: null,
      feedback: {},
    });

    await expect(
      gateImpl(
        fakeCtx(),
        {
          target: { tracker: "langsmith", datasetId: "ds1" },
          experimentId: "e2",
          thresholds: { minimumReviewed: 5 },
        },
        {
          braintrust: { braintrust: {} },
          langsmith: { langsmith: { getExperimentStats } },
        } as unknown as EvalDeps,
      ),
    ).rejects.toThrow(/minimumReviewed is not supported for langsmith/);
  });

  it("gates the same way for either tracker, given the same normalized scores", async () => {
    const thresholds = { minimumScores: { accuracy: 0.9 } };
    const btDeps = depsReturning({
      summarizeExperiment: vi.fn().mockResolvedValue({
        projectName: "p",
        experimentName: "exp",
        experimentId: "e1",
        experimentUrl: null,
        comparisonExperimentName: null,
        scores: { accuracy: { score: 0.95, diff: null, improvements: 0, regressions: 0 } },
        metrics: {},
      }),
    });
    const lsDeps = {
      braintrust: { braintrust: {} },
      langsmith: {
        langsmith: {
          getExperimentStats: vi.fn().mockResolvedValue({
            experimentId: "e2",
            runCount: 1,
            errorRate: 0,
            latencyP50: null,
            latencyP99: null,
            totalTokens: null,
            totalCost: null,
            feedback: { accuracy: { key: "accuracy", count: 1, mean: 0.95 } },
          }),
        },
      },
    } as unknown as EvalDeps;

    const bt = await gateImpl(
      fakeCtx(),
      { target: { tracker: "braintrust", projectId: "p" }, experimentId: "e1", thresholds },
      btDeps,
    );
    const ls = await gateImpl(
      fakeCtx(),
      { target: { tracker: "langsmith", datasetId: "d" }, experimentId: "e2", thresholds },
      lsDeps,
    );

    expect(bt.passed).toBe(true);
    expect(ls.passed).toBe(true);
  });

  it("never retries, because a failed threshold is terminal", () => {
    expect(gate.name).toBe("eval.gate");
    expect(gate.retry).toEqual(EVAL_NO_RETRY);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm -C packages/tasks-eval test`
Expected: FAIL — cannot resolve `../src/gate.js`.

- [ ] **Step 3: Write the implementation**

Create `packages/tasks-eval/src/gate.ts`:
```ts
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EvalDeps } from "./client.js";
import { EVAL_NO_RETRY } from "./retry.js";
import { summarizeImpl } from "./summarize.js";
import type {
  EvalSummary,
  GateInput,
  GateResult,
  GateThresholds,
  GateViolation,
} from "./types.js";

/**
 * Evaluate release thresholds against a normalized summary.
 *
 * This is the logic that `tasks-braintrust` and `tasks-langsmith` each carried
 * their own copy of. Because it reads only `EvalSummary`, it is written once
 * and is tracker-blind — the whole reason this capability pack exists
 * (ADR-0032). A missing or unreported metric yields a violation with
 * `actual: null` rather than silently passing.
 */
export function evaluateThresholds(
  summary: EvalSummary,
  thresholds: GateThresholds,
): GateViolation[] {
  const violations: GateViolation[] = [];

  for (const [key, threshold] of Object.entries(thresholds.minimumScores ?? {})) {
    const actual = summary.scores[key]?.value ?? null;
    if (actual === null || actual < threshold) {
      violations.push({ metric: key, actual, operator: ">=", threshold });
    }
  }

  if (thresholds.maximumErrorRate !== undefined) {
    const actual = summary.errorRate;
    if (actual === null || actual > thresholds.maximumErrorRate) {
      violations.push({
        metric: "error_rate",
        actual,
        operator: "<=",
        threshold: thresholds.maximumErrorRate,
      });
    }
  }

  if (thresholds.minimumReviewed !== undefined) {
    const actual = summary.reviewedCount;
    if (actual === null || actual < thresholds.minimumReviewed) {
      violations.push({
        metric: "reviewed",
        actual,
        operator: ">=",
        threshold: thresholds.minimumReviewed,
      });
    }
  }

  return violations;
}

/**
 * Raw implementation of eval.gate. Reads one experiment summary and evaluates
 * the release thresholds against it — it never polls or mutates tracker state.
 * Returns only when every threshold passes; otherwise throws
 * `Release gate failed:` with the JSON-serialized `GateViolation[]`.
 *
 * Runs under EVAL_NO_RETRY: an unmet quality threshold is a terminal release
 * decision, not a transient vendor error.
 */
export async function gateImpl(
  ctx: TaskContext,
  input: GateInput,
  deps: EvalDeps = defaultDeps,
): Promise<GateResult> {
  // `minimumReviewed` needs a reviewed count, which only Braintrust reports per
  // experiment. Rejecting is the safe failure: silently skipping a release
  // threshold is how a bad build ships.
  if (
    input.thresholds.minimumReviewed !== undefined &&
    input.target.tracker === "langsmith"
  ) {
    throw new Error(
      "eval.gate: minimumReviewed is not supported for langsmith targets. LangSmith " +
        "review is queue-scoped, so reviewed counts cannot be read from an experiment " +
        "id. Gate on scores/error rate here and use langsmith.awaitReview for review.",
    );
  }

  const summary = await summarizeImpl(
    ctx,
    {
      target: input.target,
      experimentId: input.experimentId,
      ...(input.experimentName !== undefined
        ? { experimentName: input.experimentName }
        : {}),
      ...(input.reviewScoreKey !== undefined
        ? { reviewScoreKey: input.reviewScoreKey }
        : {}),
    },
    deps,
  );

  const violations = evaluateThresholds(summary, input.thresholds);
  if (violations.length > 0) {
    throw new Error(`Release gate failed: ${JSON.stringify(violations)}`);
  }

  return { passed: true, summary };
}

/** Fail the run unless an experiment clears every release threshold. */
export const gate = task({ name: "eval.gate", retry: EVAL_NO_RETRY }, gateImpl);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-eval test`
Expected: PASS, 13 new tests.

- [ ] **Step 5: Re-export from `index.ts`**

Add to `packages/tasks-eval/src/index.ts`:
```ts
export { evaluateThresholds, gate, gateImpl } from "./gate.js";
```

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-eval
git commit -m "feat(eval): add eval.gate with tracker-blind threshold evaluation"
```

---

### Task 7: The five remaining delegating tasks

**Files:**
- Create: `packages/tasks-eval/src/ensureDataset.ts`
- Create: `packages/tasks-eval/src/upsertRows.ts`
- Create: `packages/tasks-eval/src/listRows.ts`
- Create: `packages/tasks-eval/src/ensureExperiment.ts`
- Create: `packages/tasks-eval/src/logResults.ts`
- Create: `packages/tasks-eval/src/addFeedback.ts`
- Modify: `packages/tasks-eval/src/index.ts`
- Test: `packages/tasks-eval/test/tasks.test.ts`

**Interfaces:**
- Consumes: all types from Task 2; `EVAL_RETRY`, `EvalDeps`, `defaultDeps` from Task 4.
- Produces: `ensureDatasetImpl`/`ensureDataset`, `upsertRowsImpl`/`upsertRows`, `listRowsImpl`/`listRows`, `ensureExperimentImpl`/`ensureExperiment`, `logResultsImpl`/`logResults`, `addFeedbackImpl`/`addFeedback` — task names `eval.ensureDataset`, `eval.upsertRows`, `eval.listRows`, `eval.ensureExperiment`, `eval.logResults`, `eval.addFeedback`, all under `EVAL_RETRY`.

Each of these follows the exact same shape as `src/summarize.ts` from Task 5: a `switch` on `input.target.tracker`, delegating to the vendor pack's `*Impl` with `deps.braintrust` or `deps.langsmith`, mapping the vendor DTO to the agnostic result, and an exhaustiveness `default` branch. The per-task vendor mapping:

| `eval.*` task | Braintrust impl | LangSmith impl | Mapping note |
| --- | --- | --- | --- |
| `ensureDataset` | `ensureDatasetImpl` (needs `projectId` from the target) | `ensureDatasetImpl` (no project scope) | return `{ tracker, id, name }` |
| `upsertRows` | `upsertDatasetRowsImpl` | `upsertExamplesImpl` | `EvalRow.input`/`expected`/`metadata` map to both packs' row shapes directly |
| `listRows` | `listDatasetRowsImpl` | `listExamplesImpl` | both return `{ rows }`; map back to `EvalRow[]` |
| `ensureExperiment` | `ensureExperimentImpl` (needs `projectId`) | `ensureExperimentImpl` (needs `datasetId`) | this is exactly why `EvalTarget` is a union |
| `logResults` | `logExperimentResultsImpl` | `logExperimentRunsImpl` | LangSmith runs need a `runType`; default to `"chain"` |
| `addFeedback` | `addFeedbackImpl` | `addFeedbackImpl` | closest to identical of the six |

- [ ] **Step 1: Read both vendor packs' exact input types before writing any mapping**

Run:
```bash
sed -n '33,80p' packages/tasks-braintrust/src/types.ts
sed -n '33,80p' packages/tasks-langsmith/src/types.ts
grep -n "RunType" -A 10 packages/tasks-langsmith/src/types.ts
```
Do not guess field names from the table above — read them. Where a vendor requires a field the agnostic DTO does not carry (LangSmith's `runType`), pick the documented default and comment why.

- [ ] **Step 2: Write the failing test for `eval.ensureExperiment`, the one that most exercises `EvalTarget`**

Create `packages/tasks-eval/test/tasks.test.ts`:
```ts
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ensureExperimentImpl } from "../src/ensureExperiment.js";
import { ensureExperiment } from "../src/index.js";
import { EVAL_RETRY } from "../src/retry.js";
import type { EvalDeps } from "../src/client.js";

describe("eval.ensureExperiment", () => {
  it("scopes a braintrust experiment by projectId", async () => {
    const impl = vi.fn().mockResolvedValue({
      id: "e1",
      projectId: "p1",
      name: "exp",
      description: null,
      baseExperimentId: null,
    });
    const result = await ensureExperimentImpl(
      fakeCtx(),
      { target: { tracker: "braintrust", projectId: "p1" }, name: "exp" },
      {
        braintrust: { braintrust: { ensureExperiment: impl } },
        langsmith: { langsmith: {} },
      } as unknown as EvalDeps,
    );
    expect(impl).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "p1", name: "exp" }),
    );
    expect(result).toEqual({ tracker: "braintrust", id: "e1", name: "exp" });
  });

  it("scopes a langsmith experiment by datasetId", async () => {
    const impl = vi.fn().mockResolvedValue({
      id: "e2",
      name: "exp",
      datasetId: "ds1",
      description: null,
      referenceDatasetId: "ds1",
    });
    const result = await ensureExperimentImpl(
      fakeCtx(),
      { target: { tracker: "langsmith", datasetId: "ds1" }, name: "exp" },
      {
        braintrust: { braintrust: {} },
        langsmith: { langsmith: { ensureExperiment: impl } },
      } as unknown as EvalDeps,
    );
    expect(impl).toHaveBeenCalledWith(
      expect.objectContaining({ datasetId: "ds1", name: "exp" }),
    );
    expect(result).toEqual({ tracker: "langsmith", id: "e2", name: "exp" });
  });

  it("registers under the eval namespace with the convergent retry", () => {
    expect(ensureExperiment.name).toBe("eval.ensureExperiment");
    expect(ensureExperiment.retry).toEqual(EVAL_RETRY);
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm -C packages/tasks-eval test`
Expected: FAIL — cannot resolve `../src/ensureExperiment.js`.

- [ ] **Step 4: Implement `src/ensureExperiment.ts`**

```ts
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { ensureExperimentImpl as braintrustEnsureExperiment } from "@render-lab/tasks-braintrust/ensureExperiment";
import { ensureExperimentImpl as langsmithEnsureExperiment } from "@render-lab/tasks-langsmith/ensureExperiment";
import { defaultDeps, type EvalDeps } from "./client.js";
import { EVAL_RETRY } from "./retry.js";
import type { EnsureExperimentInput, EvalExperimentResult } from "./types.js";

/**
 * Raw implementation of eval.ensureExperiment — find-or-create an experiment on
 * the target tracker. This is the task that most justifies `EvalTarget` being a
 * union: Braintrust scopes experiments under a `projectId`, LangSmith under a
 * `datasetId`, and no single flat coordinate covers both honestly.
 *
 * Find-or-create is convergent on replay, so it runs under EVAL_RETRY.
 */
export async function ensureExperimentImpl(
  ctx: TaskContext,
  input: EnsureExperimentInput,
  deps: EvalDeps = defaultDeps,
): Promise<EvalExperimentResult> {
  switch (input.target.tracker) {
    case "braintrust": {
      const experiment = await braintrustEnsureExperiment(
        ctx,
        {
          projectId: input.target.projectId,
          name: input.name,
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
        },
        deps.braintrust,
      );
      return { tracker: "braintrust", id: experiment.id, name: experiment.name };
    }
    case "langsmith": {
      const experiment = await langsmithEnsureExperiment(
        ctx,
        {
          datasetId: input.target.datasetId,
          name: input.name,
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
        },
        deps.langsmith,
      );
      return { tracker: "langsmith", id: experiment.id, name: experiment.name };
    }
    default: {
      const exhaustive: never = input.target;
      throw new Error(`Unhandled eval tracker: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Find-or-create an experiment on the target tracker. */
export const ensureExperiment = task(
  { name: "eval.ensureExperiment", retry: EVAL_RETRY },
  ensureExperimentImpl,
);
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm -C packages/tasks-eval test`
Expected: PASS.

- [ ] **Step 6: Implement the other five, one at a time, test-first**

For each of `ensureDataset`, `upsertRows`, `listRows`, `logResults`, `addFeedback`: write its tests into `test/tasks.test.ts` first (two delegation cases — one per tracker — plus one registration assertion, exactly as above), run them to see them fail, then write the `src/<name>.ts` file following the `ensureExperiment.ts` shape verbatim, then re-run. Commit after each one.

Do not batch all five before testing. The whole point of the per-task cycle here is that the two vendor DTOs differ in small ways the table above does not capture, and the tests are where you find that out.

- [ ] **Step 7: Re-export everything from `index.ts`**

`packages/tasks-eval/src/index.ts` in full:
```ts
// @render-lab/tasks-eval — provider-agnostic evaluation tasks (ADR-0030 facade).
//
// Importing this module registers eight tasks under the `eval` namespace. The
// pack owns the normalized `EvalSummary` and the release-gate logic; each task
// delegates to `tasks-braintrust` / `tasks-langsmith` `*Impl` functions, so one
// `eval.*` call is one durable run with this pack as the sole retry owner.
export type * from "./types.js";
export { EVAL_NO_RETRY, EVAL_RETRY } from "./retry.js";
export { defaultDeps, type EvalDeps } from "./client.js";
export { normalizeBraintrust, normalizeLangSmith } from "./normalize.js";
export { ensureDataset, ensureDatasetImpl } from "./ensureDataset.js";
export { upsertRows, upsertRowsImpl } from "./upsertRows.js";
export { listRows, listRowsImpl } from "./listRows.js";
export { ensureExperiment, ensureExperimentImpl } from "./ensureExperiment.js";
export { logResults, logResultsImpl } from "./logResults.js";
export { summarize, summarizeImpl } from "./summarize.js";
export { evaluateThresholds, gate, gateImpl } from "./gate.js";
export { addFeedback, addFeedbackImpl } from "./addFeedback.js";
```

- [ ] **Step 8: Verify all eight task names register exactly once under `eval.`**

Run:
```bash
grep -rhoE 'name: "eval\.[a-zA-Z]+"' packages/tasks-eval/src/*.ts | sort
```
Expected exactly these eight lines, no duplicates:
```
name: "eval.addFeedback"
name: "eval.ensureDataset"
name: "eval.ensureExperiment"
name: "eval.gate"
name: "eval.listRows"
name: "eval.logResults"
name: "eval.summarize"
name: "eval.upsertRows"
```

- [ ] **Step 9: Verify no `eval.*` name collides with an existing task**

Run:
```bash
grep -rhoE 'name: "[a-z][a-zA-Z]*\.[a-zA-Z]+"' packages/*/src/*.ts | sort | uniq -d
```
Expected: no output. A duplicate here is the ADR-0002 collision that silently changes behavior for every caller.

- [ ] **Step 10: Commit**

```bash
git add packages/tasks-eval
git commit -m "feat(eval): add the five remaining delegating tasks and register all eight"
```

---

### Task 8: README and env contract

**Files:**
- Modify: `packages/tasks-eval/README.md`

**Interfaces:**
- Consumes: the eight registered tasks from Task 7.
- Produces: the documented env contract Task 9's example derives its `.env.example` from.

- [ ] **Step 1: Write the README**

Follow `packages/tasks-braintrust/README.md`'s structure. It must contain:
- What the pack is, and that it is a facade (link ADR-0030 and ADR-0032).
- A table of the eight tasks with their retry policy.
- **The env contract**, which is inherited rather than owned: `BRAINTRUST_API_KEY` (+ optional `BRAINTRUST_API_URL`) is needed only for `braintrust` targets, and `LANGSMITH_API_KEY` (+ optional `LANGSMITH_ENDPOINT`) only for `langsmith` targets. Read lazily at first use by the vendor packs' ports (ADR-0007), so importing `tasks-eval` requires neither key — a workflow that only ever uses Braintrust never needs a LangSmith key.
- **The `awaitReview` exclusion**, with the reason: Braintrust review is experiment+scoreKey scoped and count-based; LangSmith review is queue-based via `startReview`. Point readers at `braintrust.awaitReview` / `langsmith.awaitReview` directly.
- **The `minimumReviewed` and `reviewScoreKey` Braintrust-only limits**, and that both throw rather than silently no-op on a `langsmith` target.
- A short code sample showing the same gate run against either tracker by changing only `target`.

- [ ] **Step 2: Verify the env vars named actually exist in the vendor packs**

Run:
```bash
grep -rn "BRAINTRUST_API_KEY\|BRAINTRUST_API_URL" packages/tasks-braintrust/src/client.ts
grep -rn "LANGSMITH_API_KEY\|LANGSMITH_ENDPOINT" packages/tasks-langsmith/src/client.ts
```
Expected: each name appears. Correct the README to whatever the code actually reads — do not document a variable that does not exist.

- [ ] **Step 3: Commit**

```bash
git add packages/tasks-eval/README.md
git commit -m "docs(eval): document the eight tasks, the inherited env contract, and the review exclusion"
```

---

### Task 9: Rewrite `examples/rag-release-gate` on the facade

**Files:**
- Modify: `examples/rag-release-gate/package.json`
- Modify: `examples/rag-release-gate/src/config.ts`
- Modify: `examples/rag-release-gate/src/pipeline.ts`
- Modify: `examples/rag-release-gate/.env.example`
- Test: `examples/rag-release-gate/test/` (existing composition tests)

**Interfaces:**
- Consumes: the whole `@render-lab/tasks-eval` surface from Task 7.
- Produces: the proof the facade pays for itself — 8 vendor imports become 3, 7 injected operations become 3, and 4 duplicate config fields collapse.

- [ ] **Step 1: Record the current numbers, so the improvement is measured not asserted**

Run:
```bash
grep -c "" examples/rag-release-gate/src/pipeline.ts
grep -n "braintrust\|langsmith" examples/rag-release-gate/src/pipeline.ts | wc -l
pnpm -C examples/rag-release-gate test
```
Write the three numbers into the commit message at Step 7. Tests must be PASSING before you start — you need a green baseline to compare against.

- [ ] **Step 2: Add the dep**

In `examples/rag-release-gate/package.json`, add `"@render-lab/tasks-eval": "workspace:*"` to `dependencies`. Keep `tasks-braintrust` and `tasks-langsmith` only if the example still calls something the facade excludes (it does not, after this task) — otherwise remove both, then run `pnpm install`.

- [ ] **Step 3: Collapse the config**

In `src/config.ts`, replace the four fields `braintrustProjectId`, `braintrustExperimentName`, `langsmithDatasetId`, `langsmithExperimentName` with:
```ts
  /** Which tracker to gate on. Set EVAL_TRACKER=langsmith to swap. */
  tracker: EvalTracker;
  /** Braintrust projectId or LangSmith datasetId, per `tracker`. */
  evalScopeId: string;
  experimentName: string;
```
and build the `EvalTarget` in `loadConfig` from `EVAL_TRACKER` (default `braintrust`), `EVAL_SCOPE_ID`, and `EVAL_EXPERIMENT_NAME`. Keep the existing `required()` / `numberFromEnv()` helpers and their error-message style — the point is fewer fields, not a different config idiom.

- [ ] **Step 4: Collapse the pipeline**

In `src/pipeline.ts`, replace the seven `braintrust*` / `langsmith*` operations with three: `evalEnsureExperiment`, `evalLogResults`, `evalGate`, wired as `async (input) => ctx.run(ensureExperiment, input)` and so on. Update the numbered step comment block at the top of the file to match — it currently documents steps 3–5 as two parallel tracker branches, and it becomes one.

Note: `langsmith.closeExperiment` has no facade equivalent, because Braintrust has nothing to close. If the LangSmith path genuinely needs it before stats are readable, keep `tasks-langsmith` as a dep and call `closeExperiment` directly on the `langsmith` branch — and add a line to the `tasks-eval` README's exclusion list saying so. Verify which it is by reading `packages/tasks-langsmith/src/closeExperiment.ts` before deciding.

- [ ] **Step 5: Update `.env.example`**

Replace `BRAINTRUST_PROJECT_ID`, `BRAINTRUST_EXPERIMENT_NAME`, `LANGSMITH_DATASET_ID`, `LANGSMITH_EXPERIMENT_NAME` with `EVAL_TRACKER`, `EVAL_SCOPE_ID`, `EVAL_EXPERIMENT_NAME`. Keep both API-key entries, each commented as needed only for its tracker.

- [ ] **Step 6: Update and run the composition tests**

The existing tests inject the seven operations; they now inject three. Add one new test that runs the whole pipeline twice — once with `tracker: "braintrust"`, once with `"langsmith"` — asserting the same gate outcome from the same normalized scores. That test is the example's proof of the swap, and it is the one that would have been impossible to write before this pack existed.

Run: `pnpm -C examples/rag-release-gate test`
Expected: PASS.

- [ ] **Step 7: Run the full repo check and commit**

Run:
```bash
pnpm -r build && pnpm -r test
```
Expected: PASS.

```bash
git add examples/rag-release-gate packages/tasks-eval pnpm-lock.yaml
git commit -m "refactor(rag-release-gate): gate through tasks-eval instead of two tracker branches"
```

---

### Task 10: ADR-0032 and roadmap

**Files:**
- Create: `docs/adr/0032-tasks-eval-capability-facade.md`
- Modify: `docs/adr/README.md`
- Modify: `docs/task-surface-roadmap.md` (new `### tasks-eval` section under Capability packages)
- Modify: `catalog.md` (the `tasks-eval` row)
- Modify: `docs/verification-tracker.md` (only if the pack was run against real trackers)

**Interfaces:**
- Consumes: the shipped pack (Tasks 1–9).
- Produces: the recorded decision. This is required by AGENTS.md — a new capability pack is exactly the "non-obvious choice with alternatives you rejected" case.

- [ ] **Step 1: Write ADR-0032**

Context / Decision / Consequences, about half a page. It must record:
- **The evidence**, with specifics: the byte-identical `GateThresholds`/`GateViolation` in both packs, the five identically-named tasks, the three same-intent renames, and `rag-release-gate`'s duplicated dance (with the before/after numbers from Task 9 Step 1).
- **The argument, scoped honestly**: de-duplication and multi-tracker fan-out, *not* ADR-0006 provider swapping, because the example ran both trackers in parallel rather than swapping one for the other.
- **That this is the repo's first ADR-0030 facade**, proving the pattern before `tasks-llm` ever repoints at `tasks-anthropic`/`tasks-openai`.
- **`EvalTarget` as a union, not a prefixed string** — and why ADR-0006's model-prefix idiom does not transfer.
- **The `awaitReview` exclusion** as the honest boundary of the abstraction, with the queue-vs-counts incompatibility spelled out.
- **Rejected alternatives:** (a) hoisting `GateThresholds`/`GateViolation` into `tasks-core` — rejected because ADR-0014 keeps DTOs out of it and a vendor pack must not depend on a capability pack, so 12 lines of triplication is the honest cost of a correct dependency graph; (b) a unified `eval.awaitReview` — rejected as lowest-common-denominator; (c) delegating via `ctx.run` to the vendor packs' wrapped tasks — rejected by ADR-0030's delegation rule (two retry owners, needless subtask nesting).

- [ ] **Step 2: Add the index row**

```markdown
| [0032](0032-tasks-eval-capability-facade.md) | `tasks-eval` is the first capability facade: it owns the normalized `EvalSummary` and the release-gate logic over `tasks-braintrust` / `tasks-langsmith` impls |
```

- [ ] **Step 3: Add the roadmap section**

Under `## Capability packages`, after `### tasks-agent`, add a `### tasks-eval` table listing the eight tasks as ✅ with a note on the `awaitReview` exclusion. Then update the "Other enumerated capability exceptions not yet built" note to drop `tasks-eval`.

- [ ] **Step 4: Update the `catalog.md` row**

Change the `tasks-eval` row's Composes column from `` `tasks-llm` `` to `` `tasks-braintrust` + `tasks-langsmith` (facade, ADR-0030) `` and mark it shipped in whatever way that table marks shipped packs.

- [ ] **Step 5: Verify no duplicate ADR numbers**

Run:
```bash
ls docs/adr/*.md | grep -oE '/[0-9]{4}' | sort | uniq -d
```
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add docs/ catalog.md
git commit -m "docs(adr): 0032 — tasks-eval as the first capability facade"
```

---

### Task 11: Register the package for npm publishing

**Files:**
- Modify: `.github/workflows/publish.yml` (the `package` input options)
- Modify: `packages/tasks-eval/package.json` (confirm metadata)

**Interfaces:**
- Consumes: the finished, tested package.
- Produces: a package the release workflow can publish. Until this lands, `tasks-eval` is unpublishable and `pnpm add @render-lab/tasks-eval` fails for anyone outside this repo.

Every package in this repo is published to npm under `@render-lab/*` via GitHub Actions Trusted Publishing (see `docs/publishing-packages.md`). A new package name has **no Trusted Publisher**, so its first release needs one manual bootstrap that later releases do not.

- [ ] **Step 1: Add the package to the workflow's options, in alphabetical order**

In `.github/workflows/publish.yml`, add to the `package` input `options` list:
```yaml
          - "@render-lab/tasks-eval"
```
The list is alphabetical — insert it in the right place rather than appending, so the dispatch dropdown stays readable.

- [ ] **Step 2: Confirm the package is publishable**

Run:
```bash
node -e 'const p=require("./packages/tasks-eval/package.json"); console.log({name:p.name,version:p.version,private:p.private,files:p.files,main:p.main})'
```
Expected: name `@render-lab/tasks-eval`, a version, `private` undefined, `files: ["dist"]`, `main: "./dist/index.js"`. A `private: true` or a missing `files` entry blocks or breaks publication.

- [ ] **Step 3: Verify the dependency order this package sits at**

`tasks-eval` depends on `tasks-braintrust` and `tasks-langsmith`, both already published, so it publishes **after** them.

Run:
```bash
node scripts/publish-all.mjs --dry-run
```
Expected: `tasks-eval` appears at dependency level 2 or later — **after** every intra-repo package it depends on. Intra-repo deps are pinned to exact versions at publish time, so publishing a dependent before its dependency leaves `npm install` broken until the dependency lands.

- [ ] **Step 4: Bootstrap the Trusted Publisher (one time, needs npm auth)**

This step needs an interactive npm login and cannot be done by an agent. Follow `docs/publishing-packages.md` → "Bootstrapping a new package", trying `npm trust github` **before** a local publish:
```bash
npm trust github @render-lab/tasks-eval \
  --repo render-lab/render-tasks \
  --file publish.yml \
  --env npm-publish \
  --allow-publish \
  --yes
npm trust list @render-lab/tasks-eval
```
If npm rejects configuring trust for a name with no published versions, publish `0.1.0` locally first (`pnpm --filter @render-lab/tasks-eval publish --access public --no-git-checks`), then re-run the trust command.

**If you are an agent: stop here and hand this step to the user.** It requires interactive credentials, and it publishes to a public registry — an outward-facing, hard-to-reverse action that needs a human decision.

- [ ] **Step 5: Run the repo checks and commit**

Run:
```bash
pnpm -r build && pnpm -r test
```
Expected: PASS. The build regenerates the website catalog with the new package, so expect catalog changes in the diff and commit them.

```bash
git add .github/workflows/publish.yml packages/tasks-eval website/
git commit -m "chore(eval): register tasks-eval for npm publishing"
```

---

## Self-Review

**Spec coverage.** Every Workstream 1 decision maps to a task: the eight-task surface → Tasks 5–7; `EvalTarget` union → Task 2, exercised in Task 7; `EvalSummary` + the mapping table → Task 3; `*Impl` delegation → Tasks 5–7; accepted type duplication → Task 2's file comment and Task 10's rejected-alternatives; retry policy → Task 4; `awaitReview` exclusion → Tasks 8 and 10; `minimumReviewed` guard → Task 6; no forced churn → nothing in the plan touches the vendor packs' own tasks, only their type re-exports if missing (Task 3 Step 5).

**Placeholders.** None. Task 7 deliberately gives one full worked implementation plus a mapping table and an explicit instruction to read the real vendor types rather than trust the table — that is a verification step, not a gap, because guessing those five mappings from memory is precisely the failure mode.

**Type consistency.** `EvalDeps` is `{ braintrust: BraintrustDeps; langsmith: LangSmithDeps }` in Tasks 4–7 (capital `S` in `LangSmith`, matching `packages/tasks-langsmith/src/client.ts:55`). `normalizeBraintrust(summary, reviewedCount)` and `normalizeLangSmith(stats, experimentName)` keep the same arities in Tasks 3, 5. `evaluateThresholds(summary, thresholds)` is defined in Task 6 and used only there. `EvalSummary.reviewedCount` is `number | null` throughout, and every consumer handles `null`.
