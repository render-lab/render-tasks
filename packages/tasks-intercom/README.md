# @render-lab/tasks-intercom

Durable Intercom tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getConversation,
  reply,
  tagUser,
  createTicket,
} from "@render-lab/tasks-intercom";
```

| Task                      | Input                                          | Output                              |
| ------------------------- | ---------------------------------------------- | ----------------------------------- |
| `intercom.getConversation` | `{ conversationId }`                           | `Conversation`                      |
| `intercom.reply`           | `{ conversationId, body, type? }`              | `{ conversationId, partId }`        |
| `intercom.tagUser`         | `{ contactId, tag }`                           | `{ contactId, tag }`                |
| `intercom.createTicket`    | `{ title, description, contactId? }`           | `{ ticketId }`                      |

`getConversation` is a reader: it fetches the conversation and flattens Intercom's nested `conversation_parts` into a plain `parts: { author, body }[]` array. `reply` posts a public reply (`type: "comment"`, the default) or an internal note (`type: "note"`). `tagUser` applies a tag to a contact. `createTicket` opens a ticket, optionally associated with a contact.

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
};
await getConversationImpl({ conversationId: "1" }, { intercom });
```

Run the tests with `pnpm -C packages/tasks-intercom test`.
