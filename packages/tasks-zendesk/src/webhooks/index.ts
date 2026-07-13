import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";
import { verifyZendeskSignature } from "../webhook-verification.js";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, register any workflow task, construct a Zendesk client, or read
// credentials at import time. It depends only on node:crypto (via the pure verifier),
// @render-lab/triggers types, and the local verification module. The secret and
// clock are read inside verify() only.

export { verifyZendeskSignature };

/** The verified JSON body Zendesk POSTs. `type` is the event, e.g. `zen:event-type:ticket.status_changed`. */
export interface ZendeskWebhookPayload {
  type?: string;
  ticket?: { id?: number };
  [key: string]: unknown;
}

export interface ZendeskAdapterOptions {
  /** Webhook secret. Defaults to env ZENDESK_WEBHOOK_SECRET, read only in verify(). */
  secret?: string;
  /** Reject signatures whose timestamp is more than this many seconds from `now`. Default 300. */
  maxAgeSeconds?: number;
  /** Clock, read only in verify(). Default `() => new Date()`. */
  now?: () => Date;
  /**
   * Map a verified Zendesk event to a task dispatch, or null to ignore it.
   * `event` is derived from `payload.type ?? ""`; `payload` is the parsed body.
   */
  onEvent: (context: {
    event: string;
    payload: ZendeskWebhookPayload;
  }) => WebhookDispatch | null;
}

/**
 * A Zendesk webhook adapter: HMAC-SHA256 verified over `timestamp + rawBody`,
 * then event-mapped to a task dispatch. `verify()` reads the secret and clock
 * lazily per call, so constructing the adapter never touches credentials.
 */
export function zendeskAdapter(options: ZendeskAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  const maxAgeSeconds = options.maxAgeSeconds ?? 300;
  const now = options.now ?? (() => new Date());
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.ZENDESK_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyZendeskSignature(
        secret,
        req.headers["x-zendesk-webhook-signature-timestamp"] ?? "",
        req.rawBody,
        req.headers["x-zendesk-webhook-signature"],
        maxAgeSeconds,
        now(),
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as ZendeskWebhookPayload;
      const event = payload.type ?? "";
      return onEvent({ event, payload });
    },
  };
}
