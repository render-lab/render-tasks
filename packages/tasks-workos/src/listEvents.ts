import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { ListEventsInput, Page, WorkOSEventDTO } from "./types.js";
import { validateListEventsInput } from "./validate.js";

/**
 * Raw impl of workos.listEvents. Reads one ordered page of the Events API and
 * passes its `list_metadata` through — no implicit pagination. Callers advance
 * the cursor themselves so reconciliation stays observable per durable run.
 */
export async function listEventsImpl(
  ctx: TaskContext,
  input: ListEventsInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<Page<WorkOSEventDTO>> {
  validateListEventsInput(input);
  return deps.workos.listEvents(input);
}

/** Read one ordered page of events. Read-only, retryable. */
export const listEvents = task(
  { name: "workos.listEvents", retry: WORKOS_RETRY },
  listEventsImpl,
);
