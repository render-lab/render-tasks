# ADR-0031: Cap request bodies with app-level middleware in the dispatch server

- **Status:** Accepted
- **Date:** 2026-09-17
- **Deciders:** Render Tasks maintainers

## Context

`createDispatchServer` returns a Hono app rather than a running server, so a consumer
can mount its own routes on it. That is the supported way to handle an inbound request
that cannot be a `WebhookAdapter` — Slack posts interactivity as form-encoded with the
JSON in a `payload` field, and the adapter path parses JSON before `map` ever sees it.

The body cap only covered the two routes the factory registered. It lived in a
module-local helper, `readBodyLimited`, called at the top of each handler. A route the
consumer mounted got no cap, and the helper was not exported, so a consumer could not
reuse the mechanism either. The read that matters is the unauthenticated one: a webhook
handler must buffer raw bytes before `adapter.verify` can tell a real sender from a
stranger, so whoever controls the request controls the allocation.

`readBodyLimited` never trusted `content-length`. It streamed, counted, and cancelled
the reader on overflow.

## Decision

Register the cap as app-level middleware inside the factory, before any route:

```ts
app.use("*", bodyLimit({
  maxSize: maxBodyBytes,
  onError: (c) => c.json({ error: "payload too large" }, 413),
}));
```

Hono applies `app.use` middleware to routes registered after it, so one registration
covers the factory's own routes, anything the consumer mounts on the returned app, and
paths with no route. Handlers call `c.req.text()` directly; `readBodyLimited` is deleted
rather than exported, because two mechanisms for one bound is worse than one. Export
`DEFAULT_MAX_BODY_BYTES` so a consumer choosing its own cap can align with this one.

A consumer tightens the cap per route by adding its own `bodyLimit` to that route. The
app-level cap still applies to everything they forget.

## Consequences

An oversized POST to a path with no route now answers 413 instead of 404, because the
body is refused before routing. This is the intended behavior and is covered by a test.

`hono/body-limit` is a weaker check than the helper it replaces: it streams and counts a
chunked or unlabelled body, but trusts the declared length when `content-length` is
present. Understating that header does not get a large body through
behind `@hono/node-server`, because Node holds a non-chunked request to its declared
length and answers 400 when more bytes arrive. A future contributor serving this app on
a runtime whose parser does not enforce that framing has to re-check this, and anyone
tempted to reintroduce a hand-rolled counter should read this paragraph first.

`createDispatchServer` now rejects a `maxBodyBytes` that is not a nonnegative integer.
`NaN` is the case that matters: every comparison against it is false, so `bodyLimit`
would pass each request through and the cap would be silently off. Python's
`DispatchServer` raises on a negative value only, and rejecting non-integers here is a
deliberate difference rather than drift.

Rejected: exporting `readBodyLimited` so consumers could call it themselves. It leaves
the default unsafe and makes every consumer remember to opt in, which is the failure
this ADR removes.

## References

- `packages/triggers/src/server.ts` — the middleware and the comment recording the above
- [ADR-0009](0009-trigger-layer.md) — why the factory returns an app instead of serving it
- [ADR-0017](0017-vendor-packs-own-webhook-adapters.md) — the `WebhookAdapter` path this
  cap sits in front of
