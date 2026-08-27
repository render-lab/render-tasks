import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_AWAIT_RETRY } from "./retry.js";
import type { AwaitEventInput, AwaitEventResult } from "./types.js";

/**
 * Raw impl of workos.awaitEvent. Poll-by-throwing: read the oldest matching
 * events after the cursor in ascending order, return the first one and its ID
 * (the next cursor), or throw so the fixed-interval durable retry re-polls. It
 * never mutates or persists the cursor — the caller persists the returned event
 * ID after processing so the next wait resumes from exactly-once progress.
 */
export async function awaitEventImpl(
  ctx: TaskContext,
  input: AwaitEventInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<AwaitEventResult> {
  if (input.events.length === 0) {
    throw new Error("awaitEvent requires at least one event type.");
  }
  const page = await deps.workos.listEvents({
    events: input.events,
    organizationId: input.organizationId,
    after: input.after,
    rangeStart: input.rangeStart,
    order: "asc",
    limit: 100,
  });
  const [event] = page.data;
  if (!event) {
    throw new Error("No matching WorkOS event after cursor yet");
  }
  return { event, cursor: event.id };
}

/**
 * Block until the next matching event appears. Fixed-
 * interval polling via a read-only Events API query; safe to re-run.
 */
export const awaitEvent = task(
  { name: "workos.awaitEvent", retry: WORKOS_AWAIT_RETRY },
  awaitEventImpl,
);
