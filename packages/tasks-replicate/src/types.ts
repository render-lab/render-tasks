// Replicate task DTOs (ADR-0003). Only JSON-serializable shapes cross a task
// boundary — no `replicate` SDK type appears in any input or result. Media
// crosses via the shared `@render-lab/media-contract` vocabulary: `MediaSource`
// on the way in, `UrlMediaResult[]` for generated output URLs on the way out.

import type { MediaSource, UrlMediaResult } from "@render-lab/media-contract";

/**
 * Normalized prediction/training lifecycle status. The SDK's `"aborted"` state
 * folds into `"canceled"` in the adapter, so callers see a single canceled
 * terminal state.
 */
export type ReplicateStatus =
  | "starting"
  | "processing"
  | "succeeded"
  | "failed"
  | "canceled";

/** A recursively JSON-serializable value — the shape a task result may hold. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface PredictionDTO {
  predictionId: string;
  status: ReplicateStatus;
  output: JsonValue | null;
  outputMedia: UrlMediaResult[];
  error: string | null;
  logs: string | null;
  webUrl: string | null;
}

export interface TrainingDTO {
  trainingId: string;
  status: ReplicateStatus;
  output: JsonValue | null;
  outputMedia: UrlMediaResult[];
  error: string | null;
}

export interface FileDTO {
  fileId: string;
  name: string | null;
  contentType: string | null;
  byteCount: number | null;
  url: string;
  expiresAt: string | null;
}

export interface ModelDTO {
  owner: string;
  name: string;
  description: string | null;
  visibility: string | null;
  latestVersionId: string | null;
}

export interface CreatePredictionInput {
  version: string;
  input: Record<string, JsonValue | MediaSource>;
  webhookUrl?: string;
  webhookEvents?: Array<"start" | "output" | "logs" | "completed">;
  cancelAfter?: string;
}
export interface CreatePredictionResult {
  prediction: PredictionDTO;
}
export interface GetPredictionInput {
  predictionId: string;
}
export interface GetPredictionResult {
  prediction: PredictionDTO;
}
export interface AwaitPredictionInput {
  predictionId: string;
}
export interface AwaitPredictionResult {
  prediction: PredictionDTO;
}
export interface CancelPredictionInput {
  predictionId: string;
}
export interface CancelPredictionResult {
  prediction: PredictionDTO;
}
export interface CreateTrainingInput {
  owner: string;
  model: string;
  versionId: string;
  destination: string;
  input: Record<string, JsonValue | MediaSource>;
  webhookUrl?: string;
}
export interface CreateTrainingResult {
  training: TrainingDTO;
}
export interface GetTrainingInput {
  trainingId: string;
}
export interface GetTrainingResult {
  training: TrainingDTO;
}
export interface AwaitTrainingInput {
  trainingId: string;
}
export interface AwaitTrainingResult {
  training: TrainingDTO;
}
export interface CancelTrainingInput {
  trainingId: string;
}
export interface CancelTrainingResult {
  training: TrainingDTO;
}
export interface UploadFileInput {
  source: MediaSource;
  name?: string;
  maxSourceBytes?: number;
}
export interface UploadFileResult {
  file: FileDTO;
}
export interface GetFileInput {
  fileId: string;
}
export interface GetFileResult {
  file: FileDTO;
}
export interface DeleteFileInput {
  fileId: string;
}
export interface DeleteFileResult {
  fileId: string;
  deleted: true;
}
export interface GetModelInput {
  owner: string;
  name: string;
}
export interface GetModelResult {
  model: ModelDTO;
}
