# ADR-0022: Bounded media handoff

- **Status:** Accepted
- **Date:** 2026-07-13
- **Deciders:** Render Tasks maintainers

## Context

Voice, image, video, browser, and sandbox vendors exchange binary artifacts.
Embedding an unbounded artifact in a workflow argument or result can exceed the
4 MB platform limit. Vendor-specific shapes would also prevent direct
composition between packs. ADR-0020 adds generic bounded text, binary, and
collection helpers to `tasks-core`, but it deliberately does not define media
sources, destinations, or transfer semantics.

## Decision

We add `@render-lab/media-contract`, a registration-free package with no vendor
SDK, credentials, network calls, or `task()` calls. It owns `MediaSource`,
`MediaDestination`, `MediaResult`, media metadata, the 1 MiB inline hard limit,
and media-specific validation. It delegates generic byte-limit checks to
`tasks-core`.

URL sources and signed PUT destinations are the default handoff. Data-URI
sources and base64 results are allowed only when their decoded payload is at
most 1,048,576 bytes. Every transfer also has an explicit byte limit. A task
rejects an oversized source or result with guidance to use an external URL or a
signed PUT destination.

`tasks-core` remains unchanged in this wave. It continues to own transport,
polling, and generic bounded-output mechanism. Vendor packs own SDK adaptation,
content-type mapping, stream handling, retry policy, and vendor DTOs.

We reject putting the media types in `tasks-core` because the 1 MiB limit and
source/destination vocabulary are cross-package media policy, not generic
mechanism. We reject copying the types into each vendor pack because structural
drift would break composition. We reject a generic `tasks-media` capability
pack because this decision adds a contract library, not registered media tasks.

## Consequences

- Media-producing and media-consuming packs share one JSON-safe handoff.
- Consumers add one small first-party dependency.
- Inline media remains deliberately small.
- Vendor adapters still implement transfer details, so the contract package
  does not become an everything-core.
- Adding a new source or destination variant requires an ADR update and
  exhaustive handling in every consumer.

## References

- [ADR-0003](0003-json-serializable-dtos.md)
- [ADR-0014](0014-shared-task-core-mechanism-library.md)
- [ADR-0020](0020-bounded-task-artifact-handoff.md)
- `packages/media-contract/src/index.ts`
