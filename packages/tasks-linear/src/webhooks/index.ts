import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface LinearAdapterOptions {
  /** Webhook secret. Defaults to env LINEAR_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified Linear event to a task dispatch, or null to ignore it.
   * `type` is the resource type (e.g. "Issue"); `action` is the action
   * (e.g. "create"); `payload` is the full body.
   */
  onEvent: (ctx: { type: string; action: string; payload: LinearPayload }) => WebhookDispatch | null;
}

export interface LinearPayload {
  type?: string;
  action?: string;
  data?: unknown;
  [key: string]: unknown;
}

/**
 * Verify Linear's `linear-signature`: HMAC-SHA256(secret, rawBody) as a hex
 * digest, compared in constant time.
 */
export function verifyLinearSignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A Linear webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function linearAdapter(options: LinearAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.LINEAR_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyLinearSignature(secret, req.rawBody, req.headers["linear-signature"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as LinearPayload;
      const type = payload.type ?? "";
      const action = payload.action ?? "";
      return onEvent({ type, action, payload });
    },
  };
}
