import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_NO_RETRY } from "./retry.js";
import type {
  GateExperimentInput,
  GateExperimentResult,
  GateViolation,
} from "./types.js";

/**
 * Raw implementation of langsmith.gateExperiment. Reads one experiment stats
 * snapshot and evaluates the release thresholds against it — it never polls or
 * mutates vendor state. Returns only when every threshold passes; otherwise it
 * throws `Release gate failed:` with the JSON-serialized `GateViolation[]`. Uses
 * zero retries (LANGSMITH_NO_RETRY): an unmet quality threshold is a terminal
 * release decision, not a transient vendor error.
 *
 * Threshold mapping:
 * - `minimumScores[key]` → `stats.feedback[key].mean` (operator `>=`).
 * - `maximumErrorRate` → `stats.errorRate` (operator `<=`).
 * - `minimumReviewed` → the smallest `count` among the requested feedback keys
 *   (operator `>=`). This requires `minimumScores`, since those keys are the
 *   only source of a reviewed count; a missing `minimumScores` is rejected.
 *
 * A missing feedback mean yields a violation with `actual: null`.
 */
export async function gateExperimentImpl(
  ctx: TaskContext,
  input: GateExperimentInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<GateExperimentResult> {
  const { thresholds } = input;
  if (
    thresholds.minimumReviewed !== undefined &&
    thresholds.minimumScores === undefined
  ) {
    throw new Error(
      "langsmith.gateExperiment requires thresholds.minimumScores when thresholds.minimumReviewed is set: " +
        "the reviewed count is derived from the requested feedback keys.",
    );
  }

  const stats = await deps.langsmith.getExperimentStats({
    experimentId: input.experimentId,
  });

  const violations: GateViolation[] = [];

  if (thresholds.minimumScores !== undefined) {
    for (const [metric, threshold] of Object.entries(thresholds.minimumScores)) {
      const actual = stats.feedback[metric]?.mean ?? null;
      if (actual === null || actual < threshold) {
        violations.push({ metric, actual, operator: ">=", threshold });
      }
    }
  }

  if (thresholds.maximumErrorRate !== undefined) {
    if (stats.errorRate > thresholds.maximumErrorRate) {
      violations.push({
        metric: "error_rate",
        actual: stats.errorRate,
        operator: "<=",
        threshold: thresholds.maximumErrorRate,
      });
    }
  }

  if (thresholds.minimumReviewed !== undefined) {
    const keys = Object.keys(thresholds.minimumScores ?? {});
    const reviewed = keys.reduce(
      (min, key) => Math.min(min, stats.feedback[key]?.count ?? 0),
      keys.length > 0 ? Number.POSITIVE_INFINITY : 0,
    );
    const actual = Number.isFinite(reviewed) ? reviewed : 0;
    if (actual < thresholds.minimumReviewed) {
      violations.push({
        metric: "reviewed",
        actual,
        operator: ">=",
        threshold: thresholds.minimumReviewed,
      });
    }
  }

  if (violations.length > 0) {
    throw new Error(`Release gate failed: ${JSON.stringify(violations)}`);
  }

  return { passed: true, stats };
}

/** Pass only when every release threshold is met. */
export const gateExperiment = task(
  { name: "langsmith.gateExperiment", retry: LANGSMITH_NO_RETRY },
  gateExperimentImpl,
);
