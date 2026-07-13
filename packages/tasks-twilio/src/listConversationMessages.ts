import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_READ_RETRY } from "./retry.js";
import type {
  ConversationMessagePage,
  ListConversationMessagesInput,
} from "./types.js";

/**
 * Raw implementation of twilio.listConversationMessages — one explicit page.
 * The workflow owns pagination: pass `nextPageToken` back as `pageToken`.
 */
export async function listConversationMessagesImpl(
  input: ListConversationMessagesInput,
  deps: TwilioDeps = defaultDeps,
): Promise<ConversationMessagePage> {
  return deps.twilio.listConversationMessages(input);
}

/** twilio.listConversationMessages — one bounded page of a Conversation's messages. */
export const listConversationMessages = task(
  { name: "twilio.listConversationMessages", retry: TWILIO_READ_RETRY },
  listConversationMessagesImpl,
);
