// Public JSON-serializable DTOs for the LangSmith task pack.
//
// No `langsmith` SDK type and no raw REST response ever appears in a task
// signature (ADR-0003): the hybrid client maps SDK objects and REST bodies into
// these plain shapes and back. Every bulk task is bounded (one to 1,000 objects)
// and list/result payloads are rejected before they cross the 4 MB task
// boundary. Scores are constrained to `[0, 1]` where they represent evaluation
// feedback. Stable, caller-provided identities are mandatory for every example,
// run, feedback item, and comparison so replay is convergent (ADR-0005).

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** Threshold set a release gate evaluates against. Every field is optional; an
 * absent field is simply not checked. */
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

// --- Datasets -------------------------------------------------------------

export interface DatasetDTO {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
}
export interface EnsureDatasetInput {
  name: string;
  description?: string;
}

// --- Examples -------------------------------------------------------------

export interface ExampleDTO {
  id: string;
  datasetId: string;
  inputs: JsonObject;
  outputs?: JsonObject;
  metadata?: JsonObject;
  createdAt: string;
}
export interface UpsertExampleDTO {
  id: string;
  inputs: JsonObject;
  outputs?: JsonObject;
  metadata?: JsonObject;
}
export interface UpsertExamplesInput {
  datasetId: string;
  examples: UpsertExampleDTO[];
}
export interface UpsertExamplesResult {
  exampleIds: string[];
}
export interface ListExamplesInput {
  datasetId: string;
  limit?: number;
  offset?: number;
  metadata?: JsonObject;
}
export interface ListExamplesResult {
  examples: ExampleDTO[];
  nextOffset: number | null;
}

// --- Experiments (LangSmith "projects" with a reference dataset) -----------

export interface ExperimentDTO {
  id: string;
  name: string;
  referenceDatasetId: string;
  description: string | null;
  startTime: string;
  endTime: string | null;
}
export interface EnsureExperimentInput {
  name: string;
  referenceDatasetId: string;
  description?: string;
  metadata?: JsonObject;
}

export type RunType =
  | "chain"
  | "llm"
  | "tool"
  | "retriever"
  | "embedding"
  | "prompt"
  | "parser";

export interface ExperimentRunDTO {
  id: string;
  traceId: string;
  name: string;
  runType: RunType;
  inputs: JsonObject;
  outputs?: JsonObject;
  error?: string;
  startTime: string;
  endTime: string;
  referenceExampleId?: string;
  metadata?: JsonObject;
}
export interface LogExperimentRunsInput {
  experimentId: string;
  runs: ExperimentRunDTO[];
}
export interface LogExperimentRunsResult {
  runIds: string[];
}
export interface CloseExperimentInput {
  experimentId: string;
  endTime?: string;
}
export interface CloseExperimentResult {
  experimentId: string;
  endTime: string;
  closed: true;
}

// --- Stats & gate ---------------------------------------------------------

export interface FeedbackStatsDTO {
  key: string;
  count: number;
  mean: number | null;
}
export interface ExperimentStatsDTO {
  experimentId: string;
  runCount: number;
  errorRate: number;
  latencyP50: number | null;
  latencyP99: number | null;
  totalTokens: number | null;
  totalCost: number | null;
  feedback: Record<string, FeedbackStatsDTO>;
}
export interface GetExperimentStatsInput {
  experimentId: string;
}
export interface GateExperimentInput {
  experimentId: string;
  thresholds: GateThresholds;
}
export interface GateExperimentResult {
  passed: true;
  stats: ExperimentStatsDTO;
}

// --- Feedback -------------------------------------------------------------

export interface AddFeedbackInput {
  feedbackId: string;
  runId: string;
  key: string;
  score?: number;
  value?: JsonValue;
  comment?: string;
}
export interface AddFeedbackResult {
  feedbackId: string;
  runId: string;
  applied: true;
}

// --- Comparisons ----------------------------------------------------------

export interface CreateComparisonInput {
  comparisonId: string;
  name: string;
  experimentIds: string[];
  referenceDatasetId: string;
  description?: string;
  metadata?: JsonObject;
}
export interface ComparisonDTO {
  id: string;
  name: string;
  experimentIds: string[];
  referenceDatasetId: string;
  createdAt: string;
}

// --- Review (annotation queues) -------------------------------------------

export interface StartReviewInput {
  queueName: string;
  runIds: string[];
  feedbackKeys: string[];
  description?: string;
  rubricInstructions?: string;
}
export interface StartReviewResult {
  queueId: string;
  runIds: string[];
  feedbackKeys: string[];
}
export interface AwaitReviewInput {
  queueId: string;
  runIds: string[];
  feedbackKeys: string[];
}
export interface ReviewProgressDTO {
  queueId: string;
  reviewedRunIds: string[];
  pendingRunIds: string[];
  complete: boolean;
}
