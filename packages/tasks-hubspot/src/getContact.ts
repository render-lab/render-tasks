import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { GetContactInput, GetContactResult } from "./types.js";

/** Raw implementation of hubspot.getContact. */
export async function getContactImpl(
  input: GetContactInput,
  deps: HubspotDeps = defaultDeps,
): Promise<GetContactResult> {
  return deps.hubspot.getContact(input.contactId, input.properties);
}

/** hubspot.getContact — fetch a contact by id, optionally selecting properties. */
export const getContact = task(
  { name: "hubspot.getContact", retry: HUBSPOT_RETRY },
  getContactImpl,
);
