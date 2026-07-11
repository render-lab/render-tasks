import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface SlackAdapterOptions {
  /** Slack signing secret. Defaults to env SLACK_SIGNING_SECRET. */
  secret?: string;
  /**
   * Map a verified Slack event to a task dispatch, or null to ignore it.
   * `type` is the event type (the inner Events API `event.type` when present,
   * else the top-level `type`); `payload` is the body.
   */
  onEvent: (ctx: { type: string; payload: SlackEventPayload }) => WebhookDispatch | null;
}

export interface SlackEventPayload {
  type?: string;
  event?: { type?: string; [key: string]: unknown };
  [key: string]: unknown;
}

/**
 * Verify Slack's `x-slack-signature`: `v0=` + HMAC-SHA256(signingSecret, base),
 * where base = `v0:${timestamp}:${rawBody}`, compared in constant time.
 */
export function verifySlackSignature(
  secret: string,
  rawBody: string,
  timestamp: string | undefined,
  signature: string | undefined,
): boolean {
  if (!signature || !timestamp) return false;
  const base = `v0:${timestamp}:${rawBody}`;
  const expected = "v0=" + createHmac("sha256", secret).update(base).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A Slack webhook adapter: signing-secret-verified, event-mapped to a task dispatch. */
export function slackAdapter(options: SlackAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.SLACK_SIGNING_SECRET;
      if (!secret) return false;
      return verifySlackSignature(
        secret,
        req.rawBody,
        req.headers["x-slack-request-timestamp"],
        req.headers["x-slack-signature"],
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const body = (ctx.body ?? {}) as SlackEventPayload;
      // Slack's Events API wraps the real event under `event`; fall back to the
      // top-level `type` (e.g. url_verification, or a raw event).
      const type = body.event?.type ?? body.type ?? "";
      return onEvent({ type, payload: body });
    },
  };
}
