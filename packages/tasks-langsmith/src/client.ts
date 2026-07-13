import { createRequire } from "node:module";
import {
  createHttpClient,
  throwIfNotOk,
  type FetchLike,
  type HttpClient,
} from "@render-lab/tasks-core";
import type {
  AddFeedbackInput,
  AwaitReviewInput,
  CloseExperimentInput,
  CloseExperimentResult,
  ComparisonDTO,
  CreateComparisonInput,
  DatasetDTO,
  EnsureDatasetInput,
  EnsureExperimentInput,
  ExampleDTO,
  ExperimentDTO,
  ExperimentRunDTO,
  ExperimentStatsDTO,
  GetExperimentStatsInput,
  JsonObject,
  JsonValue,
  ListExamplesInput,
  ListExamplesResult,
  LogExperimentRunsInput,
  ReviewProgressDTO,
  StartReviewInput,
  StartReviewResult,
  UpsertExamplesInput,
} from "./types.js";

export type { FetchLike };

/** Default LangSmith API host; overridable with `LANGSMITH_ENDPOINT`. */
const DEFAULT_ENDPOINT = "https://api.smith.langchain.com";

/**
 * Reject a serialized task result at or above the Render Workflows 4 MB
 * task-boundary cap. Enforced in the port because the port owns DTO mapping and
 * therefore knows the exact payload it is about to return.
 */
const MAX_RESULT_BYTES = 4 * 1024 * 1024;

/**
 * The slice of LangSmith the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake. The default implementation is a *hybrid*: it uses
 * the `langsmith` SDK for stable-resource operations (datasets, examples,
 * projects, project stats, feedback) and direct REST for surfaces the JS client
 * does not expose cleanly (bulk run ingestion, experiment close, comparative
 * experiments, annotation queues). Only JSON DTOs cross this boundary — no
 * `langsmith` type escapes (ADR-0003).
 */
export interface LangSmithPort {
  ensureDataset(input: EnsureDatasetInput): Promise<DatasetDTO>;
  upsertExamples(input: UpsertExamplesInput): Promise<string[]>;
  listExamples(input: ListExamplesInput): Promise<ListExamplesResult>;
  ensureExperiment(input: EnsureExperimentInput): Promise<ExperimentDTO>;
  logExperimentRuns(input: LogExperimentRunsInput): Promise<string[]>;
  closeExperiment(input: CloseExperimentInput): Promise<CloseExperimentResult>;
  getExperimentStats(input: GetExperimentStatsInput): Promise<ExperimentStatsDTO>;
  addFeedback(input: AddFeedbackInput): Promise<void>;
  createComparison(input: CreateComparisonInput): Promise<ComparisonDTO>;
  startReview(input: StartReviewInput): Promise<StartReviewResult>;
  getReviewProgress(input: AwaitReviewInput): Promise<ReviewProgressDTO>;
}

export interface LangSmithDeps {
  langsmith: LangSmithPort;
}

// --- Structural SDK seam --------------------------------------------------
//
// `LangSmithSdk` names only the exact `langsmith` methods this port calls,
// described by package-local snake_case shapes rather than the SDK's generic
// types. This keeps the injected test fake trivial and stops any `langsmith`
// type from leaking out of `client.ts`. Deliberately absent: `evaluate`,
// `traceable`, and every convenience helper — durable retries own the waiting.

export interface LsDataset {
  id: string;
  name: string;
  description?: string | null;
  created_at: string;
}
export interface LsExample {
  id: string;
  dataset_id: string;
  inputs?: Record<string, unknown> | null;
  outputs?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}
export interface LsExampleCreate {
  id?: string;
  dataset_id?: string;
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}
export interface LsExampleUpdate {
  id: string;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}
export interface LsProject {
  id: string;
  name: string;
  reference_dataset_id?: string | null;
  description?: string | null;
  start_time: string;
  end_time?: string | null;
  run_count?: number | null;
  error_rate?: number | null;
  latency_p50?: number | null;
  latency_p99?: number | null;
  total_tokens?: number | null;
  total_cost?: number | null;
  feedback_stats?: Record<string, { n?: number; avg?: number | null }> | null;
}

