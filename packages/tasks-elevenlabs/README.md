# @render-lab/tasks-elevenlabs

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/elevenlabs/#verification)

**Before running these operations**

- `elevenlabs.cloneVoice`, `elevenlabs.transformVoice`, `elevenlabs.createSpeech` — Use only voices and recordings you have permission to use. Check the selected voice and cost before generating audio.
- `elevenlabs.deleteDubbing`, `elevenlabs.deleteVoice` — Confirm the voice or dubbing ID and save any required exports before deletion.
<!-- verification:end -->

Durable [ElevenLabs](https://elevenlabs.io) voice and audio tasks for [Render Workflows](https://render.com/docs/workflows).

This pack wraps the official `@elevenlabs/elevenlabs-js` SDK with vendor retries turned off (`{ maxRetries: 0 }` on every request), so each attempt is one observable durable run and the baked-in retry policy is the single source of truth (ADR-0005). Binary audio never crosses a task boundary as a `Buffer`, stream, or SDK object — it crosses only as the shared bounded-media handoff from [`@render-lab/media-contract`](../media-contract) (ADR-0003, ADR-0021): a URL/data-URI input source or a URL/base64/uploaded result.

## Install

```bash
pnpm add @render-lab/tasks-elevenlabs
```

`@renderinc/sdk` is a peer dependency that accepts any 1.x. `@render-lab/triggers` is an optional peer, needed only for the webhook adapter.

## Import

```ts
import {
  listVoices,
  cloneVoice,
  deleteVoice,
  createSpeech,
  transformVoice,
  createSoundEffect,
  isolateAudio,
  createDubbing,
  getDubbing,
  awaitDubbing,
  exportDubbing,
  deleteDubbing,
} from "@render-lab/tasks-elevenlabs";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

Importing the package root registers all 12 `elevenlabs.*` tasks with the Workflows `TaskRegistry` as a side effect. The `./webhooks` subpath is registration-free and is **not** re-exported here (ADR-0017).

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `elevenlabs.listVoices` | `ListVoicesInput` | `ListVoicesResult` | read (3× backoff) |
| `elevenlabs.cloneVoice` | `CloneVoiceInput` | `CloneVoiceResult` | none (0 retries) |
| `elevenlabs.deleteVoice` | `DeleteVoiceInput` | `DeleteVoiceResult` | read (3× backoff) |
| `elevenlabs.createSpeech` | `CreateSpeechInput` | `CreateSpeechResult` | none (0 retries) |
| `elevenlabs.transformVoice` | `TransformVoiceInput` | `TransformVoiceResult` | none (0 retries) |
| `elevenlabs.createSoundEffect` | `CreateSoundEffectInput` | `CreateSoundEffectResult` | none (0 retries) |
| `elevenlabs.isolateAudio` | `IsolateAudioInput` | `IsolateAudioResult` | none (0 retries) |
| `elevenlabs.createDubbing` | `CreateDubbingInput` | `CreateDubbingResult` | none (0 retries) |
| `elevenlabs.getDubbing` | `GetDubbingInput` | `GetDubbingResult` | read (3× backoff) |
| `elevenlabs.awaitDubbing` | `AwaitDubbingInput` | `AwaitDubbingResult` | await (poll every 10s up to 1h) |
| `elevenlabs.exportDubbing` | `ExportDubbingInput` | `ExportDubbingResult` | read (3× backoff) |
| `elevenlabs.deleteDubbing` | `DeleteDubbingInput` | `DeleteDubbingResult` | read (3× backoff) |

**Why these retry classes:**

- **Read (`ELEVENLABS_READ_RETRY`)** — `listVoices`, `getDubbing`, `exportDubbing`, and the normalized deletes retry transient 5xx / rate limits with exponential backoff. Deletes are safe to retry because the port normalizes an already-missing resource (404) to success, so a replay converges rather than failing.
- **None (`ELEVENLABS_NO_RETRY`)** — the five billable generation/create operations (`cloneVoice`, `createSpeech`, `transformVoice`, `createSoundEffect`, `isolateAudio`) plus `createDubbing` get **zero retries**: a replay could duplicate a resource or double-charge for generation. Resume a dubbing job through its ID instead of re-triggering.
- **Await (`ELEVENLABS_AWAIT_DUBBING_RETRY`)** — `awaitDubbing` is a durable wait. SDK 1.0 has no native sleep, so it polls by throwing: still `queued`/`dubbing` → throw a progress error the fixed-interval retry re-runs; `failed` → throw a terminal error so a failure is never retried as ordinary progress; `dubbed` → return. Status handling is exhaustive over `DubbingStatus`.

There is no ElevenLabs cancel endpoint in this surface. Cleanup uses `deleteDubbing` — do not expect a `cancelDubbing`.

## Dubbing lifecycle example

`createDubbing` triggers the job; `awaitDubbing` blocks on it; `exportDubbing` pulls the finished track; `deleteDubbing` cleans up:

```ts
const { dubbingId } = await ctx.run(createDubbing, {
  source: { kind: "url", url: "https://cdn.example.com/clip.mp4" },
  targetLanguage: "es",
  name: "launch-clip",
});

await ctx.run(awaitDubbing, { dubbingId });

const { media } = await ctx.run(exportDubbing, {
  dubbingId,
  targetLanguage: "es",
  destination: {
    kind: "signedPut",
    reference: "dubs/launch-clip-es.mp3",
    url: signedPutUrl,
    maxBytes: 25_000_000,
  },
});
// media.kind === "uploaded", media.reference === "dubs/launch-clip-es.mp3"

await ctx.run(deleteDubbing, { dubbingId });
```

## Media handoff example

Every generated-media task (`createSpeech`, `transformVoice`, `createSoundEffect`, `isolateAudio`, `exportDubbing`) accepts an optional `MediaDelivery`:

```ts
// Large output → stream straight to a signed PUT destination, get back a reference.
const { media } = await ctx.run(createSpeech, {
  text: longScript,
  voiceId,
  destination: {
    kind: "signedPut",
    reference: "narration/chapter-1.mp3",
    url: signedPutUrl,
    maxBytes: 10_485_760,
  },
});
// { kind: "uploaded", reference: "narration/chapter-1.mp3", metadata: { ... } }

// Small output, no destination → bounded base64 inline.
const { media: clip } = await ctx.run(createSpeech, {
  text: "Welcome back.",
  voiceId,
  maxInlineBytes: 262_144,
});
// { kind: "base64", base64: "...", metadata: { byteCount, truncated: false } }
```

Source audio (`cloneVoice.samples`, `transformVoice.source`, `isolateAudio.source`, `createDubbing.source`) is a `MediaSource` — an HTTPS URL or a bounded data URI. A URL dubbing source is passed straight through as `sourceUrl` (no fetch); multipart-only operations fetch or decode the source under `maxSourceBytes` and reject an oversized source **before** any SDK call.

## Payload limits and the 4 MB cap

Workflow arguments and results must stay under the 4 MB platform limit, so this pack never returns raw binary:

- **Inline base64 results are capped at 1 MiB** (`MAX_INLINE_MEDIA_BYTES = 1_048_576`). Output above that limit with no `destination` is rejected with guidance to supply a signed PUT destination — media is **never** truncated (`metadata.truncated` is always `false`; a partial audio file is never returned).
- **Destination uploads** stream to the signed PUT under the destination's own `maxBytes`, reject once exceeded, and return only the caller-chosen `reference` — the signed URL is never echoed back in the result or in an error.
- **Source transfers** are bounded by `maxSourceBytes` (default `DEFAULT_TRANSFER_MAX_BYTES = 104_857_600`), enforced before the SDK is called.

**Temporary URL caveat:** ElevenLabs-hosted media URLs can expire. Prefer a signed PUT destination you control, or export inline and persist it yourself, rather than storing an upstream URL long-term.

## Environment contract

Credentials are read **lazily on first use, never at import** (ADR-0007). Constructing the default port does not require any variable; the first task call that needs the key throws a clear error if it is unset.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ELEVENLABS_API_KEY` | Yes, for tasks | Authenticates ElevenLabs API calls |
| `ELEVENLABS_WEBHOOK_SECRET` | Yes, for webhooks | Verifies HMAC webhook signatures |

## Webhooks

The registration-free `./webhooks` subpath provides a signed-adapter for ElevenLabs callbacks. It imports only `node:crypto` and `@render-lab/triggers` types — no package root, no `task()`, no SDK client, no credential read at import (ADR-0017). The secret is read inside `verify()` only.

The `ElevenLabs-Signature` header carries `t=<unix>,v0=<hex>`, where the signature is `HMAC-SHA256(secret, "<t>.<rawBody>")`. The adapter verifies it in constant time and rejects a timestamp more than `toleranceSeconds` (default 1,800) from now, in either direction, so a captured request cannot be replayed indefinitely.

```ts
import { elevenLabsAdapter } from "@render-lab/tasks-elevenlabs/webhooks";

export const adapter = elevenLabsAdapter({
  // secret defaults to ELEVENLABS_WEBHOOK_SECRET
  onEvent: ({ type, payload }) =>
    type === "dubbing.completed"
      ? { task: "elevenlabs.exportDubbing", args: [payload.data] }
      : null,
});
```

## Testing

```bash
pnpm -C packages/tasks-elevenlabs build
pnpm -C packages/tasks-elevenlabs test        # Tier 1: hermetic, no secrets/network
pnpm -C packages/tasks-elevenlabs typecheck
pnpm -C packages/tasks-elevenlabs test:live   # Tier 2: needs RUN_LIVE=1 + ELEVENLABS_API_KEY
```

The Tier 2 suite (`test/tasks.live.test.ts`) is guarded by `describe.skipIf(!process.env.RUN_LIVE)`. The nonbillable `listVoices` read runs whenever `RUN_LIVE=1`; billable generation additionally requires `RUN_LIVE_BILLABLE=1`.
