# @render-lab/tasks-scrape

Durable web-scrape tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { fetchUrl, extractContent } from "@render-lab/tasks-scrape";
```

| Task            | Input                      | Output                              |
| --------------- | -------------------------- | ----------------------------------- |
| `scrape.fetch`  | `{ url, headers? }`        | `{ url, status, ok, contentType, body }` |
| `scrape.extract`| `{ html, baseUrl? }`       | `{ title, text, links }`            |

Two small operations that compose: fetch a page, then extract readable text from it. Keeping them separate lets a workflow **fan out** — fetch many URLs as parallel durable runs — and pass each body to `extract` on its own instance, which is exactly the dashboard lineage a plain helper can't give you.

- **`scrape.fetch`** follows redirects and returns the raw body. It **throws on 429/5xx** so the durable retry policy re-runs it, and **returns 4xx** (e.g. 404) to the caller so a genuine client error doesn't burn retries.
- **`scrape.extract`** is pure CPU work (no retry): it strips `script`/`style`/tags, decodes entities, collapses whitespace, and pulls out the `<title>` and de-duplicated absolute links.

## Install

```bash
pnpm add @render-lab/tasks-scrape @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. There is no vendor dependency — the default port uses global `fetch` (Node 18+).

## Environment contract

None. `scrape.fetch` takes everything it needs as input. Pass a `User-Agent` via `headers` if a site requires one.

## A note on extraction quality

`scrape.extract` is a **minimal, dependency-free** extractor — regex tag-stripping, not a DOM parser — which is enough to hand readable text to an LLM. It does not run JavaScript. For JS-rendered pages or precise DOM queries, swap in a Firecrawl/Browserbase-backed `ScrapePort`; the port interface is the seam for exactly that, and it's why this is a **capability** package rather than `tasks-firecrawl`.

## Extending & testing

Both operations export the wrapped task and its raw `*Impl`. `scrape.fetch` depends on a small `ScrapePort`, so it unit-tests without the network; the extraction transforms (`extract`, `htmlToText`, `extractLinks`, `extractTitle`) are pure and exported:

```ts
import { fetchUrlImpl, type ScrapePort } from "@render-lab/tasks-scrape";

const scrape: ScrapePort = {
  fetch: async () => ({ url, status: 200, ok: true, contentType: "text/html", body: "<p>hi</p>" }),
};
await fetchUrlImpl({ url: "https://example.com" }, { scrape });
```

Run the tests with `pnpm -C packages/tasks-scrape test`.
