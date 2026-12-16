# @render-lab/tasks-stripe

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/stripe/#verification)

**Before running these operations**

- `stripe.retryCharge`, `stripe.dunningStep`, `stripe.createPaymentIntent`, `stripe.createCheckoutSession` — These operations can initiate a payment or retry a charge. Use Stripe test mode and test customers. Check the payment status before retrying.
- `stripe.refund`, `stripe.cancelSubscription` — Refunds move money and cancellation can end customer access. Check the account, amount and target ID in Stripe test mode first.
- `stripe.createInvoice` — With autoAdvance enabled, Stripe can finalize an invoice and attempt collection. Use a test customer in Stripe test mode and set autoAdvance to false.
- `stripe.createCustomer` — Use Stripe test mode and synthetic contact details. Check for an existing customer before retrying.
<!-- verification:end -->

Durable Stripe tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getFailedInvoice,
  retryCharge,
  dunningStep,
  refund,
  verifyWebhook,
  getCustomer,
  createCustomer,
  listSubscriptions,
  cancelSubscription,
  createInvoice,
  createPaymentIntent,
  createCheckoutSession,
} from "@render-lab/tasks-stripe";
```

| Task                          | Input                                                  | Output                                                                    |
| ----------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------- |
| `stripe.verifyWebhook`        | `{ payload, signature, secret? }`                      | `{ id, type, verified, data }`                                            |
| `stripe.getFailedInvoice`     | `{ invoiceId }`                                        | `InvoiceDTO`                                                              |
| `stripe.retryCharge`          | `{ invoiceId }`                                        | `{ invoiceId, status, paid, attemptCount }`                              |
| `stripe.dunningStep`          | `{ invoiceId, maxAttempts? }`                          | `{ invoiceId, outcome, attemptCount, amountDue, currency, hostedInvoiceUrl? }` |
| `stripe.refund`               | `{ chargeId?, paymentIntentId?, amount?, reason? }`   | `{ refundId, status, amount, currency }`                                 |
| `stripe.getCustomer`          | `{ customerId }`                                       | `{ id, email, name, metadata }`                                          |
| `stripe.createCustomer`       | `{ email, name?, metadata? }`                          | `{ id, email, name, metadata }`                                          |
| `stripe.listSubscriptions`    | `{ customerId, status? }`                              | `Array<{ id, status, customerId, currentPeriodEnd, items[] }>`          |
| `stripe.cancelSubscription`   | `{ subscriptionId, atPeriodEnd? }`                    | `SubscriptionDTO`                                                        |
| `stripe.createInvoice`        | `{ customerId, autoAdvance? }`                         | `InvoiceDTO`                                                             |
| `stripe.createPaymentIntent`  | `{ amount, currency, customerId?, metadata? }`         | `{ id, clientSecret, status, amount, currency }`                        |
| `stripe.createCheckoutSession`| `{ lineItems, successUrl, cancelUrl, mode? }`          | `{ id, url }`                                                            |

`verifyWebhook` is the **front door**: it verifies the `Stripe-Signature` HMAC against the raw request body (signature crypto, not a network call) and returns the event, throwing a clear error on a bad signature. Pass the body exactly as received — do not parse it before verifying.

`getFailedInvoice`, `getCustomer`, and `listSubscriptions` are plain readers. `retryCharge`, `refund`, `createCustomer`, `cancelSubscription`, `createInvoice`, `createPaymentIntent`, and `createCheckoutSession` are **pure writers** — dry-run behavior belongs in the caller, not the task, so they never silently no-op on other consumers.

`dunningStep` runs one turn of a dunning cycle: it reads the invoice, attempts payment, and classifies the `outcome` as one of `"recovered"` (paid), `"exhausted"` (still unpaid at `maxAttempts`, default 4), or `"retrying"` (unpaid with attempts remaining). The workflow schedules the gap between steps.

## Webhook adapter

`verifyWebhook` (above) is the Workflow-side task. For a **trigger web service** that receives Stripe events and dispatches Workflow runs, use the registration-free `@render-lab/tasks-stripe/webhooks` subpath instead — it verifies the signature and maps verified events to task runs:

```ts
import { stripeAdapter } from "@render-lab/tasks-stripe/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer({
  webhooks: {
    stripe: stripeAdapter({
      onEvent: ({ type, payload }) => {
        if (type !== "payment_intent.succeeded") return null;
        const id = (payload.data?.object as { id?: string } | undefined)?.id;
        if (typeof id !== "string") return null;
        return { task: "billing.fulfill", args: [{ paymentIntent: id }] };
      },
    }),
  },
});
```

`verifyStripeSignature(secret, rawBody, signatureHeader)` is also exported for direct use. The `/webhooks` subpath does not import the package root, register `stripe.*` tasks, initialize the Stripe SDK, or read credentials at import time (the secret is read inside `verify()`). Keep provider event mapping in the trigger service because task names are workflow-specific.

## Install

```bash
pnpm add @render-lab/tasks-stripe @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `stripe` is a regular dependency encapsulated inside the tasks.
If you use the webhook adapter in a trigger web service, also install `@render-lab/triggers`.

## Environment contract

| Variable                | Required | Purpose                                                          |
| ----------------------- | -------- | --------------------------------------------------------------- |
| `STRIPE_API_KEY`        | yes      | Stripe secret key. Read **lazily** at first API call, never at import. |
| `STRIPE_WEBHOOK_SECRET` | for `verifyWebhook` and the webhook adapter | Webhook signing secret (`whsec_…`). Default for `verifyWebhook` and `@render-lab/tasks-stripe/webhooks` when no `secret` is passed; read **lazily** (inside `verify()` for the adapter). |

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
