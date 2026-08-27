import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { SendBatchInput, SendBatchResult } from "./types.js";

/** Raw implementation of resend.sendBatch. */
export async function sendBatchImpl(
  ctx: TaskContext,
  input: SendBatchInput,
  deps: EmailDeps = defaultDeps,
): Promise<SendBatchResult> {
  return deps.email.sendBatch(input.messages);
}

/** Batch-send messages (console fallback if no key set). */
export const sendBatch = task(
  { name: "resend.sendBatch", retry: EMAIL_RETRY },
  sendBatchImpl,
);
