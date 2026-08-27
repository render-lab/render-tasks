import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type {
  ExperimentSummaryDTO,
  SummarizeExperimentInput,
} from "./types.js";

/**
 * Raw implementation of braintrust.summarizeExperiment. Read-only and
 * replay-safe, so it uses BRAINTRUST_RETRY. Forwards an optional comparison
 * experiment; the port maps score and metric summaries and enforces the 4 MB
 * boundary limit.
 */
export async function summarizeExperimentImpl(
  ctx: TaskContext,
  input: SummarizeExperimentInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<ExperimentSummaryDTO> {
  if (input.experimentId.trim().length === 0) {
    throw new Error(
      "braintrust.summarizeExperiment requires a non-blank experimentId.",
    );
  }
  return deps.braintrust.summarizeExperiment(input);
}

/** Read an experiment's score and metric summary. */
export const summarizeExperiment = task(
  { name: "braintrust.summarizeExperiment", retry: BRAINTRUST_RETRY },
  summarizeExperimentImpl,
);
