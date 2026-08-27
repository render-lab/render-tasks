import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_NO_RETRY } from "./retry.js";
import type { ConversationMessage, ReplyToConversationInput } from "./types.js";

/**
 * Raw implementation of twilio.replyToConversation — post one message into a
 * Conversation. ZERO retries (TWILIO_NO_RETRY): a transient failure must never
 * post a duplicate conversation message.
 */
export async function replyToConversationImpl(
  ctx: TaskContext,
  input: ReplyToConversationInput,
  deps: TwilioDeps = defaultDeps,
): Promise<ConversationMessage> {
  return deps.twilio.replyToConversation(input);
}

/** Add an authored message to a Conversation. */
export const replyToConversation = task(
  { name: "twilio.replyToConversation", retry: TWILIO_NO_RETRY },
  replyToConversationImpl,
);
