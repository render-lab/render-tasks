# Proposal: Render Tasks

The workflow stdlib.

**Status:** ideation draft
**Author:** Raph
**Date:** 2026-07-07

## One-liner

Render Tasks is a stdlib for Render Workflows: ready-made, versioned tasks with stable names that any workflow can import and call, plus an agent generator that composes them into new workflows. The pitch in one sentence: you assemble a workflow instead of writing one. Templates get people in the door, and the value compounds as tasks build on each other.

## Problem

Workflows (public beta) gives users durable primitives, but every user starts from zero. Common patterns like Stripe dunning, webhook fan-out, data pipeline steps, and LLM agent loops get rebuilt in every repo. There's no way to share a task, no stable names to build against, and no story for "I want this workflow to call that one."

Zapier's real asset is its connector catalog, thousands of integrations with managed auth. Its templates only work because those connectors exist underneath. We're not going to rebuild that catalog, and we don't have to: the role a connector plays for Zapier, a reusable named building block for a vendor, is played in our world by a task with a stable name. The difference is that our building blocks are code the user owns and can extend.

## The idea, in layers

### Layer 1: Official task packs (DX can ship now)

- Publish npm/PyPI packages exporting decorated tasks with namespaced names: `@render/tasks-stripe`, `@render/tasks-slack`, `render-tasks-etl`.
- Packages rather than vendored files, because packages come with versioning, lockfiles, and types, and vendored copies drift out of date.
- Naming convention: `namespace.task_name` (e.g. `stripe.retry_failed_charges`), with the `render/*` namespace reserved for official tasks.
- The user flow is `npm install @render/tasks-stripe`, import, call from their own workflow. Adding a new file and calling it from another workflow works the same way, since there's no new concept beyond plain code.
- Include a `@render/tasks-core` package with an `invokeRemote(serviceId, taskName, args)` helper that wraps the Render API for cross-workflow calls: auth from env, dispatch, poll to completion. Cross-workflow invocation already exists via the API today; this makes it one line. It enables the target architecture now: many small independent workflow services, each publishing named tasks, calling each other.

### Layer 2: Agent generator

- The user describes their workflow and the agent composes imports from the task library, then scaffolds the glue code, triggers (webhook/cron), and env var stubs.
- Not a form-based UI configurator. Codegen can't round-trip once the user edits the output, so regeneration by an agent is the better model.
- Ship as a prompt pack, agent skill, and MCP-friendly metadata so Claude, Cursor, and similar tools can compose from the library.

### Layer 3: Cross-service ergonomics (later, not a blocker)

- Cross-workflow invocation already works today via the Render SDK/API, so nothing here blocks on the platform team.
- The gap is ergonomics and observability rather than capability. Within a service, chaining gives you a typed `await`, durability, and dashboard lineage. Across services you get untyped JSON args, API key management, polling for results, and no chaining visualization (the docs call this out explicitly).
- The eventual platform ask is to make cross-service calls as good as local chaining: typed stubs, tracked lineage across services, task discovery.
- `invokeRemote` in Layer 1 papers over this in the short term and doubles as the demand signal for doing it properly.

## Hard problems

Being honest about where this gets difficult:

1. Versioning under durable execution. If a shared task changes while runs are in flight, replay breaks. We need pinned task versions per run plus deprecation windows. Ignoring this is what kills composable workflow libraries.
2. Namespace ownership and supply chain. Shared tasks run with the user's secrets, so we start official-only (`render/*`) and treat community publishing as a later, separate decision.
3. The missing trigger layer. Tasks are dispatched via SDK/API, so every composed workflow still needs webhook/cron scaffolding to feel complete. The generator should own this.
4. Maintenance rot. The SDK is beta and moving, and every pack needs CI against SDK releases. Start with 5-10 packs, not 50.

## Worked example: failed Stripe payment, retry, Slack alert

Grounded in the actual SDK (`@renderinc/sdk` ^0.5.0): `task({ name }, fn)`, calling a task function chains a durable run on its own instance, and registration is a side effect of import.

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

`index.ts` is `import './dunning'`. For the trigger, a small web service catches the Stripe webhook and dispatches `dunning.handleFailedPayment` via the Render API.

### What the exercise proves

1. This works today with zero platform changes. Dot-namespaced names are just strings, unique per workflow service, so Layer 1 amounts to "npm install + import".
2. `@renderinc/sdk` has to be a peerDependency of every task pack. Two SDK copies means tasks registering against different runtimes, and that breaks silently. Vendor SDKs like `stripe` can stay regular deps since they're fully encapsulated inside task functions.
3. This is also the selling point: each vendor call is a separate durable run with a retry policy tuned by whoever wrote the pack, which a plain npm helper library can't offer.
4. Env var names are part of the pack contract (`STRIPE_SECRET_KEY`, `SLACK_BOT_TOKEN`) and need a documented convention per pack.
5. On granularity: every chained run spins up its own instance, so packs should expose coarse tasks per vendor operation rather than micro-tasks.
6. Cross-workflow calls work but are clunky. Calling a task in a different workflow goes through the API and isn't tracked as chaining in the dashboard. `invokeRemote` (Layer 1) covers it short term, and making it first-class is the Layer 3 ask.

