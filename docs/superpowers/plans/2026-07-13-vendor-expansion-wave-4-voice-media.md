# Vendor Expansion Wave 4: Voice and Media Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> `superpowers:subagent-driven-development` (recommended) or
> `superpowers:executing-plans` to implement this plan task by task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared bounded-media handoff contract, 12 durable tasks each for
ElevenLabs, Replicate, and Cloudinary, and a hermetic AI media pipeline example.

**Architecture:** A registration-free `@render-lab/media-contract` package owns
the vendor-neutral media shapes and builds on the generic bounded-output helpers
added to `tasks-core` in Wave 2. Each vendor pack owns its SDK adapter, DTO
mapping, transfer behavior, retry policy, and signed webhook adapter. The
example passes URL media from Replicate to Cloudinary and uses the bounded
base64 path for a short ElevenLabs narration before persisting it to Cloudinary.

**Tech stack:** TypeScript 7.0.2, Node.js types 26.1.1, pnpm workspaces, Vitest
4.1.10, Render Workflows SDK 0.6.0, `@elevenlabs/elevenlabs-js` 2.57.0,
`replicate` 1.4.0, and `cloudinary` 2.10.0.

## Global constraints

- Keep `@renderinc/sdk` at exactly `0.6.0` in peer and development dependencies.
- Use `typescript: ^7.0.2`, `@types/node: ^26.1.1`, and `vitest: ^4.1.10`
  in every new package. Examples also use `tsx: ^4.23.0`.
- Use Node.js 20.18.1 or later.
- Use one namespaced task per file and export both the wrapped task and raw
  `*Impl`.
- Pass only JSON-serializable DTOs across task boundaries.
- Inject a vendor port and construct each default SDK client lazily.
- Disable vendor retries. Durable retry policies in each pack's `retry.ts` are
  the only request retries.
- Read credentials only on first use.
- Keep Tier 1 tests hermetic, with no secrets or network access.
- Put webhook adapters behind registration-free `./webhooks` exports.
- Keep workflow arguments and results below the 4 MB platform limit.
- Reject oversized media with guidance to use a URL source or signed PUT
  destination.
- Use URL media sources and signed PUT destinations by default.
- Permit data URIs and base64 results only up to
  `MAX_INLINE_MEDIA_BYTES = 1_048_576`.
- Do not return `Buffer`, `Blob`, `ReadableStream`, SDK response objects, or
  unbounded binary strings from a task.
- Use the dependency versions verified from npm on 2026-07-13:
  `@elevenlabs/elevenlabs-js@^2.57.0`, `replicate@^1.4.0`, and
  `cloudinary@^2.10.0`.
- Do not add an await operation where the vendor exposes only webhook
  completion.
- Do not mark unit tests as end-to-end verification in
  `docs/verification-tracker.md`.

---

## File map

Create the shared contract files:

- `packages/media-contract/package.json`
- `packages/media-contract/tsconfig.json`
- `packages/media-contract/src/index.ts`
- `packages/media-contract/test/media.test.ts`
- `packages/media-contract/README.md`

Create the ElevenLabs files:

- `packages/tasks-elevenlabs/package.json`
- `packages/tasks-elevenlabs/tsconfig.json`
- `packages/tasks-elevenlabs/README.md`
- `packages/tasks-elevenlabs/src/types.ts`
- `packages/tasks-elevenlabs/src/client.ts`
- `packages/tasks-elevenlabs/src/retry.ts`
- `packages/tasks-elevenlabs/src/index.ts`
- `packages/tasks-elevenlabs/src/listVoices.ts`
- `packages/tasks-elevenlabs/src/cloneVoice.ts`
- `packages/tasks-elevenlabs/src/deleteVoice.ts`
- `packages/tasks-elevenlabs/src/createSpeech.ts`
- `packages/tasks-elevenlabs/src/transformVoice.ts`
- `packages/tasks-elevenlabs/src/createSoundEffect.ts`
- `packages/tasks-elevenlabs/src/isolateAudio.ts`
- `packages/tasks-elevenlabs/src/createDubbing.ts`
- `packages/tasks-elevenlabs/src/getDubbing.ts`
- `packages/tasks-elevenlabs/src/awaitDubbing.ts`
- `packages/tasks-elevenlabs/src/exportDubbing.ts`
- `packages/tasks-elevenlabs/src/deleteDubbing.ts`
- `packages/tasks-elevenlabs/src/webhooks/index.ts`
- `packages/tasks-elevenlabs/test/tasks.test.ts`
- `packages/tasks-elevenlabs/test/webhooks.test.ts`
- `packages/tasks-elevenlabs/test/tasks.live.test.ts`

Create the Replicate files:

- `packages/tasks-replicate/package.json`
- `packages/tasks-replicate/tsconfig.json`
- `packages/tasks-replicate/README.md`
- `packages/tasks-replicate/src/types.ts`
- `packages/tasks-replicate/src/client.ts`
- `packages/tasks-replicate/src/retry.ts`
- `packages/tasks-replicate/src/index.ts`
- `packages/tasks-replicate/src/createPrediction.ts`
- `packages/tasks-replicate/src/getPrediction.ts`
- `packages/tasks-replicate/src/awaitPrediction.ts`
- `packages/tasks-replicate/src/cancelPrediction.ts`
- `packages/tasks-replicate/src/createTraining.ts`
- `packages/tasks-replicate/src/getTraining.ts`
- `packages/tasks-replicate/src/awaitTraining.ts`
- `packages/tasks-replicate/src/cancelTraining.ts`
- `packages/tasks-replicate/src/uploadFile.ts`
- `packages/tasks-replicate/src/getFile.ts`
- `packages/tasks-replicate/src/deleteFile.ts`
- `packages/tasks-replicate/src/getModel.ts`
- `packages/tasks-replicate/src/webhooks/index.ts`
- `packages/tasks-replicate/test/tasks.test.ts`
- `packages/tasks-replicate/test/webhooks.test.ts`
- `packages/tasks-replicate/test/tasks.live.test.ts`

Create the Cloudinary files:

- `packages/tasks-cloudinary/package.json`
- `packages/tasks-cloudinary/tsconfig.json`
- `packages/tasks-cloudinary/README.md`
- `packages/tasks-cloudinary/src/types.ts`
- `packages/tasks-cloudinary/src/client.ts`
- `packages/tasks-cloudinary/src/retry.ts`
- `packages/tasks-cloudinary/src/index.ts`
- `packages/tasks-cloudinary/src/uploadAsset.ts`
- `packages/tasks-cloudinary/src/uploadLargeAsset.ts`
- `packages/tasks-cloudinary/src/replaceAsset.ts`
- `packages/tasks-cloudinary/src/getAsset.ts`
- `packages/tasks-cloudinary/src/searchAssets.ts`
- `packages/tasks-cloudinary/src/updateAsset.ts`
- `packages/tasks-cloudinary/src/renameAsset.ts`
- `packages/tasks-cloudinary/src/deleteAsset.ts`
- `packages/tasks-cloudinary/src/restoreAssets.ts`
- `packages/tasks-cloudinary/src/generateDerivatives.ts`
- `packages/tasks-cloudinary/src/addTags.ts`
- `packages/tasks-cloudinary/src/removeTags.ts`
- `packages/tasks-cloudinary/src/webhooks/index.ts`
- `packages/tasks-cloudinary/test/tasks.test.ts`
- `packages/tasks-cloudinary/test/webhooks.test.ts`
- `packages/tasks-cloudinary/test/tasks.live.test.ts`

Create the composition example files:

- `examples/ai-media-pipeline/package.json`
- `examples/ai-media-pipeline/tsconfig.json`
- `examples/ai-media-pipeline/.env.example`
- `examples/ai-media-pipeline/README.md`
- `examples/ai-media-pipeline/src/config.ts`
- `examples/ai-media-pipeline/src/pipeline.ts`
- `examples/ai-media-pipeline/src/main.ts`
- `examples/ai-media-pipeline/src/cron-trigger.ts`
- `examples/ai-media-pipeline/test/pipeline.test.ts`
- `examples/ai-media-pipeline/test/pipeline.live.test.ts`

Modify the decision and workspace records:

- `AGENTS.md`
- `docs/adr/README.md`
- `pnpm-lock.yaml`

Wave 2 reserves ADR-0019 for the Node.js baseline and ADR-0020 for generic
bounded task artifacts. This wave creates:

- `docs/adr/0021-bounded-media-handoff.md`

If another accepted ADR takes 0021 before implementation starts, renumber this
ADR and its index link together before writing either file. Do not overwrite an
existing ADR.

## Approved task inventory

The ElevenLabs package registers exactly these tasks:

```text
elevenlabs.listVoices
elevenlabs.cloneVoice
elevenlabs.deleteVoice
elevenlabs.createSpeech
elevenlabs.transformVoice
elevenlabs.createSoundEffect
elevenlabs.isolateAudio
elevenlabs.createDubbing
elevenlabs.getDubbing
elevenlabs.awaitDubbing
elevenlabs.exportDubbing
elevenlabs.deleteDubbing
```

The Replicate package registers exactly these tasks:

```text
replicate.createPrediction
replicate.getPrediction
replicate.awaitPrediction
replicate.cancelPrediction
replicate.createTraining
replicate.getTraining
replicate.awaitTraining
replicate.cancelTraining
replicate.uploadFile
replicate.getFile
replicate.deleteFile
replicate.getModel
```

The Cloudinary package registers exactly these tasks:

