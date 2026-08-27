import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { ListNewErrorsInput, SentryIssue } from "./types.js";

/** Raw implementation of sentry.listNewErrors. */
export async function listNewErrorsImpl(
  ctx: TaskContext,
  input: ListNewErrorsInput,
  deps: SentryDeps = defaultDeps,
): Promise<SentryIssue[]> {
  return deps.sentry.listIssues(input.project, input.query, input.limit);
}

/** List a project's issues (defaults to Sentry's own filter). */
export const listNewErrors = task(
  { name: "sentry.listNewErrors", retry: SENTRY_RETRY },
  listNewErrorsImpl,
);
