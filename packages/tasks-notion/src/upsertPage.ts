import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { buildProperties, defaultDeps, simplifyPage, type NotionDeps } from "./client.js";
import { chunkBlocks, markdownToBlocks } from "./markdown.js";
import { NOTION_RETRY } from "./retry.js";
import type { PageDTO, UpsertPageInput } from "./types.js";

/**
 * Raw implementation of notion.upsertPage. Matches an existing row by its title
 * (`equals` on the title column) and updates it; otherwise creates a new page.
 *
 * `markdown` is written as the page body only on CREATE — updating a matched row
 * touches properties only, so re-running the task is idempotent for row data and
 * never appends the body twice. Use notion.appendBlock to add content explicitly.
 */
export async function upsertPageImpl(
  ctx: TaskContext,
  input: UpsertPageInput,
  deps: NotionDeps = defaultDeps,
): Promise<PageDTO> {
  const titleProperty = input.titleProperty ?? "Name";
  const properties = buildProperties(input.title, titleProperty, input.properties ?? {});

  const existing = await deps.notion.queryDatabase(
    input.databaseId,
    { property: titleProperty, title: { equals: input.title } },
    undefined,
    1,
  );

  if (existing.length > 0) {
    const updated = await deps.notion.updatePage(existing[0]!.id, properties);
    return simplifyPage(updated);
  }

  // Notion caps children at 100 per request: create the page with the first
  // chunk, then append the rest sequentially.
  const children = input.markdown ? markdownToBlocks(input.markdown) : [];
  const [firstChunk = [], ...restChunks] = chunkBlocks(children);
  const created = await deps.notion.createPage(input.databaseId, properties, firstChunk);
  for (const chunk of restChunks) {
    await deps.notion.appendChildren(created.id, chunk);
  }
  return simplifyPage(created);
}

/** Create a database page, or update the row with a matching title. */
export const upsertPage = task(
  { name: "notion.upsertPage", retry: NOTION_RETRY },
  upsertPageImpl,
);
