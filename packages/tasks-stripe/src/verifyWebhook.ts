import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { VerifyWebhookInput, WebhookEventDTO } from "./types.js";

/**
 * Raw implementation of stripe.verifyWebhook — the front door. Verifies the
 * webhook signature against the raw request body and returns the event. This is
 * signature crypto, not a network call; a bad signature throws a clear error so
 * the caller can reject the request before acting on it.
 */
export async function verifyWebhookImpl(
  ctx: TaskContext,
  input: VerifyWebhookInput,
  deps: StripeDeps = defaultDeps,
): Promise<WebhookEventDTO> {
  return deps.stripe.verifyWebhook(input.payload, input.signature, input.secret);
}

/** Verify a webhook signature and return the event. */
export const verifyWebhook = task(
  { name: "stripe.verifyWebhook", retry: STRIPE_RETRY },
  verifyWebhookImpl,
);
