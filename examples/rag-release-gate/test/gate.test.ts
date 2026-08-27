import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import {
  ANSWER_SCORE_KEY,
  runRagReleaseGateImpl,
  type RagReleaseGateOperations,
} from "../src/pipeline.js";

// Vendor coordinates passed as per-run input so the composition test stays
// hermetic (no reliance on process.env).
const INPUT = {
  query: "How do durable tasks retry?",
  queryVector: [0.1, 0.2, 0.3],
  runId: "run_abc",
  pineconeIndex: "docs",
  braintrustProjectId: "proj_1",
  braintrustExperimentName: "rag-nightly",
  langsmithDatasetId: "ds_1",
  langsmithExperimentName: "rag-nightly",
};

describe("rag-release-gate config", () => {
  it("requires query, queryVector, and runId per invocation", () => {
    expect(() => loadConfig({ ...INPUT, query: "" }, {})).toThrow(/query/);
    expect(() => loadConfig({ ...INPUT, queryVector: [] }, {})).toThrow(
      /queryVector/,
    );
    expect(() => loadConfig({ ...INPUT, runId: "" }, {})).toThrow(/runId/);
  });

  it("fails with guidance when a vendor coordinate is missing", () => {
    expect(() =>
      loadConfig(
        { query: "q", queryVector: [1], runId: "r" },
        {},
      ),
    ).toThrow(/PINECONE_INDEX/);
  });

  it("resolves optional fields from the environment", () => {
    const cfg = loadConfig(
      { query: "q", queryVector: [1], runId: "r" },
      {
        PINECONE_INDEX: "docs",
        PINECONE_NAMESPACE: "prod",
        LLM_MODEL: "anthropic/claude",
        BRAINTRUST_PROJECT_ID: "proj_1",
        BRAINTRUST_EXPERIMENT_NAME: "exp",
        LANGSMITH_DATASET_ID: "ds_1",
        LANGSMITH_EXPERIMENT_NAME: "exp",
      },
    );
    expect(cfg.pineconeIndex).toBe("docs");
    expect(cfg.pineconeNamespace).toBe("prod");
    expect(cfg.model).toBe("anthropic/claude");
  });

  it("applies documented defaults and clamps topK", () => {
    expect(loadConfig(INPUT, {}).topK).toBe(5);
    expect(loadConfig({ ...INPUT, topK: 5_000 }, {}).topK).toBe(1_000);
    expect(loadConfig(INPUT, {}).minimumAnswerScore).toBe(0.8);
    expect(loadConfig(INPUT, {}).maximumErrorRate).toBe(0.05);
  });

  it("lets per-run input override the environment", () => {
    const cfg = loadConfig(
      { ...INPUT, braintrustProjectId: "override", minimumAnswerScore: 0.95 },
      {},
    );
    expect(cfg.braintrustProjectId).toBe("override");
    expect(cfg.minimumAnswerScore).toBe(0.95);
  });
});

/** Happy-path fakes whose edge-case behavior each test selectively overrides. */
function baseOperations(): RagReleaseGateOperations {
  return {
    search: vi.fn(async () => ({
      namespace: "",
      matches: [
        {
          id: "doc_a",
          score: 0.91,
          metadata: { text: "Durable retries replay the task from its last step." },
        },
        {
          id: "doc_b",
          score: 0.88,
          metadata: { text: "Each attempt is one observable run." },
        },
      ],
    })),
    complete: vi.fn(async () => ({
      text: "Durable tasks retry by replaying [1] and each attempt is one run [2].",
      model: "test/model",
    })),
    braintrustEnsureExperiment: vi.fn(async () => ({
      id: "bt_exp_1",
      projectId: "proj_1",
      name: "rag-nightly",
      description: null,
      baseExperimentId: null,
    })),
    braintrustLogResults: vi.fn(async () => ({ rowIds: ["run_abc"] })),
    braintrustGate: vi.fn(async (input) => ({
      passed: true as const,
      summary: {
        projectName: "proj_1",
        experimentName: "rag-nightly",
        experimentId: input.experimentId,
        experimentUrl: "https://braintrust.dev/exp/bt_exp_1",
        comparisonExperimentName: null,
        scores: {},
        metrics: {},
      },
    })),
    langsmithEnsureExperiment: vi.fn(async () => ({
      id: "ls_exp_1",
      name: "rag-nightly",
      referenceDatasetId: "ds_1",
      description: null,
      startTime: "2026-07-13T00:00:00Z",
      endTime: null,
    })),
    langsmithLogRuns: vi.fn(async () => ({ runIds: ["run_abc"] })),
    langsmithCloseExperiment: vi.fn(async (input) => ({
      experimentId: input.experimentId,
      endTime: input.endTime ?? "2026-07-13T00:01:00Z",
      closed: true as const,
    })),
    langsmithGate: vi.fn(async (input) => ({
      passed: true as const,
      stats: {
        experimentId: input.experimentId,
        runCount: 1,
        errorRate: 0,
        latencyP50: null,
        latencyP99: null,
        totalTokens: null,
        totalCost: null,
        feedback: {},
      },
    })),
  };
}

