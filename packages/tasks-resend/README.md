# @render-lab/tasks-resend

Durable [Resend](https://resend.com) email tasks for [Render Workflows](https://render.com/docs/workflows).
Email is **vendor-first** ([ADR-0016](../../docs/adr/0016-transactional-comms-vendor-first.md)):
this is the Resend pack, not a generic email capability. Other providers (SendGrid, Postmark)
get their own packs.

```ts
import { send } from "@render-lab/tasks-resend";
```

| Task                | Input                                                       | Output                                    | Transport            |
| ------------------- | ----------------------------------------------------------- | ----------------------------------------- | -------------------- |
| `resend.send`       | `{ to, from, subject, text?, html?, replyTo?, headers? }`   | `{ id, delivered }`                       | Resend (console fallback) |
| `resend.template`   | `{ subject, body, data? }`                                  | `{ subject, text, html }`                 | pure (no I/O)        |
| `resend.awaitReply` | `{ toAddress, correlationId, sinceISO? }`                   | `{ replied, from, text, receivedAt }`     | injected inbox port  |

`send` posts to **Resend** (`https://api.resend.com/emails`) via the built-in `fetch`. If `RESEND_API_KEY` is unset, the task logs to the console and returns `{ id: null, delivered: false }`, so a demo workflow runs end-to-end with zero email setup — only "real delivery vs. not" changes when you add the secret (mirrors the Slack webhook fallback). A non-ok Resend response throws, so the durable task retry handles transient failures.

`template` renders `{{var}}` placeholders in the subject and body into a plain-text `text` and a minimal, HTML-escaped `html` (one `<p>` per non-empty line). It is pure — no network, no retry.

### Durable human-in-the-loop: `resend.awaitReply`

`awaitReply` is a **poll-with-retry** task. SDK 0.6.0 has no native sleep/await, so the task throws when no matching reply is present yet, and the durable `AWAIT_REPLY_RETRY` policy (poll ~every 15s for up to ~1h) re-runs it until a human replies. The run parks on this task across restarts — the durable wait, made concrete.

> **POC limitation:** there is no default inbox provider. `awaitReply` requires an injected `deps.inbox` (an `InboxPort`) and throws a clear "no inbox configured" error until one is supplied. Wire your IMAP/webhook/provider inbox to the `InboxPort.findReply` seam.

## Install

```bash
pnpm add @render-lab/tasks-resend @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it calls Resend with the built-in `fetch`.

## Environment contract

| Variable         | Required | Purpose                                                                                  |
| ---------------- | -------- | ---------------------------------------------------------------------------------------- |
| `RESEND_API_KEY` | optional | Resend API key for `resend.send`. If unset, messages log to console (`delivered: false`). Read lazily on first call. |

## Extending & testing

`send` exports its raw `sendImpl`, which depends on an `EmailPort`. `resendPort` accepts an injected `fetchImpl` and `env`, so both the impl and the transport unit-test without network access:

```ts
import { resendPort } from "@render-lab/tasks-resend";

const port = resendPort({ env: {} });           // no key -> console fallback
await port.send({ to: "a@b.co", from: "me@x.co", subject: "hi" }); // { id: null, delivered: false }
```

Run the tests with `pnpm -C packages/tasks-resend test`.
