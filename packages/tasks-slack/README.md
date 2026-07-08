# @render-lab/tasks-slack

Durable Slack tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { postMessage } from "@render-lab/tasks-slack";
```

| Task                | Input                          | Output                        |
| ------------------- | ------------------------------ | ----------------------------- |
| `slack.postMessage` | `{ text, title?, context?, markdown?, blocks?, attachments?, channel?, username? }` | `{ delivered, channel? }` |

Posts to a Slack **incoming webhook**. Pass `title`, `context`, and `markdown` to render a Slack-native Block Kit message without writing raw blocks. Pass `blocks` when you need full Block Kit control. Keep `text` as the fallback for notifications, accessibility, and clients that don't render blocks. If `SLACK_WEBHOOK_URL` is unset, the task logs to the console and returns `delivered: false`, so the demo runs end-to-end with zero Slack setup. A non-2xx response throws, so the durable task retry handles transient failures.

> With incoming webhooks the destination channel is fixed by the webhook itself; `channel` is informational (used in the console fallback and echoed back).

## Install

```bash
pnpm add @render-lab/tasks-slack @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it posts JSON with the built-in `fetch`.

## Environment contract

| Variable            | Required | Purpose                                                        |
| ------------------- | -------- | -------------------------------------------------------------- |
| `SLACK_WEBHOOK_URL` | optional | Slack incoming webhook URL. If unset, messages log to console. |

## Extending & testing

`postMessage` exports its raw `postMessageImpl`, which depends on a `SlackPort`. `webhookPort` accepts an injected `fetchImpl` and `env`, so both the impl and the transport unit-test without network access:

```ts
import { webhookPort } from "@render-lab/tasks-slack";

const port = webhookPort({ env: {} });          // no webhook -> console fallback
await port.post({ text: "hi" });                 // returns false
```

Run the tests with `pnpm -C packages/tasks-slack test`.
