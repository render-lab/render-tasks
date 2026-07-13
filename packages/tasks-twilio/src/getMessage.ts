import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_READ_RETRY } from "./retry.js";
import type { GetMessageInput, TwilioMessage } from "./types.js";

/** Raw implementation of twilio.getMessage — fetch one message by SID. */
export async function getMessageImpl(
  input: GetMessageInput,
  deps: TwilioDeps = defaultDeps,
): Promise<TwilioMessage> {
  return deps.twilio.getMessage(input.messageSid);
}

/** twilio.getMessage — fetch a single message resource by SID. */
export const getMessage = task(
  { name: "twilio.getMessage", retry: TWILIO_READ_RETRY },
  getMessageImpl,
);
