import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type TwilioDeps } from "./client.js";
import { TWILIO_READ_RETRY } from "./retry.js";
import { verifyTwilioRequest } from "./webhook-validation.js";
import type { VerifyWebhookInput, VerifyWebhookResult } from "./types.js";

/**
 * Raw implementation of twilio.verifyWebhook — validate an inbound Twilio
 * request signature inside a durable task. Reads `TWILIO_AUTH_TOKEN` lazily via
 * `deps.authToken()`. Pure validation, so it carries the read retry (transient
 * failures are safe to re-run); the same logic is available registration-free
 * through `@render-lab/tasks-twilio/webhooks`.
 */
export async function verifyWebhookImpl(
  ctx: TaskContext,
  input: VerifyWebhookInput,
  deps: TwilioDeps = defaultDeps,
): Promise<VerifyWebhookResult> {
  return { valid: verifyTwilioRequest(input, deps.authToken()) };
}

/** Verify an inbound Twilio request signature. */
export const verifyWebhook = task(
  { name: "twilio.verifyWebhook", retry: TWILIO_READ_RETRY },
  verifyWebhookImpl,
);
