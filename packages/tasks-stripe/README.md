# @render-lab/tasks-stripe

Durable Stripe tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getFailedInvoice,
  retryCharge,
  dunningStep,
  refund,
} from "@render-lab/tasks-stripe";
```

| Task                     | Input                                                  | Output                                                                    |
| ------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------- |
| `stripe.getFailedInvoice` | `{ invoiceId }`                                        | `InvoiceDTO`                                                              |
| `stripe.retryCharge`      | `{ invoiceId }`                                        | `{ invoiceId, status, paid, attemptCount }`                              |
| `stripe.dunningStep`      | `{ invoiceId, maxAttempts? }`                          | `{ invoiceId, outcome, attemptCount, amountDue, currency, hostedInvoiceUrl? }` |
| `stripe.refund`           | `{ chargeId?, paymentIntentId?, amount?, reason? }`   | `{ refundId, status, amount, currency }`                                 |

`getFailedInvoice` is a plain reader. `retryCharge` and `refund` are **pure writers** — dry-run behavior belongs in the caller, not the task, so they never silently no-op on other consumers.

`dunningStep` runs one turn of a dunning cycle: it reads the invoice, attempts payment, and classifies the `outcome` as one of `"recovered"` (paid), `"exhausted"` (still unpaid at `maxAttempts`, default 4), or `"retrying"` (unpaid with attempts remaining). The workflow schedules the gap between steps.

## Install

```bash
pnpm add @render-lab/tasks-stripe @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `stripe` is a regular dependency encapsulated inside the tasks.

## Environment contract

| Variable         | Required | Purpose                                                          |
| ---------------- | -------- | --------------------------------------------------------------- |
| `STRIPE_API_KEY` | yes      | Stripe secret key. Read **lazily** at first API call, never at import. |

Vendor network retries are disabled (`maxNetworkRetries: 0`) so the durable task retry (`STRIPE_RETRY`) is the single source of truth — every attempt is one observable run (ADR-0005).

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `StripePort` interface, so they unit-test without touching the network:

```ts
import { dunningStepImpl, type StripePort } from "@render-lab/tasks-stripe";

const stripe: StripePort = {
  getInvoice: async () => ({ /* InvoiceDTO */ }),
  payInvoice: async () => ({ /* InvoiceDTO */ }),
  createRefund: async () => ({ /* RefundResult */ }),
};
await dunningStepImpl({ invoiceId: "in_1" }, { stripe });
```

Run the tests with `pnpm -C packages/tasks-stripe test`.