```text
cloudinary.uploadAsset
cloudinary.uploadLargeAsset
cloudinary.replaceAsset
cloudinary.getAsset
cloudinary.searchAssets
cloudinary.updateAsset
cloudinary.renameAsset
cloudinary.deleteAsset
cloudinary.restoreAssets
cloudinary.generateDerivatives
cloudinary.addTags
cloudinary.removeTags
```

## Shared media interfaces

The shared package exports these exact interfaces:

```ts
export const MAX_INLINE_MEDIA_BYTES = 1_048_576;
export const DEFAULT_TRANSFER_MAX_BYTES = 104_857_600;

export interface UrlMediaSource {
  kind: "url";
  url: string;
  headers?: Record<string, string>;
}

export interface DataUriMediaSource {
  kind: "dataUri";
  dataUri: string;
  contentType: string;
  byteCount: number;
}

export type MediaSource = UrlMediaSource | DataUriMediaSource;

export interface MediaDestination {
  kind: "signedPut";
  reference: string;
  url: string;
  headers?: Record<string, string>;
  maxBytes: number;
  expiresAt?: string;
}

export interface MediaMetadata {
  contentType: string;
  byteCount: number | null;
  truncated: boolean;
}

export interface UrlMediaResult {
  kind: "url";
  url: string;
  expiresAt?: string;
  metadata: MediaMetadata;
}

export interface Base64MediaResult {
  kind: "base64";
  base64: string;
  metadata: MediaMetadata;
}

export interface UploadedMediaResult {
  kind: "uploaded";
  reference: string;
  metadata: MediaMetadata;
}

export type MediaResult =
  | UrlMediaResult
  | Base64MediaResult
  | UploadedMediaResult;

export function assertMediaSource(source: MediaSource): void;
export function assertMediaDestination(destination: MediaDestination): void;
export function assertInlineByteCount(byteCount: number): void;
```

`MediaSource` describes task input only. A result uses `MediaResult`, so an
expired output URL cannot be confused with a reusable input. Vendor ports can
use `Blob`, `Buffer`, and streams internally, but task inputs and results cannot.
All generated-media tasks accept an optional `destination`. Without one, they
can return base64 only when the final byte count is within the 1 MiB hard limit.
`MediaDestination.reference` is a caller-chosen, nonsecret identifier such as a
storage key. Uploaded results return that reference and never echo the signed
URL.

## Prerequisite gate

Before Task 1, run:

```bash
node --version
node -p "require('./package.json').engines.node"
test -f docs/adr/0019-node-20-18-1-baseline.md
test -f docs/adr/0020-bounded-task-artifact-handoff.md
test -f packages/tasks-core/src/bounded.ts
pnpm -C packages/tasks-core test -- bounded.test.ts
```

Expected: Node.js reports 20.18.1 or later, the root engine requires 20.18.1 or
later, both Wave 2 ADRs and the bounded helper module exist, and its focused
tests pass. Stop if any check fails.

---

### Task 1: Record and implement the bounded media contract

**Files:**

- Create: `docs/adr/0021-bounded-media-handoff.md`
- Modify: `docs/adr/README.md`
- Modify: `AGENTS.md`
- Create: `packages/media-contract/package.json`
- Create: `packages/media-contract/tsconfig.json`
- Create: `packages/media-contract/src/index.ts`
- Create: `packages/media-contract/test/media.test.ts`
- Create: `packages/media-contract/README.md`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: ADR-0003 JSON DTO rules, ADR-0014's mechanism-only `tasks-core`
  boundary, and ADR-0020's generic bounded-output helpers.
