import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_NO_RETRY } from "./retry.js";
import type { SendInput, SendResult } from "./types.js";

/** Raw implementation of gmail.send. */
export async function sendImpl(
  ctx: TaskContext,
  input: SendInput,
  deps: GmailDeps = defaultDeps,
): Promise<SendResult> {
  const { id } = await deps.gmail.send(input.to, input.subject, input.body);
  return { messageId: id };
}

/** Send a message (base64url RFC822). */
export const send = task({ name: "gmail.send", retry: GMAIL_NO_RETRY }, sendImpl);
