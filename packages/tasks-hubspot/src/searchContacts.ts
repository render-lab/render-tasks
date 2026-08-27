import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { SearchContactsInput, SearchContactsResult } from "./types.js";

/** Raw implementation of hubspot.searchContacts. */
export async function searchContactsImpl(
  ctx: TaskContext,
  input: SearchContactsInput,
  deps: HubspotDeps = defaultDeps,
): Promise<SearchContactsResult> {
  const contacts = await deps.hubspot.searchContacts(input);
  return { contacts };
}

/** Search contacts by query and/or filter groups. */
export const searchContacts = task(
  { name: "hubspot.searchContacts", retry: HUBSPOT_RETRY },
  searchContactsImpl,
);
