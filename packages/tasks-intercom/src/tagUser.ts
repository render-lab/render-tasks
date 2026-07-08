import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { TagUserInput, TagUserResult } from "./types.js";

/** Raw implementation of intercom.tagUser. */
export async function tagUserImpl(
  input: TagUserInput,
  deps: IntercomDeps = defaultDeps,
): Promise<TagUserResult> {
  await deps.intercom.tagContact(input.contactId, input.tag);
  return { contactId: input.contactId, tag: input.tag };
}

/** intercom.tagUser — apply a tag to a contact. */
export const tagUser = task(
  { name: "intercom.tagUser", retry: INTERCOM_RETRY },
  tagUserImpl,
);
