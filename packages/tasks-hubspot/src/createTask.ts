import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { CreateTaskInput, CreateTaskResult } from "./types.js";

/** Raw implementation of hubspot.createTask. */
export async function createTaskImpl(
  input: CreateTaskInput,
  deps: HubspotDeps = defaultDeps,
): Promise<CreateTaskResult> {
  const properties: { [k: string]: string } = {
    hs_task_subject: input.subject,
    hs_timestamp: input.timestamp ?? new Date().toISOString(),
  };
  if (input.body !== undefined) properties.hs_task_body = input.body;
  const { id } = await deps.hubspot.createTask(properties, input.contactId);
  return { taskId: id };
}

/** hubspot.createTask — create a task engagement, optionally on a contact. */
export const createTask = task(
  { name: "hubspot.createTask", retry: HUBSPOT_RETRY },
  createTaskImpl,
);
