import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { GetLatestEventInput, SentryEvent } from "./types.js";

/** Raw implementation of sentry.getLatestEvent. */
export async function getLatestEventImpl(
  ctx: TaskContext,
  input: GetLatestEventInput,
  deps: SentryDeps = defaultDeps,
): Promise<SentryEvent> {
  return deps.sentry.getLatestEvent(input.issueId);
}

/** Fetch the most recent event for an issue (for triage). */
export const getLatestEvent = task(
  { name: "sentry.getLatestEvent", retry: SENTRY_RETRY },
  getLatestEventImpl,
);
