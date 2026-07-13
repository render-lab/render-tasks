// Registration-free Twilio webhook adapter (ADR-0017).
//
// This subpath is imported by the trigger server, NOT by the workflow task
// registry: it never imports the package root, registers a durable task,
// constructs a `twilio` client, or reads credentials at import time. It depends
// only on
// `@render-lab/triggers` types and the pack's pure `webhook-validation` helpers
// (which use Twilio's stateless `validateRequest`/`validateRequestWithBody`
// functions). `TWILIO_AUTH_TOKEN` is read lazily inside `verify()`.

import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";
import {
  verifyTwilioRequest,
  type TwilioValidators,
} from "../webhook-validation.js";

export { verifyTwilioRequest, type TwilioValidators } from "../webhook-validation.js";

/** The subset of a Twilio webhook body callers commonly branch on. */
export interface TwilioWebhookPayload {
  MessageSid?: string;
  MessageStatus?: string;
  ConversationSid?: string;
  [key: string]: unknown;
}

export interface TwilioAdapterOptions {
  /**
   * The exact canonical public URL you configured on the Twilio webhook,
   * including any query string. Twilio signs this precise string — a proxy that
   * rewrites host, scheme, or path will break validation. See the README.
   */
  url: string;
  /** Auth token. Defaults to reading `TWILIO_AUTH_TOKEN` lazily inside `verify()`. */
  authToken?: string;
  /** Request encoding Twilio uses for this webhook. Defaults to form-encoded. */
  contentType?: "application/json" | "application/x-www-form-urlencoded";
  /** Injectable validators for tests; defaults to the official `twilio` helpers. */
  validators?: TwilioValidators;
  /** Map a verified webhook payload to a task dispatch, or null to ignore it. */
  onEvent: (context: { payload: TwilioWebhookPayload }) => WebhookDispatch | null;
}

/**
 * A Twilio webhook adapter: verifies `X-Twilio-Signature` against the exact
 * configured public URL and raw body, then maps the verified payload to a task
 * dispatch. Registration-free — safe to import into the trigger server without
 * pulling in the task registry.
 */
export function twilioAdapter(options: TwilioAdapterOptions): WebhookAdapter {
  const contentType = options.contentType ?? "application/x-www-form-urlencoded";
  return {
    verify(req: WebhookRequest): boolean {
      const authToken = options.authToken ?? process.env.TWILIO_AUTH_TOKEN;
      if (!authToken) return false;
      const signature = req.headers["x-twilio-signature"];
      if (!signature) return false;
      return verifyTwilioRequest(
        { url: options.url, signature, rawBody: req.rawBody, contentType },
        authToken,
        options.validators,
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as TwilioWebhookPayload;
      return options.onEvent({ payload });
    },
  };
}