- Produces: the exact shared interfaces and constants in
  [Shared media interfaces](#shared-media-interfaces).

- [ ] **Step 1: Write the ADR before code**

Use this decision in `docs/adr/0021-bounded-media-handoff.md`:

```markdown
# ADR-0021: Bounded media handoff

- **Status:** Accepted
- **Date:** 2026-07-13
- **Deciders:** Render Tasks maintainers

## Context

Voice, image, video, browser, and sandbox vendors exchange binary artifacts.
Embedding an unbounded artifact in a workflow argument or result can exceed the
4 MB platform limit. Vendor-specific shapes would also prevent direct
composition between packs. ADR-0020 adds generic bounded text, binary, and
collection helpers to `tasks-core`, but it deliberately does not define media
sources, destinations, or transfer semantics.

## Decision

We add `@render-lab/media-contract`, a registration-free package with no vendor
SDK, credentials, network calls, or `task()` calls. It owns `MediaSource`,
`MediaDestination`, `MediaResult`, media metadata, the 1 MiB inline hard limit,
and media-specific validation. It delegates generic byte-limit checks to
`tasks-core`.

URL sources and signed PUT destinations are the default handoff. Data-URI
sources and base64 results are allowed only when their decoded payload is at
most 1,048,576 bytes. Every transfer also has an explicit byte limit. A task
rejects an oversized source or result with guidance to use an external URL or a
signed PUT destination.

`tasks-core` remains unchanged in this wave. It continues to own transport,
polling, and generic bounded-output mechanism. Vendor packs own SDK adaptation,
content-type mapping, stream handling, retry policy, and vendor DTOs.

We reject putting the media types in `tasks-core` because the 1 MiB limit and
source/destination vocabulary are cross-package media policy, not generic
mechanism. We reject copying the types into each vendor pack because structural
drift would break composition. We reject a generic `tasks-media` capability
pack because this decision adds a contract library, not registered media tasks.

## Consequences

- Media-producing and media-consuming packs share one JSON-safe handoff.
- Consumers add one small first-party dependency.
- Inline media remains deliberately small.
- Vendor adapters still implement transfer details, so the contract package
  does not become an everything-core.
- Adding a new source or destination variant requires an ADR update and
  exhaustive handling in every consumer.

## References

- [ADR-0003](0003-json-serializable-dtos.md)
- [ADR-0014](0014-shared-task-core-mechanism-library.md)
- [ADR-0020](0020-bounded-task-artifact-handoff.md)
- `packages/media-contract/src/index.ts`
```

- [ ] **Step 2: Index the ADR and add the hard rule**

Add the ADR row to `docs/adr/README.md`. Add a package-contract rule to
`AGENTS.md` that names `@render-lab/media-contract`, requires URL or signed PUT
handoff by default, caps decoded inline media at 1 MiB, and forbids unbounded
binary task results.

- [ ] **Step 3: Write the failing contract tests**

```ts
import { describe, expect, it } from "vitest";
import {
  MAX_INLINE_MEDIA_BYTES,
  assertInlineByteCount,
  assertMediaDestination,
  assertMediaSource,
} from "../src/index.js";

describe("media contract validation", () => {
  it("accepts URL sources and bounded data URIs", () => {
    expect(() => assertMediaSource({ kind: "url", url: "https://example.com/a.mp3" }))
      .not.toThrow();
    expect(() =>
      assertMediaSource({
        kind: "dataUri",
        dataUri: "data:audio/wav;base64,AA==",
        contentType: "audio/wav",
        byteCount: 1,
      }),
    ).not.toThrow();
  });

  it("rejects inline media above the hard limit", () => {
    expect(() => assertInlineByteCount(MAX_INLINE_MEDIA_BYTES + 1))
      .toThrow(/signed PUT destination/);
  });

  it("rejects non-HTTPS URLs and invalid destination limits", () => {
    expect(() => assertMediaSource({ kind: "url", url: "file:///tmp/a" }))
      .toThrow(/HTTPS/);
    expect(() =>
      assertMediaDestination({
        kind: "signedPut",
        reference: "audio/example.wav",
        url: "https://upload.example.com/a",
        maxBytes: 0,
      }),
    ).toThrow(/positive/);
  });
});
```

- [ ] **Step 4: Run the test and confirm the red state**

Run: `pnpm -C packages/media-contract test`

Expected: FAIL because `../src/index.js` does not exist.

- [ ] **Step 5: Implement the package**

Use the exact interfaces above. Import `assertByteLimit` and
`validateByteLimit` from `@render-lab/tasks-core`. Implement HTTPS validation
with `new URL()`.
For `dataUri`, require a `data:<contentType>;base64,` prefix, calculate decoded
bytes from the base64 payload, require it to equal `byteCount`, and call
`assertInlineByteCount`. Require positive integer `maxBytes` on destinations.
Require a nonempty `reference` and never include the signed `url` in an error.
Use exhaustive `switch` statements with a `never` default.

`package.json` depends only on `@render-lab/tasks-core: workspace:*` and uses
the repository's standard build, type-check, and test scripts. `tsconfig.json`
extends `../../tsconfig.base.json`.

- [ ] **Step 6: Install and verify the contract**

Run:

```bash
pnpm install
pnpm -C packages/media-contract build
pnpm -C packages/media-contract test
pnpm -C packages/media-contract typecheck
```

Expected: pnpm updates `pnpm-lock.yaml`, the build and type-check exit 0, and
Vitest reports 3 passing tests.

- [ ] **Step 7: Commit the contract**

```bash
git add AGENTS.md docs/adr/README.md docs/adr/0021-bounded-media-handoff.md \
  packages/media-contract pnpm-lock.yaml
git commit -m "feat: define bounded media handoff contract"
```

---

### Task 2: Scaffold the ElevenLabs pack and lock its public contract

**Files:**

- Create: `packages/tasks-elevenlabs/package.json`
- Create: `packages/tasks-elevenlabs/tsconfig.json`
- Create: `packages/tasks-elevenlabs/src/types.ts`
- Create: `packages/tasks-elevenlabs/src/client.ts`
- Create: `packages/tasks-elevenlabs/src/retry.ts`
- Create: `packages/tasks-elevenlabs/test/tasks.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `MediaSource`, `MediaDestination`, and `MediaResult` from
  `@render-lab/media-contract`.
- Produces: `ElevenLabsPort`, `ElevenLabsDeps`, all task DTOs, and retry
  constants.

Define these statuses and DTOs in `src/types.ts`:

```ts
import type {
  MediaDestination,
  MediaResult,
  MediaSource,
} from "@render-lab/media-contract";

export interface VoiceDTO {
  voiceId: string;
  name: string;
  category: string | null;
  description: string | null;
}

export type DubbingStatus =
  | "queued"
  | "dubbing"
  | "dubbed"
  | "failed";

export interface DubbingDTO {
  dubbingId: string;
  name: string | null;
  status: DubbingStatus;
  targetLanguages: string[];
  error: string | null;
}

export interface MediaDelivery {
  destination?: MediaDestination;
  maxInlineBytes?: number;
}

export interface ListVoicesInput { search?: string; }
export interface ListVoicesResult { voices: VoiceDTO[]; }
export interface CloneVoiceInput {
  name: string;
  samples: MediaSource[];
  description?: string;
  maxSourceBytes?: number;
}
export interface CloneVoiceResult { voice: VoiceDTO; }
export interface DeleteVoiceInput { voiceId: string; }
export interface DeleteVoiceResult { voiceId: string; deleted: true; }
export interface CreateSpeechInput extends MediaDelivery {
  text: string;
  voiceId: string;
  modelId?: string;
  outputFormat?: string;
}
export interface CreateSpeechResult { media: MediaResult; }
export interface TransformVoiceInput extends MediaDelivery {
  source: MediaSource;
  voiceId: string;
  modelId?: string;
  outputFormat?: string;
  maxSourceBytes?: number;
}
export interface TransformVoiceResult { media: MediaResult; }
export interface CreateSoundEffectInput extends MediaDelivery {
  text: string;
  durationSeconds?: number;
  promptInfluence?: number;
}
export interface CreateSoundEffectResult { media: MediaResult; }
export interface IsolateAudioInput extends MediaDelivery {
  source: MediaSource;
  maxSourceBytes?: number;
}
export interface IsolateAudioResult { media: MediaResult; }
export interface CreateDubbingInput {
  source: MediaSource;
  targetLanguage: string;
  sourceLanguage?: string;
  name?: string;
  maxSourceBytes?: number;
}
export interface CreateDubbingResult {
  dubbingId: string;
  status: DubbingStatus;
}
export interface GetDubbingInput { dubbingId: string; }
export interface GetDubbingResult { dubbing: DubbingDTO; }
export interface AwaitDubbingInput { dubbingId: string; }
export interface AwaitDubbingResult { dubbing: DubbingDTO; }
export interface ExportDubbingInput extends MediaDelivery {
  dubbingId: string;
  targetLanguage: string;
}
export interface ExportDubbingResult { media: MediaResult; }
export interface DeleteDubbingInput { dubbingId: string; }
export interface DeleteDubbingResult { dubbingId: string; deleted: true; }
```

Define this port in `src/client.ts`:

```ts
export interface ElevenLabsPort {
  listVoices(input: ListVoicesInput): Promise<VoiceDTO[]>;
  cloneVoice(input: CloneVoiceInput): Promise<VoiceDTO>;
  deleteVoice(voiceId: string): Promise<void>;
  createSpeech(input: CreateSpeechInput): Promise<MediaResult>;
  transformVoice(input: TransformVoiceInput): Promise<MediaResult>;
  createSoundEffect(input: CreateSoundEffectInput): Promise<MediaResult>;
  isolateAudio(input: IsolateAudioInput): Promise<MediaResult>;
  createDubbing(input: CreateDubbingInput): Promise<DubbingDTO>;
  getDubbing(dubbingId: string): Promise<DubbingDTO>;
  exportDubbing(input: ExportDubbingInput): Promise<MediaResult>;
  deleteDubbing(dubbingId: string): Promise<void>;
}

export interface ElevenLabsDeps {
  elevenlabs: ElevenLabsPort;
}

export function elevenLabsSdkPort(
  options?: { apiKey?: string; env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch },
): ElevenLabsPort;

export const defaultDeps: ElevenLabsDeps;
```

- [ ] **Step 1: Scaffold with current dependencies**

Set `@renderinc/sdk` to exact `0.6.0` in peer and development dependencies.
Add regular dependencies on `@elevenlabs/elevenlabs-js:^2.57.0`,
`@render-lab/media-contract:workspace:*`, and
`@render-lab/tasks-core:workspace:*`. Add optional
`@render-lab/triggers:workspace:*` peer and development dependencies. Export `.`
and `./webhooks`.

- [ ] **Step 2: Write failing lazy-client and mapping tests**

Test that constructing `elevenLabsSdkPort({ env: {} })` does not throw, the first
method call reports `ELEVENLABS_API_KEY`, voice and dubbing SDK objects map to
plain DTOs, a source above `maxSourceBytes` is rejected before an SDK call, and
an output above `maxInlineBytes` without a destination tells the caller to
provide a signed PUT destination.

- [ ] **Step 3: Run the tests and confirm the red state**

Run: `pnpm -C packages/tasks-elevenlabs test`

Expected: FAIL because `src/client.ts` and `src/types.ts` are not implemented.

- [ ] **Step 4: Implement the SDK adapter**

Instantiate `ElevenLabsClient` on first method call with the lazy API key. Pass
`{ maxRetries: 0 }` on every SDK request. Use `sourceUrl` directly for dubbing
URL input. For multipart-only operations, fetch URL input with an explicit
byte limit or decode a validated data URI. Stream generated output to a signed
PUT with the destination's headers and reject once `maxBytes` is exceeded.
Otherwise, collect at most `maxInlineBytes` and return base64. Set
`truncated: false`; never return a partial media file.

- [ ] **Step 5: Add exact retry constants**

```ts
import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

export const ELEVENLABS_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const ELEVENLABS_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
export const ELEVENLABS_AWAIT_DUBBING_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1000,
});
```

- [ ] **Step 6: Verify the foundation**

Run: `pnpm install && pnpm -C packages/tasks-elevenlabs typecheck`

Expected: pnpm locks `@elevenlabs/elevenlabs-js` 2.57.x and TypeScript exits 0.

- [ ] **Step 7: Commit the ElevenLabs foundation**

```bash
git add packages/tasks-elevenlabs pnpm-lock.yaml
git commit -m "feat: define ElevenLabs task contract"
```

---

### Task 3: Implement the seven synchronous ElevenLabs tasks test first

**Files:**

- Create: `packages/tasks-elevenlabs/src/listVoices.ts`
- Create: `packages/tasks-elevenlabs/src/cloneVoice.ts`
- Create: `packages/tasks-elevenlabs/src/deleteVoice.ts`
- Create: `packages/tasks-elevenlabs/src/createSpeech.ts`
- Create: `packages/tasks-elevenlabs/src/transformVoice.ts`
- Create: `packages/tasks-elevenlabs/src/createSoundEffect.ts`
- Create: `packages/tasks-elevenlabs/src/isolateAudio.ts`
- Modify: `packages/tasks-elevenlabs/test/tasks.test.ts`
- Create: `packages/tasks-elevenlabs/src/index.ts`

**Interfaces:**

- Consumes: the ElevenLabs DTOs, port, and retry constants from Task 2.
- Produces: `elevenlabs.listVoices`, `elevenlabs.cloneVoice`,
  `elevenlabs.deleteVoice`, `elevenlabs.createSpeech`,
  `elevenlabs.transformVoice`, `elevenlabs.createSoundEffect`, and
  `elevenlabs.isolateAudio`.

- [ ] **Step 1: Write one failing behavior test per task**

Use a fake `ElevenLabsPort`. Assert exact input delegation and plain results.
For all four generated-media tasks, cover both an `uploaded` result and a
bounded `base64` result. Assert `cloneVoice` rejects an empty sample list.
Assert repeated `deleteVoice` maps a port-level not-found error to
`{ voiceId, deleted: true }`.

```ts
it("createSpeech delegates delivery and returns bounded media", async () => {
  const media = {
    kind: "base64" as const,
    base64: "AA==",
    metadata: { contentType: "audio/mpeg", byteCount: 1, truncated: false },
  };
  const createSpeech = vi.fn(async () => media);
  await expect(
    createSpeechImpl(
      { text: "Hello", voiceId: "voice_1", maxInlineBytes: 1024 },
      fakeDeps({ createSpeech }),
    ),
  ).resolves.toEqual({ media });
  expect(createSpeech).toHaveBeenCalledWith({
    text: "Hello",
    voiceId: "voice_1",
    maxInlineBytes: 1024,
  });
});
```

- [ ] **Step 2: Run the tests and confirm all seven fail**

Run: `pnpm -C packages/tasks-elevenlabs test`

Expected: FAIL with missing task modules.

- [ ] **Step 3: Implement each task in its own file**

Use this exact wrapper pattern:

```ts
export async function createSpeechImpl(
  input: CreateSpeechInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<CreateSpeechResult> {
  return { media: await deps.elevenlabs.createSpeech(input) };
}

export const createSpeech = task(
  { name: "elevenlabs.createSpeech", retry: ELEVENLABS_NO_RETRY },
  createSpeechImpl,
);
```

Apply `ELEVENLABS_READ_RETRY` only to `listVoices` and normalized
`deleteVoice`. Apply `ELEVENLABS_NO_RETRY` to `cloneVoice`, `createSpeech`,
`transformVoice`, `createSoundEffect`, and `isolateAudio` because replay can
duplicate a resource or charge.

- [ ] **Step 4: Export every task and raw implementation**

`src/index.ts` exports all Task 2 types, port symbols, retry constants, and both
symbols from each of the seven task files. Importing `./webhooks` is forbidden.

- [ ] **Step 5: Run the focused tests**

Run: `pnpm -C packages/tasks-elevenlabs test`

Expected: the seven task groups and client tests pass.

- [ ] **Step 6: Commit the synchronous tasks**

```bash
git add packages/tasks-elevenlabs/src packages/tasks-elevenlabs/test/tasks.test.ts
git commit -m "feat: add ElevenLabs voice and audio tasks"
```

---

### Task 4: Implement the five-task ElevenLabs dubbing lifecycle

**Files:**

- Create: `packages/tasks-elevenlabs/src/createDubbing.ts`
- Create: `packages/tasks-elevenlabs/src/getDubbing.ts`
- Create: `packages/tasks-elevenlabs/src/awaitDubbing.ts`
- Create: `packages/tasks-elevenlabs/src/exportDubbing.ts`
- Create: `packages/tasks-elevenlabs/src/deleteDubbing.ts`
- Modify: `packages/tasks-elevenlabs/src/index.ts`
- Modify: `packages/tasks-elevenlabs/test/tasks.test.ts`

**Interfaces:**

- Consumes: `CreateDubbingInput`, `DubbingDTO`, `ExportDubbingInput`, and
  ElevenLabs retry constants.
- Produces: `elevenlabs.createDubbing`, `elevenlabs.getDubbing`,
  `elevenlabs.awaitDubbing`, `elevenlabs.exportDubbing`, and
  `elevenlabs.deleteDubbing`.

- [ ] **Step 1: Write lifecycle tests**

Test these states:

- `createDubbingImpl` returns the new ID and current status.
- `getDubbingImpl` returns mapped metadata.
- `awaitDubbingImpl` returns only for `dubbed`.
- `awaitDubbingImpl` throws a retry message for `queued` and `dubbing`.
- `awaitDubbingImpl` throws a terminal error for `failed`.
- `exportDubbingImpl` returns bounded or uploaded media.
- `deleteDubbingImpl` treats missing or already-deleted jobs as success.

```ts
it("re-polls a dubbing job that is still running", async () => {
  const getDubbing = vi.fn(async () => ({
    dubbingId: "dub_1",
    name: null,
    status: "dubbing" as const,
    targetLanguages: ["es"],
    error: null,
  }));
  await expect(
    awaitDubbingImpl({ dubbingId: "dub_1" }, fakeDeps({ getDubbing })),
  ).rejects.toThrow(/still dubbing/);
});
```

- [ ] **Step 2: Run the lifecycle tests and confirm the red state**

Run: `pnpm -C packages/tasks-elevenlabs test`

Expected: FAIL with missing dubbing task modules.

- [ ] **Step 3: Implement the lifecycle**

Wrap `createDubbing` with `ELEVENLABS_NO_RETRY`. Wrap `getDubbing` and
`exportDubbing` with `ELEVENLABS_READ_RETRY`. Wrap `awaitDubbing` with
`ELEVENLABS_AWAIT_DUBBING_RETRY`. Wrap normalized `deleteDubbing` with
`ELEVENLABS_READ_RETRY`. Use an exhaustive `switch` over `DubbingStatus`.

There is no ElevenLabs cancel endpoint in this selected surface. Cleanup uses
`deleteDubbing`; do not invent `cancelDubbing`.

- [ ] **Step 4: Export all five task pairs**

Run: `pnpm -C packages/tasks-elevenlabs typecheck`

Expected: TypeScript exits 0 and verifies exhaustive status handling.

- [ ] **Step 5: Commit the dubbing lifecycle**

```bash
git add packages/tasks-elevenlabs/src packages/tasks-elevenlabs/test/tasks.test.ts
git commit -m "feat: add durable ElevenLabs dubbing lifecycle"
```

---

### Task 5: Add ElevenLabs webhooks, docs, live-test shell, and review gate

**Files:**

- Create: `packages/tasks-elevenlabs/src/webhooks/index.ts`
- Create: `packages/tasks-elevenlabs/test/webhooks.test.ts`
- Create: `packages/tasks-elevenlabs/test/tasks.live.test.ts`
- Create: `packages/tasks-elevenlabs/README.md`
- Modify: `packages/tasks-elevenlabs/package.json`

**Interfaces:**

- Consumes: `WebhookAdapter` from optional `@render-lab/triggers`.
- Produces: `verifyElevenLabsSignature` and `elevenLabsAdapter`.

```ts
export interface ElevenLabsWebhookPayload {
  type?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ElevenLabsAdapterOptions {
  secret?: string;
  toleranceSeconds?: number;
  now?: () => number;
  onEvent(ctx: {
    type: string;
    payload: ElevenLabsWebhookPayload;
  }): WebhookDispatch | null;
}
```

- [ ] **Step 1: Write failing signature and mapping tests**

Create signatures as `t=<unix>,v0=<hex HMAC-SHA256(secret,
timestamp.rawBody)>`. Test valid, tampered, wrong-secret, missing-header,
expired, future-outside-tolerance, and event mapping cases. Default tolerance is
1,800 seconds. Use an injected clock.

- [ ] **Step 2: Run the webhook tests and confirm the red state**

Run: `pnpm -C packages/tasks-elevenlabs test -- webhooks.test.ts`

Expected: FAIL because the adapter module does not exist.

- [ ] **Step 3: Implement the registration-free adapter**

Use `node:crypto` and constant-time comparison. Read
`ELEVENLABS_WEBHOOK_SECRET` inside `verify`, never at import. The subpath cannot
import `../index.js`, call `task()`, initialize `ElevenLabsClient`, or read the
API key. Map `payload.type ?? ""` through caller-provided `onEvent`.

- [ ] **Step 4: Add docs and env contract**

Document all 12 tasks, retry behavior, the 1 MiB inline limit, destination
upload behavior, temporary URL caveats, and the webhook adapter. Add this env
table:

| Variable | Required | Purpose |
| --- | --- | --- |
| `ELEVENLABS_API_KEY` | Yes, for tasks | Authenticates ElevenLabs API calls |
| `ELEVENLABS_WEBHOOK_SECRET` | Yes, for webhooks | Verifies HMAC webhook signatures |

Document that credentials load lazily. Add a Tier 2 file guarded by
`describe.skipIf(!process.env.RUN_LIVE)` that lists voices and does not create
billable media unless `RUN_LIVE_BILLABLE=1`.

- [ ] **Step 5: Run the ElevenLabs package review gate**

Run:

```bash
pnpm -C packages/tasks-elevenlabs build
pnpm -C packages/tasks-elevenlabs test
pnpm -C packages/tasks-elevenlabs typecheck
```

Expected: all commands exit 0, Tier 1 tests pass, and the live suite reports
skipped without `RUN_LIVE=1`.

- [ ] **Step 6: Review the package before proceeding**

- [ ] Confirm exactly 12 `elevenlabs.*` task names and 12 raw `*Impl` exports.
- [ ] Confirm every SDK request uses `maxRetries: 0`.
- [ ] Confirm the five billable create/generation operations use zero durable
  retries.
- [ ] Confirm dubbing has explicit trigger, status, await, export, and cleanup.
- [ ] Confirm no binary or SDK object crosses a task boundary.
- [ ] Confirm `./webhooks` is registration-free.
- [ ] Confirm README task names, DTO fields, retries, limits, and env variables
  match code.

- [ ] **Step 7: Commit the reviewed package**

```bash
git add packages/tasks-elevenlabs
git commit -m "feat: finish ElevenLabs task pack"
```

---

### Task 6: Scaffold the Replicate pack and lock its public contract

**Files:**

- Create: `packages/tasks-replicate/package.json`
- Create: `packages/tasks-replicate/tsconfig.json`
- Create: `packages/tasks-replicate/src/types.ts`
- Create: `packages/tasks-replicate/src/client.ts`
- Create: `packages/tasks-replicate/src/retry.ts`
- Create: `packages/tasks-replicate/test/tasks.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `MediaSource`, `UrlMediaResult`, and bounded-media validation.
- Produces: Replicate DTOs, `ReplicatePort`, `ReplicateDeps`, and retry
  constants.

```ts
import type { MediaSource, UrlMediaResult } from "@render-lab/media-contract";

export type ReplicateStatus =
  | "starting"
  | "processing"
  | "succeeded"
  | "failed"
  | "canceled";

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface PredictionDTO {
  predictionId: string;
  status: ReplicateStatus;
  output: JsonValue | null;
  outputMedia: UrlMediaResult[];
  error: string | null;
  logs: string | null;
  webUrl: string | null;
}

export interface TrainingDTO {
  trainingId: string;
  status: ReplicateStatus;
  output: JsonValue | null;
  outputMedia: UrlMediaResult[];
  error: string | null;
}

export interface FileDTO {
  fileId: string;
  name: string | null;
  contentType: string | null;
  byteCount: number | null;
  url: string;
  expiresAt: string | null;
}

export interface ModelDTO {
  owner: string;
  name: string;
  description: string | null;
  visibility: string | null;
  latestVersionId: string | null;
}

export interface CreatePredictionInput {
  version: string;
  input: Record<string, JsonValue | MediaSource>;
  webhookUrl?: string;
  webhookEvents?: Array<"start" | "output" | "logs" | "completed">;
  cancelAfter?: string;
}
export interface CreatePredictionResult { prediction: PredictionDTO; }
export interface GetPredictionInput { predictionId: string; }
export interface GetPredictionResult { prediction: PredictionDTO; }
export interface AwaitPredictionInput { predictionId: string; }
export interface AwaitPredictionResult { prediction: PredictionDTO; }
export interface CancelPredictionInput { predictionId: string; }
export interface CancelPredictionResult { prediction: PredictionDTO; }
export interface CreateTrainingInput {
  owner: string;
  model: string;
  versionId: string;
  destination: string;
  input: Record<string, JsonValue | MediaSource>;
  webhookUrl?: string;
}
export interface CreateTrainingResult { training: TrainingDTO; }
export interface GetTrainingInput { trainingId: string; }
export interface GetTrainingResult { training: TrainingDTO; }
export interface AwaitTrainingInput { trainingId: string; }
export interface AwaitTrainingResult { training: TrainingDTO; }
export interface CancelTrainingInput { trainingId: string; }
export interface CancelTrainingResult { training: TrainingDTO; }
export interface UploadFileInput {
  source: MediaSource;
  name?: string;
  maxSourceBytes?: number;
}
export interface UploadFileResult { file: FileDTO; }
export interface GetFileInput { fileId: string; }
export interface GetFileResult { file: FileDTO; }
export interface DeleteFileInput { fileId: string; }
export interface DeleteFileResult { fileId: string; deleted: true; }
export interface GetModelInput { owner: string; name: string; }
export interface GetModelResult { model: ModelDTO; }
```

```ts
export interface ReplicatePort {
  createPrediction(input: CreatePredictionInput): Promise<PredictionDTO>;
  getPrediction(predictionId: string): Promise<PredictionDTO>;
  cancelPrediction(predictionId: string): Promise<PredictionDTO>;
  createTraining(input: CreateTrainingInput): Promise<TrainingDTO>;
  getTraining(trainingId: string): Promise<TrainingDTO>;
  cancelTraining(trainingId: string): Promise<TrainingDTO>;
  uploadFile(input: UploadFileInput): Promise<FileDTO>;
  getFile(fileId: string): Promise<FileDTO>;
  deleteFile(fileId: string): Promise<void>;
  getModel(owner: string, name: string): Promise<ModelDTO>;
}

export interface ReplicateDeps { replicate: ReplicatePort; }
export function replicateSdkPort(
  options?: { token?: string; env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch },
): ReplicatePort;
export const defaultDeps: ReplicateDeps;
```

- [ ] **Step 1: Scaffold with current dependencies**

Add `replicate:^1.4.0`, `@render-lab/media-contract:workspace:*`, and
`@render-lab/tasks-core:workspace:*`. Keep `@renderinc/sdk` exactly `0.6.0`.
Add the optional triggers peer and `./webhooks` export.

- [ ] **Step 2: Write failing client tests**

Test lazy `REPLICATE_API_TOKEN`, plain mapping, recursive conversion of
`MediaSource` to an HTTPS URL or validated data URI, extraction of every HTTPS
file URL from nested output into `outputMedia`, expiration metadata on file
objects, and bounded source upload.

- [ ] **Step 3: Run the tests and confirm the red state**

Run: `pnpm -C packages/tasks-replicate test`

Expected: FAIL because the client and types are not implemented.

- [ ] **Step 4: Implement the SDK adapter**

Use `new Replicate({ auth, fetch })` lazily. Do not call `replicate.run()` or
SDK wait helpers. Use `predictions.create/get/cancel`,
`trainings.create/get/cancel`, `files.create/get/delete`, and `models.get`.
The SDK does not perform request retries. Keep each request to one vendor call.
Map temporary file output to HTTPS URLs and preserve `expiresAt` when Replicate
returns it.

- [ ] **Step 5: Add exact retry constants**

```ts
export const REPLICATE_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const REPLICATE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
export const REPLICATE_AWAIT_PREDICTION_RETRY: Retry = awaitRetry({
  everyMs: 5_000,
  forMs: 60 * 60 * 1000,
});
export const REPLICATE_AWAIT_TRAINING_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 24 * 60 * 60 * 1000,
});
```

- [ ] **Step 6: Install and type-check**

Run: `pnpm install && pnpm -C packages/tasks-replicate typecheck`

Expected: pnpm locks Replicate 1.4.x and TypeScript exits 0.

- [ ] **Step 7: Commit the Replicate foundation**

```bash
git add packages/tasks-replicate pnpm-lock.yaml
git commit -m "feat: define Replicate task contract"
```

---

### Task 7: Implement Replicate prediction and training lifecycles

**Files:**

- Create: `packages/tasks-replicate/src/createPrediction.ts`
- Create: `packages/tasks-replicate/src/getPrediction.ts`
- Create: `packages/tasks-replicate/src/awaitPrediction.ts`
- Create: `packages/tasks-replicate/src/cancelPrediction.ts`
- Create: `packages/tasks-replicate/src/createTraining.ts`
- Create: `packages/tasks-replicate/src/getTraining.ts`
- Create: `packages/tasks-replicate/src/awaitTraining.ts`
- Create: `packages/tasks-replicate/src/cancelTraining.ts`
- Create: `packages/tasks-replicate/src/index.ts`
- Modify: `packages/tasks-replicate/test/tasks.test.ts`

**Interfaces:**

- Consumes: Replicate DTOs, port, and retry constants from Task 6.
- Produces: eight `replicate.*` lifecycle tasks.

- [ ] **Step 1: Write failing prediction tests**

Cover create, get, successful await, running await, failed await, canceled
await, active cancel, repeated terminal cancel, and exact port delegation.

- [ ] **Step 2: Write failing training tests**

Cover the same lifecycle states for training. Confirm create passes owner,
model, version ID, destination, input, and webhook URL unchanged.

- [ ] **Step 3: Run the lifecycle tests and confirm the red state**

Run: `pnpm -C packages/tasks-replicate test`

Expected: FAIL with eight missing task modules.

- [ ] **Step 4: Implement trigger, get, await, and cancel tasks**

`createPrediction` and `createTraining` use `REPLICATE_NO_RETRY` because replay
can duplicate billable work. Get tasks use `REPLICATE_READ_RETRY`. Await tasks
use their fixed-interval policies. Cancel tasks use `REPLICATE_READ_RETRY` and
return the existing terminal object without another cancel call.

Use this exhaustive await shape for both resources:

```ts
switch (prediction.status) {
  case "succeeded":
    return { prediction };
  case "starting":
  case "processing":
    throw new Error(`Prediction ${prediction.predictionId} is still running.`);
  case "failed":
    throw new Error(
      `Prediction ${prediction.predictionId} failed: ${prediction.error ?? "unknown error"}`,
    );
  case "canceled":
    throw new Error(`Prediction ${prediction.predictionId} was canceled.`);
  default: {
    const exhaustive: never = prediction.status;
    throw new Error(`Unhandled prediction status: ${exhaustive}`);
  }
}
```

- [ ] **Step 5: Export all eight task and implementation pairs**

Do not import `./webhooks` from the root.

- [ ] **Step 6: Run tests and type-check**

Run:

```bash
pnpm -C packages/tasks-replicate test
pnpm -C packages/tasks-replicate typecheck
```

Expected: all lifecycle tests pass and TypeScript exits 0.

- [ ] **Step 7: Commit the lifecycles**

```bash
git add packages/tasks-replicate/src packages/tasks-replicate/test/tasks.test.ts
git commit -m "feat: add Replicate prediction and training lifecycles"
```

---

### Task 8: Finish Replicate files, model lookup, webhooks, docs, and review

**Files:**

- Create: `packages/tasks-replicate/src/uploadFile.ts`
- Create: `packages/tasks-replicate/src/getFile.ts`
- Create: `packages/tasks-replicate/src/deleteFile.ts`
- Create: `packages/tasks-replicate/src/getModel.ts`
- Create: `packages/tasks-replicate/src/webhooks/index.ts`
- Modify: `packages/tasks-replicate/src/index.ts`
- Modify: `packages/tasks-replicate/test/tasks.test.ts`
- Create: `packages/tasks-replicate/test/webhooks.test.ts`
- Create: `packages/tasks-replicate/test/tasks.live.test.ts`
- Create: `packages/tasks-replicate/README.md`

**Interfaces:**

- Produces: `replicate.uploadFile`, `replicate.getFile`,
  `replicate.deleteFile`, `replicate.getModel`,
  `verifyReplicateSignature`, and `replicateAdapter`.

```ts
export interface ReplicateWebhookPayload {
  id?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ReplicateAdapterOptions {
  secret?: string;
  toleranceSeconds?: number;
  now?: () => number;
  onEvent(ctx: {
    webhookId: string;
    payload: ReplicateWebhookPayload;
  }): WebhookDispatch | null;
}
```

- [ ] **Step 1: Write failing task tests**

Assert `uploadFile` uses zero retry and enforces `maxSourceBytes`. Assert
`getFile` and `getModel` are reads. Assert repeated `deleteFile` succeeds.

- [ ] **Step 2: Write failing Standard Webhooks tests**

Use headers `webhook-id`, `webhook-timestamp`, and `webhook-signature`. Decode
the key after `whsec_` from base64. Sign
`<webhook-id>.<webhook-timestamp>.<rawBody>` with HMAC-SHA256. Test any matching
space-delimited `v1,<base64>` signature, tampering, missing headers, and a
five-minute replay tolerance.

- [ ] **Step 3: Run tests and confirm the red state**

Run: `pnpm -C packages/tasks-replicate test`

Expected: FAIL with missing task and webhook modules.

- [ ] **Step 4: Implement tasks and webhook adapter**

Use zero retry for `uploadFile`, read retry for `getFile` and `getModel`, and
normalized read retry for `deleteFile`. Read
`REPLICATE_WEBHOOK_SIGNING_SECRET` lazily inside verification. Keep the webhook
subpath registration-free and use constant-time comparison.

- [ ] **Step 5: Add README and live-test shell**

Document all 12 tasks, zero-retry creates/uploads, polling intervals, temporary
output URL expiration, webhook deduplication by `webhook-id`, out-of-order event
handling, and this env contract:

| Variable | Required | Purpose |
| --- | --- | --- |
| `REPLICATE_API_TOKEN` | Yes, for tasks | Authenticates Replicate API calls |
| `REPLICATE_WEBHOOK_SIGNING_SECRET` | Yes, for webhooks | Verifies signed webhook requests |

The live suite is guarded by `RUN_LIVE=1`. A nonbillable model lookup can run by
default. Prediction, training, and upload tests also require
`RUN_LIVE_BILLABLE=1`.

- [ ] **Step 6: Run the Replicate package review gate**

Run:

```bash
pnpm -C packages/tasks-replicate build
pnpm -C packages/tasks-replicate test
pnpm -C packages/tasks-replicate typecheck
```

Expected: all commands exit 0 and live tests skip by default.

- [ ] **Step 7: Review the package before proceeding**

- [ ] Confirm exactly 12 `replicate.*` task names and raw implementations.
- [ ] Confirm the pack never calls `replicate.run()` or an SDK waiter.
- [ ] Confirm prediction and training each expose trigger, get, await, and
  cancel.
- [ ] Confirm create and upload tasks use zero retries.
- [ ] Confirm outputs contain URLs and metadata, never downloaded binaries.
- [ ] Confirm the webhook adapter verifies the raw body and exposes the stable
  webhook ID for deduplication.
- [ ] Confirm README and env names match code.

- [ ] **Step 8: Commit the reviewed package**

```bash
git add packages/tasks-replicate
git commit -m "feat: finish Replicate task pack"
```

---

### Task 9: Scaffold the Cloudinary pack and lock its public contract

**Files:**

- Create: `packages/tasks-cloudinary/package.json`
- Create: `packages/tasks-cloudinary/tsconfig.json`
- Create: `packages/tasks-cloudinary/src/types.ts`
- Create: `packages/tasks-cloudinary/src/client.ts`
- Create: `packages/tasks-cloudinary/src/retry.ts`
- Create: `packages/tasks-cloudinary/test/tasks.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `MediaSource` and bounded-media validation.
- Produces: Cloudinary DTOs, port, dependencies, and retry constants.

```ts
import type { MediaSource } from "@render-lab/media-contract";

export type CloudinaryResourceType = "image" | "video" | "raw";
export type CloudinaryDeliveryType =
  | "upload"
  | "private"
  | "authenticated";

export interface CloudinaryAssetDTO {
  assetId: string;
  publicId: string;
  version: number;
  resourceType: CloudinaryResourceType;
  deliveryType: CloudinaryDeliveryType;
  format: string | null;
  contentType: string | null;
  byteCount: number;
  width: number | null;
  height: number | null;
  secureUrl: string;
  tags: string[];
  context: Record<string, string>;
  createdAt: string;
}

export interface CloudinaryAssetRef {
  publicId: string;
  resourceType?: CloudinaryResourceType;
  deliveryType?: CloudinaryDeliveryType;
}

export interface TransformationDTO {
  transformation: string;
  secureUrl: string | null;
}

export interface UploadAssetInput extends CloudinaryAssetRef {
  source: MediaSource;
  maxSourceBytes?: number;
  folder?: string;
  tags?: string[];
  context?: Record<string, string>;
}
export interface UploadLargeAssetInput extends UploadAssetInput {
  chunkSizeBytes?: number;
}
export interface ReplaceAssetInput extends UploadAssetInput {
  invalidate?: boolean;
}
export interface GetAssetInput extends CloudinaryAssetRef {}
export interface SearchAssetsInput {
  expression: string;
  maxResults?: number;
  nextCursor?: string;
}
export interface SearchAssetsResult {
  assets: CloudinaryAssetDTO[];
  nextCursor: string | null;
  totalCount: number;
}
export interface UpdateAssetInput extends CloudinaryAssetRef {
  tags?: string[];
  context?: Record<string, string>;
  moderationStatus?: string;
}
export interface RenameAssetInput extends CloudinaryAssetRef {
  toPublicId: string;
  invalidate?: boolean;
}
export interface DeleteAssetInput extends CloudinaryAssetRef {
  invalidate?: boolean;
}
export interface RestoreAssetsInput {
  assetIds: string[];
}
export interface GenerateDerivativesInput extends CloudinaryAssetRef {
  transformations: string[];
  notificationUrl: string;
}
export interface GenerateDerivativesResult {
  publicId: string;
  accepted: true;
  transformations: TransformationDTO[];
}
export interface AddTagsInput { publicIds: string[]; tags: string[]; }
export interface RemoveTagsInput { publicIds: string[]; tags: string[]; }
export interface AssetResult { asset: CloudinaryAssetDTO; }
export interface DeleteAssetResult { publicId: string; deleted: true; }
export interface RestoreAssetsResult { assets: CloudinaryAssetDTO[]; }
export interface TagAssetsResult { publicIds: string[]; tags: string[]; }
export interface RenameAssetResult { asset: CloudinaryAssetDTO; }
```

```ts
export interface CloudinaryPort {
  ensureUpload(input: UploadAssetInput): Promise<CloudinaryAssetDTO>;
  ensureLargeUpload(input: UploadLargeAssetInput): Promise<CloudinaryAssetDTO>;
  replaceAsset(input: ReplaceAssetInput): Promise<CloudinaryAssetDTO>;
  getAsset(input: CloudinaryAssetRef): Promise<CloudinaryAssetDTO>;
  searchAssets(input: SearchAssetsInput): Promise<SearchAssetsResult>;
  updateAsset(input: UpdateAssetInput): Promise<CloudinaryAssetDTO>;
  renameAsset(input: RenameAssetInput): Promise<CloudinaryAssetDTO>;
  deleteAsset(input: DeleteAssetInput): Promise<void>;
  restoreAssets(assetIds: string[]): Promise<CloudinaryAssetDTO[]>;
  generateDerivatives(
    input: GenerateDerivativesInput,
  ): Promise<GenerateDerivativesResult>;
  addTags(publicIds: string[], tags: string[]): Promise<void>;
  removeTags(publicIds: string[], tags: string[]): Promise<void>;
}

export interface CloudinaryDeps { cloudinary: CloudinaryPort; }
export function cloudinarySdkPort(
  options?: {
    cloudName?: string;
    apiKey?: string;
    apiSecret?: string;
    env?: NodeJS.ProcessEnv;
  },
): CloudinaryPort;
export const defaultDeps: CloudinaryDeps;
```

- [ ] **Step 1: Scaffold with current dependencies**

Add `cloudinary:^2.10.0`, `@render-lab/media-contract:workspace:*`, and
`@render-lab/tasks-core:workspace:*`. Keep `@renderinc/sdk` at exact `0.6.0`.
Add the optional triggers peer and `./webhooks` export.

- [ ] **Step 2: Write failing client tests**

Test lazy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
`CLOUDINARY_API_SECRET`; snake-case SDK mapping; URL and bounded data-URI input;
search pagination; and plain DTO output.

Test `ensureUpload` and `ensureLargeUpload` find by deterministic `publicId`
before upload. If an asset exists, return it without uploading. If upload loses
a conflict race, fetch and return the winner.

- [ ] **Step 3: Run tests and confirm the red state**

Run: `pnpm -C packages/tasks-cloudinary test`

Expected: FAIL because types and client are not implemented.

- [ ] **Step 4: Implement the lazy SDK port**

Configure `cloudinary.v2` only on first use. Use `uploader.upload`,
`uploader.upload_stream`, `uploader.upload_chunked_stream`,
`uploader.explicit`, `uploader.rename`, `uploader.destroy`,
`uploader.add_tag`, `uploader.remove_tag`, `api.resource`, `api.update`,
`api.restore`, and `search.expression`. Fetch URL sources through a counting
stream that aborts above `maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES`.
Cloudinary's SDK does not expose an automatic request-retry setting. Do not add
one. Never use a local file path from task input or let Cloudinary fetch a remote
URL outside the bounded stream.

- [ ] **Step 5: Add exact retry constants**

```ts
export const CLOUDINARY_SAFE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const CLOUDINARY_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
```

- [ ] **Step 6: Install and type-check**

Run: `pnpm install && pnpm -C packages/tasks-cloudinary typecheck`

Expected: pnpm locks Cloudinary 2.10.x and TypeScript exits 0.

- [ ] **Step 7: Commit the Cloudinary foundation**

```bash
git add packages/tasks-cloudinary pnpm-lock.yaml
git commit -m "feat: define Cloudinary task contract"
```

---

### Task 10: Implement all 12 Cloudinary tasks test first

**Files:**

- Create: `packages/tasks-cloudinary/src/uploadAsset.ts`
- Create: `packages/tasks-cloudinary/src/uploadLargeAsset.ts`
- Create: `packages/tasks-cloudinary/src/replaceAsset.ts`
- Create: `packages/tasks-cloudinary/src/getAsset.ts`
- Create: `packages/tasks-cloudinary/src/searchAssets.ts`
- Create: `packages/tasks-cloudinary/src/updateAsset.ts`
- Create: `packages/tasks-cloudinary/src/renameAsset.ts`
- Create: `packages/tasks-cloudinary/src/deleteAsset.ts`
- Create: `packages/tasks-cloudinary/src/restoreAssets.ts`
- Create: `packages/tasks-cloudinary/src/generateDerivatives.ts`
- Create: `packages/tasks-cloudinary/src/addTags.ts`
- Create: `packages/tasks-cloudinary/src/removeTags.ts`
- Create: `packages/tasks-cloudinary/src/index.ts`
- Modify: `packages/tasks-cloudinary/test/tasks.test.ts`

**Interfaces:**

- Consumes: all Cloudinary DTOs and the port from Task 9.
- Produces: exactly 12 `cloudinary.*` tasks and raw implementations.

- [ ] **Step 1: Write failing upload and replacement tests**

Assert `publicId` is required and passed unchanged. Assert normal and large
uploads call their convergent `ensure*` methods. Assert replacement calls
`replaceAsset` and cannot silently use ensure behavior.

- [ ] **Step 2: Write failing read and mutation tests**

Cover exact delegation and results for get, paginated search, absolute update,
convergent rename, normalized delete, restore, async derivative submission,
add tags, and remove tags. Reject empty `assetIds`, `publicIds`, `tags`, and
`transformations`.

- [ ] **Step 3: Run all tests and confirm the red state**

Run: `pnpm -C packages/tasks-cloudinary test`

Expected: FAIL with 12 missing task modules.

- [ ] **Step 4: Implement uploads, reads, and safe mutations**

Use `CLOUDINARY_SAFE_RETRY` for `uploadAsset`, `uploadLargeAsset`, `getAsset`,
`searchAssets`, `updateAsset`, convergent `renameAsset`, normalized
`deleteAsset`, `restoreAssets`, `addTags`, and `removeTags`.

Upload retries are safe because `ensureUpload` and `ensureLargeUpload` first
look up the deterministic public ID and create only when absent. Rename treats
"source missing, destination present" as success. Delete treats missing as
success. Tag operations are set-like and convergent.

- [ ] **Step 5: Implement destructive and billable operations**

Use `CLOUDINARY_NO_RETRY` for `replaceAsset` because overwriting is intentionally
destructive. Use `CLOUDINARY_NO_RETRY` for `generateDerivatives` because replay
can enqueue and charge for duplicate transformation work.

`generateDerivatives` requires `notificationUrl`, sets asynchronous eager
generation, and returns `accepted: true`. Cloudinary exposes completion through
notifications, not a polling endpoint. Do not add an await task.

- [ ] **Step 6: Export all 12 task and implementation pairs**

Export types, port symbols, retry constants, and every task pair. Do not import
the webhook subpath.

- [ ] **Step 7: Run focused verification**

Run:

```bash
pnpm -C packages/tasks-cloudinary test
pnpm -C packages/tasks-cloudinary typecheck
```

Expected: all task tests pass and TypeScript exits 0.

- [ ] **Step 8: Commit the Cloudinary tasks**

```bash
git add packages/tasks-cloudinary/src packages/tasks-cloudinary/test/tasks.test.ts
git commit -m "feat: add Cloudinary asset lifecycle tasks"
```

---

### Task 11: Add Cloudinary webhooks, docs, live-test shell, and review gate

**Files:**

- Create: `packages/tasks-cloudinary/src/webhooks/index.ts`
- Create: `packages/tasks-cloudinary/test/webhooks.test.ts`
- Create: `packages/tasks-cloudinary/test/tasks.live.test.ts`
- Create: `packages/tasks-cloudinary/README.md`

**Interfaces:**

- Produces: `verifyCloudinarySignature` and `cloudinaryAdapter`.

```ts
export interface CloudinaryWebhookPayload {
  notification_type?: string;
  public_id?: string;
  [key: string]: unknown;
}

export interface CloudinaryAdapterOptions {
  apiSecret?: string;
  toleranceSeconds?: number;
  now?: () => number;
  onEvent(ctx: {
    notificationType: string;
    payload: CloudinaryWebhookPayload;
  }): WebhookDispatch | null;
}
```

- [ ] **Step 1: Write failing notification signature tests**

Verify `x-cld-signature` against SHA-1 of
`rawBody + x-cld-timestamp + apiSecret`, and enforce a two-hour default
tolerance. Test valid, tampered, wrong-secret, missing headers, expired, and
mapping cases.

- [ ] **Step 2: Run tests and confirm the red state**

Run: `pnpm -C packages/tasks-cloudinary test -- webhooks.test.ts`

Expected: FAIL because the webhook adapter is missing.

- [ ] **Step 3: Implement the registration-free adapter**

Use `node:crypto` and constant-time comparison. Read `CLOUDINARY_API_SECRET`
inside `verify`. Do not initialize or import the configured Cloudinary SDK.
Map `notification_type ?? ""` through caller-provided routing.

- [ ] **Step 4: Add README and live-test shell**

Document all 12 tasks, deterministic public ID idempotency, replacement and
derivative zero-retry behavior, source limits, pagination, and notification
completion. Add this env table:

| Variable | Required | Purpose |
| --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME` | Yes | Selects the Cloudinary product environment |
| `CLOUDINARY_API_KEY` | Yes | Identifies API requests |
| `CLOUDINARY_API_SECRET` | Yes | Authenticates API calls and verifies notifications |

Guard the live suite with `RUN_LIVE=1`. Allow get/search by default. Require
`RUN_LIVE_MUTATING=1` for upload, replacement, rename, delete, restore,
derivative, and tag tests.

- [ ] **Step 5: Run the Cloudinary package review gate**

Run:

```bash
pnpm -C packages/tasks-cloudinary build
pnpm -C packages/tasks-cloudinary test
pnpm -C packages/tasks-cloudinary typecheck
```

Expected: all commands exit 0 and live tests skip by default.

- [ ] **Step 6: Review the package before proceeding**

- [ ] Confirm exactly 12 `cloudinary.*` task names and raw implementations.
- [ ] Confirm every upload requires a deterministic public ID.
- [ ] Confirm replacement and derivative generation use zero retries.
- [ ] Confirm rename, delete, tags, and restore converge safely on replay.
- [ ] Confirm no local path, stream, or SDK response crosses a task boundary.
- [ ] Confirm asynchronous derivatives complete through signed notifications,
  with no invented await task.
- [ ] Confirm README and env names match code.

- [ ] **Step 7: Commit the reviewed package**

```bash
git add packages/tasks-cloudinary
git commit -m "feat: finish Cloudinary task pack"
```

---

### Task 12: Build the AI media pipeline composition example

**Files:**

- Create: `examples/ai-media-pipeline/package.json`
- Create: `examples/ai-media-pipeline/tsconfig.json`
- Create: `examples/ai-media-pipeline/.env.example`
- Create: `examples/ai-media-pipeline/README.md`
- Create: `examples/ai-media-pipeline/src/config.ts`
- Create: `examples/ai-media-pipeline/src/pipeline.ts`
- Create: `examples/ai-media-pipeline/src/main.ts`
- Create: `examples/ai-media-pipeline/src/cron-trigger.ts`
- Create: `examples/ai-media-pipeline/test/pipeline.test.ts`
- Create: `examples/ai-media-pipeline/test/pipeline.live.test.ts`

**Interfaces:**

- Consumes: `replicate.createPrediction`, `replicate.awaitPrediction`,
  `cloudinary.uploadAsset`, and `elevenlabs.createSpeech`.
- Produces:

```ts
export interface AiMediaPipelineInput {
  prompt?: string;
  narration?: string;
  predictionVersion?: string;
  voiceId?: string;
  assetPublicId?: string;
  narrationPublicId?: string;
}

export interface AiMediaPipelineResult {
  predictionId: string;
  cloudinaryAsset: {
    publicId: string;
    secureUrl: string;
  };
  narration: {
    publicId: string;
    secureUrl: string;
  };
}

export async function runAiMediaPipelineImpl(
  input: AiMediaPipelineInput,
): Promise<AiMediaPipelineResult>;
```

- [ ] **Step 1: Scaffold the private example**

Use package name `@render-lab/ai-media-pipeline`. Add workspace dependencies on
the three new vendor packs, `@render-lab/triggers`, and exact
`@renderinc/sdk:0.6.0`. Use the standard build, dev, start, cron trigger, test,
live-test, and type-check scripts.

- [ ] **Step 2: Write the failing hermetic composition test**

Use raw implementations and injected fake ports. Prove this data flow:

1. `createPredictionImpl` receives the prompt.
2. `awaitPredictionImpl` returns a succeeded prediction with one temporary
   HTTPS media URL.
3. `uploadAssetImpl` receives that URL and the deterministic image public ID.
4. `createSpeechImpl` returns a narration below the 1 MiB inline limit.
5. `uploadAssetImpl` receives the narration as a validated data URI and stores
   it under a deterministic audio public ID.

```ts
it("persists generated image and narration through Cloudinary", async () => {
  const prediction = await createPredictionImpl(
    { version: "owner/model:version", input: { prompt: "A lunar greenhouse" } },
    { replicate: fakeReplicateCreating("pred_1") },
  );
  const completed = await awaitPredictionImpl(
    { predictionId: prediction.prediction.predictionId },
    { replicate: fakeReplicateSucceeded("https://replicate.delivery/image.png") },
  );
  const imageUrl = completed.prediction.outputMedia[0]!.url;

  const uploaded = await uploadAssetImpl(
    {
      publicId: "wave-4/lunar-greenhouse",
      resourceType: "image",
      source: { kind: "url", url: imageUrl },
    },
    { cloudinary: fakeCloudinaryUpload() },
  );

  const narration = await createSpeechImpl(
    { text: "A greenhouse on the Moon.", voiceId: "voice_1" },
    { elevenlabs: fakeElevenLabsSpeechBase64("audio/mpeg", "bmFycmF0aW9u") },
  );
  if (narration.media.kind !== "base64") {
    throw new Error("Expected bounded base64 narration");
  }

  const narrationAsset = await uploadAssetImpl(
    {
      publicId: "wave-4/lunar-greenhouse-narration",
      resourceType: "video",
      source: {
        kind: "dataUri",
        dataUri: `data:${narration.media.metadata.contentType};base64,${narration.media.base64}`,
        contentType: narration.media.metadata.contentType,
        byteCount: narration.media.metadata.byteCount!,
      },
    },
    { cloudinary: fakeCloudinaryAudioUpload() },
  );

  expect(uploaded.asset.secureUrl).toContain("cloudinary.com");
  expect(narrationAsset.asset.secureUrl).toContain("cloudinary.com");
});
```

Cloudinary classifies audio assets under `resourceType: "video"`, so the
narration upload intentionally uses that value.

- [ ] **Step 3: Run the test and confirm the red state**

Run: `pnpm -C examples/ai-media-pipeline test`

Expected: FAIL because the example and helper fakes do not exist.

- [ ] **Step 4: Implement config and workflow**

`config.ts` resolves defaults only for nonsecret values. The workflow calls the
five wrapped tasks in the same order as the test. It rejects a successful
prediction without an HTTPS `outputMedia` entry. It rejects narration that is
not a bounded base64 result, converts the bounded result to a validated data
URI, and persists it with `cloudinary.uploadAsset`. It returns only IDs and the
two durable Cloudinary URLs.

Do not return or log the Replicate output object or base64 narration.

- [ ] **Step 5: Add entry points**

`main.ts` imports `./pipeline.js` to register the workflow and defines a
`system.ping` task. `cron-trigger.ts` follows the existing trigger helper
pattern and starts `media.runAiMediaPipeline`.

- [ ] **Step 6: Add live test, README, and env example**

Guard the live test with both `RUN_LIVE=1` and `RUN_LIVE_BILLABLE=1`. Document
the full pipeline, bounded handoffs, temporary Replicate URL, deterministic
Cloudinary IDs, and the 1 MiB narration limit. Include these variables:

```dotenv
REPLICATE_API_TOKEN=
REPLICATE_PREDICTION_VERSION=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
```

- [ ] **Step 7: Verify the example**

Run:

```bash
pnpm -C examples/ai-media-pipeline build
pnpm -C examples/ai-media-pipeline test
pnpm -C examples/ai-media-pipeline typecheck
```

Expected: all commands exit 0, the Tier 1 composition test passes, and the live
suite skips.

- [ ] **Step 8: Commit the example**

```bash
git add examples/ai-media-pipeline
git commit -m "feat: add AI media pipeline example"
```

---

### Task 13: Run Wave 4 verification and final review

**Files:**

- Modify only files required to fix failures found by this gate.
- Do not modify `docs/verification-tracker.md` unless a real live run succeeds.

**Interfaces:**

- Consumes: all deliverables from Tasks 1 through 12.
- Produces: a buildable, type-safe, hermetically tested Wave 4.

- [ ] **Step 1: Verify task counts and names**

Run:

```bash
rg 'name: "(elevenlabs|replicate|cloudinary)\.' \
  packages/tasks-elevenlabs/src packages/tasks-replicate/src \
  packages/tasks-cloudinary/src
```

Expected: 36 matches total, with exactly 12 unique names per namespace and all
names matching the approved Wave 4 spec.

- [ ] **Step 2: Verify forbidden binary and registration patterns**

Run:

```bash
rg 'Promise<(Buffer|Blob|ReadableStream)|return .*Buffer' \
  packages/tasks-elevenlabs/src packages/tasks-replicate/src \
  packages/tasks-cloudinary/src
rg 'from "\.\./index\.js"|task\(' \
  packages/tasks-elevenlabs/src/webhooks \
  packages/tasks-replicate/src/webhooks \
  packages/tasks-cloudinary/src/webhooks
```

Expected: both commands return no matches.

- [ ] **Step 3: Re-run every package review gate**

Run:

```bash
pnpm -C packages/media-contract build &&
pnpm -C packages/media-contract test &&
pnpm -C packages/media-contract typecheck
pnpm -C packages/tasks-elevenlabs build &&
pnpm -C packages/tasks-elevenlabs test &&
pnpm -C packages/tasks-elevenlabs typecheck
pnpm -C packages/tasks-replicate build &&
pnpm -C packages/tasks-replicate test &&
pnpm -C packages/tasks-replicate typecheck
pnpm -C packages/tasks-cloudinary build &&
pnpm -C packages/tasks-cloudinary test &&
pnpm -C packages/tasks-cloudinary typecheck
pnpm -C examples/ai-media-pipeline build &&
pnpm -C examples/ai-media-pipeline test &&
pnpm -C examples/ai-media-pipeline typecheck
```

Expected: every command exits 0. Tier 1 tests pass. Live tests skip.

- [ ] **Step 4: Run the repository-wide gate**

Run:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Expected: every workspace builds, all hermetic tests pass, all live tests skip,
and every workspace type-checks.

- [ ] **Step 5: Perform the final contract review**

- [ ] Confirm SDK 0.6.0 remains exact everywhere.
- [ ] Confirm npm SDK choices remain the versions recorded in Global
  constraints, unless npm reports a newer stable version at implementation
  time. If updating, use the new stable version, refresh the lockfile, and
  record the tested version in the package README.
- [ ] Confirm all 36 task boundaries are JSON-serializable.
- [ ] Confirm every media fetch, decode, collect, or upload has an explicit byte
  limit.
- [ ] Confirm every create, await, cancel or cleanup, and notification behavior
  matches the vendor's actual API.
- [ ] Confirm create and billable operations have zero retries unless a
  documented stable identity makes replay convergent.
- [ ] Confirm each webhook verifies the raw body, rejects stale timestamps, and
  is registration-free.
- [ ] Confirm the example landed only after all three package gates passed.
- [ ] Confirm Render Markdown style: title case for the H1, sentence case for
  in-page headings, consistent list phrasing, descriptive links, serial commas,
  and no semicolons in prose.
- [ ] Confirm `docs/verification-tracker.md` remains unchanged unless a
  credentialed live test actually ran successfully.

- [ ] **Step 6: Commit gate fixes, if any**

```bash
git add packages/media-contract packages/tasks-elevenlabs \
  packages/tasks-replicate packages/tasks-cloudinary \
  examples/ai-media-pipeline AGENTS.md docs/adr pnpm-lock.yaml
git commit -m "test: verify voice and media expansion wave"
```

Skip this commit when the gate required no changes.

---

## Self-review notes

- **Spec coverage:** Tasks 2 through 5 cover all 12 ElevenLabs operations.
  Tasks 6 through 8 cover all 12 Replicate operations. Tasks 9 through 11 cover
  all 12 Cloudinary operations. Task 12 composes Replicate, Cloudinary, and
  ElevenLabs. Task 13 runs every package and wave command required by the
  design.
- **Media seam:** Task 1 places shared policy and DTO vocabulary in a dedicated
  registration-free package. It builds on `tasks-core` bounded-output helpers
  without adding media policy to that module.
- **Bounded transfer:** Every source, destination, inline result, and generated
  output has a hard or caller-supplied byte limit. URL and signed PUT handoffs
  are the default.
- **Lifecycle coverage:** ElevenLabs dubbing includes trigger, get, await,
  export, and cleanup. Replicate predictions and trainings include trigger,
  get, await, and cancel. Cloudinary derivatives use signed notifications
  because Cloudinary does not expose a polling endpoint.
- **Retry and idempotency:** Billable ElevenLabs and Replicate creates use zero
  retries. Cloudinary upload is find-or-create by deterministic public ID.
  Replacement and derivative submission use zero retries. Repeated cancel,
  delete, and convergent mutations normalize safely.
- **Webhook coverage:** All three packs include raw-body signature verification,
  timestamp tolerance, caller routing, and registration-free exports.
- **Type consistency:** Task and port signatures use the same DTO names
  throughout. The example consumes `outputMedia`, bounded `Base64MediaResult`,
  `DataUriMediaSource`, and `secureUrl` exactly as defined.
- **Placeholder scan:** The plan contains no deferred implementation markers.
  The ADR renumbering rule is deterministic and protects existing decisions.
- **Execution order:** The shared contract is first. Each package reaches its
  review gate before the example starts. Repository verification is last.
