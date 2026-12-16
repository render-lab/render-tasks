# @render-lab/tasks-workos

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/workos/#verification)

**Before running these operations**

- `workos.createInvitation`, `workos.revokeInvitation`, `workos.createPortalLink`, `workos.updateOrganization` — Invitations and portal links can grant access. Use a test organization, verify the recipient and keep links private.
<!-- verification:end -->

Durable [WorkOS](https://workos.com) organization, invitation, directory, and
event tasks for [Render Workflows](https://render.com/docs/workflows).

This is a **vendor-first** pack (ADR-0013): one pack per product, full-fidelity
to the WorkOS REST API. It talks to WorkOS over **direct HTTP** using
`createHttpClient` from `@render-lab/tasks-core` — no vendor SDK, so every
request is one durable-task-visible attempt and the wrapped task's retry policy
is the single source of truth (ADR-0005). Credentials are read lazily at first
use, never at import (ADR-0007), and only JSON-serializable DTOs cross a task
boundary (ADR-0003).

## Install

```bash
pnpm add @render-lab/tasks-workos
# peers (provided by the workflow service):
pnpm add @renderinc/sdk @render-lab/triggers
```

## Import

```ts
// Importing the package root registers all 12 workos.* tasks as a side effect.
import { createOrganization, awaitEvent } from "@render-lab/tasks-workos";

// Prefer the raw *Impl for unit tests and composition — inject a fake port.
import { listEventsImpl } from "@render-lab/tasks-workos";
```

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `workos.createOrganization` | `CreateOrganizationInput` | `OrganizationDTO` | `WORKOS_NO_RETRY` |
| `workos.updateOrganization` | `UpdateOrganizationInput` | `OrganizationDTO` | `WORKOS_RETRY` |
| `workos.createInvitation` | `CreateInvitationInput` | `InvitationDTO` | `WORKOS_NO_RETRY` |
| `workos.revokeInvitation` | `RevokeInvitationInput` | `RevokeInvitationResult` | `WORKOS_RETRY` |
| `workos.createPortalLink` | `CreatePortalLinkInput` | `PortalLinkDTO` | `WORKOS_NO_RETRY` |
| `workos.listDirectories` | `ListDirectoriesInput` | `Page<DirectoryDTO>` | `WORKOS_RETRY` |
| `workos.getDirectoryUser` | `GetDirectoryUserInput` | `DirectoryUserDTO` | `WORKOS_RETRY` |
| `workos.listDirectoryUsers` | `ListDirectoryUsersInput` | `Page<DirectoryUserDTO>` | `WORKOS_RETRY` |
| `workos.listDirectoryGroups` | `ListDirectoryGroupsInput` | `Page<DirectoryGroupDTO>` | `WORKOS_RETRY` |
| `workos.listGroupUsers` | `ListGroupUsersInput` | `Page<DirectoryUserDTO>` | `WORKOS_RETRY` |
| `workos.listEvents` | `ListEventsInput` | `Page<WorkOSEventDTO>` | `WORKOS_RETRY` |
| `workos.awaitEvent` | `AwaitEventInput` | `AwaitEventResult` | `WORKOS_AWAIT_RETRY` |

### Retry and idempotency

- **Reads and convergent writes** (`WORKOS_RETRY`, ~1s/2s/4s backoff): all
  directory reads, `listEvents`, the absolute `updateOrganization` patch, and
  `revokeInvitation` (a repeated revoke normalizes an already-terminal or absent
  invitation to `{ revoked: true }`).
- **Non-idempotent creates** (`WORKOS_NO_RETRY`, zero retries):
  `createOrganization`, `createInvitation`, and `createPortalLink`. WorkOS
  exposes no proven request idempotency key — `externalId` is **not** treated as
  one — so a retried attempt could duplicate external work (a second org, a
  duplicate invitation email, or a wasted short-lived link).
- **Await** (`WORKOS_AWAIT_RETRY`, fixed 10s interval up to 1 hour):
  `awaitEvent` polls the read-only Events API by throwing while no match exists.

## Lifecycle examples

### Provision an organization and invite a user

```ts
import {
  createOrganizationImpl,
  createInvitationImpl,
} from "@render-lab/tasks-workos";

const org = await createOrganizationImpl({
  name: "Acme",
  domains: ["acme.example"],
});
await createInvitationImpl({
  email: "admin@acme.example",
  organizationId: org.id,
  expiresInDays: 7,
});
```

### Reconcile the Events API cursor-by-cursor

`awaitEvent` **never mutates or persists the cursor** — the caller owns it.
Persist the returned event ID only after you have finished processing the event,
so the next wait resumes from exactly-once progress:

```ts
import { awaitEventImpl } from "@render-lab/tasks-workos";

let cursor: string | undefined = loadCursor();
for (;;) {
  const { event, cursor: next } = await awaitEventImpl({
    events: ["dsync.user.created", "dsync.user.updated"],
    after: cursor,
  });
  await handle(event);
  cursor = next;
  saveCursor(cursor); // persist AFTER processing
}
```

Notes on the Events API: events are retained for roughly **90 days**, a single
query time range spans at most **30 days**, and `after` (resume from a cursor)
and `rangeStart` (seek by time) are mutually exclusive.

### Directory group membership

`DirectoryUserDTO` deliberately does **not** carry the deprecated embedded
`groups` property, even if WorkOS returns it. Resolve membership only through
`listGroupUsers`, the authoritative source.

## Payload limits

Every result stays well under the 4 MB Render Workflows payload limit. List and
event reads return **exactly one cursor page** with its `list_metadata`; this
pack never auto-drains an unbounded list. `limit` is bounded 1–100 and `before`
and `after` are mutually exclusive; advance pages by re-calling with the
returned cursor.

## Environment contract

Read lazily at first use, never at import.

| Variable | Required | Purpose |
| --- | --- | --- |
| `WORKOS_API_KEY` | Yes | Lazy WorkOS REST authentication. |
| `WORKOS_WEBHOOK_SECRET` | For the webhook adapter | Endpoint secret for timestamped WorkOS HMAC verification. |

## Webhooks

The registration-free `@render-lab/tasks-workos/webhooks` subpath verifies
WorkOS's `WorkOS-Signature` header: HMAC-SHA256 over `${timestamp}.${rawBody}`,
where the header carries `t=<milliseconds>` and one or more `v1=<hex>` digests.
Because WorkOS signs a **timestamp**, the adapter provides real **replay
defense** — it rejects a valid payload whose signed timestamp falls outside the
tolerance window (default 180,000 ms, past or future). The comparison is
constant-time and accepts if any `v1` matches. Require HTTPS and a high-entropy
endpoint secret.

```ts
import { workOSAdapter } from "@render-lab/tasks-workos/webhooks";

export const adapter = workOSAdapter({
  // secret defaults to WORKOS_WEBHOOK_SECRET, read only inside verify()
  onEvent: ({ event, payload }) =>
    event === "dsync.user.created"
      ? { task: "identity.onUserProvisioned", args: [payload] }
      : null,
});
```

## Testing

```bash
pnpm -C packages/tasks-workos test       # Tier 1: hermetic, no secrets/network
pnpm -C packages/tasks-workos build
pnpm -C packages/tasks-workos typecheck
pnpm -C packages/tasks-workos test:live  # Tier 2: needs RUN_LIVE=1 + WORKOS_API_KEY
```
