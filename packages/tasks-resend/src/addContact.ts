import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { AddContactInput, ContactResult } from "./types.js";

/** Raw implementation of resend.addContact. */
export async function addContactImpl(
  input: AddContactInput,
  deps: EmailDeps = defaultDeps,
): Promise<ContactResult> {
  return deps.email.addContact(input);
}

/** resend.addContact — add a contact to an audience (requires a key). */
export const addContact = task(
  { name: "resend.addContact", retry: EMAIL_RETRY },
  addContactImpl,
);
