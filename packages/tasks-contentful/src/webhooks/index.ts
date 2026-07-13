import { createHmac, timingSafeEqual } from "node:crypto";
import { escape as qsEscape } from "node:querystring";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

const SIGNATURE_HEADER = "x-contentful-signature";
const SIGNED_HEADERS_HEADER = "x-contentful-signed-headers";
const TIMESTAMP_HEADER = "x-contentful-timestamp";
const TOPIC_HEADER = "x-contentful-topic";

export interface ContentfulAdapterOptions {
  /** Webhook signing secret. Defaults to env CONTENTFUL_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * The request path Contentful signed — the pathname (plus query, if any) of
   * your webhook endpoint. The signature covers method + path, so this must match
   * the route the request is delivered to.
   */
  path: string;
  /** HTTP method Contentful signed. Defaults to "POST". */
  method?: string;
  /** Reject requests older than this many seconds. Default 30; pass 0 to disable. */
  ttlSeconds?: number;
  /** Clock for the TTL check (ms since epoch). Defaults to Date.now; injectable for tests. */
  now?: () => number;
  /**
   * Map a verified Contentful event to a task dispatch, or null to ignore it.
   * `topic` is the `X-Contentful-Topic` value (e.g. "ContentManagement.Entry.publish").
   */
  onEvent: (ctx: { topic: string; payload: ContentfulPayload }) => WebhookDispatch | null;
}

export interface ContentfulPayload {
  sys?: { id?: string; type?: string; contentType?: { sys?: { id?: string } } };
  fields?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Contentful's canonical request the signature is computed over. */
export interface CanonicalRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

const normalizeKey = (k: string): string => k.toLowerCase().trim();
const sortKeys = (a: string, b: string): number => (a > b ? 1 : -1);

function normalizeHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) out[normalizeKey(k)] = v.trim();
  return out;
}

/** Contentful's URI normalization: escape the query string, then encodeURI the whole. */
function normalizeEncodedURI(uri: string): string {
  const [rawPath, search] = uri.split("?");
  const pathname = rawPath ?? "";
  const escapedSearch = search ? qsEscape(search) : "";
  return encodeURI(escapedSearch ? `${pathname}?${escapedSearch}` : pathname);
}

/**
 * Recompute Contentful's request signature. Mirrors `@contentful/node-apps-toolkit`:
 * HMAC-SHA256 (hex) over `method\npath\nheaders\nbody`, where `headers` is the
 * signed-header set (including the timestamp + signed-headers headers) sorted by
 * key and joined as `key:value` with `;`.
 */
export function computeContentfulSignature(
  secret: string,
  request: CanonicalRequest,
  signedHeaderNames: string[],
): string {
  const normalized = normalizeHeaders(request.headers);
  const picked: Record<string, string> = {};
  for (const name of signedHeaderNames) {
    const key = normalizeKey(name);
    const value = normalized[key];
    if (value !== undefined) picked[key] = value;
  }
  // The signed-headers value is recomputed from the picked keys (sorted).
  picked[SIGNED_HEADERS_HEADER] = Object.keys(picked).sort(sortKeys).join(",");

  const stringifiedHeaders = Object.entries(picked)
    .sort(([a], [b]) => sortKeys(a, b))
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

  const canonical = [
    request.method,
    normalizeEncodedURI(request.path),
    stringifiedHeaders,
    request.body,
  ].join("\n");

  return createHmac("sha256", secret).update(canonical).digest("hex");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Verify a Contentful request signature. `ttlSeconds` rejects stale requests
 * (0 disables). Returns false on any missing/malformed signature material.
 */
export function verifyContentfulRequest(
  secret: string,
  request: CanonicalRequest,
  ttlSeconds = 30,
  now: () => number = Date.now,
): boolean {
  const normalized = normalizeHeaders(request.headers);
  const signature = normalized[SIGNATURE_HEADER];
  const signedHeaders = (normalized[SIGNED_HEADERS_HEADER] ?? "").split(",").filter(Boolean);
  const timestamp = Number.parseInt(normalized[TIMESTAMP_HEADER] ?? "", 10);
  if (!signature || signedHeaders.length === 0 || Number.isNaN(timestamp)) return false;
  if (ttlSeconds !== 0 && now() - timestamp >= ttlSeconds * 1000) return false;

  const computed = computeContentfulSignature(secret, request, signedHeaders);
  return timingSafeEqualStr(signature, computed);
}

/** A Contentful webhook adapter: request-signature-verified, topic-mapped. */
export function contentfulAdapter(options: ContentfulAdapterOptions): WebhookAdapter {
  const method = options.method ?? "POST";
  const ttl = options.ttlSeconds ?? 30;
  const now = options.now ?? Date.now;
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.CONTENTFUL_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyContentfulRequest(
        secret,
        { method, path: options.path, headers: req.headers, body: req.rawBody },
        ttl,
        now,
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as ContentfulPayload;
      const topic = ctx.headers[TOPIC_HEADER] ?? ctx.headers["X-Contentful-Topic"] ?? "";
      return onEvent({ topic, payload });
    },
  };
}
