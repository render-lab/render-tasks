# @render-lab/tasks-twilio

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 10 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/twilio/#verification)

**Before running these operations**

- `twilio.sendMessage`, `twilio.replyToConversation`, `twilio.startVerification` — Messages and verification requests can reach real phones and incur charges. Restrict tests to numbers you control and check delivery before retrying.
<!-- verification:end -->

Durable [Twilio](https://www.twilio.com) tasks for [Render Workflows](https://render.com/docs/workflows):
Messaging, Conversations, Verify, and a registration-free signed webhook adapter.

## What this pack does and why

This is a **vendor-first brand pack** (ADR-0013): one pack, full fidelity to the
Twilio API. It wraps the official [`twilio`](https://www.npmjs.com/package/twilio)
helper library rather than calling the REST API directly, because Twilio's SDK
already carries the request signing, resource routing (Messaging vs.
Conversations vs. Verify), and the two official webhook validators
(`validateRequest` / `validateRequestWithBody`) — reproducing those by hand would
be error-prone. The SDK's **automatic retries are disabled** (`autoRetry: false`):
the durable task retry is the single source of truth so every attempt is one
observable run (ADR-0005).

Only JSON-serializable DTOs cross a task boundary (ADR-0003) — no `twilio` SDK
instance escapes, and every `Date` is mapped to an ISO 8601 string.

## Install

```bash
pnpm add @render-lab/tasks-twilio
```

`@renderinc/sdk` is a peer dependency (any 1.x). `@render-lab/triggers`
is an optional peer, needed only if you wire the webhook adapter into the trigger
server.

## Import

```ts
// Importing the package root registers all 10 twilio.* tasks.
import { sendMessage, awaitMessageDelivery } from "@render-lab/tasks-twilio";

// The webhook adapter is registration-free and lives on a separate subpath.
import { twilioAdapter } from "@render-lab/tasks-twilio/webhooks";
```

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `twilio.sendMessage` | `SendMessageInput` | `TwilioMessage` | **zero** |
| `twilio.getMessage` | `GetMessageInput` | `TwilioMessage` | read (3×, backoff) |
| `twilio.listMessages` | `ListMessagesInput` | `MessagePage` | read (3×, backoff) |
| `twilio.awaitMessageDelivery` | `AwaitMessageDeliveryInput` | `TwilioMessage` | await (every 10s, 30m) |
| `twilio.cancelScheduledMessage` | `CancelScheduledMessageInput` | `CancelScheduledMessageResult` | **zero** |
| `twilio.replyToConversation` | `ReplyToConversationInput` | `ConversationMessage` | **zero** |
| `twilio.listConversationMessages` | `ListConversationMessagesInput` | `ConversationMessagePage` | read (3×, backoff) |
| `twilio.startVerification` | `StartVerificationInput` | `Verification` | **zero** |
| `twilio.checkVerification` | `CheckVerificationInput` | `Verification` | **zero** |
| `twilio.verifyWebhook` | `VerifyWebhookInput` | `VerifyWebhookResult` | read (3×, backoff) |

### Zero retries for communication and verification writes

`sendMessage`, `cancelScheduledMessage`, `replyToConversation`,
`startVerification`, and `checkVerification` carry **zero durable retries**. A
transient network blip must never silently send a second SMS, post a duplicate
conversation message, start a second verification (a second code, a second
charge), or burn a verification attempt. If one of these fails, the workflow run
fails visibly and a human (or an explicit compensating step) decides what to do.

## Sending messages

Provide **exactly one** of `from` (a Twilio number or short code) and
`messagingServiceSid` (a Messaging Service):

```ts
await sendMessageImpl({ to: "+15550002222", body: "Your ticket was updated.", from: "+15550001111" });
```

### Scheduling and cancellation

Scheduling a message requires a `messagingServiceSid` and an ISO 8601 `sendAt`
(the port sets Twilio's `scheduleType: "fixed"`):

```ts
const scheduled = await sendMessageImpl({
  to: "+15550002222",
  body: "Reminder: your appointment is tomorrow.",
  messagingServiceSid: "MGxxxxxxxx",
  sendAt: "2026-07-14T15:00:00Z",
});
// Later, before sendAt:
await cancelScheduledMessageImpl({ messageSid: scheduled.sid });
```

`cancelScheduledMessage` converges: if the message is already `canceled`, the
port reads it back and returns success rather than erroring, so a replay is safe
despite the zero-retry policy.

## Awaiting delivery

`awaitMessageDelivery` polls by throwing under a fixed-interval durable retry
(every 10s for up to 30 minutes). `target` is one of `sent`, `delivered`, or
`read`, and delivery is ordered `sent → delivered → read`:

- A message that has reached **at least** the target returns.
- `accepted`, `scheduled`, `queued`, `sending`, or a not-yet-sufficient success
  state re-polls. **`sent` is never assumed to mean `delivered` or `read`** —
  carriers report those separately.
- `undelivered`, `failed`, and `canceled` throw a terminal error carrying the
  Twilio `errorCode` and `errorMessage`.

```ts
const delivered = await awaitMessageDeliveryImpl({ messageSid: msg.sid, target: "delivered" });
```

## Conversations

`replyToConversation` posts one authored message; `listConversationMessages`
returns one explicit page. Both accept a `serviceSid`, falling back lazily to
`TWILIO_CONVERSATIONS_SERVICE_SID`.

## Verify

`startVerification` begins a challenge over `sms`, `call`, `whatsapp`, or
`email`; `checkVerification` submits the code. Both accept a `serviceSid`,
falling back lazily to `TWILIO_VERIFY_SERVICE_SID`.

```ts
await startVerificationImpl({ to: "+15550002222", channel: "sms" });
const result = await checkVerificationImpl({ to: "+15550002222", code: "123456" });
// result.status === "approved" && result.valid === true
```

## Pagination

`listMessages` and `listConversationMessages` return **one explicit page** — no
auto-pagination. `pageSize` defaults to 50 and is capped at 1,000. Advance by
passing the returned `nextPageToken` back in as `pageToken`; a `null` token means
the last page:

```ts
let pageToken: string | null | undefined;
do {
  const page = await listMessagesImpl({ to: "+15550002222", pageToken: pageToken ?? undefined });
  handle(page.messages);
  pageToken = page.nextPageToken;
} while (pageToken);
```

### Payload limit

Keep task arguments and results under 4 MB (the workflow payload limit). Page
sizes here bound message and conversation results; do not accumulate unbounded
pages into a single task result.

## Environment contract

Credentials are read **lazily at first use, never at import** (ADR-0007), so
pulling in this package for one task does not require another's secret.

| Variable | Required? | Used by |
| --- | --- | --- |
| `TWILIO_ACCOUNT_SID` | Yes | Every API-backed task (read on first port call) |
| `TWILIO_AUTH_TOKEN` | Yes | Every API-backed task; webhook signature verification |
| `TWILIO_CONVERSATIONS_SERVICE_SID` | Optional | Conversations tasks, when `serviceSid` is not passed |
| `TWILIO_VERIFY_SERVICE_SID` | Optional | Verify tasks, when `serviceSid` is not passed |

## Webhooks

Twilio signs the `X-Twilio-Signature` header two ways depending on encoding:

- **form-encoded** (`application/x-www-form-urlencoded`, the default): the
  signature is over the canonical public URL plus every POST parameter. The
  adapter parses the body and calls Twilio's `validateRequest`.
- **JSON** (`application/json`): the signature is over the URL (whose query
  string carries `bodySHA256`) plus the untouched raw body. The adapter calls
  `validateRequestWithBody`.

The adapter is **registration-free** (ADR-0017): importing
`@render-lab/tasks-twilio/webhooks` never registers a task, constructs a `twilio`
client, or reads credentials at import time. `TWILIO_AUTH_TOKEN` is read lazily
inside `verify()`.

```ts
import { twilioAdapter } from "@render-lab/tasks-twilio/webhooks";
import { createWebhookServer } from "@render-lab/triggers";

const adapter = twilioAdapter({
  // Must be the EXACT public URL configured on the Twilio webhook, including any
  // query string — Twilio signs this precise string.
  url: "https://app.example.com/hooks/twilio",
  onEvent: ({ payload }) =>
    payload.MessageStatus === "delivered"
      ? { task: "supportDataOps.onDelivery", args: [{ sid: payload.MessageSid }] }
      : null,
});
```

### Exact public URL requirement

Twilio computes the signature over the URL you configured, verbatim. If a proxy,
load balancer, or ingress rewrites the scheme (`http` vs `https`), host, path, or
query string before your server sees it, validation will fail even for genuine
requests. Configure the adapter with the same canonical URL Twilio calls, and
strip or account for any proxy rewriting. For form webhooks the signature also
depends on the exact set of POST parameters; for JSON webhooks it depends on the
exact raw body, so verify **before** parsing or re-serializing.

You can also verify inside a durable task with `twilio.verifyWebhook`, which
reads `TWILIO_AUTH_TOKEN` lazily and returns `{ valid: boolean }`.

## Testing

```bash
pnpm -C packages/tasks-twilio test        # Tier 1: hermetic unit tests (no secrets, no network)
pnpm -C packages/tasks-twilio build
pnpm -C packages/tasks-twilio typecheck

# Tier 2: opt-in live reads (never sends, cancels, replies, or verifies):
RUN_LIVE=1 pnpm -C packages/tasks-twilio test:live
# needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_LIVE_MESSAGE_SID
```
