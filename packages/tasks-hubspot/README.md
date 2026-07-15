# @render-lab/tasks-hubspot

> ⚠️ **Experimental: proof of concept.** This package is part of the [Render Tasks](https://github.com/render-lab/render-tasks) POC and is published for testing only. It is not fully tested or production ready. Task names, inputs, outputs, and behavior can change or break in any release. Pin exact versions and expect breaking changes.

Durable HubSpot tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  upsertContact,
  logActivity,
  createDeal,
  getContact,
  searchContacts,
  updateDeal,
  moveDealStage,
  createCompany,
  createTask,
  addToList,
} from "@render-lab/tasks-hubspot";
```

| Task                     | Input                                     | Output                 |
| ------------------------ | ----------------------------------------- | ---------------------- |
| `hubspot.upsertContact`  | `{ email, properties? }`                  | `UpsertContactResult`  |
| `hubspot.logActivity`    | `{ contactId, note }`                     | `LogActivityResult`    |
| `hubspot.createDeal`     | `{ name, amount?, stage?, contactId? }`   | `CreateDealResult`     |
| `hubspot.getContact`     | `{ contactId, properties? }`              | `ContactDTO`           |
| `hubspot.searchContacts` | `{ query?, filterGroups?, properties?, limit? }` | `SearchContactsResult` |
| `hubspot.updateDeal`     | `{ dealId, properties }`                  | `DealDTO`              |
| `hubspot.moveDealStage`  | `{ dealId, stage }`                       | `DealDTO`              |
| `hubspot.createCompany`  | `{ name, domain?, properties? }`          | `CreateCompanyResult`  |
| `hubspot.createTask`     | `{ subject, body?, timestamp?, contactId? }` | `CreateTaskResult`     |
| `hubspot.addToList`      | `{ listId, contactId }`                   | `AddToListResult`      |

`upsertContact` finds-or-creates a contact by **email**: it searches for an existing
contact and updates it (`created: false`) or inserts a new one (`created: true`).
`logActivity` attaches a NOTE engagement to a contact. `createDeal` creates a deal and,
when `contactId` is given, associates the contact to it.

`getContact` fetches a single contact by id (pass `properties` to select which fields
come back). `searchContacts` runs a HubSpot CRM search by free-text `query` and/or
structured `filterGroups`, returning matching contacts. `updateDeal` sets arbitrary deal
properties; `moveDealStage` is a thin wrapper that sets only `dealstage`. `createCompany`
creates a company (`name` plus optional `domain` and extra `properties`). `createTask`
creates a task engagement (`hs_task_subject` / `hs_task_body` / `hs_timestamp`), optionally
associated to a contact. `addToList` adds a contact to a list (`added: false` when the
contact was already a member).

All tasks return JSON-serializable DTOs — never raw `@hubspot/api-client` objects. Contacts
and deals map to `ContactDTO` / `DealDTO` (`{ id, properties, createdAt?, updatedAt? }`).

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
