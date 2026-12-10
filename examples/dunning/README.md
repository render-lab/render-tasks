# dunning

A demo Render Workflow that composes two task packages into a payment-recovery (dunning) agent:

```
dunning.runDunning(input)
  └─ stripe.getFailedInvoice      chained run — read the failed invoice
  └─ stripe.dunningStep           chained run — attempt payment, classify outcome
  └─ slack.postMessage            chained run — alert, severity tracks the outcome
```

The whole workflow lives in one small file, [`src/dunning.ts`](src/dunning.ts) — the composition is three `await`s plus result shaping. Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard. `stripe.dunningStep` classifies each turn as `recovered`, `retrying`, or `exhausted`; the Slack alert escalates from an FYI (recovered) to a rotating-light callout (exhausted).

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/dunning/.env.example examples/dunning/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/dunning dev
# in another terminal:
render workflows tasks list --local                                # shows the registered tasks
render workflows start dunning.runDunning --local --input='[{}]'   # config from .env
render workflows start ping --local --input='[]'                   # -> "pong"
```

With no `SLACK_WEBHOOK_URL` set, the alert prints to the dev-server console instead of Slack. Point `DUNNING_INVOICE_ID` at a Stripe **test-mode** invoice.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var                   | Default      | Purpose                                              |
| --------------------- | ------------ | --------------------------------------------------- |
| `STRIPE_API_KEY`      | — (required) | Stripe secret key (use a **test-mode** key).        |
| `DUNNING_INVOICE_ID`  | — (required) | The failed invoice to run a dunning turn against.   |
| `DUNNING_MAX_ATTEMPTS`| `4`          | Attempts before an unpaid invoice is `exhausted`.   |
| `SLACK_WEBHOOK_URL`   | — (optional) | Unset => alert prints to console.                   |
| `SLACK_CHANNEL`       | `#billing`   | Informational label for the alert.                  |

Per-run overrides: `--input='[{"invoiceId":"in_123","maxAttempts":3}]'`.

In production the invoice id comes from a trigger — a Stripe `invoice.payment_failed` webhook dispatching `dunning.runDunning` per failed invoice — rather than from a single `.env` value.

## Testing (two tiers, per ADR-0010)

```bash
pnpm -C examples/dunning test        # Tier 1: composition test with fakes, no network/secrets
pnpm -C examples/dunning test:live   # Tier 2: hits real Stripe (test mode) + Slack; needs RUN_LIVE=1
```

Tier 1 ([`test/dunning.test.ts`](test/dunning.test.ts)) wires `dunningStepImpl` + `postMessageImpl` with fake vendor ports and asserts an exhausted invoice produces an "exhausted" Slack alert. Tier 2 ([`test/dunning.live.test.ts`](test/dunning.live.test.ts)) is guarded by `describe.skipIf(!process.env.RUN_LIVE)` and runs the same impls against a real test-mode invoice.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full deploy + trigger runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/dunning/dist/main.js`; then a separate cron job runs `node examples/dunning/dist/cron-trigger.js` on a schedule (or a webhook trigger dispatches per failed invoice).
