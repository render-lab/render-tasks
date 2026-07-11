import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface IntercomAdapterOptions {
  /** Client secret. Defaults to env INTERCOM_CLIENT_SECRET. */
  secret?: string;
  /**
   * Map a verified Intercom event to a task dispatch, or null to ignore it.
   * `topic` is the event topic (e.g. "conversation.user.created"); `payload` is the body.
   */
  onEvent: (ctx: { topic: string; payload: IntercomPayload }) => WebhookDispatch | null;
}

export interface IntercomPayload {
  type?: string;
  topic?: string;
  data?: { item?: unknown };
  [key: string]: unknown;
}

/**
 * Verify Intercom's `X-Hub-Signature`: `sha1=` + HMAC-SHA1(clientSecret, rawBody),
 * compared in constant time.
 */
export function verifyIntercomSignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = "sha1=" + createHmac("sha1", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** An Intercom webhook adapter: HMAC-verified, topic-mapped to a task dispatch. */
export function intercomAdapter(options: IntercomAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.INTERCOM_CLIENT_SECRET;
      if (!secret) return false;
      return verifyIntercomSignature(secret, req.rawBody, req.headers["x-hub-signature"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as IntercomPayload;
      const topic = payload.topic ?? "";
      return onEvent({ topic, payload });
    },
  };
}
