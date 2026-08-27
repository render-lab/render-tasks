import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { AssignIssueInput, AssignResult } from "./types.js";

/** Raw implementation of sentry.assignIssue. */
export async function assignIssueImpl(
  ctx: TaskContext,
  input: AssignIssueInput,
  deps: SentryDeps = defaultDeps,
): Promise<AssignResult> {
  await deps.sentry.updateIssue(input.issueId, { assignedTo: input.assignee });
  return { issueId: input.issueId, assignee: input.assignee };
}

/** Assign an issue to a user or team. */
export const assignIssue = task(
  { name: "sentry.assignIssue", retry: SENTRY_RETRY },
  assignIssueImpl,
);
