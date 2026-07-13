// JSON-serializable DTOs for the braintrust.* tasks (ADR-0003). No Braintrust
// REST response shape crosses a task boundary directly — client.ts maps every
// raw payload into one of these types.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/**
 * Shared release-gate contract. A gate returns only a passing result; when a
 * threshold is unmet the raw impl throws `Release gate failed:` with the
 * JSON-serialized `GateViolation[]`. Gate tasks use zero retries because an
 * unmet quality threshold is a terminal release decision, not a transient
 * vendor error.
 */
export interface GateThresholds {
  minimumScores?: Record<string, number>;
  maximumErrorRate?: number;
  minimumReviewed?: number;
}

export interface GateViolation {
  metric: string;
  actual: number | null;
  operator: ">=" | "<=";
  threshold: number;
}

// --- Datasets ---

export interface DatasetDTO {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
}
export interface EnsureDatasetInput {
  projectId: string;
  name: string;
  description?: string;
}
export interface DatasetRowDTO {
  id: string;
  input: JsonValue;
  expected?: JsonValue;
  metadata?: JsonObject;
  tags?: string[];
}
export interface UpsertDatasetRowsInput {
  datasetId: string;
  rows: DatasetRowDTO[];
}
export interface UpsertDatasetRowsResult {
  rowIds: string[];
}
export interface ListDatasetRowsInput {
  datasetId: string;
  limit?: number;
  cursor?: string;
}
export interface ListDatasetRowsResult {
  rows: DatasetRowDTO[];
  nextCursor: string | null;
}
export interface DeleteDatasetRowsInput {
  datasetId: string;
  rowIds: string[];
}
export interface DeleteDatasetRowsResult {
  deletedRowIds: string[];
}

// --- Evaluation ---

export interface SavedFunctionRef {
  functionId: string;
  version?: string;
}
export interface RunEvalInput {
  projectId: string;
  datasetId: string;
  task: SavedFunctionRef;
  scores: SavedFunctionRef[];
  experimentName?: string;
  metadata?: JsonObject;
  repoCommit?: string;
}
export interface ScoreSummaryDTO {
  score: number | null;
  diff: number | null;
  improvements: number;
  regressions: number;
}
export interface MetricSummaryDTO {
  metric: number | null;
  unit: string | null;
}
export interface ExperimentSummaryDTO {
  projectName: string;
  experimentName: string;
  experimentId: string;
  experimentUrl: string;
  comparisonExperimentName: string | null;
  scores: Record<string, ScoreSummaryDTO>;
  metrics: Record<string, MetricSummaryDTO>;
}

// --- Experiments ---

export interface ExperimentDTO {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  baseExperimentId: string | null;
}
export interface EnsureExperimentInput {
  projectId: string;
  name: string;
  description?: string;
  baseExperimentId?: string;
}
export interface ExperimentResultRowDTO {
  id: string;
  input: JsonValue;
  output: JsonValue;
  expected?: JsonValue;
  scores?: Record<string, number>;
  metrics?: Record<string, number>;
  metadata?: JsonObject;
  tags?: string[];
}
export interface LogExperimentResultsInput {
  experimentId: string;
  rows: ExperimentResultRowDTO[];
}
export interface LogExperimentResultsResult {
  rowIds: string[];
}
export interface SummarizeExperimentInput {
  experimentId: string;
  comparisonExperimentId?: string;
}

// --- Gate ---

export interface GateExperimentInput extends SummarizeExperimentInput {
  thresholds: GateThresholds;
  reviewScoreKey?: string;
}
export interface GateExperimentResult {
  passed: true;
  summary: ExperimentSummaryDTO;
}

// --- Feedback and review ---

export interface AddFeedbackInput {
  experimentId: string;
  rowId: string;
  scores?: Record<string, number | null>;
  comment?: string;
  source?: "app" | "api";
}
export interface AddFeedbackResult {
  experimentId: string;
  rowId: string;
  applied: true;
}
export interface GetReviewProgressInput {
  experimentId: string;
  scoreKey: string;
}
export interface ReviewProgressDTO {
  experimentId: string;
  scoreKey: string;
  reviewed: number;
  total: number;
  pending: number;
  complete: boolean;
}
export interface AwaitReviewInput extends GetReviewProgressInput {
  minimumReviewed?: number;
}
