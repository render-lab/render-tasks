import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifySearchResult, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { SearchInput, SearchResultDTO } from "./types.js";

/** Raw implementation of notion.search. */
export async function searchImpl(
  ctx: TaskContext,
  input: SearchInput,
  deps: NotionDeps = defaultDeps,
): Promise<SearchResultDTO[]> {
  const raw = await deps.notion.search(input.query, input.filter, input.limit ?? 50);
  return raw.map(simplifySearchResult);
}

/** Full-text search across pages and databases. */
export const search = task({ name: "notion.search", retry: NOTION_RETRY }, searchImpl);
