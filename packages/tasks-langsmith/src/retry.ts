import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

// The LangSmith SDK batches trace uploads but exposes no configurable request
// retry, and the REST calls go through raw `fetch`. So the durable task retry is
// the single source of truth — every attempt is one observable run (ADR-0005).
// Three policies cover the shapes of LangSmith work.

/**
 * General retry for reads and replay-safe writes. Every LangSmith write except
 * `gateExperiment` uses a stable, caller-provided identity (example IDs, run
 * IDs, feedback IDs, comparison IDs, exact dataset/project names) or a
 * convergent update, so a retried attempt overwrites the same records rather
 * than duplicating them. Backoff over ~1s, 2s, 4s.
 */
export const LANGSMITH_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for `gateExperiment`. An unmet quality threshold is a terminal
 * release decision, not a transient vendor error, so it must never be retried.
 */
export const LANGSMITH_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};

/**
 * Fixed-interval poll for `awaitReview`: re-run every 30s for up to seven days
 * while a human review queue drains. Mechanical cadence lives in tasks-core; see
 * {@link awaitRetry}.
 */
export const LANGSMITH_REVIEW_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 7 * 24 * 60 * 60 * 1_000,
});
