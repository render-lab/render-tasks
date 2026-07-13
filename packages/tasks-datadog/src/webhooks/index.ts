// Registration-free Datadog inbound-webhook adapter (ADR-0017). This subpath
// imports only node:crypto, the trigger webhook types, and local types. It does
// NOT import the package root, call task(), construct a client, or read a
// credential at import time — the secret is read lazily inside verify().
//
// Truthfulness: Datadog webhooks do NOT carry a vendor-generated cryptographic
// signature. This adapter authenticates a *caller-configured custom header*
// that you set on the Datadog webhook and mirror in this service's secret. It
// therefore proves the request carries a shared secret you both hold. It does
// NOT prove a Datadog-generated signature, does NOT protect the body from
// mutation in transit, and provides NO replay protection. Require HTTPS and a
// high-entropy secret. There is deliberately no `verifyDatadogSignature`.

import { timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface DatadogWebhookPayload {
  eventType?: string;
  id?: string;
  [key: string]: unknown;
}

export interface DatadogSharedSecretAdapterOptions {
  /** Exact shared-secret value. Defaults lazily to env DATADOG_WEBHOOK_SECRET. */
  secret?: string;
  /** Header carrying the shared secret. Defaults to `x-render-webhook-secret`. */
  headerName?: string;
  /**
   * Map a *verified* Datadog webhook to a task dispatch, or null to ignore it.
   * `payload` is the parsed webhook body you templated in Datadog.
   */
  onEvent: (ctx: { payload: DatadogWebhookPayload }) => WebhookDispatch | null;
}

/**
 * Constant-time equality of the configured shared secret and the value carried
 * in the request header. Compares UTF-8 buffers with a length check first
 * (`timingSafeEqual` throws on unequal lengths, and length is not secret), which
 * also defeats prefix confusion — `"abc"` never matches `"abcdef"`.
 */
export function verifyDatadogSharedSecret(
  expected: string,
  actual: string | undefined,
): boolean {
  if (!expected || actual === undefined) return false;
  const a = Buffer.from(actual, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * A Datadog webhook adapter: shared-secret-authenticated, event-mapped to a
 * task dispatch. The secret is read lazily inside `verify` so importing this
 * module never touches the environment.
 */
export function datadogSharedSecretAdapter(
  options: DatadogSharedSecretAdapterOptions,
): WebhookAdapter {
  const onEvent = options.onEvent;
  const headerName = (options.headerName ?? "x-render-webhook-secret").toLowerCase();
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.DATADOG_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyDatadogSharedSecret(secret, req.headers[headerName]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as DatadogWebhookPayload;
      return onEvent({ payload });
    },
  };
}
