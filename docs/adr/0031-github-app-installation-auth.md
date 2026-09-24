# ADR-0031: `tasks-github` authenticates as a GitHub App installation

- **Status:** Accepted
- **Date:** 2026-09-23
- **Deciders:** @Ho1yShif

## Context

`octokitPort()` built its client from `GITHUB_TOKEN` alone. A GitHub App
installation token expires after one hour, and every task run reads
`GITHUB_TOKEN` from the service environment on its own instance. A pasted
installation token stops working within the hour unless another process
replaces the env var, so teams used personal access tokens instead.

## Decision

`tasks-github` authenticates as a GitHub App installation when any
`GITHUB_APP_*` variable is set. It uses `@octokit/auth-app`, a regular
dependency next to `@octokit/rest`:

```ts
export function octokitOptions(env = process.env): OctokitOptions {
  const app = appAuthFromEnv(env); // throws on a partial config
  if (app) return { authStrategy: createAppAuth, auth: app };
  return { auth: env.GITHUB_TOKEN };
}
```

- The three variables are `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, and
  `GITHUB_APP_INSTALLATION_ID`. If one is set, all three are required.
- App auth wins over `GITHUB_TOKEN`. With neither set, requests go out without
  auth, as before.
- `octokitOptions` runs at the first API call, so a partial config throws in
  the task that needed GitHub, not at import (ADR-0007).
- The installation ID is required. The client doesn't look it up from the repo,
  because tasks take owners and repos in different input shapes, and a lookup
  adds a request and a JWT call to every cold start.
- The private key accepts literal `\n` escapes, because some platforms can't
  store a multi-line value.

`createAppAuth` mints the installation token, caches it for 59 minutes, and
mints a new one when the cached token expires. Octokit calls it before each
request, so nothing outside the package refreshes a token.

## Rejected alternatives

- **A cron job that refreshes `GITHUB_TOKEN` through the Render API.** It needs a
  second service, and runs that start between refreshes get an expired token.
- **A token in the task input.** Task inputs are saved in the run history, so
  the token would be stored there.
- **A separate auth package.** Only `tasks-github` needs this auth.

## Consequences

- `tasks-github` has a new dependency, `@octokit/auth-app`.
- `@octokit/auth-app` retries a request that gets a 401 if the attempt started
  less than 5 seconds after it minted the token, because GitHub needs a moment
  to replicate a new token. It waits 1, 2, and then 3 seconds, so a request that
  keeps failing takes about 6 seconds before it throws. This is a bounded
  exception to ADR-0005. `GITHUB_RETRY` doesn't change, and a 401 outside that
  window or a failed token exchange fails the attempt the same way a bad
  `GITHUB_TOKEN` does.
- The env contract has three new variables. The Python pack must use the same
  variables, precedence, and error message.

## References

- `packages/tasks-github/src/client.ts` (`octokitOptions`, `octokitPort`)
- `packages/tasks-github/test/auth.test.ts`
- [ADR-0005](0005-baked-in-retry-vendor-retries-off.md), [ADR-0007](0007-env-contract-and-fail-fast.md)
