# AGENTS.md

Guidance for coding agents working in this repository. Humans: this doubles as a
contributor quickstart. The **why** behind these rules lives in [`docs/adr/`](docs/adr/);
this file is the **what** and **how**.

## What this repo is

**Render Tasks** — the workflow stdlib. Namespaced, versioned durable tasks that any
[Render Workflow](https://render.com/docs/workflows) can import and call, turning
"write a workflow" into "assemble a workflow".

> ⚠️ **Experimental.** This repo is a proof of concept for the idea in
> [`proposal.md`](proposal.md): official task packages you install, import, and compose instead
> of writing every integration by hand. The scope is deliberately narrow: TypeScript only,
> single-service ([ADR-0008](docs/adr/0008-poc-scope-task-packs-only.md)). Packages are
> published for testing, so names and shapes can change in any release.

## Repo map

51 packages under `packages/` (47 task packs plus four registration-free ones), grouped by
the repo's own taxonomy ([ADR-0013](docs/adr/0013-vendor-first-package-shape.md)). The generated
website catalog is the complete, current task list; the
[task-surface roadmap](docs/task-surface-roadmap.md) carries the argument for what each pack
should cover. Neither list belongs here.

```
render-tasks/
  packages/
    # Mechanism & contracts — no tasks, imported by the packs (see note below)
    tasks-core/        # shared HTTP client, poll-by-throwing helpers, isRetryable
    media-contract/    # @render-lab/media-contract — MediaSource/Destination/Result shapes
    triggers/          # HTTP/webhook dispatch server + cron helper

    # Capability packs — swappable drivers behind one surface (closed list, ADR-0013)
    tasks-llm/  tasks-scrape/  tasks-http/  tasks-agent/

    # First-party Render packs (ADR-0015)
    tasks-render-postgres/  tasks-render-kv/  tasks-render/

    # Vendor (brand) packs — one pack per product (40 of them), e.g.
    tasks-github/  tasks-slack/  tasks-notion/  tasks-stripe/  tasks-hubspot/
    tasks-salesforce/  tasks-linear/  tasks-twilio/  tasks-shopify/  …
  examples/            # 21 end-to-end workflow demos composing the packs,
                       # e.g. issue-triage, deep-research, incident-response, dunning
  website/             # Astro + Starlight project site and generated task reference
  docs/adr/            # architecture decision records — the "why"
```

Each package is a pnpm workspace with the same shape: `src/` (one task per file),
`test/`, a `README.md`, a `package.json`, and a `tsconfig.json`. **`tasks-core`,
`media-contract`, `test-utils`, and `triggers` are the exceptions** — registration-free
client, contract, and utility packages that define no tasks, so the task-package rules
below don't apply to them. `triggers` dispatches to workflows via the Render SDK
([ADR-0009](docs/adr/0009-trigger-layer.md)); `tasks-core` is shared mechanism (HTTP client,
poll-by-throwing helpers, `isRetryable`) that task packages import as a regular dep — it
never calls `task()` and holds no vendor deps, retry tuning, or DTO mapping
([ADR-0014](docs/adr/0014-shared-task-core-mechanism-library.md)); `media-contract` carries
the shared media handoff shapes ([ADR-0022](docs/adr/0022-bounded-media-handoff.md)).

## Commands

```bash
pnpm install          # Node.js 22.19 or later and pnpm 10
pnpm -r build         # build every package (tsc)
pnpm -r test          # Tier 1: hermetic unit/composition tests — no secrets, no network
pnpm test:live        # Tier 2: opt-in live integration tests — needs RUN_LIVE=1 + real secrets
pnpm -r typecheck     # type-check without emitting
pnpm website:dev      # run the local Astro site
pnpm website:build    # regenerate the catalog and build static assets
pnpm website:test     # run unit, link, accessibility, and responsive checks

# Local dev against the Render dev task server (Render CLI 2.43.0):
render workflows dev -- pnpm -C examples/issue-triage dev
render workflows tasks list --local                                # list registered tasks
render workflows start triage.runTriage --local --input='[{}]'     # run the demo
```

Run `pnpm -r build` before `render workflows dev` — the example imports the built packages.

Every package is published to npm under `@render-lab/*` at `0.x`, so setup instructions can
say `pnpm add @render-lab/tasks-<vendor> @renderinc/sdk` (any 1.x). Releases go through npm
Trusted Publishing from GitHub Actions — see [Publishing Packages](docs/publishing-packages.md).

## The package contract (hard rules)

When adding or changing a task or package, follow these. They are not stylistic
preferences; violating them breaks durability, registration, or upgrades.

1. **`@renderinc/sdk` is a peer dependency with the range `^1.0.0`**, plus a
   devDependency on the latest 1.x for building and testing. Never add it as a regular
   dependency, and never pin the peer exactly. A second physical copy means tasks
   register against a different `TaskRegistry` and silently fail; an exact peer pin
   makes the pack uninstallable next to any other 1.x. Vendor SDKs (`@anthropic-ai/sdk`,
   `@octokit/rest`, …) are regular deps, fully encapsulated inside task functions.
   ([ADR-0001](docs/adr/0001-sdk-peer-dependency-shared-registry.md),
   [ADR-0031](docs/adr/0031-sdk-peer-range.md))

2. **Task names are namespaced** as `namespace.taskName` (`llm.classify`,
   `github.listNewIssues`). One namespace per package. Names are global strings within
   a workflow service. ([ADR-0002](docs/adr/0002-namespaced-task-names.md))

3. **Only JSON-serializable DTOs cross a task boundary** — in and out. Never return a
   vendor SDK object (a `Stripe.Invoice`, an Octokit response). Map it to a plain object
   in the impl. ([ADR-0003](docs/adr/0003-json-serializable-dtos.md))

4. **Export both the wrapped task and the raw `*Impl`** for every operation:
   ```ts
   export async function classifyImpl(ctx: TaskContext, input, deps = defaultDeps) { /* logic */ }
   export const classify = task({ name: "llm.classify", retry: LLM_RETRY }, classifyImpl);
   ```
   Every task function takes the run's `TaskContext` first. Leaf tasks can ignore it.
   Orchestrators such as `render.provisionService` use `ctx.run` to dispatch child tasks.
   A parent task retry can dispatch a completed child again. See [ADR-0032](docs/adr/0032-orchestrator-retries.md).
   ([ADR-0029](docs/adr/0029-sdk-1.0-task-context.md))
   The impl takes injected deps (default to real ones) so callers can wrap it, re-register
   it under their own name/retry, or unit-test it with a fake.
   ([ADR-0004](docs/adr/0004-export-wrapped-task-and-raw-impl.md))

5. **Every task ships a vendor-appropriate retry policy; vendor SDK retries are off.**
   The durable task retry is the single source of truth so every attempt is one
   observable run. Keep the policy in the package's `retry.ts`.
   ([ADR-0005](docs/adr/0005-baked-in-retry-vendor-retries-off.md))

6. **Each package documents its env contract** (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`,
   `SLACK_WEBHOOK_URL`, …) in its README, and the example's `.env.example` derives from it.
   Credentials are read **lazily at first use, never at import** — pulling in a package for
   one task must not require another task's secret. So a missing var fails close to the task
   that needs it: `tasks-llm` errors (via the SDK) on the first `chat` call, `tasks-github`
   reads unauthenticated (a token is only needed for writes / higher limits), and
   `tasks-slack` degrades to console when its webhook is unset.
   ([ADR-0007](docs/adr/0007-env-contract-and-fail-fast.md))

7. **LLM tasks are provider-agnostic**: the provider is chosen by a model-prefixed
   string (`anthropic/…`, `openai/…`), resolved by a thin in-package adapter. Do not
   reach for a provider SDK directly in a task signature.
   ([ADR-0006](docs/adr/0006-provider-agnostic-llm-contract.md))

8. **Media crosses task boundaries through `@render-lab/media-contract`.** Use its
   `MediaSource`, `MediaDestination`, and `MediaResult` shapes — a URL source or a
   signed PUT destination is the default handoff. Decoded inline media (data URIs,
   base64 results) is capped at `MAX_INLINE_MEDIA_BYTES` (1 MiB); reject anything
   larger with guidance to use a URL or signed PUT destination. Never return a
   `Buffer`, `Blob`, `ReadableStream`, or an unbounded binary string from a task.
   The contract package is registration-free (no `task()`, no vendor SDK, no
   credentials) and delegates generic byte-limit mechanism to `tasks-core`.
   ([ADR-0022](docs/adr/0022-bounded-media-handoff.md))

## Conventions

- **One task per file.** `src/classify.ts` exports `classify` + `classifyImpl`. This keeps
  tasks easy to read, test, and (later) eject. `index.ts` re-exports and its import is what
  registers the tasks.
- **Rename on override — never shadow.** Re-registering a task under an existing package
  name (`llm.classify`) is a collision that silently changes behavior for every caller.
  When you extend or eject a task, give it your own namespaced name.
- **Follow the existing package as the template.** A new package should look like
  `tasks-slack` (thin) or `tasks-llm` (with an adapter). Match its file layout, its
  `tsconfig.json` extending `../../tsconfig.base.json`, and its test style (impls tested
  with injected fakes, no network).
- **Vendor-first package shape** ([ADR-0013](docs/adr/0013-vendor-first-package-shape.md)).
  Default to a **brand pack per product** (one vendor = one pack, full-fidelity to its API,
  partnership-ready). Build a **capability** pack only for the enumerated commodities
  (`tasks-llm`, `tasks-embed`, `tasks-storage`, `tasks-http`, `tasks-scrape`, and orchestration
  primitives like `tasks-agent`). Render's own primitives are **first-party** packs
  (`tasks-render-postgres`, `tasks-render-kv`, `tasks-render`; [ADR-0015](docs/adr/0015-render-first-party-primitive-packs.md)),
  and transactional **communications — email, SMS, push — are vendor-first** (`tasks-resend`,
  `tasks-twilio`, `tasks-fcm`, …; no generic `tasks-email`/`tasks-sms`/`tasks-push` capability;
  [ADR-0016](docs/adr/0016-transactional-comms-vendor-first.md)). The tell: do people *choose*
  the tool (→ vendor pack) or *swap* it (→ capability)?
- **Vendor-owned webhook adapters** ([ADR-0017](docs/adr/0017-vendor-packs-own-webhook-adapters.md)).
  Provider-specific inbound adapters live in the matching vendor pack under a
  registration-free subpath (for example, `@render-lab/tasks-github/webhooks`).
  That subpath must not import the package root, call `task()`, initialize vendor SDK
  clients, or read credentials at import time. `@render-lab/triggers` owns only the
  generic server, cron helper, dispatcher, and `WebhookAdapter` contract.
- **Two tiers of tests** ([ADR-0010](docs/adr/0010-two-tier-testing.md)). Tier 1 —
  `*.test.ts` — is hermetic (no secrets, no network; fakes injected at the port boundary)
  and runs on every `pnpm -r test`; if a change makes it need a key or network, inject a
  fake instead. Tier 2 — `*.live.test.ts`, guarded by `describe.skipIf(!process.env.RUN_LIVE)`
  — hits real vendors, runs only via `pnpm test:live` (`RUN_LIVE=1`), and never gates
  `pnpm -r test`. Cross-package composition tests live in the example package that composes
  them ([ADR-0011](docs/adr/0011-composition-tests-in-example-package.md)).

## Recording decisions (ADRs)

The **why** behind this repo's structure lives in [`docs/adr/`](docs/adr/). When your work
involves an architectural decision, record it — future agents and contributors read these
instead of re-deriving the reasoning from the diff.

**Log a new ADR when you:**

- change or add to a **hard rule** above (e.g. loosen the peer-dep pin, add an env-contract
  requirement, alter the retry convention);
- make a **non-obvious choice with alternatives you rejected** — the kind of thing someone
  would later ask "why did we do it this way?" (e.g. adding a new provider to the LLM
  adapter, picking a serialization approach, choosing a new package's shape);
- **reverse or supersede** an existing decision. Never edit an Accepted ADR to flip it —
  add a new one and mark the old `Superseded by ADR-XXXX`.

**Don't** write an ADR for routine work: adding a task that follows the existing contract,
bug fixes, dependency bumps, doc edits, or anything already covered by ADRs 0001–0008.

**How:** copy [`docs/adr/0000-adr-template.md`](docs/adr/0000-adr-template.md) to the next
number (`NNNN-kebab-title.md`), fill in Context / Decision / Consequences, add a row to the
[ADR index](docs/adr/README.md), and — if the decision changes a hard rule — update this
file too. Keep it to about half a page. If you're unsure whether a decision is ADR-worthy,
flag it to the user rather than silently deciding either way.

## Before you finish

- `pnpm -r build && pnpm -r test` pass.
- New tasks are exported from the package `index.ts` (otherwise they never register).
- New env vars are added to the package README's env contract and the example's
  `.env.example`.
- Any architectural decision (per the ADR guidance above) is recorded in `docs/adr/`.
- If you ran a task/example against a real service and saw it work, tick its **E2E**
  box in [`docs/verification-tracker.md`](docs/verification-tracker.md). Unit tests passing
  is *not* E2E-verified. Record the same real checks in `verification.json` for the website.
  Record hosted simulations separately as `hosted-fixture` (ADR-0033).


## Cross-language changes

For task behavior, shared dependency, or environment changes, follow
[the synchronization process](docs/cross-language-sync.md). Link the Python PR or
porting issue, or explain why Python is unaffected. Update shared contract fixtures
for covered packs and record only revisions actually verified. Review the CI drift
report; package versions and publication do not establish cross-language parity.
