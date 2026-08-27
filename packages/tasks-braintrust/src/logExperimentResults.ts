import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type {
  LogExperimentResultsInput,
  LogExperimentResultsResult,
} from "./types.js";

/**
 * Raw implementation of braintrust.logExperimentResults. Every row carries a
 * stable id, so logging overwrites the same records on replay — safe under
 * BRAINTRUST_RETRY. Rejects a missing/blank id, a duplicate id, and any score
 * outside `[0, 1]`. Bounded to 1..1000 rows per call.
 */
export async function logExperimentResultsImpl(
  ctx: TaskContext,
  input: LogExperimentResultsInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<LogExperimentResultsResult> {
  if (input.rows.length < 1 || input.rows.length > 1000) {
    throw new Error(
      "braintrust.logExperimentResults accepts 1 to 1000 rows per call.",
    );
  }
  const seen = new Set<string>();
  for (const row of input.rows) {
    if (typeof row.id !== "string" || row.id.trim().length === 0) {
      throw new Error(
        "braintrust.logExperimentResults requires a stable non-blank id on every row.",
      );
    }
    if (seen.has(row.id)) {
      throw new Error(
        `braintrust.logExperimentResults received a duplicate row id "${row.id}".`,
      );
    }
    seen.add(row.id);
    if (row.scores !== undefined) {
      for (const [key, value] of Object.entries(row.scores)) {
        if (value < 0 || value > 1) {
          throw new Error(
            `braintrust.logExperimentResults score "${key}" on row "${row.id}" is ${value}; ` +
              "scores must be within [0, 1].",
          );
        }
      }
    }
  }
  const rowIds = await deps.braintrust.logExperimentResults(input);
  return { rowIds };
}

/** Log experiment result rows by stable id. */
export const logExperimentResults = task(
  { name: "braintrust.logExperimentResults", retry: BRAINTRUST_RETRY },
  logExperimentResultsImpl,
);
