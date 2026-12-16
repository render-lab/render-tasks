# @render-lab/tasks-cloudinary

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/cloudinary/#verification)

**Before running these operations**

- `cloudinary.deleteAsset`, `cloudinary.replaceAsset`, `cloudinary.renameAsset`, `cloudinary.restoreAssets` — Confirm the asset ID and keep a recoverable copy before replacing or deleting media.
<!-- verification:end -->

Durable [Cloudinary](https://cloudinary.com) asset lifecycle tasks for
[Render Workflows](https://render.com/docs/workflows). Upload, replace, search,
tag, rename, delete, restore, and generate derivatives of media assets — each as
a namespaced, versioned, retry-policied durable task you import and call.

## Why this pack

Cloudinary is the persistence layer for an AI media pipeline: a model on
Replicate emits a temporary delivery URL, and this pack streams that URL into a
durable Cloudinary asset without the bytes ever entering a workflow argument. It
follows the repo's [bounded media handoff](../media-contract) contract — inputs
arrive as a `MediaSource` (an HTTPS URL or a bounded data URI), never a local
path, and Cloudinary is never asked to fetch a remote URL itself. Uploads are
keyed by a deterministic public id so a durable retry converges on the same
asset instead of creating a duplicate.

## Install

```bash
pnpm add @render-lab/tasks-cloudinary @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency that accepts any 1.x, so the pack uses the
workflow service's copy. `cloudinary` is bundled as a regular dependency and stays encapsulated
inside the task functions.

## Import

Importing the package root registers all 12 `cloudinary.*` tasks with the
Workflows `TaskRegistry` as a side effect:

```ts
import "@render-lab/tasks-cloudinary";
```

Or import the wrapped tasks and raw implementations directly:

```ts
import {
  uploadAsset,
  uploadAssetImpl,
  searchAssets,
} from "@render-lab/tasks-cloudinary";
```

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `cloudinary.uploadAsset` | `UploadAssetInput` | `AssetResult` | safe (find-or-create) |
| `cloudinary.uploadLargeAsset` | `UploadLargeAssetInput` | `AssetResult` | safe (find-or-create) |
| `cloudinary.replaceAsset` | `ReplaceAssetInput` | `AssetResult` | none (destructive) |
| `cloudinary.getAsset` | `GetAssetInput` | `AssetResult` | safe |
| `cloudinary.searchAssets` | `SearchAssetsInput` | `SearchAssetsResult` | safe |
| `cloudinary.updateAsset` | `UpdateAssetInput` | `AssetResult` | safe |
| `cloudinary.renameAsset` | `RenameAssetInput` | `RenameAssetResult` | safe (convergent) |
| `cloudinary.deleteAsset` | `DeleteAssetInput` | `DeleteAssetResult` | safe (normalized) |
| `cloudinary.restoreAssets` | `RestoreAssetsInput` | `RestoreAssetsResult` | safe |
| `cloudinary.generateDerivatives` | `GenerateDerivativesInput` | `GenerateDerivativesResult` | none (billable) |
| `cloudinary.addTags` | `AddTagsInput` | `TagAssetsResult` | safe (set-like) |
| `cloudinary.removeTags` | `RemoveTagsInput` | `TagAssetsResult` | safe (set-like) |

### Retry policy

Two policies live in [`src/retry.ts`](src/retry.ts), and Cloudinary's SDK
exposes no automatic request-retry knob, so the durable task retry is the single
source of truth ([ADR-0005](../../docs/adr/0005-baked-in-retry-vendor-retries-off.md)).

- **`CLOUDINARY_SAFE_RETRY`** (3 tries, ~1s/2s/4s backoff) applies to every
  convergent operation: both uploads (guarded by a deterministic public id),
  reads, absolute updates, rename, delete, restore, and tag mutations. Replaying
  any of these reaches the same end state.
- **`CLOUDINARY_NO_RETRY`** (zero retries) applies to `replaceAsset` because
  overwriting is intentionally destructive, and to `generateDerivatives` because
  a replay can enqueue and charge for duplicate transformation work.

### Idempotency and lifecycle

- **Uploads are find-or-create.** `uploadAsset` and `uploadLargeAsset` look up
  the deterministic `publicId` first and return the existing asset without
  re-uploading. If two runs race, the loser fetches and returns the winner.
- **Rename is convergent.** A "source missing, destination present" outcome is
  treated as already-renamed success.
- **Delete is normalized.** A missing asset resolves to `{ deleted: true }`.
- **Derivatives complete through notifications.** `generateDerivatives` submits
  asynchronous eager generation and returns `accepted: true`. Cloudinary reports
  completion through a signed notification webhook, not a polling endpoint, so
  there is deliberately no `await` task — wire the notification URL to the
  webhook adapter below.

## Media handoff and byte limits

Media inputs cross the task boundary only as the shared
[`MediaSource`](../media-contract) — an HTTPS `url` or a `dataUri` whose decoded
payload is at most 1 MiB (`MAX_INLINE_MEDIA_BYTES`). A local file path never
crosses the boundary, and Cloudinary never fetches a remote URL server-side.

URL sources are streamed through a byte-counting reader that aborts once the
transfer exceeds `maxSourceBytes` (default `DEFAULT_TRANSFER_MAX_BYTES`,
100 MiB). This keeps every workflow argument and result well under the 4 MB
platform limit: task results carry only the flattened asset DTO — ids,
`secureUrl`, dimensions, tags — never the bytes. If a source is larger than the
limit, the task fails with guidance to raise `maxSourceBytes` or upload a
smaller asset.

## Example: persist a generated image

```ts
import { createPredictionImpl, awaitPredictionImpl } from "@render-lab/tasks-replicate";
import { uploadAssetImpl } from "@render-lab/tasks-cloudinary";

const created = await createPredictionImpl({
  version: "owner/model:version",
  input: { prompt: "A lunar greenhouse" },
});
const done = await awaitPredictionImpl({
  predictionId: created.prediction.predictionId,
});

// The Replicate delivery URL streams straight into Cloudinary — the bytes never
// enter a workflow argument.
const uploaded = await uploadAssetImpl({
  publicId: "wave-4/lunar-greenhouse",
  resourceType: "image",
  source: { kind: "url", url: done.prediction.outputMedia[0]!.url },
});
console.log(uploaded.asset.secureUrl);
```

## Webhook adapter

The `./webhooks` subpath is registration-free
([ADR-0017](../../docs/adr/0017-vendor-packs-own-webhook-adapters.md)): it
imports only `node:crypto` and `@render-lab/triggers` types, never the package
root, and reads the API secret lazily inside `verify()`.

`verifyCloudinarySignature` checks `X-Cld-Signature` against the SHA-1 of
`rawBody + X-Cld-Timestamp + apiSecret` in constant time, and rejects
timestamps outside a two-hour tolerance (past or future).

```ts
import { cloudinaryAdapter } from "@render-lab/tasks-cloudinary/webhooks";

const adapter = cloudinaryAdapter({
  // apiSecret defaults to CLOUDINARY_API_SECRET, read only inside verify().
  onEvent: ({ notificationType, payload }) =>
    notificationType === "eager"
      ? { task: "media.onDerivativesReady", args: [{ publicId: payload.public_id }] }
      : null,
});
```

## Environment contract

Credentials load lazily
([ADR-0007](../../docs/adr/0007-env-contract-and-fail-fast.md)): constructing the
default port never touches the environment. `cloudinary.config` runs on the
first task call, and a missing variable fails close to the task that needs it.

| Variable | Required | Purpose |
| --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME` | Yes | Selects the Cloudinary product environment |
| `CLOUDINARY_API_KEY` | Yes | Identifies API requests |
| `CLOUDINARY_API_SECRET` | Yes | Authenticates API calls and verifies notifications |

## Testing

```bash
pnpm -C packages/tasks-cloudinary test        # Tier 1: hermetic, no secrets or network
pnpm -C packages/tasks-cloudinary test:live   # Tier 2: needs RUN_LIVE=1 + real credentials
```

Tier 1 tests inject a fake `CloudinaryPort` at the boundary — no secrets, no
network. The Tier 2 suite is guarded by `RUN_LIVE=1`: read-only search runs by
default, and every account-mutating case (upload, replace, rename, delete,
restore, derivatives, tags) is gated a second time behind `RUN_LIVE_MUTATING=1`.
