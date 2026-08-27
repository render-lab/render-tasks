import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { EventPage, SearchEventsInput } from "./types.js";

/**
 * Raw implementation of datadog.searchEvents — a read-only, typed delegation.
 * `limit`, when present, must be an integer from 1 through 100 to keep the page
 * under the Render Workflows payload limit; the port follows the returned
 * cursor for one requested page only and never auto-drains.
 */
export async function searchEventsImpl(
  ctx: TaskContext,
  input: SearchEventsInput,
  deps: DatadogDeps = defaultDeps,
): Promise<EventPage> {
  if (input.limit !== undefined) {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
      throw new Error("searchEvents limit must be an integer from 1 through 100.");
    }
  }
  return deps.datadog.searchEvents(input);
}

/** Search the event stream one bounded page at a time. */
export const searchEvents = task(
  { name: "datadog.searchEvents", retry: DATADOG_RETRY },
  searchEventsImpl,
);
