# ADR-0035: Require Node.js 22.19 or later

- **Status:** Accepted
- **Date:** 2026-12-16
- **Supersedes:** [ADR-0021](0021-node-22-12-baseline.md)

## Context

The security updates bring in E2B 2.68 and Undici 8. Both require Node.js
22.19 or later. Loading the locked HTTP client fails on Node 22.12 and
succeeds on 22.19. The website can still build on 22.12, so building the
site alone misses the runtime incompatibility.

## Decision

Use Node.js 22.19.0 as the minimum for development, builds, tests and
workflow runtimes. Keep Node 24 as the default in `.node-version` and
the npm publishing workflow. Test both versions in CI.

## Consequences

Users on earlier Node 22 releases need a patch upgrade. A single supported
minimum lets workflow authors combine packs without checking a different
runtime requirement for each pack. The Node 24 check keeps its existing
name so branch protection continues to apply.
