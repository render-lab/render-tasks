import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { Conversation, GetConversationInput } from "./types.js";

/** Raw implementation of intercom.getConversation. */
export async function getConversationImpl(
  input: GetConversationInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Conversation> {
  return deps.intercom.getConversation(input.conversationId);
}

/** intercom.getConversation — read a conversation with its parts flattened. */
export const getConversation = task(
  { name: "intercom.getConversation", retry: INTERCOM_RETRY },
  getConversationImpl,
);
