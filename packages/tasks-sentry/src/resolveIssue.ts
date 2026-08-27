import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { ResolveIssueInput, ResolveResult } from "./types.js";

/** Raw implementation of sentry.resolveIssue. */
export async function resolveIssueImpl(
  ctx: TaskContext,
  input: ResolveIssueInput,
  deps: SentryDeps = defaultDeps,
): Promise<ResolveResult> {
  const issue = await deps.sentry.updateIssue(input.issueId, {
    status: "resolved",
  });
  return { issueId: input.issueId, status: issue.status };
}

/** Mark an issue resolved. */
export const resolveIssue = task(
  { name: "sentry.resolveIssue", retry: SENTRY_RETRY },
  resolveIssueImpl,
);
