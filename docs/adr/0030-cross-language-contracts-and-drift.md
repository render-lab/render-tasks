# ADR-0030: Shared behavior fixtures and recorded Python baselines

- **Status:** Accepted
- **Date:** 2026-09-07
- **Deciders:** Repository maintainer, through the cross-language synchronization plan

## Context

The Python port covers the current task catalog, but its frozen TypeScript fixtures
cannot detect later changes by themselves. Both repositories are internal and CI
has no cross-repository credential. Package versions also advance independently.

## Decision

Keep language implementations independent. Review shared behavior through JSON
fixtures owned in the TypeScript repository's `contracts/` directory, starting
with Slack. Python keeps an exact copy, records its SHA-256 and checked TypeScript
commit per package in `parity.json`, and runs the same cases in its normal CI.
Both runners check requests, JSON results, errors, retries, and task coverage.
HTTP error diagnostics may use language-specific wording; shared cases assert the
operation, status, and response detail. Domain error messages remain exact where
specified. Fixture changes require review rather than automatic acceptance.

TypeScript CI reports source, test, shared-dependency, and contract changes against
a checked-in snapshot of Python's per-package baselines. It compares committed
revisions and fails if a reference is missing. A local sync command imports the
committed Python manifest only after verifying shared fixture bytes against the
claimed TypeScript revision. The original global `sourceCommit` stays the legacy
fixture baseline; per-package `typescriptCommit` records subsequent checks.

## Consequences

CI reports drift without copying credentials, executing the sister repo, or
blocking every TypeScript change on a Python release. The snapshot must be refreshed
after a reviewed port; reports explicitly identify the Python commit they know.
Shared-fixture tests gate their own repository, while drift is a review signal.
Feature PRs link work in both languages or explain why the other is unaffected.
Cross-repo notifications and release-driven website refreshes remain later work.
