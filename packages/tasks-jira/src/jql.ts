import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { JiraIssue, JqlInput } from "./types.js";

/** Raw implementation of jira.jql. */
export async function jqlImpl(
  ctx: TaskContext,
  input: JqlInput,
  deps: JiraDeps = defaultDeps,
): Promise<JiraIssue[]> {
  return deps.jira.search(input.jql, input.limit ?? 50);
}

/** Search issues with a JQL query (defaults to 50 results). */
export const jql = task({ name: "jira.jql", retry: JIRA_RETRY }, jqlImpl);
