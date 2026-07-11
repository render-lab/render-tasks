import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { Contact, UpdateContactInput } from "./types.js";

/** Raw implementation of intercom.updateContact. */
export async function updateContactImpl(
  input: UpdateContactInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Contact> {
  return deps.intercom.updateContact(input);
}

/** intercom.updateContact — update a contact's fields and return the DTO. */
export const updateContact = task(
  { name: "intercom.updateContact", retry: INTERCOM_RETRY },
  updateContactImpl,
);
