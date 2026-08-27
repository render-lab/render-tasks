import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyPage, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { QueryDataSourceInput, QueryDataSourceResult } from "./types.js";

function validatePageWindow(pageSize: number | undefined, limit: number): void {
  if (pageSize !== undefined && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)) {
    throw new Error("notion.queryDataSource pageSize must be an integer between 1 and 100.");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("notion.queryDataSource limit must be a positive integer.");
  }
}

/** Raw implementation of notion.queryDataSource. */
export async function queryDataSourceImpl(
  ctx: TaskContext,
  input: QueryDataSourceInput,
  deps: NotionDeps = defaultDeps,
): Promise<QueryDataSourceResult> {
  const limit = input.limit ?? 50;
  validatePageWindow(input.pageSize, limit);
  const raw = await deps.notion.queryDataSource({
    dataSourceId: input.dataSourceId,
    filter: input.filter,
    sorts: input.sorts,
    pageSize: input.pageSize ?? 100,
    startCursor: input.startCursor,
    limit,
  });
  return {
    pages: raw.results.map(simplifyPage),
    hasMore: raw.hasMore,
    nextCursor: raw.nextCursor,
  };
}

/** Pages in a data source, flattened to DTOs. */
export const queryDataSource = task(
  { name: "notion.queryDataSource", retry: NOTION_RETRY },
  queryDataSourceImpl,
);
