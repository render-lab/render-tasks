# @render-lab/tasks-gmail

Durable Gmail tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { search, draft, label, send } from "@render-lab/tasks-gmail";
```

| Task           | Input                                        | Output          |
| -------------- | -------------------------------------------- | --------------- |
| `gmail.search` | `{ query, limit? }`                          | `GmailMessage[]` |
| `gmail.draft`  | `{ to, subject, body }`                      | `DraftResult`   |
| `gmail.label`  | `{ messageId, addLabels?, removeLabels? }`   | `LabelResult`   |
| `gmail.send`   | `{ to, subject, body }`                      | `SendResult`    |

All tasks return JSON-serializable DTOs (`GmailMessage`, `DraftResult`, `LabelResult`, `SendResult`) — never raw Gmail API responses. The default port is `fetch`-backed against the Gmail REST API at `https://gmail.googleapis.com/gmail/v1/users/me`, authenticated with `Authorization: Bearer $GOOGLE_ACCESS_TOKEN`.

`gmail.search` lists message ids for the query, then fetches metadata headers (`From`, `Subject`, `Date`) for each up to `limit` (default 20). `gmail.draft` and `gmail.send` build a minimal RFC822 message and submit it as a base64url `raw` field.

## Install

```bash
pnpm add @render-lab/tasks-gmail @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The package has no vendor dependency — it uses the global `fetch`.

## Environment contract

Credentials are read **lazily at the first API call**, never at import (ADR-0007), so importing the package for one task never requires another's secret.

| Variable              | Required | Purpose                                                             |
| --------------------- | -------- | ------------------------------------------------------------------- |
| `GOOGLE_ACCESS_TOKEN` | yes      | Pre-issued Google OAuth access token, sent as `Authorization: Bearer …`. |

> **OAuth is out of scope for this POC.** The Google tasks (`gmail`, `gcal`, `gdrive`) expect a pre-issued OAuth access token in `GOOGLE_ACCESS_TOKEN` (scope `https://www.googleapis.com/auth/gmail.modify` for read + label + draft/send). Acquiring and refreshing that token is left to the caller.

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `GmailPort` interface, so they unit-test without touching the network:

```ts
import { searchImpl, type GmailPort } from "@render-lab/tasks-gmail";

const gmail: Partial<GmailPort> = {
  search: async () => [
    {
      id: "msg-1",
      threadId: "thread-1",
      from: "alice@example.com",
      subject: "Q3 planning sync",
      snippet: "Here are the notes…",
      date: "2026-07-08T09:00:00Z",
    },
  ],
};
await searchImpl(
  { query: "subject:planning newer_than:7d", limit: 10 },
  { gmail } as any,
);
```

Run the tests with `pnpm -C packages/tasks-gmail test`.
