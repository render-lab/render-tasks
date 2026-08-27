import { isRetryable } from "./retryable.js";

/**
 * Minimal `fetch` shape the task packages depend on (JSON responses only).
 *
 * This is the single canonical definition — task packages import it from here
 * rather than re-declaring the same type in every client. `init` and its fields
 * are optional so both GET-heavy clients and always-POST clients satisfy it.
 */
export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
  /**
   * Response headers, if the fetch implementation exposes them. Optional so the
   * many fakes in tests need not provide it; the real `fetch` Response always
   * does. Read here to honor a `Retry-After` on a rate-limited response.
   */
  headers?: { get(name: string): string | null };
}>;

/**
 * Throw a clear error on a non-2xx response so the durable task retry fires
 * (ADR-0005). `label` is the vendor + path context, e.g. `"GitLab API /projects"`.
 * The body is best-effort — a failed `text()` read must not mask the status.
 */
export async function throwIfNotOk(
  res: { ok: boolean; status: number; text(): Promise<string> },
  label: string,
): Promise<void> {
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`${label} failed: ${res.status} ${detail}`.trim());
  }
}

/** Init for a single {@link HttpClient.call}. */
export interface CallInit {
  method?: string;
  /** Serialized as JSON when present; omitted entirely when `undefined`. */
  body?: unknown;
  /**
   * A pre-serialized body sent verbatim (multipart, form-urlencoded, …). Set the
   * matching `content-type` via `headers`. Takes precedence over `body`; use one
   * or the other.
   */
  rawBody?: string;
  /** Per-call headers, merged over the client's default + auth headers. */
  headers?: Record<string, string>;
  /** How to parse the response body. Defaults to `"json"`; use `"text"` for non-JSON APIs. */
  responseType?: "json" | "text";
}

/**
 * Bounded in-process backoff for transient responses (429 / 5xx, per
 * {@link isRetryable}). This is an **opt-in, bounded** exception to ADR-0005's
 * "durable task retry is the single source of truth": a rate-limited control
 * plane (e.g. the Render API) rate-limits a *whole workspace*, so a durable
 * re-dispatch that re-fires the same doomed request every 15s sustains the limit
 * rather than clearing it. Absorbing a short burst in-process — honoring the
 * server's `Retry-After`, else exponential backoff with jitter, capped at a
 * small number of attempts — lets the window recover before the durable retry
 * layer ever sees the failure. It is bounded (`maxRetries`) so it can never
 * become an unbounded hidden loop; the durable policy still owns the long tail.
 * Left unset, the client makes exactly one attempt (the prior behavior).
 */
export interface HttpRetryOptions {
  /** Max in-process retries after the first attempt (total attempts = maxRetries + 1). */
  maxRetries: number;
  /** Base delay for exponential backoff; the ceiling is `baseDelayMs * 2^attempt`. */
  baseDelayMs: number;
  /** Upper bound on the exponential ceiling before jitter. Defaults to 30s. */
  maxDelayMs?: number;
  /** Injectable sleep for tests; defaults to a real `setTimeout` delay. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable jitter source in [0, 1); defaults to `Math.random`. */
  random?: () => number;
}

export interface HttpClientOptions {
  /** Base URL (or a lazy builder, e.g. to read an env-configured host at call time). */
  baseUrl: string | (() => string);
  /**
   * Lazy auth-header builder, invoked per call. Read the credential here (never
   * at import) so a missing secret fails close on first use, per ADR-0007.
   *
   * May return a promise, which is what lets a port mint a short-lived token
   * (an OAuth refresh exchange, say) instead of only reading one from the
   * environment. A synchronous builder still satisfies this.
   */
  auth?: () =>
    | Record<string, string>
    | Promise<Record<string, string>>;
  /** Vendor + purpose prefix for error messages, e.g. `"GitLab API"`. */
  label?: string;
  /** Injectable fetch for tests; defaults to the global `fetch`. */
  fetchImpl?: FetchLike;
  /**
   * Opt-in bounded backoff for transient (429/5xx) responses. Omit for the
   * default single-attempt behavior. See {@link HttpRetryOptions}.
   */
  retry?: HttpRetryOptions;
}

