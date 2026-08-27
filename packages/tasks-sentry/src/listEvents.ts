import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { ListEventsInput, SentryEvent } from "./types.js";

/** Raw implementation of sentry.listEvents. */
export async function listEventsImpl(
  ctx: TaskContext,
  input: ListEventsInput,
  deps: SentryDeps = defaultDeps,
): Promise<SentryEvent[]> {
  return deps.sentry.listEvents(input.issueId, input.limit);
}

/** List recent events (occurrences) for an issue. */
export const listEvents = task(
  { name: "sentry.listEvents", retry: SENTRY_RETRY },
  listEventsImpl,
);
