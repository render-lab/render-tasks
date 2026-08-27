import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { BroadcastResult, SendBroadcastInput } from "./types.js";

/** Raw implementation of resend.sendBroadcast. */
export async function sendBroadcastImpl(
  ctx: TaskContext,
  input: SendBroadcastInput,
  deps: EmailDeps = defaultDeps,
): Promise<BroadcastResult> {
  return deps.email.sendBroadcast(input);
}

/** Send (or schedule) a created broadcast (requires a key). */
export const sendBroadcast = task(
  { name: "resend.sendBroadcast", retry: EMAIL_RETRY },
  sendBroadcastImpl,
);