export interface LangSmithSdk {
  listDatasets(props: { datasetName?: string; limit?: number }): AsyncIterable<LsDataset>;
  createDataset(name: string, options?: { description?: string }): Promise<LsDataset>;
  createExamples(uploads: LsExampleCreate[]): Promise<unknown>;
  updateExamples(update: LsExampleUpdate[]): Promise<unknown>;
  listExamples(props: {
    datasetId?: string;
    limit?: number;
    offset?: number;
    metadata?: Record<string, unknown>;
  }): AsyncIterable<LsExample>;
  listProjects(props: {
    name?: string;
    referenceDatasetId?: string;
  }): AsyncIterable<LsProject>;
  createProject(props: {
    projectName: string;
    description?: string;
    referenceDatasetId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<LsProject>;
  readProject(props: {
    projectId?: string;
    projectName?: string;
    includeStats?: boolean;
  }): Promise<LsProject>;
  createFeedback(
    runId: string | null,
    key: string,
    options: {
      score?: number;
      value?: unknown;
      comment?: string;
      feedbackId?: string;
    },
  ): Promise<unknown>;
}

/** Factory seam so tests inject a structural fake instead of constructing the
 * real `Client`. Receives the lazily-read credentials. */
export interface LangSmithSdkFactory {
  create(config: { apiKey: string; apiUrl: string; workspaceId?: string }): LangSmithSdk;
}

export interface LangSmithHybridPortOptions {
  env?: NodeJS.ProcessEnv;
  sdkFactory?: LangSmithSdkFactory;
  fetchImpl?: FetchLike;
}

// --- JSON + mapping helpers ----------------------------------------------

/** Recursively coerce an arbitrary SDK/REST value into a JSON-serializable value. */
export function toJson(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value as JsonValue;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : null;
  if (Array.isArray(value)) return value.map(toJson);
  if (t === "object") {
    const out: JsonObject = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = toJson(v);
    }
    return out;
  }
  return null;
}

/** Coerce a value into a JSON object (arrays and non-objects collapse to `{}`). */
function asJsonObject(value: unknown): JsonObject {
  const json = toJson(value);
  return json !== null && typeof json === "object" && !Array.isArray(json) ? json : {};
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Reject an oversized JSON payload (measured in UTF-8 bytes) before it is returned. */
function enforceResultBytes(value: unknown, op: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
  if (bytes >= MAX_RESULT_BYTES) {
    throw new Error(
      `${op} result is ${bytes} bytes, at or above the ${MAX_RESULT_BYTES}-byte task limit. ` +
        `Lower the limit or narrow the request.`,
    );
  }
}

/** Collect an async iterable into an array, stopping at `max` items. */
async function collect<T>(iterable: AsyncIterable<T>, max: number): Promise<T[]> {
  const out: T[] = [];
  for await (const item of iterable) {
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/** First item of an async iterable, or `undefined` if empty. */
async function first<T>(iterable: AsyncIterable<T>): Promise<T | undefined> {
  for await (const item of iterable) return item;
  return undefined;
}

function toDatasetDTO(d: LsDataset): DatasetDTO {
  return {
    id: d.id,
    name: d.name,
    description: d.description ?? null,
    createdAt: d.created_at,
  };
}

function toExampleDTO(e: LsExample): ExampleDTO {
  const dto: ExampleDTO = {
    id: e.id,
    datasetId: e.dataset_id,
    inputs: asJsonObject(e.inputs ?? {}),
    createdAt: e.created_at,
  };
  if (e.outputs !== undefined && e.outputs !== null) dto.outputs = asJsonObject(e.outputs);
  if (e.metadata !== undefined && e.metadata !== null) dto.metadata = asJsonObject(e.metadata);
  return dto;
}

function toExperimentDTO(p: LsProject): ExperimentDTO {
  return {
    id: p.id,
    name: p.name,
    referenceDatasetId: p.reference_dataset_id ?? "",
    description: p.description ?? null,
    startTime: p.start_time,
    endTime: p.end_time ?? null,
  };
}

function toStatsDTO(experimentId: string, p: LsProject): ExperimentStatsDTO {
  const feedback: Record<string, ExperimentStatsDTO["feedback"][string]> = {};
  for (const [key, raw] of Object.entries(p.feedback_stats ?? {})) {
    feedback[key] = {
      key,
      count: typeof raw?.n === "number" ? raw.n : 0,
      mean: numberOrNull(raw?.avg),
    };
  }
  return {
    experimentId,
    runCount: typeof p.run_count === "number" ? p.run_count : 0,
    errorRate: typeof p.error_rate === "number" ? p.error_rate : 0,
    latencyP50: numberOrNull(p.latency_p50),
    latencyP99: numberOrNull(p.latency_p99),
    totalTokens: numberOrNull(p.total_tokens),
    totalCost: numberOrNull(p.total_cost),
    feedback,
  };
}

/** Map an experiment run DTO into the `/api/v1/runs/batch` post shape, carrying
 * the caller's stable run and trace IDs verbatim. */
function toApiRun(experimentId: string, run: ExperimentRunDTO): Record<string, unknown> {
  const body: Record<string, unknown> = {
    id: run.id,
    trace_id: run.traceId,
    name: run.name,
    run_type: run.runType,
    inputs: run.inputs,
    start_time: run.startTime,
    end_time: run.endTime,
    session_id: experimentId,
  };
  if (run.outputs !== undefined) body.outputs = run.outputs;
  if (run.error !== undefined) body.error = run.error;
  if (run.referenceExampleId !== undefined) body.reference_example_id = run.referenceExampleId;
  if (run.metadata !== undefined) body.extra = { metadata: run.metadata };
  return body;
}

// --- Default hybrid (SDK + REST) port -------------------------------------

/** Default factory: constructs the real `langsmith` `Client` lazily on first use. */
const defaultSdkFactory: LangSmithSdkFactory = {
  create(config) {
    // The concrete `Client` satisfies the methods `LangSmithSdk` names; its
    // generic overloads don't line up structurally, so we assert the seam here
    // — the one place the concrete SDK meets the port. `langsmith` is imported
    // dynamically so pulling the package in for the REST-only tasks (or the
    // registration-free webhooks subpath) never eagerly loads the SDK.
    const require = createRequire(import.meta.url);
    const { Client } = require("langsmith") as {
      Client: new (config: { apiKey: string; apiUrl: string; workspaceId?: string }) => unknown;
    };
    return new Client(config) as unknown as LangSmithSdk;
  },
};

/**
 * Default LangSmith port. `LANGSMITH_API_KEY` is read lazily on the first port
 * call (never at import), so pulling in the package for one task doesn't require
 * the key up front (ADR-0007). `LANGSMITH_ENDPOINT` defaults to
 * `https://api.smith.langchain.com`; `LANGSMITH_WORKSPACE_ID`, when set, is
 * passed to the SDK as `workspaceId`. The SDK exposes no request-retry knob and
 * the REST calls use raw `fetch`, so no vendor retry exists — the durable task
 * retry is the single source of truth (ADR-0005).
 */
export function langSmithHybridPort(options: LangSmithHybridPortOptions = {}): LangSmithPort {
  const env = options.env ?? process.env;
  const factory = options.sdkFactory ?? defaultSdkFactory;
  const doFetch = options.fetchImpl ?? (fetch as unknown as FetchLike);

  const readApiKey = (): string => {
    const key = env.LANGSMITH_API_KEY;
    if (!key) {
      throw new Error(
        "LANGSMITH_API_KEY is not set. LangSmith tasks read it lazily on first use; set it in the environment.",
      );
    }
    return key;
  };
  const readEndpoint = (): string => env.LANGSMITH_ENDPOINT ?? DEFAULT_ENDPOINT;

  // Lazy, memoized SDK: built on first SDK-backed call, reusing the credentials.
  let sdk: LangSmithSdk | undefined;
  const getSdk = (): LangSmithSdk => {
    if (!sdk) {
      const config: { apiKey: string; apiUrl: string; workspaceId?: string } = {
        apiKey: readApiKey(),
        apiUrl: readEndpoint(),
      };
      const workspaceId = env.LANGSMITH_WORKSPACE_ID;
      if (workspaceId) config.workspaceId = workspaceId;
      sdk = factory.create(config);
    }
    return sdk;
  };

  // Lazy REST client: reads the credential inside the auth callback, per call.
  let http: HttpClient | undefined;
  const getHttp = (): HttpClient => {
    if (!http) {
      http = createHttpClient({
        baseUrl: readEndpoint,
        auth: () => ({ "x-api-key": readApiKey() }),
        label: "LangSmith API",
        fetchImpl: doFetch,
      });
    }
    return http;
  };

  /** POST an annotation-queue run assignment directly so a 409 (a run already in
   * the queue) normalizes to success — assignment is a convergent operation. */
  async function assignQueueRuns(queueId: string, runIds: string[]): Promise<void> {
    const res = await doFetch(`${readEndpoint()}/api/v1/annotation-queues/${queueId}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": readApiKey() },
      body: JSON.stringify(runIds),
    });
    if (res.status === 409) return;
    await throwIfNotOk(res, `LangSmith API /api/v1/annotation-queues/${queueId}/runs`);
  }

  return {
    async ensureDataset(input) {
      const existing = await first(
        getSdk().listDatasets({ datasetName: input.name, limit: 1 }),
      );
      if (existing && existing.name === input.name) {
        return toDatasetDTO(existing);
      }
      const created = await getSdk().createDataset(
        input.name,
        input.description !== undefined ? { description: input.description } : undefined,
      );
      return toDatasetDTO(created);
    },

    async upsertExamples(input) {
      const ids = input.examples.map((e) => e.id);
      // Partition into create vs. update by which stable IDs already exist.
      const existing = new Set(
        (
          await collect(
            getSdk().listExamples({ datasetId: input.datasetId, limit: ids.length }),
            ids.length,
          )
        ).map((e) => e.id),
      );
      const creates: LsExampleCreate[] = [];
      const updates: LsExampleUpdate[] = [];
      for (const e of input.examples) {
        if (existing.has(e.id)) {
          updates.push({
            id: e.id,
            inputs: e.inputs,
            ...(e.outputs !== undefined ? { outputs: e.outputs } : {}),
            ...(e.metadata !== undefined ? { metadata: e.metadata } : {}),
          });
        } else {
          creates.push({
            id: e.id,
            dataset_id: input.datasetId,
            inputs: e.inputs,
            ...(e.outputs !== undefined ? { outputs: e.outputs } : {}),
            ...(e.metadata !== undefined ? { metadata: e.metadata } : {}),
          });
        }
      }
      if (creates.length > 0) await getSdk().createExamples(creates);
      if (updates.length > 0) await getSdk().updateExamples(updates);
      return ids;
    },

    async listExamples(input) {
      const props: {
        datasetId: string;
        limit?: number;
        offset?: number;
        metadata?: Record<string, unknown>;
      } = { datasetId: input.datasetId };
      if (input.limit !== undefined) props.limit = input.limit;
      if (input.offset !== undefined) props.offset = input.offset;
      if (input.metadata !== undefined) props.metadata = input.metadata;
      const cap = input.limit ?? Number.MAX_SAFE_INTEGER;
      const rows = await collect(getSdk().listExamples(props), cap);
      const examples = rows.map(toExampleDTO);
      const nextOffset =
        input.limit !== undefined && examples.length >= input.limit
          ? (input.offset ?? 0) + input.limit
          : null;
      const result: ListExamplesResult = { examples, nextOffset };
      enforceResultBytes(result, "langsmith.listExamples");
      return result;
    },

    async ensureExperiment(input) {
      const existing = await first(getSdk().listProjects({ name: input.name }));
      if (existing && existing.name === input.name) {
        const ref = existing.reference_dataset_id ?? "";
        if (ref !== input.referenceDatasetId) {
          throw new Error(
            `LangSmith experiment "${input.name}" already exists with reference dataset ` +
              `"${ref}", not the requested "${input.referenceDatasetId}".`,
          );
        }
        return toExperimentDTO(existing);
      }
      const created = await getSdk().createProject({
        projectName: input.name,
        referenceDatasetId: input.referenceDatasetId,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
      });
      return toExperimentDTO(created);
    },

    async logExperimentRuns(input) {
      await getHttp().call("/api/v1/runs/batch", {
        method: "POST",
        body: { post: input.runs.map((r) => toApiRun(input.experimentId, r)) },
      });
      return input.runs.map((r) => r.id);
    },

    async closeExperiment(input) {
      const endTime = input.endTime ?? new Date().toISOString();
      await getHttp().call(`/api/v1/sessions/${input.experimentId}`, {
        method: "PATCH",
        body: { end_time: endTime },
      });
      return { experimentId: input.experimentId, endTime, closed: true };
    },

    async getExperimentStats(input) {
      const project = await getSdk().readProject({
        projectId: input.experimentId,
        includeStats: true,
      });
      return toStatsDTO(input.experimentId, project);
    },

    async addFeedback(input) {
      await getSdk().createFeedback(input.runId, input.key, {
        feedbackId: input.feedbackId,
        ...(input.score !== undefined ? { score: input.score } : {}),
        ...(input.value !== undefined ? { value: input.value } : {}),
        ...(input.comment !== undefined ? { comment: input.comment } : {}),
      });
    },

    async createComparison(input) {
      const raw = await getHttp().call("/api/v1/datasets/comparative", {
        method: "POST",
        body: {
          id: input.comparisonId,
          name: input.name,
          experiment_ids: input.experimentIds,
          reference_dataset_id: input.referenceDatasetId,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.metadata !== undefined ? { extra: { metadata: input.metadata } } : {}),
        },
      });
      return {
        id: typeof raw?.id === "string" ? raw.id : input.comparisonId,
        name: typeof raw?.name === "string" ? raw.name : input.name,
        experimentIds: input.experimentIds,
        referenceDatasetId: input.referenceDatasetId,
        createdAt: typeof raw?.created_at === "string" ? raw.created_at : "",
      };
    },

    async startReview(input) {
      // Ensure exactly one queue by exact name, then add the stable run IDs.
      const list = await getHttp().call(
        `/api/v1/annotation-queues?name=${encodeURIComponent(input.queueName)}`,
      );
      const rows: Array<{ id?: string; name?: string }> = Array.isArray(list)
        ? list
        : Array.isArray(list?.queues)
          ? list.queues
          : [];
      const match = rows.find((q) => q.name === input.queueName && typeof q.id === "string");
      let queueId: string;
      if (match && typeof match.id === "string") {
        queueId = match.id;
      } else {
        const created = await getHttp().call("/api/v1/annotation-queues", {
          method: "POST",
          body: {
            name: input.queueName,
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.rubricInstructions !== undefined
              ? { rubric_instructions: input.rubricInstructions }
              : {}),
          },
        });
        queueId = typeof created?.id === "string" ? created.id : "";
      }
      await assignQueueRuns(queueId, input.runIds);
      return { queueId, runIds: input.runIds, feedbackKeys: input.feedbackKeys };
    },

    async getReviewProgress(input) {
      // One read per attempt: fetch feedback for every requested run and derive
      // which runs carry all required feedback keys.
      const query = input.runIds.map((id) => `run=${encodeURIComponent(id)}`).join("&");
      const raw = await getHttp().call(`/api/v1/feedback?${query}`);
      const items: Array<{ run_id?: string; key?: string }> = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.feedback)
          ? raw.feedback
          : [];
      const keysByRun = new Map<string, Set<string>>();
      for (const item of items) {
        if (typeof item.run_id !== "string" || typeof item.key !== "string") continue;
        const set = keysByRun.get(item.run_id) ?? new Set<string>();
        set.add(item.key);
        keysByRun.set(item.run_id, set);
      }
      const reviewedRunIds: string[] = [];
      const pendingRunIds: string[] = [];
      for (const runId of input.runIds) {
        const present = keysByRun.get(runId) ?? new Set<string>();
        const complete = input.feedbackKeys.every((k) => present.has(k));
        (complete ? reviewedRunIds : pendingRunIds).push(runId);
      }
      return {
        queueId: input.queueId,
        reviewedRunIds,
        pendingRunIds,
        complete: pendingRunIds.length === 0,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: LangSmithDeps = { langsmith: langSmithHybridPort() };
