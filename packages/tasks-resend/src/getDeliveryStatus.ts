import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { DeliveryStatusInput, DeliveryStatusResult } from "./types.js";

/** Raw implementation of resend.getDeliveryStatus. */
export async function getDeliveryStatusImpl(
  ctx: TaskContext,
  input: DeliveryStatusInput,
  deps: EmailDeps = defaultDeps,
): Promise<DeliveryStatusResult> {
  return deps.email.getDeliveryStatus(input.id);
}

/** Poll a message's delivery/bounce status (requires a key). */
export const getDeliveryStatus = task(
  { name: "resend.getDeliveryStatus", retry: EMAIL_RETRY },
  getDeliveryStatusImpl,
);
