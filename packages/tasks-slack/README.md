# @render-lab/tasks-slack

Durable Slack tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { postMessage } from "@render-lab/tasks-slack";
```

| Task                 | Input                          | Output                        | Transport   |
| -------------------- | ------------------------------ | ----------------------------- | ----------- |
| `slack.postMessage`  | `{ text, title?, context?, markdown?, blocks?, attachments?, channel?, username? }` | `{ delivered, channel? }` | webhook |
| `slack.openThread`   | `{ channel, text }`            | `{ channel, ts }`             | Web API     |
| `slack.updateMessage`| `{ channel, ts, text, blocks? }` | `{ channel, ts }`           | Web API     |
| `slack.awaitReaction`| `{ channel, ts, emoji? }`      | `{ channel, ts, emoji, users }` | Web API |
| `slack.uploadFile`   | `{ channel, filename, content, title?, threadTs? }` | `{ fileId, permalink? }` | Web API |
| `slack.awaitReply`   | `{ channel, threadTs }`        | `{ channel, threadTs, user, text, ts }` | Web API |
| `slack.addReaction`  | `{ channel, ts, emoji }`       | `{ ok }`                      | Web API     |
| `slack.scheduleMessage`| `{ channel, text, postAt }`  | `{ scheduledMessageId, channel, postAt }` | Web API |
| `slack.listChannelHistory`| `{ channel, limit? }`     | `[{ ts, user, text }]`        | Web API     |
| `slack.getPermalink` | `{ channel, ts }`              | `{ permalink }`               | Web API     |

`postMessage` posts to a Slack **incoming webhook**. Pass `title`, `context`, and `markdown` to render a Slack-native Block Kit message without writing raw blocks. Pass `blocks` when you need full Block Kit control. Keep `text` as the fallback for notifications, accessibility, and clients that don't render blocks. If `SLACK_WEBHOOK_URL` is unset, the task logs to the console and returns `delivered: false`, so the demo runs end-to-end with zero Slack setup. A non-2xx response throws, so the durable task retry handles transient failures.

> With incoming webhooks the destination channel is fixed by the webhook itself; `channel` is informational (used in the console fallback and echoed back).

The other Web API tasks require a bot token (`SLACK_BOT_TOKEN`). They post/edit threaded messages, upload file snippets, add reactions, schedule messages, read channel history, resolve permalinks, and — with `awaitReaction` and `awaitReply` — durably wait for a human to react or reply.

### Durable human-in-the-loop: `slack.awaitReaction` & `slack.awaitReply`

`awaitReaction` and `awaitReply` are **poll-with-retry** tasks. SDK 0.6.0 has no native sleep/await, so the task throws when the awaited reaction/reply is not yet present, and the durable `AWAIT_RETRY` policy (poll ~every 10s for up to ~1h) re-runs it until a human acts. For `awaitReaction`, pass `emoji` (a name without colons, e.g. `white_check_mark`) to wait for a specific reaction, or omit it to resolve on any reaction. For `awaitReply`, pass the thread anchor `threadTs`; it resolves with the first reply posted under that thread. The run parks on these tasks across restarts — the durable wait, made concrete.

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

## Extending & testing

`postMessage` exports its raw `postMessageImpl`, which depends on a `SlackPort`. `webhookPort` accepts an injected `fetchImpl` and `env`, so both the impl and the transport unit-test without network access:

```ts
import { webhookPort } from "@render-lab/tasks-slack";

const port = webhookPort({ env: {} });          // no webhook -> console fallback
await port.post({ text: "hi" });                 // returns false
```

Run the tests with `pnpm -C packages/tasks-slack test`.
