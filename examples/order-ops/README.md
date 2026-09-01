# order-ops

A demo Render Workflow that composes three task packages into an order
fulfillment agent:

```
orderOps.run(input)
  └─ shopify.getOrder             chained run — load the order + line items
  └─ shopify.fulfillOrder         chained run — create the fulfillment
  └─ Promise.all(shopify.updateInventory)   parallel fan-out — one run per line item
  └─ email.send                   chained run — receipt to the customer
  └─ slack.postMessage            chained run — ops notification
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts) —
the composition is a handful of `await`s. Every `ctx.run` on a package task is a
durable run on its own instance with that package's retry policy, visible in the
dashboard.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/order-ops/.env.example examples/order-ops/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/order-ops dev
# in another terminal:
render workflows tasks list --local                                # shows all tasks
render workflows start orderOps.run --local --input='[{"orderId":"450789469"}]'
render workflows start ping --local --input='[]'                   # -> "pong"
```

With no `RESEND_API_KEY` and no `SLACK_WEBHOOK_URL`, the receipt and the ops
notification print to the dev-server console instead of being delivered — so the
workflow runs end to end with only the Shopify credentials set.

## Configuration

Config resolves per-run overrides → environment → defaults. See
[`.env.example`](.env.example) for the full env contract; the key ones:

| Var                   | Default        | Purpose                                             |
| --------------------- | -------------- | --------------------------------------------------- |
| `SHOPIFY_STORE`       | — (required)   | Store domain, e.g. `acme.myshopify.com`.            |
| `SHOPIFY_ACCESS_TOKEN`| — (required)   | Admin API token (`X-Shopify-Access-Token`).         |
| `SHOPIFY_LOCATION_ID` | — (required)   | Inventory location to decrement stock at.           |
| `ORDER_FROM_EMAIL`    | — (required)   | Verified sender for the receipt email.              |
| `ORDER_ID`            | — (required)   | Order to process (or pass `{ orderId }` per run).   |
| `RESEND_API_KEY`      | — (console)    | Set to deliver the receipt; unset prints to console.|
| `SLACK_WEBHOOK_URL`   | — (console)    | Set to deliver the ops note; unset prints to console.|
| `SLACK_CHANNEL`       | `#ops`         | Informational label for the ops notification.       |

## Tests

Two tiers, per [ADR-0010](../../docs/adr/0010-two-tier-tests.md):

```bash
pnpm -C examples/order-ops test        # Tier 1 — hermetic composition test (fakes at the port boundary)
RUN_LIVE=1 pnpm -C examples/order-ops test:live   # Tier 2 — hits real Shopify / Resend / Slack
```

The Tier 1 test wires the raw `*Impl`s with faked ports and asserts the
composition: the order is fulfilled, inventory is decremented per line item, a
receipt reaches the customer's email, and Slack gets the order name — no network
or secrets. Tier 2 is skipped unless `RUN_LIVE` is set.