export interface HttpClient {
  /** Make an authenticated JSON request; returns the parsed body, throws on non-2xx. */
  call(path: string, init?: CallInit): Promise<any>;
}

/**
 * Build a `fetch`-backed JSON REST client shared by the raw-fetch task packages.
 *
 * Collapses the boilerplate each client used to hand-roll: the `fetch` fallback,
 * the lazy-auth closure, `content-type: application/json`, `JSON.stringify` of
 * the body, and the `!res.ok` throw. Callers layer their port methods (paths +
 * DTO mapping) on top; per-vendor retry policy stays in each package (ADR-0005).
 */
/** Default sleep: a real timer. */
const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const DEFAULT_MAX_DELAY_MS = 30_000;

/**
 * Parse a `Retry-After` header value to milliseconds. The header is either a
 * non-negative integer count of seconds or an HTTP-date. Returns `null` when the
 * value is absent or unparseable, so the caller falls back to computed backoff.
 */
function parseRetryAfterMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    // Clamp to zero — a past date means "retry now", never a negative delay.
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

export function createHttpClient(opts: HttpClientOptions): HttpClient {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const resolveBase =
    typeof opts.baseUrl === "function" ? opts.baseUrl : () => opts.baseUrl as string;
  const label = opts.label ?? "HTTP";
  const retry = opts.retry;
  const sleep = retry?.sleep ?? realSleep;
  const random = retry?.random ?? Math.random;
  const maxDelayMs = retry?.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;

  /**
   * Delay before the next retry: the server's `Retry-After` if present, else
   * full-jitter exponential backoff (`random() * min(maxDelay, base*2^attempt)`).
   */
  const backoffMs = (attempt: number, res: { headers?: { get(name: string): string | null } }): number => {
    const retryAfter = parseRetryAfterMs(res.headers?.get?.("retry-after"));
    if (retryAfter !== null) return retryAfter;
    const ceiling = Math.min(maxDelayMs, retry!.baseDelayMs * 2 ** attempt);
    return random() * ceiling;
  };

  return {
    async call(path, init) {
      const body =
        init?.rawBody !== undefined
          ? init.rawBody
          : init?.body !== undefined
            ? JSON.stringify(init.body)
            : undefined;
      const url = `${resolveBase()}${path}`;
      // Awaited before the headers are assembled, so an auth builder is free to
      // be asynchronous.
      const authHeaders = (await opts.auth?.()) ?? {};
      const request = {
        method: init?.method ?? "GET",
        headers: {
          "content-type": "application/json",
          ...authHeaders,
          ...(init?.headers ?? {}),
        },
        ...(body !== undefined ? { body } : {}),
      };

      const maxRetries = retry?.maxRetries ?? 0;
      let res = await doFetch(url, request);
      // Absorb a short burst of transient (429/5xx) responses in-process before
      // handing the failure to the durable retry layer (see HttpRetryOptions).
      for (let attempt = 0; attempt < maxRetries && !res.ok && isRetryable(res.status); attempt++) {
        const delay = backoffMs(attempt, res);
        // A Retry-After longer than the in-process budget (maxDelayMs) means the
        // window won't recover soon — e.g. Render's 20-creates/hour limit returns
        // Retry-After ~827s. Sleeping it here would block the whole task silently
        // for minutes. Stop absorbing and let the failure propagate so the durable
        // layer can re-dispatch later without holding the process. (Exponential
        // backoff is always <= maxDelayMs, so only a long Retry-After trips this.)
        if (delay > maxDelayMs) break;
        await sleep(delay);
        res = await doFetch(url, request);
      }

      await throwIfNotOk(res, `${label} ${path}`);
      if ((init?.responseType ?? "json") === "text") {
        return res.text();
      }
      try {
        return await res.json();
      } catch {
        // Empty body (e.g. a 204 from DELETE) — json() throws "Unexpected end of
        // JSON input"; there is nothing to parse, so yield undefined.
        return undefined;
      }
    },
  };
}
