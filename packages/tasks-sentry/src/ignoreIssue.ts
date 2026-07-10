import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { IgnoreIssueInput, SentryIssue } from "./types.js";

/** Raw implementation of sentry.ignoreIssue. */
export async function ignoreIssueImpl(
  input: IgnoreIssueInput,
  deps: SentryDeps = defaultDeps,
): Promise<SentryIssue> {
  return deps.sentry.updateIssue(input.issueId, { status: "ignored" });
}

/** sentry.ignoreIssue — mute a noisy issue group. */
export const ignoreIssue = task(
  { name: "sentry.ignoreIssue", retry: SENTRY_RETRY },
  ignoreIssueImpl,
);
