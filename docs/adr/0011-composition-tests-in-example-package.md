# ADR-0011: Composition tests and their fakes live in the example package that composes them

- **Status:** Accepted
- **Date:** 2026-07-08
- **Deciders:** Raph

## Context

A task package's own tests exercise one task in isolation with a fake port
([ADR-0004](0004-export-wrapped-task-and-raw-impl.md)). But the value of the stdlib is in
*composition*: an example wires several tasks together (`dunningStep` → `postMessage`;
`classify` → `createIssue` → `postMessage`). We want a Tier 1
([ADR-0010](0010-two-tier-testing.md)) test that proves the glue — that the output of one
impl flows correctly into the next — without any network or secret.

The question is *where* that composition test and the fakes it needs should live. Two
options: a shared cross-package test harness (`packages/testkit`) that centralizes fakes
and helpers, or keeping each composition test inside the example package that owns the
composition.

## Decision

**Cross-package composition tests, and the fakes they use, live in the `test/` directory
of the example package that composes those tasks — not in a shared harness.** Each example
imports the raw `*Impl` functions from the task packages it depends on, injects local
fakes at the port boundary, and asserts the wiring end to end (`examples/dunning/test/dunning.test.ts`,
etc.).

**A shared `packages/testkit` is deferred until duplication is real (YAGNI).** We extract
one only when the same fake or helper is copied across multiple examples and the copies
start drifting — not preemptively.

## Consequences

- Each example is self-contained: its composition test reads top-to-bottom next to the
  workflow it verifies, with no indirection into a shared fixture package.
- Some fake-port boilerplate is duplicated across examples. That is accepted cost; it is
  cheaper than a shared abstraction that every example must conform to before the shape has
  settled.
- **When to revisit:** once two or more examples carry near-identical fakes and changing a
  DTO means editing several copies, that duplication is the signal to promote them into a
  `packages/testkit` — and to supersede this ADR.

## References

- [ADR-0010](0010-two-tier-testing.md) — the Tier 1 / Tier 2 split these composition tests
  sit in (Tier 1).
- [ADR-0004](0004-export-wrapped-task-and-raw-impl.md) — the exported `*Impl` + injected
  deps that make composition testing with fakes possible.
- `examples/*/test/*.test.ts` — the composition tests themselves.