## Secrets & env UX

Every pack needs vendor credentials via env vars. This has to be as close to zero-friction as possible, and most of it can be built on platform features that already exist.

1. A machine-readable env contract per pack. Each pack ships metadata: var name, purpose, where to get the key (`GITHUB_TOKEN: repo scope, github.com/settings/tokens`), required or optional. Everything below builds on this, and it doubles as the agent-discovery metadata (which resolves an open question: this is where task metadata lives).
2. Fail fast at registration. The pack validates its vars at boot and errors with instructions and links. A helpful error at startup beats a 401 buried in a chained run 40 minutes in, and a good boot error is most of what makes setup feel easy.
3. Env groups for shared keys. One `task-packs` env group, keys set once, linked to every workflow service, so the many-small-workflows architecture costs nothing extra per service. This is a docs pattern using an existing feature.
4. Blueprint prompts at deploy. `render.yaml` `envVars` with `sync: false` makes the dashboard prompt for exactly the needed keys at deploy time, so the Deploy to Render button flow becomes click, paste three keys, running. Also an existing feature.
5. The generator wires it all. Because packs declare contracts, the scaffold/agent emits the `render.yaml` entries and a `.env.example` computed from the imports, and the user never has to read a setup doc.

The endgame (a platform product, not the POC) is dashboard-managed vendor OAuth, where Render holds the Slack/GitHub tokens. That would be the real equivalent of Zapier's connector moat, noted here for the Layer 3 conversation.

POC scope: items 1, 2, 5. Items 3 and 4 are documentation patterns.

## Extending and overriding pack tasks

Three mechanisms, in order of depth. The pack contract that enables them: export the wrapped task and the raw impl function, plus an eject path.

### 1. Wrap (add logic around)

Composition is the default extension point. The user's own task chains the pack task plus their logic:

```ts
import { retryCharge } from '@render/tasks-stripe'

export const retryWithGrace = task(
  { name: 'acme.retryWithGrace' },
  async function retryWithGrace(invoiceId: string) {
    if (await isVIP(invoiceId)) await extendGracePeriod(invoiceId) // plain fn, inline
    const result = await retryCharge(invoiceId)                    // pack task, chained run
    await recordOutcome(invoiceId, result)
    return result
  }
)
```

This keeps pack upgrades intact and covers most cases.

### 2. Reuse the impl (change logic inside)

Packs export the raw function alongside the wrapped task:

```ts
// inside @render/tasks-stripe
async function retryChargeImpl(invoiceId: string) { /* actual logic */ }
export const retryCharge = task({ name: 'stripe.retryCharge', retry: {...} }, retryChargeImpl)
export { retryChargeImpl } // plain function, no task wrapper
```

The user builds their own task around the impl with their name, their retry policy, and their modifications. This also solves config overrides (retry, instance type) without needing factories.

### 3. Eject (own it fully)

The shadcn model: `npx @render/tasks add stripe.retryCharge` copies the source into the repo. The user renames it, owns it, and loses upgrades. Since tasks are small decorated functions, ejecting is realistic here in a way it wouldn't be for a large SDK. It's also the most agent-friendly path, because the source sits in the repo for the agent to modify.

One hard convention: rename on override. Registering a user task under a pack name like `stripe.retryCharge` is a collision, and even if it worked it would silently change behavior for every caller. Overrides always get a new name.

## Why DX / why now

- It cuts the barrier to entry for Workflows. Today, using Workflows means writing everything yourself: SDK setup, vendor auth, retry tuning, serialization. Task packs reduce that to glue code, and the agent generator reduces it further to describe, review, deploy. Users move down that ladder without ever leaving code, which is how we position against Zapier: as easy to start as no-code, without the ceiling.
- It fits the motion we already run: deploy templates and Deploy to Render buttons.
- Each task pack gives us a docs page, a blog post, and an example repo, which is a lot of content surface.
- Agent-native distribution matches how devs start projects in 2026.
- It's cheap to validate. One pack plus one generated workflow is enough for a demo.

## Open questions (ideation)

- Which 5 task namespaces first? (stripe, slack, github, etl, llm?)
- TS first, or TS+Python from day one?
- ~~Where does task metadata live so agents can discover the library?~~ Decided: in each pack's machine-readable manifest (tasks + env contract), see Secrets & env UX.
- Does the reserved `render/*` namespace need platform enforcement, or is convention enough for v1?
- Is there internal appetite on the Workflows team for first-class cross-service chaining (typed stubs, tracked lineage), or is this net-new to them?
- Pricing/packaging implications, if any?

## Next steps

1. Build the POC: one task pack plus an agent-generated workflow that composes it. A working demo will convince people faster than this doc.
2. Sanity-check the versioning story with the Workflows team.
3. Float Layer 3 as a roadmap conversation, using the POC as the demand signal.
