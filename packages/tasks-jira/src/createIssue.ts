import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  defaultDeps,
  textToAdf,
  type JiraDeps,
  type JiraFields,
} from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { CreateIssueInput, CreateIssueResult } from "./types.js";

/** Raw implementation of jira.createIssue. */
export async function createIssueImpl(
  ctx: TaskContext,
  input: CreateIssueInput,
  deps: JiraDeps = defaultDeps,
): Promise<CreateIssueResult> {
  const fields: JiraFields = {
    project: { key: input.projectKey },
    summary: input.summary,
    issuetype: { name: input.issueType ?? "Task" },
  };
  if (input.labels) fields.labels = input.labels;
  if (input.description) fields.description = textToAdf(input.description);

  const { id, key } = await deps.jira.createIssue(fields);
  return { id, key, url: `${deps.jira.baseUrl}/browse/${key}` };
}

/** Create an issue in a project (issueType defaults to "Task"). */
export const createIssue = task(
  { name: "jira.createIssue", retry: JIRA_RETRY },
  createIssueImpl,
);
