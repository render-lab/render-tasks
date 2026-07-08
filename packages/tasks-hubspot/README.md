# @render-lab/tasks-hubspot

Durable HubSpot tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  upsertContact,
  logActivity,
  createDeal,
} from "@render-lab/tasks-hubspot";
```

| Task                    | Input                                        | Output                |
| ----------------------- | -------------------------------------------- | --------------------- |
| `hubspot.upsertContact` | `{ email, properties? }`                     | `UpsertContactResult` |
| `hubspot.logActivity`   | `{ contactId, note }`                        | `LogActivityResult`   |
| `hubspot.createDeal`    | `{ name, amount?, stage?, contactId? }`      | `CreateDealResult`    |

`upsertContact` finds-or-creates a contact by **email**: it searches for an existing
contact and updates it (`created: false`) or inserts a new one (`created: true`).
`logActivity` attaches a NOTE engagement to a contact. `createDeal` creates a deal and,
when `contactId` is given, associates the contact to it. All tasks return
JSON-serializable DTOs (`UpsertContactResult`, `LogActivityResult`, `CreateDealResult`) —
never raw `@hubspot/api-client` objects.

## Install

```bash
pnpm add @render-lab/tasks-hubspot @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `@hubspot/api-client` is a regular dependency
encapsulated inside the tasks (loaded lazily on first API call).

## Environment contract

| Variable               | Required | Purpose                                                                                   |
| ---------------------- | -------- | ----------------------------------------------------------------------------------------- |
| `HUBSPOT_ACCESS_TOKEN` | yes      | HubSpot private-app access token. Read **lazily at the first API call**, never at import (ADR-0007); a missing token fails close with a clear error next to the task. |

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small
`HubspotPort` interface, so they unit-test without touching the network:

```ts
import { upsertContactImpl, type HubspotPort } from "@render-lab/tasks-hubspot";

const hubspot: Partial<HubspotPort> = {
  upsertContact: async (email) => ({ id: "c_1", created: true }),
};
await upsertContactImpl(
  { email: "ada@example.com", properties: { firstname: "Ada" } },
  { hubspot } as any,
);
```

Run the tests with `pnpm -C packages/tasks-hubspot test`.
