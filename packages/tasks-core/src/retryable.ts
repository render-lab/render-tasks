/**
 * Whether an HTTP status is worth retrying: rate limits (429) and server errors
 * (5xx) are transient; other 4xx are the caller's fault and won't improve on a
 * retry. Unifies the previously divergent checks in `http.request` (`>= 500`
 * only) and `scrape.fetch` (`429 || >= 500`) into one shared rule.
 *
 * The fetch-backed clients that always throw on non-2xx (via
 * {@link throwIfNotOk}) don't need this — it's for the escape-hatch packages
 * (`tasks-http`, `tasks-scrape`) that return 4xx to the caller but must still
 * throw on transient failures so the durable retry fires.
 */
export function isRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}
