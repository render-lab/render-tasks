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

export interface HttpClientOptions {
  /** Base URL (or a lazy builder, e.g. to read an env-configured host at call time). */
  baseUrl: string | (() => string);
  /**
   * Lazy auth-header builder, invoked per call. Read the credential here (never
   * at import) so a missing secret fails close on first use, per ADR-0007.
   */
  auth?: () => Record<string, string>;
  /** Vendor + purpose prefix for error messages, e.g. `"GitLab API"`. */
  label?: string;
  /** Injectable fetch for tests; defaults to the global `fetch`. */
  fetchImpl?: FetchLike;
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
export function createHttpClient(opts: HttpClientOptions): HttpClient {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const resolveBase =
    typeof opts.baseUrl === "function" ? opts.baseUrl : () => opts.baseUrl as string;
  const label = opts.label ?? "HTTP";

  return {
    async call(path, init) {
      const body =
        init?.rawBody !== undefined
          ? init.rawBody
          : init?.body !== undefined
            ? JSON.stringify(init.body)
            : undefined;
      const res = await doFetch(`${resolveBase()}${path}`, {
        method: init?.method ?? "GET",
        headers: {
          "content-type": "application/json",
          ...(opts.auth?.() ?? {}),
          ...(init?.headers ?? {}),
        },
        ...(body !== undefined ? { body } : {}),
      });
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
