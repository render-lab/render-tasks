import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { ComparisonDTO, CreateComparisonInput } from "./types.js";

/**
 * Raw implementation of langsmith.createComparison. The caller supplies a stable
 * `comparisonId`, so creating the comparative experiment is idempotent under
 * LANGSMITH_RETRY. A comparison needs at least two distinct experiments to
 * compare, so duplicate or single-experiment inputs are rejected.
 */
export async function createComparisonImpl(
  ctx: TaskContext,
  input: CreateComparisonInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<ComparisonDTO> {
  if (input.comparisonId.trim().length === 0) {
    throw new Error(
      "langsmith.createComparison requires a non-blank comparisonId.",
    );
  }
  if (input.referenceDatasetId.trim().length === 0) {
    throw new Error(
      "langsmith.createComparison requires a non-blank referenceDatasetId.",
    );
  }
  const unique = new Set(input.experimentIds);
  if (unique.size < 2) {
    throw new Error(
      "langsmith.createComparison requires at least two unique experiment IDs.",
    );
  }
  return deps.langsmith.createComparison(input);
}

/** Create a comparative experiment by stable id. */
export const createComparison = task(
  { name: "langsmith.createComparison", retry: LANGSMITH_RETRY },
  createComparisonImpl,
);
