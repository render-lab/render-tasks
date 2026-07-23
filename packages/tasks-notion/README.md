# @render-lab/tasks-notion

> ⚠️ **Experimental: proof of concept.** This package is part of the [Render Tasks](https://github.com/render-lab/render-tasks) POC and is published for testing only. It is not fully tested or production ready. Task names, inputs, outputs, and behavior can change or break in any release. Pin exact versions and expect breaking changes.

Durable Notion tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  queryDatabase,
  queryDataSource,
  upsertPage,
  appendBlock,
  pageToMarkdown,
  getPage,
  search,
  updateProperties,
  createDatabase,
  archivePage,
  listUsers,
  createComment,
  listComments,
} from "@render-lab/tasks-notion";
```

| Task                      | Input                                                           | Output                   |
| ------------------------- | -------------------------------------------------------------- | ------------------------ |
| `notion.queryDatabase`    | `{ databaseId, filter?, sorts?, limit? }`                      | `PageDTO[]`              |
| `notion.queryDataSource`  | `{ dataSourceId, filter?, sorts?, pageSize?, startCursor?, limit? }` | `{ pages, hasMore, nextCursor }` |
| `notion.upsertPage`       | `{ databaseId, title, titleProperty?, properties?, markdown? }` | `PageDTO`               |
| `notion.appendBlock`      | `{ pageId, markdown }`                                          | `{ pageId, appended }`   |
| `notion.pageToMarkdown`   | `{ pageId }`                                                    | `{ markdown, blocks }`   |
| `notion.getPage`          | `{ pageId }`                                                    | `PageDTO`                |
| `notion.search`           | `{ query?, filter?, limit? }`                                  | `SearchResultDTO[]`      |
| `notion.updateProperties` | `{ pageId, properties }`                                        | `PageDTO`                |
| `notion.createDatabase`   | `{ parentPageId, title, properties }`                          | `{ id, url }`            |
| `notion.archivePage`      | `{ pageId }`                                                    | `{ id, archived: true }` |
| `notion.listUsers`        | `{ limit? }`                                                    | `UserDTO[]`              |
| `notion.createComment`    | `{ parent, text? \| richText? }`                                | `CommentDTO`             |
| `notion.listComments`     | `{ blockId, pageSize?, startCursor?, limit? }`                 | `{ comments, hasMore, nextCursor }` |

`PageDTO` is a flattened page: `{ id, url, title, properties, createdTime, lastEditedTime }`, where `properties` maps each column name to a simplified value (`string | number | boolean | string[] | null`). `SearchResultDTO` is `{ id, title, url, object }` (`object` is `"page"` or `"database"`). `UserDTO` is `{ id, name, type }`. `CommentDTO` is `{ id, parentType, parentId, text, createdTime, lastEditedTime }`.

- **Notion API version.** The package uses Notion API `2025-09-03`, which introduces data sources as the target for database-style rows. New code should call `queryDataSource` with a data-source ID. `queryDatabase` remains for compatibility: it resolves the database's first data source and then queries that data source.
- **`queryDataSource`** returns pages from one data source. `filter` and `sorts` are passed through to Notion unchanged, supports `startCursor`, and returns `hasMore`/`nextCursor` for caller-controlled pagination.
- **`queryDatabase`** is the legacy database-ID wrapper. It is useful during migration, but it can only query the database's first data source.
- **`upsertPage`** matches an existing row by `title` (`equals` on the title column, default `"Name"`) and updates it; otherwise it creates the page. `markdown` is written as the body **only on create**, so re-running is idempotent for row data and never duplicates the body. Use `appendBlock` to add content explicitly.
- **`appendBlock`** / **`pageToMarkdown`** convert real markdown, both ways. Write side: `#`/`##`/`###` headings (deeper levels collapse to `heading_3`), paragraphs, bulleted/numbered lists **nested by indentation**, `- [ ]`/`- [x]` to-dos, `>` block quotes (consecutive lines merge into one quote), `---` dividers, fenced code blocks with language mapping (` ```ts ` → `typescript`; unknown or absent tags → `plain text`), simple GFM tables (header row + separator → a Notion `table` block), and inline **bold**, *italic*, ~~strikethrough~~, `` `code` ``, and `[links](url)` — including nested combinations like a bold span inside a link. Backslash-escaped characters stay literal. Notion API limits are handled: appends are chunked at 100 blocks per request, and text over 2000 chars is split across multiple `rich_text` elements (long code stays one code block). Read side round-trips all of the above back to markdown. Remaining limits: no images, footnotes, HTML, setext headings, or multi-line/lazy paragraph continuation (each line is its own block); blank lines are dropped, so paragraph spacing doesn't survive a round trip; inline code renders with single backticks (content with backticks won't round-trip); the read side doesn't re-escape markdown metacharacters in plain text; nested list children and table rows render only when present inline on the block (`pageToMarkdown` lists top-level blocks, so children of blocks fetched from the API are not descended into).
- **`getPage`** retrieves a single page by id and flattens it the same way `queryDatabase` flattens rows.
- **`search`** runs Notion's workspace full-text search. `filter` is passed through unchanged — e.g. `{ property: "object", value: "page" }` to restrict to pages. Handy to dedupe before an `upsertPage`.
- **`updateProperties`** sets row fields (same JS-type mapping as `upsertPage`) without rewriting the page body.
- **`createDatabase`** bootstraps a tracker under a parent page. `properties` is a raw Notion database schema (a map of column name to property schema) and must include exactly one `title` column.
- **`archivePage`** moves a page to the trash. **`listUsers`** lists workspace users to resolve assignees.
- **`createComment`** creates a page or block comment. Pass either `text` or `richText`, not both. Comment creation has no durable retries because the Notion Comments API does not provide a stable idempotency key for deduplication.
- **`listComments`** lists comments for a page or block (`blockId`; Notion page IDs are block IDs too). It supports `startCursor`, `pageSize`, and `limit`.

