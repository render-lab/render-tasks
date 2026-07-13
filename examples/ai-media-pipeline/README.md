# ai-media-pipeline

A demo Render Workflow that generates an image, stores it, narrates it, and
stores the narration — composing three vendor packs with only bounded,
JSON-serializable handoffs between them:

- [`@render-lab/tasks-replicate`](../../packages/tasks-replicate) — generate an
  image with a hosted model.
- [`@render-lab/tasks-cloudinary`](../../packages/tasks-cloudinary) — persist
  both the image and the narration.
- [`@render-lab/tasks-elevenlabs`](../../packages/tasks-elevenlabs) — synthesize
  a short narration.

## The pipeline

`media.runAiMediaPipeline` runs five durable task calls in order:

1. `replicate.createPrediction` — start an async image generation (zero retry: a
   replay would spawn a second billable prediction).
2. `replicate.awaitPrediction` — poll to terminal success on a fixed interval.
3. `cloudinary.uploadAsset` — stream the **temporary** Replicate output URL into
   Cloudinary under a deterministic image public id.
4. `elevenlabs.createSpeech` — synthesize the narration as **bounded inline
   base64**.
5. `cloudinary.uploadAsset` — persist the narration under a deterministic audio
   public id.

### Bounded media handoffs

The image never enters the workflow as bytes: Replicate returns a URL reference
and Cloudinary streams it server-to-server. That URL is **temporary** — the
pipeline uploads it immediately rather than storing it.

The narration crosses as bounded inline base64. ElevenLabs returns at most
**1 MiB** (`MAX_INLINE_MEDIA_BYTES`) of decoded audio; anything larger requires a
signed PUT destination instead. The pipeline rejects a narration that is not a
bounded base64 result, converts the bounded bytes to a validated
`data:<contentType>;base64,...` URI, and hands that to Cloudinary. Cloudinary
classifies audio under `resourceType: "video"`, so the narration upload uses
that value intentionally.

### Deterministic Cloudinary ids

Both uploads use caller-chosen public ids (`assetPublicId` and
`narrationPublicId`, defaulting to `<assetPublicId>-narration`). Cloudinary
upload is find-or-create by public id, so a retried run converges on the same
asset instead of creating a duplicate.

### What the result contains

The result carries only the prediction id and the two durable Cloudinary URLs
and public ids. It never returns or logs the Replicate output object (temporary
URLs, logs) or the base64 narration bytes.

## Configuration

`config.ts` resolves nonsecret run values (prompt, narration, model version,
voice id, and the two public ids) from per-run input, then environment, then
defaults. Secrets are read lazily by each vendor pack on first task call
(ADR-0007) — never here.

| Variable | Required | Purpose |
| --- | --- | --- |
| `REPLICATE_API_TOKEN` | Yes | Authenticates Replicate predictions |
| `REPLICATE_PREDICTION_VERSION` | Yes | `owner/model:version` to run |
| `CLOUDINARY_CLOUD_NAME` | Yes | Cloudinary account cloud name |
| `CLOUDINARY_API_KEY` | Yes | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Yes | Cloudinary API secret |
| `ELEVENLABS_API_KEY` | Yes | Authenticates ElevenLabs text-to-speech |
| `ELEVENLABS_VOICE_ID` | Yes | Voice id used for the narration |
| `PIPELINE_PROMPT` | No | Image prompt (has a default) |
| `PIPELINE_NARRATION` | No | Narration text (has a default) |
| `PIPELINE_ASSET_PUBLIC_ID` | No | Deterministic image public id |
| `PIPELINE_NARRATION_PUBLIC_ID` | No | Deterministic audio public id |

`predictionVersion` and `voiceId` are nonsecret but have no universal default,
so a run fails fast if neither the input nor the environment supplies them.

## Run it locally

```bash
pnpm -r build                       # build the packages this example imports
cp examples/ai-media-pipeline/.env.example examples/ai-media-pipeline/.env
render workflows dev -- pnpm -C examples/ai-media-pipeline dev
render workflows start media.runAiMediaPipeline --local --input='[{}]'
```

## Tests

- `pnpm -C examples/ai-media-pipeline test` — Tier 1 hermetic composition test.
  It drives the raw `*Impl`s with injected fake vendor ports and proves the data
  flow (temporary image URL → Cloudinary, bounded base64 narration → data URI →
  Cloudinary). No secrets, no network.
- `pnpm -C examples/ai-media-pipeline test:live` — Tier 2. Guarded by both
  `RUN_LIVE=1` and `RUN_LIVE_BILLABLE=1` because it bills against all three
  vendors. Skipped by default.

## Scheduling

`cron-trigger.ts` dispatches `media.runAiMediaPipeline` on a schedule via
`@render-lab/triggers`. Deploy it as a separate Render cron job
(`start: node dist/cron-trigger.js`) with `WORKFLOW_SLUG` and `RENDER_API_KEY`
set; `CRON_TASK` / `CRON_INPUT` override the task and its args.
