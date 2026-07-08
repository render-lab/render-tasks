# ADR-0010: Two-tier testing — hermetic unit tests by default, opt-in live integration tests

- **Status:** Accepted
- **Date:** 2026-07-08
- **Deciders:** Raph

## Context

The hard rule "tests need no secrets, no network" ([ADR-0007](0007-env-contract-and-fail-fast.md),
`AGENTS.md`) keeps `pnpm -r test` hermetic: any contributor or CI job can run it with
no credentials and no outbound calls. That is the right default — it makes the suite
fast, deterministic, and safe to run on every push.

But a task package is a thin wrapper over a live vendor (Linear, Stripe, Slack, GitHub).
Before a release we want a *smoke check* that the DTO mapping still matches the real API
shape, that auth works, and that a durable poll-with-retry task actually resolves against
a real resource. A hermetic suite cannot prove any of that — it only exercises the fake
we injected. Deleting the hermetic rule to allow those checks would poison every ordinary
`pnpm -r test` run with a secrets-and-network requirement.

These two needs don't conflict if they live in different tiers.

## Decision

**We split tests into two tiers, distinguished by filename and gated separately.**

- **Tier 1 — composition/unit tests (`*.test.ts`).** Run by `vitest run` on every
  `pnpm -r test`. No network, no secrets. Vendor access is faked at the port boundary
  and injected via `deps` ([ADR-0004](0004-export-wrapped-task-and-raw-impl.md)). These
  gate CI and must always pass.

- **Tier 2 — live integration tests (`*.live.test.ts`).** Run only by `test:live`,
  never by `pnpm -r test`. Each suite is wrapped in
  `describe.skipIf(!process.env.RUN_LIVE)(...)` so it is a no-op unless `RUN_LIVE=1` is
  set *and* the real vendor secrets are present. The root script is:

  ```json
  "test:live": "RUN_LIVE=1 pnpm -r --if-present test:live"
  ```

  and each package/example whose live tests exist ships a `test:live` script (also
  `vitest run` — the skip guard, not a separate glob, decides what runs).

The guard is `RUN_LIVE`, not merely "is the secret present," so a developer who happens
to have `STRIPE_API_KEY` exported for other work never accidentally fires live calls
from a plain `pnpm -r test`.

## Consequences

- CI stays hermetic and fast: the default `pnpm -r test` never needs a key or a network,
  exactly as [ADR-0007](0007-env-contract-and-fail-fast.md) requires. Live checks move to
  a separate, opt-in job that supplies `RUN_LIVE=1` and the real secrets.
- The tier of a test is visible in its filename (`*.live.test.ts`), so a reviewer can tell
  at a glance whether a file is allowed to touch the network.
- **Failure mode if broken:** putting a live call in a `*.test.ts` file (or forgetting the
  `skipIf` guard in a `*.live.test.ts` file) makes `pnpm -r test` flaky and secret-dependent,
  defeating the whole split. The guard and the naming convention are load-bearing.

## References

- [ADR-0007](0007-env-contract-and-fail-fast.md) — the hermetic "no secrets, no network"
  rule this tier scheme preserves for Tier 1.
- [ADR-0011](0011-composition-tests-in-example-package.md) — where cross-package composition
  tests and their fakes live.
- Root `package.json` `test:live` script; the `*.live.test.ts` files in `examples/*`.
