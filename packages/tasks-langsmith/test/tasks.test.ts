import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  ensureDatasetImpl,
  upsertExamplesImpl,
  listExamplesImpl,
  ensureExperimentImpl,
  logExperimentRunsImpl,
  closeExperimentImpl,
  getExperimentStatsImpl,
  gateExperimentImpl,
  addFeedbackImpl,
  createComparisonImpl,
  startReviewImpl,
  awaitReviewImpl,
  LANGSMITH_RETRY,
  LANGSMITH_NO_RETRY,
  LANGSMITH_REVIEW_RETRY,
} from "../src/index.js";
import type { LangSmithDeps, LangSmithPort } from "../src/index.js";
import type {
  ExperimentStatsDTO,
  ExperimentRunDTO,
  UpsertExampleDTO,
} from "../src/types.js";

// --- Fakes -----------------------------------------------------------------

const stats = (overrides: Partial<ExperimentStatsDTO> = {}): ExperimentStatsDTO => ({
  experimentId: "pr_1",
  runCount: 10,
  errorRate: 0.0,
  latencyP50: 100,
  latencyP99: 200,
  totalTokens: 1000,
  totalCost: 0.01,
  feedback: {},
  ...overrides,
});

/** Full LangSmithPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<LangSmithPort> = {}): LangSmithPort {
  return {
    ensureDataset: vi.fn(async (input) => ({
      id: "ds_1",
      name: input.name,
      description: input.description ?? null,
      createdAt: "2026-07-13T00:00:00Z",
    })),
    upsertExamples: vi.fn(async (input) => input.examples.map((e) => e.id)),
    listExamples: vi.fn(async () => ({ examples: [], nextOffset: null })),
    ensureExperiment: vi.fn(async (input) => ({
      id: "pr_1",
      name: input.name,
      referenceDatasetId: input.referenceDatasetId,
      description: input.description ?? null,
      startTime: "2026-07-13T00:00:00Z",
      endTime: null,
    })),
    logExperimentRuns: vi.fn(async (input) => input.runs.map((r) => r.id)),
    closeExperiment: vi.fn(async (input) => ({
      experimentId: input.experimentId,
      endTime: input.endTime ?? "2026-07-13T12:00:00Z",
      closed: true as const,
    })),
    getExperimentStats: vi.fn(async () => stats()),
    addFeedback: vi.fn(async () => undefined),
    createComparison: vi.fn(async (input) => ({
      id: input.comparisonId,
      name: input.name,
      experimentIds: input.experimentIds,
      referenceDatasetId: input.referenceDatasetId,
      createdAt: "2026-07-13T00:00:00Z",
    })),
    startReview: vi.fn(async (input) => ({
      queueId: "q_1",
      runIds: input.runIds,
      feedbackKeys: input.feedbackKeys,
    })),
    getReviewProgress: vi.fn(async (input) => ({
      queueId: input.queueId,
      reviewedRunIds: input.runIds,
      pendingRunIds: [],
      complete: true,
    })),
    ...overrides,
  };
}

function deps(overrides: Partial<LangSmithPort> = {}): LangSmithDeps {
  return { langsmith: stubPort(overrides) };
}

const run = (overrides: Partial<ExperimentRunDTO> = {}): ExperimentRunDTO => ({
  id: "run_1",
  traceId: "trace_1",
  name: "answer",
  runType: "chain",
  inputs: { q: "a" },
  startTime: "2026-07-13T00:00:00Z",
  endTime: "2026-07-13T00:00:01Z",
  ...overrides,
});

// --- Retry constants -------------------------------------------------------

describe("retry constants", () => {
  it("uses zero retries for the gate and fixed-interval for review", () => {
    expect(LANGSMITH_NO_RETRY.maxRetries).toBe(0);
    expect(LANGSMITH_RETRY.maxRetries).toBeGreaterThan(0);
    expect(LANGSMITH_REVIEW_RETRY.backoffScaling).toBe(1);
    expect(LANGSMITH_REVIEW_RETRY.waitDurationMs).toBe(30_000);
  });
});

// --- ensureDataset ---------------------------------------------------------

describe("ensureDataset", () => {
  it("delegates to the port find-or-create and does not create twice", async () => {
    const d = deps();
    const result = await ensureDatasetImpl(fakeCtx(), { name: "eval-set" }, d);
    expect(result.id).toBe("ds_1");
    expect(d.langsmith.ensureDataset).toHaveBeenCalledTimes(1);
  });
  it("rejects a blank name", async () => {
    await expect(ensureDatasetImpl(fakeCtx(), { name: "  " }, deps())).rejects.toThrow(
      /non-blank name/,
    );
  });
});

// --- upsertExamples --------------------------------------------------------

describe("upsertExamples", () => {
  it("preserves input example-ID order", async () => {
    const examples: UpsertExampleDTO[] = [
      { id: "ex_1", inputs: { q: "a" } },
      { id: "ex_2", inputs: { q: "b" } },
    ];
    const result = await upsertExamplesImpl(fakeCtx(), { datasetId: "ds_1", examples }, deps());
    expect(result.exampleIds).toEqual(["ex_1", "ex_2"]);
  });
  it("rejects a blank id", async () => {
    await expect(
      upsertExamplesImpl(
        fakeCtx(),
        { datasetId: "ds_1", examples: [{ id: "", inputs: {} }] },
        deps(),
      ),
    ).rejects.toThrow(/stable non-blank id/);
  });
  it("rejects a duplicate id", async () => {
    await expect(
      upsertExamplesImpl(
        fakeCtx(),
        {
          datasetId: "ds_1",
          examples: [
            { id: "ex_1", inputs: {} },
            { id: "ex_1", inputs: {} },
          ],
        },
        deps(),
      ),
    ).rejects.toThrow(/duplicate example id/);
  });
  it("rejects an empty or oversized batch", async () => {
    await expect(
      upsertExamplesImpl(fakeCtx(), { datasetId: "ds_1", examples: [] }, deps()),
    ).rejects.toThrow(/1 to 1000/);
    const tooMany = Array.from({ length: 1001 }, (_, i) => ({
      id: `ex_${i}`,
      inputs: {},
    }));
    await expect(
      upsertExamplesImpl(fakeCtx(), { datasetId: "ds_1", examples: tooMany }, deps()),
    ).rejects.toThrow(/1 to 1000/);
  });
});

// --- listExamples ----------------------------------------------------------

describe("listExamples", () => {
  it("maps examples and next offset from the port", async () => {
    const d = deps({
      listExamples: vi.fn(async () => ({
        examples: [
          { id: "ex_1", datasetId: "ds_1", inputs: { q: 1 }, createdAt: "t" },
        ],
        nextOffset: 10,
      })),
    });
    const result = await listExamplesImpl(fakeCtx(), { datasetId: "ds_1", limit: 10 }, d);
    expect(result.examples).toHaveLength(1);
    expect(result.nextOffset).toBe(10);
  });
  it("rejects limit > 1000", async () => {
    await expect(
      listExamplesImpl(fakeCtx(), { datasetId: "ds_1", limit: 1001 }, deps()),
    ).rejects.toThrow(/between 1 and 1000/);
  });
});

// --- ensureExperiment ------------------------------------------------------

describe("ensureExperiment", () => {
  it("finds or creates by exact name", async () => {
    const result = await ensureExperimentImpl(
      fakeCtx(),
      { name: "run-42", referenceDatasetId: "ds_1" },
      deps(),
    );
    expect(result).toMatchObject({ name: "run-42", referenceDatasetId: "ds_1" });
  });
  it("surfaces a reference-dataset conflict from the port", async () => {
    const d = deps({
      ensureExperiment: vi.fn(async () => {
        throw new Error('experiment already exists with reference dataset "ds_OTHER"');
      }),
    });
    await expect(
      ensureExperimentImpl(fakeCtx(), { name: "run-42", referenceDatasetId: "ds_1" }, d),
    ).rejects.toThrow(/reference dataset/);
  });
  it("rejects a blank referenceDatasetId", async () => {
    await expect(
      ensureExperimentImpl(fakeCtx(), { name: "run-42", referenceDatasetId: " " }, deps()),
    ).rejects.toThrow(/referenceDatasetId/);
  });
});

// --- logExperimentRuns -----------------------------------------------------

describe("logExperimentRuns", () => {
  it("logs stable run IDs", async () => {
    const result = await logExperimentRunsImpl(
      fakeCtx(),
      { experimentId: "pr_1", runs: [run(), run({ id: "run_2", traceId: "trace_2" })] },
      deps(),
    );
    expect(result.runIds).toEqual(["run_1", "run_2"]);
  });
  it("rejects a duplicate run id", async () => {
    await expect(
      logExperimentRunsImpl(
        fakeCtx(),
        { experimentId: "pr_1", runs: [run(), run()] },
        deps(),
      ),
    ).rejects.toThrow(/duplicate run id/);
  });
  it("rejects an end time before the start time", async () => {
    await expect(
      logExperimentRunsImpl(
        fakeCtx(),
        {
          experimentId: "pr_1",
          runs: [
            run({ startTime: "2026-07-13T00:00:05Z", endTime: "2026-07-13T00:00:00Z" }),
          ],
        },
        deps(),
      ),
    ).rejects.toThrow(/endTime before startTime/);
  });
  it("rejects a blank traceId", async () => {
    await expect(
      logExperimentRunsImpl(
        fakeCtx(),
        { experimentId: "pr_1", runs: [run({ traceId: "" })] },
        deps(),
      ),
    ).rejects.toThrow(/non-blank traceId/);
  });
});

// --- closeExperiment -------------------------------------------------------

describe("closeExperiment", () => {
  it("returns a deterministic end time and converges on repeat", async () => {
    const d = deps();
    const a = await closeExperimentImpl(
      fakeCtx(),
      { experimentId: "pr_1", endTime: "2026-07-13T12:00:00Z" },
      d,
    );
    const b = await closeExperimentImpl(
      fakeCtx(),
      { experimentId: "pr_1", endTime: "2026-07-13T12:00:00Z" },
      d,
    );
    expect(a).toEqual(b);
    expect(a.closed).toBe(true);
  });
});

// --- getExperimentStats ----------------------------------------------------

describe("getExperimentStats", () => {
  it("maps stats from the port", async () => {
    const d = deps({
      getExperimentStats: vi.fn(async () => stats({ latencyP99: null, totalCost: null })),
    });
    const result = await getExperimentStatsImpl(fakeCtx(), { experimentId: "pr_1" }, d);
    expect(result.latencyP99).toBeNull();
    expect(result.totalCost).toBeNull();
    expect(result.runCount).toBe(10);
  });
});

// --- gateExperiment --------------------------------------------------------

describe("gateExperiment", () => {
  const passing = stats({
    errorRate: 0.01,
    feedback: { correctness: { key: "correctness", count: 12, mean: 0.9 } },
  });

  it("returns passed with stats when every threshold is met", async () => {
    const d = deps({ getExperimentStats: vi.fn(async () => passing) });
    const result = await gateExperimentImpl(
      fakeCtx(),
      {
        experimentId: "pr_1",
        thresholds: {
          minimumScores: { correctness: 0.8 },
          maximumErrorRate: 0.05,
          minimumReviewed: 10,
        },
      },
      d,
    );
    expect(result.passed).toBe(true);
    expect(result.stats).toEqual(passing);
  });

  it("throws exact violations for a low score", async () => {
    const d = deps({
      getExperimentStats: vi.fn(async () =>
        stats({ feedback: { correctness: { key: "correctness", count: 5, mean: 0.5 } } }),
      ),
    });
    const err = await gateExperimentImpl(
      fakeCtx(),
      { experimentId: "pr_1", thresholds: { minimumScores: { correctness: 0.8 } } },
      d,
    ).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/^Release gate failed:/);
    const violations = JSON.parse((err as Error).message.replace("Release gate failed: ", ""));
    expect(violations).toEqual([
      { metric: "correctness", actual: 0.5, operator: ">=", threshold: 0.8 },
    ]);
  });

  it("reports actual null for a missing score", async () => {
    const d = deps({ getExperimentStats: vi.fn(async () => stats({ feedback: {} })) });
    const err = await gateExperimentImpl(
      fakeCtx(),
      { experimentId: "pr_1", thresholds: { minimumScores: { correctness: 0.8 } } },
      d,
    ).catch((e: Error) => e);
    const violations = JSON.parse((err as Error).message.replace("Release gate failed: ", ""));
    expect(violations[0]).toMatchObject({ metric: "correctness", actual: null });
  });

  it("throws on a high error rate", async () => {
    const d = deps({ getExperimentStats: vi.fn(async () => stats({ errorRate: 0.5 })) });
    const err = await gateExperimentImpl(
      fakeCtx(),
      { experimentId: "pr_1", thresholds: { maximumErrorRate: 0.05 } },
      d,
    ).catch((e: Error) => e);
    const violations = JSON.parse((err as Error).message.replace("Release gate failed: ", ""));
    expect(violations).toEqual([
      { metric: "error_rate", actual: 0.5, operator: "<=", threshold: 0.05 },
    ]);
  });

  it("throws on a low reviewed count derived from the smallest feedback count", async () => {
    const d = deps({
      getExperimentStats: vi.fn(async () =>
        stats({
          feedback: {
            correctness: { key: "correctness", count: 3, mean: 0.9 },
            helpfulness: { key: "helpfulness", count: 8, mean: 0.9 },
          },
        }),
      ),
    });
    const err = await gateExperimentImpl(
      fakeCtx(),
      {
        experimentId: "pr_1",
        thresholds: {
          minimumScores: { correctness: 0.8, helpfulness: 0.8 },
          minimumReviewed: 5,
        },
      },
      d,
    ).catch((e: Error) => e);
    const violations = JSON.parse((err as Error).message.replace("Release gate failed: ", ""));
    expect(violations).toEqual([
      { metric: "reviewed", actual: 3, operator: ">=", threshold: 5 },
    ]);
  });

  it("rejects minimumReviewed without minimumScores", async () => {
    await expect(
      gateExperimentImpl(
        fakeCtx(),
        { experimentId: "pr_1", thresholds: { minimumReviewed: 5 } },
        deps(),
      ),
    ).rejects.toThrow(/requires thresholds.minimumScores/);
  });
});

// --- addFeedback -----------------------------------------------------------

describe("addFeedback", () => {
  it("applies a score with the caller feedback ID", async () => {
    const d = deps();
    const result = await addFeedbackImpl(
      fakeCtx(),
      { feedbackId: "fb_1", runId: "run_1", key: "correctness", score: 1 },
      d,
    );
    expect(result).toEqual({ feedbackId: "fb_1", runId: "run_1", applied: true });
    expect(d.langsmith.addFeedback).toHaveBeenCalledTimes(1);
  });
  it("rejects a score outside [0, 1]", async () => {
    await expect(
      addFeedbackImpl(
        fakeCtx(),
        { feedbackId: "fb_1", runId: "run_1", key: "k", score: 1.5 },
        deps(),
      ),
    ).rejects.toThrow(/\[0, 1\]/);
  });
  it("rejects a payload with neither score nor value", async () => {
    await expect(
      addFeedbackImpl(fakeCtx(), { feedbackId: "fb_1", runId: "run_1", key: "k" }, deps()),
    ).rejects.toThrow(/score or a value/);
  });
});

// --- createComparison ------------------------------------------------------

describe("createComparison", () => {
  it("uses the caller comparison and experiment IDs", async () => {
    const result = await createComparisonImpl(
      fakeCtx(),
      {
        comparisonId: "cmp_1",
        name: "A vs B",
        experimentIds: ["pr_1", "pr_2"],
        referenceDatasetId: "ds_1",
      },
      deps(),
    );
    expect(result).toMatchObject({ id: "cmp_1", experimentIds: ["pr_1", "pr_2"] });
  });
  it("requires at least two unique experiments", async () => {
    await expect(
      createComparisonImpl(
        fakeCtx(),
        {
          comparisonId: "cmp_1",
          name: "A vs A",
          experimentIds: ["pr_1", "pr_1"],
          referenceDatasetId: "ds_1",
        },
        deps(),
      ),
    ).rejects.toThrow(/two unique experiment/);
  });
});

// --- startReview -----------------------------------------------------------

describe("startReview", () => {
  it("ensures the queue and assigns unique run IDs (convergent)", async () => {
    const d = deps();
    const result = await startReviewImpl(
      fakeCtx(),
      { queueName: "reviews", runIds: ["run_1", "run_2", "run_1"], feedbackKeys: ["correctness"] },
      d,
    );
    expect(result.queueId).toBe("q_1");
    // Duplicate run_1 collapsed to a unique, order-preserving set.
    expect((d.langsmith.startReview as ReturnType<typeof vi.fn>).mock.calls[0][0].runIds).toEqual([
      "run_1",
      "run_2",
    ]);
  });
  it("rejects an empty run-ID list", async () => {
    await expect(
      startReviewImpl(fakeCtx(), { queueName: "reviews", runIds: [], feedbackKeys: ["k"] }, deps()),
    ).rejects.toThrow(/1 to 1000/);
  });
  it("rejects no feedback keys", async () => {
    await expect(
      startReviewImpl(fakeCtx(), { queueName: "reviews", runIds: ["run_1"], feedbackKeys: [] }, deps()),
    ).rejects.toThrow(/at least one feedback key/);
  });
});

// --- awaitReview -----------------------------------------------------------

describe("awaitReview", () => {
  it("returns progress when the review is complete", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async (input) => ({
        queueId: input.queueId,
        reviewedRunIds: input.runIds,
        pendingRunIds: [],
        complete: true,
      })),
    });
    const result = await awaitReviewImpl(
      fakeCtx(),
      { queueId: "q_1", runIds: ["run_1"], feedbackKeys: ["correctness"] },
      d,
    );
    expect(result.complete).toBe(true);
    expect(result.reviewedRunIds).toEqual(["run_1"]);
  });
  it("throws a polling message while any run is still pending", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async (input) => ({
        queueId: input.queueId,
        reviewedRunIds: [],
        pendingRunIds: input.runIds,
        complete: false,
      })),
    });
    await expect(
      awaitReviewImpl(fakeCtx(), { queueId: "q_1", runIds: ["run_1"], feedbackKeys: ["k"] }, d),
    ).rejects.toThrow(/still pending/);
  });
});
