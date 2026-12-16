# @render-lab/tasks-intercom

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 10 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/intercom/#verification)

**Before running these operations**

- `intercom.reply`, `intercom.closeConversation`, `intercom.updateContact`, `intercom.createTicket` — Replies can reach customers and changes can trigger automations. Use a test contact and check the conversation ID.
<!-- verification:end -->

Durable Intercom tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getConversation,
  reply,
  tagUser,
  createTicket,
  searchConversations,
  assignConversation,
  closeConversation,
  getContact,
  updateContact,
  addNote,
} from "@render-lab/tasks-intercom";
```

| Task                          | Input                                                    | Output                       |
| ----------------------------- | -------------------------------------------------------- | ---------------------------- |
| `intercom.getConversation`    | `{ conversationId }`                                     | `Conversation`               |
| `intercom.reply`              | `{ conversationId, body, type? }`                        | `{ conversationId, partId }` |
| `intercom.tagUser`            | `{ contactId, tag }`                                     | `{ contactId, tag }`         |
| `intercom.createTicket`       | `{ title, description, contactId? }`                     | `{ ticketId }`               |
| `intercom.searchConversations`| `{ field, operator, value }`                             | `Conversation[]`             |
| `intercom.assignConversation` | `{ conversationId, adminId, assigneeId }`                | `Conversation`               |
| `intercom.closeConversation`  | `{ conversationId, adminId }`                            | `Conversation`               |
| `intercom.getContact`         | `{ contactId }`                                          | `Contact`                    |
| `intercom.updateContact`      | `{ contactId, email?, name?, phone?, role?, customAttributes? }` | `Contact`            |
| `intercom.addNote`            | `{ conversationId, adminId, body }`                      | `{ conversationId, partId }` |

`getConversation` is a reader: it fetches the conversation and flattens Intercom's nested `conversation_parts` into a plain `parts: { author, body }[]` array. `reply` posts a public reply (`type: "comment"`, the default) or an internal note (`type: "note"`). `tagUser` applies a tag to a contact. `createTicket` opens a ticket, optionally associated with a contact.

`searchConversations` runs a single-clause [conversation search](https://developers.intercom.com/docs/references/rest-api/api.intercom.io/conversations/searchconversations) (`{ field, operator, value }`) and maps each hit to the same flattened `Conversation` DTO. `assignConversation`, `closeConversation`, and `addNote` all post an admin-authored [conversation part](https://developers.intercom.com/docs/references/rest-api/api.intercom.io/conversations/manageconversation) (`message_type` `assignment` / `close` / `note`). `getContact` and `updateContact` read and patch a contact (mapped to `{ id, email, name, role }`).

### Admin-authored parts

`assignConversation`, `closeConversation`, and `addNote` are performed *as an admin* — Intercom requires `type: "admin"` plus the acting `admin_id` on the part. This package takes `adminId` (and `assigneeId`) **as task input** rather than reading an `INTERCOM_ADMIN_ID` env var, so a workflow can act as different admins without reconfiguring the service, and the tasks stay pure/injectable. The only env var remains `INTERCOM_ACCESS_TOKEN`.

## Install

```bash
pnpm add @render-lab/tasks-intercom @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The default port talks to the Intercom REST API over the global `fetch` — no vendor SDK dependency.

## Environment contract

| Variable                 | Required | Purpose                                                                 |
| ------------------------ | -------- | ----------------------------------------------------------------------- |
| `INTERCOM_ACCESS_TOKEN`  | yes      | Intercom access token (Bearer). Read **lazily** at first API call, never at import. |

A missing token throws a clear error from the task that needs it (fail-close, ADR-0007). Any non-2xx response throws so the durable retry (`INTERCOM_RETRY`) is the single source of truth for retries (ADR-0005); the Intercom HTTP calls carry no vendor-side retry.

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `IntercomPort` interface, so they unit-test without touching the network:

```ts
import { getConversationImpl, type IntercomPort } from "@render-lab/tasks-intercom";

const intercom: IntercomPort = {
  getConversation: async () => ({ id: "1", state: "open", contactId: "c_1", parts: [] }),
  reply: async () => ({ id: "part_1" }),
  tagContact: async () => {},
  createTicket: async () => ({ id: "t_1" }),
  searchConversations: async () => [],
  assignConversation: async () => ({ id: "1", state: "open", contactId: "c_1", parts: [] }),
  closeConversation: async () => ({ id: "1", state: "closed", contactId: "c_1", parts: [] }),
  getContact: async () => ({ id: "c_1", email: null, name: null, role: "user" }),
  updateContact: async () => ({ id: "c_1", email: null, name: null, role: "user" }),
  addNote: async () => ({ id: "note_1" }),
};
await getConversationImpl({ conversationId: "1" }, { intercom });
```

Run the tests with `pnpm -C packages/tasks-intercom test`.
