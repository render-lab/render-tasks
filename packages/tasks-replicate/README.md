# @render-lab/tasks-replicate

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/replicate/#verification)

**Before running these operations**

- `replicate.createPrediction`, `replicate.createTraining`, `replicate.uploadFile` — Inputs leave your service and compute can incur charges. Use synthetic files and limit the run budget.
- `replicate.deleteFile` — Confirm the file ID and save a copy before deletion.
<!-- verification:end -->

Durable [Replicate](https://replicate.com) tasks for [Render Workflows](https://render.com/docs/workflows).

Run any Replicate model as a prediction, fine-tune with a training run, upload
model inputs, and look up models — each as a namespaced, durable task. This pack
uses the official [`replicate`](https://www.npmjs.com/package/replicate) SDK but
**never calls `replicate.run()` or any SDK waiter**: those block and poll
internally, hiding each attempt from Render Workflows. Instead every task is one
vendor call, and durable retries own the waiting. Media crosses the task boundary
as URL references (`@render-lab/media-contract`), never as downloaded binary.

```ts
import {
  createPrediction,
  getPrediction,
  awaitPrediction,
  cancelPrediction,
  createTraining,
  getTraining,
  awaitTraining,
  cancelTraining,
  uploadFile,
  getFile,
  deleteFile,
  getModel,
} from "@render-lab/tasks-replicate";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `replicate.createPrediction` | `CreatePredictionInput` | `CreatePredictionResult` | none (0 retries) |
| `replicate.getPrediction` | `GetPredictionInput` | `GetPredictionResult` | read (3× backoff) |
| `replicate.awaitPrediction` | `AwaitPredictionInput` | `AwaitPredictionResult` | await (poll every 5s up to 1h) |
| `replicate.cancelPrediction` | `CancelPredictionInput` | `CancelPredictionResult` | read (3× backoff) |
| `replicate.createTraining` | `CreateTrainingInput` | `CreateTrainingResult` | none (0 retries) |
| `replicate.getTraining` | `GetTrainingInput` | `GetTrainingResult` | read (3× backoff) |
| `replicate.awaitTraining` | `AwaitTrainingInput` | `AwaitTrainingResult` | await (poll every 30s up to 24h) |
| `replicate.cancelTraining` | `CancelTrainingInput` | `CancelTrainingResult` | read (3× backoff) |
| `replicate.uploadFile` | `UploadFileInput` | `UploadFileResult` | none (0 retries) |
| `replicate.getFile` | `GetFileInput` | `GetFileResult` | read (3× backoff) |
| `replicate.deleteFile` | `DeleteFileInput` | `DeleteFileResult` | read (3× backoff) |
| `replicate.getModel` | `GetModelInput` | `GetModelResult` | read (3× backoff) |

**Zero retries on creates and uploads.** `createPrediction`, `createTraining`,
and `uploadFile` get zero durable retries: a replay would spawn a second billable
prediction/training or upload a duplicate file (Replicate has no find-or-create).
You resume instead via the matching `get*`/`await*` task using the returned id.

**Durable waits.** `awaitPrediction` and `awaitTraining` poll by throwing: while
`starting`/`processing` they throw a progress error the fixed-interval retry
re-runs; on `failed`/`canceled` they throw a terminal error so a failure is never
retried as ordinary progress; on `succeeded` they return. Predictions poll every
5s for up to an hour; trainings — which run far longer — poll every 30s for up to
a day. Status handling is exhaustive (a `never` check).

**Idempotent cancels/deletes.** `cancelPrediction`, `cancelTraining`, and
`deleteFile` normalize an already-terminal or missing resource (404/409) to
success, so a retried cancel returns the existing terminal object and a repeated
delete returns `{ fileId, deleted: true }`.

## Media handoff and payload limits

Task inputs and results are JSON-serializable DTOs only (ADR-0003). Model inputs
may carry `MediaSource` values (a `{ kind: "url" }` HTTPS reference or a bounded
`{ kind: "dataUri" }` ≤ 1 MiB payload); the adapter recursively converts each to
the URL/data-URI string Replicate resolves. Prediction and training **outputs**
are returned as `output` (the raw JSON) plus `outputMedia: UrlMediaResult[]` —
every HTTPS file URL found nested anywhere in the output, with a guessed content
type. **No downloaded binary ever crosses the boundary.**

`uploadFile` fetches a URL source under an explicit `maxSourceBytes` limit
(default `DEFAULT_TRANSFER_MAX_BYTES`, 100 MiB) or decodes a validated data URI,
uploads it via the Replicate files API, and returns a URL-referenced `FileDTO`.
Oversized sources are rejected before the upload with guidance to narrow the
source or pass its URL. Every workflow argument and result stays below the 4 MB
platform limit; inline base64 is capped at 1 MiB by the media contract.

**Temporary output URLs expire.** Prediction and training output URLs, and file
download URLs, are time-limited by Replicate. Persist anything you need to keep
(for example to Cloudinary) rather than storing the URL for later.

## Prediction lifecycle example

```ts
const { prediction } = await ctx.run(createPrediction, {
  version: "stability-ai/sdxl:<version-id>",
  input: {
    prompt: "an astronaut riding a horse",
    image: { kind: "url", url: "https://example.com/ref.png" },
  },
});
const done = await ctx.run(awaitPrediction, { predictionId: prediction.predictionId });
for (const media of done.prediction.outputMedia) {
  // media.url is a temporary HTTPS URL — persist it downstream.
}
```

## Training lifecycle example

```ts
const upload = await ctx.run(uploadFile, {
  source: { kind: "url", url: "https://example.com/training-data.zip" },
  name: "training-data.zip",
  maxSourceBytes: 50_000_000,
});
const { training } = await ctx.run(createTraining, {
  owner: "acme",
  model: "flux-lora",
  versionId: "<base-version-id>",
  destination: "acme/flux-lora-out",
  input: { input_images: upload.file.url },
});
const trained = await ctx.run(awaitTraining, { trainingId: training.trainingId });
```

## Environment contract

Credentials load **lazily on first use**, never at import — pulling in the pack
for one task does not require the token up front (ADR-0007).

| Variable | Required | Purpose |
| --- | --- | --- |
| `REPLICATE_API_TOKEN` | Yes, for tasks | Authenticates Replicate API calls |
| `REPLICATE_WEBHOOK_SIGNING_SECRET` | Yes, for webhooks | Verifies signed webhook requests |

## Webhooks

The registration-free `./webhooks` subpath (ADR-0017) verifies Replicate's
[Standard Webhooks](https://www.standardwebhooks.com) signatures over the raw
body. It imports only `node:crypto` and `@render-lab/triggers` types — no package
root, no `task()`, no SDK client, no import-time credential read. The secret is
read inside `verify()`.

Replicate sends three headers: `webhook-id` (a stable per-message id — **dedupe
replays on it**), `webhook-timestamp` (the replay window; default tolerance five
minutes), and `webhook-signature` (space-delimited `v1,<base64>` entries; any
match passes). The signed content is `${id}.${timestamp}.${rawBody}`. Because
delivery is at-least-once and can arrive out of order, dedupe by `webhook-id` and
treat the payload `status` as the source of truth rather than assuming order.

```ts
import { replicateAdapter } from "@render-lab/tasks-replicate/webhooks";

const adapter = replicateAdapter({
  // secret defaults to REPLICATE_WEBHOOK_SIGNING_SECRET
  onEvent: ({ webhookId, payload }) =>
    payload.status === "succeeded"
      ? { task: "media.persist", args: [{ webhookId, predictionId: payload.id }] }
      : null,
});
```

## Testing

```bash
pnpm -C packages/tasks-replicate test        # Tier 1: hermetic, no secrets/network
pnpm -C packages/tasks-replicate test:live   # Tier 2: RUN_LIVE=1 + REPLICATE_API_TOKEN
```

The live suite is guarded by `describe.skipIf(!process.env.RUN_LIVE)`. A
nonbillable `getModel` lookup runs by default under `RUN_LIVE`; the prediction,
training, and upload cases additionally require `RUN_LIVE_BILLABLE=1`.
