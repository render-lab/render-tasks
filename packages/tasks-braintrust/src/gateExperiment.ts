import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_NO_RETRY } from "./retry.js";
import type {
  GateExperimentInput,
  GateExperimentResult,
  GateViolation,
} from "./types.js";

/**
 * Raw implementation of braintrust.gateExperiment. Reads one experiment summary
 * and evaluates the release thresholds against it — it never polls or mutates
 * vendor state. Returns only when every threshold passes; otherwise it throws
 * `Release gate failed:` with the JSON-serialized `GateViolation[]`. Uses zero
 * retries (BRAINTRUST_NO_RETRY): an unmet quality threshold is a terminal
 * release decision, not a transient vendor error.
 *
 * Threshold mapping:
 * - `minimumScores[key]` → `summary.scores[key].score` (operator `>=`).
 * - `maximumErrorRate` → `summary.metrics.error_rate.metric` (operator `<=`).
 * - `minimumReviewed` → reviewed count from `getReviewProgress` (operator `>=`),
 *   which requires `reviewScoreKey`.
 *
 * A missing score or metric yields a violation with `actual: null`.
 */
export async function gateExperimentImpl(
  ctx: TaskContext,
  input: GateExperimentInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<GateExperimentResult> {
  const { thresholds, reviewScoreKey } = input;
  if (thresholds.minimumReviewed !== undefined && reviewScoreKey === undefined) {
    throw new Error(
      "braintrust.gateExperiment requires reviewScoreKey when thresholds.minimumReviewed is set.",
    );
  }

  const summary = await deps.braintrust.summarizeExperiment({
    experimentId: input.experimentId,
    ...(input.comparisonExperimentId !== undefined
      ? { comparisonExperimentId: input.comparisonExperimentId }
      : {}),
  });

  const violations: GateViolation[] = [];

  if (thresholds.minimumScores !== undefined) {
    for (const [metric, threshold] of Object.entries(thresholds.minimumScores)) {
      const actual = summary.scores[metric]?.score ?? null;
      if (actual === null || actual < threshold) {
        violations.push({ metric, actual, operator: ">=", threshold });
      }
    }
  }

  if (thresholds.maximumErrorRate !== undefined) {
    const actual = summary.metrics.error_rate?.metric ?? null;
    if (actual === null || actual > thresholds.maximumErrorRate) {
      violations.push({
        metric: "error_rate",
        actual,
        operator: "<=",
        threshold: thresholds.maximumErrorRate,
      });
    }
  }

  if (thresholds.minimumReviewed !== undefined) {
    const progress = await deps.braintrust.getReviewProgress({
      experimentId: input.experimentId,
      scoreKey: reviewScoreKey!,
    });
    if (progress.reviewed < thresholds.minimumReviewed) {
      violations.push({
        metric: "reviewed",
        actual: progress.reviewed,
        operator: ">=",
        threshold: thresholds.minimumReviewed,
      });
    }
  }

  if (violations.length > 0) {
    throw new Error(`Release gate failed: ${JSON.stringify(violations)}`);
  }

  return { passed: true, summary };
}

/** Pass only when every release threshold is met. */
export const gateExperiment = task(
  { name: "braintrust.gateExperiment", retry: BRAINTRUST_NO_RETRY },
  gateExperimentImpl,
);
