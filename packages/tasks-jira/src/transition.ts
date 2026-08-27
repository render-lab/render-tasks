import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { TransitionInput, TransitionResult } from "./types.js";

/** Raw implementation of jira.transition. */
export async function transitionImpl(
  ctx: TaskContext,
  input: TransitionInput,
  deps: JiraDeps = defaultDeps,
): Promise<TransitionResult> {
  await deps.jira.transition(input.issueKey, input.to);
  return { issueKey: input.issueKey, to: input.to };
}

/** Move an issue to a workflow state (transition name or id). */
export const transition = task(
  { name: "jira.transition", retry: JIRA_RETRY },
  transitionImpl,
);
