import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ensureDatasetImpl } from "../src/ensureDataset.js";
import { upsertDatasetRowsImpl } from "../src/upsertDatasetRows.js";
import { listDatasetRowsImpl } from "../src/listDatasetRows.js";
import { deleteDatasetRowsImpl } from "../src/deleteDatasetRows.js";
import { runEvalImpl } from "../src/runEval.js";
import { ensureExperimentImpl } from "../src/ensureExperiment.js";
import { logExperimentResultsImpl } from "../src/logExperimentResults.js";
import { summarizeExperimentImpl } from "../src/summarizeExperiment.js";
import { gateExperimentImpl } from "../src/gateExperiment.js";
import { addFeedbackImpl } from "../src/addFeedback.js";
import { getReviewProgressImpl } from "../src/getReviewProgress.js";
import { awaitReviewImpl } from "../src/awaitReview.js";
import {
  BRAINTRUST_NO_RETRY,
  BRAINTRUST_RETRY,
  BRAINTRUST_REVIEW_RETRY,
  addFeedback,
  awaitReview,
  deleteDatasetRows,
  ensureDataset,
  ensureExperiment,
  gateExperiment,
  getReviewProgress,
  listDatasetRows,
  logExperimentResults,
  runEval,
  summarizeExperiment,
  upsertDatasetRows,
} from "../src/index.js";
import type { BraintrustDeps, BraintrustPort } from "../src/client.js";
import type {
  DatasetDTO,
  ExperimentDTO,
  ExperimentSummaryDTO,
  ReviewProgressDTO,
} from "../src/types.js";

const dataset: DatasetDTO = {
  id: "ds_1",
  projectId: "p1",
  name: "d1",
  description: null,
};

const experiment: ExperimentDTO = {
  id: "e1",
  projectId: "p1",
  name: "exp",
  description: null,
  baseExperimentId: null,
};

const summary = (
  overrides: Partial<ExperimentSummaryDTO> = {},
): ExperimentSummaryDTO => ({
  projectName: "proj",
  experimentName: "exp",
  experimentId: "e1",
  experimentUrl: "https://braintrust.dev/e1",
  comparisonExperimentName: null,
  scores: { accuracy: { score: 0.9, diff: 0.1, improvements: 3, regressions: 0 } },
  metrics: { error_rate: { metric: 0.02, unit: "ratio" } },
  ...overrides,
});

const progress = (
  overrides: Partial<ReviewProgressDTO> = {},
): ReviewProgressDTO => ({
  experimentId: "e1",
  scoreKey: "qa",
  reviewed: 5,
  total: 5,
  pending: 0,
  complete: true,
  ...overrides,
});

