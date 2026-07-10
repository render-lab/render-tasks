# ADR-0015: Render primitives are first-party packs

- **Status:** Accepted
- **Date:** 2026-07-09
- **Deciders:** Raph

## Context

[ADR-0013](0013-vendor-first-package-shape.md) makes vendor packs the default and keeps a
**closed** list of capability exceptions — which included `tasks-keyvalue` and (as
"brand-ish") a generic `tasks-postgres` on node-postgres. [`catalog.md`](../../catalog.md)
carried these as commodity packs with Render KV / Render Postgres named only as example
providers.

But Render's own primitives are not just "another Redis" or "a Postgres you configure." This
whole repo is **Render Tasks**, running on **Render Workflows**. A pack that targets a Render
primitive is:

1. **First-party** — Render is the platform, so it is co-marketable/co-maintainable in the
   strongest sense (it is us), exactly the property ADR-0013 optimizes vendor packs for.
2. **Zero-config over the private network** — Render injects `DATABASE_URL` / `REDIS_URL`;
   the pack owns that wiring, so a workflow talks to its own KV/PG with no driver setup. A
   generic capability interface throws that ergonomics away.
3. **Backed by a control-plane with no commodity equivalent** — deploys, scaling,
   provisioning, private services. There is no "swap the provider" here at all.

Treating these as generic capabilities (swap the driver) is the wrong default for the
platform the product runs on.

## Decision

**Render's primitives are first-party packs, not generic capabilities.** They use the
reserved `render/*` first-party namespace ([ADR-0002](0002-namespaced-task-names.md)) and read
their Render-injected connection lazily at first use ([ADR-0007](0007-env-contract-and-fail-fast.md)).

- **`tasks-render-postgres`** (data-plane, `pg` driver): `postgres.query/execute/upsert/transaction/
  batchInsert/migrate/snapshotToStorage` against the workflow's Render Postgres.
- **`tasks-render-kv`** (data-plane, `ioredis` driver): `kv.get/set/incr/expire/delete/lock` against
  Render Key Value; `kv.lock` is the headline workflow idempotency primitive.
- **`tasks-render`** (control-plane, Render API): scoped to the **async, durability-benefiting
  verbs** — `render.triggerDeploy` + `render.awaitDeploy` (a `pollGate`, like `mergeWhenGreen`),
  `render.scaleService`, `render.suspend/resumeService`, `render.provisionPostgres/KeyValue`,
  `render.createPrivateService` (the "pserv" ask), and a minimal `render.getService`. It is
  **not** a mirror of the Render API — read-only browsing and config CRUD stay with the
  Dashboard, CLI, Blueprints, and the Render MCP.

This **supersedes** the generic `tasks-postgres` and `tasks-keyvalue` entries (ADR-0013 /
catalog.md): for the Render-native case those are `tasks-render-postgres` / `tasks-render-kv`. It narrows
ADR-0013's closed capability list accordingly. `tasks-storage` stays a capability (there is no
first-party Render object store to name; blob is S3/R2/GCS).

### Rejected alternatives

- **Keep them as generic capabilities** (`tasks-postgres` brand-ish, `tasks-keyvalue` cap)
  with Render as one driver. Rejected: it buries the first-party/private-network advantage and
  frames the platform we run on as one interchangeable backend among many.
- **A full Render control-plane API pack.** Rejected: read-only/CRUD API surface has no
  durability payoff and duplicates the MCP/CLI/Dashboard; only the async orchestration verbs
  earn a durable task.
- **A dedicated `tasks-render-pserv` pack.** Rejected: a private service is reached over plain
  private-network HTTP (no special pack) — the only pack-worthy verb is *provisioning* one,
  which belongs in the `tasks-render` control-plane pack.

## Consequences

- **Provider-agnostic facade later, if ever.** Per ADR-0013's "facade only on real
  swap-demand" clause, a generic `tasks-postgres`/`tasks-keyvalue` over multiple hosts is
  added only if that demand actually appears — never speculatively.
- **Clear no-duplication line:** `tasks-render-kv` (workflow state on the platform) vs. Cloudflare
  Workers KV (edge state, in `tasks-cloudflare`); `tasks-render-postgres` also hosts pgvector
  vectors (managed vectors → `tasks-pinecone`).
- **Namespace/naming:** first-party packs keep the uniform `tasks-` prefix and mark the
  product with a `render-` segment (`tasks-render-postgres`, `tasks-render-kv`, `tasks-render`) —
  the stand-in, under the placeholder `@render-lab` scope, for the real-world `@render/tasks-*`
  where the scope carries first-party. Task namespaces stay short and per-product (`postgres`,
  `kv`, `render`); two Render packs can't share one namespace without colliding.
- A future contributor must keep the `tasks-render` control-plane pack to durable orchestration
  verbs; if a full-API-mirror urge appears, point it at the Render MCP instead.

## References

- [ADR-0013](0013-vendor-first-package-shape.md) — vendor-first; this narrows its capability list.
- [ADR-0002](0002-namespaced-task-names.md) — `render/*` reserved for first-party.
- [ADR-0007](0007-env-contract-and-fail-fast.md) — lazy credential/connection reads.
- [`catalog.md`](../../catalog.md), [`docs/task-surface-roadmap.md`](../task-surface-roadmap.md) — updated to match.
