import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure, dependency-free verification of a Zendesk webhook signature. Zendesk
 * signs `timestamp + rawBody` with HMAC-SHA256 keyed by the webhook secret and
 * Base64-encodes the digest, delivering it in the
 * `X-Zendesk-Webhook-Signature` header with the timestamp in
 * `X-Zendesk-Webhook-Signature-Timestamp`.
 *
 * This function reads no credentials and constructs no client, so both the
 * `zendesk.verifyWebhook` task (via `ZendeskDeps.webhookSecret`/`now`) and the
 * registration-free `./webhooks` adapter can share it.
 *
 * Rejects (returns `false`, never throws): a missing signature or timestamp; a
 * timestamp that does not parse; a timestamp more than `maxAgeSeconds` from
 * `now` (replay protection, only applied when both `maxAgeSeconds` and `now`
 * are supplied); and a signature whose byte length differs from the expected
 * digest — the length check guards `timingSafeEqual`, and a Base64 SHA-256
 * digest length is fixed and not secret. The final comparison is constant-time.
 */
export function verifyZendeskSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  signature: string | undefined,
  maxAgeSeconds?: number,
  now?: Date,
): boolean {
  if (!signature || !timestamp) return false;

  if (maxAgeSeconds !== undefined && now !== undefined) {
    const signedAtMs = Date.parse(timestamp);
    if (Number.isNaN(signedAtMs)) return false;
    if (Math.abs(now.getTime() - signedAtMs) > maxAgeSeconds * 1_000) return false;
  }

  const expected = createHmac("sha256", secret)
    .update(timestamp + rawBody)
    .digest("base64");
  const provided = Buffer.from(signature);
  const digest = Buffer.from(expected);
  if (provided.length !== digest.length) return false;
  return timingSafeEqual(provided, digest);
}