/** Full BraintrustPort of vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<BraintrustPort> = {}): BraintrustPort {
  return {
    ensureDataset: vi.fn(async () => dataset),
    upsertDatasetRows: vi.fn(async (input) => input.rows.map((r) => r.id)),
    listDatasetRows: vi.fn(async () => ({ rows: [], nextCursor: null })),
    deleteDatasetRows: vi.fn(async () => undefined),
    runEval: vi.fn(async () => summary()),
    ensureExperiment: vi.fn(async () => experiment),
    logExperimentResults: vi.fn(async (input) => input.rows.map((r) => r.id)),
    summarizeExperiment: vi.fn(async () => summary()),
    addFeedback: vi.fn(async () => undefined),
    getReviewProgress: vi.fn(async () => progress()),
    ...overrides,
  };
}

function deps(overrides: Partial<BraintrustPort> = {}): BraintrustDeps {
  return { braintrust: stubPort(overrides) };
}

describe("dataset tasks", () => {
  it("ensureDatasetImpl delegates once and returns the dataset", async () => {
    const d = deps();
    const input = { projectId: "p1", name: "d1" };
    await expect(ensureDatasetImpl(fakeCtx(), input, d)).resolves.toEqual(dataset);
    expect(d.braintrust.ensureDataset).toHaveBeenCalledTimes(1);
    expect(d.braintrust.ensureDataset).toHaveBeenCalledWith(input);
  });

  it("ensureDatasetImpl rejects a blank project or name identity", async () => {
    const d = deps();
    await expect(
      ensureDatasetImpl(fakeCtx(), { projectId: " ", name: "d1" }, d),
    ).rejects.toThrow(/projectId/);
    await expect(
      ensureDatasetImpl(fakeCtx(), { projectId: "p1", name: "" }, d),
    ).rejects.toThrow(/name/);
    expect(d.braintrust.ensureDataset).not.toHaveBeenCalled();
  });

  it("upsertDatasetRowsImpl preserves input row-ID order", async () => {
    const d = deps();
    await expect(
      upsertDatasetRowsImpl(
        fakeCtx(),
        {
          datasetId: "ds_1",
          rows: [
            { id: "r1", input: { q: "a" } },
            { id: "r2", input: { q: "b" } },
          ],
        },
        d,
      ),
    ).resolves.toEqual({ rowIds: ["r1", "r2"] });
  });

  it("upsertDatasetRowsImpl rejects a blank or duplicate stable id", async () => {
    const d = deps();
    await expect(
      upsertDatasetRowsImpl(
        fakeCtx(),
        { datasetId: "ds_1", rows: [{ id: " ", input: 1 }] },
        d,
      ),
    ).rejects.toThrow(/stable non-blank id/);
    await expect(
      upsertDatasetRowsImpl(
        fakeCtx(),
        {
          datasetId: "ds_1",
          rows: [
            { id: "r1", input: 1 },
            { id: "r1", input: 2 },
          ],
        },
        d,
      ),
    ).rejects.toThrow(/duplicate row id "r1"/);
    expect(d.braintrust.upsertDatasetRows).not.toHaveBeenCalled();
  });

  it("upsertDatasetRowsImpl rejects an empty or oversized batch", async () => {
    const d = deps();
    await expect(
      upsertDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", rows: [] }, d),
    ).rejects.toThrow(/1 to 1000 rows/);
    const rows = Array.from({ length: 1001 }, (_, i) => ({
      id: `r${i}`,
      input: i,
    }));
    await expect(
      upsertDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", rows }, d),
    ).rejects.toThrow(/1 to 1000 rows/);
  });

  it("listDatasetRowsImpl maps rows and cursor via the port", async () => {
    const d = deps({
      listDatasetRows: vi.fn(async () => ({
        rows: [{ id: "r1", input: { q: "a" }, expected: 1 }],
        nextCursor: "c2",
      })),
    });
    await expect(
      listDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", limit: 10 }, d),
    ).resolves.toEqual({
      rows: [{ id: "r1", input: { q: "a" }, expected: 1 }],
      nextCursor: "c2",
    });
  });

  it("listDatasetRowsImpl rejects a limit above 1000", async () => {
    const d = deps();
    await expect(
      listDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", limit: 1001 }, d),
    ).rejects.toThrow(/between 1 and 1000/);
    expect(d.braintrust.listDatasetRows).not.toHaveBeenCalled();
  });

  it("deleteDatasetRowsImpl returns all requested ids", async () => {
    const d = deps();
    await expect(
      deleteDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", rowIds: ["r1", "r2"] }, d),
    ).resolves.toEqual({ deletedRowIds: ["r1", "r2"] });
    expect(d.braintrust.deleteDatasetRows).toHaveBeenCalledTimes(1);
  });

  it("deleteDatasetRowsImpl treats an empty id list as an idempotent no-op", async () => {
    const d = deps();
    await expect(
      deleteDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", rowIds: [] }, d),
    ).resolves.toEqual({ deletedRowIds: [] });
    expect(d.braintrust.deleteDatasetRows).not.toHaveBeenCalled();
  });

  it("deleteDatasetRowsImpl rejects more than 1000 ids", async () => {
    const d = deps();
    const rowIds = Array.from({ length: 1001 }, (_, i) => `r${i}`);
    await expect(
      deleteDatasetRowsImpl(fakeCtx(), { datasetId: "ds_1", rowIds }, d),
    ).rejects.toThrow(/at most 1000 ids/);
  });
});

describe("evaluation and experiment tasks", () => {
  it("runEvalImpl forwards saved function references and maps the summary", async () => {
    const d = deps();
    const input = {
      projectId: "p1",
      datasetId: "ds_1",
      task: { functionId: "fn_task", version: "v1" },
      scores: [{ functionId: "fn_score" }],
    };
    await expect(runEvalImpl(fakeCtx(), input, d)).resolves.toEqual(summary());
    expect(d.braintrust.runEval).toHaveBeenCalledWith(input);
  });

  it("runEvalImpl rejects an eval with no scorers", async () => {
    const d = deps();
    await expect(
      runEvalImpl(
        fakeCtx(),
        {
          projectId: "p1",
          datasetId: "ds_1",
          task: { functionId: "fn_task" },
          scores: [],
        },
        d,
      ),
    ).rejects.toThrow(/at least one scoring function/);
    expect(d.braintrust.runEval).not.toHaveBeenCalled();
  });

  it("runEval uses zero retries", () => {
    expect(BRAINTRUST_NO_RETRY).toEqual({
      maxRetries: 0,
      waitDurationMs: 0,
      backoffScaling: 1,
    });
  });

  it("ensureExperimentImpl finds by project/name and returns it", async () => {
    const d = deps();
    await expect(
      ensureExperimentImpl(fakeCtx(), { projectId: "p1", name: "exp" }, d),
    ).resolves.toEqual(experiment);
    expect(d.braintrust.ensureExperiment).toHaveBeenCalledTimes(1);
  });

  it("ensureExperimentImpl rejects a conflicting base experiment", async () => {
    const d = deps({
      ensureExperiment: vi.fn(async () => ({
        ...experiment,
        baseExperimentId: "base_a",
      })),
    });
    await expect(
      ensureExperimentImpl(
        fakeCtx(),
        { projectId: "p1", name: "exp", baseExperimentId: "base_b" },
        d,
      ),
    ).rejects.toThrow(/conflicts with the requested base/);
  });

  it("logExperimentResultsImpl preserves stable row ids", async () => {
    const d = deps();
    await expect(
      logExperimentResultsImpl(
        fakeCtx(),
        {
          experimentId: "e1",
          rows: [
            { id: "r1", input: 1, output: 1, scores: { qa: 0.5 } },
            { id: "r2", input: 2, output: 2 },
          ],
        },
        d,
      ),
    ).resolves.toEqual({ rowIds: ["r1", "r2"] });
  });

  it("logExperimentResultsImpl rejects a score outside [0, 1]", async () => {
    const d = deps();
    await expect(
      logExperimentResultsImpl(
        fakeCtx(),
        {
          experimentId: "e1",
          rows: [{ id: "r1", input: 1, output: 1, scores: { qa: 1.5 } }],
        },
        d,
      ),
    ).rejects.toThrow(/scores must be within \[0, 1\]/);
    expect(d.braintrust.logExperimentResults).not.toHaveBeenCalled();
  });

  it("summarizeExperimentImpl forwards an optional comparison experiment", async () => {
    const d = deps();
    const input = { experimentId: "e1", comparisonExperimentId: "e0" };
    await expect(summarizeExperimentImpl(fakeCtx(), input, d)).resolves.toEqual(summary());
    expect(d.braintrust.summarizeExperiment).toHaveBeenCalledWith(input);
  });
});

describe("gateExperiment", () => {
  it("returns a passing result when every threshold is met", async () => {
    const d = deps();
    await expect(
      gateExperimentImpl(
        fakeCtx(),
        {
          experimentId: "e1",
          thresholds: { minimumScores: { accuracy: 0.8 }, maximumErrorRate: 0.05 },
        },
        d,
      ),
    ).resolves.toEqual({ passed: true, summary: summary() });
  });

  it("throws exact violations for a low score, high error rate, and low review count", async () => {
    const d = deps({
      summarizeExperiment: vi.fn(async () =>
        summary({
          scores: { accuracy: { score: 0.5, diff: 0, improvements: 0, regressions: 0 } },
          metrics: { error_rate: { metric: 0.2, unit: "ratio" } },
        }),
      ),
      getReviewProgress: vi.fn(async () => progress({ reviewed: 1, total: 10, complete: false })),
    });
    await expect(
      gateExperimentImpl(
        fakeCtx(),
        {
          experimentId: "e1",
          reviewScoreKey: "qa",
          thresholds: {
            minimumScores: { accuracy: 0.8 },
            maximumErrorRate: 0.05,
            minimumReviewed: 5,
          },
        },
        d,
      ),
    ).rejects.toThrow(/Release gate failed:/);

    let thrown: Error | undefined;
    try {
      await gateExperimentImpl(
        fakeCtx(),
        {
          experimentId: "e1",
          reviewScoreKey: "qa",
          thresholds: {
            minimumScores: { accuracy: 0.8 },
            maximumErrorRate: 0.05,
            minimumReviewed: 5,
          },
        },
        d,
      );
    } catch (err) {
      thrown = err as Error;
    }
    const violations = JSON.parse(thrown!.message.replace("Release gate failed: ", ""));
    expect(violations).toEqual([
      { metric: "accuracy", actual: 0.5, operator: ">=", threshold: 0.8 },
      { metric: "error_rate", actual: 0.2, operator: "<=", threshold: 0.05 },
      { metric: "reviewed", actual: 1, operator: ">=", threshold: 5 },
    ]);
  });

  it("reports a missing score as a null-actual violation", async () => {
    const d = deps({
      summarizeExperiment: vi.fn(async () => summary({ scores: {} })),
    });
    let thrown: Error | undefined;
    try {
      await gateExperimentImpl(
        fakeCtx(),
        { experimentId: "e1", thresholds: { minimumScores: { accuracy: 0.8 } } },
        d,
      );
    } catch (err) {
      thrown = err as Error;
    }
    const violations = JSON.parse(thrown!.message.replace("Release gate failed: ", ""));
    expect(violations).toEqual([
      { metric: "accuracy", actual: null, operator: ">=", threshold: 0.8 },
    ]);
  });

  it("requires reviewScoreKey when minimumReviewed is set", async () => {
    const d = deps();
    await expect(
      gateExperimentImpl(
        fakeCtx(),
        { experimentId: "e1", thresholds: { minimumReviewed: 5 } },
        d,
      ),
    ).rejects.toThrow(/requires reviewScoreKey/);
    expect(d.braintrust.summarizeExperiment).not.toHaveBeenCalled();
  });
});

describe("feedback and review tasks", () => {
  it("addFeedbackImpl applies scores to one stable row", async () => {
    const d = deps();
    const input = {
      experimentId: "e1",
      rowId: "r1",
      scores: { quality: 1 },
      comment: "good",
    };
    await expect(addFeedbackImpl(fakeCtx(), input, d)).resolves.toEqual({
      experimentId: "e1",
      rowId: "r1",
      applied: true,
    });
    expect(d.braintrust.addFeedback).toHaveBeenCalledWith(input);
  });

  it("addFeedbackImpl rejects an empty feedback payload", async () => {
    const d = deps();
    await expect(
      addFeedbackImpl(fakeCtx(), { experimentId: "e1", rowId: "r1", scores: {} }, d),
    ).rejects.toThrow(/at least one score or a comment/);
    expect(d.braintrust.addFeedback).not.toHaveBeenCalled();
  });

  it("getReviewProgressImpl returns reviewed, total, pending, and complete", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async () =>
        progress({ reviewed: 2, total: 5, pending: 3, complete: false }),
      ),
    });
    await expect(
      getReviewProgressImpl(fakeCtx(), { experimentId: "e1", scoreKey: "qa" }, d),
    ).resolves.toEqual({
      experimentId: "e1",
      scoreKey: "qa",
      reviewed: 2,
      total: 5,
      pending: 3,
      complete: false,
    });
  });

  it("getReviewProgressImpl surfaces total = 0 as not complete", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async () =>
        progress({ reviewed: 0, total: 0, pending: 0, complete: false }),
      ),
    });
    const result = await getReviewProgressImpl(
      fakeCtx(),
      { experimentId: "e1", scoreKey: "qa" },
      d,
    );
    expect(result.complete).toBe(false);
  });

  it("awaitReviewImpl returns when complete and the minimum is met", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async () => progress({ reviewed: 5, total: 5 })),
    });
    await expect(
      awaitReviewImpl(fakeCtx(), { experimentId: "e1", scoreKey: "qa", minimumReviewed: 3 }, d),
    ).resolves.toEqual(progress({ reviewed: 5, total: 5 }));
  });

  it("awaitReviewImpl throws a polling message while still pending", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async () =>
        progress({ reviewed: 1, total: 5, pending: 4, complete: false }),
      ),
    });
    await expect(
      awaitReviewImpl(fakeCtx(), { experimentId: "e1", scoreKey: "qa" }, d),
    ).rejects.toThrow(/still pending/);
  });

  it("awaitReviewImpl keeps polling when complete but below minimumReviewed", async () => {
    const d = deps({
      getReviewProgress: vi.fn(async () => progress({ reviewed: 5, total: 5 })),
    });
    await expect(
      awaitReviewImpl(
        fakeCtx(),
        { experimentId: "e1", scoreKey: "qa", minimumReviewed: 10 },
        d,
      ),
    ).rejects.toThrow(/still pending/);
  });
});

describe("package surface", () => {
  it("exports all 12 wrapped tasks", () => {
    for (const t of [
      ensureDataset,
      upsertDatasetRows,
      listDatasetRows,
      deleteDatasetRows,
      runEval,
      ensureExperiment,
      logExperimentResults,
      summarizeExperiment,
      gateExperiment,
      addFeedback,
      getReviewProgress,
      awaitReview,
    ]) {
      // SDK 1.0 returns a TaskDefinition, not a callable: it carries the
      // registered name and the undecorated body used to run it in-process.
      expect(typeof t).toBe("object");
      expect(typeof t.name).toBe("string");
      expect(typeof t.func).toBe("function");
    }
  });

  it("exposes the three retry constants", () => {
    expect(BRAINTRUST_RETRY).toEqual({
      maxRetries: 3,
      waitDurationMs: 1_000,
      backoffScaling: 2,
    });
    expect(BRAINTRUST_REVIEW_RETRY.waitDurationMs).toBe(30_000);
    expect(BRAINTRUST_REVIEW_RETRY.backoffScaling).toBe(1);
  });
});
