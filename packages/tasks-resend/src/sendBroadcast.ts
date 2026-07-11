import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { BroadcastResult, SendBroadcastInput } from "./types.js";

/** Raw implementation of resend.sendBroadcast. */
export async function sendBroadcastImpl(
  input: SendBroadcastInput,
  deps: EmailDeps = defaultDeps,
): Promise<BroadcastResult> {
  return deps.email.sendBroadcast(input);
}

/** resend.sendBroadcast — send (or schedule) a created broadcast (requires a key). */
export const sendBroadcast = task(
  { name: "resend.sendBroadcast", retry: EMAIL_RETRY },
  sendBroadcastImpl,
);
