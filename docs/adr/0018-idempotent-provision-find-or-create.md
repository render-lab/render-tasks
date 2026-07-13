# ADR-0018: Provision tasks are idempotent by name (find-or-create), then poll

- **Status:** Accepted
- **Date:** 2026-07-12
- **Deciders:** Raph

## Context

[ADR-0015](0015-render-first-party-primitive-packs.md) scopes the `tasks-render`
control-plane pack to the async orchestration verbs, including
`render.provisionPostgres` / `render.provisionKeyValue` / `render.createPrivateService`,
each described as "create a resource **+ wait ready**."

Every durable "wait" in this repo is expressed with the poll-by-throwing primitive
([`tasks-core`](0014-shared-task-core-mechanism-library.md)): the task runs a check,
`throw`s if the condition is not met, and a fixed-interval durable retry **re-runs the
whole task** until it is (ADR-0005 makes the durable retry the single source of truth).
The read-only awaiters (`awaitDeploy`, `mergeWhenGreen`, `slack.awaitReaction`) are safe to
re-run because they only read.

A provision task is different: it has a **side-effecting create** *and* a wait. A naive
"create, then throw until ready" re-runs the create on every poll — so a resource that
takes minutes to become `available` would spawn a new Postgres/Key Value/service on each
retry. There is no native sleep/await in SDK 0.6.0 to separate the create from the wait
within one attempt.

## Decision

**The create step of a provision task is idempotent by `name`: find-or-create, then poll.**
The port looks the resource up by exact name first and creates only when absent; the impl
polls by calling that same idempotent `ensure*` on each attempt.

```ts
// port: create only if a same-named resource doesn't already exist
async ensurePostgres(input) {
  const existing = await findByName("/postgres", "postgres", input.name);
  return existing ? toDTO(existing) : toDTO(await create(input));
}

// impl: the durable poll re-runs this whole function; ensure* stays a no-op create
await pollGate({
  state: async () => classifyResource((latest = await deps.render.ensurePostgres(input)).status),
  onDone: async () => undefined,
  waitMessage: `Postgres "${input.name}" still provisioning (${latest?.status})`,
  failMessage: `Postgres "${input.name}" provisioning failed (${latest?.status})`,
});
```

A re-run finds the in-flight resource and keeps waiting instead of provisioning a
duplicate. This is the same find-then-create shape already used by `cloudflare.dnsUpsert`;
here it is load-bearing for **durability**, not just convenience. `render.triggerDeploy`
stays deliberately outside this pattern — it is a separate, non-idempotent fire task, with
the read-only `render.awaitDeploy` doing the waiting.

### Rejected alternatives

- **Create-then-throw-to-wait (no find-or-create).** Simplest to write; provisions a
  duplicate resource on every poll attempt. Rejected — it is a correctness bug, not a
  style choice.
- **Split into `provisionX` (create-only) + `awaitXReady` (poll-only).** Matches the
  trigger/await split and keeps each task single-purpose. Rejected for the data primitives:
  ADR-0015 specifies a single "create + wait ready" verb, and a create-only task that
  returns before the resource is usable is a footgun for the ephemeral-env use case it
  exists for. (The trigger/await split is still right for *deploys*, where the fire is
  intentionally cheap and repeatable.)
- **A caller-supplied idempotency key / token.** More general than name-matching, but
  Render's create endpoints have no idempotency-key header, and a stable per-environment
  `name` is the natural key callers already have.

## Consequences

- Callers must use **stable, unique names per environment** (e.g. `orders-db-pr-42`). Two
  concurrent provisions of the *same* name converge on one resource — usually what you
  want for an ephemeral env — but a name collision across unrelated workflows would attach
  to the wrong resource. Documented in the pack README.
- Find-by-name adds one list call per poll attempt; acceptable at the ~15s provision
  cadence.
- A future contributor adding any "create + wait" task (in `tasks-render` or elsewhere)
  must keep the create idempotent, or split create from wait — never create-then-throw.
- `render.triggerDeploy` remains the documented exception: not idempotent, paired with a
  separate awaiter.

## References

- [ADR-0015](0015-render-first-party-primitive-packs.md) — scopes these provision verbs.
- [ADR-0005](0005-baked-in-retry-vendor-retries-off.md) — durable retry re-runs the task.
- [ADR-0014](0014-shared-task-core-mechanism-library.md) — the `pollGate` primitive.
- `packages/tasks-render/src/{client,provisionPostgres,provisionKeyValue,createPrivateService}.ts`.
