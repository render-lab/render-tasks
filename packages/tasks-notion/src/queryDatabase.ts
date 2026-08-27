import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyPage, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { PageDTO, QueryDatabaseInput } from "./types.js";

/** Raw implementation of notion.queryDatabase. */
export async function queryDatabaseImpl(
  ctx: TaskContext,
  input: QueryDatabaseInput,
  deps: NotionDeps = defaultDeps,
): Promise<PageDTO[]> {
  const raw = await deps.notion.queryDatabase(
    input.databaseId,
    input.filter,
    input.sorts,
    input.limit ?? 50,
  );
  return raw.map(simplifyPage);
}

/** Pages in a database, flattened to DTOs. */
export const queryDatabase = task(
  { name: "notion.queryDatabase", retry: NOTION_RETRY },
  queryDatabaseImpl,
);
