import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { LinkIssuesInput, LinkIssuesResult } from "./types.js";

/** Raw implementation of jira.linkIssues. */
export async function linkIssuesImpl(
  ctx: TaskContext,
  input: LinkIssuesInput,
  deps: JiraDeps = defaultDeps,
): Promise<LinkIssuesResult> {
  await deps.jira.linkIssues(input.type, input.inwardIssue, input.outwardIssue);
  return { linked: true };
}

/** Link two issues by link-type name (POST `/issueLink`). */
export const linkIssues = task(
  { name: "jira.linkIssues", retry: JIRA_RETRY },
  linkIssuesImpl,
);
