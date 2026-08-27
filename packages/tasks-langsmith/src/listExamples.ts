import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { ListExamplesInput, ListExamplesResult } from "./types.js";

/**
 * Raw implementation of langsmith.listExamples. Read-only, replay-safe. The page
 * limit is bounded to 1..1000; the port additionally rejects a serialized page
 * at or above the 4 MB task boundary with guidance to lower the limit.
 */
export async function listExamplesImpl(
  ctx: TaskContext,
  input: ListExamplesInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<ListExamplesResult> {
  if (input.limit !== undefined && (input.limit < 1 || input.limit > 1000)) {
    throw new Error("langsmith.listExamples limit must be between 1 and 1000.");
  }
  return deps.langsmith.listExamples(input);
}

/** Read one bounded page of dataset examples. */
export const listExamples = task(
  { name: "langsmith.listExamples", retry: LANGSMITH_RETRY },
  listExamplesImpl,
);
