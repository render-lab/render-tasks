import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { Contact, UpdateContactInput } from "./types.js";

/** Raw implementation of intercom.updateContact. */
export async function updateContactImpl(
  ctx: TaskContext,
  input: UpdateContactInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Contact> {
  return deps.intercom.updateContact(input);
}

/** Update a contact's fields and return the DTO. */
export const updateContact = task(
  { name: "intercom.updateContact", retry: INTERCOM_RETRY },
  updateContactImpl,
);
