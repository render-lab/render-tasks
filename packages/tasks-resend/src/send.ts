import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { SendInput, SendResult } from "./types.js";

/** Raw implementation of resend.send. */
export async function sendImpl(
  ctx: TaskContext,
  input: SendInput,
  deps: EmailDeps = defaultDeps,
): Promise<SendResult> {
  const { id, delivered } = await deps.email.send(input);
  return { id, delivered };
}

/** Send via Resend (console fallback if no key set). */
export const send = task({ name: "resend.send", retry: EMAIL_RETRY }, sendImpl);
