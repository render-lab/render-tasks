import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface StripeAdapterOptions {
  /** Webhook signing secret. Defaults to env STRIPE_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified Stripe event to a task dispatch, or null to ignore it.
   * `type` is the Stripe event type (e.g. "payment_intent.succeeded");
   * `payload` is the parsed event body.
   */
  onEvent: (ctx: { type: string; payload: StripePayload }) => WebhookDispatch | null;
}

export interface StripePayload {
  type?: string;
  data?: { object?: unknown };
  [key: string]: unknown;
}

/**
 * Verify Stripe's `Stripe-Signature` header. The header is a comma-separated list
 * of `k=v` pairs carrying a timestamp `t` and one or more `v1` HMAC signatures.
 * The signed payload is `${t}.${rawBody}`; the expected signature is
 * HMAC-SHA256(secret, signedPayload) hex-encoded. Accepts if ANY provided `v1`
 * matches, compared in constant time.
 */
export function verifyStripeSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
): boolean {
  if (!signatureHeader) return false;

  let timestamp: string | undefined;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") timestamp = value;
    else if (key === "v1") signatures.push(value);
  }
  if (!timestamp || signatures.length === 0) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  const b = Buffer.from(expected);
  return signatures.some((sig) => {
    const a = Buffer.from(sig);
    // Length check first: timingSafeEqual throws on unequal lengths, and length
    // is not secret (the hex digest length is fixed).
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  });
}

/** A Stripe webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function stripeAdapter(options: StripeAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.STRIPE_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyStripeSignature(secret, req.rawBody, req.headers["stripe-signature"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as StripePayload;
      const type = payload.type ?? "";
      return onEvent({ type, payload });
    },
  };
}
