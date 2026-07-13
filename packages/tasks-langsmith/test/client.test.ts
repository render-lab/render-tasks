import { describe, expect, it, vi } from "vitest";
import {
  langSmithHybridPort,
  type LangSmithSdk,
  type LangSmithSdkFactory,
  type LsDataset,
  type LsExample,
  type LsProject,
} from "../src/client.js";
import type { FetchLike } from "@render-lab/tasks-core";

// --- Test doubles ----------------------------------------------------------

/** Wrap an array as an async iterable, matching the SDK's list-method shape. */
function asyncIter<T>(items: T[]): AsyncIterable<T> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const item of items) yield item;
    },
  };
}

interface SdkOverrides {
  datasets?: LsDataset[];
  examples?: LsExample[];
  projects?: LsProject[];
  project?: LsProject;
}

/** A structural fake SDK implementing exactly the methods `LangSmithSdk` names. */
function makeSdk(overrides: SdkOverrides = {}) {
  const sdk = {
    listDatasets: vi.fn((_props: unknown) => asyncIter(overrides.datasets ?? [])),
    createDataset: vi.fn(async (name: string, opts?: { description?: string }) => ({
      id: "ds_created",
      name,
      description: opts?.description ?? null,
      created_at: "2026-07-13T00:00:00Z",
    })),
    createExamples: vi.fn(async (_uploads: unknown) => ({})),
    updateExamples: vi.fn(async (_update: unknown) => ({})),
    listExamples: vi.fn((_props: unknown) => asyncIter(overrides.examples ?? [])),
    listProjects: vi.fn((_props: unknown) => asyncIter(overrides.projects ?? [])),
    createProject: vi.fn(
      async (props: { projectName: string; referenceDatasetId?: string; description?: string }) => ({
        id: "pr_created",
        name: props.projectName,
        reference_dataset_id: props.referenceDatasetId ?? null,
        description: props.description ?? null,
        start_time: "2026-07-13T00:00:00Z",
        end_time: null,
      }),
    ),
    readProject: vi.fn(async (_props: unknown) => overrides.project ?? { id: "pr", name: "n", start_time: "t" }),
    createFeedback: vi.fn(async (_runId: unknown, _key: unknown, _opts: unknown) => ({})),
  };
  return sdk;
}

function factoryFor(
  sdk: unknown,
  spy?: (config: { apiKey: string; apiUrl: string; workspaceId?: string }) => void,
): LangSmithSdkFactory {
  return {
    create(config) {
      spy?.(config);
      return sdk as unknown as LangSmithSdk;
    },
  };
}

/** A JSON `fetch` response. */
function res(status: number, json: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(json),
    json: async () => json,
  };
}

// --- Lazy credential + config ----------------------------------------------

