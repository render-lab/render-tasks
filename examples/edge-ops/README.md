# edge-ops

A demo Render Workflow that rolls a release out to the edge — purge the CDN cache, ensure the release's DNS record, stamp a deploy marker into Workers KV (and read it back), then post one digest to Slack — composing two task packages:

```
edge.deploy(input)
  └─ cloudflare.purgeCache      chained run — purge specific URLs, or the whole zone
  └─ cloudflare.listDnsRecords  chained run — read the current records for the hostname
  └─ cloudflare.dnsUpsert       chained run — create-or-update the release's DNS record
  └─ cloudflare.workersKvPut    chained run — stamp a deploy marker into Workers KV
  └─ cloudflare.workersKvGet    chained run — read the marker back (proof it landed)
  └─ slack.postMessage          chained run — post the digest to Slack
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts) — the composition is a purge, a list-then-upsert for DNS, a KV put/get round-trip, and one digest. Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard.

**Reuse, proven.** `@render-lab/tasks-cloudflare` and `@render-lab/tasks-slack` are imported and used here **unchanged** — no Cloudflare or Slack glue lives in this example. That is the point of the stdlib: assemble, don't rewrite.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/edge-ops/.env.example examples/edge-ops/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/edge-ops dev
# in another terminal:
render workflows tasks list --local
render workflows start edge.deploy --local \
  --input='[{"release":"v1.4.2","hostname":"app.acme.com","dnsContent":"acme.onrender.com"}]'
render workflows start ping --local --input='[]'   # -> "pong"
```

With no `SLACK_WEBHOOK_URL`, the Slack digest prints to the dev-server console; the four `CLOUDFLARE_*` vars are required for the purge / DNS / KV steps. The DNS step only runs when a `hostname` (and `dnsContent`) is provided — omit them to purge + record a KV marker only.

## The deploy marker

The KV value written under `deploy:${release}` is a small deterministic JSON marker — `{ release, markedAt }` — and `edge.deploy` reads it straight back to prove the write landed. `markedAt` is accepted as input (defaulting to now) so the task stays deterministic across durable replays rather than baking a fresh `Date.now()` into each attempt.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var                          | Default      | Purpose                                                       |
| ---------------------------- | ------------ | ------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`       | — (required) | Auth for the `cloudflare.*` tasks (read lazily).             |
| `CLOUDFLARE_ZONE_ID`         | — (required) | Zone whose cache/DNS the tasks operate on.                   |
| `CLOUDFLARE_ACCOUNT_ID`      | — (required) | Account that owns the Workers KV namespace.                  |
| `CLOUDFLARE_KV_NAMESPACE_ID` | — (required) | KV namespace the deploy marker is written to.               |
| `SLACK_WEBHOOK_URL`          | — (optional) | Unset => the digest prints to console.                       |
| `EDGE_RELEASE`               | — (required) | Version/tag being released (the KV marker key).              |
| `EDGE_HOSTNAME`              | — (optional) | DNS record name to ensure; omit to skip the DNS step.        |
| `EDGE_DNS_CONTENT`           | — (optional) | Target the record resolves to (required when hostname set).  |
| `EDGE_DNS_TYPE`              | `CNAME`      | DNS record type for the upsert.                              |
| `EDGE_PURGE_URLS`            | purge all    | JSON array of URLs; unset => purge the whole zone.           |
| `SLACK_CHANNEL`              | `#deploys`   | Informational label echoed in the Slack digest.              |

Per-run overrides: `--input='[{"release":"v1.4.2","purgeUrls":["https://app.acme.com/"]}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/edge-ops test        # Tier 1: composition test, fakes, no network
pnpm -C examples/edge-ops test:live   # Tier 2: real Cloudflare + Slack (needs RUN_LIVE=1 + secrets)
```

`test/edge-ops.test.ts` wires the package impls (`purgeCacheImpl` → `listDnsRecordsImpl` → `dnsUpsertImpl` → `workersKvPutImpl` → `workersKvGetImpl` → `postMessageImpl`) with fake ports and asserts the cache purges, the DNS record upserts, the KV marker reads back **verbatim**, and the release reaches the Slack digest. `test/edge-ops.live.test.ts` is skipped unless `RUN_LIVE=1`; it **purges a real cache** and writes a **real KV marker** (and a real DNS record when `EDGE_HOSTNAME` is set) — point it at a scratch zone/account/namespace.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/edge-ops/dist/main.js`.

`edge.deploy` fires **on release**, so its natural trigger is an **on-demand HTTP dispatch** — deploy `node examples/edge-ops/dist/trigger-server.js` (`start:trigger`) as a small Render **web service** (using [`@render-lab/triggers`](../../packages/triggers)), then have your CI/deploy step call it:

```bash
curl -X POST "$TRIGGER_URL/tasks/edge.deploy" \
  -H "Authorization: Bearer $DISPATCH_TOKEN" \
  -H "content-type: application/json" \
  -d '{"release":"v1.4.2","purgeUrls":["https://example.com/app.js"]}'
```

Only dispatch credentials (`WORKFLOW_SLUG`, `RENDER_API_KEY`, `DISPATCH_TOKEN`) live on the trigger service — the Cloudflare/Slack keys stay on the Workflow. A `cron-trigger.js` is also provided for a scheduled/self-contained demo (set `EDGE_RELEASE`).
