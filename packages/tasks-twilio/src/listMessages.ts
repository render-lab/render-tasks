import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_READ_RETRY } from "./retry.js";
import type { ListMessagesInput, MessagePage } from "./types.js";

/**
 * Raw implementation of twilio.listMessages — one explicit page. The workflow
 * owns pagination: pass `nextPageToken` back as `pageToken` to advance.
 */
export async function listMessagesImpl(
  ctx: TaskContext,
  input: ListMessagesInput,
  deps: TwilioDeps = defaultDeps,
): Promise<MessagePage> {
  return deps.twilio.listMessages(input);
}

/** One bounded page of messages with an opaque next token. */
export const listMessages = task(
  { name: "twilio.listMessages", retry: TWILIO_READ_RETRY },
  listMessagesImpl,
);
