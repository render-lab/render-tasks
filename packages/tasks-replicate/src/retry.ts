import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

// Vendor retries are off (the `replicate` SDK performs no request retries): the
// durable task retry is the single source of truth so every attempt is one
// observable run (ADR-0005). Four policies cover the shapes of Replicate work.

/**
 * Reads (`getPrediction`, `getTraining`, `getFile`, `getModel`) and normalized
 * cancels/deletes (already-terminal / missing is mapped to success): retry
 * transient 5xx / rate limits over ~1s, 2s, 4s.
 */
export const REPLICATE_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Creates and uploads (`createPrediction`, `createTraining`, `uploadFile`):
 * zero retries because replay can duplicate billable work or upload a second
 * copy. The durable task still records the single attempt.
 */
export const REPLICATE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};

/**
 * Fixed-interval poll for `awaitPrediction`: re-run every 5s for up to an hour.
 * Predictions typically finish in seconds to minutes. Mechanical cadence lives
 * in tasks-core; see {@link awaitRetry}.
 */
export const REPLICATE_AWAIT_PREDICTION_RETRY: Retry = awaitRetry({
  everyMs: 5_000,
  forMs: 60 * 60 * 1000,
});

/**
 * Fixed-interval poll for `awaitTraining`: re-run every 30s for up to a day.
 * Trainings run far longer than predictions, so the cadence is slower and the
 * horizon is much longer.
 */
export const REPLICATE_AWAIT_TRAINING_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 24 * 60 * 60 * 1000,
});
