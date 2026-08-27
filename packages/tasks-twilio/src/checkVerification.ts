import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_NO_RETRY } from "./retry.js";
import type { CheckVerificationInput, Verification } from "./types.js";

/**
 * Raw implementation of twilio.checkVerification — submit a code against a Verify
 * challenge. ZERO retries (TWILIO_NO_RETRY): each check consumes an attempt, so a
 * transient failure must never silently burn a second attempt.
 */
export async function checkVerificationImpl(
  ctx: TaskContext,
  input: CheckVerificationInput,
  deps: TwilioDeps = defaultDeps,
): Promise<Verification> {
  return deps.twilio.checkVerification(input);
}

/** Verify a submitted Twilio Verify code. */
export const checkVerification = task(
  { name: "twilio.checkVerification", retry: TWILIO_NO_RETRY },
  checkVerificationImpl,
);
