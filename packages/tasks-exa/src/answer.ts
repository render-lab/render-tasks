import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_READ_RETRY } from "./retry.js";
import type { AnswerInput, AnswerResult } from "./types.js";

/** Raw implementation of exa.answer — a thin typed delegation to the port. */
export async function answerImpl(
  ctx: TaskContext,
  input: AnswerInput,
  deps: ExaDeps = defaultDeps,
): Promise<AnswerResult> {
  return deps.exa.answer(input);
}

/** Get a cited answer for a query with bounded citation text. */
export const answer = task(
  { name: "exa.answer", retry: EXA_READ_RETRY },
  answerImpl,
);
