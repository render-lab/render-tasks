import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import { verifyZendeskSignature } from "./webhook-verification.js";
import type { VerifyWebhookInput, VerifyWebhookResult } from "./types.js";

/**
 * Raw implementation of zendesk.verifyWebhook. Pure HMAC-SHA256 verification of
 * `timestamp + rawBody` against the lazily-read `ZENDESK_WEBHOOK_SECRET`, with
 * replay protection via `maxAgeSeconds` (default 300) measured against
 * `deps.now()`. Returns `{ valid }` rather than throwing on a bad signature so a
 * workflow can branch on the result.
 */
export async function verifyWebhookImpl(
  ctx: TaskContext,
  input: VerifyWebhookInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<VerifyWebhookResult> {
  return {
    valid: verifyZendeskSignature(
      deps.webhookSecret(),
      input.timestamp,
      input.rawBody,
      input.signature,
      input.maxAgeSeconds ?? 300,
      deps.now(),
    ),
  };
}

/** Verify a Zendesk webhook signature over timestamp + raw body. */
export const verifyWebhook = task(
  { name: "zendesk.verifyWebhook", retry: ZENDESK_READ_RETRY },
  verifyWebhookImpl,
);
