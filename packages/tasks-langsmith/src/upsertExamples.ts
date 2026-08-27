import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { UpsertExamplesInput, UpsertExamplesResult } from "./types.js";

/**
 * Raw implementation of langsmith.upsertExamples. Every example carries a
 * stable, caller-provided id, so the port partitions into create vs. update by
 * id and a replay under LANGSMITH_RETRY overwrites the same rows rather than
 * duplicating them. Rejects a missing/blank id or a duplicate id up front so a
 * caller can never lose or collide examples. Bounded to 1..1000 per call.
 */
export async function upsertExamplesImpl(
  ctx: TaskContext,
  input: UpsertExamplesInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<UpsertExamplesResult> {
  if (input.examples.length < 1 || input.examples.length > 1000) {
    throw new Error(
      "langsmith.upsertExamples accepts 1 to 1000 examples per call.",
    );
  }
  const seen = new Set<string>();
  for (const example of input.examples) {
    if (typeof example.id !== "string" || example.id.trim().length === 0) {
      throw new Error(
        "langsmith.upsertExamples requires a stable non-blank id on every example.",
      );
    }
    if (seen.has(example.id)) {
      throw new Error(
        `langsmith.upsertExamples received a duplicate example id "${example.id}".`,
      );
    }
    seen.add(example.id);
  }
  const exampleIds = await deps.langsmith.upsertExamples(input);
  return { exampleIds };
}

/** Create or update dataset examples by stable id. */
export const upsertExamples = task(
  { name: "langsmith.upsertExamples", retry: LANGSMITH_RETRY },
  upsertExamplesImpl,
);
