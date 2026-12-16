# @render-lab/tasks-figma

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 8 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/figma/#verification)

**Before running these operations**

- `figma.postComment` — Comments can notify collaborators. Use a private test file and check mentions.
<!-- verification:end -->

Durable Figma tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getFile,
  exportFrame,
  listComments,
  postComment,
  getFileNodes,
  getComponents,
  getStyles,
  getVersions,
} from "@render-lab/tasks-figma";
```

| Task                  | Input                                       | Output               |
| --------------------- | ------------------------------------------- | -------------------- |
| `figma.getFile`       | `{ fileKey }`                               | `FigmaFile`          |
| `figma.exportFrame`   | `{ fileKey, nodeId, format?, scale? }`      | `ExportFrameResult`  |
| `figma.listComments`  | `{ fileKey }`                               | `FigmaComment[]`     |
| `figma.postComment`   | `{ fileKey, message, clientMeta? }`         | `FigmaComment`       |
| `figma.getFileNodes`  | `{ fileKey, ids }`                          | `GetFileNodesResult` |
| `figma.getComponents` | `{ fileKey }`                               | `FigmaComponent[]`   |
| `figma.getStyles`     | `{ fileKey }`                               | `FigmaStyle[]`       |
| `figma.getVersions`   | `{ fileKey }`                               | `FigmaVersion[]`     |

All tasks return JSON-serializable DTOs (`FigmaFile`, `ExportFrameResult`, `FigmaComment`, `FigmaNode`, `FigmaComponent`, `FigmaStyle`, `FigmaVersion`) — never raw Figma API responses. The default port is `fetch`-backed against the Figma REST API at `https://api.figma.com/v1`, authenticated with the `X-Figma-Token` header.

`figma.postComment` writes feedback back into a file via `POST /files/{fileKey}/comments`; `clientMeta` optionally pins the comment to a canvas position or frame offset. `figma.getFileNodes` flattens each requested node's document to `{ id, name, type }`.

`figma.exportFrame` defaults to `format: "png"` and `scale: 1`; it renders a node to a CDN image URL via `GET /images/{fileKey}?ids=&format=&scale=` and returns the node's URL.

## Install

```bash
pnpm add @render-lab/tasks-figma @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The package has no vendor dependency — it uses the global `fetch`.

## Environment contract

Credentials are read **lazily at the first API call**, never at import (ADR-0007), so importing the package for one task never requires another's secret.

| Variable      | Required | Purpose                                              |
| ------------- | -------- | ---------------------------------------------------- |
| `FIGMA_TOKEN` | yes      | Figma personal access token, sent as `X-Figma-Token`. |

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `FigmaPort` interface, so they unit-test without touching the network:

```ts
import { exportFrameImpl, type FigmaPort } from "@render-lab/tasks-figma";

const figma: Partial<FigmaPort> = {
  exportImage: async () => ({ url: "https://figma-cdn.example/img.png" }),
};
await exportFrameImpl(
  { fileKey: "abc", nodeId: "1:23" },
  { figma } as any,
);
```

Run the tests with `pnpm -C packages/tasks-figma test`.
