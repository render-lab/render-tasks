import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { GetIssueInput, SentryIssue } from "./types.js";

/** Raw implementation of sentry.getIssue. */
export async function getIssueImpl(
  ctx: TaskContext,
  input: GetIssueInput,
  deps: SentryDeps = defaultDeps,
): Promise<SentryIssue> {
  return deps.sentry.getIssue(input.issueId);
}

/** Fetch a single issue by id. */
export const getIssue = task(
  { name: "sentry.getIssue", retry: SENTRY_RETRY },
  getIssueImpl,
);