describe("langSmithHybridPort — lazy credentials and config", () => {
  it("constructs the SDK lazily on first SDK-backed call", async () => {
    const create = vi.fn();
    const sdk = makeSdk({ datasets: [] });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk, create),
    });
    // Building the port must not read the credential or construct the client.
    expect(create).not.toHaveBeenCalled();

    await port.ensureDataset({ name: "d" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      apiKey: "ls_test",
      apiUrl: "https://api.smith.langchain.com",
    });
  });

  it("throws on a missing LANGSMITH_API_KEY only at first use", async () => {
    const create = vi.fn();
    const port = langSmithHybridPort({
      env: {},
      sdkFactory: factoryFor(makeSdk(), create),
    });
    expect(create).not.toHaveBeenCalled();
    await expect(port.ensureDataset({ name: "d" })).rejects.toThrow(/LANGSMITH_API_KEY/);
    expect(create).not.toHaveBeenCalled();
  });

  it("defaults LANGSMITH_ENDPOINT and maps LANGSMITH_WORKSPACE_ID to workspaceId", async () => {
    const create = vi.fn();
    const port = langSmithHybridPort({
      env: {
        LANGSMITH_API_KEY: "ls_test",
        LANGSMITH_ENDPOINT: "https://eu.smith.langchain.com",
        LANGSMITH_WORKSPACE_ID: "ws_1",
      },
      sdkFactory: factoryFor(makeSdk({ datasets: [] }), create),
    });
    await port.ensureDataset({ name: "d" });
    expect(create).toHaveBeenCalledWith({
      apiKey: "ls_test",
      apiUrl: "https://eu.smith.langchain.com",
      workspaceId: "ws_1",
    });
  });

  it("memoizes the SDK — one construction across many SDK calls (no vendor retry loop)", async () => {
    const create = vi.fn();
    const sdk = makeSdk({ datasets: [], examples: [] });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk, create),
    });
    await port.ensureDataset({ name: "d" });
    await port.listExamples({ datasetId: "ds", limit: 10 });
    expect(create).toHaveBeenCalledTimes(1);
    // The port never internally loops/polls: one list call per port call.
    expect(sdk.listExamples).toHaveBeenCalledTimes(1);
  });

  it("reads LANGSMITH_API_KEY lazily for REST calls and throws before any network I/O", async () => {
    const fetchImpl = vi.fn() as unknown as FetchLike;
    const port = langSmithHybridPort({ env: {}, fetchImpl });
    await expect(
      port.closeExperiment({ experimentId: "pr_1", endTime: "2026-07-13T00:00:00Z" }),
    ).rejects.toThrow(/LANGSMITH_API_KEY/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// --- SDK-backed operations -------------------------------------------------

describe("langSmithHybridPort — SDK-backed datasets, examples, projects", () => {
  it("finds an existing dataset by exact name without creating", async () => {
    const sdk = makeSdk({
      datasets: [
        { id: "ds_1", name: "eval-set", description: "d", created_at: "2026-07-13T00:00:00Z" },
      ],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    await expect(port.ensureDataset({ name: "eval-set" })).resolves.toEqual({
      id: "ds_1",
      name: "eval-set",
      description: "d",
      createdAt: "2026-07-13T00:00:00Z",
    });
    expect(sdk.createDataset).not.toHaveBeenCalled();
  });

  it("creates a dataset when no exact-name match exists", async () => {
    const sdk = makeSdk({
      datasets: [{ id: "ds_x", name: "other", description: null, created_at: "t" }],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    const result = await port.ensureDataset({ name: "eval-set", description: "new" });
    expect(sdk.createDataset).toHaveBeenCalledWith("eval-set", { description: "new" });
    expect(result.name).toBe("eval-set");
  });

  it("upserts examples: creates missing IDs, updates existing IDs, keeps input order", async () => {
    const sdk = makeSdk({
      examples: [{ id: "ex_2", dataset_id: "ds_1", inputs: {}, created_at: "t" }],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    const ids = await port.upsertExamples({
      datasetId: "ds_1",
      examples: [
        { id: "ex_1", inputs: { q: "a" } },
        { id: "ex_2", inputs: { q: "b" }, outputs: { a: "y" } },
      ],
    });
    expect(ids).toEqual(["ex_1", "ex_2"]);
    // Stable IDs and dataset scoping travel in the create body.
    expect(sdk.createExamples).toHaveBeenCalledWith([
      { id: "ex_1", dataset_id: "ds_1", inputs: { q: "a" } },
    ]);
    expect(sdk.updateExamples).toHaveBeenCalledWith([
      { id: "ex_2", inputs: { q: "b" }, outputs: { a: "y" } },
    ]);
  });

  it("lists examples, maps DTOs, and derives the next offset from the page limit", async () => {
    const sdk = makeSdk({
      examples: [
        { id: "ex_1", dataset_id: "ds_1", inputs: { q: 1 }, outputs: { a: 2 }, created_at: "t1" },
        { id: "ex_2", dataset_id: "ds_1", inputs: { q: 3 }, created_at: "t2" },
      ],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    const result = await port.listExamples({ datasetId: "ds_1", limit: 2, offset: 4 });
    expect(result.examples).toEqual([
      { id: "ex_1", datasetId: "ds_1", inputs: { q: 1 }, outputs: { a: 2 }, createdAt: "t1" },
      { id: "ex_2", datasetId: "ds_1", inputs: { q: 3 }, createdAt: "t2" },
    ]);
    expect(result.nextOffset).toBe(6);
  });

  it("rejects a list-examples result at or above the 4 MB task boundary", async () => {
    const big = "x".repeat(2_200_000);
    const sdk = makeSdk({
      examples: [
        { id: "ex_1", dataset_id: "ds_1", inputs: { blob: big }, created_at: "t1" },
        { id: "ex_2", dataset_id: "ds_1", inputs: { blob: big }, created_at: "t2" },
      ],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    await expect(port.listExamples({ datasetId: "ds_1", limit: 2 })).rejects.toThrow(
      /task limit|Lower the limit/,
    );
  });

  it("finds an experiment by exact name and validates its reference dataset", async () => {
    const sdk = makeSdk({
      projects: [
        {
          id: "pr_1",
          name: "run-42",
          reference_dataset_id: "ds_1",
          description: null,
          start_time: "t",
          end_time: null,
        },
      ],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    await expect(
      port.ensureExperiment({ name: "run-42", referenceDatasetId: "ds_1" }),
    ).resolves.toMatchObject({ id: "pr_1", referenceDatasetId: "ds_1" });
    expect(sdk.createProject).not.toHaveBeenCalled();
  });

  it("rejects an existing experiment bound to a different reference dataset", async () => {
    const sdk = makeSdk({
      projects: [
        {
          id: "pr_1",
          name: "run-42",
          reference_dataset_id: "ds_OTHER",
          start_time: "t",
        },
      ],
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    await expect(
      port.ensureExperiment({ name: "run-42", referenceDatasetId: "ds_1" }),
    ).rejects.toThrow(/reference dataset/);
    expect(sdk.createProject).not.toHaveBeenCalled();
  });

  it("maps project stats, collapsing missing optional metrics to null", async () => {
    const sdk = makeSdk({
      project: {
        id: "pr_1",
        name: "run-42",
        start_time: "t",
        run_count: 12,
        error_rate: 0.25,
        latency_p50: 100,
        feedback_stats: { correctness: { n: 8, avg: 0.9 } },
      },
    });
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    const stats = await port.getExperimentStats({ experimentId: "pr_1" });
    expect(sdk.readProject).toHaveBeenCalledWith({ projectId: "pr_1", includeStats: true });
    expect(stats).toEqual({
      experimentId: "pr_1",
      runCount: 12,
      errorRate: 0.25,
      latencyP50: 100,
      latencyP99: null,
      totalTokens: null,
      totalCost: null,
      feedback: { correctness: { key: "correctness", count: 8, mean: 0.9 } },
    });
  });

  it("adds feedback through the SDK with the caller-provided feedback ID", async () => {
    const sdk = makeSdk();
    const port = langSmithHybridPort({
      env: { LANGSMITH_API_KEY: "ls_test" },
      sdkFactory: factoryFor(sdk),
    });
    await port.addFeedback({
      feedbackId: "fb_1",
      runId: "run_1",
      key: "correctness",
      score: 1,
      comment: "great",
    });
    expect(sdk.createFeedback).toHaveBeenCalledWith("run_1", "correctness", {
      feedbackId: "fb_1",
      score: 1,
      comment: "great",
    });
  });
});

// --- REST-backed operations ------------------------------------------------

describe("langSmithHybridPort — REST-backed runs, close, comparison, review", () => {
  const env = { LANGSMITH_API_KEY: "ls_test" };

  it("logs experiment runs via POST /api/v1/runs/batch with stable run and trace IDs", async () => {
    const fetchImpl = vi.fn(async () => res(202, {})) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    const ids = await port.logExperimentRuns({
      experimentId: "pr_1",
      runs: [
        {
          id: "run_1",
          traceId: "trace_1",
          name: "answer",
          runType: "chain",
          inputs: { q: "a" },
          outputs: { a: "b" },
          startTime: "2026-07-13T00:00:00Z",
          endTime: "2026-07-13T00:00:01Z",
          metadata: { model: "x" },
        },
      ],
    });
    expect(ids).toEqual(["run_1"]);
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://api.smith.langchain.com/api/v1/runs/batch");
    expect(init.method).toBe("POST");
    expect(init.headers["x-api-key"]).toBe("ls_test");
    const body = JSON.parse(init.body);
    expect(body.post[0]).toMatchObject({
      id: "run_1",
      trace_id: "trace_1",
      run_type: "chain",
      session_id: "pr_1",
      extra: { metadata: { model: "x" } },
    });
  });

  it("closes an experiment via PATCH /api/v1/sessions/{id} with a deterministic end time", async () => {
    const fetchImpl = vi.fn(async () => res(200, {})) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    const result = await port.closeExperiment({
      experimentId: "pr_1",
      endTime: "2026-07-13T12:00:00Z",
    });
    expect(result).toEqual({
      experimentId: "pr_1",
      endTime: "2026-07-13T12:00:00Z",
      closed: true,
    });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://api.smith.langchain.com/api/v1/sessions/pr_1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toEqual({ end_time: "2026-07-13T12:00:00Z" });
  });

  it("creates a comparison via POST /api/v1/datasets/comparative with the caller comparison ID", async () => {
    const fetchImpl = vi.fn(async () =>
      res(200, { id: "cmp_1", name: "A vs B", created_at: "2026-07-13T00:00:00Z" }),
    ) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    const result = await port.createComparison({
      comparisonId: "cmp_1",
      name: "A vs B",
      experimentIds: ["pr_1", "pr_2"],
      referenceDatasetId: "ds_1",
    });
    expect(result).toEqual({
      id: "cmp_1",
      name: "A vs B",
      experimentIds: ["pr_1", "pr_2"],
      referenceDatasetId: "ds_1",
      createdAt: "2026-07-13T00:00:00Z",
    });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://api.smith.langchain.com/api/v1/datasets/comparative");
    expect(JSON.parse(init.body)).toMatchObject({
      id: "cmp_1",
      experiment_ids: ["pr_1", "pr_2"],
      reference_dataset_id: "ds_1",
    });
  });

  it("starts a review by ensuring the queue then assigning stable run IDs", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: { method?: string }) => {
      if (url.includes("/annotation-queues?name=")) return res(200, []);
      if (url.endsWith("/annotation-queues") && init?.method === "POST") {
        return res(200, { id: "q_1", name: "reviews" });
      }
      if (url.endsWith("/annotation-queues/q_1/runs")) return res(200, {});
      throw new Error(`unexpected url ${url}`);
    }) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    const result = await port.startReview({
      queueName: "reviews",
      runIds: ["run_1", "run_2"],
      feedbackKeys: ["correctness"],
    });
    expect(result).toEqual({
      queueId: "q_1",
      runIds: ["run_1", "run_2"],
      feedbackKeys: ["correctness"],
    });
    const assignCall = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      ([u]: [string]) => u.endsWith("/annotation-queues/q_1/runs"),
    );
    expect(JSON.parse(assignCall[1].body)).toEqual(["run_1", "run_2"]);
  });

  it("normalizes a 409 on queue assignment to success (convergent assignment)", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("/annotation-queues?name=")) return res(200, [{ id: "q_1", name: "reviews" }]);
      if (url.endsWith("/annotation-queues/q_1/runs")) return res(409, { detail: "already queued" });
      throw new Error(`unexpected url ${url}`);
    }) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    await expect(
      port.startReview({ queueName: "reviews", runIds: ["run_1"], feedbackKeys: ["k"] }),
    ).resolves.toMatchObject({ queueId: "q_1" });
  });

  it("derives review progress: a run is reviewed only when every feedback key is present", async () => {
    const fetchImpl = vi.fn(async () =>
      res(200, [
        { run_id: "run_1", key: "correctness" },
        { run_id: "run_1", key: "helpfulness" },
        { run_id: "run_2", key: "correctness" },
      ]),
    ) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    const progress = await port.getReviewProgress({
      queueId: "q_1",
      runIds: ["run_1", "run_2"],
      feedbackKeys: ["correctness", "helpfulness"],
    });
    expect(progress).toEqual({
      queueId: "q_1",
      reviewedRunIds: ["run_1"],
      pendingRunIds: ["run_2"],
      complete: false,
    });
    const [url] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toContain("/api/v1/feedback?");
    expect(url).toContain("run=run_1");
  });

  it("propagates a non-2xx error on a read (no blanket 404/error normalization)", async () => {
    const fetchImpl = vi.fn(async () => res(500, { detail: "boom" })) as unknown as FetchLike;
    const port = langSmithHybridPort({ env, fetchImpl });
    await expect(
      port.getReviewProgress({ queueId: "q_1", runIds: ["run_1"], feedbackKeys: ["k"] }),
    ).rejects.toThrow(/LangSmith API/);
  });
});
