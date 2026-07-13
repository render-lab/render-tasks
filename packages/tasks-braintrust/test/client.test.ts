import { describe, expect, it, vi } from "vitest";
import {
  braintrustFetchPort,
  buildReviewQuery,
  sqlIdentifier,
  sqlString,
} from "../src/client.js";
import type { FetchLike } from "@render-lab/tasks-core";

/** A single JSON response with a chosen status. */
function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

/** A fetch fake that returns queued responses in order and records every call. */
function makeFetch(responses: unknown[]): FetchLike {
  const queue = [...responses];
  return vi.fn(async () => {
    const next = queue.shift();
    if (next === undefined) throw new Error("no more queued responses");
    return next as any;
  }) as unknown as FetchLike;
}

/** Parse the JSON body sent on the Nth fetch call. */
function bodyOf(fetchImpl: FetchLike, index = 0): any {
  const call = (fetchImpl as any).mock.calls[index];
  return JSON.parse(call[1].body);
}

/** The URL of the Nth fetch call. */
function urlOf(fetchImpl: FetchLike, index = 0): string {
  return (fetchImpl as any).mock.calls[index][0];
}

describe("braintrustFetchPort credentials", () => {
  it("reads BRAINTRUST_API_KEY lazily and throws only on the first port call", async () => {
    const fetchImpl = vi.fn() as unknown as FetchLike;
    const port = braintrustFetchPort({ fetchImpl, env: {} });

    // Building the port must not touch the credential or the network.
    expect(fetchImpl).not.toHaveBeenCalled();

    await expect(
      port.ensureDataset({ projectId: "p1", name: "d1" }),
    ).rejects.toThrow(/BRAINTRUST_API_KEY/);
    // The missing-credential error fires before any network call.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("defaults the base URL to https://api.braintrust.dev with Bearer auth", async () => {
    const fetchImpl = makeFetch([jsonResponse({ objects: [] }), jsonResponse({ id: "d1" })]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await port.ensureDataset({ projectId: "p1", name: "d1" });

    expect(urlOf(fetchImpl, 0)).toBe(
      "https://api.braintrust.dev/v1/dataset?project_id=p1&dataset_name=d1",
    );
    const headers = (fetchImpl as any).mock.calls[0][1].headers;
    expect(headers.authorization).toBe("Bearer bt_test");
  });

  it("overrides the base URL from BRAINTRUST_API_URL", async () => {
    const fetchImpl = makeFetch([jsonResponse({ objects: [{ id: "d1" }] })]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: {
        BRAINTRUST_API_KEY: "bt_test",
        BRAINTRUST_API_URL: "https://bt.internal",
      },
    });

    await port.ensureDataset({ projectId: "p1", name: "d1" });
    expect(urlOf(fetchImpl, 0)).toBe(
      "https://bt.internal/v1/dataset?project_id=p1&dataset_name=d1",
    );
  });
});

