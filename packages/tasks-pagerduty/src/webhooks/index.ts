import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface PagerdutyAdapterOptions {
  /** Webhook secret. Defaults to env PAGERDUTY_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified PagerDuty event to a task dispatch, or null to ignore it.
   * `eventType` is `event.event_type` (e.g. "incident.triggered"); `payload` is
   * the full webhook body.
   */
  onEvent: (ctx: { eventType: string; payload: PagerDutyPayload }) => WebhookDispatch | null;
}

export interface PagerDutyPayload {
  event?: {
    event_type?: string;
    data?: unknown;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * Verify PagerDuty's V3 `x-pagerduty-signature` header: a comma-separated list of
 * `v1=<hex>` signatures (several may be present during a secret rotation). Each is
 * HMAC-SHA256(secret, rawBody) hex-encoded. Accept if ANY `v1=` entry matches the
 * expected signature, compared in constant time.
 */
export function verifyPagerdutySignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
): boolean {
  if (!signatureHeader) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected);
  for (const entry of signatureHeader.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed.startsWith("v1=")) continue;
    const candidate = Buffer.from(trimmed.slice("v1=".length));
    // Length check first: timingSafeEqual throws on unequal lengths, and length is
    // not secret (the digest length is fixed).
    if (candidate.length !== expectedBuf.length) continue;
    if (timingSafeEqual(candidate, expectedBuf)) return true;
  }
  return false;
}

/** A PagerDuty V3 webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function pagerdutyAdapter(options: PagerdutyAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.PAGERDUTY_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyPagerdutySignature(secret, req.rawBody, req.headers["x-pagerduty-signature"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as PagerDutyPayload;
      const eventType = payload.event?.event_type ?? "";
      return onEvent({ eventType, payload });
    },
  };
}
