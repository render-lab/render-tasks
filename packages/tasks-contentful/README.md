# @render-lab/tasks-contentful

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 11 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/contentful/#verification)

**Before running these operations**

- `contentful.publishAsset`, `contentful.publishEntry`, `contentful.unpublishEntry`, `contentful.deleteEntry` — These changes can affect a live site. Verify the space, environment and entry or asset ID in a sandbox first.
<!-- verification:end -->

Durable [Contentful](https://www.contentful.com) tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getEntries,
  getEntry,
  createEntry,
  updateEntry,
  publishEntry,
  unpublishEntry,
  deleteEntry,
  getAssets,
  createAsset,
  publishAsset,
  getContentTypes,
} from "@render-lab/tasks-contentful";
```

| Task                          | Input                                       | Output              |
| ----------------------------- | ------------------------------------------- | ------------------- |
| `contentful.getEntries`       | `{ query? }`                                | `EntryCollection`   |
| `contentful.getEntry`         | `{ id }`                                     | `EntryDTO`          |
| `contentful.createEntry`      | `{ contentType, fields, entryId? }`         | `EntryDTO`          |
| `contentful.updateEntry`      | `{ id, version, fields }`                    | `EntryDTO`          |
| `contentful.publishEntry`     | `{ id, version }`                            | `EntryDTO`          |
| `contentful.unpublishEntry`   | `{ id, version }`                            | `EntryDTO`          |
| `contentful.deleteEntry`      | `{ id }`                                     | `{ id, deleted }`   |
| `contentful.getAssets`        | `{ query? }`                                | `AssetCollection`   |
| `contentful.createAsset`      | `{ fields, assetId?, processLocales? }`     | `AssetDTO`          |
| `contentful.publishAsset`     | `{ id, version }`                            | `AssetDTO`          |
| `contentful.getContentTypes`  | `{ query? }`                                | `ContentTypeCollection` |

`EntryDTO`/`AssetDTO` flatten Contentful's `sys` into `{ id, version, publishedVersion, createdAt, updatedAt, … }` and pass `fields` through locale-keyed (`{ title: { "en-US": "Hi" } }`), exactly as Contentful stores them. Collections are `{ items, total, skip, limit }`, byte-bounded against the 4 MB task-result cap.

### Two APIs, two tokens

Reads that serve published content — `getEntries`, `getAssets` — use the **Delivery API** (`cdn.contentful.com`) with `CONTENTFUL_CDA_TOKEN`. `getEntry` and every write use the **Management API** (`api.contentful.com`) with `CONTENTFUL_CMA_TOKEN`, so a write can read the current `sys.version` first. Each client is constructed lazily on first use, so a task only needs the token it actually uses.

### Optimistic concurrency & retries

Reads and `deleteEntry` (whose port swallows a 404) run under `CONTENTFUL_RETRY`. Every version-based write — `createEntry`, `updateEntry`, `publishEntry`, `unpublishEntry`, `createAsset`, `publishAsset` — runs under `CONTENTFUL_NO_RETRY`: each consumes and bumps `sys.version`, so a blind replay would hit a 409 `VersionMismatch` and fail a write that actually succeeded. On a transient failure, re-read the entry (`getEntry`) for the fresh version and re-issue (ADR-0005, ADR-0018). `createEntry` with `entryId` (a `PUT`) is identifiable across a replay; a bare `POST` create is not. `createAsset` also triggers per-locale processing, which completes asynchronously on Contentful's side — publish the asset once its file URL is populated.

## Install

```bash
pnpm add @render-lab/tasks-contentful @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `@render-lab/triggers` is an optional peer (webhook adapter only). The default port talks to the Contentful REST APIs over the global `fetch` — no vendor SDK dependency.

## Environment contract

| Variable                    | Required | Purpose                                                                       |
| --------------------------- | -------- | ----------------------------------------------------------------------------- |
| `CONTENTFUL_SPACE_ID`       | yes      | Space id. Read **lazily** on first API call, never at import.                   |
| `CONTENTFUL_ENVIRONMENT`    | no       | Environment id (default `master`). Read lazily.                                |
| `CONTENTFUL_CMA_TOKEN`      | for writes + `getEntry` | Management API token. Read lazily on first CMA call.            |
| `CONTENTFUL_CDA_TOKEN`      | for `getEntries`/`getAssets` | Delivery API token. Read lazily on first CDA call.        |
| `CONTENTFUL_WEBHOOK_SECRET` | no       | Signing secret for the webhook adapter. Read lazily at verify time.            |

A missing required var throws a clear error from the task that needs it (fail-close, ADR-0007). Any non-2xx response throws so the durable retry policy is the single source of truth (ADR-0005).

## Webhooks

Contentful signs webhook requests (when [request verification](https://www.contentful.com/developers/docs/webhooks/request-verification/) is enabled) with an HMAC-SHA256 over a canonical string of method + path + signed headers + body. The adapter reimplements that algorithm (no vendor toolkit import) and lives at a registration-free subpath (ADR-0017):

```ts
import { contentfulAdapter } from "@render-lab/tasks-contentful/webhooks";

const adapter = contentfulAdapter({
  // secret defaults to CONTENTFUL_WEBHOOK_SECRET
  path: "/webhooks/contentful", // must match the route Contentful posts to (part of the signature)
  onEvent: ({ topic, payload }) =>
    topic === "ContentManagement.Entry.publish"
      ? { task: "content.index", args: [{ id: payload.sys?.id }] }
      : null,
});
```

Because the signature covers the request path, you **must** pass the `path` your webhook is delivered to (and `method`, default `POST`). `verify` also enforces a `ttlSeconds` freshness window (default 30). `map` routes on the `X-Contentful-Topic` header.

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `ContentfulPort` interface, so they unit-test without touching the network:

```ts
import { publishEntryImpl, type ContentfulPort } from "@render-lab/tasks-contentful";

const contentful = {
  publishEntry: async () => ({ id: "e1", type: "Entry", contentType: "post", version: 4, publishedVersion: 3, createdAt: null, updatedAt: null, fields: {} }),
} as ContentfulPort;
await publishEntryImpl({ id: "e1", version: 3 }, { contentful });
```

Run the tests with `pnpm -C packages/tasks-contentful test`.
