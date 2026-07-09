# ADR-0014: Shared `tasks-core` mechanism library

- **Status:** Accepted
- **Date:** 2026-07-09
- **Deciders:** Render Tasks maintainers

## Context

The repo grew to ~24 packages, and a duplication survey found the same boilerplate
copy-pasted across most of them:

- **HTTP `fetch` plumbing** — 15 raw-fetch clients each hand-roll an identical
  `FetchLike` type, a lazy-token closure, a `baseUrl()` builder, and a private
  `call(path, init)` that sets `content-type`, `JSON.stringify`s the body, and
  throws on `!res.ok`. ~30–50 near-identical lines per client.
- **Non-2xx throw / retryable status** — the same `res.text().catch(() => "")`
  throw block appears ~15 times; and the two places that branch on status disagree
  (`http.request` retries `>= 500`, `scrape.fetch` retries `429 || >= 500`).
- **Poll-by-throwing** — six tasks (`http.poll`, `email.awaitReply`,
  `slack.awaitReaction`, `discord.awaitButton`, and the `github`/`gitlab`
  `mergeWhenGreen` gates) each re-implement "throw so the durable retry re-runs the
  task until a condition holds," because SDK 0.6.0 has no native sleep/await.

Two other areas look similar but are **not** true duplication: the 23 per-vendor
`retry.ts` policies share a 3-field shape but their *constants* are deliberate
per-vendor tuning (ADR-0005), and the `toX(raw)` DTO mappers share a naming
convention but have entirely vendor-specific bodies (ADR-0003). The question was
whether to extract a shared core at all, and if so, where to draw its boundary.

## Decision

We add **`@render-lab/tasks-core`**, a small shared library of *mechanism*, and draw
the line at mechanism vs. policy/content:

**In core** (generic, identical everywhere):
- `createHttpClient({ baseUrl, auth, label, fetchImpl })` → `call(path, init)`, plus
  the canonical `FetchLike`/`throwIfNotOk` and `isRetryable(status)`. `call` takes a
  per-request `rawBody` (send a pre-serialized multipart/form body verbatim) and
  `responseType: "text" | "json"` — two generic HTTP concerns (not vendor quirks) that
  let non-JSON endpoints (gdrive multipart upload + text export, slack form upload/webhook)
  use the same client.
- `pollUntil(fn, message)` (presence poll) and `pollGate({ state, onDone, waitMessage,
  failMessage })` (tri-state gate that keeps the "fail → alert a human, don't silently
  retry" distinction a boolean poll would lose).
- `awaitRetry({ everyMs, forMs })` — builds a fixed-interval `Retry` from a cadence.

**Out of core** (deliberately per-package): the per-vendor general retry constants
(ADR-0005) and the `toX(raw)` DTO mappers (ADR-0003).

`tasks-core` **defines no tasks and never calls `task()`**, so it has no shared-registry
concern (ADR-0001) — it imports only the `Retry` *type* from the SDK, which stays an
exact-pinned **peer** dependency. Consuming packages add it as a **regular**
`workspace:*` dependency (not a peer): it is first-party, tiny, and vendor-free, so an
eject naturally pulls it in. It is a client/utility package — an exception to the
task-package contract, like `triggers` (ADR-0009).

### Rejected alternatives

- **No core (status quo).** Leaves the largest, riskiest duplication (the poll-by-
  throwing idiom and 15 fetch clients) copy-pasted and free to drift — the http/scrape
  429 inconsistency and the github/gitlab merge-gate cadence inconsistency are evidence
  it already has.
- **An everything-core** that also centralizes the retry constants and DTO mapping.
  Rejected: it would violate ADR-0005 (retry tuning is each package's single source of
  truth) and couple every vendor's field mapping to one package for zero shared body
  (ADR-0003).
- **Wrapping an HTTP library** (`got`/`ky`/`axios`/`wretch`) instead of `fetch`. Rejected:
  the library's headline feature — retry/backoff/timeout — is exactly what ADR-0005 says
  must be OFF (the durable task retry is the single source of truth), so we'd import it to
  disable it; it becomes a transitive runtime dep of every task package, against the
  thin/ejectable goal (ADR-0008); and it hides the injectable `FetchLike` seam that keeps
  tests hermetic. Node 18+ global `fetch` (undici) already gives pooling/keep-alive/
  redirects. The one thing worth adding — a per-request timeout — is a few lines with
  `AbortSignal.timeout`, no dependency.

The migration then swept the remaining packages: the clean single-endpoint JSON clients
(sentry, figma, gcal, gmail, jira, shopify, intercom, cloudflare, gdrive, pagerduty) onto
`createHttpClient`; the awaiters/gates (email, slack, github) onto `pollUntil`/`pollGate`/
`awaitRetry`; and `scrape` onto `isRetryable`. Where a package's tests pin an exact non-2xx
error string (email, slack), it uses `throwIfNotOk(res, label)` rather than the client, so
the message stays byte-identical. `http` stays on its own fetch (escape hatch that returns
the full `Response`, including 4xx).

## Consequences

- **Easier:** one place for the fetch/poll mechanism; new raw-fetch packs drop ~30–50
  lines of boilerplate; the 429/5xx rule and poll cadences are defined once. The
  SDK-backed packs (github, linear, stripe, notion, hubspot) consume only the poll
  helpers, not `createHttpClient`.
- **Harder:** a shared dependency to version-track, and a bump to `tasks-core` touches
  every consumer. Mitigated by keeping it tiny, pure, and vendor-dependency-free.
- **To honor this:** keep `tasks-core` free of vendor SDKs, credentials, network calls,
  and any `task()` registration. If a would-be addition is per-vendor tuning or DTO
  mapping, it belongs in the package, not here. If `tasks-core` ever needs to register a
  task, that is a different decision requiring a new ADR (it would reintroduce the
  ADR-0001 registry concern).

## References

- Consumes only `import type { Retry }` from `@renderinc/sdk/workflows`.
- First consumers: `packages/tasks-gitlab` (raw-fetch client + `pollGate`) and
  `packages/tasks-discord` (`createHttpClient` + `pollUntil` + `awaitRetry`).
- Relates to [ADR-0001](0001-sdk-peer-dependency-shared-registry.md),
  [ADR-0003](0003-json-serializable-dtos.md),
  [ADR-0005](0005-baked-in-retry-vendor-retries-off.md), and
  [ADR-0009](0009-trigger-layer.md).
