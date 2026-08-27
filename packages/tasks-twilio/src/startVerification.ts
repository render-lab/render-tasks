import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_NO_RETRY } from "./retry.js";
import type { StartVerificationInput, Verification } from "./types.js";

/**
 * Raw implementation of twilio.startVerification — begin a Verify challenge over
 * SMS/call/WhatsApp/email. ZERO retries (TWILIO_NO_RETRY): a transient failure
 * must never start a second verification (a second code, a second charge).
 */
export async function startVerificationImpl(
  ctx: TaskContext,
  input: StartVerificationInput,
  deps: TwilioDeps = defaultDeps,
): Promise<Verification> {
  return deps.twilio.startVerification(input);
}

/** Start a Twilio Verify challenge. */
export const startVerification = task(
  { name: "twilio.startVerification", retry: TWILIO_NO_RETRY },
  startVerificationImpl,
);
