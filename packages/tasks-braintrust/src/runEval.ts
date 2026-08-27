import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_NO_RETRY } from "./retry.js";
import type { ExperimentSummaryDTO, RunEvalInput } from "./types.js";

/**
 * Raw implementation of braintrust.runEval. Only saved-function references cross
 * the boundary — no JavaScript callbacks or inline source. Launches a new
 * evaluation run without a caller-supplied stable identity, so it uses zero
 * retries (BRAINTRUST_NO_RETRY): a retry would start a second run. Rejects an
 * empty scorer list, since an eval with no scorers produces no gate signal.
 */
export async function runEvalImpl(
  ctx: TaskContext,
  input: RunEvalInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<ExperimentSummaryDTO> {
  if (input.scores.length === 0) {
    throw new Error(
      "braintrust.runEval requires at least one scoring function reference.",
    );
  }
  return deps.braintrust.runEval(input);
}

/** Run a saved-function evaluation and map its summary. */
export const runEval = task(
  { name: "braintrust.runEval", retry: BRAINTRUST_NO_RETRY },
  runEvalImpl,
);
