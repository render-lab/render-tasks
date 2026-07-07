# Proposal: Render Tasks

The workflow stdlib.

**Status:** ideation draft
**Author:** Raph
**Date:** 2026-07-07

## One-liner

Render Tasks is a stdlib of namespaced, versioned durable tasks that any Render workflow can import and call, plus an agent-driven generator that composes them into new workflows. It turns "write a workflow" into "assemble a workflow". Templates are the on-ramp. Composability is the moat.

## Problem

Workflows (public beta) gives users durable primitives, but every user starts from zero. Common patterns like Stripe dunning, webhook fan-out, data pipeline steps, and LLM agent loops get rebuilt in every repo. There's no way to share a task, no stable names to build against, and no story for "I want this workflow to call that one."

Zapier won with connectors, not templates. Our equivalent isn't a connector catalog. It's composable tasks with stable names.

## The idea, in layers

### Layer 1: Official task packages (DX can ship now)

- Publish npm/PyPI packages exporting decorated tasks with namespaced names: `@render/tasks-stripe`, `@render/tasks-slack`, `render-tasks-etl`.
- Packages, not vendored files: versioning, lockfiles, and typing for free. Vendored files drift.
- Naming convention: `namespace.task_name` (e.g. `stripe.retry_failed_charges`), reserved `render/*` namespace for official tasks.
- User flow: `npm install @render/tasks-stripe`, import, call from their own workflow. Add a new file, call it from another workflow. It's just code.
- Include a `@render/tasks-core` package with an `invokeRemote(serviceId, taskName, args)` helper that wraps the Render API for cross-workflow calls: auth from env, dispatch, poll to completion. Cross-workflow invocation already exists via the API today; this just makes it one line. Enables the target architecture now: many small independent workflow services, each publishing named tasks, calling each other.

### Layer 2: Agent generator

- "Describe your workflow" and the agent composes imports from the task library, plus scaffolds glue code, triggers (webhook/cron), and env var stubs.
- Not a form-based UI configurator. Codegen can't round-trip once the user edits; agents regenerate instead.
- Ship as: prompt pack / agent skill / MCP-friendly template metadata so Claude, Cursor, etc. can compose from the library.

### Layer 3: Cross-service ergonomics (later, not a blocker)

- Cross-workflow invocation already works today via the Render SDK/API. Nothing blocks on the platform team.
- The gap is ergonomics and observability, not capability. Within a service, chaining gives you a typed `await`, durability, and dashboard lineage. Across services you get untyped JSON args, API key management, polling for results, and no chaining visualization (docs call this out explicitly).
- The eventual platform ask: make cross-service calls as good as local chaining. Typed stubs, tracked lineage across services, task discovery.
- `invokeRemote` in Layer 1 papers over this short term and doubles as the demand signal for doing it properly.

## Hard problems (be honest about these)

1. **Versioning under durable execution.** If a shared task changes mid-run, replay breaks. Need pinned task versions per run plus deprecation windows. This kills composable workflow libraries when ignored.
2. **Namespace ownership + supply chain.** Shared tasks run with the user's secrets. Start official-only (`render/*`); community publishing is a later, separate decision.
3. **Missing trigger layer.** Tasks are dispatched via SDK/API. Every composed workflow still needs webhook/cron scaffolding to feel complete. The generator should own this.
4. **Maintenance rot.** SDK is beta and moving. Every package needs CI against SDK releases. Start with 5-10 packages, not 50.

## Worked example: failed Stripe payment, retry, Slack alert

Grounded in the actual SDK (`@renderinc/sdk` ^0.5.0): `task({ name }, fn)`, calling a task function chains a durable run on its own instance, registration is a side effect of import.

### Inside `@render/tasks-stripe`

