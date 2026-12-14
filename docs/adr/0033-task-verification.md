# ADR-0033: Record verification per task and language

- **Status:** Accepted
- **Date:** 2026-12-13

## Context

The two SDKs register the same task names. A passing run in one language
cannot establish that the other adapter reached the vendor. A hosted flow
can also complete with simulated responses.

## Decision

Keep dated, task-level evidence with each implementation. Distinguish real
service checks, real checks on Render, and hosted fixtures. Count unique task
names per language. The website imports Python evidence alongside the existing
commit-pinned package snapshot and builds offline.

## Consequences

The catalog can show partial coverage without inferring results from package
versions or unit tests. Contributors must record the exercised operations and
refresh the snapshot after Python changes. See the [verification tracker](../verification-tracker.md).