## Install

```bash
pnpm add @render-lab/tasks-notion @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `@notionhq/client` is a regular dependency encapsulated inside the tasks.

## Environment contract

| Variable       | Required | Purpose                                                              |
| -------------- | -------- | -------------------------------------------------------------------- |
| `NOTION_TOKEN` | yes      | Notion internal integration token. The integration must be shared with each database/page you touch (Notion → ⋯ → Connections). |

## Property mapping

`upsertPage` converts the `properties` map by JS type: `string → rich_text`, `number → number`, `boolean → checkbox`, `string[] → multi_select`. For anything else (select, date, status, relation…), pass an **already-formed Notion property value** and it's used as-is:

```ts
await upsertPage({
  databaseId,
  title: "Ship tasks-notion",
  properties: {
    Points: 3,                       // number
    Tags: ["infra", "notion"],       // multi_select
    Status: { status: { name: "In progress" } }, // pass-through escape hatch
  },
});
```

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `NotionPort` interface, so they unit-test without touching the network:

```ts
import { upsertPageImpl, type NotionPort } from "@render-lab/tasks-notion";

const notion: NotionPort = {
  queryDatabase: async () => [],   // no match -> create
  queryDataSource: async () => ({ results: [], hasMore: false, nextCursor: null }),
  createPage: async () => ({ id: "page_1" }),
  updatePage: async () => ({ id: "page_1" }),
  appendChildren: async () => 0,
  listChildren: async () => [],
  retrievePage: async () => ({ id: "page_1" }),
  search: async () => [],
  archivePage: async () => ({ id: "page_1" }),
  createDatabase: async () => ({ id: "db_1", url: "" }),
  listUsers: async () => [],
  createComment: async () => ({ id: "comment_1" }),
  listComments: async () => ({ results: [], hasMore: false, nextCursor: null }),
};
await upsertPageImpl({ databaseId: "db", title: "Hi" }, { notion });
```

The pure transforms (`simplifyPage`, `buildProperties`, `markdownToBlocks`, `blocksToMarkdown`) are exported too. Run the tests with `pnpm -C packages/tasks-notion test`.