```ts
import { task } from '@renderinc/sdk/workflows'
import Stripe from 'stripe' // regular dep of the package

const client = () => new Stripe(process.env.STRIPE_SECRET_KEY!)

export const getFailedInvoice = task(
  { name: 'stripe.getFailedInvoice' },
  async function getFailedInvoice(invoiceId: string) {
    const inv = await client().invoices.retrieve(invoiceId, { expand: ['customer'] })
    // return JSON-serializable DTOs, never Stripe objects
    return {
      id: inv.id,
      amountDue: inv.amount_due,
      customerEmail: (inv.customer as Stripe.Customer).email,
      attemptCount: inv.attempt_count,
    }
  }
)

export const retryCharge = task(
  {
    name: 'stripe.retryCharge',
    // vendor-appropriate retry policy ships with the task
    retry: { maxRetries: 5, waitDurationMs: 60_000, backoffScaling: 3 },
  },
  async function retryCharge(invoiceId: string): Promise<{ paid: boolean }> {
    const inv = await client().invoices.pay(invoiceId)
    return { paid: inv.status === 'paid' }
  }
)
```

`@render/tasks-slack` is the same shape: `slack.postMessage(channel, text)` reading `SLACK_BOT_TOKEN` internally.

### The user's workflow, composing them

```ts
// src/dunning.ts
import { task } from '@renderinc/sdk/workflows'
import { getFailedInvoice, retryCharge } from '@render/tasks-stripe'
import { postMessage } from '@render/tasks-slack'

export const handleFailedPayment = task(
  { name: 'dunning.handleFailedPayment' },
  async function handleFailedPayment(invoiceId: string) {
    const invoice = await getFailedInvoice(invoiceId) // chained run, own instance
    const result = await retryCharge(invoice.id)      // durable, retries per its own policy
    await postMessage(
      '#payments',
      result.paid
        ? `Recovered $${invoice.amountDue / 100} from ${invoice.customerEmail}`
        : `Failed after retries: ${invoice.customerEmail}, escalate`
    )
    return result
  }
)
```

`index.ts` is `import './dunning'`. Trigger: a small web service catches the Stripe webhook and dispatches `dunning.handleFailedPayment` via the Render API.

### What the exercise proves

1. **Works today with zero platform changes.** Dot-namespaced names are just strings, unique per workflow service. Layer 1 is "npm install + import".
2. **`@renderinc/sdk` must be a peerDependency** of every task package. Two SDK copies means tasks registering against different runtimes, breaking silently. Vendor SDKs (`stripe`) can be regular deps since they're fully encapsulated inside task functions.
3. **The durability sell writes itself.** Each vendor call is a separate durable run with a retry policy tuned by whoever wrote the package. You can't get that from a plain npm helper library.
4. **Env var names are part of the package contract** (`STRIPE_SECRET_KEY`, `SLACK_BOT_TOKEN`). Needs a documented convention per package.
5. **Granularity caution:** every chained run spins its own instance. Coarse tasks per vendor operation, not micro-tasks.
6. **Cross-workflow calls work but are clunky:** calling a task in a different workflow goes through the API and isn't tracked as chaining in the dashboard. `invokeRemote` (Layer 1) covers it short term; making it first-class is the Layer 3 ask.

## Secrets & env UX

Every pack needs vendor credentials via env vars. This must be as close to zero-friction as possible, and most of it uses platform features that already exist.

1. **Machine-readable env contract per pack.** Each pack ships metadata: var name, purpose, where to get the key (`GITHUB_TOKEN: repo scope, github.com/settings/tokens`), required/optional. Keystone for everything below, and doubles as the agent-discovery metadata (open question resolved: this is where task metadata lives).
2. **Fail fast at registration.** Pack validates its vars at boot and errors with instructions and links. A helpful error at startup beats a 401 buried in a chained run 40 minutes in. This is 90% of perceived ease.
3. **Env groups for shared keys.** One `task-packs` env group, keys set once, linked to every workflow service. Makes the many-small-workflows architecture cost nothing extra per service. Docs pattern, exists today.
4. **Blueprint prompts at deploy.** `render.yaml` `envVars` with `sync: false` makes the dashboard prompt for exactly the needed keys at deploy time. Deploy to Render button flow: click, paste three keys, running. Exists today.
5. **Generator wires it.** Because packs declare contracts, the scaffold/agent emits the `render.yaml` entries and a `.env.example` computed from the imports. User never reads a setup doc.

