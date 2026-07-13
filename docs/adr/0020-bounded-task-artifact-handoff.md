# ADR-0020: Bounded task artifact handoff

- **Status:** Accepted
- **Date:** 2026-07-13
- **Deciders:** Raph

## Context

Agent-execution tasks (E2B, Browserbase) produce open-ended artifacts: command
output, code results, screenshots, downloads, logs, and file contents. Every task
result crosses a workflow boundary with a hard 4 MB argument and result limit. A
task that returns an unbounded string, a raw `Buffer`, or a full-page screenshot
can silently overflow that limit or leak a non-JSON vendor object across a task
boundary (ADR-0003). Each pack re-inventing truncation and size checks invites
inconsistent, easy-to-get-wrong behavior.

## Decision

Add a shared bounded-output contract to `tasks-core`. Generic task artifacts use:

- **Bounded UTF-8 text** with truncation metadata (`BoundedText`): truncation
  happens only on a valid code-point boundary, and the result reports the original
  byte count, returned byte count, maximum, and truncation state.
- **All-or-nothing bounded binary** (`BoundedBinary`): binary content is base64
  and rejected when it exceeds the limit, because a partial screenshot or download
  is misleading rather than merely truncated.
- **Explicit collection limits** (`BoundedCollection`): listings report returned
  count, available count, limit, and truncation state.

Caller-supplied byte limits are validated against absolute ceilings
(`MAX_TEXT_BYTES = 1 MiB`, `MAX_BINARY_BYTES = 2 MiB`). The default total task
result target is at most 1 MiB, leaving headroom below the 4 MB workflow limit.
Generic error messages tell callers to narrow the request or ask for fewer
records. Pack-specific errors can additionally recommend the sandbox filesystem,
Browserbase-managed artifacts, or another vendor-supported external location.

Media-specific URL sources and signed PUT destinations remain outside `tasks-core`
and land in ADR-0021.

## Consequences

- Every pack shares one truncation and size-check implementation, tested once.
- No generic task can return an unbounded or non-JSON artifact across a boundary.
- Large artifacts must be written to an external, vendor-supported sink and
  referenced, rather than inlined into a task result.
- The signed-destination media contract is deferred to ADR-0021.

## References

- ADR-0003: Only JSON-serializable DTOs cross a task boundary
- `packages/tasks-core/src/bounded.ts`
- `docs/superpowers/specs/2026-07-13-vendor-expansion-design.md`
