import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_NO_RETRY } from "./retry.js";
import type { SendMessageInput, TwilioMessage } from "./types.js";

/**
 * Raw implementation of twilio.sendMessage — a thin typed delegation to the
 * port. Validation (exactly one of `from`/`messagingServiceSid`, scheduling
 * rules) lives in the port. ZERO retries (TWILIO_NO_RETRY): a transient failure
 * must never silently send a second SMS.
 */
export async function sendMessageImpl(
  ctx: TaskContext,
  input: SendMessageInput,
  deps: TwilioDeps = defaultDeps,
): Promise<TwilioMessage> {
  return deps.twilio.sendMessage(input);
}

/** Send one SMS/MMS or schedule it via a Messaging Service. */
export const sendMessage = task(
  { name: "twilio.sendMessage", retry: TWILIO_NO_RETRY },
  sendMessageImpl,
);
