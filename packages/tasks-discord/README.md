# @render-lab/tasks-discord

Durable Discord tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { postMessage } from "@render-lab/tasks-discord";
```

| Task                   | Input                                      | Output                                | Transport |
| ---------------------- | ------------------------------------------ | ------------------------------------- | --------- |
| `discord.postMessage`  | `{ channelId, content, components? }`      | `{ messageId, channelId }`            | REST      |
| `discord.createThread` | `{ channelId, name, messageId? }`          | `{ threadId }`                        | REST      |
| `discord.awaitButton`  | `{ messageId, customId? }`                 | `{ clicked, userId, customId }`       | poll      |

`postMessage` and `createThread` call the Discord REST API (`https://discord.com/api/v10`) with a **bot token**. Pass `components` (Discord action rows) to attach buttons to a message. `createThread` starts a thread on a channel, or from an existing message when `messageId` is set. The token is read lazily on first call; if `DISCORD_BOT_TOKEN` is unset the port throws a clear error. A non-2xx response throws, so the durable task retry handles transient failures and rate limits.

### Durable human-in-the-loop: `discord.awaitButton`

`awaitButton` is a **poll-with-retry** task. SDK 0.6.0 has no native sleep/await, so the task throws when no matching button click has been recorded yet, and the durable `AWAIT_BUTTON_RETRY` policy (poll ~every 10s for up to ~1h) re-runs it until a human clicks. Pass `customId` to wait for a specific button, or omit it to resolve on any click. The run parks on this task across restarts — the durable wait, made concrete.

A standalone bot cannot recover past button-click interactions from the REST API — a gateway/interaction endpoint must record them somewhere the task can read. So there is **no default** interaction source (POC limitation, mirrors `email.awaitReply`); inject `deps.interactions` with an `InteractionPort`. Without it, `awaitButton` fails close with a clear "no interaction source configured" error.

## Install

```bash
pnpm add @render-lab/tasks-discord @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it calls the Discord REST API with the built-in `fetch`.

## Environment contract

| Variable            | Required | Purpose                                                                 |
| ------------------- | -------- | ----------------------------------------------------------------------- |
| `DISCORD_BOT_TOKEN` | required | Bot token for `postMessage` and `createThread`. Read lazily on first call; the port throws a clear error if unset. |

`discord.awaitButton` reads no environment variable — it depends on an injected `InteractionPort` (see above).

## Extending & testing

Each task exports its raw `*Impl`, which depends on a `DiscordPort` (and, for `awaitButton`, an `InteractionPort`). `botPort` accepts an injected `fetchImpl` and `env`, so both the impls and the transport unit-test without network access:

```ts
import { botPort } from "@render-lab/tasks-discord";

const port = botPort({ env: { DISCORD_BOT_TOKEN: "test" }, fetchImpl: fakeFetch });
await port.postMessage("c1", "hi");
```

Run the tests with `pnpm -C packages/tasks-discord test`.
