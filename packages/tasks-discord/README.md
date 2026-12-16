# @render-lab/tasks-discord

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 8 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/discord/#verification)

**Before running these operations**

- `discord.createThread`, `discord.createWebhookMessage`, `discord.editMessage`, `discord.postMessage` — Messages can ping real users. Use a private test channel and check mentions before posting.
<!-- verification:end -->

Durable Discord tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { postMessage } from "@render-lab/tasks-discord";
```

| Task                          | Input                                             | Output                          | Transport |
| ----------------------------- | ------------------------------------------------- | ------------------------------- | --------- |
| `discord.postMessage`         | `{ channelId, content, components? }`             | `{ messageId, channelId }`      | REST      |
| `discord.editMessage`         | `{ channelId, messageId, content, components? }`  | `{ id }`                        | REST      |
| `discord.addReaction`         | `{ channelId, messageId, emoji }`                 | `{ ok }`                        | REST      |
| `discord.listMessages`        | `{ channelId, limit? }`                           | `{ id, authorId, content, timestamp }[]` | REST |
| `discord.createThread`        | `{ channelId, name, messageId? }`                 | `{ threadId }`                  | REST      |
| `discord.createWebhookMessage`| `{ webhookUrl, content, username? }`              | `{ ok }`                        | webhook   |
| `discord.awaitButton`         | `{ messageId, customId? }`                         | `{ clicked, userId, customId }` | poll      |
| `discord.awaitReaction`       | `{ channelId, messageId, emoji, userId? }`        | `{ reacted, userId }`           | poll      |

`postMessage`, `editMessage`, `addReaction`, `listMessages`, `createThread`, and `awaitReaction` call the Discord REST API (`https://discord.com/api/v10`) with a **bot token**. Pass `components` (Discord action rows) to attach buttons to a message; `editMessage` replaces them. `emoji` is a unicode emoji or a custom emoji as `name:id` (URL-encoded for you). `listMessages` reads recent messages (Discord caps `limit` at 100, defaults to 50). `createThread` starts a thread on a channel, or from an existing message when `messageId` is set. The token is read lazily on first call; if `DISCORD_BOT_TOKEN` is unset the port throws a clear error. A non-2xx response throws, so the durable task retry handles transient failures and rate limits.

`createWebhookMessage` posts to an **arbitrary Discord webhook URL** rather than the bot API, so it needs no bot token — the URL itself carries the credential. Pass `username` to override the webhook's display name for that message.

### Durable human-in-the-loop: `discord.awaitButton`

`awaitButton` is a **poll-with-retry** task. SDK 1.0 has no native sleep/await, so the task throws when no matching button click has been recorded yet, and the durable `AWAIT_BUTTON_RETRY` policy (poll ~every 10s for up to ~1h) re-runs it until a human clicks. Pass `customId` to wait for a specific button, or omit it to resolve on any click. The run parks on this task across restarts.

A standalone bot cannot recover past button-click interactions from the REST API — a gateway/interaction endpoint must record them somewhere the task can read. So there is **no default** interaction source (POC limitation, mirrors `email.awaitReply`); inject `deps.interactions` with an `InteractionPort`. Without it, `awaitButton` fails close with a clear "no interaction source configured" error.

### Durable human-in-the-loop: `discord.awaitReaction`

`awaitReaction` is the same **poll-with-retry** shape as `awaitButton`, but — unlike button clicks — reactions **are** readable from the REST API, so it needs no injected interaction store. It polls the message's reactions (`GET .../reactions/{emoji}`) via the bot token every ~10s for up to ~1h (`AWAIT_REACTION_RETRY`), throwing until someone has reacted with `emoji`. Pass `userId` to wait for a specific user, or omit it to resolve on any reactor.

## Install

```bash
pnpm add @render-lab/tasks-discord @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it calls the Discord REST API with the built-in `fetch`.

## Environment contract

| Variable            | Required | Purpose                                                                 |
| ------------------- | -------- | ----------------------------------------------------------------------- |
| `DISCORD_BOT_TOKEN` | required | Bot token for the REST tasks (`postMessage`, `editMessage`, `addReaction`, `listMessages`, `createThread`, `awaitReaction`). Read lazily on first call; the port throws a clear error if unset. |

`discord.awaitButton` reads no environment variable — it depends on an injected `InteractionPort` (see above). `discord.createWebhookMessage` reads no environment variable either — the webhook URL carries its own credential.

## Extending & testing

Each task exports its raw `*Impl`, which depends on a `DiscordPort` (and, for `awaitButton`, an `InteractionPort`). `botPort` accepts an injected `fetchImpl` and `env`, so both the impls and the transport unit-test without network access:

```ts
import { botPort } from "@render-lab/tasks-discord";

const port = botPort({ env: { DISCORD_BOT_TOKEN: "test" }, fetchImpl: fakeFetch });
await port.postMessage("c1", "hi");
```

Run the tests with `pnpm -C packages/tasks-discord test`.
