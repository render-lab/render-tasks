# ADR-0016: Transactional comms (email, SMS, push) are vendor-first

- **Status:** Accepted
- **Date:** 2026-07-09
- **Deciders:** Raph

## Context

[ADR-0013](0013-vendor-first-package-shape.md) made vendor packs the default but kept a closed
list of capability exceptions that included **`tasks-email`** ("transactional delivery"),
calling it out as a borderline judgment call. It did not yet address **SMS** or **push**; the
implied default for a new comms channel would be a generic capability (`tasks-sms`,
`tasks-push`) behind swappable drivers.

In practice the transactional-comms providers behave like every other vendor pack, not like a
commodity:

- **You choose them for their object model, not a lowest-common-denominator "send".** Resend
  has broadcasts / audiences / domains / React email; Twilio has messaging services, verify,
  and delivery callbacks; FCM / OneSignal / Expo have topics, device tokens, and channels. A
  shared `send(to, body)` surface throws away the reason you picked the provider.
- **Partnership & GTM.** "The official Resend / Twilio task pack for Render Workflows" is a
  co-marketable, ownable unit — the same argument ADR-0013 makes for vendor packs generally.
- **The "swap" demand is weak.** Teams rarely hot-swap their email/SMS/push provider behind a
  facade; they commit to one and use its features.

The shipped `tasks-email` pack (Resend driver + console fallback + `template` + `awaitReply`)
is really a Resend pack wearing a capability label.

## Decision

**Transactional communications — email, SMS, and push — are vendor-first.** There is **no**
generic `tasks-email` / `tasks-sms` / `tasks-push` capability. Each provider is its own vendor
pack, full-fidelity to its API:

- **Email:** `tasks-resend` (and `tasks-sendgrid`, `tasks-postmark`, … as needed).
- **SMS:** `tasks-twilio` (and `tasks-vonage`, `tasks-messagebird`, …).
- **Push:** `tasks-fcm`, `tasks-onesignal`, `tasks-expo`, `tasks-apns`, …

This **removes `tasks-email` from ADR-0013's closed capability exception list** and supersedes
its email carve-out. The list now holds only genuine commodities with real swap-demand and an
honest shared interface: `tasks-llm`, `tasks-embed`, `tasks-storage`, `tasks-http`,
`tasks-scrape`, plus the orchestration primitives (`tasks-agent`, `tasks-eval`, `tasks-mcp`,
native `tasks-rag`). ADR-0013's "capability facade only on real swap-demand, never
speculatively" clause still applies: a thin `notify.*` facade over the vendor packs can be
added later **if** that demand actually shows up.

### Migration (done)

The shipped **`tasks-email` → `tasks-resend`** rename is complete: package dir + `@render-lab/*`
name, task names `email.*` → **`resend.*`** (vendor-as-namespace, so `tasks-sendgrid` /
`tasks-postmark` can coexist without a task-name collision — ADR-0002), and the one example
dependent (`examples/order-ops`) updated. Exported symbols (`send`, `sendImpl`, `SendInput`, …)
kept their names, so caller code changed only its import path. `tasks-resend`'s target surface
grows past send/template/awaitReply into Resend's real object model (broadcasts, audiences,
contacts, domains) — see the [roadmap](../task-surface-roadmap.md).

### Rejected alternatives

- **Keep `tasks-email` as a capability** and add `tasks-sms` / `tasks-push` capabilities.
  Rejected: it's the capability-first framing ADR-0013 already moved away from, and it buries
  each provider's differentiated features behind a thin `send`.
- **A single `tasks-notify` capability spanning email/SMS/push.** Rejected as even more
  lossy — the three channels don't share an honest object model, let alone the providers within
  each. (A *facade* over vendor packs remains a later option if swap-demand appears.)

## Consequences

- One more borderline commodity leaves the capability list; the list is now tighter and easier
  to defend with the "choose vs swap" tell.
- More, smaller, independently ownable comms packs — consistent with ADR-0013's expected shape.
- A concrete follow-up: rename `tasks-email` → `tasks-resend` and expand its surface. Until
  then, `tasks-email` remains the shipped name and the docs note the pending rename.
- A future contributor adding a comms channel builds a **vendor pack**, not a capability;
  proposing a comms *capability* requires a new ADR.

## References

- [ADR-0013](0013-vendor-first-package-shape.md) — vendor-first; this removes its `tasks-email`
  exception and forecloses `tasks-sms`/`tasks-push` capabilities.
- [`catalog.md`](../../catalog.md), [`docs/task-surface-roadmap.md`](../task-surface-roadmap.md) — updated to match.
