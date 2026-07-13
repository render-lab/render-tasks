# ADR-0021: Require Node.js 22.12 or Later

- **Status:** Accepted
- **Date:** 2026-07-13
- **Deciders:** Raph
- **Supersedes:** ADR-0019

## Context

The Render Tasks website uses Astro 7, which requires Node.js 22.12 or later.
Node.js 20 reached end of life in April 2026. Keeping a separate runtime for the
website would make installs and CI harder to reproduce across the monorepo.

## Decision

Require Node.js 22.12 or later for development, builds, tests, workflow
runtimes, and the website. Keep one repository-wide baseline:

```json
{ "engines": { "node": ">=22.12.0" } }
```

Keep `.node-version` at `22.12.0` so contributors can reproduce the minimum
supported environment.

## Consequences

- Contributors and deployed services need Node.js 22.12 or later.
- The website can use current Astro and Starlight releases.
- The repository remains on one runtime baseline.
- CI must test the minimum version before the repository raises it again.

## References

- `docs/superpowers/specs/2026-07-13-website-design.md`
- `package.json`
- `.node-version`
