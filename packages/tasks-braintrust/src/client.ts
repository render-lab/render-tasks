import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  AddFeedbackInput,
  DatasetDTO,
  DatasetRowDTO,
  DeleteDatasetRowsInput,
  EnsureDatasetInput,
  EnsureExperimentInput,
  ExperimentDTO,
  ExperimentSummaryDTO,
  GetReviewProgressInput,
  JsonObject,
  JsonValue,
  ListDatasetRowsInput,
  ListDatasetRowsResult,
  LogExperimentResultsInput,
  MetricSummaryDTO,
  RunEvalInput,
  ReviewProgressDTO,
  SavedFunctionRef,
  ScoreSummaryDTO,
  SummarizeExperimentInput,
  UpsertDatasetRowsInput,
} from "./types.js";

export type { FetchLike };

/** Braintrust cloud default; overridable via `BRAINTRUST_API_URL` (self-hosted / test). */
const DEFAULT_BASE_URL = "https://api.braintrust.dev";

/**
 * Hard ceiling for a serialized task result crossing the workflow boundary
 * (ADR-0020). A read/list that would return at or above this must fail with
 * guidance rather than exceed the 4 MB argument/result limit.
 */
const MAX_RESULT_BYTES = 4 * 1024 * 1024;

/**
 * The slice of the Braintrust REST API the tasks need. Impls depend on this
 * port so they can be unit-tested with a fake; the default implementation
 * calls Braintrust directly over `fetch` (ADR-0005 — no Braintrust SDK, CLI,
 * or transpiler dep). Every method returns a JSON-serializable DTO, never a
 * raw Braintrust response.
 */
export interface BraintrustPort {
  ensureDataset(input: EnsureDatasetInput): Promise<DatasetDTO>;
  upsertDatasetRows(input: UpsertDatasetRowsInput): Promise<string[]>;
  listDatasetRows(input: ListDatasetRowsInput): Promise<ListDatasetRowsResult>;
  deleteDatasetRows(input: DeleteDatasetRowsInput): Promise<void>;
  runEval(input: RunEvalInput): Promise<ExperimentSummaryDTO>;
  ensureExperiment(input: EnsureExperimentInput): Promise<ExperimentDTO>;
  logExperimentResults(input: LogExperimentResultsInput): Promise<string[]>;
  summarizeExperiment(
    input: SummarizeExperimentInput,
  ): Promise<ExperimentSummaryDTO>;
  addFeedback(input: AddFeedbackInput): Promise<void>;
  getReviewProgress(input: GetReviewProgressInput): Promise<ReviewProgressDTO>;
}

export interface BraintrustDeps {
  braintrust: BraintrustPort;
}

export interface BraintrustFetchPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/** Escape a SQL identifier for BTQL by double-quoting and doubling embedded quotes. */
export function sqlIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

/** Escape a SQL string literal for BTQL by single-quoting and doubling embedded quotes. */
export function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * Count only root rows as `total` and rows carrying the requested review score
 * as `reviewed`. Identifiers and literals are escaped so a caller-supplied
 * score key or experiment id can never break out of the query.
 */
export function buildReviewQuery(input: GetReviewProgressInput): string {
  return `
SELECT
  sum(CASE WHEN scores.${sqlIdentifier(input.scoreKey)} IS NOT NULL THEN 1 ELSE 0 END) AS reviewed,
  sum(CASE WHEN is_root THEN 1 ELSE 0 END) AS total
FROM experiment(${sqlString(input.experimentId)})
`;
}

/** Throw once a serialized result would meet or exceed the 4 MB boundary limit. */
function assertWithinResultBudget(label: string, value: unknown): void {
  const bytes = Buffer.byteLength(JSON.stringify(value ?? null), "utf8");
  if (bytes >= MAX_RESULT_BYTES) {
    throw new Error(
      `Braintrust ${label} result is ${bytes} bytes, at or above the ${MAX_RESULT_BYTES} byte limit. ` +
        `Lower the limit or narrow the request.`,
    );
  }
}

/** Map a saved-function reference into the Braintrust `{ function_id, version }` shape. */
function toFunctionRef(ref: SavedFunctionRef): JsonObject {
  const out: JsonObject = { function_id: ref.functionId };
  if (ref.version !== undefined) out.version = ref.version;
  return out;
}

/** Map a raw Braintrust dataset/experiment list body to its `objects` array. */
function objectsOf(raw: any): any[] {
  return Array.isArray(raw?.objects) ? raw.objects : [];
}

function toDatasetDTO(raw: any): DatasetDTO {
  return {
    id: raw?.id ?? "",
    projectId: raw?.project_id ?? "",
    name: raw?.name ?? "",
    description: raw?.description ?? null,
  };
}