describe("rag-release-gate composition", () => {
  it("retrieves, generates, logs, and releases when both gates pass", async () => {
    const operations = baseOperations();

    const result = await runRagReleaseGateImpl(fakeCtx(), INPUT, operations);

    // 1) Pinecone retrieval carried both matches with metadata.text.
    expect(operations.search).toHaveBeenCalledWith(
      expect.objectContaining({
        indexName: "docs",
        vector: [0.1, 0.2, 0.3],
        topK: 5,
        includeMetadata: true,
      }),
    );

    // 2) The generation prompt included BOTH retrieved snippets.
    const completeArg = (operations.complete as ReturnType<typeof vi.fn>).mock
      .calls[0][0];
    expect(completeArg.prompt).toContain(
      "Durable retries replay the task from its last step.",
    );
    expect(completeArg.prompt).toContain("Each attempt is one observable run.");

    // 3) Braintrust logged the same stable runId.
    expect(operations.braintrustLogResults).toHaveBeenCalledWith(
      expect.objectContaining({
        experimentId: "bt_exp_1",
        rows: [expect.objectContaining({ id: "run_abc" })],
      }),
    );

    // 4) LangSmith logged the same runId with a trace ID equal to runId.
    expect(operations.langsmithLogRuns).toHaveBeenCalledWith(
      expect.objectContaining({
        experimentId: "ls_exp_1",
        runs: [expect.objectContaining({ id: "run_abc", traceId: "run_abc" })],
      }),
    );

    // closeExperiment runs before the LangSmith gate.
    const closeOrder = (
      operations.langsmithCloseExperiment as ReturnType<typeof vi.fn>
    ).mock.invocationCallOrder[0];
    const gateOrder = (operations.langsmithGate as ReturnType<typeof vi.fn>).mock
      .invocationCallOrder[0];
    expect(closeOrder).toBeLessThan(gateOrder);

    // 5) Both gates received the same answer-score minimum and error-rate maximum.
    for (const gate of [operations.braintrustGate, operations.langsmithGate]) {
      expect(gate).toHaveBeenCalledWith(
        expect.objectContaining({
          thresholds: {
            minimumScores: { [ANSWER_SCORE_KEY]: 0.8 },
            maximumErrorRate: 0.05,
          },
        }),
      );
    }

    // 6) The release is cleared only after both gates passed.
    expect(result).toEqual({
      runId: "run_abc",
      answer:
        "Durable tasks retry by replaying [1] and each attempt is one run [2].",
      sourceIds: ["doc_a", "doc_b"],
      braintrustExperimentId: "bt_exp_1",
      langsmithExperimentId: "ls_exp_1",
      released: true,
    });
  });

  it("rejects before releasing when the Braintrust gate fails", async () => {
    const operations = baseOperations();
    operations.braintrustGate = vi.fn(async () => {
      throw new Error(
        'Release gate failed: [{"metric":"answer_correctness","actual":0.6,"operator":">=","threshold":0.8}]',
      );
    });

    await expect(runRagReleaseGateImpl(fakeCtx(), INPUT, operations)).rejects.toThrow(
      /Release gate failed:/,
    );
    // The LangSmith gate is downstream of the Braintrust gate, so it never ran.
    expect(operations.langsmithGate).not.toHaveBeenCalled();
  });

  it("rejects before releasing when the LangSmith gate fails", async () => {
    const operations = baseOperations();
    operations.langsmithGate = vi.fn(async () => {
      throw new Error(
        'Release gate failed: [{"metric":"error_rate","actual":0.2,"operator":"<=","threshold":0.05}]',
      );
    });

    await expect(runRagReleaseGateImpl(fakeCtx(), INPUT, operations)).rejects.toThrow(
      /Release gate failed:/,
    );
  });

  it("throws when Pinecone returns no usable context", async () => {
    const operations = baseOperations();
    operations.search = vi.fn(async () => ({
      namespace: "",
      matches: [{ id: "doc_a", score: 0.5, metadata: { title: "no text field" } }],
    }));

    await expect(runRagReleaseGateImpl(fakeCtx(), INPUT, operations)).rejects.toThrow(
      /no usable context/,
    );
  });
});