describe("braintrustFetchPort datasets", () => {
  it("finds an existing dataset by project_id + name without creating", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({
        objects: [
          { id: "ds_1", project_id: "p1", name: "d1", description: "hi" },
        ],
      }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await expect(
      port.ensureDataset({ projectId: "p1", name: "d1" }),
    ).resolves.toEqual({
      id: "ds_1",
      projectId: "p1",
      name: "d1",
      description: "hi",
    });
    // Exactly one call — the GET. No POST, so no duplicate create.
    expect((fetchImpl as any).mock.calls).toHaveLength(1);
  });

  it("creates the dataset when the lookup returns no objects", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({ objects: [] }),
      jsonResponse({ id: "ds_new", project_id: "p1", name: "d1", description: null }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    const result = await port.ensureDataset({
      projectId: "p1",
      name: "d1",
      description: "made",
    });
    expect(result.id).toBe("ds_new");
    expect(urlOf(fetchImpl, 1)).toBe("https://api.braintrust.dev/v1/dataset");
    expect((fetchImpl as any).mock.calls[1][1].method).toBe("POST");
    expect(bodyOf(fetchImpl, 1)).toEqual({
      project_id: "p1",
      name: "d1",
      description: "made",
    });
  });

  it("sends stable caller row IDs as insert events and returns them", async () => {
    const fetchImpl = makeFetch([jsonResponse({ row_ids: ["r1", "r2"] })]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    const ids = await port.upsertDatasetRows({
      datasetId: "ds_1",
      rows: [
        { id: "r1", input: { q: "a" }, expected: 1 },
        { id: "r2", input: { q: "b" }, tags: ["t"] },
      ],
    });
    expect(ids).toEqual(["r1", "r2"]);
    expect(urlOf(fetchImpl, 0)).toBe(
      "https://api.braintrust.dev/v1/dataset/ds_1/insert",
    );
    expect(bodyOf(fetchImpl, 0)).toEqual({
      events: [
        { id: "r1", input: { q: "a" }, expected: 1 },
        { id: "r2", input: { q: "b" }, tags: ["t"] },
      ],
    });
  });

  it("maps fetched rows and the pagination cursor", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({
        events: [{ id: "r1", input: { q: "a" }, expected: 2, tags: ["x"] }],
        cursor: "c2",
      }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await expect(
      port.listDatasetRows({ datasetId: "ds_1", limit: 10 }),
    ).resolves.toEqual({
      rows: [{ id: "r1", input: { q: "a" }, expected: 2, tags: ["x"] }],
      nextCursor: "c2",
    });
  });

  it("rejects a listDatasetRows result at or above the 4 MB boundary limit", async () => {
    const big = "x".repeat(4 * 1024 * 1024 + 16);
    const fetchImpl = makeFetch([
      jsonResponse({ events: [{ id: "r1", input: big }], cursor: null }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await expect(
      port.listDatasetRows({ datasetId: "ds_1" }),
    ).rejects.toThrow(/byte limit/);
  });

  it("soft-deletes rows with _object_delete: true", async () => {
    const fetchImpl = makeFetch([jsonResponse({ row_ids: ["r1"] })]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await port.deleteDatasetRows({ datasetId: "ds_1", rowIds: ["r1", "r2"] });
    expect(bodyOf(fetchImpl, 0)).toEqual({
      events: [
        { id: "r1", _object_delete: true },
        { id: "r2", _object_delete: true },
      ],
    });
  });
});

describe("braintrustFetchPort evaluation and experiments", () => {
  it("sends saved function references and repo_info, then maps the summary", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({
        summary: {
          project_name: "proj",
          experiment_name: "exp",
          experiment_id: "e1",
          experiment_url: "https://braintrust.dev/e1",
          comparison_experiment_name: "base",
          scores: {
            accuracy: { score: 0.9, diff: 0.1, improvements: 3, regressions: 1 },
          },
          metrics: { error_rate: { metric: 0.05, unit: "ratio" } },
        },
      }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    const summary = await port.runEval({
      projectId: "p1",
      datasetId: "ds_1",
      task: { functionId: "fn_task", version: "v1" },
      scores: [{ functionId: "fn_score" }],
      experimentName: "exp",
      repoCommit: "abc123",
    });

    expect(urlOf(fetchImpl, 0)).toBe("https://api.braintrust.dev/v1/eval");
    expect(bodyOf(fetchImpl, 0)).toEqual({
      project_id: "p1",
      data: { dataset_id: "ds_1" },
      task: { function_id: "fn_task", version: "v1" },
      scores: [{ function_id: "fn_score" }],
      stream: false,
      experiment_name: "exp",
      repo_info: { commit: "abc123" },
    });
    expect(summary).toEqual({
      projectName: "proj",
      experimentName: "exp",
      experimentId: "e1",
      experimentUrl: "https://braintrust.dev/e1",
      comparisonExperimentName: "base",
      scores: {
        accuracy: { score: 0.9, diff: 0.1, improvements: 3, regressions: 1 },
      },
      metrics: { error_rate: { metric: 0.05, unit: "ratio" } },
    });
  });

  it("omits repo_info when no repoCommit is given", async () => {
    const fetchImpl = makeFetch([jsonResponse({ summary: {} })]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await port.runEval({
      projectId: "p1",
      datasetId: "ds_1",
      task: { functionId: "fn_task" },
      scores: [{ functionId: "fn_score" }],
    });
    expect(bodyOf(fetchImpl, 0).repo_info).toBeUndefined();
  });

  it("finds an existing experiment without creating a second", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({
        objects: [
          {
            id: "e1",
            project_id: "p1",
            name: "exp",
            description: null,
            base_exp_id: "base_1",
          },
        ],
      }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await expect(
      port.ensureExperiment({ projectId: "p1", name: "exp" }),
    ).resolves.toEqual({
      id: "e1",
      projectId: "p1",
      name: "exp",
      description: null,
      baseExperimentId: "base_1",
    });
    expect((fetchImpl as any).mock.calls).toHaveLength(1);
  });

  it("creates an experiment with base_exp_id when none exists", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({ objects: [] }),
      jsonResponse({ id: "e2", project_id: "p1", name: "exp", base_exp_id: "b" }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await port.ensureExperiment({
      projectId: "p1",
      name: "exp",
      baseExperimentId: "b",
    });
    expect(bodyOf(fetchImpl, 1)).toEqual({
      project_id: "p1",
      name: "exp",
      base_exp_id: "b",
    });
  });

  it("maps score and metric summaries and forwards a comparison experiment", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({
        project_name: "proj",
        experiment_name: "exp",
        experiment_id: "e1",
        experiment_url: "u",
        comparison_experiment_name: null,
        scores: { acc: { score: 0.8 } },
        metrics: { error_rate: { metric: 0.1, unit: null } },
      }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    const summary = await port.summarizeExperiment({
      experimentId: "e1",
      comparisonExperimentId: "e0",
    });
    expect(urlOf(fetchImpl, 0)).toBe(
      "https://api.braintrust.dev/v1/experiment/e1/summarize?summarize_scores=true&comparison_experiment_id=e0",
    );
    expect(summary.scores.acc).toEqual({
      score: 0.8,
      diff: null,
      improvements: 0,
      regressions: 0,
    });
    expect(summary.metrics.error_rate).toEqual({ metric: 0.1, unit: null });
  });
});

describe("braintrustFetchPort feedback and review", () => {
  it("posts a single feedback item scoped to one stable row", async () => {
    const fetchImpl = makeFetch([jsonResponse({})]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await port.addFeedback({
      experimentId: "e1",
      rowId: "r1",
      scores: { quality: 1 },
      comment: "good",
      source: "api",
    });
    expect(urlOf(fetchImpl, 0)).toBe(
      "https://api.braintrust.dev/v1/experiment/e1/feedback",
    );
    expect(bodyOf(fetchImpl, 0)).toEqual({
      feedback: [
        { id: "r1", scores: { quality: 1 }, comment: "good", source: "api" },
      ],
    });
  });

  it("derives review progress from a parameterized, escaped BTQL query", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({ data: [{ reviewed: 2, total: 5 }] }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    const progress = await port.getReviewProgress({
      experimentId: "e'1",
      scoreKey: 'qa"key',
    });
    expect(urlOf(fetchImpl, 0)).toBe("https://api.braintrust.dev/btql");
    const body = bodyOf(fetchImpl, 0);
    expect(body.fmt).toBe("json");
    // Identifier and literal are escaped, not interpolated raw.
    expect(body.query).toContain('scores."qa""key"');
    expect(body.query).toContain("experiment('e''1')");
    expect(progress).toEqual({
      experimentId: "e'1",
      scoreKey: 'qa"key',
      reviewed: 2,
      total: 5,
      pending: 3,
      complete: false,
    });
  });

  it("marks review complete only when total > 0 and reviewed >= total", async () => {
    const fetchImpl = makeFetch([
      jsonResponse({ data: [{ reviewed: 5, total: 5 }] }),
      jsonResponse({ data: [{ reviewed: 0, total: 0 }] }),
    ]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    const done = await port.getReviewProgress({ experimentId: "e1", scoreKey: "qa" });
    expect(done.complete).toBe(true);
    const empty = await port.getReviewProgress({ experimentId: "e1", scoreKey: "qa" });
    expect(empty.complete).toBe(false);
    expect(empty.pending).toBe(0);
  });

  it("issues exactly one fetch per port call (no vendor-side retry loop)", async () => {
    const fetchImpl = makeFetch([jsonResponse({ data: [{ reviewed: 1, total: 2 }] })]);
    const port = braintrustFetchPort({
      fetchImpl,
      env: { BRAINTRUST_API_KEY: "bt_test" },
    });

    await port.getReviewProgress({ experimentId: "e1", scoreKey: "qa" });
    expect((fetchImpl as any).mock.calls).toHaveLength(1);
  });
});

describe("BTQL escaping helpers", () => {
  it("escapes identifiers and string literals", () => {
    expect(sqlIdentifier('a"b')).toBe('"a""b"');
    expect(sqlString("a'b")).toBe("'a''b'");
  });

  it("counts only root rows as total and scored rows as reviewed", () => {
    const query = buildReviewQuery({ experimentId: "e1", scoreKey: "qa" });
    expect(query).toContain("sum(CASE WHEN is_root THEN 1 ELSE 0 END) AS total");
    expect(query).toContain('scores."qa" IS NOT NULL');
  });
});
