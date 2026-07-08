# @render-lab/tasks-cloudflare

Durable Cloudflare tasks for [Render Workflows](https://render.com/docs/workflows).
A **brand** package: the task surface follows Cloudflare's own object model.

## Tasks

| Task | Input | Result |
| --- | --- | --- |
| `cloudflare.purgeCache` | `{ zoneId?, everything?, files? }` | `{ zoneId, purged }` |
| `cloudflare.dnsUpsert` | `{ zoneId?, type, name, content, ttl?, proxied? }` | `{ recordId, name }` |
| `cloudflare.deployWorker` | `{ accountId?, scriptName, script }` | `{ scriptName, deployed }` |

`dnsUpsert` is idempotent: it finds an existing record by `name`+`type` and
updates it, or creates one if none exists. `zoneId`/`accountId` fall back to the
env defaults below when omitted.

Every task exports both the wrapped task and a raw `*Impl` (deps-injectable) per
[ADR-0004](../../docs/adr/0004-export-wrapped-task-and-raw-impl.md). Retries are
baked in (`CLOUDFLARE_RETRY`); the Cloudflare API's own retries are not used
([ADR-0005](../../docs/adr/0005-baked-in-retry-vendor-retries-off.md)).

## Env contract

Read lazily at first use, never at import
([ADR-0007](../../docs/adr/0007-env-contract-and-fail-fast.md)):

| Variable | Required | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | yes | Bearer token for the Cloudflare API. |
| `CLOUDFLARE_ZONE_ID` | for `purgeCache`/`dnsUpsert` when `zoneId` is omitted | Default zone. |
| `CLOUDFLARE_ACCOUNT_ID` | for `deployWorker` when `accountId` is omitted | Default account. |

A missing token (or a `success: false` API response) throws so the durable task
retry fires.
