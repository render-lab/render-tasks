import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_NO_RETRY } from "./retry.js";
import type {
  CancelScheduledMessageInput,
  CancelScheduledMessageResult,
} from "./types.js";

/**
 * Raw implementation of twilio.cancelScheduledMessage. The port converges an
 * already-canceled message to success (a repeated cancel is not a failure).
 * ZERO retries (TWILIO_NO_RETRY) keep this a communication write, but the port's
 * read-back means a replay observes the terminal state rather than erroring.
 */
export async function cancelScheduledMessageImpl(
  ctx: TaskContext,
  input: CancelScheduledMessageInput,
  deps: TwilioDeps = defaultDeps,
): Promise<CancelScheduledMessageResult> {
  const message = await deps.twilio.cancelScheduledMessage(input.messageSid);
  return { message, canceled: true };
}

/** Cancel a message scheduled via a Messaging Service. */
export const cancelScheduledMessage = task(
  { name: "twilio.cancelScheduledMessage", retry: TWILIO_NO_RETRY },
  cancelScheduledMessageImpl,
);
