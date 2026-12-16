# @render-lab/tasks-render-kv

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 9/9 operations passed live checks, 9 on Render. Latest 2026-12-14. Results may predate this release.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/render-kv/#verification)

**Before running these operations**

- `kv.delete`, `kv.expire`, `kv.incr`, `kv.listPush`, `kv.set`, `kv.unlock` — Changes can remove data or affect running jobs. Use a test key prefix and check the key and lock owner before retrying.
<!-- verification:end -->

Durable [Render Key Value](https://render.com/docs/key-value) tasks for
[Render Workflows](https://render.com/docs/workflows). A **first-party** pack
([ADR-0015](../../docs/adr/0015-render-first-party-primitive-packs.md)): it owns the
zero-config private-network connection to your Render Key Value (Valkey/Redis-compatible)
instance, rather than being one driver behind a generic capability.

```ts
import { lock, unlock, incr } from "@render-lab/tasks-render-kv";
```

| Task           | Input                              | Output                |
| -------------- | ---------------------------------- | --------------------- |
| `kv.get`       | `{ key }`                          | `{ value \| null }`   |
| `kv.set`       | `{ key, value, ttlSeconds? }`      | `{ ok }`              |
| `kv.incr`      | `{ key, by? }`                     | `{ value }`           |
| `kv.expire`    | `{ key, ttlSeconds }`              | `{ applied }`         |
| `kv.delete`    | `{ keys }`                         | `{ deleted }`         |
| `kv.lock`      | `{ key, token, ttlSeconds }`       | `{ acquired }`        |
| `kv.unlock`    | `{ key, token }`                   | `{ released }`        |
| `kv.listPush`  | `{ key, values, ttlSeconds? }`     | `{ length }`          |
| `kv.listRange` | `{ key, start?, stop? }`           | `{ values }`          |

### Distributed lock — the headline workflow primitive

`kv.lock` does `SET key token NX EX ttl`: it acquires only if the key is unset and
auto-expires after `ttlSeconds`, so a crashed holder never deadlocks. `kv.unlock` is a
compare-and-delete against the same `token` (one Lua step), so a holder whose TTL already
lapsed can't delete a lock someone else has since re-acquired. Use a unique token per holder
for a dedupe / idempotency guard around a run.

## Install

```bash
pnpm add @render-lab/tasks-render-kv @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The `ioredis` driver is a regular dependency,
encapsulated inside the default port.

## Environment contract

| Variable    | Required | Purpose |
| ----------- | -------- | ------- |
| `REDIS_URL` | yes (at first use) | Connection string. Render injects it for a linked Key Value instance, reachable over the private network. Read lazily on the first call. |

## Durability notes

The durable retry re-runs the **whole** task. `set` / `expire` / `delete` / `lock` are
idempotent; **`incr` is not** — a retry after a crash mid-increment can double-count. Where
exactness matters, `set` an absolute value or guard the run with a `lock`.

## Extending & testing

Every task exports its raw `*Impl`, which depends on a `KvPort`. Tests inject a fake port —
no server, no network:

```ts
import { lockImpl } from "@render-lab/tasks-render-kv";

await lockImpl(
  { key: "job:1", token: "t1", ttlSeconds: 30 },
  { kv: { setNx: async () => true } as any },
);
```

Run the tests with `pnpm -C packages/tasks-render-kv test`.
