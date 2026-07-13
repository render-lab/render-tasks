import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, call task(), construct a LaunchDarkly client, or read
// credentials at import time. The secret is read inside verify() only.

/**
 * The verified JSON body LaunchDarkly POSTs to a webhook. LaunchDarkly wraps
 * the changed resource in a top-level object carrying `_id`, `kind`, `name`,
 * and the audit-log entry fields; the adapter passes the parsed object through
 * unchanged so a workflow can dispatch on whichever fields it needs.
 */
export interface LaunchDarklyWebhookPayload {
  _id?: string;
  kind?: string;
  name?: string;
  [key: string]: unknown;
}

export interface LaunchDarklyAdapterOptions {
  /**
   * Webhook signing secret. Defaults to env LAUNCHDARKLY_WEBHOOK_SECRET, read
   * only inside verify().
   */
  secret?: string;
  /**
   * Map a verified LaunchDarkly event to a task dispatch, or null to ignore it.
   * `payload` is the parsed webhook body.
   */
  onEvent: (ctx: { payload: LaunchDarklyWebhookPayload }) => WebhookDispatch | null;
}

/**
 * Verify LaunchDarkly's `X-LD-Signature` header: a hex HMAC-SHA256 of the exact
 * raw body keyed by the webhook secret, compared in constant time. LaunchDarkly
 * emits a lowercase hex digest; an uppercase digest is accepted by normalizing
 * case before the constant-time compare.
 *
 * LaunchDarkly does NOT include a signed timestamp, so this proves the payload's
 * authenticity and integrity but cannot by itself reject a replayed valid
 * payload. Dedupe on the event `_id` in the receiving workflow.
 */
export function verifyLaunchDarklySignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const provided = signature.trim().toLowerCase();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and the hex
  // digest length is fixed and not secret.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A LaunchDarkly webhook adapter: HMAC-verified, payload-mapped to a task dispatch. */
export function launchDarklyAdapter(
  options: LaunchDarklyAdapterOptions,
): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.LAUNCHDARKLY_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyLaunchDarklySignature(
        secret,
        req.rawBody,
        req.headers["x-ld-signature"],
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as LaunchDarklyWebhookPayload;
      return onEvent({ payload });
    },
  };
}