function toExperimentDTO(raw: any): ExperimentDTO {
  return {
    id: raw?.id ?? "",
    projectId: raw?.project_id ?? "",
    name: raw?.name ?? "",
    description: raw?.description ?? null,
    baseExperimentId: raw?.base_exp_id ?? null,
  };
}

function toDatasetRowDTO(raw: any): DatasetRowDTO {
  const row: DatasetRowDTO = { id: raw?.id ?? "", input: raw?.input ?? null };
  if (raw?.expected !== undefined) row.expected = raw.expected as JsonValue;
  if (raw?.metadata !== undefined) row.metadata = raw.metadata as JsonObject;
  if (Array.isArray(raw?.tags)) row.tags = raw.tags as string[];
  return row;
}

function toScoreSummary(raw: any): ScoreSummaryDTO {
  return {
    score: typeof raw?.score === "number" ? raw.score : null,
    diff: typeof raw?.diff === "number" ? raw.diff : null,
    improvements: typeof raw?.improvements === "number" ? raw.improvements : 0,
    regressions: typeof raw?.regressions === "number" ? raw.regressions : 0,
  };
}

function toMetricSummary(raw: any): MetricSummaryDTO {
  return {
    metric: typeof raw?.metric === "number" ? raw.metric : null,
    unit: typeof raw?.unit === "string" ? raw.unit : null,
  };
}

/** Map a raw Braintrust experiment-summary object into our DTO. */
function toExperimentSummary(raw: any): ExperimentSummaryDTO {
  const scores: Record<string, ScoreSummaryDTO> = {};
  const rawScores = raw?.scores ?? {};
  for (const key of Object.keys(rawScores)) {
    scores[key] = toScoreSummary(rawScores[key]);
  }
  const metrics: Record<string, MetricSummaryDTO> = {};
  const rawMetrics = raw?.metrics ?? {};
  for (const key of Object.keys(rawMetrics)) {
    metrics[key] = toMetricSummary(rawMetrics[key]);
  }
  return {
    projectName: raw?.project_name ?? "",
    experimentName: raw?.experiment_name ?? "",
    experimentId: raw?.experiment_id ?? "",
    experimentUrl: raw?.experiment_url ?? "",
    comparisonExperimentName: raw?.comparison_experiment_name ?? null,
    scores,
    metrics,
  };
}

/**
 * Default Braintrust port backed by direct `fetch` against the Braintrust REST
 * API (`https://api.braintrust.dev`, overridable via `BRAINTRUST_API_URL`).
 *
 * `BRAINTRUST_API_KEY` and `BRAINTRUST_API_URL` are read lazily per call (never
 * at import), so constructing the port never throws — only the first call does
 * (ADR-0007). A non-2xx response throws so the durable task retry fires
 * (ADR-0005); vendor-side retries do not exist for raw `fetch`. Deletes are
 * expressed as an idempotent `_object_delete` insert, so a repeated or
 * already-absent delete converges to success rather than a 404.
 */
