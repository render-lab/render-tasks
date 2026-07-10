import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { AssignIssueInput, AssignIssueResult } from "./types.js";

/** Raw implementation of jira.assignIssue. */
export async function assignIssueImpl(
  input: AssignIssueInput,
  deps: JiraDeps = defaultDeps,
): Promise<AssignIssueResult> {
  await deps.jira.assignIssue(input.issueKey, input.accountId);
  return { key: input.issueKey, assigned: true };
}

/** jira.assignIssue — assign an issue to an account (PUT `/issue/{key}/assignee`). */
export const assignIssue = task(
  { name: "jira.assignIssue", retry: JIRA_RETRY },
  assignIssueImpl,
);
