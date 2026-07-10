# Task Pack Guide Design

**Date:** 2026-07-10
**Status:** Approved in brainstorming
**Source of truth:** [`AGENTS.md`](../../../AGENTS.md), [`proposal.md`](../../../proposal.md), and [`docs/adr/`](../../adr/)

## Purpose

Create one end-to-end guide for vendors and contributors who add a task pack to this
monorepo. The guide should help a contributor choose the right package shape, implement
the package contract correctly, support inbound webhooks where appropriate, and submit a
change that passes repository verification.

The guide supplements `AGENTS.md`. It turns existing rules into an ordered construction
workflow without redefining those rules.

## Deliverables

1. Add `docs/build-a-task-pack.md` as the contributor-facing guide.
2. Add a prominent link to the guide near the root README's package contract.
3. Keep the guide focused on adding and maintaining packs in this monorepo. Mention
   vendor considerations inline instead of creating a separate vendor path.

This change does not add a package template or a generator.

## Guide structure

The guide uses an ordered, task-oriented flow:

1. Choose a vendor, capability, or first-party pack.
2. Check the task-surface roadmap and choose a focused initial surface.
3. Select a package name and task namespace.
4. Scaffold the package from an existing reference pack.
5. Define JSON-serializable DTOs and an injected vendor port.
6. Configure lazy credentials and disable vendor SDK retries.
7. Define vendor-appropriate durable retry policies.
8. Implement each operation as a wrapped task and raw `*Impl`.
9. Export tasks from the package root so imports register them.
10. Add a registration-free `/webhooks` subpath for webhook-capable vendors.
11. Document installation, tasks, environment variables, and extension seams.
12. Add hermetic tests and optional live tests.
13. Add or extend a composition example when it proves a useful workflow.
14. Update the catalog, task-surface roadmap, and verification tracker as appropriate.
15. Run the repository verification checklist before opening a PR.

Short examples should come from current packages:

- `tasks-slack` for a straightforward vendor pack
- `tasks-github/webhooks` for webhook verification and export isolation
- `tasks-core` for shared HTTP and polling mechanisms
- `tasks-llm` only when explaining a capability-pack exception

The guide does not define package publishing or release automation because the repository
does not yet include a release workflow.

## Webhook expectations

Webhook support is expected when the vendor exposes webhooks that can start useful
workflow runs. A contributor can omit it when the vendor does not support webhooks or the
available events do not produce a useful trigger surface. The PR should explain the
exception.

The guide should require webhook adapters to:

- Implement the generic `WebhookAdapter` contract from `@render-lab/triggers`
- Verify signatures against the raw request body
- Use constant-time comparison where the signature scheme permits it
- Map verified events to `{ task, args }` or `null`
- Leave event-to-workflow routing to the consuming trigger service
- Live under a package export such as `@render-lab/tasks-github/webhooks`
- Avoid importing the package root, registering tasks, initializing vendor clients, or
  reading credentials at import time
- Use an optional peer dependency on `@render-lab/triggers`, with a development dependency
  for local typechecking and tests
- Include hermetic signature and event-mapping tests

## Gotchas and troubleshooting

The guide should call out failures that are easy to miss:

- Installing `@renderinc/sdk` as a regular dependency creates a second task registry.
- Using an unpinned SDK peer dependency risks incompatible registration behavior.
- Reading credentials during import makes unrelated task imports fail.
- Returning vendor SDK objects violates the task serialization boundary.
- Reusing an existing task name creates a global registration collision.
- Enabling vendor retries hides attempts inside one durable run.
- Forgetting a root export prevents the task from registering.
- Importing the package root from a webhook subpath can register tasks in the trigger
  service.
- Testing webhook signatures against parsed JSON breaks raw-body verification.
- Confusing a workflow-side signature-verification task with a trigger-layer webhook
  adapter puts verification in the wrong process.
- Adding network or secret requirements to the default test tier breaks hermetic CI.

## Verification

The guide ends with a checklist that includes:

- `pnpm -C packages/<pack> build`
- `pnpm -C packages/<pack> typecheck`
- `pnpm -C packages/<pack> test`
- `pnpm -r build`
- `pnpm -r test`
- Root exports for every wrapped task and raw implementation
- Export-map and isolation checks for webhook adapters
- Environment contract and lazy credential checks
- Retry ownership and JSON serialization checks
- Catalog and task-surface roadmap updates for a newly shipped pack
- Local task-registration verification with the Render CLI when practical
- Live-test and verification-tracker updates only after a real vendor call succeeds

## Documentation style

Use Render's documentation style:

- Address the reader and use active, present-tense instructions.
- Use title case only for the page title and sentence case for section headings.
- Use ordered lists for procedures and short unordered lists for related checks.
- Avoid semicolons, unnecessary em dashes, and claims that a step is easy or simple.
- Use concise, descriptive link text.
- Use Render product terminology, including "Render Workflows," "the Render CLI," and
  "the Render Dashboard."

## Architectural impact

This guide records no new architectural decision. It operationalizes the package contract
and webhook ownership decisions already recorded in ADRs 0001 through 0017.
