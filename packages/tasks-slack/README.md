# @render-lab/tasks-slack

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 10/10 operations passed live checks, 10 on Render. Latest 2026-12-14. Results may predate this release.
> Hosted checks used a connector. Direct bot reactions and uploads remain unverified.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/slack/#verification)

**Before running these operations**

- `slack.postMessage`, `slack.scheduleMessage`, `slack.openThread`, `slack.updateMessage`, `slack.uploadFile` — Messages and files can notify or expose data to channel members. Use a private test channel and check delivery before retrying.
- `slack.listChannelHistory` — Channel history can contain private conversations. Limit the number of messages and keep their content out of logs.
<!-- verification:end -->

Durable Slack tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { postMessage } from "@render-lab/tasks-slack";
```

| Task                 | Input                          | Output                        | Transport   |
| -------------------- | ------------------------------ | ----------------------------- | ----------- |
| `slack.postMessage`  | `{ text, title?, context?, markdown?, blocks?, attachments?, channel?, username?, unfurlLinks?, unfurlMedia? }` | `{ delivered, channel? }` | webhook |
| `slack.openThread`   | `{ channel, text }`            | `{ channel, ts }`             | Web API     |
| `slack.updateMessage`| `{ channel, ts, text, blocks? }` | `{ channel, ts }`           | Web API     |
| `slack.awaitReaction`| `{ channel, ts, emoji? }`      | `{ channel, ts, emoji, users }` | Web API |
| `slack.uploadFile`   | `{ channel, filename, content, title?, threadTs? }` | `{ fileId, permalink? }` | Web API |
| `slack.awaitReply`   | `{ channel, threadTs }`        | `{ channel, threadTs, user, text, ts }` | Web API |
| `slack.addReaction`  | `{ channel, ts, emoji }`       | `{ ok }`                      | Web API     |
| `slack.scheduleMessage`| `{ channel, text, postAt }`  | `{ scheduledMessageId, channel, postAt }` | Web API |
| `slack.listChannelHistory`| `{ channel, limit? }`     | `[{ ts, user, text }]`        | Web API     |
| `slack.getPermalink` | `{ channel, ts }`              | `{ permalink }`               | Web API     |

`postMessage` posts to a Slack **incoming webhook**. Pass `title`, `context`, and `markdown` to render a Slack-native Block Kit message without writing raw blocks. Pass `blocks` when you need full Block Kit control. Keep `text` as the fallback for notifications, accessibility, and clients that don't render blocks. If `SLACK_WEBHOOK_URL` is unset, the task logs to the console and returns `delivered: false`, so the demo runs end-to-end with zero Slack setup. A non-2xx response throws. Set `unfurlLinks: false` to suppress Slack's preview cards for links, and `unfurlMedia: false` to suppress inline images and video. Both are unset by default, which leaves Slack's own unfurling behavior in place.

> With incoming webhooks the destination channel is fixed by the webhook itself; `channel` is informational (used in the console fallback and echoed back).

The other Web API tasks require a bot token (`SLACK_BOT_TOKEN`). They post/edit threaded messages, upload file snippets, add reactions, schedule messages, read channel history, resolve permalinks, and — with `awaitReaction` and `awaitReply` — durably wait for a human to react or reply.

### Durable human-in-the-loop: `slack.awaitReaction` & `slack.awaitReply`

`awaitReaction` and `awaitReply` are **poll-with-retry** tasks. SDK 1.0 has no native sleep/await, so the task throws when the awaited reaction/reply is not yet present, and the durable `AWAIT_RETRY` policy (poll ~every 10s for up to ~1h) re-runs it until a human acts. For `awaitReaction`, pass `emoji` (a name without colons, e.g. `white_check_mark`) to wait for a specific reaction, or omit it to resolve on any reaction. For `awaitReply`, pass the thread anchor `threadTs`; it resolves with the first reply posted under that thread. The run parks on these tasks across restarts.

## Install

```bash
pnpm add @render-lab/tasks-slack @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it calls Slack (webhook and Web API) with the built-in `fetch`.

## Environment contract

| Variable            | Required | Purpose                                                        |
| ------------------- | -------- | -------------------------------------------------------------- |
| `SLACK_WEBHOOK_URL` | optional | Slack incoming webhook URL for `postMessage`. If unset, messages log to console. |
| `SLACK_BOT_TOKEN`   | required for Web API tasks | Bot token (`xoxb-…`) for the Web API tasks (`openThread`, `updateMessage`, `awaitReaction`, `uploadFile`, `awaitReply`, `addReaction`, `scheduleMessage`, `listChannelHistory`, `getPermalink`). Read lazily on first call; the port throws a clear error if unset. |
| `SLACK_SIGNING_SECRET` | required for the webhook adapter | Slack app signing secret used by `@render-lab/tasks-slack/webhooks` to verify inbound Events API requests. Read lazily inside `verify()`, never at import. |

Uploads require `files:write`. The client requests a signed URL with the UTF-8
byte count, posts the bytes without the bot token, then calls
`files.completeUploadExternal` for the target channel and optional thread.

## Inbound webhooks

`@render-lab/tasks-slack/webhooks` exports a registration-free adapter for verifying Slack Events API requests in a `@render-lab/triggers` server (see [ADR-0017](../../docs/adr/0017-vendor-packs-own-webhook-adapters.md)). It imports only types plus `node:crypto` — it never registers a task or reads a secret at import.

```ts
import { slackAdapter } from "@render-lab/tasks-slack/webhooks";

slackAdapter({
  // secret defaults to SLACK_SIGNING_SECRET
  onEvent: ({ type, payload }) =>
    type === "app_mention"
      ? { task: "triage.onMention", args: [{ channel: payload.event?.channel }] }
      : null,
});
```

`verify` checks `x-slack-signature` (`v0=<hex>`) against HMAC-SHA256 over `v0:${timestamp}:${rawBody}` in constant time, using `x-slack-request-timestamp`. `map` derives the event type from the Events API `event.type` (falling back to the top-level `type`) and calls `onEvent`; return `null` to ignore an event.

## Extending & testing

`postMessage` exports its raw `postMessageImpl`, which depends on a `SlackPort`. `webhookPort` accepts an injected `fetchImpl` and `env`, so both the impl and the transport unit-test without network access:

```ts
import { webhookPort } from "@render-lab/tasks-slack";

const port = webhookPort({ env: {} });          // no webhook -> console fallback
await port.post({ text: "hi" });                 // returns false
```

Run the tests with `pnpm -C packages/tasks-slack test`.

## Uncertain delivery

`slack.postMessage`, `slack.uploadFile` run with automatic task retries disabled.
A timeout can occur after the provider accepts a write. Check the destination
before retrying manually or replaying a parent workflow.
