# @render-lab/tasks-gmail

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 16/16 operations passed live checks, 16 on Render. Latest 2026-12-14. Results may predate this release.
> Hosted checks used a connector. Direct Gmail OAuth remains unverified.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/gmail/#verification)

**Before running these operations**

- `gmail.send`, `gmail.reply`, `gmail.forward` — Messages can reach real recipients. Test with your own address, check recipients and attachments, and inspect Sent before retrying an uncertain send.
- `gmail.trash` — Check the message ID in a test mailbox before moving mail to Trash.
- `gmail.getFullThread`, `gmail.getMessage`, `gmail.getThread` — Messages can contain personal data. Use a test mailbox and avoid copying sensitive message content into logs.
<!-- verification:end -->

Durable Gmail tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { search, getMessage, draft, send, reply } from "@render-lab/tasks-gmail";
```

| Task                | Input                                        | Output              |
| ------------------- | -------------------------------------------- | ------------------- |
| `gmail.search`      | `{ query, limit? }`                          | `GmailMessage[]`    |
| `gmail.getMessage`  | `{ id }`                                      | `GmailFullMessage`  |
| `gmail.getThread`   | `{ id }`                                      | `GmailThread`       |
| `gmail.getFullThread` | `{ id, maxMessages?, maxBodyChars? }`      | `GmailFullThread`   |
| `gmail.draft`       | `{ to, subject, body }`                      | `DraftResult`       |
| `gmail.draftReply`  | `{ threadId, body, messageId?, from? }`      | `DraftReplyResult`  |
| `gmail.send`        | `{ to, subject, body }`                      | `SendResult`        |
| `gmail.reply`       | `{ messageId, body }`                        | `ThreadReplyResult` |
| `gmail.forward`     | `{ messageId, to, note? }`                   | `ThreadReplyResult` |
| `gmail.label`       | `{ messageId, addLabels?, removeLabels? }`   | `LabelResult`       |
| `gmail.labelThread` | `{ threadId, addLabels?, removeLabels? }`    | `LabelThreadResult` |
| `gmail.createLabel` | `{ name }`                                   | `CreateLabelResult` |
| `gmail.listLabels`  | none                                         | `ListLabelsResult`  |
| `gmail.archive`     | `{ messageId }`                              | `ArchiveResult`     |
| `gmail.trash`       | `{ messageId }`                              | `TrashResult`       |
| `gmail.awaitReply`  | `{ threadId?, query?, afterEpoch? }`         | `GmailMessage`      |

All tasks return JSON-serializable DTOs — never raw Gmail API responses. The default port is `fetch`-backed against the Gmail REST API at `https://gmail.googleapis.com/gmail/v1/users/me`, authenticated with `Authorization: Bearer $GOOGLE_ACCESS_TOKEN`.

`gmail.search` lists message ids for the query, then fetches metadata headers (`From`, `Subject`, `Date`) for each up to `limit` (default 20). `gmail.getMessage` reads one message with `format=full` and decodes its plaintext body (falling back to HTML); `gmail.getThread` returns the thread's member messages as metadata DTOs. `gmail.draft`, `gmail.send`, `gmail.reply`, and `gmail.forward` build a minimal RFC822 message and submit it as a base64url `raw` field — `reply` reuses the original's `Subject`/`Message-ID` to set `In-Reply-To`/`References` and the same `threadId`, `forward` quotes the original above the new recipients. `gmail.archive` removes the `INBOX` label via `messages/{id}/modify`; `gmail.trash` calls `messages/{id}/trash`; `gmail.createLabel` POSTs to `/labels`.

### Drafting into a thread, and acting on a whole thread

`gmail.draftReply` is the one to reach for in a review-before-send workflow: it
leaves a draft inside the conversation for a human to read and send, and nothing
in the pack sends on its own. Gmail threads a draft only when three conditions
hold together, and the task handles all three: the `threadId` is on the draft's
message, `References`/`In-Reply-To` are RFC 2822 compliant, and the `Subject`
matches the thread's. That last one is the subtle one - the `Re:` prefix is added
once and never stacked, since `Re: Re: x` no longer matches and silently starts a
new thread. Omit `messageId` and the newest message that is not from this account
is answered, which is why the port reads the account address once.

Pass `from` when the mail arrived at an **alias**. Gmail otherwise uses the
mailbox's default sending address, so a reply to something addressed to
`devrel@example.com` goes out under the mailbox owner's own address and whoever
sends the draft has to notice and change it. The address must be a verified
send-as on the mailbox; Gmail rejects anything else rather than quietly
substituting the default.

`gmail.labelThread` applies label ids across every message in a thread, unlike
message-scoped `gmail.label`. That is what makes a "this conversation is handled"
marker reliable enough to gate a rerun on. `gmail.listLabels` exists because
`modifyLabels` needs label **ids** and `createLabel` only returns the id of a
label you just made - without it there was no way to act on a label that already
existed.

`gmail.getFullThread` reads a thread with decoded bodies, replacing a
`getThread` plus one `getMessage` per member at every call site. It is bounded on
purpose: a task's arguments and result are capped at 4 MB and an email thread
carries its quoted history in every reply, so `maxMessages` (default 20, newest
kept) and `maxBodyChars` (default 20000) keep a long conversation under the
limit. `truncated` tells a short thread from a clipped one.

`gmail.awaitReply` is a **durable human wait**: it polls `messages?q=…` (combining `query` with `after:` from `afterEpoch`, filtering by `threadId` client-side) and throws until a matching reply appears, re-run by a fixed-interval retry (`AWAIT_REPLY_RETRY`, every 15s for ~1h). `afterEpoch` is epoch **milliseconds**.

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

## Uncertain delivery

`gmail.send`, `gmail.reply`, `gmail.forward` run with automatic task retries disabled.
A timeout can occur after the provider accepts a write. Check the destination
before retrying manually or replaying a parent workflow.
