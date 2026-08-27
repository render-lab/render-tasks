import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { GetIssueInput, JiraIssueDetail } from "./types.js";

/** Raw implementation of jira.getIssue. */
export async function getIssueImpl(
  ctx: TaskContext,
  input: GetIssueInput,
  deps: JiraDeps = defaultDeps,
): Promise<JiraIssueDetail> {
  return deps.jira.getIssue(input.issueKey);
}

/** Fetch a single issue by key, mapped to a flat DTO. */
export const getIssue = task(
  { name: "jira.getIssue", retry: JIRA_RETRY },
  getIssueImpl,
);