export function braintrustFetchPort(
  opts: BraintrustFetchPortOptions = {},
): BraintrustPort {
  const env = opts.env ?? process.env;

  const apiKey = (): string => {
    const key = env.BRAINTRUST_API_KEY;
    if (!key) {
      throw new Error(
        "BRAINTRUST_API_KEY is required for the braintrust.* tasks.",
      );
    }
    return key;
  };

  const { call } = createHttpClient({
    baseUrl: () => env.BRAINTRUST_API_URL ?? DEFAULT_BASE_URL,
    auth: () => ({ authorization: `Bearer ${apiKey()}` }),
    label: "Braintrust API",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async ensureDataset(input) {
      const found = await call(
        `/v1/dataset?project_id=${encodeURIComponent(input.projectId)}` +
          `&dataset_name=${encodeURIComponent(input.name)}`,
      );
      const existing = objectsOf(found)[0];
      if (existing) return toDatasetDTO(existing);
      const created = await call("/v1/dataset", {
        method: "POST",
        body: {
          project_id: input.projectId,
          name: input.name,
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
        },
      });
      return toDatasetDTO(created);
    },

    async upsertDatasetRows(input) {
      const events = input.rows.map((row) => ({
        id: row.id,
        input: row.input,
        ...(row.expected !== undefined ? { expected: row.expected } : {}),
        ...(row.metadata !== undefined ? { metadata: row.metadata } : {}),
        ...(row.tags !== undefined ? { tags: row.tags } : {}),
      }));
      const data = await call(`/v1/dataset/${input.datasetId}/insert`, {
        method: "POST",
        body: { events },
      });
      return Array.isArray(data?.row_ids)
        ? (data.row_ids as string[])
        : input.rows.map((row) => row.id);
    },

    async listDatasetRows(input) {
      const data = await call(`/v1/dataset/${input.datasetId}/fetch`, {
        method: "POST",
        body: {
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.cursor !== undefined ? { cursor: input.cursor } : {}),
        },
      });
      const rawEvents = Array.isArray(data?.events) ? data.events : [];
      const result: ListDatasetRowsResult = {
        rows: rawEvents.map(toDatasetRowDTO),
        nextCursor: data?.cursor ?? null,
      };
      assertWithinResultBudget("listDatasetRows", result);
      return result;
    },

    async deleteDatasetRows(input) {
      // Braintrust soft-deletes via an insert carrying `_object_delete: true`.
      // Missing IDs and repeats converge to success — no DELETE, no 404.
      const events = input.rowIds.map((id) => ({ id, _object_delete: true }));
      await call(`/v1/dataset/${input.datasetId}/insert`, {
        method: "POST",
        body: { events },
      });
    },

    async runEval(input) {
      const body: JsonObject = {
        project_id: input.projectId,
        data: { dataset_id: input.datasetId },
        task: toFunctionRef(input.task),
        scores: input.scores.map(toFunctionRef),
        stream: false,
      };
      if (input.experimentName !== undefined)
        body.experiment_name = input.experimentName;
      if (input.metadata !== undefined) body.metadata = input.metadata;
      if (input.repoCommit !== undefined)
        body.repo_info = { commit: input.repoCommit };
      const data = await call("/v1/eval", { method: "POST", body });
      const summary = toExperimentSummary(data?.summary ?? data);
      assertWithinResultBudget("runEval", summary);
      return summary;
    },

    async ensureExperiment(input) {
      const found = await call(
        `/v1/experiment?project_id=${encodeURIComponent(input.projectId)}` +
          `&experiment_name=${encodeURIComponent(input.name)}`,
      );
      const existing = objectsOf(found)[0];
      if (existing) return toExperimentDTO(existing);
      const created = await call("/v1/experiment", {
        method: "POST",
        body: {
          project_id: input.projectId,
          name: input.name,
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.baseExperimentId !== undefined
            ? { base_exp_id: input.baseExperimentId }
            : {}),
        },
      });
      return toExperimentDTO(created);
    },

    async logExperimentResults(input) {
      const events = input.rows.map((row) => ({
        id: row.id,
        input: row.input,
        output: row.output,
        ...(row.expected !== undefined ? { expected: row.expected } : {}),
        ...(row.scores !== undefined ? { scores: row.scores } : {}),
        ...(row.metrics !== undefined ? { metrics: row.metrics } : {}),
        ...(row.metadata !== undefined ? { metadata: row.metadata } : {}),
        ...(row.tags !== undefined ? { tags: row.tags } : {}),
      }));
      const data = await call(`/v1/experiment/${input.experimentId}/insert`, {
        method: "POST",
        body: { events },
      });
      return Array.isArray(data?.row_ids)
        ? (data.row_ids as string[])
        : input.rows.map((row) => row.id);
    },

    async summarizeExperiment(input) {
      let path = `/v1/experiment/${input.experimentId}/summarize?summarize_scores=true`;
      if (input.comparisonExperimentId !== undefined) {
        path += `&comparison_experiment_id=${encodeURIComponent(input.comparisonExperimentId)}`;
      }
      const data = await call(path);
      const summary = toExperimentSummary(data);
      assertWithinResultBudget("summarizeExperiment", summary);
      return summary;
    },

    async addFeedback(input) {
      const item: JsonObject = { id: input.rowId };
      if (input.scores !== undefined) item.scores = input.scores;
      if (input.comment !== undefined) item.comment = input.comment;
      if (input.source !== undefined) item.source = input.source;
      await call(`/v1/experiment/${input.experimentId}/feedback`, {
        method: "POST",
        body: { feedback: [item] },
      });
    },

    async getReviewProgress(input) {
      const data = await call("/btql", {
        method: "POST",
        body: { query: buildReviewQuery(input), fmt: "json" },
      });
      const row = Array.isArray(data?.data) ? data.data[0] : undefined;
      const reviewed = typeof row?.reviewed === "number" ? row.reviewed : 0;
      const total = typeof row?.total === "number" ? row.total : 0;
      return {
        experimentId: input.experimentId,
        scoreKey: input.scoreKey,
        reviewed,
        total,
        pending: Math.max(0, total - reviewed),
        complete: total > 0 && reviewed >= total,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: BraintrustDeps = { braintrust: braintrustFetchPort() };
