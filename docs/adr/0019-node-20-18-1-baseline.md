# ADR-0019: Require Node.js 20.18.1 or later

- **Status:** Superseded by ADR-0021
- **Date:** 2026-07-13
- **Deciders:** Raph

## Context

The Wave 2 E2B pack uses the current E2B JavaScript SDK. Its dependency graph requires
Node.js 20.18.1 or later. The repository currently declares Node.js 18 or later.
Pinning an obsolete E2B release or rebuilding its protocols would increase maintenance
cost and leave the agent-execution pack on an unsupported path.

## Decision

Require Node.js 20.18.1 or later for development, builds, tests, and workflow runtime.
Declare the minimum in the root package:

```json
{ "engines": { "node": ">=20.18.1" } }
```

Keep `.node-version` at `20.18.1` so contributors can reproduce the minimum supported
environment. Dependencies can still be tested on newer supported Node.js releases.

## Consequences

- Contributors and deployed workflow services must use Node.js 20.18.1 or later.
- Current E2B packages can be used without protocol forks or obsolete pins.
- CI must test at least the minimum version before the repository raises it again.
- Packages remain aligned on one repository-wide runtime baseline.

## References

- `docs/superpowers/specs/2026-07-13-vendor-expansion-design.md`
- `package.json`
- `.node-version`
- `packages/tasks-e2b/package.json`
