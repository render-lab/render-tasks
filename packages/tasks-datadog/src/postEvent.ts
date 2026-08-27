import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_NO_RETRY } from "./retry.js";
import type { EventDTO, PostEventInput } from "./types.js";

/**
 * Raw implementation of datadog.postEvent. Event submission is not idempotent —
 * a retry would post a duplicate event — so it runs with zero retries. Callers
 * that need coalescing pass an `aggregationKey`.
 */
export async function postEventImpl(
  ctx: TaskContext,
  input: PostEventInput,
  deps: DatadogDeps = defaultDeps,
): Promise<EventDTO> {
  return deps.datadog.postEvent(input);
}

/** Submit an event to the event stream (no retry). */
export const postEvent = task(
  { name: "datadog.postEvent", retry: DATADOG_NO_RETRY },
  postEventImpl,
);