Endgame (platform product, not POC): dashboard-managed vendor OAuth, where Render holds the Slack/GitHub tokens. That's the actual Zapier connector moat, noted for the Layer 3 conversation.

POC scope: items 1, 2, 5. Items 3 and 4 are documentation patterns.

## Extending and overriding package tasks

Three mechanisms, in order of depth. The package contract that enables them: export the wrapped task AND the raw impl function, plus an eject path.

### 1. Wrap (add logic around)

Composition is the default extension point. The user's own task chains the package task plus their logic:

```ts
import { retryCharge } from '@render/tasks-stripe'

export const retryWithGrace = task(
  { name: 'acme.retryWithGrace' },
  async function retryWithGrace(invoiceId: string) {
    if (await isVIP(invoiceId)) await extendGracePeriod(invoiceId) // plain fn, inline
    const result = await retryCharge(invoiceId)                    // package task, chained run
    await recordOutcome(invoiceId, result)
    return result
  }
)
```

Keeps package upgrades. Covers most cases.

### 2. Reuse the impl (change logic inside)

Packages export the raw function alongside the wrapped task:

```ts
// inside @render/tasks-stripe
async function retryChargeImpl(invoiceId: string) { /* actual logic */ }
export const retryCharge = task({ name: 'stripe.retryCharge', retry: {...} }, retryChargeImpl)
export { retryChargeImpl } // plain function, no task wrapper
```

The user builds their own task around the impl: their name, their retry policy, their modifications. Also solves config overrides (retry, instance type) without factories.

### 3. Eject (own it fully)

The shadcn model: `npx @render/tasks add stripe.retryCharge` copies the source into the repo. User renames it, owns it, loses upgrades. Tasks are small decorated functions, so ejecting is genuinely viable. Also the most agent-friendly path: source in the repo for the agent to modify.

**Hard convention: rename on override.** Registering a user task under a package name (`stripe.retryCharge`) is a collision and would silently change behavior for every caller. Never shadow, always rename.

## Why DX / why now

- **Cuts the barrier to entry for Workflows.** Today, using Workflows means writing everything: SDK setup, vendor auth, retry tuning, serialization. Task packages turn "write a workflow" into "assemble a workflow" (glue code only), and the agent generator takes it to describe, review, deploy. A ladder from code-everything to nearly-zero code, without leaving code. That's the anti-Zapier positioning: no-code ease of entry, full-code ceiling.
- Fits existing motion: deploy templates, Deploy to Render buttons.
- Strong SEO/content surface: each task package = docs page + blog post + example repo.
- Agent-native distribution matches how devs start projects in 2026.
- Cheap to prototype: one package + one generated workflow = demo.

## Open questions (ideation)

- Which 5 task namespaces first? (stripe, slack, github, etl, llm?)
- TS first, or TS+Python from day one?
- ~~Where does task metadata live so agents can discover the library?~~ **Decided:** in each pack's machine-readable manifest (tasks + env contract), see Secrets & env UX.
- Does the reserved `render/*` namespace need platform enforcement, or is convention enough for v1?
- Is there internal appetite on the Workflows team for first-class cross-service chaining (typed stubs, tracked lineage), or is this net-new to them?
- Pricing/packaging implications, if any?

## Next steps

1. Prototype: one task package + agent-generated workflow that composes it. Demo > doc.
2. Sanity-check versioning story with Workflows team.
3. Float Layer 3 as roadmap conversation, using prototype as demand signal.
