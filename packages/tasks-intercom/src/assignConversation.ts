import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { AssignConversationInput, Conversation } from "./types.js";

/** Raw implementation of intercom.assignConversation. */
export async function assignConversationImpl(
  ctx: TaskContext,
  input: AssignConversationInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Conversation> {
  return deps.intercom.assignConversation(
    input.conversationId,
    input.adminId,
    input.assigneeId,
  );
}

/** Assign a conversation to an admin or team. */
export const assignConversation = task(
  { name: "intercom.assignConversation", retry: INTERCOM_RETRY },
  assignConversationImpl,
);
