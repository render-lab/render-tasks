# ADR-0023: Notion tasks use the 2025 data-source API

- **Status:** Accepted
- **Date:** 2026-07-15
- **Deciders:** Render Tasks maintainers

## Context

Notion API version `2025-09-03` makes data sources the first-class target for
database-style row operations. The older database query surface no longer matches
Notion's model for databases that can contain multiple data sources. The
`@render-lab/tasks-notion` package already exposes database-ID tasks, especially
`notion.queryDatabase` and `notion.upsertPage`, so callers need a migration path
that does not delete existing task names.

## Decision

`@render-lab/tasks-notion` uses `@notionhq/client` v5 and initializes the client
with `notionVersion: "2025-09-03"`.

New database-style reads use `notion.queryDataSource` and accept a data-source
ID directly. The legacy `notion.queryDatabase` task remains registered, but it
resolves the database's first data source and delegates to the data-source query
API. Existing page-writing tasks that still take `databaseId` follow the same
compatibility path internally.

## Consequences

New workflows can target the precise data source they intend to query. Existing
workflows keep importing the old task names while they migrate, but
`notion.queryDatabase` can only address the first data source in a database.

Future Notion tasks should prefer data-source IDs for row operations and keep raw
Notion response shapes behind `NotionPort`. If a task crosses a workflow
boundary, it must continue returning package DTOs rather than SDK objects.

## References

- [`packages/tasks-notion/src/client.ts`](../../packages/tasks-notion/src/client.ts)
- [`packages/tasks-notion/src/queryDataSource.ts`](../../packages/tasks-notion/src/queryDataSource.ts)
