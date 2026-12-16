# @render-lab/tasks-notion

<!-- verification:start -->
> **Experimental · Hosted verified · TypeScript**
> 15/15 operations passed live checks, 15 on Render. Latest 2026-12-14. Results may predate this release.
> Hosted checks used a connector. Direct Notion authentication remains unverified. Check access to each page.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/notion/#verification)

**Before running these operations**

- `notion.appendBlock`, `notion.archivePage`, `notion.createComment`, `notion.createDatabase`, `notion.updateProperties`, `notion.upsertByProperty`, `notion.upsertPage` — Writes can change shared pages or notify collaborators. Test on a private page and check for an existing write before retrying.
<!-- verification:end -->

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
  listBlocks,
} from "@render-lab/tasks-notion";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

| Task                      | Input                                                           | Output                   |
| ------------------------- | -------------------------------------------------------------- | ------------------------ |
| `notion.queryDatabase`    | `{ databaseId, filter?, sorts?, limit? }`                      | `PageDTO[]`              |
| `notion.queryDataSource`  | `{ dataSourceId, filter?, sorts?, pageSize?, startCursor?, limit? }` | `{ pages, hasMore, nextCursor }` |
| `notion.upsertPage`       | `{ databaseId, title, titleProperty?, properties?, markdown? }` | `PageDTO`               |
| `notion.upsertByProperty` | `{ dataSourceId, databaseId, matchProperty, matchValue, matchType?, title?, properties?, markdown? }` | `UpsertByPropertyResult` |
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
| `notion.listBlocks`       | `{ pageId, limit?, startCursor? }`                              | `{ blocks, hasMore, nextCursor }` |

`PageDTO` is a flattened page: `{ id, url, title, properties, createdTime, lastEditedTime }`, where `properties` maps each column name to a simplified value (`string | number | boolean | string[] | null`). `SearchResultDTO` is `{ id, title, url, object }` (`object` is `"page"` or `"database"`). `UserDTO` is `{ id, name, type }`. `CommentDTO` is `{ id, parentType, parentId, text, createdTime, lastEditedTime }`. `BlockDTO` is `{ id, type, text, hasChildren }`.

A `relation` column reads as an array of related page ids. Query the related database
separately to get their fields.

- **Notion API version.** The package uses Notion API `2025-09-03`, which introduces data sources as the target for database-style rows. New code should call `queryDataSource` with a data-source ID. `queryDatabase` remains for compatibility: it resolves the database's first data source and then queries that data source.
- **`queryDataSource`** returns pages from one data source. `filter` and `sorts` are passed through to Notion unchanged, supports `startCursor`, and returns `hasMore`/`nextCursor` for caller-controlled pagination.
- **`queryDatabase`** is the legacy database-ID wrapper. It is useful during migration, but it can only query the database's first data source.
- **`upsertPage`** matches an existing row by `title` (`equals` on the title column, default `"Name"`) and updates it; otherwise it creates the page. `markdown` is written as the body **only on create**, so re-running is idempotent for row data and never duplicates the body. Use `appendBlock` to add content explicitly.
- **`appendBlock`** / **`pageToMarkdown`** convert real markdown, both ways. Write side: `#`/`##`/`###` headings (deeper levels collapse to `heading_3`), paragraphs, bulleted/numbered lists **nested by indentation**, `- [ ]`/`- [x]` to-dos, `>` block quotes (consecutive lines merge into one quote), `---` dividers, fenced code blocks with language mapping (` ```ts ` → `typescript`; unknown or absent tags → `plain text`), simple GFM tables (header row + separator → a Notion `table` block), and inline **bold**, *italic*, ~~strikethrough~~, `` `code` ``, and `[links](url)` — including nested combinations like a bold span inside a link. Backslash-escaped characters stay literal. Notion API limits are handled: appends are chunked at 100 blocks per request, and text over 2000 chars is split across multiple `rich_text` elements (long code stays one code block). Read side round-trips all of the above back to markdown: top-level blocks are separated by a blank line so paragraph/heading boundaries survive a round trip (consecutive list items stay adjacent with a single newline, since a blank line would visually break the list), and `pageToMarkdown` recursively fetches and nests any block's children (e.g. nested list items) rather than only reading top-level blocks. Remaining limits: no images, footnotes, HTML, setext headings, or multi-line/lazy paragraph continuation (each line is its own block); inline code renders with single backticks (content with backticks won't round-trip); the read side doesn't re-escape markdown metacharacters in plain text.
- **`listBlocks`** returns a page's top-level blocks flattened to `{ id, type, text, hasChildren }`, so a caller can anchor comments or diffs to a specific passage. `text` is the block's plain rich text (`""` for media/dividers); `hasChildren` flags blocks with nested content (e.g. nested list items) that `listBlocks` itself does not descend into. Supports `limit` (default 200), `startCursor`, and returns `hasMore`/`nextCursor` for caller-controlled pagination.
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
await ctx.run(upsertPage, {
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
  listBlocks: async () => ({ results: [], hasMore: false, nextCursor: null }),
};
await upsertPageImpl(ctx, { databaseId: "db", title: "Hi" }, { notion });
```

The pure transforms (`simplifyPage`, `buildProperties`, `markdownToBlocks`, `blocksToMarkdown`) are exported too. Run the tests with `pnpm -C packages/tasks-notion test`.

## Upserting on a key that is not the title

`notion.upsertPage` matches on the title column, which does not work when the
natural key is a field like a Gmail thread id and the title is a human-readable
summary. `notion.upsertByProperty` queries the data source filtered on any
property, then updates or creates. `markdown` is written only on create, so a
rerun never appends the body twice.

Notion has no native upsert, so two concurrent runs can both pass the query and
both create a row. The task re-reads after creating and, when it finds it lost
the race, applies the properties to the older row and archives the duplicate it
made itself. Whichever run loses cleans up after itself, so the key converges on
one row. `matched` reports how many rows carried the key and `deduped` whether
that cleanup ran, so a caller can alert on duplicates it did not cause.

Pass `matchType` to suit the column: the default `rich_text` filter will not
match a `url`, `email`, `number` or `title` property.

## Uncertain delivery

`notion.appendBlock` runs with automatic task retries disabled.
A timeout can occur after the provider accepts a write. Check the destination
before retrying manually or replaying a parent workflow. A partial append may have written earlier chunks.
