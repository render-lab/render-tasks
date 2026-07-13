import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, call task(), construct a Firecrawl client, or read credentials
// at import time. The secret is read inside verify() only.

/** The three Firecrawl async job families that emit webhooks. */
export type FirecrawlWebhookFamily = "crawl" | "batch_scrape" | "extract";
/** The lifecycle events each family emits. */
export type FirecrawlWebhookEvent =
  | "started"
  | "page"
  | "completed"
  | "failed"
  | "cancelled";

/** The verified JSON body Firecrawl POSTs. `type` is `<family>.<event>`. */
export interface FirecrawlWebhookPayload {
  id: string;
  type: string;
  success?: boolean;
  data?: unknown;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FirecrawlAdapterOptions {
  /** Webhook secret. Defaults to env FIRECRAWL_WEBHOOK_SECRET, read only in verify(). */
  secret?: string;
  /**
   * Map a verified Firecrawl event to a task dispatch, or null to ignore it.
   * `family`/`event` are derived from the payload `type`; an unrecognized
   * family or event is dropped before `onEvent` runs.
   */
  onEvent: (event: {
    family: FirecrawlWebhookFamily;
    event: FirecrawlWebhookEvent;
    payload: FirecrawlWebhookPayload;
  }) => WebhookDispatch | null;
}

const FAMILIES: readonly FirecrawlWebhookFamily[] = ["crawl", "batch_scrape", "extract"];
const EVENTS: readonly FirecrawlWebhookEvent[] = [
  "started",
  "page",
  "completed",
  "failed",
  "cancelled",
];

/**
 * Verify Firecrawl's `X-Firecrawl-Signature`: `sha256=` + HMAC-SHA256(secret,
 * rawBody), compared in constant time over the exact raw body.
 */
export function verifyFirecrawlSignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Parse a Firecrawl `type` string into a recognized family/event pair, or null. */
function parseType(
  type: unknown,
): { family: FirecrawlWebhookFamily; event: FirecrawlWebhookEvent } | null {
  if (typeof type !== "string") return null;
  const dot = type.indexOf(".");
  if (dot < 0) return null;
  const family = type.slice(0, dot);
  const event = type.slice(dot + 1);
  if (!FAMILIES.includes(family as FirecrawlWebhookFamily)) return null;
  if (!EVENTS.includes(event as FirecrawlWebhookEvent)) return null;
  return {
    family: family as FirecrawlWebhookFamily,
    event: event as FirecrawlWebhookEvent,
  };
}

/** A Firecrawl webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function firecrawlAdapter(options: FirecrawlAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.FIRECRAWL_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyFirecrawlSignature(
        secret,
        req.rawBody,
        req.headers["x-firecrawl-signature"],
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as FirecrawlWebhookPayload;
      const parsed = parseType(payload.type);
      if (!parsed) return null;
      return onEvent({ family: parsed.family, event: parsed.event, payload });
    },
  };
}
