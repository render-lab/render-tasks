import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { TagUserInput, TagUserResult } from "./types.js";

/** Raw implementation of intercom.tagUser. */
export async function tagUserImpl(
  ctx: TaskContext,
  input: TagUserInput,
  deps: IntercomDeps = defaultDeps,
): Promise<TagUserResult> {
  await deps.intercom.tagContact(input.contactId, input.tag);
  return { contactId: input.contactId, tag: input.tag };
}

/** Apply a tag to a contact. */
export const tagUser = task(
  { name: "intercom.tagUser", retry: INTERCOM_RETRY },
  tagUserImpl,
);
