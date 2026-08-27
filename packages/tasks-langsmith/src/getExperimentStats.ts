import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type {
  ExperimentStatsDTO,
  GetExperimentStatsInput,
} from "./types.js";

/**
 * Raw implementation of langsmith.getExperimentStats. Read-only, replay-safe.
 * The port maps run counts, error rate, latency percentiles, tokens, cost, and
 * per-key feedback stats; missing optional metrics map to null.
 */
export async function getExperimentStatsImpl(
  ctx: TaskContext,
  input: GetExperimentStatsInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<ExperimentStatsDTO> {
  if (input.experimentId.trim().length === 0) {
    throw new Error(
      "langsmith.getExperimentStats requires a non-blank experimentId.",
    );
  }
  return deps.langsmith.getExperimentStats(input);
}

/** Read aggregate stats for an experiment. */
export const getExperimentStats = task(
  { name: "langsmith.getExperimentStats", retry: LANGSMITH_RETRY },
  getExperimentStatsImpl,
);
