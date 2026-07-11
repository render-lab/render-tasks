import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { CloseConversationInput, Conversation } from "./types.js";

/** Raw implementation of intercom.closeConversation. */
export async function closeConversationImpl(
  input: CloseConversationInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Conversation> {
  return deps.intercom.closeConversation(input.conversationId, input.adminId);
}

/** intercom.closeConversation — close a conversation as an admin. */
export const closeConversation = task(
  { name: "intercom.closeConversation", retry: INTERCOM_RETRY },
  closeConversationImpl,
);
