import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { Contact, GetContactInput } from "./types.js";

/** Raw implementation of intercom.getContact. */
export async function getContactImpl(
  input: GetContactInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Contact> {
  return deps.intercom.getContact(input.contactId);
}

/** intercom.getContact — read a contact (user or lead) as a JSON DTO. */
export const getContact = task(
  { name: "intercom.getContact", retry: INTERCOM_RETRY },
  getContactImpl,
);
