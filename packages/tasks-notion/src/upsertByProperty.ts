import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  buildProperties,
  buildProperty,
  defaultDeps,
  simplifyPage,
  type NotionDeps,
} from "./client.js";
import { chunkBlocks, markdownToBlocks } from "./markdown.js";
import { NOTION_RETRY } from "./retry.js";
import type {
  PageDTO,
  UpsertByPropertyInput,
  UpsertByPropertyResult,
} from "./types.js";

/** Enough matches to notice duplicates without paging the whole data source. */
const MATCH_LIMIT = 10;

/** Oldest first: the oldest row is treated as canonical when duplicates exist. */
const byCreatedAsc = (a: PageDTO, b: PageDTO): number =>
  String(a.createdTime).localeCompare(String(b.createdTime));

/** Raw implementation of notion.upsertByProperty. */
export async function upsertByPropertyImpl(
  ctx: TaskContext,
  input: UpsertByPropertyInput,
  deps: NotionDeps = defaultDeps,
): Promise<UpsertByPropertyResult> {
  const matchType = input.matchType ?? "rich_text";
  const filter = {
    property: input.matchProperty,
    [matchType]: { equals: input.matchValue },
  };

  const find = async (): Promise<PageDTO[]> => {
    const raw = await deps.notion.queryDataSource({
      dataSourceId: input.dataSourceId,
      filter,
      sorts: undefined,
      pageSize: MATCH_LIMIT,
      startCursor: undefined,
      limit: MATCH_LIMIT,
    });
    return raw.results.map(simplifyPage).sort(byCreatedAsc);
  };

  /** Only the caller's fields, mapped to Notion property values. */
  const updatePayload = (): Record<string, unknown> => {
    const payload: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(input.properties ?? {})) {
      const built = buildProperty(value);
      if (built !== null) payload[name] = built;
    }
    return payload;
  };

  const existing = await find();
  if (existing.length > 0) {
    const canonical = existing[0]!;
    const payload = updatePayload();
    const updated =
      Object.keys(payload).length > 0
        ? simplifyPage(await deps.notion.updatePage(canonical.id, payload))
        : canonical;
    return { ...updated, created: false, matched: existing.length, deduped: false };
  }

  // Nothing matched, so create. `markdown` goes in only here, which is what
  // keeps a rerun from appending the body a second time.
  const properties = buildProperties(
    input.title ?? input.matchValue,
    input.titleProperty ?? "Name",
    input.properties ?? {},
  );
  const children = input.markdown ? markdownToBlocks(input.markdown) : [];
  const [firstChunk = [], ...restChunks] = chunkBlocks(children);
  const created = simplifyPage(
    await deps.notion.createPage(input.databaseId, properties, firstChunk),
  );
  for (const chunk of restChunks) {
    await deps.notion.appendChildren(created.id, chunk);
  }

  // Two runs can pass the query at the same time and both create a row. Re-read
  // and, if this call is the one that lost, hand the older row the properties
  // and archive the duplicate this call made. Whichever run loses cleans up
  // after itself, so the key converges on a single row either way.
  const after = await find();
  if (after.length > 1) {
    const canonical = after.find((p) => p.id !== created.id) ?? after[0]!;
    if (canonical.id !== created.id) {
      const payload = updatePayload();
      const merged =
        Object.keys(payload).length > 0
          ? simplifyPage(await deps.notion.updatePage(canonical.id, payload))
          : canonical;
      await deps.notion.archivePage(created.id);
      return { ...merged, created: false, matched: after.length, deduped: true };
    }
  }

  return { ...created, created: true, matched: 1, deduped: false };
}

/** Create or update a row matched on any property, not just the title. */
export const upsertByProperty = task(
  { name: "notion.upsertByProperty", retry: NOTION_RETRY },
  upsertByPropertyImpl,
);
