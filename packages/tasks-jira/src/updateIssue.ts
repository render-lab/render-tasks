import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { UpdateIssueInput, UpdateIssueResult } from "./types.js";

/** Raw implementation of jira.updateIssue. */
export async function updateIssueImpl(
  input: UpdateIssueInput,
  deps: JiraDeps = defaultDeps,
): Promise<UpdateIssueResult> {
  await deps.jira.updateIssue(input.issueKey, input.fields);
  return { key: input.issueKey, updated: true };
}

/** jira.updateIssue — set fields on an issue (PUT `/issue/{key}`). */
export const updateIssue = task(
  { name: "jira.updateIssue", retry: JIRA_RETRY },
  updateIssueImpl,
);
