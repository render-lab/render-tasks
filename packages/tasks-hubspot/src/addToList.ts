import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { AddToListInput, AddToListResult } from "./types.js";

/** Raw implementation of hubspot.addToList. */
export async function addToListImpl(
  ctx: TaskContext,
  input: AddToListInput,
  deps: HubspotDeps = defaultDeps,
): Promise<AddToListResult> {
  return deps.hubspot.addToList(input.listId, input.contactId);
}

/** Add a contact to a list. */
export const addToList = task(
  { name: "hubspot.addToList", retry: HUBSPOT_RETRY },
  addToListImpl,
);
