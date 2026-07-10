# ADR-0017: Vendor packs own webhook adapters

- **Status:** Accepted
- **Date:** 2026-07-10
- **Deciders:** Raph

## Context

[ADR-0009](0009-trigger-layer.md) introduced `@render-lab/triggers` as the separate
HTTP and cron trigger layer for Workflow services. That package owns generic ingress:
body limits, bearer auth, signed webhook routing, and dispatch through the Render SDK.

The first implementation also shipped a GitHub webhook adapter inside
`@render-lab/triggers`. That worked for the POC, but it does not scale with
[ADR-0013](0013-vendor-first-package-shape.md). If `triggers` owns GitHub, Stripe,
Slack, Linear, and every other provider's event semantics, it becomes a vendor catalog
instead of the generic ingress layer. Provider webhook signatures, payload shapes, and
event names belong with the provider package that already owns that API.

There is one constraint: importing a task package root registers tasks with the
Workflows `TaskRegistry` as a side effect. A trigger web service must never import a
registration-bearing package root just to verify a webhook.

## Decision

Vendor-specific inbound webhook adapters live in their corresponding vendor packs under
a registration-free subpath:

```ts
import { githubAdapter } from "@render-lab/tasks-github/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";
```

The `@render-lab/triggers` package keeps only the generic `WebhookAdapter` contract,
server, cron helper, and Render SDK dispatcher. Vendor packs may type against that
contract, but `triggers` must not import or re-export vendor adapters.

Webhook subpaths must not import the package root, call `task()`, initialize vendor SDK
clients, or read credentials at import time. Event-to-workflow routing belongs in the
consumer's trigger server:

```ts
githubAdapter({
  onEvent: ({ event, payload }) => {
    if (event !== "issues" || payload.action !== "opened") return null;
    const repo = payload.repository?.full_name;
    if (typeof repo !== "string") return null;
    return { task: "triage.runTriage", args: [{ repo }] };
  },
});
```

## Consequences

- `@render-lab/triggers` stays small and provider-neutral. It verifies the generic
  trigger boundary, then dispatches runs.
- Vendor packs become the integration boundary for both outbound tasks and inbound
  adapters. This matches the vendor-first package shape.
- Consumers install the trigger package plus whichever vendor packs provide their
  adapters.
- Adapter imports are safe inside ordinary web services because they do not register
  workflow tasks.
- The failure mode is importing `@render-lab/tasks-github` from a trigger service when
  the service only needs `@render-lab/tasks-github/webhooks`. That registers tasks in the
  wrong process and can reintroduce SDK registry bugs.

## References

- [ADR-0009](0009-trigger-layer.md) for the separate trigger-layer deployment model.
- [ADR-0013](0013-vendor-first-package-shape.md) for vendor-first package ownership.
- `packages/triggers/src/webhooks/types.ts` for the generic adapter contract.
- `packages/tasks-github/src/webhooks/index.ts` for the GitHub adapter subpath.
