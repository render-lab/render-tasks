# @render-lab/tasks-cloudflare

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 7 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/cloudflare/#verification)

**Before running these operations**

- `cloudflare.dnsUpsert`, `cloudflare.deleteDnsRecord`, `cloudflare.deployWorker`, `cloudflare.purgeCache`, `cloudflare.workersKvPut` — DNS and Worker changes can interrupt traffic. Use a test zone and save the current configuration before making changes.
<!-- verification:end -->

Durable Cloudflare tasks for [Render Workflows](https://render.com/docs/workflows).
A **brand** package: the task surface follows Cloudflare's own object model.

## Tasks

| Task | Input | Result |
| --- | --- | --- |
| `cloudflare.purgeCache` | `{ zoneId?, everything?, files? }` | `{ zoneId, purged }` |
| `cloudflare.dnsUpsert` | `{ zoneId?, type, name, content, ttl?, proxied? }` | `{ recordId, name }` |
| `cloudflare.listDnsRecords` | `{ zoneId?, type?, name? }` | `{ id, type, name, content, proxied }[]` |
| `cloudflare.deleteDnsRecord` | `{ zoneId?, recordId }` | `{ id, deleted }` |
| `cloudflare.deployWorker` | `{ accountId?, scriptName, script }` | `{ scriptName, deployed }` |
| `cloudflare.workersKvPut` | `{ accountId?, namespaceId?, key, value }` | `{ key, stored }` |
| `cloudflare.workersKvGet` | `{ accountId?, namespaceId?, key }` | `{ key, value }` |

`dnsUpsert` is idempotent: it finds an existing record by `name`+`type` and
updates it, or creates one if none exists. `zoneId`/`accountId`/`namespaceId`
fall back to the env defaults below when omitted.

`workersKvGet` returns the raw stored value (Workers KV reads are not wrapped in
Cloudflare's `{ success, result }` envelope), or `value: null` when the key does
not exist.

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
| `CLOUDFLARE_ZONE_ID` | for the DNS/cache tasks when `zoneId` is omitted | Default zone. |
| `CLOUDFLARE_ACCOUNT_ID` | for `deployWorker`/`workersKv*` when `accountId` is omitted | Default account. |
| `CLOUDFLARE_KV_NAMESPACE_ID` | for `workersKvPut`/`workersKvGet` when `namespaceId` is omitted | Default Workers KV namespace. |

A missing token (or a `success: false` API response) throws so the durable task
retry fires.
