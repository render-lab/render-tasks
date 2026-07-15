# @render-lab/tasks-notion

> ⚠️ **Experimental: proof of concept.** This package is part of the [Render Tasks](https://github.com/render-lab/render-tasks) POC and is published for testing only. It is not fully tested or production ready. Task names, inputs, outputs, and behavior can change or break in any release. Pin exact versions and expect breaking changes.

Durable Notion tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  queryDatabase,
  upsertPage,
  appendBlock,
  pageToMarkdown,
  getPage,
  search,
  updateProperties,
  createDatabase,
  archivePage,
  listUsers,
} from "@render-lab/tasks-notion";
```

| Task                      | Input                                                           | Output                   |
| ------------------------- | -------------------------------------------------------------- | ------------------------ |
| `notion.queryDatabase`    | `{ databaseId, filter?, sorts?, limit? }`                      | `PageDTO[]`              |
| `notion.upsertPage`       | `{ databaseId, title, titleProperty?, properties?, markdown? }` | `PageDTO`               |
| `notion.appendBlock`      | `{ pageId, markdown }`                                          | `{ pageId, appended }`   |
| `notion.pageToMarkdown`   | `{ pageId }`                                                    | `{ markdown, blocks }`   |
| `notion.getPage`          | `{ pageId }`                                                    | `PageDTO`                |
| `notion.search`           | `{ query?, filter?, limit? }`                                  | `SearchResultDTO[]`      |
| `notion.updateProperties` | `{ pageId, properties }`                                        | `PageDTO`                |
| `notion.createDatabase`   | `{ parentPageId, title, properties }`                          | `{ id, url }`            |
| `notion.archivePage`      | `{ pageId }`                                                    | `{ id, archived: true }` |
| `notion.listUsers`        | `{ limit? }`                                                    | `UserDTO[]`              |

`PageDTO` is a flattened page: `{ id, url, title, properties, createdTime, lastEditedTime }`, where `properties` maps each column name to a simplified value (`string | number | boolean | string[] | null`). `SearchResultDTO` is `{ id, title, url, object }` (`object` is `"page"` or `"database"`). `UserDTO` is `{ id, name, type }`.

- **`queryDatabase`** returns pages newest-first per your `sorts`. `filter` and `sorts` are passed through to Notion unchanged, so you get the full query language.
- **`upsertPage`** matches an existing row by `title` (`equals` on the title column, default `"Name"`) and updates it; otherwise it creates the page. `markdown` is written as the body **only on create**, so re-running is idempotent for row data and never duplicates the body. Use `appendBlock` to add content explicitly.
- **`appendBlock`** / **`pageToMarkdown`** convert *minimal* markdown — `#`/`##`/`###` headings, `-`/`*` bullets, `1.` numbered items, paragraphs (plus `to_do`/`code`/`quote`/`divider` on read). No inline formatting or tables; it's a predictable line converter, not a full markdown engine.
- **`getPage`** retrieves a single page by id and flattens it the same way `queryDatabase` flattens rows.
- **`search`** runs Notion's workspace full-text search. `filter` is passed through unchanged — e.g. `{ property: "object", value: "page" }` to restrict to pages. Handy to dedupe before an `upsertPage`.
- **`updateProperties`** sets row fields (same JS-type mapping as `upsertPage`) without rewriting the page body.
- **`createDatabase`** bootstraps a tracker under a parent page. `properties` is a raw Notion database schema (a map of column name to property schema) and must include exactly one `title` column.
- **`archivePage`** moves a page to the trash. **`listUsers`** lists workspace users to resolve assignees.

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
  createPage: async () => ({ id: "page_1" }),
  updatePage: async () => ({ id: "page_1" }),
  appendChildren: async () => 0,
  listChildren: async () => [],
  retrievePage: async () => ({ id: "page_1" }),
  search: async () => [],
  archivePage: async () => ({ id: "page_1" }),
  createDatabase: async () => ({ id: "db_1", url: "" }),
  listUsers: async () => [],
};
await upsertPageImpl({ databaseId: "db", title: "Hi" }, { notion });
```

The pure transforms (`simplifyPage`, `buildProperties`, `markdownToBlocks`, `blocksToMarkdown`) are exported too. Run the tests with `pnpm -C packages/tasks-notion test`.
