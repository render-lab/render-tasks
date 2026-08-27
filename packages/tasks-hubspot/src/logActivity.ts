import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { LogActivityInput, LogActivityResult } from "./types.js";

/** Raw implementation of hubspot.logActivity. */
export async function logActivityImpl(
  ctx: TaskContext,
  input: LogActivityInput,
  deps: HubspotDeps = defaultDeps,
): Promise<LogActivityResult> {
  const { id } = await deps.hubspot.logActivity(input.contactId, input.note);
  return { contactId: input.contactId, engagementId: id };
}

/** Attach a NOTE engagement to a contact. */
export const logActivity = task(
  { name: "hubspot.logActivity", retry: HUBSPOT_RETRY },
  logActivityImpl,
);
