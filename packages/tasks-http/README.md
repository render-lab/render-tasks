# @render-lab/tasks-http

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 6/6 operations passed live checks, 6 on Render. Latest 2026-12-14. Results may predate this release.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/http/#verification)

**Before running these operations**

- `http.request`, `http.graphql`, `http.paginate`, `http.poll`, `http.download` — Use trusted destinations and restrict where credentials can be sent. Check whether a write succeeded before retrying it.
<!-- verification:end -->

Durable HTTP tasks for [Render Workflows](https://render.com/docs/workflows). No
vendor SDK — everything runs on the built-in `fetch`.

```ts
import { request, poll, graphql, paginate, download, webhookVerify } from "@render-lab/tasks-http";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

| Task                 | Input                                                        | Output                                      | Notes                    |
| -------------------- | ----------------------------------------------------------- | ------------------------------------------- | ------------------------ |
| `http.request`       | `{ method?, url, headers?, query?, body?, timeoutMs? }`      | `{ status, ok, headers, body, json? }`      | throws on 5xx to retry   |
| `http.poll`          | `{ url, method?, headers?, until, intervalHintMs? }`         | `{ status, body, json?, matched: true }`    | durable wait-until       |
| `http.graphql`       | `{ url, query, variables?, headers?, operationName? }`       | `{ data?, errors? }`                        | throws on 5xx to retry   |
| `http.paginate`      | `{ url, query?, headers?, maxPages?, itemsPath? }`           | `{ pages, items, count }`                   | follows `Link` `rel=next` |
| `http.download`      | `{ url, headers? }`                                          | `{ url, status, contentType, base64, bytes }` | throws on 5xx to retry |
| `http.webhookVerify` | `{ payload, signature, secret, algorithm?, scheme? }`        | `{ valid }`                                 | pure HMAC check, no retry |

### `http.request`

Builds the URL from `query`, serializes an object `body` as JSON (setting
`content-type: application/json` when you don't), and reads the response body as
text — parsing `json` when the response is `application/json`. It **throws on a
network error or `status >= 500`** so the durable `HTTP_RETRY` policy (backoff
~1s, 2s, 4s) handles transient failures. A 4xx is returned as-is (not transient).

### Durable wait-until: `http.poll`

`http.poll` is a **poll-with-retry** task. SDK 1.0 has no native sleep/await,
so the task does one fetch per attempt and **throws when the `until` predicate is
not yet satisfied**; the durable `POLL_RETRY` policy (poll ~every 5s for up to
~30m) re-runs it until the condition holds. The run parks on this task across
restarts.

`until` is a declarative, JSON-serializable predicate:

```ts
await ctx.run(poll, { url: "https://api/job/123", until: { status: 200 } });
await ctx.run(poll, {
  url: "https://api/job/123",
  until: { jsonEquals: { path: "job.state", value: "done" } },
});
```

`jsonEquals.path` is a dot-path into the parsed JSON body. Provide `status`,
`jsonEquals`, or both (both must hold). An empty predicate never matches.

### `http.graphql`

POSTs `{ query, variables, operationName }` as JSON to `url` and returns the
`{ data, errors }` GraphQL envelope. It **throws on a network error or
`status >= 500`** so the durable `HTTP_RETRY` policy handles transient failures.
GraphQL-level `errors` in a 2xx response are returned to the caller (they are not
transient) — inspect `errors` before trusting `data`.

```ts
const { data, errors } = await ctx.run(graphql, {
  url: "https://api.github.com/graphql",
  query: "query($login:String!){ user(login:$login){ name } }",
  variables: { login: "raph" },
  headers: { authorization: `bearer ${token}` },
});
```

### `http.paginate`

GETs `url` and follows the response's `Link` header `rel="next"` link up to
`maxPages` (default 10), accumulating each parsed JSON body into `pages`. When
`itemsPath` is given (a dot-path), it pulls an array out of each page into a flat
`items` and sets `count` to the item total; otherwise `count` is the page total.
It stops when there is no `next` link, and **throws on a network error or
`status >= 500`** so `HTTP_RETRY` fires.

```ts
const { items } = await ctx.run(paginate, {
  url: "https://api.github.com/repos/render-lab/render-tasks/issues",
  headers: { authorization: `bearer ${token}` },
  maxPages: 5,
  itemsPath: "", // GitHub returns a top-level array; omit itemsPath to keep whole pages
});
```

### `http.download`

GETs `url` and returns the response body **base64-encoded** with its
content-type and byte length. It **throws on a network error or `status >= 500`**
so `HTTP_RETRY` fires. The default fetch adapter preserves binary data. Custom
adapters should implement `arrayBuffer()` for binary responses. The legacy
`text()` fallback is for text only. Downloads above 1 MiB are rejected.
For larger files, pass a URL to the next task.

```ts
const file = await ctx.run(download, { url: "https://example.com/report.csv" });
// file.base64, file.contentType, file.bytes → hand off to storage
```

### `http.webhookVerify`

Computes an HMAC over `payload` with `secret` (`algorithm` default `sha256`,
`scheme` default `hex`) and timing-safe compares it to `signature`. Returns
`{ valid }` — it never throws on a mismatch, so it carries no retry.

## Install

```bash
pnpm add @render-lab/tasks-http @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK.

## Environment contract

None. These tasks require no credentials. Pass any auth via the `headers` input.

## Extending & testing

Each task exports its raw `*Impl`, which depends on an `HttpPort` (`{ fetch }`).
Inject a fake `fetch` to unit-test without network access:

```ts
import { requestImpl } from "@render-lab/tasks-http";

const fetch = async () => ({
  status: 200,
  ok: true,
  headers: new Map([["content-type", "application/json"]]),
  text: async () => '{"ok":true}',
});
await requestImpl({ url: "https://x" }, { http: { fetch } } as any);
```

Run the tests with `pnpm -C packages/tasks-http test`.
