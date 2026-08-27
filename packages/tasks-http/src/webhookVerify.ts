import { createHmac, timingSafeEqual } from "node:crypto";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import type { WebhookVerifyInput, WebhookVerifyResult } from "./types.js";

/** No retry — verification is pure and deterministic. */
const NO_RETRY = { maxRetries: 0, waitDurationMs: 0 };

/**
 * Raw implementation of http.webhookVerify.
 *
 * Computes an HMAC over `payload` with `secret` using `algorithm` (default
 * `sha256`) encoded as `scheme` (default `hex`), then timing-safe compares it to
 * the provided `signature`. Returns `{ valid }`; never throws on a mismatch.
 */
export async function webhookVerifyImpl(
  ctx: TaskContext,
  input: WebhookVerifyInput,
): Promise<WebhookVerifyResult> {
  const algorithm = input.algorithm ?? "sha256";
  const scheme = input.scheme ?? "hex";
  const expected = createHmac(algorithm, input.secret)
    .update(input.payload)
    .digest(scheme === "base64" ? "base64" : "hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(input.signature);
  const valid = a.length === b.length && timingSafeEqual(a, b);
  return { valid };
}

/** Verify an inbound webhook HMAC signature (pure, no retry). */
export const webhookVerify = task(
  { name: "http.webhookVerify", retry: NO_RETRY },
  webhookVerifyImpl,
);
