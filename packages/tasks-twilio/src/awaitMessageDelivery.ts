import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_AWAIT_RETRY } from "./retry.js";
import type { AwaitMessageDeliveryInput, TwilioMessage } from "./types.js";

// Delivery progression for the reachable success states. A message that reaches
// at least the requested target succeeds; a lower state re-polls. `sent` is NOT
// treated as `delivered` or `read` — carriers report those separately.
const DELIVERY_RANK: Record<"sent" | "delivered" | "read", number> = {
  sent: 0,
  delivered: 1,
  read: 2,
};

/**
 * Raw implementation of twilio.awaitMessageDelivery. Poll-by-throwing: fetch the
 * message, then switch exhaustively over its status. Return once the message has
 * reached (or passed) the requested target; throw a progress error for pending
 * or not-yet-sufficient states so the fixed-interval durable retry re-polls;
 * throw a terminal error carrying `errorCode`/`errorMessage` for
 * undelivered/failed/canceled.
 */
export async function awaitMessageDeliveryImpl(
  ctx: TaskContext,
  input: AwaitMessageDeliveryInput,
  deps: TwilioDeps = defaultDeps,
): Promise<TwilioMessage> {
  const message = await deps.twilio.getMessage(input.messageSid);
  const { sid, status } = message;
  switch (status) {
    case "sent":
    case "delivered":
    case "read":
      if (DELIVERY_RANK[status] >= DELIVERY_RANK[input.target]) return message;
      throw new Error(
        `Twilio message ${sid} is ${status}; waiting for ${input.target}.`,
      );
    case "accepted":
    case "scheduled":
    case "queued":
    case "sending":
      throw new Error(
        `Twilio message ${sid} is ${status}; waiting for ${input.target}.`,
      );
    case "undelivered":
    case "failed":
    case "canceled":
      throw new Error(
        `Twilio message ${sid} ended in terminal status ${status} ` +
          `(errorCode=${message.errorCode ?? "null"}, errorMessage=${message.errorMessage ?? "null"}).`,
      );
    case "receiving":
    case "received":
      throw new Error(
        `Twilio message ${sid} is inbound (${status}); awaitMessageDelivery only applies to outbound messages.`,
      );
    default: {
      const exhaustive: never = status;
      throw new Error(`Unknown Twilio message status: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Block until a message reaches its delivery target. */
export const awaitMessageDelivery = task(
  { name: "twilio.awaitMessageDelivery", retry: TWILIO_AWAIT_RETRY },
  awaitMessageDeliveryImpl,
);
