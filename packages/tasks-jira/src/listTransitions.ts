import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { ListTransitionsInput, JiraTransition } from "./types.js";

/** Raw implementation of jira.listTransitions. */
export async function listTransitionsImpl(
  ctx: TaskContext,
  input: ListTransitionsInput,
  deps: JiraDeps = defaultDeps,
): Promise<JiraTransition[]> {
  return deps.jira.listTransitions(input.issueKey);
}

/** Discover the transitions valid from an issue's current status. */
export const listTransitions = task(
  { name: "jira.listTransitions", retry: JIRA_RETRY },
  listTransitionsImpl,
);
